// data/source.js: where the store's data comes from.
//
// A source has two calls:  start(store) → Promise (first snapshot loaded),  stop().
// It fills the store with:
//   store.setCluster(items)   Kubernetes objects (a kubectl List's items); analyzed in data/analyze.js
//   store.setLab(layout)      optional physical layout (jarvis.lab/1, validated), or null
//   store.setMetrics(m)       telemetry, repeatedly (shape in data/sim.js)
// sampleSource() runs everything on example data. httpSource() reads raw cluster topology and
// kubelet counters from core's cluster-read service and computes Atlas rates, history, switch
// port readings, and alerts client-side.
import { sampleCluster } from './sample-cluster.js';
import { SAMPLE_LAB } from './sample-lab.js';
import { createSim, HISTORY } from './sim.js';
import { isSwitchModel, loadCatalog } from './lab.js';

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
      o[j] = Number.isNaN(v) ? null : Number(v.toFixed(5));      // Gb/s: 10 Kb/s still shows
    }
    return o;
  }
}

function linkTag(speed) {
  if (!speed) return 'up';      // an inferred cable: no speed to name
  const s = String(speed).toLowerCase();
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
 * Computes per-node CPU/mem/disk/NIC rates, per-pod rates, what each switch port with a machine on it
 * carries, alerts, and the history client-side. A cable no machine is on has no reading.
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
    if (!r) { r = { cpu: new Ring(), mem: new Ring(), disk: new Ring(), rx: new Ring(), net: new Ring() }; nodeRings.set(key, r); }
    return r;
  }
  function getSwRings(key) {
    let r = swRings.get(key);
    if (!r) { r = { net: new Ring() }; swRings.set(key, r); }
    return r;
  }

  function pushOne(raw, { cluster = null, lab = null } = {}) {
      const sampleT = Number(raw?.t || Math.floor(Date.now() / 1000));
      const interval = Math.max(1, Number(raw?.intervalSeconds || 15));
      const dt = prevSampleT != null && sampleT > prevSampleT ? sampleT - prevSampleT : interval;
      const step = prevSampleT == null ? 1 : clamp(Math.round(dt), 1, HISTORY);
      tick += step;
      prevSampleT = sampleT;

      const dev = {};
      const alerts = {};
      let cpuSum = 0, cpuCount = 0, rxSum = 0, txSum = 0;

      const rawNodes = raw?.nodes || {};
      for (const [nodeName, n] of Object.entries(rawNodes)) {
        const key = lab?.byNode?.[nodeName]?.key || nodeName;
        const prev = prevNodes.get(nodeName);
        const cores = Math.max(1, Number(n.cores || 1));
        const memBytes = Math.max(1, Number(n.memBytes || 1));
        const cpuTimeMs = n.cpuTime ? Date.parse(n.cpuTime) : NaN;
        const same = Number.isFinite(cpuTimeMs) && cpuTimeMs === prev?.cpuTimeMs;      // the kubelet has not looked again: nothing new to measure
        const hasCpu = !same && typeof n.cpuNanoSeconds === 'number' && Number.isFinite(n.cpuNanoSeconds);
        const hasMem = typeof n.memWorkingSetBytes === 'number' && Number.isFinite(n.memWorkingSetBytes);
        const hasDisk = typeof n.fsCapacityBytes === 'number' && n.fsCapacityBytes > 0 && typeof n.fsUsedBytes === 'number' && Number.isFinite(n.fsUsedBytes);
        const hasNet = !same && Array.isArray(n.interfaces);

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
          }
        } else if (!same && typeof n.cpuUsageNanoCores === 'number' && Number.isFinite(n.cpuUsageNanoCores)) {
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
        if (hasNet) {
          let phys = sumInterfaces(n.interfaces, (name) => !VIRTUAL_IFACE_RE.test(name));
          if (!phys.matched) phys = sumInterfaces(n.interfaces, (name) => name !== 'lo');
          rx = 0; tx = 0;
          if (prev?.physRx != null && nodeDt > 0) {
            if (phys.rx >= prev.physRx) rx = ((phys.rx - prev.physRx) * 8) / (nodeDt * 1e9);
            if (phys.tx >= prev.physTx) tx = ((phys.tx - prev.physTx) * 8) / (nodeDt * 1e9);
          }
          nextPhysRx = phys.rx; nextPhysTx = phys.tx;
        }
        rxSum += rx; txSum += tx;

        prevNodes.set(nodeName, {
          cpuNs: hasCpu ? n.cpuNanoSeconds : (prev?.cpuNs ?? null),
          cpuTimeMs: hasCpu && Number.isFinite(cpuTimeMs) ? cpuTimeMs : (prev?.cpuTimeMs ?? NaN),
          sampleT: (hasCpu || hasNet) ? sampleT : (prev?.sampleT ?? null),
          physRx: nextPhysRx,
          physTx: nextPhysTx,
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
        const netRead = prev?.physRx != null;      // one reading of a counter is no rate yet
        rings.rx.push(netRead ? rx : NaN, step);
        rings.net.push(netRead ? rx + tx : NaN, step);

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
          h: { cpu: rings.cpu.slice(), mem: rings.mem.slice(), ...(rings.disk.len ? { disk: rings.disk.slice() } : {}), rx: rings.rx.slice(), net: rings.net.slice() },
        };
        if (n.ready !== false && cpu != null) { cpuSum += cpu; cpuCount++; }
        if (n.ready === false) (alerts[key] ??= []).push({ sev: 'bad', t: `${nodeName} is NotReady` });
      }

      // Per-pod live CPU, memory, and network rates
      const pods = {};
      for (const [podKey, p] of Object.entries(raw?.pods || {})) {
        const prev = prevPods.get(podKey);
        const cpuTimeMs = p.cpuTime ? Date.parse(p.cpuTime) : NaN;
        const same = Number.isFinite(cpuTimeMs) && cpuTimeMs === prev?.cpuTimeMs;
        const hasCpu = !same && typeof p.cpuNanoSeconds === 'number' && Number.isFinite(p.cpuNanoSeconds);
        /* the kubelet reads a pod's network at another moment than its CPU: each rate is over its own time */
        const netTimeMs = Date.parse(p.netTime || p.cpuTime || '');
        const sameNet = Number.isFinite(netTimeMs) && netTimeMs === prev?.netTimeMs;
        const hasRx = !sameNet && typeof p.rxBytes === 'number' && Number.isFinite(p.rxBytes);
        const hasTx = !sameNet && typeof p.txBytes === 'number' && Number.isFinite(p.txBytes);
        const podDt = Number.isFinite(cpuTimeMs) && Number.isFinite(prev?.cpuTimeMs) && cpuTimeMs > prev.cpuTimeMs
          ? (cpuTimeMs - prev.cpuTimeMs) / 1000
          : dt;
        const netDt = Number.isFinite(netTimeMs) && Number.isFinite(prev?.netTimeMs) && netTimeMs > prev.netTimeMs
          ? (netTimeMs - prev.netTimeMs) / 1000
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
        } else if (!same && typeof p.cpuUsageNanoCores === 'number' && Number.isFinite(p.cpuUsageNanoCores)) {
          cpuM = p.cpuUsageNanoCores / 1e6;
        }
        const rxKbps = hasRx && prev?.rxB != null && p.rxBytes >= prev.rxB && netDt > 0 ? ((p.rxBytes - prev.rxB) * 8) / (netDt * 1000) : (hasRx ? 0 : (prev?.lastRxKbps ?? 0));
        const txKbps = hasTx && prev?.txB != null && p.txBytes >= prev.txB && netDt > 0 ? ((p.txBytes - prev.txB) * 8) / (netDt * 1000) : (hasTx ? 0 : (prev?.lastTxKbps ?? 0));
        prevPods.set(podKey, {
          cpuNs: hasCpu ? p.cpuNanoSeconds : (prev?.cpuNs ?? null),
          cpuTimeMs: hasCpu && Number.isFinite(cpuTimeMs) ? cpuTimeMs : (prev?.cpuTimeMs ?? NaN),
          netTimeMs: (hasRx || hasTx) && Number.isFinite(netTimeMs) ? netTimeMs : (prev?.netTimeMs ?? NaN),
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

      // A switch port carries what the machine on it sends and receives. Between switches, and on to the
      // router, nothing is read: the link is up, and that is all there is to say.
      for (const d of (lab?.links && lab.devices || []).filter((x) => isSwitchModel(x.model))) {
        const ports = {};
        let sum = null;
        for (const l of lab.links) {
          const end = l.a?.[0] === d.key ? l.a : l.b?.[0] === d.key ? l.b : null;
          if (!end) continue;
          const peerKey = (end === l.a ? l.b : l.a)?.[0], peer = dev[peerKey];
          const gbps = peer?.kind === 'node' ? peer.rx + peer.tx : null;
          const down = !!alerts[peerKey]?.some((a) => /NotReady/.test(a.t));
          if (gbps != null) sum = (sum ?? 0) + gbps;
          ports[String(end[1]).replace(/^port_/, '')] = {
            link: down ? 'off' : linkTag(l.speed),
            gbps: gbps == null ? null : Number(gbps.toFixed(5)),
            active: !down && gbps > ACTIVE_NET_GBPS,
            peer: peerKey || l.peer || 'uplink',
          };
        }
        const rings = getSwRings(d.key);
        rings.net.push(sum ?? NaN, step);
        dev[d.key] = { kind: 'switch', gbps: sum == null ? null : Number(sum.toFixed(5)), w: null, ports, h: { net: rings.net.slice() } };
      }

      return {
        t: tick,
        simulated: false,
        dev,
        pods,
        alerts,
        totals: {
          watts: null,
          cpu: Number((cpuCount ? cpuSum / cpuCount : 0).toFixed(1)),
          rx: Number(rxSum.toFixed(5)),
          tx: Number(txSum.toFixed(5)),
        },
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
 *   GET <base>/cluster         → { fetchedAt, ttlSeconds, items }  read-only, Secrets never included
 *   GET <base>/stats           → raw kubelet node/pod counters + DRA GPU inventory, read every intervalSeconds
 *   GET <base>/stats/history   → { samples }: the readings before it, oldest first
 *   GET ./lab.json             → optional jarvis.lab/1 served by Atlas itself (404 when unconfigured)
 */
const STATS_WAIT_MS = 10_000;      // for an answer cluster-read has ready
const ASLEEP_MS = 60_000;          // this long without an answer: the readings between are asked for too

/** Seconds until the next reading is there to ask for. age: how old the newest is; fresh: it had not been seen before. */
const nextAsk = (age, every, fresh) => (fresh ? clamp(every - age + 0.5, 1, every + 0.5) : age < 3 * every ? 1 : every);

export function httpSource(base, { labUrl = './lab.json', catalogUrl = './drop-ins/catalog.json' } = {}) {
  const root = base.replace(/\/+$/, '');
  let clusterEtag = null, statsEtag = null, clusterTimer = null, statsTimer = null, stopped = false, runs = 0;
  let adapter = createStatsAdapter(), every = 15, answered = -Infinity;

  async function loadCluster(store, { force = false, preserve = false } = {}) {
    const headers = (!force && clusterEtag) ? { 'If-None-Match': clusterEtag } : {};
    const url = root + '/cluster' + (force ? '?refresh=1' : '');
    const res = await fetch(url, { headers });
    if (res.status === 304) return false;
    if (!res.ok) throw new Error(`cluster fetch failed (HTTP ${res.status})`);
    clusterEtag = res.headers.get('ETag') || clusterEtag;
    const c = await res.json(), fetchedAt = c.fetchedAt || new Date().toISOString();
    /* its age as it arrived, by the server's own clock where it says it, so a browser whose clock is off is not misled */
    const age = (Date.parse(res.headers.get('Date')) || Date.now()) - Date.parse(fetchedAt);
    store.setCluster(
      c.items,
      { kind: 'live', name: c.name || 'This cluster', fetchedAt, readAt: Date.now() - Math.max(0, age || 0), ttlSeconds: c.ttlSeconds || 300 },
      { preserve },
    );
    return true;
  }

  const ask = (path, headers = {}) => fetch(root + path, { headers, signal: AbortSignal.timeout(STATS_WAIT_MS) });

  /** The readings since the last one taken in, from the feed's own history. */
  async function catchUp(store) {
    const res = await ask('/stats/history');
    if (!res.ok || !(res.headers.get('Content-Type') || '').includes('json')) return;
    const { samples } = await res.json(), latest = !stopped && !store.paused && adapter.pushMany(samples, { cluster: store.cluster, lab: store.lab });
    if (latest) store.setMetrics(latest);
  }

  /** Takes in the newest reading, and says when to ask again (ms, as Date.now): just after the feed's next one. */
  async function loadStats(store) {
    if (store.paused) return Date.now() + 1000;
    if (Date.now() - answered > ASLEEP_MS) await catchUp(store).catch(() => {});
    const res = await ask('/stats', statsEtag ? { 'If-None-Match': statsEtag } : {});
    const heard = Date.now();      // from here, not from when a slow machine has drawn it
    if (!res.ok && res.status !== 304) return heard + every * 1000;
    const raw = res.status === 304 ? null : await res.json();
    if (stopped || store.paused) return heard + 1000;
    answered = heard; statsEtag = res.headers.get('ETag') || statsEtag; every = Math.max(1, Number(raw?.intervalSeconds) || every);
    const fresh = !!raw && (adapter.lastSampleT == null || !raw.t || raw.t > adapter.lastSampleT);
    if (fresh) store.setMetrics(adapter.push(raw, { cluster: store.cluster, lab: store.lab }));
    /* its age by the server's own clock, where it says it */
    return heard + 1000 * nextAsk(Math.max(0, Date.parse(res.headers.get('Date')) / 1000 - adapter.lastSampleT || 0), every, fresh);
  }

  async function follow(store, run) {
    const due = await loadStats(store).catch(() => Date.now() + every * 1000);
    if (!stopped && run === runs) statsTimer = setTimeout(() => follow(store, run), Math.max(0, due - Date.now()));
  }

  return {
    kind: 'live',
    async start(store) {
      const run = ++runs;
      stopped = false;
      clusterEtag = null;
      statsEtag = null;
      adapter = createStatsAdapter(); answered = -Infinity;
      await loadCatalog(catalogUrl).catch(() => null);
      await loadCluster(store, { preserve: false });
      try {
        const l = await fetch(labUrl);
        const ct = l.headers.get('Content-Type') || '';
        if (l.ok && ct.includes('json')) store.setLab(await l.json());
        else if (!store.lab?.synthetic) store.setLab(null);
      } catch (e) {
        if (!store.lab?.synthetic) store.setLab(null);
        console.error('Atlas infers the shelf, since it can\'t use lab.json:', e.message);
      }
      if (stopped || run !== runs) return;
      await follow(store, run);
      if (stopped || run !== runs) return;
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
      clearTimeout(statsTimer); statsTimer = null;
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
  'for k in nodes namespaces pods services events persistentvolumes persistentvolumeclaims \\',
  '  deployments statefulsets daemonsets cronjobs endpointslices networkpolicies ingresses apiservices \\',
  '  validatingwebhookconfigurations mutatingwebhookconfigurations \\',
  '  validatingadmissionpolicies validatingadmissionpolicybindings resourceslices resourceclaims \\',
  '  {gateways,httproutes,grpcroutes,tlsroutes,tcproutes,udproutes}.gateway.networking.k8s.io \\',
  '  {gitrepositories,ocirepositories,helmrepositories}.source.toolkit.fluxcd.io \\',
  '  kustomizations.kustomize.toolkit.fluxcd.io helmreleases.helm.toolkit.fluxcd.io \\',
  '  {providers,alerts}.notification.toolkit.fluxcd.io {certificates,issuers,clusterissuers}.cert-manager.io \\',
  '  {ingressroutes,ingressroutetcps,ingressrouteudps}.traefik.io apps.hosting.jarvis.io',
  'do kubectl get $k -A -o json 2>/dev/null; done > cluster.json',
  'kubectl -n kube-system get cm coredns coredns-custom -o json >> cluster.json 2>/dev/null || true',
].join('\n');
