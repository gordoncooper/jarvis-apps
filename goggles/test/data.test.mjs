import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRates, join, nodeOf, readCluster } from '../src/data/cluster.js';
import { sampleItems, sampleStats } from '../src/data/sample.js';

const T = 1_800_000_000, at = (s) => new Date((T + s) * 1000).toISOString();
const node = (o = {}) => ({ ready: true, cores: 4, memBytes: 16e9, gpus: [], ...o });
const read = (s, cpu, o = {}) => ({ cpuTime: at(s), cpuNanoSeconds: cpu * 1e9, memWorkingSetBytes: 4e9, interfaces: [{ name: 'eno1', rxBytes: 1000 * s, txBytes: 500 * s }], ...o });
const one = (r, c) => join(r, c)[0];

test('rates come from two readings and the time between them', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 100)) }, pods: { 'x/p': { node: 'a', cpuTime: at(0), cpuNanoSeconds: 50e9, memWorkingSetBytes: 1e9, rxBytes: 0, txBytes: 0 } } });
  assert.equal(one(r).cpu, null, 'one reading of a counter says nothing');
  assert.equal(one(r).rx, null);
  assert.equal(one(r).mem, 0.25, 'memory is no counter');
  // the kubelet took its CPU reading at 10 s, though the answer is from 15 s
  r.push({ t: T + 15, nodes: { a: node(read(15, 120, { cpuTime: at(10) })) }, pods: { 'x/p': { node: 'a', cpuTime: at(10), cpuNanoSeconds: 55e9, memWorkingSetBytes: 1e9, rxBytes: 3000, txBytes: 0 } } });
  assert.equal(one(r).cpu, 0.5, '20 core seconds in 10 seconds, on 4 cores');
  assert.equal(one(r).rx, 1000);
  assert.equal(one(r).tx, 500);
  assert.equal(one(r).pods[0].cores, 0.5);
  assert.equal(one(r).pods[0].rx, 200);
  assert.equal(one(r).own, 0.1875, 'what the machine uses beside its pods');
});

test("the kubelet's own figure serves until there are two readings", () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 100, { cpuUsageNanoCores: 1e9 })) }, pods: {} });
  assert.equal(one(r).cpu, 0.25);
});

test('a counter that starts again is not a burst', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 100)) }, pods: {} });
  r.push({ t: T + 15, nodes: { a: node(read(15, 3, { interfaces: [{ name: 'eno1', rxBytes: 5, txBytes: 5 }] })) }, pods: {} });
  assert.equal(one(r).cpu, null);
  assert.equal(r.nodes.get('a').read.rxRate, 5 / 15, 'from zero: these did go up');
  r.push({ t: T + 30, nodes: { a: node(read(30, 9, { interfaces: [{ name: 'eno1', rxBytes: 1, txBytes: 5 }] })) }, pods: {} });
  assert.equal(one(r).rx, null);
  assert.equal(one(r).tx, 0);
  assert.equal(one(r).cpu, 0.1);
});

test('a reading the kubelet has not renewed keeps its rate', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 0)) }, pods: {} });
  r.push({ t: T + 15, nodes: { a: node(read(15, 15)) }, pods: {} });
  r.push({ t: T + 30, nodes: { a: node(read(30, 15, { cpuTime: at(15) })) }, pods: {} });
  assert.equal(one(r).cpu, 0.25);
  assert.equal(r.push({ t: T + 30, nodes: {}, pods: {} }), false, 'an old answer changes nothing');
});

test('a machine that stops answering is silent, not idle', () => {
  const r = createRates(), pods = { 'x/p': { node: 'a', cpuTime: at(0), cpuNanoSeconds: 0, memWorkingSetBytes: 1e9 } };
  r.push({ t: T, nodes: { a: node(read(0, 0)), b: node(read(0, 0)) }, pods });
  r.push({ t: T + 60, nodes: { a: node(), b: node(read(60, 0)) }, pods: {} });
  const [a, b] = join(r);
  assert.equal(a.state, 'silent');
  assert.equal(a.silentFor, 60);
  assert.equal(a.pods.length, 1, 'its pods are what was last known');
  assert.equal(b.state, 'ready');
  assert.equal(b.cpu, 0, 'idle is a reading of zero');
  // it comes back
  r.push({ t: T + 75, nodes: { a: node(read(75, 30)), b: node(read(75, 0)) }, pods: {} });
  assert.equal(join(r)[0].state, 'ready');
  assert.equal(join(r)[0].cpu, 30 / 75 / 4, 'over the whole gap, not a spike');
  assert.equal(join(r)[0].pods.length, 0);
});

test('one never heard from says so', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node({ ready: false }) }, pods: {} });
  const a = one(r, readCluster([{ kind: 'Pod', metadata: { namespace: 'x', name: 'p' }, spec: { nodeName: 'a' }, status: { phase: 'Running' } }]));
  assert.deepEqual([a.state, a.everHeard, a.cpu, a.mem, a.rx], ['silent', false, null, null, null]);
  assert.equal(a.pods[0].mem, null);
});

test("only the machine's own port counts as its traffic", () => {
  const r = createRates(), ifs = (k) => ['lo', 'eno1', 'flannel.1', 'cni0', 'veth12ab', 'br0', 'bond0', 'eno1.20', 'tailscale0'].map((name) => ({ name, rxBytes: 100 * k, txBytes: 0 }));
  r.push({ t: T, nodes: { a: node(read(0, 0, { interfaces: ifs(0) })) }, pods: {} });
  r.push({ t: T + 10, nodes: { a: node(read(10, 0, { interfaces: ifs(1) })) }, pods: {} });
  assert.equal(one(r).rx, 10);
});

test('a GPU is taken when a claim holds it, and by whom', () => {
  const slice = { kind: 'ResourceSlice', metadata: { name: 's' }, spec: { nodeName: 'a', pool: { name: 'a' }, devices: [0, 1].map((i) => ({ name: `gpu-${i}`, attributes: { type: { string: 'gpu' }, productName: { string: 'G' } }, capacity: { memory: { value: '16Gi' } } })) } };
  const claim = { kind: 'ResourceClaim', metadata: { namespace: 'app-m', name: 'c' }, status: { allocation: { devices: { results: [{ pool: 'a', device: 'gpu-1' }] } }, reservedFor: [{ resource: 'pods', name: 'm-0' }] } };
  const r = createRates();
  r.push({ t: T, nodes: { a: node({ ...read(0, 0), gpus: [{ product: 'G', memory: '16Gi' }] }) }, pods: { 'app-m/m-0': { node: 'a', memWorkingSetBytes: 1 } } });
  assert.deepEqual(one(r).gpus, [{ name: 'G', memory: '16Gi', taken: null, by: null }], 'not known before the claims are read');
  const m = one(r, readCluster([claim, slice]));
  assert.deepEqual(m.gpus.map((g) => [g.taken, g.by]), [[false, null], [true, 'app-m/m-0']]);
  assert.equal(m.pods[0].gpu, true);
});

test("a pod's app is its Jarvis app, else what its labels say", () => {
  const pod = (namespace, labels, o = {}) => ({ kind: 'Pod', metadata: { namespace, name: 'p', labels, ...o }, spec: { nodeName: 'a' }, status: { phase: 'Running', containerStatuses: [{ restartCount: 2 }, { restartCount: 1 }] } });
  const c = readCluster([{ kind: 'Namespace', metadata: { name: 'app-chat', labels: { 'hosting.jarvis.io/app': 'chat' } } }, pod('app-chat', { app: 'web' }), pod('kube-system', { 'k8s-app': 'kube-dns' }), pod('default', undefined, { ownerReferences: [{ name: 'job-1' }] })]);
  assert.deepEqual(Object.values(c.pods).map((p) => p.app), ['chat', 'kube-dns', 'job-1']);
  assert.equal(c.pods['app-chat/p'].restarts, 3);
});

test('a pod too new for the list of pods still shows, and says what is not read', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 0)) }, pods: { 'app-new/new-0': { node: 'a', memWorkingSetBytes: 5 } } });
  const p = one(r, readCluster([])).pods[0];
  assert.deepEqual([p.app, p.restarts, p.ready], ['new', null, null]);
});

test('a code opens its machine only on its own Goggles', () => {
  assert.deepEqual(nodeOf('https://goggles.apps.home.lan/#node=node1', 'goggles.apps.home.lan'), { node: 'node1' });
  assert.deepEqual(nodeOf('https://goggles.apps.home.lan/#node=n.home.lan', 'goggles.apps.home.lan'), { node: 'n.home.lan' });
  assert.deepEqual(nodeOf('https://goggles.apps.other.lan/#node=node1', 'goggles.apps.home.lan'), { other: 'goggles.apps.other.lan' });
  for (const t of ['WIFI:S:x;;', 'https://example.com/', 'https://goggles.apps.home.lan/#node=<b>', 'javascript:alert(1)#node=a']) assert.equal(nodeOf(t, 'goggles.apps.home.lan'), null);
});

test('the sample goes through the same code', () => {
  const r = createRates();
  for (let t = -300; t <= 0; t += 15) r.push(sampleStats(t, T));
  const m = join(r, readCluster(sampleItems()));
  assert.deepEqual(m.map((n) => n.state), ['ready', 'ready', 'ready', 'ready', 'silent']);
  assert.ok(m[1].cpu > 0.6 && m[2].cpu < 0.05 && m[2].cordoned);
  assert.equal(m[3].gpus[0].by, 'app-model/model-59f8c7d6b-k9p2r');
  assert.ok(m[4].silentFor >= 240 && m[4].pods.length === 2);
  for (const n of m) assert.ok(n.pods.reduce((s, p) => s + p.mem / n.memBytes, n.own) < 1);
});
