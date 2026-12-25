// The page's data worker, with a cluster-read and a clock of our own: what it asks for, and when.
import assert from 'node:assert/strict';
import { test } from 'node:test';

let now = 1_800_000_000_000, next = null, asked = [], server = {};
const posts = [], real = { now: Date.now, timeout: globalThis.setTimeout, fetch: globalThis.fetch };
const settle = () => new Promise((ok) => real.timeout(ok, 5));
const stats = (s, cpu = s) => ({ t: s, intervalSeconds: 15, nodes: { a: { ready: true, cores: 1, memBytes: 1e9, cpuTime: new Date(s * 1000).toISOString(), cpuNanoSeconds: cpu * 0.5e9, memWorkingSetBytes: 1e8, interfaces: [] } }, pods: {} });

test('it catches up after a sleep, says when news stops, and starts over when the clock is put back', async (t) => {
  t.after(() => { Date.now = real.now; globalThis.setTimeout = real.timeout; globalThis.fetch = real.fetch; });
  Date.now = () => now;
  globalThis.setTimeout = (f) => { next = f; return 1; };
  globalThis.fetch = async (url) => {
    const name = url.slice(5), body = server[name]?.();
    asked.push(name);
    return body ? new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }) : new Response('', { status: 502 });
  };
  globalThis.postMessage = (m) => posts.push(m);
  globalThis.onmessage = null;
  await import('../src/data/data.worker.js');
  const S = () => Math.floor(now / 1000), last = () => posts.at(-1), tick = async (s) => { now += s * 1000; asked = []; next(); await settle(); };
  server = { stats: () => stats(S()), 'stats/history': () => ({ samples: [-30, -15].map((d) => stats(S() + d)) }), cluster: () => ({ fetchedAt: new Date(now).toISOString(), items: [] }) };

  globalThis.onmessage({ data: { sample: false } });
  await settle();
  assert.deepEqual(asked, ['stats/history', 'stats', 'cluster']);
  assert.equal(last().machines[0].cpu, 0.5, 'a rate at once');
  await tick(15);
  assert.deepEqual(asked, ['stats'], 'the history once, the list now and then');

  await tick(600);
  assert.equal(asked[0], 'stats/history', 'it slept: the readings between come first');
  assert.equal(last().machines[0].late, 0);

  const good = server;
  server = {};
  await tick(5);
  assert.deepEqual([last().error, last().machines[0].late], ['502', 0]);
  await tick(90);
  assert.ok(last().machines[0].late >= 90);
  server = good;
  await tick(5);
  assert.deepEqual([last().error, last().machines[0].late], ['', 0]);

  // cluster-read's own clock goes back an hour
  server = { ...good, stats: () => stats(S() - 3600), 'stats/history': () => ({ samples: [] }) };
  await tick(15);
  await tick(15);
  assert.deepEqual([last().machines[0].late, last().machines[0].cpu], [0, 0.5]);
});
