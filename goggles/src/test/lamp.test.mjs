import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWax, heatOf } from '../src/gfx/wax.js';
import { AREA, BLOBS, GLASS, glassAt } from '../src/gfx/shape.js';
import { ANGLE, codeOf, codeText, NEED, REACH, SEEN, squareFor } from '../src/ui/codes.js';
import { ago, bytes, cores, gpu, label, percent, quiet, speed, state } from '../src/ui/say.js';
import { nodeOf } from '../src/data/cluster.js';
import { createLampOf } from '../src/view.js';

const pod = (key, mem, used, o = {}) => ({ key, name: key, app: key, mem, cores: used, ready: true, trouble: '', gpu: false, ...o });
const node = (pods, o = {}) => ({ name: 'a', state: 'ready', cores: 8, memBytes: 32e9, own: 0.05, pods, ...o });
const run = (n, seconds = 40) => { const w = createWax(); w.set(n); for (let i = 0; i < seconds * 30; i++) w.step(i / 30, 1 / 30); return w; };
const at = (w, key) => w.list().find((b) => b.key === key);

test('a blob is as large as the share of memory its pod holds', () => {
  const w = run(node([pod('big', 8e9, 0.1), pod('small', 2e9, 0.1)])), area = (k) => Math.PI * at(w, k).w * at(w, k).h;
  assert.ok(Math.abs(area('big') / AREA - 0.25) < 0.005);
  assert.ok(Math.abs(area('big') / area('small') - 4) < 0.05);
  assert.ok(at(run(node([pod('tiny', 1e6, 0)])), 'tiny').w >= 0.049, 'none too small to see');
});

test('the harder a pod works, the hotter and the higher', () => {
  const w = run(node([pod('idle', 1e9, 0.001), pod('some', 1e9, 0.2), pod('busy', 1e9, 7)])), [a, b, c] = ['idle', 'some', 'busy'].map((k) => at(w, k));
  assert.ok(a.y < b.y && b.y < c.y && a.heat < b.heat && b.heat < c.heat, JSON.stringify([a, b, c]));
  assert.deepEqual([heatOf(null, 8), heatOf(0, 8), heatOf(8, 8), heatOf(50, 8)], [0, 0, 1, 1]);
});

test('wax stays in the glass, however much there is of it', () => {
  for (const pods of [Array.from({ length: 110 }, (_, i) => pod(`p${i}`, 2.5e8, i / 20)), [pod('a', 20e9, 6), pod('b', 9e9, 0.01)]]) {
    const w = run(node(pods)), list = w.list(0.7);
    assert.ok(list.length <= BLOBS);
    for (const b of list) assert.ok(Math.abs(b.x) + b.w <= glassAt(b.y) + 0.02 && b.y + b.h <= GLASS.hi && b.y >= GLASS.lo, JSON.stringify(b));
  }
});

test('a silent machine is still, and has no heat', () => {
  const w = createWax(), n = node([pod('a', 4e9, 5)], { state: 'silent' });
  w.set(n);
  for (let i = 0; i < 600; i++) w.step(i / 30, 1 / 30);
  const a = at(w, 'a').y;
  for (let i = 600; i < 900; i++) w.step(i / 30, 1 / 30);
  assert.ok(Math.abs(at(w, 'a').y - a) < 1e-3 && at(w, 'a').heat === 0);
});

test('the light in the cap is on for a GPU that is held, off for a free one, and not there before anyone knows', () => {
  const light = (...taken) => { const l = createLampOf(); l.set(node([], { gpus: taken.map((t) => ({ taken: t })) })); return l.look(0, 0.1, {}).gpu; };
  assert.deepEqual([light(), light(null), light(false), light(true), light(false, true)], [0, 0, 1, 2, 2]);
});

test('a lamp is lit when its machine answers, low when nobody has news, and off when it is silent', () => {
  const on = (o) => { const l = createLampOf(); l.set(node([], o)); let v; for (let i = 0; i < 90; i++) v = l.look(i / 30, 1 / 30, {}).on; return Math.round(v * 100) / 100; };
  assert.deepEqual([on({}), on({ state: 'notready' }), on({ late: 90 }), on({ state: 'silent' }), on({ state: 'silent', late: 90 })], [1, 1, 0.45, 0, 0]);
});

test('a pod that ends melts away, and a sick one is only a skin', () => {
  const w = run(node([pod('a', 4e9, 1), pod('b', 4e9, 1, { trouble: 'CrashLoopBackOff' })]), 5);
  assert.equal(at(w, 'b').kind, 1);
  w.set(node([pod('b', 4e9, 1)]));
  for (let i = 0; i < 300; i++) w.step(i / 30, 1 / 30);
  assert.equal(at(w, 'a'), undefined);
});

test('the printed size follows from the reach', () => {
  const mm = squareFor(), px = (1920 / (SEEN * REACH * 1000)) * mm * Math.cos((ANGLE * Math.PI) / 180);
  assert.ok(Math.abs(px - NEED) < 1e-9);
  assert.equal((Math.ceil(mm * 10) / 10).toFixed(1), '4.1');
  // the longest name Kubernetes allows on a long suffix still fits a page
  assert.ok(codeOf(codeText('a'.repeat(63), 'goggles.apps.homelab.example.com')).n + 8 <= 188 / 2.5);
});

test('a code opens this page at its machine', () => {
  const text = codeText('node-1.home.lan', 'goggles.apps.home.lan');
  assert.equal(text, 'https://goggles.apps.home.lan/#node=node-1.home.lan');
  assert.deepEqual(nodeOf(text, 'goggles.apps.home.lan'), { node: 'node-1.home.lan' });
});

test('numbers and states in words', () => {
  assert.deepEqual([null, 0, 0.004, 0.236, 1].map(percent), ['–', '0%', '<1%', '24%', '100%']);
  assert.deepEqual([null, 512, 48 * 2 ** 20, 9.2 * 2 ** 30, 16e9].map(bytes), ['not read', '512 B', '48 MiB', '9.2 GiB', '14.9 GiB']);
  assert.deepEqual([null, 0, 1e3, 2.6e7, 1.25e8].map(speed), ['–', '0 b/s', '8 kb/s', '208 Mb/s', '1 Gb/s']);
  assert.deepEqual([null, 0, 0.012, 4.6].map(cores), ['not read', 'under 0.001 cores', '0.012 cores', '4.60 cores']);
  assert.deepEqual([45, 252, 7200, 200000].map(ago), ['45 s', '4 min', '2 h', '2 days']);
  assert.equal(state({ state: 'ready', cordoned: true }), 'Ready, cordoned');
  assert.equal(state({ state: 'silent', everHeard: true, silentFor: 252 }), 'Not answering for 4 min');
  assert.equal(state({ state: 'silent', everHeard: false, silentFor: 285 }), 'Not answering for over 5 min', 'it was so before this page looked');
  assert.equal(state({ state: 'silent', everHeard: false, silentFor: 0 }), 'Not answering');
  assert.equal(state({ state: 'ready', late: 130 }), 'No reading for 2 min');
  assert.deepEqual([{ state: 'ready', late: 0 }, { state: 'notready' }, { state: 'ready', late: 61 }, { state: 'silent' }].map(quiet), [false, false, true, true]);
  const pods = [{ key: 'app-m/m-0', app: 'model' }];
  assert.deepEqual([[], [{ taken: null }], [{ taken: false }], [{ taken: true, by: 'app-m/m-0' }], [{ taken: true, by: null }], [{ taken: true, by: 'app-m/m-0' }, { taken: false }], [{ taken: false }, { taken: false }], [{ taken: true }, { taken: true }]].map((gpus) => gpu({ gpus, pods })), ['', 'GPU', 'GPU free', 'GPU: model', 'GPU: taken', '1 of 2 GPUs free', '2 GPUs free', '2 GPUs in use']);
});

test('a pod goes by its app, and several of one app by their own names', () => {
  const pods = [['forge', 'runner-6d8f9b7c5-m4k8q'], ['forge', 'cache-0'], ['mover', 'mover-28x4k'], ['forge', 'agent-x4z7c']].map(([app, name]) => ({ app, name }));
  assert.deepEqual(pods.map((p) => label({ pods }, p)), ['runner', 'cache-0', 'mover', 'agent']);
});

test('wax that was cold rises to where it belongs', () => {
  const w = run(node([pod('a', 4e9, 5), pod('b', 4e9, 0.01)]), 20), before = at(w, 'a').y;
  w.melt();
  w.step(20, 1 / 30);
  assert.ok(at(w, 'a').y < before - 0.5 && at(w, 'a').heat < 0.1);
  for (let i = 0; i < 180; i++) w.step(20 + i / 30, 1 / 30);
  assert.ok(Math.abs(at(w, 'a').y - before) < 0.3, 'within six seconds');
});
