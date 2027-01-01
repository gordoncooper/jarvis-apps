import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRates, join, nodeOf, readCluster } from '../src/data/cluster.js';
import { sampleItems, sampleStats } from '../src/data/sample.js';
import { state } from '../src/ui/say.js';

const T = 1_800_000_000, at = (s) => new Date((T + s) * 1000).toISOString();
const node = (o = {}) => ({ ready: true, cores: 4, memBytes: 16e9, gpus: [], ...o });
const read = (s, cpu, o = {}) => ({ cpuTime: at(s), cpuNanoSeconds: cpu * 1e9, memWorkingSetBytes: 4e9, interfaces: [{ name: 'eno1', rxBytes: 1000 * s, txBytes: 500 * s }], ...o });
const one = (r, c) => join(r, c)[0];
/** A list of pods read at `t`: { 'ns/name': { node, hostNetwork, phase, ready } }. */
const listed = (pods, t = T) => readCluster([...Object.entries(pods).map(([key, p]) => ({ kind: 'Pod', metadata: { namespace: key.split('/')[0], name: key.split('/')[1] }, spec: { nodeName: p.node || 'a', hostNetwork: p.hostNetwork }, status: { phase: p.phase || 'Running', conditions: [{ type: 'Ready', status: p.ready === false ? 'False' : 'True' }] } }))], t);

test('rates come from two readings and the time between them', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 100)) }, pods: { 'x/p': { node: 'a', cpuTime: at(0), cpuNanoSeconds: 50e9, memWorkingSetBytes: 1e9, rxBytes: 0, txBytes: 0 } } });
  assert.equal(one(r).cpu, null, 'one reading of a counter says nothing');
  assert.equal(one(r).rx, null);
  assert.equal(one(r).mem, 0.25, 'memory is no counter');
  // the kubelet measured at 10 s, though the answer is from 15 s
  r.push({ t: T + 15, nodes: { a: node(read(10, 120)) }, pods: { 'x/p': { node: 'a', cpuTime: at(10), cpuNanoSeconds: 55e9, memWorkingSetBytes: 1e9, rxBytes: 3000, txBytes: 0 } } });
  assert.equal(one(r).cpu, 0.5, '20 core seconds in 10 seconds, on 4 cores');
  assert.equal(one(r).rx, 1000);
  assert.equal(one(r).tx, 500);
  assert.equal(one(r).pods[0].cores, 0.5);
  assert.equal(one(r, listed({ 'x/p': {} })).pods[0].rx, 200);
  assert.equal(one(r).own, 0.1875, 'what the machine uses beside its pods');
});

test("the kubelet's own figure serves until there are two readings", () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 100, { cpuUsageNanoCores: 1e9 })) }, pods: {} });
  assert.equal(one(r).cpu, 0.25);
});

test('steady traffic reads as steady, though kubelet and answers keep different time', () => {
  // the kubelet measures every 10 to 20 seconds, cluster-read asks every 15: some answers hold the last measurement again
  const r = createRates(), seen = [], pod = [];
  for (let i = 0, measured = 0, next = 0; i < 60; i++) {
    while (next <= i * 15) { measured = next; next += 10 + ((i * 7) % 11); }
    const n = 12.5e6 * measured;
    r.push({ t: T + i * 15, nodes: { a: node(read(measured, measured, { interfaces: [{ name: 'eno1', rxBytes: n, txBytes: n }] })) }, pods: { 'x/p': { node: 'a', cpuTime: at(measured), cpuNanoSeconds: 0, memWorkingSetBytes: 1, rxBytes: n, txBytes: 0 } } });
    if (i > 5) { seen.push(one(r).rx); pod.push(one(r, listed({ 'x/p': {} })).pods[0].rx); }
  }
  for (const v of seen) assert.ok(Math.abs(v / 12.5e6 - 1) < 0.01, `${v}`);
  for (const v of pod) assert.ok(Math.abs(v / 12.5e6 - 1) < 0.35, `${v}`);
});

test('a pod\'s traffic is evened out over a minute, however often the answers come', () => {
  for (const every of [5, 15]) {
    const r = createRates(), rx = {};
    for (let s = 0; s <= 90; s += every) {
      r.push({ t: T + s, nodes: { a: node(read(s, s)) }, pods: { 'x/p': { node: 'a', memWorkingSetBytes: 1, rxBytes: s < 30 ? 0 : 6000, txBytes: 0 } } });
      rx[s] = one(r, listed({ 'x/p': {} })).pods[0].rx;
    }
    assert.deepEqual([rx[60], rx[75], rx[90]], [100, 100, 0], `every ${every} s`);
  }
});

test('a counter that starts again is not a burst, and neither is a new port', () => {
  const r = createRates(), port = (rxBytes, name = 'eno1') => ({ name, rxBytes, txBytes: 0 });
  r.push({ t: T, nodes: { a: node(read(0, 100, { interfaces: [port(9e9)] })) }, pods: {} });
  r.push({ t: T + 15, nodes: { a: node(read(15, 3, { interfaces: [port(10)] })) }, pods: {} });
  assert.deepEqual([one(r).cpu, one(r).rx, one(r).tx], [null, null, 0]);
  r.push({ t: T + 30, nodes: { a: node(read(30, 9, { interfaces: [port(160), port(9e12, 'eno2')] })) }, pods: {} });
  assert.deepEqual([one(r).cpu, one(r).rx], [0.1, 10]);
});

test('a reading the kubelet has not renewed keeps its rates', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node(read(0, 0)) }, pods: {} });
  r.push({ t: T + 15, nodes: { a: node(read(15, 15)) }, pods: {} });
  r.push({ t: T + 30, nodes: { a: node(read(15, 15)) }, pods: {} });
  assert.deepEqual([one(r).cpu, one(r).rx], [0.25, 1000]);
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

test('a machine is silent after as many seconds, however often the answers come', () => {
  for (const [every, last, silent] of [[5, 20, 25], [15, 15, 30]]) {
    const r = createRates(), state = {};
    for (let s = 0; s <= 30; s += every) { r.push({ t: T + s, intervalSeconds: every, nodes: { a: s ? node() : node(read(0, 0)) }, pods: {} }); state[s] = one(r).state; }
    assert.deepEqual([state[last], state[silent]], ['ready', 'silent'], `every ${every} s`);
  }
});

test('one question missed is no news, and two are', () => {
  const r = createRates(), pods = { 'x/p': { node: 'a', cpuTime: at(0), cpuNanoSeconds: 0, memWorkingSetBytes: 1e9 } };
  r.push({ t: T, nodes: { a: node(read(0, 0)) }, pods });
  r.push({ t: T + 15, nodes: { a: node() }, pods: {} });
  assert.deepEqual([one(r).state, one(r).mem, one(r).pods.length], ['ready', 0.25, 1]);
  r.push({ t: T + 30, nodes: { a: node() }, pods: {} });
  assert.deepEqual([one(r).state, one(r).silentFor], ['silent', 30]);
});

test('a kubelet that repeats its last measurement is as good as silent after a minute', () => {
  const r = createRates();
  for (const s of [0, 15]) r.push({ t: T + s, nodes: { a: node(read(s, s)) }, pods: {} });
  for (let s = 30; s <= 75; s += 15) r.push({ t: T + s, nodes: { a: node(read(15, 15)) }, pods: {} });
  assert.deepEqual([one(r).state, one(r).cpu], ['ready', 0.25]);
  r.push({ t: T + 90, nodes: { a: node(read(15, 15)) }, pods: {} });
  assert.deepEqual([one(r).state, one(r).silentFor], ['silent', 75]);
  r.push({ t: T + 105, nodes: { a: node() }, pods: {} });
  assert.equal(one(r).silentFor, 90, 'and as long when it says nothing at all');
  r.push({ t: T + 120, nodes: { a: node(read(118, 40)) }, pods: {} });
  assert.equal(one(r).state, 'ready');
});

test('the first part of a name does where it tells the machines apart', () => {
  const short = (...names) => { const r = createRates(); r.push({ t: T, nodes: Object.fromEntries(names.map((n) => [n, node(read(0, 0))])), pods: {} }); return join(r).map((n) => n.short); };
  assert.deepEqual(short('node1.lab.example.com', 'node2.lab.example.com'), ['node1', 'node2']);
  assert.deepEqual(short('node.a.example.com', 'node.b.example.com'), ['node.a.example.com', 'node.b.example.com']);
  assert.deepEqual(short('10.0.0.1', '10.0.0.2'), ['10.0.0.1', '10.0.0.2']);
});

test("a machine's Ready is as old as the list it stands in", () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node({ ...read(0, 0), ready: false }) }, pods: {} });
  assert.equal(state(one(r, listed({}, T - 10))), 'Not ready');
  assert.equal(state(one(r, listed({}, T - 240))), 'Not ready, 4 min ago');
});

test('the list is overdue two minutes after its own time, whichever that is', () => {
  const r = createRates(), overdue = (age, every) => one(r, readCluster([], T - age, every)).overdue;
  r.push({ t: T, nodes: { a: node(read(0, 0)) }, pods: {} });
  assert.deepEqual([overdue(170, 60), overdue(190, 60)], [false, true]);
  assert.deepEqual([overdue(410, 300), overdue(430, 300)], [false, true]);
  assert.deepEqual([overdue(410), overdue(430), one(r).overdue], [false, true, false], 'a feed that does not say, and no list yet');
});

test('one never heard from says so', () => {
  const r = createRates();
  r.push({ t: T, nodes: { a: node({ ready: false }) }, pods: {} });
  const a = one(r, readCluster([{ kind: 'Pod', metadata: { namespace: 'x', name: 'p' }, spec: { nodeName: 'a' }, status: { phase: 'Running' } }]));
  assert.deepEqual([a.state, a.everHeard, a.cpu, a.mem, a.rx], ['silent', false, null, null, null]);
  assert.equal(a.pods[0].mem, null);
});

test('what the list of pods says gives way to what the kubelet saw since', () => {
  const r = createRates(), pod = (name, status, spec) => ({ kind: 'Pod', metadata: { namespace: 'x', name }, spec: { nodeName: 'a', ...spec }, status });
  r.push({ t: T, nodes: { a: node(read(0, 0)) }, pods: { 'x/late': { node: 'a', memWorkingSetBytes: 5 }, 'x/host': { node: 'a', memWorkingSetBytes: 4, rxBytes: 0, txBytes: 0 } } });
  r.push({ t: T + 15, nodes: { a: node(read(15, 0)) }, pods: { 'x/late': { node: 'a', memWorkingSetBytes: 5 }, 'x/host': { node: 'a', memWorkingSetBytes: 4, rxBytes: 9e9, txBytes: 9e9 } } });
  const c = readCluster([pod('late', { phase: 'Pending' }), pod('host', { phase: 'Running' }, { hostNetwork: true }), pod('stuck', { phase: 'Running', containerStatuses: [{ restartCount: 9, state: { waiting: { reason: 'CrashLoopBackOff' } } }] })], T - 285), p = Object.fromEntries(one(r, c).pods.map((q) => [q.name, q]));
  assert.deepEqual([p.late.trouble, p.late.ready], ['', null], 'it uses memory, so it has started, and may be Ready by now');
  assert.deepEqual([p.host.rx, p.host.shared], [null, true], "the machine's traffic is not the pod's");
  assert.deepEqual([p.stuck.trouble, p.stuck.told, p.stuck.mem], ['CrashLoopBackOff', 300, null]);
});

test('a pod too new for the list may be on the network of the machine, so its traffic is not said', () => {
  const r = createRates(), pods = (n) => ({ 'x/p': { node: 'a', memWorkingSetBytes: 1, rxBytes: n, txBytes: n } });
  r.push({ t: T, nodes: { a: node(read(0, 0)) }, pods: pods(0) });
  r.push({ t: T + 15, nodes: { a: node(read(15, 0)) }, pods: pods(9e9) });
  for (const c of [null, listed({})]) assert.deepEqual([one(r, c).pods[0].rx, one(r, c).pods[0].tx], [null, null]);
});

test('a pod that moved is on one machine, though the list has not heard of it', () => {
  const r = createRates(), db = (n) => ({ 'x/db-0': { node: n, memWorkingSetBytes: 1e9 } });
  r.push({ t: T, nodes: { a: node(read(0, 0)), b: node(read(0, 0)) }, pods: db('a') });
  r.push({ t: T + 60, nodes: { a: node(), b: node(read(60, 0)) }, pods: db('b') });
  assert.deepEqual(join(r, listed({ 'x/db-0': { node: 'a' } })).map((n) => [n.name, n.state, n.pods.length]), [['a', 'silent', 0], ['b', 'ready', 1]]);
});

test("only the machine's own port counts as its traffic", () => {
  const r = createRates(), ifs = (k) => ['lo', 'eno1', 'flannel.1', 'cni0', 'veth12ab', 'br0', 'bond0', 'eno1.20', 'tailscale0'].map((name) => ({ name, rxBytes: 100 * k, txBytes: 0 }));
  r.push({ t: T, nodes: { a: node(read(0, 0, { interfaces: ifs(0) })) }, pods: {} });
  r.push({ t: T + 10, nodes: { a: node(read(10, 0, { interfaces: ifs(1) })) }, pods: {} });
  assert.equal(one(r).rx, 10);
});

test('a GPU is taken when a claim holds it, and by whom', () => {
  const slice = { kind: 'ResourceSlice', metadata: { name: 's' }, spec: { nodeName: 'a', pool: { name: 'a' }, devices: ['gpu', 'gpu', 'mig', 'vfio'].map((type, i) => ({ name: `gpu-${i}`, attributes: { type: { string: type }, productName: { string: 'G' } }, capacity: { memory: { value: '16Gi' } } })) } };
  const claim = { kind: 'ResourceClaim', metadata: { namespace: 'app-m', name: 'c' }, status: { allocation: { devices: { results: [{ pool: 'a', device: 'gpu-1' }] } }, reservedFor: [{ resource: 'pods', name: 'm-0' }] } };
  const watch = { kind: 'ResourceClaim', metadata: { namespace: 'monitor', name: 'all' }, status: { allocation: { devices: { results: [{ pool: 'a', device: 'gpu-0', adminAccess: true }] } }, reservedFor: [{ resource: 'pods', name: 'w-0' }] } };
  const r = createRates();
  r.push({ t: T, nodes: { a: node({ ...read(0, 0), gpus: [{ product: 'G', memory: '16Gi' }] }) }, pods: { 'app-m/m-0': { node: 'a', memWorkingSetBytes: 1 } } });
  assert.deepEqual(one(r).gpus, [{ name: 'G', memory: '16Gi', taken: null, by: null }], 'not known before the claims are read');
  const m = one(r, readCluster([claim, watch, slice]));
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
