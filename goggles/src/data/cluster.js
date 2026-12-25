// data/cluster.js: from cluster-read's raw answers to what a lamp shows. Pure: no fetch, no clock, no page.
//
//   readCluster(items)       GET /cluster: which pods, apps and GPU claims there are (up to five minutes old)
//   createRates()            GET /stats: counters in, rates out (every 15 seconds)
//   join(rates, cluster)     the machines, as the page draws them
//
// Nothing is made up: a number that wasn't read is null, and a machine whose kubelet gave no counters is 'silent'.

// Interfaces made in software: a cluster's own, and bridges, bonds and VLANs, whose bytes the port below them counts too.
const VIRTUAL = /^(lo$|flannel|cni|veth|docker|tailscale|kube-ipvs|cilium|wg|virbr|br|bond|cali|tun|tap|dummy)|[.@]/;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function readCluster(items) {
  const nodes = {}, pods = {}, ns = {}, gpus = [];
  for (const o of items || []) {
    const m = o?.metadata;
    if (!m?.name) continue;
    if (o.kind === 'Node') nodes[m.name] = { cordoned: o.spec?.unschedulable === true };
    else if (o.kind === 'Namespace') ns[m.name] = m.labels?.['hosting.jarvis.io/app'] || null;
    else if (o.kind === 'ResourceSlice') for (const d of o.spec?.devices || []) {
      if (o.spec.nodeName && (d.attributes?.type?.string === 'gpu' || d.attributes?.productName)) gpus.push({ node: o.spec.nodeName, pool: o.spec.pool?.name || o.spec.nodeName, device: d.name, name: d.attributes.productName?.string || 'GPU', memory: d.capacity?.memory?.value || '', taken: false, by: null });
    }
  }
  for (const o of items || []) {
    const m = o?.metadata;
    if (o?.kind === 'Pod' && m?.name && o.spec?.nodeName && !/^(Succeeded|Failed)$/.test(o.status?.phase || '')) {
      const l = m.labels || {}, all = [...(o.status?.containerStatuses || []), ...(o.status?.initContainerStatuses || [])];
      const wait = all.map((c) => c.state?.waiting?.reason).find((r) => r && !/^(ContainerCreating|PodInitializing)$/.test(r));
      pods[`${m.namespace}/${m.name}`] = {
        ns: m.namespace, name: m.name, node: o.spec.nodeName,
        app: ns[m.namespace] || l['app.kubernetes.io/name'] || l['app.kubernetes.io/instance'] || l['k8s-app'] || l.app || m.ownerReferences?.[0]?.name || m.name,
        restarts: all.length ? all.reduce((s, c) => s + (c.restartCount || 0), 0) : null,
        ready: (o.status?.conditions || []).some((c) => c.type === 'Ready' && c.status === 'True'),
        trouble: wait || (o.status?.phase === 'Pending' ? 'Pending' : ''),
      };
    }
    if (o?.kind === 'ResourceClaim') for (const r of o.status?.allocation?.devices?.results || []) {
      const g = gpus.find((x) => x.pool === r.pool && x.device === r.device), pod = (o.status.reservedFor || []).find((u) => u.resource === 'pods' || !u.resource);
      if (g) { g.taken = true; if (pod) g.by = `${m.namespace}/${pod.name}`; }
    }
  }
  return { nodes, pods, gpus };
}

/** What a counter did between two readings, per second. A counter that went back (a restart) says nothing. */
const rate = (now, was, dt) => (now != null && was != null && now >= was && dt > 0 ? (now - was) / dt : null);

export function createRates() {
  let t = null, every = 15;
  const nodes = new Map(), pods = new Map();

  function one(prev, r, at) {
    const took = Date.parse(r.cpuTime || '') / 1000 || at, ns = num(r.cpuNanoSeconds), rx = num(r.rxBytes), tx = num(r.txBytes);
    // the CPU counter carries its own time; the network's is the reading's
    const cpu = rate(ns, prev?.ns, took - prev?.took), again = ns != null && prev?.took === took;
    return {
      took, ns, at, rx, tx,
      cores: again ? prev.cores : cpu != null ? cpu / 1e9 : num(r.cpuUsageNanoCores) != null ? r.cpuUsageNanoCores / 1e9 : null,
      mem: num(r.memWorkingSetBytes), rxRate: rate(rx, prev?.rx, at - prev?.at), txRate: rate(tx, prev?.tx, at - prev?.at),
    };
  }

  return {
    get t() { return t; },
    get every() { return every; },
    /** One /stats answer. Returns false when it isn't newer than the last. */
    push(raw) {
      const at = num(raw?.t);
      if (at == null || (t != null && at <= t)) return false;
      t = at; every = num(raw.intervalSeconds) || 15;
      const here = new Set(Object.keys(raw.nodes || {}));
      for (const [name, r] of Object.entries(raw.nodes || {})) {
        const was = nodes.get(name), own = (r.interfaces || []).filter((i) => i?.name && !VIRTUAL.test(i.name)), sum = (k) => (own.length ? own.reduce((s, i) => s + (num(i[k]) || 0), 0) : null);
        const answered = num(r.cpuNanoSeconds) != null || num(r.memWorkingSetBytes) != null || Array.isArray(r.interfaces);
        nodes.set(name, {
          ready: r.ready !== false, cores: num(r.cores), memBytes: num(r.memBytes), gpus: r.gpus || [], answered,
          heard: answered ? at : was?.heard ?? null, first: was?.first ?? at,
          read: answered ? one(was?.read, { ...r, rxBytes: sum('rxBytes'), txBytes: sum('txBytes') }, at) : was?.read ?? null,
        });
      }
      for (const n of [...nodes.keys()]) if (!here.has(n)) nodes.delete(n);
      for (const [key, r] of Object.entries(raw.pods || {})) pods.set(key, { node: r.node, seen: at, read: one(pods.get(key)?.read, r, at) });
      // a pod that isn't in the answer is gone, unless its whole machine is silent: then it is what was last known
      for (const [key, p] of pods) if (p.seen !== at && nodes.get(p.node)?.answered !== false) pods.delete(key);
      return true;
    },
    nodes, pods,
  };
}

/**
 * The machines: [{ name, state, cordoned, heard, silentFor, cores, memBytes, cpu, mem, rx, tx, gpus, pods, own }].
 *   state      'ready' | 'notready' | 'silent' (its kubelet gave no counters: everything below is what was last read)
 *   cpu, mem   of the whole machine, 0 to 1; rx, tx in bytes a second; null when not read
 *   late       set by the page's reader: seconds since cluster-read last had news of any of them, or 0
 *   own        memory the machine uses outside its pods, 0 to 1
 *   pods       [{ key, ns, name, app, cores, mem, rx, tx, restarts, ready, trouble, gpu }], largest first
 */
export function join(rates, cluster) {
  const by = {}, known = cluster?.pods || {};
  for (const [key, p] of rates.pods) (by[p.node] ??= {})[key] = p.read;
  for (const [key, p] of Object.entries(known)) if (rates.nodes.has(p.node) && !(by[p.node] && key in by[p.node]) && (p.trouble || rates.nodes.get(p.node).answered === false)) (by[p.node] ??= {})[key] = null;
  return [...rates.nodes].map(([name, n]) => {
    const r = n.read, silent = !n.answered;
    const pods = Object.entries(by[name] || {}).map(([key, p]) => {
      const k = known[key], [ns, ...rest] = key.split('/');
      return { key, ns, name: rest.join('/'), app: k?.app || ns.replace(/^app-/, ''), cores: p?.cores ?? null, mem: p?.mem ?? null, rx: p?.rxRate ?? null, tx: p?.txRate ?? null, restarts: k?.restarts ?? null, ready: k ? k.ready : null, trouble: k?.trouble || '', gpu: false };
    }).sort((a, b) => (b.mem || 0) - (a.mem || 0) || (a.key < b.key ? -1 : 1));
    // claims say which card is taken; without /cluster only that there is one
    const cards = cluster ? cluster.gpus.filter((g) => g.node === name) : [];
    const gpus = cards.length ? cards.map(({ name: label, memory, taken, by: pod }) => ({ name: label, memory, taken, by: pod })) : n.gpus.map((g) => ({ name: g.product || 'GPU', memory: g.memory || '', taken: null, by: null }));
    for (const g of gpus) { const p = pods.find((q) => q.key === g.by); if (p) p.gpu = true; }
    const inPods = pods.reduce((s, p) => s + (p.mem || 0), 0), share = (v, all) => (v != null && all ? Math.min(1, Math.max(0, v / all)) : null);
    return {
      name, state: silent ? 'silent' : n.ready ? 'ready' : 'notready', cordoned: !!cluster?.nodes[name]?.cordoned,
      heard: n.heard, silentFor: silent ? rates.t - (n.heard ?? n.first) : 0, everHeard: n.heard != null,
      cores: n.cores, memBytes: n.memBytes, cpu: share(r?.cores, n.cores), mem: share(r?.mem, n.memBytes), rx: r?.rxRate ?? null, tx: r?.txRate ?? null,
      own: r?.mem != null && n.memBytes ? Math.max(0, (r.mem - inPods) / n.memBytes) : null, gpus, pods,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

/** The machine a code's text names, for a page at `host`: { node }, { other: host } for another Goggles' code, or null. */
export function nodeOf(text, host) {
  let u;
  try { u = new URL(text); } catch { return null; }
  const m = /^#node=([a-z0-9]([-a-z0-9.]*[a-z0-9])?)$/.exec(u.hash);
  if (!m || !/^https?:$/.test(u.protocol) || u.pathname !== '/') return null;
  return !host || u.host === host ? { node: m[1] } : { other: u.host };
}
