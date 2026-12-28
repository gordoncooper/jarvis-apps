// Where a path begins and ends: at the thing it is about.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { createNet, EK } from '../src/world/net.js';
import { sampleCluster } from '../src/data/sample-cluster.js';

const meta = (name, namespace, more = {}) => ({ name, namespace, creationTimestamp: '2026-01-01T00:00:00Z', ...more });
const ns = (name, labels = {}) => ({ kind: 'Namespace', metadata: meta(name, undefined, { labels: { 'kubernetes.io/metadata.name': name, ...labels } }) });
const pod = (namespace, name, ip) => ({ kind: 'Pod', metadata: meta(name, namespace, { labels: { app: name.replace(/-\d$/, '') } }), spec: { containers: [{ image: 'x', ports: [{ containerPort: 80 }] }] }, status: { phase: 'Running', podIP: ip, conditions: [{ type: 'Ready', status: 'True' }] } });
const svc = (namespace, name, spec = {}) => ({ kind: 'Service', metadata: meta(name, namespace), spec: { type: 'ClusterIP', clusterIP: '10.0.0.1', selector: { app: name }, ports: [{ port: 80 }], ...spec } });
const pol = (namespace, name, spec) => ({ kind: 'NetworkPolicy', metadata: meta(name, namespace), spec });
const only = (app) => ({ podSelector: { matchLabels: { app } } });
const open = (items, lens = 'combined') => {
  const A = analyze(items), layers = Object.fromEntries(Object.keys(EK).map((k) => [k, 1])), state = { lens, layers, colorBy: 'kind', physCount: 0 };
  let drawn = [];
  const net = createNet(A, { state, has: (id) => !!A.R[id] || id === 'ext:public', edges: () => drawn, pinInfo: () => null });
  drawn = net.lensEdges(lens).map((f) => Object.assign(f, { key: `${f.k}|${f.ids.join('>')}` }));
  return { A, net, drawn, of: (k) => drawn.filter((f) => f.k === k).map((f) => f.ids.join(' > ')) };
};
/* shop has two kinds of pods, and only web may be reached, by whatever runs in ops, which may send anywhere */
const SHOP = [ns('shop'), ns('ops'), pod('shop', 'web-0', '10.1.0.1'), pod('shop', 'db-0', '10.1.0.2'), svc('shop', 'web'), svc('shop', 'db'),
  pol('shop', 'closed', { podSelector: {}, policyTypes: ['Ingress', 'Egress'] }),
  pol('shop', 'web', { ...only('web'), policyTypes: ['Ingress'], ingress: [{ from: [{ namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'ops' } } }] }] })];
const ONE = [...SHOP, pod('ops', 'probe-0', '10.2.0.1')], TWO = [...ONE, pod('ops', 'agent-0', '10.2.0.2')];

test('a path about one pod ends at that pod; one about several ends at their deck, and knows which', () => {
  assert.deepEqual(open(ONE).of('reach'), ['pod:ops/probe-0 > pod:shop/web-0']);
  const { drawn, of } = open(TWO);
  assert.deepEqual(of('reach'), ['ns:ops > pod:shop/web-0']);
  assert.deepEqual(drawn.find((f) => f.k === 'reach').meta.who.map((w) => w.map((p) => p.name)), [['probe-0', 'agent-0'], ['web-0']]);
  assert.deepEqual([open(ONE).of('open'), of('open')], [['pod:ops/probe-0 > ext:public'], ['ns:ops > ext:public']]);
});

test('two policies for two pods are two paths, each from its own', () => {
  const out = (app) => pol('shop', `out-${app}`, { ...only(app), policyTypes: ['Egress'], egress: [{ to: [{ ipBlock: { cidr: '0.0.0.0/0' } }] }] });
  assert.deepEqual(open([...ONE, out('web'), out('db')]).of('net').sort(), ['pod:shop/db-0 > ext:public', 'pod:shop/web-0 > ext:public']);
});

test('Combined draws every Service to its pods; Exposure only what is published or has a route', () => {
  assert.deepEqual(open(ONE).of('back'), ['svc:shop/web > pod:shop/web-0', 'svc:shop/db > pod:shop/db-0']);
  const route = { apiVersion: 'gateway.networking.k8s.io/v1', kind: 'HTTPRoute', metadata: meta('web', 'shop'), spec: { rules: [{ backendRefs: [{ name: 'web', port: 80 }] }] } };
  assert.deepEqual(open([...ONE, route], 'exposure').of('back'), ['svc:shop/web > pod:shop/web-0']);
  const { A, drawn } = open(sampleCluster().items);
  for (const s of A.svcs) for (const p of s.backs) assert.ok(drawn.some((f) => f.k === 'back' && f.ids[0] === s.id && f.ids[1] === p.id), `${s.id} to ${p.id}`);
});

test('what is selected lights the paths it is part of', () => {
  const app = { apiVersion: 'hosting.jarvis.io/v1alpha1', kind: 'App', metadata: meta('store', 'shop'), spec: {} }, { net } = open([...TWO, app]), lit = (id) => net.edgesFor(id).map((f) => f.key);
  assert.deepEqual(lit('pod:ops/agent-0'), ['reach|ns:ops>pod:shop/web-0', 'open|ns:ops>ext:public'], 'a pod among several');
  assert.deepEqual([...net.neighbors('pod:ops/agent-0')].filter((x) => x.startsWith('pod:')).sort(), ['pod:ops/agent-0', 'pod:shop/web-0'], 'and not the pods beside it');
  assert.ok(lit('app:shop/store').length >= 3);
  assert.deepEqual(lit('app:shop/store'), lit('ns:shop'), 'an App: what its namespace has');
});

test('a path named in a list is one that is drawn', () => {
  for (const items of [ONE, TWO, sampleCluster().items]) {
    const { net, drawn } = open(items, 'reach'), named = net.lensPanel('reach').sections.find((s) => s.id === 'paths').blocks[0].items.map((r) => r.id);
    assert.ok(named.length);
    for (const id of named) { assert.ok(drawn.some((f) => `edge:${f.key}` === id), id); assert.match(net.describe(id).rows.find(([k]) => k === 'Pods')[1], /^\d+ of \d+ in [\w-]+ may open connections to \d+ of \d+ in [\w-]+$/); }
  }
});
