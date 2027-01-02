// What Atlas says is read from the objects: nothing is found by a product's name or image, and nothing explains a product.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze } from '../src/data/analyze.js';
import { incidents } from '../src/data/incidents.js';
import { offline } from '../src/data/offline.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { createNet, LENS, START_LAYERS } from '../src/world/net.js';
import { layerOf, layout } from '../src/world/layout.js';

const all = () => Object.fromEntries(Object.keys(START_LAYERS).map((k) => [k, 1]));
function open(items, lens = 'combined') {
  const A = analyze(items), state = { lens, layers: all(), colorBy: 'kind', dnsEdges: true, physCount: 0 };
  let E = [];
  const net = createNet(A, { state, has: (id) => !!A.R[id] || /^(ext|out|flux|svclb):/.test(id), edges: () => E, pinInfo: () => null });
  E = net.lensEdges(lens);
  return { A, net, E, state };
}
const paths = (E, k) => E.filter((e) => e.k === k).map((e) => e.ids.join(' > ')).sort();
const meta = (name, ns, more = {}) => ({ name, ...(ns ? { namespace: ns } : {}), ...more });

// The infrastructure's own names, and what they become. API groups and label keys stay: those are schemas.
const RENAME = [['traefik', 'doorman'], ['k8s-gateway', 'answerer'], ['k8s_gateway', 'answerer'], ['kube-dns', 'names'], ['coredns-6799', 'names-6799'], ['mirrored-coredns-coredns', 'names'],
  ['source-controller', 'fetcher'], ['notification-controller', 'teller'], ['kustomize-controller', 'applier'], ['helm-controller', 'installer'], ['metrics-server', 'measurer'],
  ['cert-manager-controller', 'issuer'], ['cert-manager-6dc66985d4', 'issuer-6dc66985d4'], ['v1beta1.metrics.k8s.io', 'v1beta1.numbers.k8s.io'], ['kyverno', 'warden']];
const swap = (s, back) => RENAME.reduce((x, [a, b]) => x.split(back ? b : a).join(back ? a : b), s);

test('rename every product in the cluster: the same paths, findings and answers, under the new names', () => {
  const items = sampleCluster().items, other = JSON.parse(swap(JSON.stringify(items)));
  const a = open(items), b = open(other), flat = (x) => (Array.isArray(x) ? x.map((v) => JSON.stringify(v)).sort() : x);      // new names sort elsewhere
  const same = (x, y, what) => assert.deepEqual(flat(y), flat(JSON.parse(swap(JSON.stringify(x)))), what);
  same(a.E.map((e) => [e.k, e.ids, e.meta.t]), b.E.map((e) => [e.k, e.ids, e.meta.t]), 'paths');
  for (const l of LENS) { a.state.lens = b.state.lens = l.id; const s = (x) => JSON.stringify(x.net.lensPanel(l.id)).split(/"|, /); same(s(a), s(b), `lens ${l.id}`); }
  same(a.A.issues.map((x) => x.t), b.A.issues.map((x) => x.t), 'findings');
  same(a.A.det.map((d) => d.id), b.A.det.map((d) => d.id), 'what was found');
  for (const n of a.A.nodes) same(offline(a.A, n.id).line, offline(b.A, n.id).line, n.id);
  same(a.net.tracePath('app:app-chat/chat').hops.map((h) => h.label), b.net.tracePath('app:app-chat/chat').hops.map((h) => h.label), 'trace');
});

test('a Gateway comes in through the Service that takes its ports, not through every Service on the same address', () => {
  const { E } = open(sampleCluster().items);
  assert.deepEqual(paths(E, 'web').filter((x) => x.endsWith('gw:platform-gateway/jarvis')), ['svc:kube-system/traefik > gw:platform-gateway/jarvis']);
});

test('cluster DNS is the Service in front of the pods that mount the Corefile', () => {
  const { E } = open(sampleCluster().items);
  assert.deepEqual(paths(E, 'fwd'), ['svc:kube-system/kube-dns > ext:resolver', 'svc:kube-system/kube-dns > svc:platform-app-dns/k8s-gateway']);
  const bare = sampleCluster().items.map((o) => (o.kind === 'Pod' ? { ...o, spec: { ...o.spec, volumes: undefined } } : o));
  assert.deepEqual(paths(open(bare).E, 'fwd'), [], 'no pod mounts it: no guess');
});

test('no path whose end no object names', () => {
  const { E, A } = open(sampleCluster().items);
  assert.ok(!E.some((e) => ['src', 'alert', 'acme'].includes(e.k)));
  assert.ok(!E.some((e) => /reads the kubelet/.test(e.meta.t)));
  assert.ok(A.nodes.every((n) => (n.sys || []).every((s) => ['API server', 'kubelet'].includes(s.what))), 'only ports an object states');
});

test('image registries are read from the image names; one inside the cluster or a private network is not the internet', () => {
  const pod = (name, image) => ({ kind: 'Pod', metadata: meta(name, 'x'), spec: { nodeName: name, containers: [{ image }] }, status: { phase: 'Running' } });
  const node = (name) => ({ kind: 'Node', metadata: meta(name), status: {} });
  const ing = { kind: 'Ingress', metadata: meta('r', 'x'), spec: { rules: [{ host: 'registry.example.com' }] } };
  const names = { a: 'nginx:1', b: 'ghcr.io/x/y:1', c: '10.9.8.7:5000/y', d: 'registry.example.com/y', e: 'registry.home.arpa/y', f: 'localhost:5000/y' };
  const { E, A } = open([...Object.keys(names).map(node), ...Object.entries(names).map(([n, i]) => pod(n, i)), ing]);
  assert.deepEqual(paths(E, 'pull'), ['node:a > ext:public', 'node:b > ext:public']);
  assert.deepEqual(A.registries.map((r) => [r.name, r.outside]).sort(), [['10.9.8.7:5000', false], ['docker.io', true], ['ghcr.io', true], ['localhost:5000', false], ['registry.example.com', false], ['registry.home.arpa', false]]);
});

test('who made it: what the object is marked with, whoever that is', () => {
  const mk = (name, more) => ({ kind: 'Service', metadata: meta(name, 'x', more), spec: {} });
  const A = analyze([
    mk('a', { labels: { 'app.kubernetes.io/managed-by': 'some-operator' } }), mk('b', { managedFields: [{ manager: 'argocd-controller', operation: 'Apply', time: '2026-01-01' }, { manager: 'k3s', operation: 'Update', subresource: 'status', time: '2026-02-01' }] }),
    mk('c', { ownerReferences: [{ kind: 'Cluster', name: 'db' }] }), mk('d', { ownerReferences: [{ kind: 'ReplicaSet', name: 'web' }], managedFields: [{ manager: 'k3s', operation: 'Update', time: '2026-01-01' }] }), mk('e', {})]);
  assert.deepEqual(A.svcs.map((s) => s.maker.who), ['some-operator', 'argocd-controller', 'Cluster', 'Kubernetes', 'Other']);
});

test('a certificate is late when its own renewalTime has passed, not after so many days', () => {
  const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
  const cert = (name, notAfter, renewalTime) => ({ apiVersion: 'cert-manager.io/v1', kind: 'Certificate', metadata: meta(name, 'x'), spec: { secretName: name }, status: { conditions: [{ type: 'Ready', status: 'True' }], notAfter, renewalTime } });
  const A = analyze([cert('short', day(5), day(2)), cert('late', day(15), day(-3)), cert('gone', day(-1), day(-9))]);
  assert.deepEqual(A.issues.map((i) => [i.sev, i.t.replace(/\d{4}-\d\d-\d\d/, 'DATE')]), [['bad', 'Certificate x/gone has expired'], ['warn', 'Certificate x/late expires in 15 days: its renewal was due DATE']]);
});

test('a pod without a machine: "fits on no machine" only when the scheduler says so', () => {
  const pod = (reason) => ({ kind: 'Pod', metadata: meta('p-0', 'x', { ownerReferences: [{ kind: 'StatefulSet', name: 'p' }] }), spec: { containers: [{ image: 'x' }] }, status: { phase: 'Pending', conditions: reason ? [{ type: 'PodScheduled', status: 'False', reason }] : [] } });
  assert.equal(incidents(analyze([pod('Unschedulable')]))[0].title, 'p fits on no machine');
  assert.equal(incidents(analyze([pod('')]))[0].title, 'p has no machine yet');
});

test('the default namespace is where people put things: with pods in it, it is not the system', () => {
  const pod = { kind: 'Pod', metadata: meta('web', 'default'), spec: { containers: [{ image: 'x' }] }, status: {} }, ns = { kind: 'Namespace', metadata: meta('default') };
  assert.equal(layerOf(analyze([ns]).nsMap.default), 0);
  assert.equal(layerOf(analyze([ns, pod]).nsMap.default), 3);
  assert.deepEqual(layout(analyze([ns, pod]), {}).bands.map((b) => b.t), ['Workloads']);
});

test('the namespace the platform is applied from stands with the platform', () => {
  const ns = (name, labels = {}) => ({ kind: 'Namespace', metadata: meta(name, '', { labels }) }), pod = (n) => ({ kind: 'Pod', metadata: meta('p', n), spec: { containers: [{ image: 'x' }] }, status: {} });
  const from = (n) => ({ 'kustomize.toolkit.fluxcd.io/namespace': n }), names = ['gitops', 'warden', 'app-diary', 'team'];
  const A = analyze([ns('gitops'), ns('warden', { 'jarvis.io/layer': 'platform', ...from('gitops') }), ns('app-diary', { 'hosting.jarvis.io/app': 'diary', ...from('gitops') }), ns('team'), ...names.map(pod)]);
  assert.deepEqual(names.map((n) => layerOf(A.nsMap[n])), [1, 1, 2, 3]);
  assert.deepEqual(layout(A, {}).bands.map((b) => b.t), ['Jarvis platform', 'Hosted apps', 'Other']);
  // only an app is applied from it, or nothing says so: it is where people put things
  const B = analyze([ns('gitops'), ns('app-diary', { 'hosting.jarvis.io/app': 'diary', ...from('gitops') }), ns('warden', { 'jarvis.io/layer': 'platform' }), ...names.slice(0, 3).map(pod)]);
  assert.equal(layerOf(B.nsMap.gitops), 3);
  // without Jarvis there is one band, whatever applies what
  assert.deepEqual(layout(analyze([ns('gitops'), ns('team', from('gitops')), pod('gitops'), pod('team')]), {}).bands.map((b) => b.t), ['Workloads']);
});

test('Combined lists every kind of opening the cluster has, and each row leads to where it is listed', () => {
  const list = (items) => { const { net } = open(items); return net.lensPanel('combined').sections.flatMap((s) => s.blocks).flatMap((b) => b.items || []); };
  const node = { kind: 'Node', metadata: meta('n1'), status: { addresses: [{ type: 'InternalIP', address: '192.0.2.1' }] } };
  const lb = { kind: 'Service', metadata: meta('front', 'x'), spec: { type: 'LoadBalancer', clusterIP: '10.0.0.1', selector: { app: 'p' }, ports: [{ port: 80 }, { port: 443 }] }, status: { loadBalancer: { ingress: [{ ip: '192.0.2.1' }] } } };
  const ing = { kind: 'Ingress', metadata: meta('r', 'x'), spec: { rules: [{ host: 'a.example.com' }] } };
  const host = { kind: 'Pod', metadata: meta('h', 'x'), spec: { nodeName: 'n1', hostNetwork: true, containers: [{ image: 'x', ports: [{ containerPort: 53, hostPort: 53, protocol: 'UDP' }] }] }, status: {} };
  const said = list([node, lb, ing, host]).map((r) => [r.id, r.t]);
  assert.deepEqual(said.filter(([id]) => id.startsWith('lens:exposure')), [['lens:exposure/host', "1 port on a node's own network"], ['lens:exposure/lb', '2 LoadBalancer ports, 1 hostname']]);
  const { net } = open([node, lb, ing, host]);
  for (const [id] of said.filter(([x]) => x.includes('/'))) { const [lens, at] = id.slice(5).split('/'); assert.ok(net.lensPanel(lens).sections.some((s) => s.id === at), id); }
  assert.deepEqual(list([node]).filter((r) => r.id.startsWith('lens:exposure')), []);
});

test('the views name no product in their text', () => {
  for (const f of ['world/net.js', 'world/key.js', 'world/atlas.js', 'world/layout.js', 'data/incidents.js', 'data/offline.js', 'shell/shell.js']) {
    const hit = fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').match(/traefik|kyverno|k8s[_-]gateway|metrics-server|(source|notification|helm|kustomize)-controller|kube-proxy|kube-dns|servicelb|cert-manager/i);
    assert.equal(hit, null, `${f}: ${hit}`);
  }
});

test('upstream DNS stands there only when a Corefile forwards to a file', () => {
  assert.ok(layout(analyze(sampleCluster().items), {}).ext.resolver);
  assert.equal(layout(analyze([{ kind: 'Namespace', metadata: meta('x') }]), {}).ext.resolver, null);
});
