// Data in: parsing kubectl output, the analysis, the store's join of lab devices to nodes, telemetry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { itemsOf, DUMP_COMMAND, createStatsAdapter } from '../src/data/source.js';
import { analyze, isPrivate } from '../src/data/analyze.js';
import { sampleCluster } from '../src/data/sample-cluster.js';
import { SAMPLE_LAB } from '../src/data/sample-lab.js';
import { createSim, HISTORY } from '../src/data/sim.js';
import { createStore } from '../src/core/store.js';
import { createNet } from '../src/world/net.js';

test('itemsOf reads a List, an array, and documents back to back', () => {
  const pod = { kind: 'Pod', metadata: { name: 'a' } }, node = { kind: 'Node', metadata: { name: 'n' } };
  assert.equal(itemsOf(JSON.stringify({ kind: 'List', items: [pod, node] })).length, 2);
  assert.equal(itemsOf(JSON.stringify([pod, node])).length, 2);
  assert.equal(itemsOf(JSON.stringify(pod) + '\n' + JSON.stringify({ kind: 'List', items: [node] })).length, 2);
  assert.throws(() => itemsOf('not json'), /no Kubernetes objects/);
});

test('the dump command works on a cluster that lacks some of the kinds', () => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'dump-')), plain = 'nodes pods deployments persistentvolumes persistentvolumeclaims cronjobs';
  /* as kubectl does: a kind the cluster doesn't have fails the whole call */
  fs.writeFileSync(join(dir, 'kubectl'), `#!/bin/bash\ncase " ${plain} " in *" $2 "*) echo "{\\"kind\\":\\"List\\",\\"items\\":[{\\"kind\\":\\"$2\\",\\"metadata\\":{\\"name\\":\\"x\\"}}]}";; *) echo "error: the server doesn't have a resource type" >&2; exit 1;; esac\n`, { mode: 0o755 });
  execFileSync('bash', ['-c', DUMP_COMMAND], { cwd: dir, env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
  assert.deepEqual(itemsOf(fs.readFileSync(join(dir, 'cluster.json'), 'utf8')).map((o) => o.kind).sort(), plain.split(' ').sort());
});

test('the dump command never reads Secrets', () => {
  assert.doesNotMatch(DUMP_COMMAND, /\bsecrets?\b/i);
});

test('analysis of a stock k3s cluster and of the sample', () => {
  const k3s = analyze(JSON.parse(fs.readFileSync(new URL('./k3s-default.json', import.meta.url))).items);
  assert.ok(k3s.nodes.length >= 1 && k3s.pods.length >= 1);
  assert.ok(k3s.detect.k3s && !k3s.detect.jarvis, 'a stock k3s cluster is k3s, not Jarvis');
  const A = analyze(sampleCluster().items);
  assert.equal(A.nodes.length, 5);
  assert.ok(A.pods.length > 20);
  assert.ok(A.detect.jarvis, 'the sample is a Jarvis cluster');
  for (const n of A.nodes) assert.match(n.id, /^node:/);
});

test('the store joins lab devices to cluster nodes by InternalIP', () => {
  const store = createStore();
  store.setCluster(sampleCluster().items, { kind: 'sample', name: 'test' });
  store.setLab(SAMPLE_LAB);
  const nodes = store.lab.devices.filter((d) => d.model === 'minipc-1');
  assert.equal(nodes.length, 5);
  for (const d of nodes) { assert.match(d.id, /^node:/); assert.ok(d.nodeRec); }
  for (const d of store.lab.devices.filter((x) => x.model !== 'minipc-1')) assert.equal(d.id, 'dev:' + d.key);
  assert.throws(() => store.setLab({ ...SAMPLE_LAB, schema: 'nope' }), /Invalid lab layout/);
  assert.throws(() => store.setCluster([]), /No Nodes or Pods/);
});

test('telemetry samples have the documented shape', () => {
  const sim = createSim(SAMPLE_LAB);
  let m; for (let i = 0; i < 3; i++) m = sim.tick();
  assert.equal(typeof m.t, 'number');
  assert.deepEqual(Object.keys(m.dev).sort(), SAMPLE_LAB.devices.map((d) => d.key).sort());
  for (const key of ['cpu', 'mem', 'temp', 'rx', 'tx', 'w']) assert.equal(typeof m.dev.alder[key], 'number');
  for (const key of ['cpu', 'temp', 'net', 'w']) assert.equal(m.dev.alder.h[key].length, HISTORY);
  assert.equal(m.dev.fast.kind, 'switch');
  assert.ok(['off', '100m', '1g', '2.5g', 'fault'].includes(m.dev.fast.ports['1'].link));
  for (const key of ['watts', 'cpu', 'rx', 'tx']) assert.equal(typeof m.totals[key], 'number');
  assert.equal(m.dev.fast.ports['1'].gbps, m.dev[m.dev.fast.ports['1'].peer].rx + m.dev[m.dev.fast.ports['1'].peer].tx);
});

test('isPrivate tells private ranges from public ones', () => {
  for (const c of ['10.0.0.0/8', '10.42.1.0/24', '172.16.0.0/12', '192.168.50.10/32', '127.0.0.1']) assert.equal(isPrivate(c), true, c);
  for (const c of ['0.0.0.0/0', '8.8.8.8/32', '172.32.0.0/16', '10.0.0.0/7']) assert.equal(isPrivate(c), false, c);
});

test('optional DRA GPUs, and ValidatingAdmissionPolicies are discovered', () => {
  const items = [
    { apiVersion: 'v1', kind: 'Node', metadata: { name: 'gpu-1' }, status: { addresses: [{ type: 'InternalIP', address: '192.0.2.7' }], conditions: [{ type: 'Ready', status: 'True' }] } },
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: 'app-llm' } },
    { apiVersion: 'v1', kind: 'Pod', metadata: { name: 'llm-0', namespace: 'app-llm' }, spec: { nodeName: 'gpu-1', containers: [{ name: 'c', image: 'img' }] }, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }] } },
    { apiVersion: 'resource.k8s.io/v1', kind: 'ResourceSlice', metadata: { name: 'gpu-1-slice' }, spec: { nodeName: 'gpu-1', pool: { name: 'gpu-1' }, devices: [{ name: 'gpu-0', attributes: { type: { string: 'gpu' }, productName: { string: 'Test GPU 16G' }, driverVersion: { version: '580.1.0' } }, capacity: { memory: { value: '16Gi' } } }] } },
    { apiVersion: 'resource.k8s.io/v1', kind: 'ResourceClaim', metadata: { name: 'llm-gpu', namespace: 'app-llm' }, status: { reservedFor: [{ resource: 'pods', name: 'llm-0' }], allocation: { devices: { results: [{ pool: 'gpu-1', device: 'gpu-0' }] } } } },
    { apiVersion: 'admissionregistration.k8s.io/v1', kind: 'ValidatingAdmissionPolicy', metadata: { name: 'app-file' } },
  ];
  const A = analyze(items);
  assert.equal(A.nodes[0].gpus.length, 1);
  assert.equal(A.nodes[0].gpus[0].product, 'Test GPU 16G');
  assert.equal(A.nodes[0].gpus[0].claimedBy.id, 'pod:app-llm/llm-0');
  assert.equal(A.pods[0].gpuClaim.product, 'Test GPU 16G');
  assert.equal(A.admitPolicies.length, 1);
});

test('createStatsAdapter converts raw /stats counters into Atlas telemetry, pod rates, switch load, and history', () => {
  const adapter = createStatsAdapter();
  const lab = {
    devices: [
      { key: 'n1', model: 'minipc-1', name: 'Node 1' },
      { key: 'sw1', model: 'switch-8x2g5', name: 'Switch', capacityGbps: 8 },
    ],
    links: [{ a: ['n1', 'eth0'], b: ['sw1', 'port_1'], speed: '2.5g' }],
    byNode: { 'node-a': { key: 'n1' } },
  };
  const s1 = adapter.push({
    t: 1000,
    intervalSeconds: 15,
    nodes: {
      'node-a': {
        ip: '192.0.2.1', ready: true, cores: 4, memBytes: 16 * 1024 ** 3,
        cpuTime: '2026-01-01T00:00:00Z', cpuNanoSeconds: 10_000_000_000, cpuUsageNanoCores: 1_000_000_000,
        memWorkingSetBytes: 8 * 1024 ** 3, fsUsedBytes: 25 * 1024 ** 3, fsCapacityBytes: 100 * 1024 ** 3,
        interfaces: [
          { name: 'eno1', rxBytes: 1_000_000, txBytes: 500_000 },
          { name: 'flannel.1', rxBytes: 200_000, txBytes: 100_000 },
        ],
        gpus: [{ product: 'Test GPU', memory: '16384Mi', driver: '580.1' }],
      },
    },
    pods: {
      'app-a/web-0': { node: 'node-a', cpuTime: '2026-01-01T00:00:00Z', cpuNanoSeconds: 1_000_000_000, cpuUsageNanoCores: 200_000_000, memWorkingSetBytes: 256 * 1024 ** 2, rxBytes: 100_000, txBytes: 50_000 },
    },
  }, { lab });
  assert.equal(s1.t, 1);
  assert.equal(s1.simulated, false);
  assert.equal(s1.dev.n1.cpu, 25);
  assert.equal(s1.dev.n1.mem, 50);
  assert.equal(s1.dev.n1.disk, 25);
  assert.equal(s1.dev.n1.gpu, true);
  assert.equal(s1.dev.n1.temp, null);
  assert.equal(s1.totals.watts, null);
  assert.equal(s1.pods['app-a/web-0'].cpu_m, 200);
  assert.equal(s1.pods['app-a/web-0'].mem_mi, 256);

  // 15 seconds later: +30s of CPU across 4 cores = 50% CPU; +187.5MB eno1 rx = 0.1 Gb/s; the pod network's own interface is inside that, so it is not added
  const s2 = adapter.push({
    t: 1015,
    intervalSeconds: 15,
    nodes: {
      'node-a': {
        ip: '192.0.2.1', ready: true, cores: 4, memBytes: 16 * 1024 ** 3,
        cpuTime: '2026-01-01T00:00:15Z', cpuNanoSeconds: 40_000_000_000, cpuUsageNanoCores: 2_000_000_000,
        memWorkingSetBytes: 8 * 1024 ** 3, fsUsedBytes: 25 * 1024 ** 3, fsCapacityBytes: 100 * 1024 ** 3,
        interfaces: [
          { name: 'eno1', rxBytes: 1_000_000 + 187_500_000, txBytes: 500_000 },
          { name: 'flannel.1', rxBytes: 200_000 + 37_500_000, txBytes: 100_000 },
        ],
        gpus: [{ product: 'Test GPU', memory: '16384Mi', driver: '580.1' }],
      },
    },
    pods: {
      'app-a/web-0': { node: 'node-a', cpuTime: '2026-01-01T00:00:15Z', cpuNanoSeconds: 4_000_000_000, cpuUsageNanoCores: 200_000_000, memWorkingSetBytes: 256 * 1024 ** 2, rxBytes: 100_000 + 187_500, txBytes: 50_000 },
    },
  }, { lab });
  assert.equal(s2.t, 16);
  assert.equal(s2.dev.n1.cpu, 50);
  assert.equal(s2.dev.n1.rx, 0.1);
  assert.deepEqual([s2.totals.rx, s2.totals.tx], [0.1, 0], 'what the machines\' ports carried, each way');
  assert.equal(s2.dev.sw1.gbps, 0.1);
  assert.equal(s2.dev.n1.h.cpu.length, 16);
  assert.equal(s2.dev.n1.h.disk.length, 16);
  assert.equal(s2.dev.sw1.kind, 'switch');
  assert.equal(s2.dev.sw1.ports['1'].peer, 'n1');
  assert.equal(s2.dev.sw1.ports['1'].active, true);
  assert.equal(s2.pods['app-a/web-0'].cpu_m, 200);
  assert.equal(s2.pods['app-a/web-0'].rx_kbps, 100);
});

test('the store auto-synthesizes a valid Hardware layout when no lab.json is provided, and explicit setLab overrides it', () => {
  const store = createStore();
  store.setCluster(sampleCluster().items, { kind: 'live', name: 'This cluster' });
  assert.ok(store.lab);
  assert.equal(store.lab.synthetic, true);
  assert.equal(store.lab.devices.filter((d) => d.node).length, 5);
  assert.equal(store.lab.devices.filter((d) => !d.node).length, 1);
  for (const d of store.lab.devices.filter((x) => x.node)) assert.ok(d.nodeRec);

  store.setLab(SAMPLE_LAB);
  assert.equal(store.lab.synthetic, undefined);
  assert.equal(store.lab.name, SAMPLE_LAB.name);

  store.setLab(null);
  assert.equal(store.lab.synthetic, true);

  store.setLab(SAMPLE_LAB);
  assert.equal(store.lab.synthetic, undefined);
  store.clearLab();
  store.setCluster(sampleCluster().items, { kind: 'live', name: 'This cluster' });
  assert.equal(store.lab.synthetic, true);
});

test('createStatsAdapter preserves previous counters when kubelet stats are omitted (no counter-reset spike)', () => {
  const adapter = createStatsAdapter();
  const s1 = adapter.push({
    t: 1000,
    intervalSeconds: 15,
    nodes: {
      'node-a': {
        ip: '192.0.2.1', ready: true, cores: 4, memBytes: 16 * 1024 ** 3,
        cpuTime: '2026-01-01T00:00:00Z', cpuNanoSeconds: 10_000_000_000, cpuUsageNanoCores: 1_000_000_000,
        memWorkingSetBytes: 8 * 1024 ** 3, fsUsedBytes: 25 * 1024 ** 3, fsCapacityBytes: 100 * 1024 ** 3,
        interfaces: [{ name: 'eno1', rxBytes: 1_000_000, txBytes: 500_000 }],
      },
      'node-b': { ip: '192.0.2.2', ready: true, cores: 4, memBytes: 16 * 1024 ** 3 },
    },
    pods: {},
  });
  assert.equal(s1.dev['node-a'].cpu, 25);
  assert.equal(s1.dev['node-b'].cpu, null);
  assert.equal(s1.dev['node-b'].mem, null);
  assert.equal(s1.dev['node-b'].h.cpu[0], null);

  // Sample 2: node-a kubelet temporarily fails — counters omitted by cluster-read
  const s2 = adapter.push({
    t: 1015,
    intervalSeconds: 15,
    nodes: {
      'node-a': { ip: '192.0.2.1', ready: true, cores: 4, memBytes: 16 * 1024 ** 3 },
      'node-b': { ip: '192.0.2.2', ready: true, cores: 4, memBytes: 16 * 1024 ** 3 },
    },
    pods: {},
  });
  assert.equal(s2.dev['node-a'].cpu, 25);
  assert.equal(s2.dev['node-a'].mem, 50);

  // Sample 3: 30s after sample 1, node-a recovers (+60s CPU across 4 cores = 50% CPU; +375MB rx = 0.1 Gb/s)
  const s3 = adapter.push({
    t: 1030,
    intervalSeconds: 15,
    nodes: {
      'node-a': {
        ip: '192.0.2.1', ready: true, cores: 4, memBytes: 16 * 1024 ** 3,
        cpuTime: '2026-01-01T00:00:30Z', cpuNanoSeconds: 70_000_000_000,
        memWorkingSetBytes: 8 * 1024 ** 3, fsUsedBytes: 25 * 1024 ** 3, fsCapacityBytes: 100 * 1024 ** 3,
        interfaces: [{ name: 'eno1', rxBytes: 1_000_000 + 375_000_000, txBytes: 500_000 }],
      },
    },
    pods: {},
  });
  assert.equal(s3.dev['node-a'].cpu, 50);
  assert.equal(s3.dev['node-a'].rx, 0.1);
});

test('analyze recognizes Jarvis rendered grants (env-need-*, env-internet, env-lan-all, lan-*, gpu)', () => {
  const items = [
    { apiVersion: 'v1', kind: 'Node', metadata: { name: 'n1' }, status: { addresses: [{ type: 'InternalIP', address: '192.0.2.1' }], conditions: [{ type: 'Ready', status: 'True' }] } },
    {
      apiVersion: 'v1', kind: 'Namespace',
      metadata: {
        name: 'app-demo',
        labels: { 'hosting.jarvis.io/app': 'demo' },
        annotations: { 'hosting.jarvis.io/gpu': 'true', 'hosting.jarvis.io/gpu-node': 'n1' },
      },
    },
    {
      apiVersion: 'hosting.jarvis.io/v1', kind: 'App',
      metadata: { name: 'demo', namespace: 'app-demo' },
      spec: {
        gpu: { memory: '8G' },
        network: {
          needs: ['cluster'],
          egress: { internet: true, lan: true },
          ports: [{ name: 'http', port: 8080, service: 'demo', protocol: 'TCP' }],
        },
      },
    },
    { apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: { name: 'env-need-cluster', namespace: 'app-demo', annotations: { 'hosting.jarvis.io/copied-from': 'platform-cluster-read/cluster-read:8080/TCP' } }, spec: { podSelector: {}, policyTypes: ['Egress'], egress: [] } },
    { apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: { name: 'env-internet', namespace: 'app-demo' }, spec: { podSelector: {}, policyTypes: ['Egress'], egress: [] } },
    { apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: { name: 'env-lan-all', namespace: 'app-demo' }, spec: { podSelector: {}, policyTypes: ['Egress'], egress: [] } },
    { apiVersion: 'v1', kind: 'Service', metadata: { name: 'lan-http', namespace: 'app-demo' }, spec: { type: 'LoadBalancer', ports: [{ port: 8080 }] } },
  ];
  const A = analyze(items);
  assert.equal(A.japps.length, 1);
  assert.equal(A.japps[0].sev, 'ok');
  assert.deepEqual(A.japps[0].find, []);
  assert.ok(A.japps[0].grants.some((g) => g.line.startsWith('provide cluster ')));
  assert.ok(A.japps[0].grants.some((g) => g.line === 'internet'));
  assert.ok(A.japps[0].grants.some((g) => g.line === 'lan-all'));
  assert.ok(A.japps[0].grants.some((g) => g.line === 'lan-port http 8080'));
  assert.ok(A.japps[0].grants.some((g) => g.line === 'gpu n1'));
});

test('switch port activity mirrors the machine on it; a cable no machine is on has no reading', () => {
  const adapter = createStatsAdapter();
  const lab = {
    devices: [
      { key: 'n1', model: 'minipc-1', name: 'Node 1' },
      { key: 'n2', model: 'minipc-1', name: 'Node 2' },
      { key: 'sw1', model: 'switch-8x2g5', name: 'Switch 1', capacityGbps: 20 },
      { key: 'sw2', model: 'switch-8x2g5', name: 'Switch 2', capacityGbps: 20 },
    ],
    links: [
      { kind: 'eth', a: ['n1', 'eth0'], b: ['sw1', 'port_1'], speed: '2.5g' },
      { kind: 'eth', a: ['n2', 'eth0'], b: ['sw2', 'port_1'], speed: '10g' },
      { kind: 'uplink', a: ['sw1', 'port_7'], b: ['sw2', 'port_8'], speed: '2.5g' },
      { kind: 'wan', a: ['sw1', 'port_8'], speed: '2.5g', peer: 'LAN (inferred)' },
    ],
    byNode: { 'node-1': { key: 'n1' }, 'node-2': { key: 'n2' } },
  };
  adapter.push({
    t: 1000, intervalSeconds: 15,
    nodes: {
      'node-1': { ready: true, cores: 4, memBytes: 8e9, cpuTime: '2026-01-01T00:00:00Z', cpuNanoSeconds: 1e9, interfaces: [{ name: 'eno1', rxBytes: 1_000_000, txBytes: 0 }] },
      'node-2': { ready: true, cores: 4, memBytes: 8e9, cpuTime: '2026-01-01T00:00:00Z', cpuNanoSeconds: 1e9, interfaces: [{ name: 'eno1', rxBytes: 1_000_000, txBytes: 0 }] },
    },
    pods: {},
  }, { lab });
  // Only node-2 has traffic (+3.75MB over 15s = 2 Mb/s); node-1 is silent
  const s2 = adapter.push({
    t: 1015, intervalSeconds: 15,
    nodes: {
      'node-1': { ready: true, cores: 4, memBytes: 8e9, cpuTime: '2026-01-01T00:00:15Z', cpuNanoSeconds: 2e9, interfaces: [{ name: 'eno1', rxBytes: 1_000_000, txBytes: 0 }] },
      'node-2': { ready: true, cores: 4, memBytes: 8e9, cpuTime: '2026-01-01T00:00:15Z', cpuNanoSeconds: 2e9, interfaces: [{ name: 'eno1', rxBytes: 1_000_000 + 3_750_000, txBytes: 0 }] },
    },
    pods: {},
  }, { lab });
  assert.equal(s2.dev.sw1.ports['1'].active, false);   // node-1 idle -> port_1 inactive
  assert.equal(s2.dev.sw2.ports['1'].active, true);    // node-2 active -> sw2 port_1 active
  assert.equal(s2.dev.sw2.ports['1'].gbps, 0.002);
  assert.deepEqual([s2.dev.sw1.ports['1'].link, s2.dev.sw2.ports['1'].link], ['2.5g', '10g'], 'each cable at the speed it was given');
  for (const p of ['7', '8']) assert.deepEqual([s2.dev.sw1.ports[p].gbps, s2.dev.sw1.ports[p].active, s2.dev.sw1.ports[p].link], [null, false, '2.5g'], 'up, and not measured');
  assert.deepEqual([s2.dev.sw1.gbps, s2.dev.sw2.gbps], [0, 0.002], 'a switch: its own machines');
});

test('createStatsAdapter.pushMany hydrates a chronological history ring and skips duplicate timestamps', () => {
  const adapter = createStatsAdapter();
  const sample = (t, cpuNs) => ({
    t,
    intervalSeconds: 15,
    nodes: {
      'n1': { ready: true, cores: 4, memBytes: 8e9, cpuTime: new Date(t * 1000).toISOString(), cpuNanoSeconds: cpuNs, memWorkingSetBytes: 4e9, interfaces: [{ name: 'eno1', rxBytes: t * 1000, txBytes: 0 }] },
    },
    pods: {},
  });
  const m = adapter.pushMany([
    sample(1000, 10_000_000_000),
    sample(1015, 25_000_000_000),
    sample(1015, 25_000_000_000), // duplicate skipped
    sample(1030, 55_000_000_000), // +30s across 4 cores over 15s = 50% CPU
  ]);
  assert.equal(adapter.lastSampleT, 1030);
  assert.equal(m.dev.n1.cpu, 50);
  assert.equal(m.dev.n1.h.cpu.length, 31);
});

test('tracePath traces an app end-to-end from Router/Gateway/HTTPRoute through env-need-* to backend Pod and GPU', () => {
  const items = [
    { apiVersion: 'v1', kind: 'Node', metadata: { name: 'edge-1' }, status: { addresses: [{ type: 'InternalIP', address: '192.0.2.1' }], conditions: [{ type: 'Ready', status: 'True' }] } },
    { apiVersion: 'v1', kind: 'Node', metadata: { name: 'gpu-1' }, status: { addresses: [{ type: 'InternalIP', address: '192.0.2.7' }], conditions: [{ type: 'Ready', status: 'True' }] } },
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: 'platform-gateway' } },
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: 'app-chat', labels: { 'hosting.jarvis.io/app': 'chat' } } },
    { apiVersion: 'v1', kind: 'Namespace', metadata: { name: 'app-llm', labels: { 'hosting.jarvis.io/app': 'llm' } } },
    { apiVersion: 'gateway.networking.k8s.io/v1', kind: 'Gateway', metadata: { name: 'jarvis', namespace: 'platform-gateway' }, spec: { listeners: [{ name: 'https', port: 443, protocol: 'HTTPS' }] }, status: { addresses: [{ value: '192.0.2.1' }] } },
    { apiVersion: 'gateway.networking.k8s.io/v1', kind: 'HTTPRoute', metadata: { name: 'app-web', namespace: 'app-chat' }, spec: { hostnames: ['chat.apps.home.lan'], parentRefs: [{ name: 'jarvis', namespace: 'platform-gateway', sectionName: 'https' }], rules: [{ backendRefs: [{ name: 'chat', port: 8080 }] }] } },
    { apiVersion: 'v1', kind: 'Service', metadata: { name: 'chat', namespace: 'app-chat' }, spec: { selector: { app: 'chat' }, ports: [{ port: 8080 }] } },
    { apiVersion: 'v1', kind: 'Pod', metadata: { name: 'chat-0', namespace: 'app-chat', labels: { app: 'chat' } }, spec: { nodeName: 'edge-1', containers: [{ name: 'c', image: 'img' }] }, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }] } },
    { apiVersion: 'networking.k8s.io/v1', kind: 'NetworkPolicy', metadata: { name: 'env-need-model', namespace: 'app-chat', annotations: { 'hosting.jarvis.io/copied-from': 'app-llm/llm:8080/TCP' } }, spec: { podSelector: {}, policyTypes: ['Egress'], egress: [{ to: [{ namespaceSelector: { matchLabels: { 'kubernetes.io/metadata.name': 'app-llm' } } }] }] } },
    { apiVersion: 'v1', kind: 'Service', metadata: { name: 'llm', namespace: 'app-llm' }, spec: { selector: { app: 'llm' }, ports: [{ port: 8080 }] } },
    { apiVersion: 'v1', kind: 'Pod', metadata: { name: 'llm-0', namespace: 'app-llm', labels: { app: 'llm' } }, spec: { nodeName: 'gpu-1', containers: [{ name: 'c', image: 'img' }] }, status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }] } },
    { apiVersion: 'discovery.k8s.io/v1', kind: 'EndpointSlice', metadata: { name: 'chat-es', namespace: 'app-chat', labels: { 'kubernetes.io/service-name': 'chat' } }, endpoints: [{ addresses: ['10.42.0.2'], targetRef: { kind: 'Pod', name: 'chat-0', namespace: 'app-chat' } }], ports: [{ port: 8080 }] },
    { apiVersion: 'discovery.k8s.io/v1', kind: 'EndpointSlice', metadata: { name: 'llm-es', namespace: 'app-llm', labels: { 'kubernetes.io/service-name': 'llm' } }, endpoints: [{ addresses: ['10.42.0.9'], targetRef: { kind: 'Pod', name: 'llm-0', namespace: 'app-llm' } }], ports: [{ port: 8080 }] },
    { apiVersion: 'resource.k8s.io/v1', kind: 'ResourceSlice', metadata: { name: 'gpu-1-slice' }, spec: { nodeName: 'gpu-1', pool: { name: 'gpu-1' }, devices: [{ name: 'gpu-0', attributes: { type: { string: 'gpu' }, productName: { string: 'Sample GPU 16G' } }, capacity: { memory: { value: '16Gi' } } }] } },
    { apiVersion: 'resource.k8s.io/v1', kind: 'ResourceClaim', metadata: { name: 'llm-gpu', namespace: 'app-llm' }, status: { reservedFor: [{ resource: 'pods', name: 'llm-0' }], allocation: { devices: { results: [{ pool: 'gpu-1', device: 'gpu-0' }] } } } },
  ];
  const A = analyze(items);
  const net = createNet(A, { state: { lens: 'combined', layers: {} }, has: () => true, edges: () => [], pinInfo: () => null });
  const tr = net.tracePath('svc:app-chat/chat');
  assert.ok(tr);
  assert.ok(tr.ids.has('lab:router'));
  assert.ok(tr.ids.has('gw:platform-gateway/jarvis'));
  assert.ok(tr.ids.has('rt:app-chat/app-web'));
  assert.ok(tr.ids.has('pod:app-chat/chat-0'));
  assert.ok(tr.ids.has('svc:app-llm/llm'));
  assert.ok(tr.ids.has('pod:app-llm/llm-0'));
  assert.ok(tr.ids.has('node:gpu-1'));
  assert.ok(tr.edges.length >= 4, 'trace should emit connecting 3D edges');
  assert.ok(tr.hops.some((h) => h.kind === 'gpu' && h.label.includes('Sample GPU 16G')));
});

test('a replay shows the traffic that was read, in and out', () => {
  const adapter = createStatsAdapter(), at = (t, rx, tx) => ({ t, intervalSeconds: 15, nodes: { n1: { ready: true, cores: 4, memBytes: 8e9, cpuNanoSeconds: t * 1e9, interfaces: [{ name: 'eno1', rxBytes: rx, txBytes: tx }] } }, pods: {} });
  const store = createStore(); store.setCluster([{ kind: 'Node', metadata: { name: 'n1' }, status: {} }], { kind: 'live' });
  const ctx = { cluster: store.cluster, lab: store.lab };
  store.setMetrics(adapter.pushMany([at(1000, 0, 0), at(1015, 0, 1_875_000), at(1030, 0, 1_875_000)], ctx));
  store.setPlay(store.metrics.t - 15);
  const x = store.at(store.lab.byNode.n1.key); assert.deepEqual([x.rx.toFixed(3), x.tx.toFixed(3)], ['0.000', '0.001']);
});

test('asked again before the kubelet looked again: the last reading stands, and the next covers the whole gap', () => {
  const at = (t, sec, cpu, rx) => ({ t, intervalSeconds: 15, nodes: { n: { ready: true, cores: 1, memBytes: 1e9, memWorkingSetBytes: 5e8, cpuTime: new Date(sec * 1e3).toISOString(), cpuNanoSeconds: cpu * 1e9, interfaces: [{ name: 'eth0', rxBytes: rx * 125, txBytes: 0 }] } }, pods: { 'a/p': { cpuTime: new Date(sec * 1e3).toISOString(), cpuNanoSeconds: cpu * 1e9, memWorkingSetBytes: 1048576, rxBytes: rx * 125, txBytes: 0 } } });
  const a = createStatsAdapter(), seen = [at(100, 100, 0, 0), at(115, 110, 1, 100), at(130, 110, 1, 150), at(145, 130, 5, 500)].map((x) => { const m = a.push(x); return [m.pods['a/p'].cpu_m, m.pods['a/p'].rx_kbps, m.dev.n.cpu, Math.round(m.dev.n.rx * 1e6)]; });
  assert.deepEqual(seen.slice(1), [[100, 10, 10, 10], [100, 10, 10, 10], [200, 20, 20, 20]]);
});
