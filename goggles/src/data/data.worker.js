// data/data.worker.js: fetches from cluster-read, or makes the sample up, and posts the machines.
import { createRates, join, readCluster } from './cluster.js';
import { sampleItems, sampleStats } from './sample.js';

const LIST = 150_000;                     // cluster-read renews its list of pods every five minutes
let rates = createRates(), cluster = null, etag = null, listed = -Infinity, hidden = false, heard = performance.now(), error = '', timer = 0, sample = false;

const get = async (path, headers) => {
  const r = await fetch(`/api/${path}`, { headers, signal: AbortSignal.timeout(20_000) });
  if (r.status !== 304 && (!r.ok || !(r.headers.get('content-type') || '').includes('json'))) throw new Error(`${r.status}`);
  return r;
};

function post() {
  // how long since cluster-read last had a new answer, by this phone's own clock
  const quiet = (performance.now() - heard) / 1000, late = quiet > Math.max(60, 4 * rates.every) ? quiet : 0;
  postMessage({ machines: rates.t == null ? null : join(rates, cluster).map((n) => ({ ...n, late })), error });
}

async function list() {
  if (performance.now() - listed < LIST) return;
  listed = performance.now();
  try {
    const r = await get('cluster', etag ? { 'If-None-Match': etag } : {});
    if (r.status === 304) return;
    etag = r.headers.get('etag');
    cluster = readCluster((await r.json()).items);
    post();
  } catch { listed -= LIST - 15_000; }                      // the lamps stand without it; try again soon
}

async function live() {
  clearTimeout(timer);
  try {
    if (rates.t == null) {
      // five minutes of readings to start from, so there are rates at once; an older core has none
      const h = await get('stats/history').then((r) => r.json(), () => null);
      let fresh = false;
      for (const s of h?.samples || []) fresh = rates.push(s) || fresh;
      if (fresh) heard = performance.now();
    }
    if (rates.push(await (await get('stats')).json())) heard = performance.now();
    error = '';
  } catch (e) { error = /^\d+$/.test(e.message) ? `cluster-read answered ${e.message}` : 'no answer'; }
  post();
  list();
  if (!hidden) timer = setTimeout(live, error ? 5000 : (rates.every * 1000) / 2);
}

onmessage = ({ data }) => {
  if ('hidden' in data) { hidden = data.hidden; if (!hidden && !sample) live(); return; }
  sample = data.sample;
  if (!sample) return void live();
  const start = Date.now() / 1000, t0 = performance.now(), now = () => (performance.now() - t0) / 1000;
  cluster = readCluster(sampleItems());
  for (let t = -300; t <= 0; t += 15) rates.push(sampleStats(t, start));
  const tick = () => { heard = performance.now(); rates.push(sampleStats(now(), start)); post(); };
  tick();
  setInterval(tick, 3000);
};
