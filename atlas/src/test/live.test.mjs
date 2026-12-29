// Live numbers: how far back they go, how soon a new one is on the page, and that each rate is worked out over its own time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStatsAdapter, httpSource } from '../src/data/source.js';
import { HISTORY } from '../src/data/sim.js';
import { createStore } from '../src/core/store.js';

const iso = (s) => new Date(s * 1000).toISOString();
/** A reading: one machine and one pod, busy in seconds of CPU and bytes received up to then. */
const reading = (t, { cpuAt = t, cpu = t, netAt, rx = 0, every = 15 } = {}) => ({
  t, intervalSeconds: every,
  nodes: { n: { ready: true, cores: 1, memBytes: 1e9, memWorkingSetBytes: 5e8, cpuTime: iso(cpuAt), cpuNanoSeconds: cpu * 1e9, interfaces: [{ name: 'eth0', rxBytes: 0, txBytes: 0 }] } },
  pods: { 'a/p': { node: 'n', cpuTime: iso(cpuAt), cpuNanoSeconds: cpu * 1e9, ...(netAt != null ? { netTime: iso(netAt) } : {}), memWorkingSetBytes: 1048576, rxBytes: rx, txBytes: 0 } },
});

test('the history is fifteen minutes, a column for each second', () => {
  assert.equal(HISTORY, 900);
  const a = createStatsAdapter();
  let m; for (let t = 0; t <= 1200; t += 15) m = a.push(reading(1000 + t));
  assert.equal(m.dev.n.h.cpu.length, 900);
});

test('the first reading of a counter says nothing about a rate: empty, not zero', () => {
  const a = createStatsAdapter(), m = [a.push(reading(1000, { cpu: 0 })), a.push(reading(1015, { cpu: 3 }))].at(-1);
  assert.deepEqual([m.dev.n.h.cpu[0], m.dev.n.h.net[0], m.dev.n.h.cpu[1], m.dev.n.h.net[1]], [null, null, 20, 0]);
});

test('a gap takes the room it took: what came before it stays at its own time', () => {
  const a = createStatsAdapter();
  a.push(reading(1000, { cpu: 0 })); a.push(reading(1015, { cpu: 15 }));                // busy
  const m = a.push(reading(1315, { cpu: 15 }));                                         // five minutes asleep, and idle
  assert.equal(m.dev.n.h.cpu.length, 316);
  assert.deepEqual([m.dev.n.h.cpu.at(-301), m.dev.n.h.cpu.at(-300)], [100, 0]);
});

test("a pod's traffic is worked out over the time between its network readings, not its CPU's", () => {
  const a = createStatsAdapter(), kbps = (s) => a.push(s).pods['a/p'].rx_kbps;
  kbps(reading(100, { cpuAt: 100, netAt: 92, rx: 0 }));
  assert.equal(kbps(reading(105, { cpuAt: 104, netAt: 92, rx: 0 })), 0);                // its CPU was read again, its network was not
  assert.equal(kbps(reading(115, { cpuAt: 114, netAt: 112, rx: 25_000 })), 10);         // 200 kb over 20 s
  assert.equal(kbps(reading(120, { cpuAt: 119, netAt: 112, rx: 25_000 })), 10, 'not read again: the last one stands');
  assert.equal(kbps(reading(125, { cpuAt: 119, netAt: 122, rx: 50_000 })), 20, 'read again while its CPU was not');
});

test('a feed that does not say when a pod\'s network was read: its CPU\'s time stands in', () => {
  const a = createStatsAdapter();
  a.push(reading(100, { rx: 0 }));
  assert.equal(a.push(reading(110, { rx: 12_500 })).pods['a/p'].rx_kbps, 10);
});

/** Runs a live source against a made-up feed on a clock of its own, both starting at 1,000 s. */
async function live({ every, history = [], until, feed = (now) => Math.floor(now / every) * every, onNow = () => {} }) {
  const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, now: Date.now };
  let now = 1000, id = 0; const due = new Map(), asked = [], got = [];
  Date.now = () => now * 1000;
  globalThis.setTimeout = (f, ms = 0) => { due.set(++id, { f, at: now + ms / 1000 }); return id; };
  globalThis.setInterval = () => ++id;                                                  // the objects' own timer: not what is measured here
  globalThis.clearTimeout = globalThis.clearInterval = (k) => due.delete(k);
  const json = (body, headers = {}) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', Date: new Date(Math.floor(now) * 1000).toUTCString(), ...headers } });
  globalThis.fetch = async (url, { headers = {} } = {}) => {
    const path = String(url).replace('/api', '');
    if (path === '/cluster') return json({ fetchedAt: iso(now), ttlSeconds: 60, items: [{ kind: 'Node', metadata: { name: 'n' }, status: {} }] });
    if (path === '/stats/history') { asked.push('history'); return json({ samples: typeof history === 'function' ? history(now) : history }); }
    if (path !== '/stats') return new Response('', { status: 404 });
    asked.push(now);
    const t = feed(now); if (t == null) throw new TypeError('network');
    return headers['If-None-Match'] === `"${t}"` ? new Response(null, { status: 304, headers: { Date: new Date(Math.floor(now) * 1000).toUTCString() } }) : json(reading(t, { every }), { ETag: `"${t}"` });
  };
  const store = createStore(), src = httpSource('/api'), setMetrics = store.setMetrics;
  let last = null;
  store.setMetrics = (m) => { const t = feed(now); if (t !== last) got.push({ t, late: now - t }); last = t; setMetrics(m); };
  const settle = async () => { for (let k = 0; k < 40; k++) await new Promise((r) => setImmediate(r)); };
  try {
    const started = src.start(store); await settle(); await started;
    while (due.size) {
      const [k, d] = [...due].sort((x, y) => x[1].at - y[1].at)[0];
      if (d.at > until) break;
      due.delete(k); now = Math.max(now, d.at); onNow(now, store, (to) => { now = to; }); d.f(); await settle();
    }
    src.stop();
    return { asked, got, store, left: due.size };
  } finally { Object.assign(globalThis, { fetch: real.fetch, setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval }); Date.now = real.now; }
}

for (const every of [5, 15]) test(`a feed read every ${every} s: each reading is on the page within two seconds, for about one question each`, async () => {
  const { got, asked } = await live({ every, until: 1000 + every * 20, feed: (now) => Math.floor((now - 3.3) / every) * every + 3 });
  assert.ok(got.length >= 20, `${got.length} readings`);
  assert.ok(got.slice(1).every((g) => g.late <= 2.4), JSON.stringify(got));
  assert.ok(asked.length <= got.length * 1.6 + 2, `${asked.length} questions for ${got.length} readings`);
});

test('a machine that does not answer slows the feed down: each reading is still on the page as soon as it is there', async () => {
  const { got, asked } = await live({ every: 5, until: 1200, feed: (now) => Math.floor(now / 11) * 11 });
  assert.ok(got.length >= 17 && got.slice(1).every((g) => g.late <= 2.4), JSON.stringify(got));
  assert.ok(asked.length < 150, `${asked.length} questions in 200 s`);
});

test('a feed that stops is not asked every second, and one that fails is asked again', async () => {
  const still = await live({ every: 5, until: 1300, feed: (now) => Math.min(1010, Math.floor(now / 5) * 5) });
  assert.ok(still.asked.length < 80, `${still.asked.length} questions in five minutes`);
  const back = await live({ every: 5, until: 1100, feed: (now) => (now > 1010 && now < 1050 ? null : Math.floor(now / 5) * 5) });
  assert.ok(back.got.at(-1).t >= 1095);
});

test('it opens with the feed\'s history, and catches up from it after a sleep', async () => {
  const past = (now) => Array.from({ length: 60 }, (_, i) => reading(Math.floor(now / 15) * 15 - (59 - i) * 15));
  let slept = false;
  const { asked, store } = await live({ every: 5, history: past, until: 1700, onNow: (now, _s, jump) => { if (!slept && now > 1030) { slept = true; jump(1600); } } });
  assert.deepEqual(asked.filter((a) => a === 'history').length, 2, 'once to open, once after the sleep');
  assert.equal(store.metrics.dev[store.lab.byNode.n.key].h.cpu.length, 900);
});
