// The lab layout contract: the sample passes, and each kind of mistake is named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLab, assertLab, LAB_MODELS, LAB_SCHEMA, registerModel, synthesizeLab } from '../src/data/lab.js';
import { SAMPLE_LAB } from '../src/data/sample-lab.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { httpSource } from '../src/data/source.js';
import { createStore } from '../src/core/store.js';

const copy = () => structuredClone(SAMPLE_LAB);
const errorsOf = (lab) => validateLab(lab).errors.join('\n');

test('the sample layout is valid', () => {
  assert.deepEqual(validateLab(SAMPLE_LAB), { ok: true, errors: [] });
});

test('not a layout at all', () => {
  assert.equal(validateLab(null).ok, false);
  assert.match(errorsOf({ schema: 'jarvis.lab/2', devices: [], links: [] }), /schema: expected "jarvis.lab\/1"/);
  assert.match(errorsOf({ schema: LAB_SCHEMA }), /devices: expected an array/);
});

test('devices: unknown model, duplicate key, duplicate IP, a switch as a node', () => {
  const a = copy(); a.devices[0].model = 'toaster';
  assert.match(errorsOf(a), /devices\[0\]\.model: unknown model "toaster"/);
  const b = copy(); b.devices[1].key = b.devices[0].key;
  assert.match(errorsOf(b), /devices\[1\]\.key: "alder" is used twice/);
  const c = copy(); c.devices[1].node.ip = c.devices[0].node.ip;
  assert.ok(errorsOf(c).includes(`devices[1].node.ip: ${c.devices[0].node.ip} is used twice`));
  const d = copy(); d.devices.find((x) => x.key === 'fast').node = { ip: '10.0.0.9' };
  assert.match(errorsOf(d), /a switch is not a cluster node/);
});

test('links: missing device, wrong port, a port cabled twice, wrong ends, two routers', () => {
  const a = copy(); a.links[0].b = ['sw9', 'port_1'];
  assert.match(errorsOf(a), /links\[0\]\.b\[0\]: no device "sw9"/);
  const b = copy(); b.links[0].b = ['fast', 'port_9'];
  assert.match(errorsOf(b), /links\[0\]\.b\[1\]: switch-8x2g5 has no port "port_9"/);
  const c = copy(); c.links[1].b = ['fast', 'port_1'];
  assert.match(errorsOf(c), /fast\/port_1 is already cabled/);
  const d = copy(); d.links[0] = { kind: 'eth', a: ['fast', 'port_1'], b: ['slow', 'port_3'], speed: '1g' };
  assert.match(errorsOf(d), /an eth link runs from a node \(a\) to a switch port \(b\)/);
  const e = copy(); e.links.push({ kind: 'wan', a: ['slow', 'port_3'], peer: 'Second router' });
  assert.match(errorsOf(e), /at most one wan link/);
});

test('assertLab throws one error listing every problem', () => {
  const a = copy(); a.devices[0].model = 'toaster'; a.links[0].speed = '40g';
  assert.throws(() => assertLab(a), (e) => /Invalid lab layout/.test(e.message) && /devices\[0\]\.model/.test(e.message) && /links\[0\]\.speed/.test(e.message) && e.errors.length >= 2);
  assert.equal(assertLab(SAMPLE_LAB), SAMPLE_LAB);
});

test('contributors can register additional hardware models such as minipc-2', () => {
  registerModel('minipc-2', { kind: 'node', label: 'Mini PC 2', ports: ['eth0', 'eth1'] });
  try {
    const custom = copy();
    custom.devices[0].model = 'minipc-2';
    custom.links[0].a = [custom.devices[0].key, 'eth1'];
    assert.deepEqual(validateLab(custom), { ok: true, errors: [] });
  } finally {
    delete LAB_MODELS['minipc-2'];
  }
});

test('synthesizeLab builds a valid logical Hardware layout for 1..7 nodes with GPUs and optional model labels', () => {
  registerModel('minipc-2', { kind: 'node', label: 'Mini PC 2', ports: ['eth0'] });
  try {
    const A = {
      nodes: [
        { name: 'node3.home.lan', short: 'node3', ip: '192.0.2.13', labels: { 'atlas.jarvis.io/model': 'minipc-2' }, gpus: [{ product: 'Sample GPU 16G', memory: '16Gi' }] },
        { name: 'node1.home.lan', short: 'node1', ip: '192.0.2.11', labels: { 'atlas.jarvis.io/model': 'nonexistent' }, gpus: [] },
        { name: 'node2.home.lan', short: 'node2', ip: '192.0.2.12', labels: {}, gpus: [{ product: 'Sample GPU 8G', memory: '8Gi' }] },
      ],
    };
    const lab = synthesizeLab(A);
    assert.deepEqual(validateLab(lab), { ok: true, errors: [] });
    assert.equal(lab.synthetic, true);
    const nodes = lab.devices.filter((d) => d.node);
    const sws = lab.devices.filter((d) => !d.node);
    assert.deepEqual(nodes.map((d) => d.name), ['node1', 'node2', 'node3']);
    assert.equal(nodes[0].model, 'minipc-1');
    assert.equal(nodes[2].model, 'minipc-2');
    assert.deepEqual(nodes[2].extras, [{ name: 'Sample GPU 16G (16Gi)' }]);
    assert.equal(sws.length, 1);
    assert.equal(lab.links.filter((l) => l.kind === 'eth').length, 3);
    assert.equal(lab.links.filter((l) => l.kind === 'wan').length, 1);
  } finally {
    delete LAB_MODELS['minipc-2'];
  }
});

test('synthesizeLab chains switches automatically when a cluster has more than 7 nodes', () => {
  const A = {
    nodes: Array.from({ length: 10 }, (_, i) => ({
      name: `node${i + 1}.home.lan`,
      short: `node${i + 1}`,
      ip: `192.0.2.${11 + i}`,
      labels: {},
      gpus: [],
    })),
  };
  const lab = synthesizeLab(A);
  assert.deepEqual(validateLab(lab), { ok: true, errors: [] });
  const sws = lab.devices.filter((d) => !d.node);
  assert.equal(sws.length, 2);
  assert.equal(lab.links.filter((l) => l.kind === 'eth').length, 10);
  assert.equal(lab.links.filter((l) => l.kind === 'uplink').length, 1);
  assert.equal(lab.links.filter((l) => l.kind === 'wan').length, 1);
});

test("a lab.json with mistakes leaves the inferred shelf, and the console names each one", async () => {
  const lab = { ...copy(), arrangement: 'pile' }, said = [], was = { fetch: globalThis.fetch, error: console.error };
  lab.devices[0].model = 'no-such-box';
  const answers = { '/api/cluster': sampleCluster(), './lab.json': lab };
  globalThis.fetch = async (url) => (answers[url] ? Response.json(answers[url]) : new Response('', { status: 503 }));
  console.error = (...a) => said.push(a.join(' '));
  const store = createStore(), source = httpSource('/api');
  try { await source.start(store); } finally { source.stop(); globalThis.fetch = was.fetch; console.error = was.error; }
  assert.equal(store.lab.synthetic, true);
  assert.equal(said.length, 1);
  assert.match(said[0], /lab\.json/); assert.match(said[0], /no-such-box/); assert.match(said[0], /arrangement/);
});
