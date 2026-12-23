// Where things stand: machines large on a wide screen, nothing on top of anything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { layout, layerOf } from '../src/world/layout.js';

const nodes = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'Node', metadata: { name: `n${i + 1}` }, spec: {}, status: { addresses: [{ type: 'InternalIP', address: `192.0.2.${i + 1}` }], conditions: [{ type: 'Ready', status: 'True' }] } }));

test('machines stand apart, in rows no wider than they need to be', () => {
  for (const [n, rows] of [[1, 1], [4, 1], [6, 2], [7, 2], [30, 4]]) {
    const L = layout(analyze(nodes(n))), ps = Object.values(L.nodes);
    assert.equal(new Set(ps.map((p) => p.z)).size, rows, `${n} nodes`);
    ps.forEach((p, i) => ps.slice(i + 1).forEach((q) => assert.ok(Math.abs(p.x - q.x) >= 6 || Math.abs(p.z - q.z) >= 6)));
  }
});

test('decks never overlap, and everything runs front to back', () => {
  const A = analyze(sampleCluster().items), L = layout(A, { hardware: true }), back = Math.min(...Object.values(L.nodes).map((p) => p.z));
  for (const d of L.decks) assert.ok(d.z + d.d / 2 < back - 3, d.id);
  L.decks.forEach((a, i) => L.decks.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2, `${a.id} ${b.id}`)));
  const order = [L.ext.wan.z, Math.max(...Object.values(L.nodes).map((p) => p.z)), Math.max(...L.decks.map((d) => d.z)), Math.min(...L.decks.map((d) => d.z)), ...[L.ext.resolver, L.ext.public, ...L.ext.cidrs].map((e) => e.z).sort((a, b) => b - a)];
  assert.deepEqual(order, order.slice().sort((a, b) => b - a), 'router, machines, namespaces, destinations: front to back');
});

test('the pods on a node stand layer by layer', () => {
  const A = analyze(sampleCluster().items), L = layout(A);
  for (const n of A.nodes) {
    const row = n.pods.filter((p) => !p.svclb).sort((a, b) => L.podFloor[a.id].z - L.podFloor[b.id].z || L.podFloor[a.id].x - L.podFloor[b.id].x).map((p) => layerOf(A.nsMap[p.ns]));
    assert.deepEqual(row, row.slice().sort());
  }
});
