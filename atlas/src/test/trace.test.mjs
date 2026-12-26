// A traced path: every step is one an object records, and what is beside the path stays off it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { createNet, START_LAYERS } from '../src/world/net.js';

const meta = (ns, name, more = {}) => ({ name, namespace: ns, ...more });
const node = (name, i, api) => ({ kind: 'Node', metadata: { name }, status: { addresses: [{ type: 'InternalIP', address: `192.0.2.${i}` }], conditions: [{ type: 'Ready', status: 'True' }] } });
const pod = (ns, name, on = 'n1', app = name) => ({ kind: 'Pod', metadata: meta(ns, name, { labels: { app } }), spec: { nodeName: on, containers: [{ image: 'x' }] }, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }] } });
const svc = (ns, name, app = name, more = {}, lb = []) => ({ kind: 'Service', metadata: meta(ns, name), spec: { selector: { app }, ports: [{ port: 80 }], ...more }, status: { loadBalancer: { ingress: lb.map((ip) => ({ ip })) } } });
const route = (ns, name, host, to, parent = 'gw') => ({ kind: 'HTTPRoute', metadata: meta(ns, name), spec: { hostnames: [host], parentRefs: [{ name: parent, namespace: 'edge' }], rules: [{ backendRefs: to.map((n) => ({ name: n, port: 80 })) }] } });
const door = [node('n1', 1), node('n2', 2), pod('edge', 'proxy', 'n2'), svc('edge', 'proxy', 'proxy', { type: 'LoadBalancer', ports: [{ port: 80 }, { port: 443 }] }, ['192.0.2.2']),
  { kind: 'Gateway', metadata: meta('edge', 'gw'), spec: { listeners: [{ name: 'web', port: 443, protocol: 'HTTPS' }] }, status: { addresses: [{ value: '192.0.2.2' }] } }];
const need = (ns, name, from, app) => ({ kind: 'NetworkPolicy', metadata: meta(ns, `env-need-${name}`, { annotations: { 'hosting.jarvis.io/copied-from': `${from}:80/TCP` } }), spec: { podSelector: app ? { matchLabels: { app } } : {}, policyTypes: ['Egress'], egress: [] } });
const netOf = (items) => createNet(analyze(items), { state: { lens: 'combined', layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }, has: () => true, edges: () => [], pinInfo: () => null });
/** The path as text: what stands side by side in one step is joined by +. */
const path = (items, id) => netOf(items).tracePath(id)?.hops.reduce((s, h) => s + (s ? (h.with ? ' + ' : ' > ') : '') + h.label, '') ?? null;

const many = [node('n1', 1), pod('sys', 'a'), pod('sys', 'b'), pod('sys', 'c'), svc('sys', 'a'), svc('sys', 'b'), svc('sys', 'b-hook', 'b')];

test('a pod\'s path holds the Services in front of it, not the others in its namespace', () => {
  assert.equal(path(many, 'pod:sys/a'), 'Service · a > a');
  assert.equal(path(many, 'pod:sys/b'), 'Service · b + Service · b-hook > b', 'two Services in front of one pod stand side by side');
  const t = netOf(many).tracePath('pod:sys/a');
  assert.deepEqual(t.edges.map((f) => f.ids), [['svc:sys/a', 'pod:sys/a']]);
  assert.ok(!t.ids.has('svc:sys/b') && !t.ids.has('pod:sys/b'));
});

test('a pod nothing leads to, and that declares no need, has no path', () => {
  assert.equal(path(many, 'pod:sys/c'), null);
  assert.equal(path(many, 'node:n1'), null);
});

test('hostnames: only the routes that end at this Service, from any namespace', () => {
  const items = [...door, pod('app', 'a'), pod('app', 'b'), svc('app', 'a'), svc('app', 'b'), route('app', 'ra', 'a.example', ['a']), route('app', 'rb', 'b.example', ['b'])];
  assert.equal(path(items, 'pod:app/a'), 'Router · LAN > Gateway · gw > a.example > Service · a > a');
  assert.equal(path(items, 'svc:app/b'), 'Router · LAN > Gateway · gw > b.example > Service · b > b');
  assert.equal(path(items, 'rt:app/ra'), 'Router · LAN > Gateway · gw > a.example > Service · a > a');
  const hop = netOf(items).tracePath('pod:app/a').hops[1];
  assert.equal(hop.sub, 'through Service proxy', 'no listener is named, so none is claimed');
});

test('a LoadBalancer Service beside a pod it does not lead to does not bring the router in', () => {
  const items = [...door, pod('edge', 'other'), svc('edge', 'other')];
  assert.equal(path(items, 'pod:edge/other'), 'Service · other > other');
  assert.equal(path(items, 'pod:edge/proxy'), 'Router · LAN > Service · proxy > proxy');
  assert.ok(!netOf(items).tracePath('pod:edge/other').ids.has('lab:router'));
});

test('what the API server calls: webhooks and APIServices, counted', () => {
  const api = [svc('default', 'kubernetes', 'none'), { kind: 'EndpointSlice', metadata: meta('default', 'kubernetes', { labels: { 'kubernetes.io/service-name': 'kubernetes' } }), ports: [{ port: 6443 }], endpoints: [{ addresses: ['192.0.2.1'] }] }];
  const hook = (name) => ({ kind: 'ValidatingWebhookConfiguration', metadata: { name }, webhooks: [{ name, clientConfig: { service: { namespace: 'sys', name: 'a' } } }] });
  const items = [...many, ...api, hook('h1'), hook('h2'), { kind: 'APIService', metadata: { name: 'v1.x' }, spec: { service: { namespace: 'sys', name: 'b' } } }];
  const t = netOf(items).tracePath('pod:sys/a');
  assert.equal(path(items, 'pod:sys/a'), 'API server > Service · a > a');
  assert.equal(t.hops[0].sub, 'calls 2 admission webhooks');
  assert.equal(netOf(items).tracePath('pod:sys/b').hops[0].sub, 'calls APIService v1.x, at Service b', 'of two Services, the one it calls');
  assert.deepEqual(t.edges.map((f) => f.k), ['hook', 'back']);
});

test('two ways in stand side by side: neither comes after the other', () => {
  const api = [svc('default', 'kubernetes', 'none'), { kind: 'EndpointSlice', metadata: meta('default', 'kubernetes', { labels: { 'kubernetes.io/service-name': 'kubernetes' } }), ports: [{ port: 6443 }], endpoints: [{ addresses: ['192.0.2.1'] }] }];
  const items = [...door, ...api, pod('edge', 'm'), svc('edge', 'm'), { kind: 'APIService', metadata: { name: 'v1.m' }, spec: { service: { namespace: 'edge', name: 'm' } } }];
  assert.equal(path(items, 'ns:edge'), 'Router · LAN + API server > Service · proxy + Service · m > proxy + m');
});

test('who declares a need for it leads to it', () => {
  const items = [node('n1', 1), pod('app', 'web'), pod('bot', 'bot'), pod('llm', 'llm'), svc('llm', 'llm'), pod('llm', 'other'), svc('llm', 'other'), need('app', 'model', 'llm/llm'), need('bot', 'brain', 'llm/llm')];
  assert.equal(path(items, 'pod:llm/llm'), 'app + bot > Service · llm > llm');
  const t = netOf(items).tracePath('pod:llm/llm');
  assert.deepEqual(t.hops.slice(0, 2).map((h) => [h.id, h.sub]), [['pod:app/web', 'declares a need for it (model)'], ['pod:bot/bot', 'declares a need for it (brain)']]);
  assert.ok(t.edges.some((f) => f.ids.join() === 'pod:app/web,svc:llm/llm'));
  assert.equal(path(items, 'pod:llm/other'), 'Service · other > other');
});

test('a port is named once, whatever its protocols', () => {
  const items = [node('n1', 1), pod('sys', 'dns'), svc('sys', 'dns', 'dns', { ports: [{ port: 53, protocol: 'UDP' }, { port: 53, protocol: 'TCP' }, { port: 9153 }] })];
  assert.equal(netOf(items).tracePath('pod:sys/dns').hops[0].sub, ':53, :9153');
});

test('needs: those that select this pod, each saying whose it is', () => {
  const items = [node('n1', 1), pod('app', 'web'), pod('app', 'job'), svc('app', 'web'), pod('llm', 'llm'), svc('llm', 'llm'), pod('db', 'db'), svc('db', 'db'), need('app', 'model', 'llm/llm', 'web'), need('llm', 'store', 'db/db')];
  assert.equal(path(items, 'pod:app/web'), 'Service · web > web > Need · model > Service · llm > llm > Need · store > Service · db > db');
  assert.deepEqual(netOf(items).tracePath('pod:app/web').hops.filter((h) => h.kind === 'need').map((h) => h.sub), ['declared by app', 'declared by llm']);
  assert.equal(path(items, 'pod:app/job'), null, 'the policy does not select it');
});

test('a whole namespace: Services side by side, then the pods behind them; a pod behind none is not on a path', () => {
  assert.equal(path(many, 'ns:sys'), 'Service · a + Service · b + Service · b-hook > a + b');
  assert.deepEqual(netOf(many).tracePath('ns:sys').hops.slice(3).map((h) => h.sub), ['on n1 · behind a', 'on n1 · behind b, b-hook']);
  assert.equal(path([node('n1', 1), pod('sys', 'a'), pod('sys', 'b')], 'ns:sys'), null, 'pods beside each other are no path');
});

test('the sample: every step of every pod\'s path is one its objects record', () => {
  const A = analyze(sampleCluster().items), net = createNet(A, { state: { lens: 'combined', layers: { ...START_LAYERS }, colorBy: 'kind', dnsEdges: true, physCount: 0 }, has: () => true, edges: () => [], pinInfo: () => null });
  let traced = 0;
  for (const p of A.pods) {
    const t = net.tracePath(p.id); if (!t) continue; traced++;
    for (const h of t.hops.slice(0, t.hops.findIndex((x) => x.id === p.id))) if (h.kind === 'svc') assert.ok(p.svcs.some((s) => s.id === h.id), `${h.label} is in front of ${p.name}`);
    for (const h of t.hops) if (h.kind === 'route') assert.ok(A.R[h.id].backs.some((b) => p.svcs.includes(A.svcBy(b.ns, b.svc))), `${h.label} ends at ${p.name}`);
  }
  assert.ok(traced > 8);
});
