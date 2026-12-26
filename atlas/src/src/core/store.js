// core/store.js: the one place the world and the interface read from.
//
// Holds the data snapshot (cluster objects and their analysis, the lab layout, live metrics), joins lab
// devices to Kubernetes nodes, and carries the selection, hover, located machines and the replay playhead.
//
// Ids are global and the same at every elevation:
//   node:<k8s name>   a cluster node; a lab device matched to it uses this id too
//   dev:<layout key>  a lab device with no cluster node (switches, a NAS outside k3s, …)
//   pod:/svc:/ns:/…   cluster objects, as data/analyze.js names them
//
// Events (store.on(name, fn) → off): 'data' ({ what: 'cluster' | 'lab' }), 'metrics' (each telemetry sample),
// 'playhead', 'select' ({ id, from }), 'hover' (id), 'locate' (id), 'world' (from the world: { what: 'built' |
// 'alt' | 'lens' }), 'error' (a source's non-fatal problem).
import { analyze } from '../data/analyze.js';
import { assertLab, synthesizeLab } from '../data/lab.js';
import { incidents } from '../data/incidents.js';

export function createStore() {
  const fns = {};
  let explicitLab = null, inc = { A: null, lab: null, sig: '', list: [] };
  const cloneLab = (layout) => ({ ...layout, devices: layout.devices.map((d) => ({ ...d })) });
  const resolveLab = (A) => (explicitLab ? cloneLab(explicitLab) : (A?.nodes?.length ? synthesizeLab(A) : null));
  const S = {
    cluster: null,        // analysis of the cluster objects (data/analyze.js); null until loaded
    items: null,          // the raw objects it came from
    lab: null,            // the lab layout (jarvis.lab/1) with devices joined to nodes
    metrics: null,        // the latest telemetry (data/sim.js shape)
    source: { kind: 'sample', name: 'Sample: home lab' },
    sel: null, hover: null,
    on(ev, fn) { (fns[ev] ??= new Set()).add(fn); return () => fns[ev].delete(fn); },
    /** One listener's failure must not stop the others (or the data flow that emitted it): report it and go on. */
    emit(ev, d) { fns[ev]?.forEach((fn) => { try { fn(d); } catch (e) { (globalThis.reportError || console.error)(e); } }); },

    /** Load cluster objects (a kubectl List's items). Throws if they hold no nodes or pods. */
    setCluster(items, source, { preserve = false } = {}) {
      const A = analyze(items, { at: source?.fetchedAt });
      if (!A.nodes.length && !A.pods.length) throw new Error('No Nodes or Pods in what was loaded');
      const kept = preserve && S.sel, was = S.cluster?.R[kept];
      S.items = items; S.cluster = A;
      if (source) S.source = source;
      if (!explicitLab) S.lab = resolveLab(A);
      S.join();
      S.sel = kept && (!was || A.R[kept] || S.lab?.byId?.[kept]) ? kept : null;      // a cable or the internet is no object: only what is gone lets go
      S.emit('data', { what: 'cluster', preserve });
      if (!preserve || (kept && !S.sel)) S.select(null);
    },
    /** Load an explicit lab layout (jarvis.lab/1), or null to synthesize one from the cluster's nodes. Throws if invalid. */
    setLab(layout) {
      if (layout) assertLab(layout);
      explicitLab = layout ? cloneLab(layout) : null;
      S.lab = resolveLab(S.cluster);
      S.join();
      S.emit('data', { what: 'lab' });
    },
    /** Reset any explicit lab before switching data sources (no rebuild emitted until the next setCluster/setLab). */
    clearLab() { explicitLab = null; S.lab = null; },
    setMetrics(m) { S.metrics = m; S.emit('metrics', m); },

    /** Match lab devices to cluster nodes by InternalIP, then by name. */
    join() {
      if (!S.lab) return;
      const A = S.cluster;
      S.lab.byId = {}; S.lab.byNode = {};
      for (const d of S.lab.devices) {
        const m = d.node || {}, n = A && ((m.ip && A.nodeByIp[m.ip]) || A.nodes.find((x) => x.name === (m.name ?? d.key) || x.short === (m.name ?? d.key)));
        d.nodeRec = n || null;
        d.id = n ? n.id : 'dev:' + d.key;
        S.lab.byId[d.id] = d;
        if (n) S.lab.byNode[n.name] = d;
      }
    },
    /** What is wrong right now, worst first (data/incidents.js). The same array until something changes. */
    get incidents() {
      const sig = JSON.stringify(S.metrics?.alerts ?? {});
      if (inc.A !== S.cluster || inc.lab !== S.lab || inc.sig !== sig) inc = { A: S.cluster, lab: S.lab, sig, list: incidents(S.cluster, S.metrics?.alerts, S.lab) };
      return inc.list;
    },
    /** The incident an object belongs to, or null. */
    incidentOf(id) { return id ? S.incidents.find((x) => x.id === id || x.ids.includes(id)) ?? null : null; },
    device(id) { return S.lab?.byId[id] ?? null; },
    /** The lab device a cluster node runs on, if the layout has it. */
    deviceOfNode(name) { return S.lab?.byNode[name] ?? null; },
    /** Telemetry for a device key ('node-3', 'sw25'), or null. */
    m(key) { return S.metrics?.dev[key] ?? null; },

    /** The timeline's playhead: null is live, otherwise the telemetry time (metrics.t) being shown. */
    playT: null,
    setPlay(t) { S.playT = t == null || !S.metrics || t >= S.metrics.t ? null : Math.max(S.metrics.t - (S.metrics.dev[Object.keys(S.metrics.dev)[0]]?.h.cpu?.length ?? 1) + 1, Math.round(t)); S.emit('playhead', S.playT); },
    /** Telemetry for a device key at the playhead (live when the playhead is null). */
    at(key) {
      const m = S.metrics?.dev[key];
      if (!m || S.playT == null) return m ?? null;
      const H = m.h, n = H.net.length, i = Math.max(0, Math.min(n - 1, n - 1 - (S.metrics.t - S.playT)));
      if (m.kind === 'node') {
        const rx = H.rx?.[i] ?? 0;
        return {
          ...m,
          cpu: H.cpu ? H.cpu[i] : m.cpu,
          mem: H.mem ? H.mem[i] : m.mem,
          disk: H.disk ? H.disk[i] : (m.disk ?? null),
          temp: H.temp ? H.temp[i] : (m.temp ?? null),
          rx,
          tx: Math.max(0, (H.net[i] ?? 0) - rx),
          w: H.w ? H.w[i] : (m.w ?? null),
        };
      }
      return { ...m, gbps: m.gbps == null ? null : H.net[i], w: H.w ? H.w[i] : (m.w ?? null) };
    },

    /**
     * One state for a device or node, used at every elevation to light the objects the same way:
     * 'down' (NotReady or unreachable), 'bad' (critical), 'warn', 'ok'.
     */
    status(id) {
      const d = S.device(id), n = S.cluster?.R[id], key = d?.key;
      const why = [];
      let s = 'ok';
      if (n && n.kind === 'Node') {
        if (!n.ready) { s = 'down'; why.push({ sev: 'bad', t: 'Node is not Ready' }); }
        if (n.netUn) { s = 'down'; why.push({ sev: 'bad', t: 'NetworkUnavailable' }); }
      }
      for (const a of (key && S.metrics?.alerts?.[key]) || []) {
        why.push(a);
        if (s === 'ok' || (s === 'warn' && a.sev === 'bad')) s = a.sev;
      }
      return { s, base: s, why };
    },

    select(id, opts = {}) { S.sel = id || null; S.emit('select', { id: S.sel, ...opts }); },
    setHover(id) { if (id !== S.hover) { S.hover = id; S.emit('hover', id); } },
  };
  return S;
}
