// data/source.js: where the store's data comes from.
//
// A source has two calls:  start(store) → Promise (first snapshot loaded),  stop().
// It fills the store with:
//   store.setCluster(items)   Kubernetes objects (a kubectl List's items); analyzed in data/analyze.js
//   store.setLab(layout)      optional physical layout (jarvis.lab/1, validated), or null
//   store.setMetrics(m)       telemetry, repeatedly (shape in data/sim.js)
// sampleSource() runs everything on example data. httpSource() reads raw cluster topology and
// kubelet counters from core's cluster-read service and computes Atlas rates, history, switch
// port estimates, and alerts client-side.
import { sampleCluster } from './sample-cluster.js';
import { SAMPLE_LAB } from './sample-lab.js';
import { createSim, HISTORY } from './sim.js';
import { isSwitchModel, registerCatalog } from './lab.js';

const VIRTUAL_IFACE_RE = /^(lo|flannel|cni|veth|docker|tailscale|kube-ipvs|cilium|wg|virbr|br-|cali)/;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Minimum traffic (Gb/s, ~50 Kb/s) treated as active on a node NIC, switch port, or uplink LED. */
export const ACTIVE_NET_GBPS = 0.00005;

class Ring {
  constructor(n = HISTORY) { this.a = new Float32Array(n); this.n = n; this.len = 0; this.i = 0; }
  push(v, count = 1) {
    for (let k = 0; k < count; k++) {
      this.a[this.i] = v;
      this.i = (this.i + 1) % this.n;
      this.len = Math.min(this.len + 1, this.n);
    }
  }
  slice() {
    const o = new Array(this.len);
    for (let j = 0; j < this.len; j++) {
      const v = this.a[(this.i - this.len + j + this.n) % this.n];
      o[j] = Number.isNaN(v) ? null : Number(v.toFixed(2));
    }
    return o;
  }
}

function parseLinkGbps(speed) {
  const s = String(speed || '').toLowerCase();
  if (s.includes('10g')) return 10;
  if (s.includes('2.5g')) return 2.5;
  if (s.includes('100m')) return 0.1;
  return 1;
}

function linkTag(speed) {
  const s = String(speed || '').toLowerCase();
  if (s.includes('2.5g')) return '2.5g';
  if (s.includes('100m')) return '100m';
  return '1g';
}

function sumInterfaces(ifaces, predicate) {
  let rx = 0, tx = 0, matched = 0;
  for (const iface of ifaces || []) {
    if (!iface?.name || !predicate(iface.name)) continue;
    rx += Number(iface.rxBytes || 0);
    tx += Number(iface.txBytes || 0);
    matched++;
  }
  return { rx, tx, matched };
}

/**
 * Pure adapter from cluster-read's raw GET /stats payload to Atlas's telemetry shape.
 * Computes per-node CPU/mem/disk/NIC rates, flannel east-west traffic, per-pod rates,
 * optional unmanaged-switch port utilization, alerts, and 5-minute history client-side.
 */
export function createStatsAdapter() {
  let tick = 0;
  let prevSampleT = null;
  const prevNodes = new Map();
  const prevPods = new Map();
  const nodeRings = new Map();
  const swRings = new Map();

  function getNodeRings(key) {
    let r = nodeRings.get(key);
    if (!r) { r = { cpu: new Ring(), mem: new Ring(), disk: new Ring(), net: new Ring() }; nodeRings.set(key, r); }
    return r;
  }
  function getSwRings(key) {
    let r = swRings.get(key);
    if (!r) { r = { tput: new Ring() }; swRings.set(key, r); }
    return r;
  }

  function pushOne(raw, { cluster = null, lab = null } = {}) {
      const sampleT = Number(raw?.t || Math.floor(Date.now() / 1000));
      const interval = Math.max(1, Number(raw?.intervalSeconds || 15));
      const dt = prevSampleT != null && sampleT > prevSampleT ? sampleT - prevSampleT : interval;
      const step = prevSampleT == null ? 1 : clamp(Math.round(dt), 1, 60);
      tick += step;
      prevSampleT = sampleT;

      const dev = {};
      const alerts = {};
      let cpuSum = 0, cpuCount = 0, ewGbps = 0, physSumGbps = 0, hasFlannel = false;

      const rawNodes = raw?.nodes || {};
      for (const [nodeName, n] of Object.entries(rawNodes)) {
        const key = lab?.byNode?.[nodeName]?.key || nodeName;
        const prev = prevNodes.get(nodeName);
        const cores = Math.max(1, Number(n.cores || 1));
        const memBytes = Math.max(1, Number(n.memBytes || 1));
        const hasCpu = typeof n.cpuNanoSeconds === 'number' && Number.isFinite(n.cpuNanoSeconds);
        const hasMem = typeof n.memWorkingSetBytes === 'number' && Number.isFinite(n.memWorkingSetBytes);
        const hasDisk = typeof n.fsCapacityBytes === 'number' && n.fsCapacityBytes > 0 && typeof n.fsUsedBytes === 'number' && Number.isFinite(n.fsUsedBytes);
        const hasNet = Array.isArray(n.interfaces);

        const cpuTimeMs = n.cpuTime ? Date.parse(n.cpuTime) : NaN;
        const prevTimeMs = prev?.cpuTimeMs;
        const nodeDt = Number.isFinite(cpuTimeMs) && Number.isFinite(prevTimeMs) && cpuTimeMs > prevTimeMs
          ? (cpuTimeMs - prevTimeMs) / 1000
          : (prev?.sampleT != null && sampleT > prev.sampleT ? sampleT - prev.sampleT : dt);

        // When cluster-read omits kubelet counters (temporary kubelet failure), hold the previous
        // baseline intact so recovery never produces a counter-reset spike.
        let cpu = prev?.lastCpu ?? null;
        if (hasCpu) {
          if (prev?.cpuNs != null && n.cpuNanoSeconds >= prev.cpuNs && nodeDt > 0) {
            cpu = clamp(((n.cpuNanoSeconds - prev.cpuNs) / (nodeDt * 1e9 * cores)) * 100, 0, 100);
          } else if (typeof n.cpuUsageNanoCores === 'number' && Number.isFinite(n.cpuUsageNanoCores)) {
            cpu = clamp((n.cpuUsageNanoCores / (cores * 1e9)) * 100, 0, 100);
          } else if (cpu == null) {
            cpu = 0;
          }
        } else if (typeof n.cpuUsageNanoCores === 'number' && Number.isFinite(n.cpuUsageNanoCores)) {
          cpu = clamp((n.cpuUsageNanoCores / (cores * 1e9)) * 100, 0, 100);
        }

        const mem = hasMem
          ? clamp((n.memWorkingSetBytes / memBytes) * 100, 0, 100)
          : (prev?.lastMem ?? null);
        const disk = hasDisk
          ? clamp((n.fsUsedBytes / n.fsCapacityBytes) * 100, 0, 100)
          : (prev?.lastDisk ?? null);

        let rx = prev?.lastRx ?? 0, tx = prev?.lastTx ?? 0;
        let nextPhysRx = prev?.physRx ?? null, nextPhysTx = prev?.physTx ?? null;
        let nextFlRx = prev?.flRx ?? null, nextFlTx = prev?.flTx ?? null;
        if (hasNet) {
          let phys = sumInterfaces(n.interfaces, (name) => !VIRTUAL_IFACE_RE.test(name));
          if (!phys.matched) phys = sumInterfaces(n.interfaces, (name) => name !== 'lo');
          const fl = sumInterfaces(n.interfaces, (name) => name.startsWith('flannel'));
          rx = 0; tx = 0;
          if (prev?.physRx != null && nodeDt > 0) {
            if (phys.rx >= prev.physRx) rx = ((phys.rx - prev.physRx) * 8) / (nodeDt * 1e9);
            if (phys.tx >= prev.physTx) tx = ((phys.tx - prev.physTx) * 8) / (nodeDt * 1e9);
            if (fl.matched && prev.flRx != null) {
              hasFlannel = true;
              const flRx = fl.rx >= prev.flRx ? ((fl.rx - prev.flRx) * 8) / (nodeDt * 1e9) : 0;
              const flTx = fl.tx >= prev.flTx ? ((fl.tx - prev.flTx) * 8) / (nodeDt * 1e9) : 0;
              ewGbps += flRx + flTx;
            }
          }
          nextPhysRx = phys.rx; nextPhysTx = phys.tx;
          if (fl.matched) { nextFlRx = fl.rx; nextFlTx = fl.tx; }
        }
        physSumGbps += rx + tx;

        prevNodes.set(nodeName, {
          cpuNs: hasCpu ? n.cpuNanoSeconds : (prev?.cpuNs ?? null),
          cpuTimeMs: hasCpu && Number.isFinite(cpuTimeMs) ? cpuTimeMs : (prev?.cpuTimeMs ?? NaN),
          sampleT: (hasCpu || hasNet) ? sampleT : (prev?.sampleT ?? null),
          physRx: nextPhysRx,
          physTx: nextPhysTx,
          flRx: nextFlRx,
          flTx: nextFlTx,
          lastCpu: cpu,
          lastMem: mem,
          lastDisk: disk,
          lastRx: rx,
          lastTx: tx,
        });

        const rings = getNodeRings(key);
        rings.cpu.push(cpu != null ? cpu : NaN, step);
        rings.mem.push(mem != null ? mem : NaN, step);
        rings.disk.push(disk != null ? disk : NaN, step);
        rings.net.push(hasNet || prev?.physRx != null ? rx + tx : NaN, step);

        const gpus = Array.isArray(n.gpus) ? n.gpus : [];
        dev[key] = {
          kind: 'node',
          cpu: cpu != null ? Number(cpu.toFixed(1)) : null,
          mem: mem != null ? Number(mem.toFixed(1)) : null,
          disk: disk != null ? Number(disk.toFixed(1)) : null,
          temp: null,
          rx: Number(rx.toFixed(5)),
          tx: Number(tx.toFixed(5)),
          w: null,
          gpu: gpus.length > 0,
          gpus,
          h: { cpu: rings.cpu.slice(), mem: rings.mem.slice(), ...(rings.disk.len ? { disk: rings.disk.slice() } : {}), net: rings.net.slice() },
        };
        if (n.ready !== false && cpu != null) { cpuSum += cpu; cpuCount++; }
        if (n.ready === false) (alerts[key] ??= []).push({ sev: 'bad', t: `${nodeName} is NotReady` });
      }

      // Per-pod live CPU, memory, and network rates
      const pods = {};
      for (const [podKey, p] of Object.entries(raw?.pods || {})) {
        const prev = prevPods.get(podKey);
        const hasCpu = typeof p.cpuNanoSeconds === 'number' && Number.isFinite(p.cpuNanoSeconds);
        const hasRx = typeof p.rxBytes === 'number' && Number.isFinite(p.rxBytes);
        const hasTx = typeof p.txBytes === 'number' && Number.isFinite(p.txBytes);
        const cpuTimeMs = p.cpuTime ? Date.parse(p.cpuTime) : NaN;
        const podDt = Number.isFinite(cpuTimeMs) && Number.isFinite(prev?.cpuTimeMs) && cpuTimeMs > prev.cpuTimeMs
          ? (cpuTimeMs - prev.cpuTimeMs) / 1000
          : dt;
        let cpuM = prev?.lastCpuM ?? 0;
        if (hasCpu) {
          if (prev?.cpuNs != null && p.cpuNanoSeconds >= prev.cpuNs && podDt > 0) {
            cpuM = ((p.cpuNanoSeconds - prev.cpuNs) / (podDt * 1e6));
          } else if (typeof p.cpuUsageNanoCores === 'number' && Number.isFinite(p.cpuUsageNanoCores)) {
            cpuM = p.cpuUsageNanoCores / 1e6;
          } else if (prev?.cpuNs == null) {
            cpuM = 0;
          }
        } else if (typeof p.cpuUsageNanoCores === 'number' && Number.isFinite(p.cpuUsageNanoCores)) {
          cpuM = p.cpuUsageNanoCores / 1e6;
        }
        const rxKbps = hasRx && prev?.rxB != null && p.rxBytes >= prev.rxB && podDt > 0 ? ((p.rxBytes - prev.rxB) * 8) / (podDt * 1000) : (hasRx ? 0 : (prev?.lastRxKbps ?? 0));
        const txKbps = hasTx && prev?.txB != null && p.txBytes >= prev.txB && podDt > 0 ? ((p.txBytes - prev.txB) * 8) / (podDt * 1000) : (hasTx ? 0 : (prev?.lastTxKbps ?? 0));
        prevPods.set(podKey, {
          cpuNs: hasCpu ? p.cpuNanoSeconds : (prev?.cpuNs ?? null),
          cpuTimeMs: hasCpu && Number.isFinite(cpuTimeMs) ? cpuTimeMs : (prev?.cpuTimeMs ?? NaN),
          rxB: hasRx ? p.rxBytes : (prev?.rxB ?? null),
          txB: hasTx ? p.txBytes : (prev?.txB ?? null),
          lastCpuM: cpuM,
          lastRxKbps: rxKbps,
          lastTxKbps: txKbps,
        });
        pods[podKey] = {
          cpu_m: Number(cpuM.toFixed(1)),
          mem_mi: Number((Number(p.memWorkingSetBytes || 0) / (1024 * 1024)).toFixed(1)),
          rx_kbps: Number(rxKbps.toFixed(1)),
          tx_kbps: Number(txKbps.toFixed(1)),
        };
      }

      // Switch port utilization & activity derived 1:1 from connected nodes, inter-switch uplinks, and combined WAN traffic
      if (lab?.devices && lab?.links) {
        const swDevs = lab.devices.filter((d) => isSwitchModel(d.model));
        const swKeys = new Set(swDevs.map((d) => d.key));
        const swNodeSum = new Map(swDevs.map((d) => [d.key, 0]));
        for (const l of lab.links) {
          if (l.kind !== 'eth' || !l.b) continue;
          const nKey = l.a?.[0], sKey = l.b?.[0];
          const nd = nKey ? dev[nKey] : null;
          if (nd?.kind === 'node' && swNodeSum.has(sKey)) {
            swNodeSum.set(sKey, swNodeSum.get(sKey) + (nd.rx || 0) + (nd.tx || 0));
          }
        }
        const totalSwTraffic = [...swNodeSum.values()].reduce((a, b) => a + b, 0);

        for (const d of swDevs) {
          const cap = Number(d.capacityGbps || 8);
          const ports = {};
          let swSum = swNodeSum.get(d.key) || 0;
          for (const l of lab.links) {
            let rawPort = null, peerKey = null;
            if (l.a?.[0] === d.key) { rawPort = String(l.a[1]); peerKey = l.b?.[0]; }
            else if (l.b?.[0] === d.key) { rawPort = String(l.b[1]); peerKey = l.a?.[0]; }
            if (!rawPort) continue;
            // hardware.js builds `port_${p}_link` and shell.js renders `<td>${p}</td>`, so strip `port_` prefix
            const swPort = rawPort.replace(/^port_/, '');
            const peer = peerKey ? dev[peerKey] : null;
            const peerDown = !!(peerKey && alerts[peerKey]?.some((a) => /NotReady/.test(a.t)));
            const speedGbps = parseLinkGbps(l.speed);
            let gbps = 0;
            if (peer?.kind === 'node') {
              gbps = (peer.rx || 0) + (peer.tx || 0);
            } else if (!peerKey) {
              // WAN uplink carries combined traffic across all connected switches/nodes
              gbps = totalSwTraffic;
            } else if (swKeys.has(peerKey)) {
              // Inter-switch uplink carries traffic traversing between the peer switch and this switch
              gbps = (swNodeSum.get(peerKey) || 0);
              swSum += gbps;
            }
            ports[swPort] = {
              link: peerDown ? 'off' : linkTag(l.speed),
              util: Number(clamp(gbps / speedGbps, 0, 1).toFixed(4)),
              gbps: Number(gbps.toFixed(5)),
              active: !peerDown && gbps > ACTIVE_NET_GBPS,
              peer: peerKey || l.peer || 'uplink',
            };
          }
          const tput = clamp((swSum / Math.max(0.1, cap)) * 100, 0, 100);
          const rings = getSwRings(d.key);
          rings.tput.push(tput, step);
          dev[d.key] = {
            kind: 'switch',
            tput: Number(tput.toFixed(1)),
            w: null,
            ports,
            h: { tput: rings.tput.slice() },
          };
        }
      }

      const ew = hasFlannel ? ewGbps : physSumGbps;
      return {
        t: tick,
        simulated: false,
        dev,
        pods,
        alerts,
        totals: {
          watts: null,
          cpu: Number((cpuCount ? cpuSum / cpuCount : 0).toFixed(1)),
          ew: Number(ew.toFixed(4)),
        },
        uplink: { util: Number(clamp(physSumGbps / 1.0, 0, 1).toFixed(3)) },
      };
    }

  return {
    get lastSampleT() { return prevSampleT; },
    push: pushOne,
    /** Replay a chronological batch of raw /stats samples (skipping already-ingested timestamps). */
    pushMany(samples, ctx = {}) {
      let last = null;
      for (const s of samples || []) {
        if (!s || typeof s !== 'object') continue;
        const st = Number(s.t || 0);
        if (prevSampleT != null && st > 0 && st <= prevSampleT) continue;
        last = pushOne(s, ctx);
      }
      return last;
    },
  };
}

/** How heavy the example's pods are: [name, share of its node's CPU, memory in MiB]; anything else is light. */
const SAMPLE_LOAD = [[/^ollama/, 26, 11200], [/^photos/, 7, 1400], [/^qdrant/, 5, 2300], [/^home-assistant/, 4, 640], [/^code-factory/, 9, 1900], [/^gitea/, 3, 420], [/^unifi/, 5, 1150], [/^postgres/, 4, 900], [/^chat/, 3, 520], [/^transcribe/, 6, 2100],
  [/^node-red/, 7, 310], [/^adguard/, 3, 140], [/^traefik/, 2, 160], [/^source-controller|^kustomize-controller/, 2, 210], [/^kyverno/, 2.5, 380]];

export function sampleSource({ tickMs = 1000 } = {}) {
  let timer = null;
  return {
    kind: 'sample',
    async start(store) {
      store.setCluster(sampleCluster().items, { kind: 'sample', name: 'Sample: home lab' });
      store.setLab(SAMPLE_LAB);
      const pods = store.cluster.pods.filter((p) => !p.svclb && p.node).map((p) => {
        const [, cpu, mem] = SAMPLE_LOAD.find(([re]) => re.test(p.name)) ?? [null, 1, 90];
        return { key: `${p.ns}/${p.name}`, node: store.deviceOfNode(p.node.name)?.key, cpu, mem };
      });
      const sim = createSim(SAMPLE_LAB, { pods, down: (key) => store.lab?.devices.find((d) => d.key === key)?.nodeRec?.ready === false });
      store.setMetrics(sim.tick());
      timer = setInterval(() => { if (!store.paused) store.setMetrics(sim.tick()); }, tickMs);
    },
    stop() { clearInterval(timer); },
  };
}

/**
 * Live backend source backed by core's cluster-read service:
 *   GET <base>/cluster   → { fetchedAt, ttlSeconds, items }  read-only, Secrets never included
 *   GET <base>/stats     → raw kubelet node/pod counters + DRA GPU inventory (polled every ~15s)
 *   GET ./lab.json       → optional jarvis.lab/1 served by Atlas itself (404 when unconfigured)
 */
const MAX_SESSION_SAMPLES = 25;
const MAX_SESSION_AGE_S = 600;

function readSessionStats(key) {
  try {
    const raw = globalThis.sessionStorage?.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Math.floor(Date.now() / 1000) - MAX_SESSION_AGE_S;
    return parsed.filter((s) => s && typeof s === 'object' && (!s.t || s.t >= cutoff)).slice(-MAX_SESSION_SAMPLES);
  } catch { return []; }
}

function writeSessionStats(key, samples) {
  try {
    globalThis.sessionStorage?.setItem(key, JSON.stringify(samples.slice(-MAX_SESSION_SAMPLES)));
  } catch { /* quota or private browsing */ }
}

export function httpSource(base, { labUrl = './lab.json', catalogUrl = './drop-ins/catalog.json' } = {}) {
  const root = base.replace(/\/+$/, '');
  const storageKey = 'jarvis-atlas-stats:' + root;
  let clusterEtag = null, statsEtag = null, clusterTimer = null, statsTimer = null, stopped = false;
  let adapter = createStatsAdapter();
  let sessionRing = [];

  async function loadCluster(store, { force = false, preserve = false } = {}) {
    const headers = (!force && clusterEtag) ? { 'If-None-Match': clusterEtag } : {};
    const url = root + '/cluster' + (force ? '?refresh=1' : '');
    const res = await fetch(url, { headers });
    if (res.status === 304) return false;
    if (!res.ok) throw new Error(`cluster fetch failed (HTTP ${res.status})`);
    clusterEtag = res.headers.get('ETag') || clusterEtag;
    const c = await res.json();
    store.setCluster(
      c.items,
      { kind: 'live', name: c.name || 'This cluster', fetchedAt: c.fetchedAt || new Date().toISOString(), ttlSeconds: c.ttlSeconds || 300 },
      { preserve },
    );
    return true;
  }

  function rememberSample(raw) {
    if (!raw || typeof raw !== 'object') return;
    if (sessionRing.length && raw.t && sessionRing[sessionRing.length - 1].t === raw.t) return;
    sessionRing = [...sessionRing, raw].slice(-MAX_SESSION_SAMPLES);
    writeSessionStats(storageKey, sessionRing);
  }

  async function hydrateStatsHistory(store) {
    let samples = [];
    try {
      const res = await fetch(root + '/stats/history');
      if (res.ok && (res.headers.get('Content-Type') || '').includes('json')) {
        const body = await res.json();
        if (Array.isArray(body?.samples) && body.samples.length) samples = body.samples;
      }
    } catch { /* older cluster-read without /stats/history falls back cleanly */ }
    if (!samples.length) samples = readSessionStats(storageKey);
    if (!samples.length || stopped) return null;
    sessionRing = samples.slice(-MAX_SESSION_SAMPLES);
    writeSessionStats(storageKey, sessionRing);
    const latest = adapter.pushMany(sessionRing, { cluster: store.cluster, lab: store.lab });
    if (latest && !stopped) store.setMetrics(latest);
    return sessionRing[sessionRing.length - 1] || null;
  }

  async function loadStats(store) {
    if (stopped || store.paused) return null;
    const headers = statsEtag ? { 'If-None-Match': statsEtag } : {};
    const res = await fetch(root + '/stats', { headers });
    if (res.status === 304) return null;
    if (!res.ok) return null;
    statsEtag = res.headers.get('ETag') || statsEtag;
    const raw = await res.json();
    if (stopped || store.paused) return raw;
    if (adapter.lastSampleT != null && raw?.t && raw.t <= adapter.lastSampleT) return raw;
    rememberSample(raw);
    store.setMetrics(adapter.push(raw, { cluster: store.cluster, lab: store.lab }));
    return raw;
  }

  return {
    kind: 'live',
    async start(store) {
      stopped = false;
      clusterEtag = null;
      statsEtag = null;
      adapter = createStatsAdapter();
      try {
        const cat = await fetch(catalogUrl);
        if (cat.ok && (cat.headers.get('Content-Type') || '').includes('json')) registerCatalog(await cat.json());
      } catch { /* catalog is optional */ }
      await loadCluster(store, { preserve: false });
      try {
        const l = await fetch(labUrl);
        const ct = l.headers.get('Content-Type') || '';
        if (l.ok && ct.includes('json')) store.setLab(await l.json());
        else if (!store.lab?.synthetic) store.setLab(null);
      } catch (e) {
        if (!store.lab?.synthetic) store.setLab(null);
        store.emit('error', e);
      }
      if (stopped) return;
      sessionRing = [];
      const histLast = await hydrateStatsHistory(store).catch(() => null);
      if (stopped) return;
      const firstStats = (await loadStats(store).catch(() => null)) || histLast;
      if (stopped) return;
      const statsMs = Math.max(5000, ((firstStats?.intervalSeconds || 15) * 1000));
      statsTimer = setInterval(() => {
        loadStats(store).catch(() => {});
      }, statsMs);
      const pollMs = Math.max(30000, ((store.source?.ttlSeconds || 300) * 1000) / 2);
      clusterTimer = setInterval(() => {
        if (!stopped && !store.paused) loadCluster(store, { preserve: true }).catch(() => {});
      }, pollMs);
    },
    async refresh(store) {
      return loadCluster(store, { force: true, preserve: true });
    },
    stop() {
      stopped = true;
      clearInterval(statsTimer); statsTimer = null;
      clearInterval(clusterTimer); clusterTimer = null;
    },
  };
}

/** Kubernetes objects from pasted or dropped text: a List, an array, or several JSON documents back to back. */
export function itemsOf(text) {
  const out = [];
  const add = (j) => { if (Array.isArray(j)) j.forEach(add); else if ((j && j.kind === 'List') || (j && Array.isArray(j.items))) (j.items || []).forEach(add); else if (j && j.kind) out.push(j); };
  const t = text.trim();
  try { add(JSON.parse(t)); return out; } catch { /* several documents */ }
  let depth = 0, start = -1, inS = false, escp = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inS) { if (escp) escp = false; else if (c === '\\') escp = true; else if (c === '"') inS = false; continue; }
    if (c === '"') inS = true;
    else if (c === '{') { if (!depth) start = i; depth++; }
    else if (c === '}') { depth--; if (!depth && start >= 0) { add(JSON.parse(t.slice(start, i + 1))); start = -1; } }
  }
  if (!out.length) throw new Error('That holds no Kubernetes objects (expected a kubectl -o json List, an array, or objects).');
  return out;
}

/**
 * The kubectl command the welcome screen gives to users who want to read their own cluster without a server.
 * It deliberately omits Secrets (and only reads the two CoreDNS ConfigMaps, not ConfigMaps cluster-wide).
 */
export const DUMP_COMMAND = [
  'kubectl get nodes,namespaces,pods,services,endpointslices,networkpolicies,ingresses,events,\\',
  '  validatingwebhookconfigurations,mutatingwebhookconfigurations,validatingadmissionpolicies,apiservices,\\',
  '  gateways,httproutes,grpcroutes,tlsroutes,tcproutes,udproutes,\\',
  '  gitrepositories,ocirepositories,helmrepositories,kustomizations,helmreleases,providers,alerts,\\',
  '  certificates,issuers,clusterissuers,ingressroutes,ingressroutetcps,ingressrouteudps,\\',
  '  apps.hosting.jarvis.io,resourceslices,resourceclaims,replicationsources -A -o json > cluster.json',
  'kubectl -n kube-system get cm coredns coredns-custom -o json >> cluster.json 2>/dev/null || true',
].join('\n');
