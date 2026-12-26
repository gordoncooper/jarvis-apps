// data/data.worker.js: fetches from cluster-read, or makes the sample up, and posts { machines, error }. error is the
// status it answered with, 'slow' when it took too long, 'none' when nothing answered, or ''.
import { createRates, join, readCluster } from './cluster.js';
import { sampleItems, sampleStats } from './sample.js';

const WAIT = 10_000;                      // ms for an answer that cluster-read has ready
const LIST = 30_000;                      // ms between questions for the list of pods; one that hasn't been renewed since costs nothing
let rates = createRates(), cluster = null, etag = null, listed = 0, hidden = false, heard = Date.now(), asked = -Infinity, error = '', timer = 0, sample = false;

const get = async (path, headers, wait = WAIT) => {
  const r = await fetch(`/api/${path}`, { headers, signal: AbortSignal.timeout(wait) });
  if (r.status !== 304 && (!r.ok || !(r.headers.get('content-type') || '').includes('json'))) throw new Error(`${r.status}`);
  return r;
};

function post() {
  // how long ago cluster-read took its newest readings, by the phone's wall clock: its other one stops while it sleeps
  const quiet = (Date.now() - heard) / 1000, late = quiet > Math.max(60, 4 * rates.every) ? quiet : 0;
  postMessage({ machines: rates.t == null ? null : join(rates, cluster).map((n) => ({ ...n, late, silentFor: n.silentFor && n.silentFor + late })), error });
}

async function list() {
  if (Date.now() - listed < LIST) return;
  listed = Date.now();
  try {
    const r = await get('cluster', etag ? { 'If-None-Match': etag } : {}, 60_000);
    if (r.status === 304) return;
    const c = await r.json();
    cluster = readCluster(c.items, Date.parse(c.fetchedAt || '') / 1000 || null, c.ttlSeconds || undefined);
    etag = r.headers.get('etag');
    post();
  } catch { listed -= LIST - 15_000; }                      // the lamps stand without it; try again soon
}

/** The readings in an answer, oldest first. The answer's own Date says by the same clock how old the newest is. */
function take(readings, date) {
  const last = readings.at(-1);
  if (!last) return;
  // cluster-read's clock was put back: start over, or its answers would look old until it catches up
  if (last.t < rates.t - 60) rates = createRates();
  let some = false;
  for (const s of readings) some = rates.push(s) || some;
  if (some) heard = Date.now() - 1000 * Math.max(0, (Date.parse(date || '') / 1000 || rates.t) - rates.t);
}

async function live() {
  clearTimeout(timer);
  try {
    // five minutes of readings to start from, or to catch up with after a sleep, so there are rates at once
    const slept = Date.now() - asked > 60_000, [past, now] = await Promise.all([slept && get('stats/history').then(async (r) => [(await r.json()).samples || [], r.headers.get('date')], () => null), get('stats')]);
    if (past) take(...past);
    take([await now.json()], now.headers.get('date'));
    asked = Date.now(); error = '';
  } catch (e) { error = /^\d+$/.test(e.message) ? e.message : e.name === 'TimeoutError' ? 'slow' : 'none'; }
  post();
  list();
  if (!hidden) timer = setTimeout(live, error ? 5000 : (rates.every * 1000) / 2);
}

onmessage = ({ data }) => {
  if ('hidden' in data) { hidden = data.hidden; if (!hidden && !sample) { post(); live(); } return; }
  sample = data.sample;
  if (!sample) return void live();
  const start = Date.now() / 1000;
  cluster = readCluster(sampleItems());
  for (let t = -300; t <= 0; t += 15) rates.push(sampleStats(t, start));
  const tick = () => { heard = Date.now(); rates.push(sampleStats(Date.now() / 1000 - start, start)); post(); };
  tick();
  setInterval(tick, 3000);
};
