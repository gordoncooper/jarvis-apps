// data/sample.js: a made-up cluster for ?source=sample, in the shapes cluster-read answers with, so everything after
// the fetch is the same code. Five machines: one runs the control plane, one is building something, one does next to
// nothing, one has a GPU at work, and one stopped answering four minutes ago.

const GB = 1e9, MB = 1e6, EVERY = 3;
//          name     cores  memory      own memory, port in and out (bytes a second)
const MACHINES = [
  ['node1', 4, 16 * GB, 1.1 * GB, 2.1e5, 3.4e5],
  ['node2', 8, 32 * GB, 1.4 * GB, 2.6e7, 4.1e6],
  ['node3', 4, 16 * GB, 0.9 * GB, 9e3, 7e3],
  ['node4', 8, 64 * GB, 1.6 * GB, 1.2e6, 5.8e6],
  ['node5', 4, 16 * GB, 1.0 * GB, 4e4, 3e4],
];
//          machine  namespace               name                            app              cores  memory      restarts
const PODS = [
  [0, 'kube-system', 'coredns-6799fbcd5-7kq2x', 'coredns', 0.02, 48 * MB, 1],
  [0, 'kube-system', 'traefik-6b8c4d97f-p4m9z', 'traefik', 0.11, 190 * MB, 0],
  [0, 'kube-system', 'metrics-server-5985cbc9d7-hx2lw', 'metrics-server', 0.03, 72 * MB, 1],
  [0, 'flux-system', 'source-controller-7c9f6d4b8-q2z8m', 'source-controller', 0.04, 210 * MB, 0],
  [0, 'flux-system', 'kustomize-controller-6bd4f8c9d-x7k4p', 'kustomize-controller', 0.09, 160 * MB, 0],
  [0, 'app-notes', 'notes-0', 'notes', 0.01, 640 * MB, 0],
  [0, 'app-dashboard', 'dashboard-5f7d9c8b6-w2x4t', 'dashboard', 0.3, 1250 * MB, 2],
  [0, 'app-postgres', 'postgres-0', 'postgres', 0.16, 2600 * MB, 0],
  [1, 'app-forge', 'forge-0', 'forge', 0.5, 2900 * MB, 0],
  [1, 'app-forge', 'runner-6d8f9b7c5-m4k8q', 'forge', 4.6, 9800 * MB, 0],
  [1, 'app-forge', 'cache-0', 'forge', 0.22, 4300 * MB, 0],
  [1, 'app-search', 'search-0', 'search', 0.7, 3700 * MB, 1],
  [1, 'app-photos', 'photos-7b9c5d6f8-hj3l2', 'photos', 0.05, 1500 * MB, 0],
  [1, 'kube-system', 'svclb-traefik-1a2b-node2', 'traefik', 0.001, 4 * MB, 0],
  [1, 'platform-backups', 'mover-28x4k', 'mover', 0.9, 420 * MB, 0],
  [2, 'kube-system', 'svclb-traefik-1a2b-node3', 'traefik', 0.001, 4 * MB, 0],
  [2, 'app-status', 'status-6c7d8e9f1-b5n7m', 'status', 0.006, 130 * MB, 0],
  [2, 'app-wiki', 'wiki-0', 'wiki', 0.004, 380 * MB, 0],
  [3, 'app-model', 'model-59f8c7d6b-k9p2r', 'model', 2.4, 21500 * MB, 0],
  [3, 'app-chat', 'chat-0', 'chat', 0.35, 1900 * MB, 0],
  [3, 'app-voice', 'voice-84d6c5b7f-s6t8v', 'voice', 0.02, 5200 * MB, 7],
  [3, 'platform-gpu', 'device-plugin-x4z7c', 'device-plugin', 0.002, 38 * MB, 0],
  [4, 'app-library', 'library-0', 'library', 0.03, 900 * MB, 0],
  [4, 'app-feeds', 'feeds-7d5b9c6f4-n8q2w', 'feeds', 0.05, 450 * MB, 3],
];
const SILENT = 4, SINCE = 252;

export function sampleItems() {
  const ns = [...new Set(PODS.map((p) => p[1]))];
  return [
    ...MACHINES.map(([name], i) => ({ apiVersion: 'v1', kind: 'Node', metadata: { name }, spec: i === 2 ? { unschedulable: true } : {} })),
    ...ns.map((name) => ({ apiVersion: 'v1', kind: 'Namespace', metadata: { name, labels: name.startsWith('app-') ? { 'hosting.jarvis.io/app': name.slice(4) } : {} } })),
    ...PODS.map(([m, namespace, name, app, , , restartCount]) => ({
      apiVersion: 'v1', kind: 'Pod', metadata: { namespace, name, labels: { 'app.kubernetes.io/name': app } }, spec: { nodeName: MACHINES[m][0] },
      status: { phase: 'Running', conditions: [{ type: 'Ready', status: 'True' }], containerStatuses: [{ name: 'main', ready: true, restartCount }] },
    })),
    { apiVersion: 'resource.k8s.io/v1', kind: 'ResourceSlice', metadata: { name: 'node4-gpu' }, spec: { nodeName: 'node4', pool: { name: 'node4' }, devices: [{ name: 'gpu-0', attributes: { type: { string: 'gpu' }, productName: { string: 'Sample GPU' } }, capacity: { memory: { value: '16Gi' } } }] } },
    { apiVersion: 'resource.k8s.io/v1', kind: 'ResourceClaim', metadata: { namespace: 'app-model', name: 'model-gpu' }, status: { allocation: { devices: { results: [{ pool: 'node4', device: 'gpu-0' }] } }, reservedFor: [{ resource: 'pods', name: 'model-59f8c7d6b-k9p2r' }] } },
  ];
}

/** A value that breathes: its rate at t, and what a counter would have summed up by then. */
const wave = (base, i, t) => { const w = 0.05 + (i % 7) * 0.021, a = 0.35; return { rate: base * (1 + a * Math.sin(w * t + i)), sum: base * (t + 1e4 - (a / w) * Math.cos(w * t + i)) }; };

/** What GET /stats would say `t` seconds after the page opened; `t` may be negative. */
export function sampleStats(t, start) {
  const nodes = {}, pods = {}, time = new Date((start + t) * 1000).toISOString();
  PODS.forEach(([m, ns, name, , cores, mem], i) => {
    if (m === SILENT && t > -SINCE) return;
    const c = wave(cores, i, t), n = wave(2e3 + cores * 4e5, i + 3, t);
    pods[`${ns}/${name}`] = { node: MACHINES[m][0], cpuTime: time, cpuNanoSeconds: Math.round(c.sum * 1e9), cpuUsageNanoCores: Math.round(c.rate * 1e9), memWorkingSetBytes: Math.round(mem * (1 + 0.04 * Math.sin(t * 0.03 + i))), rxBytes: Math.round(n.sum), txBytes: Math.round(n.sum * 0.6) };
  });
  MACHINES.forEach(([name, cores, memBytes, own, rx, tx], m) => {
    const at = (nodes[name] = { ip: `192.0.2.${11 + m}`, ready: m !== SILENT, cores, memBytes, gpus: m === 3 ? [{ product: 'Sample GPU', memory: '16Gi', driver: '' }] : [] });
    if (m === SILENT && t > -SINCE) return;
    const mine = PODS.map((p, i) => [p, i]).filter(([p]) => p[0] === m), a = wave(rx, m, t), b = wave(tx, m + 2, t);
    at.cpuTime = time;
    at.cpuNanoSeconds = Math.round((0.05 * (t + 1e4) + mine.reduce((s, [p, i]) => s + wave(p[4], i, t).sum, 0)) * 1e9);
    at.memWorkingSetBytes = Math.round(own + mine.reduce((s, [p]) => s + p[5], 0));
    at.interfaces = [{ name: 'eno1', rxBytes: Math.round(a.sum), txBytes: Math.round(b.sum) }, { name: 'flannel.1', rxBytes: 1, txBytes: 1 }];
  });
  return { t: Math.round(start + t), intervalSeconds: EVERY, nodes, pods };
}
