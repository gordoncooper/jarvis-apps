import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyze } from '../src/data/analyze.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { WHOLE } from './whole.mjs';
import { offline } from '../src/data/offline.js';

const A = analyze(sampleCluster().items);
const node = (n) => A.nodes.find((x) => x.short === n).id;
const names = (o, k) => o[k].map((x) => x.t);
const by = (o, k, t) => o[k].find((x) => x.t === t);

/* a small cluster, written by hand */
const meta = (name, ns, more = {}) => ({ name, ...(ns ? { namespace: ns } : {}), ...more });
const mk = {
  node: (name, ip, labels = {}, ready = true) => ({ kind: 'Node', metadata: meta(name, null, { labels }), status: { addresses: [{ type: 'InternalIP', address: ip }], conditions: [{ type: 'Ready', status: ready ? 'True' : 'False' }] } }),
  ns: (name, app) => ({ kind: 'Namespace', metadata: meta(name, null, { labels: { 'kubernetes.io/metadata.name': name, ...(app ? { 'hosting.jarvis.io/app': app, 'jarvis.io/layer': 'app' } : {}) } }) }),
  pod: (ns, wl, i, on, { ready = true, owner = 'StatefulSet', phase = 'Running' } = {}) => ({ kind: 'Pod', metadata: meta(`${wl}-${i}`, ns, { labels: { app: wl }, ownerReferences: [{ kind: owner, name: wl }] }),
    spec: { nodeName: on, containers: [{ image: 'x' }] }, status: { phase, podIP: `10.42.0.${on.charCodeAt(0)}${i}`, conditions: [{ type: 'Ready', status: ready ? 'True' : 'False' }], containerStatuses: [{ restartCount: 0, state: {} }] } }),
  svc: (ns, name, wl, spec = {}, lb = []) => ({ kind: 'Service', metadata: meta(name, ns), spec: { selector: { app: wl }, ports: [{ port: 80 }], ...spec }, status: { loadBalancer: { ingress: lb.map((ip) => ({ ip })) } } }),
  need: (ns, need, to, wl, from) => ({ kind: 'NetworkPolicy', metadata: meta(`env-need-${need}`, ns, from ? { annotations: { 'hosting.jarvis.io/copied-from': from } } : {}),
    spec: { podSelector: {}, policyTypes: ['Egress'], egress: [{ to: [{ namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': to } }, podSelector: { matchLabels: { app: wl } } }], ports: [{ port: 80, protocol: 'TCP' }] }] } }),
  route: (ns, host, svc) => ({ apiVersion: 'gateway.networking.k8s.io/v1', kind: 'HTTPRoute', metadata: meta(host.split('.')[0], ns), spec: { hostnames: [host], parentRefs: [{ name: 'gw', namespace: 'edge' }], rules: [{ backendRefs: (Array.isArray(svc) ? svc : [svc]).map((name) => ({ name, port: 80 })) }] }, status: { parents: [{ conditions: [{ type: 'Accepted', status: 'True' }, { type: 'ResolvedRefs', status: 'True' }] }] } }),
};
const nodes = [...WHOLE, mk.node('a', '192.0.2.1'), mk.node('b', '192.0.2.2'), mk.node('c', '192.0.2.3')];

test('a node: what runs only there stops, with its addresses, and who needs it is named', () => {
  const o = offline(A, node('rowan'));
  assert.deepEqual(names(o, 'stops').sort(), ['4 volumes', 'database', 'messages', 'restic-apps', 'uptime']);
  assert.equal(by(o, 'stops', '4 volumes').sub, 'tied to this machine: database, messages, restic-apps and uptime can start nowhere else');
  assert.match(by(o, 'stops', 'uptime').sub, /uptime\.apps\.lab\.home\.arpa/);
  assert.deepEqual(names(o, 'needs').sort(), ['automations', 'builder', 'code', 'photos']);
  assert.equal(by(o, 'needs', 'code').sub, 'needs database');
  assert.equal(by(o, 'needs', 'automations').sub, 'needs messages');
  assert.equal(by(o, 'needs', 'photos').sub, 'needs database; already down');
  assert.equal(o.line, '3 apps and 1 other workload stop, 4 lose something they need');
});

test('the way in: read from the address and ports a Gateway reports, said once', () => {
  const o = offline(A, node('birch')), way = o.stops.filter((x) => /hostnames/.test(x.t));
  assert.deepEqual(way.map((x) => [x.t, x.sub]), [['8 hostnames', 'through Service traefik']]);
  assert.ok(o.stops.every((x) => x === way[0] || !/\.apps\./.test(x.sub)));
});

test('a node: a Service with no pod behind it, and what is still published elsewhere', () => {
  const o = offline(A, node('alder'));
  assert.equal(by(o, 'stops', 'Service kubernetes').sub, 'no endpoint left');
  assert.deepEqual(o.stays.map((x) => [x.t, x.sub]), [['9 LoadBalancer Services', 'still published at 192.168.50.11']]);
  assert.ok(!names(o, 'stops').includes('photos'), 'photos is already down: it cannot stop again');
  assert.equal(o.line, '3 other workloads and Service kubernetes stop');
});

test('what is not an app is a workload, and those share one line', () => {
  const o = offline(A, node('cedar')), rest = o.stops.find((x) => /workloads/.test(x.t));
  assert.equal(rest.t, '5 other workloads');
  assert.match(rest.sub, /metrics-server/);
  assert.equal(o.line, '3 apps and 5 other workloads stop, builder loses something it needs');
});

test('what points at a Service with nothing behind it is named, with the field that matters', () => {
  const pod = (re) => offline(A, A.pods.find((p) => re.test(p.name) && !p.svclb).id);
  assert.equal(pod(/^coredns/).line, 'Service kube-dns stops');
  assert.equal(pod(/^k8s-gateway/).line, 'published port 53 stops');
  const k = pod(/^kyverno-admission/);
  assert.equal(k.line, 'Service kyverno-svc and 2 admission webhooks stop');
  assert.equal(by(k, 'stops', '2 admission webhooks').sub, 'failurePolicy Fail: kyverno-resource-validating-webhook-cfg, kyverno-resource-mutating-webhook-cfg');
  assert.equal(by(pod(/^metrics-server/), 'stops', 'v1beta1.metrics.k8s.io').sub, 'APIService');
});

test('it knows no product: names and wording come from the cluster, not from here', () => {
  const src = fs.readFileSync(new URL('../src/data/offline.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /traefik|coredns|kube-dns|k8s.gateway|kyverno|cert-manager|flux|nginx|kube-system/i);
});

test('any cluster: another ingress controller, no Jarvis', () => {
  const lb = (ns, name, wl, ports, ip) => ({ kind: 'Service', metadata: meta(name, ns), spec: { type: 'LoadBalancer', selector: { app: wl }, ports: ports.map((port) => ({ port })) }, status: { loadBalancer: { ingress: [{ ip }] } } });
  const items = [...nodes, mk.ns('edge'), mk.pod('edge', 'entry', 0, 'a'), lb('edge', 'entry-lb', 'entry', [80, 443], '198.51.100.7'), mk.ns('shop'), mk.pod('shop', 'web', 0, 'b'), mk.svc('shop', 'web', 'web'), mk.pod('shop', 'db', 0, 'b'), mk.svc('shop', 'db', 'db'),
    { kind: 'Ingress', metadata: meta('web', 'shop'), spec: { ingressClassName: 'other', rules: [{ host: 'shop.example', http: { paths: [{ backend: { service: { name: 'web', port: { number: 80 } } } }] } }] }, status: { loadBalancer: { ingress: [{ ip: '198.51.100.7' }] } } }];
  const o = offline(analyze(items), 'node:a');
  assert.deepEqual(o.stops.map((x) => [x.t, x.sub]), [['shop.example', 'through Service entry-lb'], ['entry', '']]);
  assert.match(o.line, /^1 workload and 1 hostname stop$/);
  const b = offline(analyze(items), 'node:b');
  assert.deepEqual(b.stops.map((x) => [x.t, x.sub]), [['web', 'shop.example'], ['db', '']]);
  assert.equal(offline(analyze(items), 'pod:shop/db-0').line, 'Service db stops');
  // two Services could be the way in: then it does not say
  assert.deepEqual(names(offline(analyze([...items, lb('edge', 'entry-2', 'entry', [80], '198.51.100.7')]), 'node:a'), 'stops'), ['entry']);
});

test('one thing is named in the line, several are counted', () => {
  assert.equal(offline(A, 'app:app-chat/chat').line, 'chat.apps.lab.home.arpa stops');
  assert.equal(offline(A, 'pod:platform-backups/' + Object.keys(A.R).find((k) => /restic-apps-/.test(k)).split('/')[1]).line, 'Service restic-apps stops');
  assert.equal(offline(A, node('maple')).line, '5 apps and 7 other workloads stop, chat loses something it needs');
  assert.equal(offline(A, 'app:app-messages/messages').line, 'published ports 1883 and 8883 stop, automations loses something it needs');
  assert.equal(offline(A, 'app:app-database/database').line, 'Service database stops, 3 apps lose something they need');
});

test('another ready copy keeps running; one that is not ready does not count', () => {
  const at = (ready) => analyze([...nodes, mk.ns('app-web', 'web'), mk.pod('app-web', 'web', 0, 'a'), mk.pod('app-web', 'web', 1, 'b', { ready }), mk.svc('app-web', 'web', 'web'), mk.route('app-web', 'web.lan', 'web')]);
  const two = offline(at(true), 'node:a');
  assert.deepEqual([names(two, 'stops'), names(two, 'stays')], [[], ['web']]);
  assert.match(two.stays[0].sub, /\bb\b/);
  assert.equal(two.line, 'nothing stops');
  const one = offline(at(false), 'node:a');
  assert.deepEqual([names(one, 'stops'), names(one, 'stays')], [['web'], []]);
  assert.equal(offline(at(true), 'pod:app-web/web-0').line, 'nothing stops: another copy is running');
});

test('a DaemonSet has a pod on every node, so one node less is not worth a line', () => {
  const B = analyze([...nodes, mk.ns('sys'), mk.pod('sys', 'agent', 0, 'a', { owner: 'DaemonSet' }), mk.pod('sys', 'agent', 1, 'b', { owner: 'DaemonSet' })]);
  const o = offline(B, 'node:a');
  assert.deepEqual([o.stops, o.stays], [[], []]);
});

test('needs are followed to those who need them, and a loop ends', () => {
  const B = analyze([...nodes, ...['db', 'git', 'ci', 'x'].flatMap((n, i) => [mk.ns(`app-${n}`, n), mk.pod(`app-${n}`, n, 0, i ? 'b' : 'a'), mk.svc(`app-${n}`, n, n)]),
    mk.need('app-git', 'database', 'app-db', 'db'), mk.need('app-ci', 'git', 'app-git', 'git'), mk.need('app-git', 'runner', 'app-ci', 'ci')]);
  const o = offline(B, 'pod:app-db/db-0');
  assert.deepEqual(o.needs.map((x) => [x.t, x.sub]), [['git', 'needs db'], ['ci', 'needs git, which needs db']]);
  assert.equal(o.line, 'Service db stops, 2 apps lose something they need');
});

test('a need is only lost when none of the pods it points at is left', () => {
  const B = analyze([...nodes, mk.ns('app-db', 'db'), mk.pod('app-db', 'db', 0, 'a'), mk.pod('app-db', 'db', 1, 'b'), mk.ns('app-git', 'git'), mk.pod('app-git', 'git', 0, 'c'), mk.need('app-git', 'database', 'app-db', 'db')]);
  assert.deepEqual(offline(B, 'node:a').needs, []);
});

test('a Service: its addresses and the needs that go through it; another Service in front of the same pods is not blamed', () => {
  const B = analyze([...nodes, mk.ns('app-db', 'db'), mk.pod('app-db', 'db', 0, 'a'), mk.svc('app-db', 'main', 'db'), mk.svc('app-db', 'admin', 'db'), mk.route('app-db', 'admin.lan', 'admin'),
    mk.ns('app-git', 'git'), mk.pod('app-git', 'git', 0, 'c'), mk.need('app-git', 'database', 'app-db', 'db', 'app-db/main:80/TCP')]);
  assert.deepEqual(names(offline(B, 'svc:app-db/main'), 'needs'), ['git']);
  assert.deepEqual(names(offline(B, 'svc:app-db/main'), 'stops'), []);
  assert.deepEqual(names(offline(B, 'svc:app-db/admin'), 'needs'), []);
  assert.deepEqual(names(offline(B, 'svc:app-db/admin'), 'stops'), ['admin.lan']);
});

test('a hostname with a second Service behind it says how many are lost', () => {
  const B = analyze([...nodes, mk.ns('app-w', 'w'), mk.pod('app-w', 'ui', 0, 'a'), mk.pod('app-w', 'api', 0, 'b'), mk.svc('app-w', 'ui', 'ui'), mk.svc('app-w', 'api', 'api'), mk.route('app-w', 'w.lan', ['ui', 'api'])]);
  const o = offline(B, 'svc:app-w/api');
  assert.deepEqual(o.stops.map((x) => [x.t, x.sub]), [['w.lan', '1 of 2 Services behind it']]);
});

test('nothing known to depend on it: say so, without promising', () => {
  assert.match(offline(A, 'node:' + node('rowan').slice(5)).line, /stop/);
  const B = analyze([...nodes, mk.ns('app-x', 'x'), mk.pod('app-x', 'x', 0, 'a')]);
  assert.equal(offline(B, 'pod:app-x/x-0').line, 'nothing else is affected, as far as Atlas can see');
});

test('no answer for what is already down, finished, or not one of these kinds', () => {
  assert.equal(offline(A, 'app:app-photos/photos'), null);
  assert.equal(offline(A, 'ns:app-chat'), null);
  assert.equal(offline(A, 'nope'), null);
  const B = analyze([...WHOLE, mk.node('a', '192.0.2.1', {}, false), mk.ns('j'), mk.pod('j', 'job', 0, 'a', { ready: false, phase: 'Succeeded' })]);
  assert.equal(offline(B, 'node:a'), null);
  assert.equal(offline(B, 'pod:j/job-0'), null);
});

test('every id it names is something Atlas can select', () => {
  for (const r of Object.values(A.R).filter((x) => ['Node', 'App', 'Service', 'Pod'].includes(x.kind))) {
    const o = offline(A, r.id);
    if (o) for (const x of [...o.stops, ...o.needs, ...o.stays]) if (x.id) assert.ok(A.R[x.id] || A.nsMap[x.id.replace(/^flux:/, '')]?.fluxN, `${r.id}: ${x.id}`);      // or a namespace's Flux token, drawn where it has Flux objects
  }
});
