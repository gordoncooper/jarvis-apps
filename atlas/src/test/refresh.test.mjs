// A page left open takes in a fresh snapshot every few minutes: what is the same stays where it is, and what is selected stays selected.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/data/analyze.js';
import { createStore } from '../src/core/store.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { layout } from '../src/world/layout.js';

/** The sample cluster read again later: what Kubernetes writes on its own has moved on, nothing else. */
const later = (items = sampleCluster().items) => items.map((o) => {
  const c = structuredClone(o), t = '2027-01-01T00:00:00Z';
  c.metadata.resourceVersion = '999';
  for (const m of c.metadata.managedFields || []) m.time = t;
  if (c.kind === 'Node') for (const x of c.status.conditions || []) x.lastHeartbeatTime = t;
  return c;
});

test('nothing changed: everything stands where it stood', () => {
  const at = (items) => JSON.stringify(layout(analyze(items), { hardware: true }));
  assert.equal(at(later()), at(sampleCluster().items));
});

test('a fresh snapshot keeps the selection, unless what was selected is gone', () => {
  const pod = 'pod:app-chat/' + sampleCluster().items.find((o) => o.kind === 'Pod' && o.metadata.namespace === 'app-chat').metadata.name;
  const after = (id, items) => { const S = createStore(); S.setCluster(sampleCluster().items); S.select(id); let told; S.on('select', (e) => (told = e.id)); S.setCluster(items, S.source, { preserve: true }); return [S.sel, told]; };
  for (const id of [pod, 'ns:app-chat', 'ext:public', 'edge:web|a>b', 'bus:np']) assert.deepEqual(after(id, later()), [id, undefined]);
  assert.deepEqual(after(pod, later().filter((o) => o.kind !== 'Pod' || o.metadata.namespace !== 'app-chat')), [null, null]);      // and says so, so its card closes
});
