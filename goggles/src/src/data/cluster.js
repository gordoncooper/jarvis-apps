// data/cluster.js: from cluster-read's raw answers to what a lamp shows. Pure: no fetch, no clock, no page.
//
//   readCluster(items)       GET /cluster: which pods, apps and GPU claims there are (as old as the list's own `every`)
//   createRates()            GET /stats: counters in, rates out (as often as it says)
//   join(rates, cluster)     the machines, as the page draws them
//
// Nothing is made up: a number that wasn't read is null, and a machine whose kubelet gives no counters is 'silent'.

// Interfaces made in software: a cluster's own, and bridges, bonds and VLANs, whose bytes the port below them counts too.
const VIRTUAL = /^(lo$|flannel|cni|veth|docker|tailscale|kube-ipvs|cilium|wg|virbr|br|bond|cali|tun|tap|dummy)|[.@]/;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const OVERDUE = 120;                      // seconds past its time after which a list isn't merely on its way

/** `at`: when cluster-read read them, `every`: how often it does, in seconds. */
export function readCluster(items, at = null, every = 300) {
  const nodes = {}, pods = {}, ns = {}, gpus = [];
  for (const o of items || []) {
    const m = o?.metadata;
    if (!m?.name) continue;
    if (o.kind === 'Node') nodes[m.name] = { cordoned: o.spec?.unschedulable === true };
    else if (o.kind === 'Namespace') ns[m.name] = m.labels?.['hosting.jarvis.io/app'] || null;
    else if (o.kind === 'ResourceSlice') for (const d of o.spec?.devices || []) {
      // a slice of a card, or a card handed through whole, is listed again as a device of another type
      if (o.spec.nodeName && (d.attributes?.type ? d.attributes.type.string === 'gpu' : d.attributes?.productName)) gpus.push({ node: o.spec.nodeName, pool: o.spec.pool?.name || o.spec.nodeName, device: d.name, name: d.attributes.productName?.string || 'GPU', memory: d.capacity?.memory?.value || '', taken: false, by: null });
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
        shared: o.spec.hostNetwork === true,                 // it has no traffic of its own: the kubelet gives the machine's
        ready: (o.status?.conditions || []).some((c) => c.type === 'Ready' && c.status === 'True'),
        trouble: wait || (o.status?.phase === 'Pending' ? 'Pending' : ''),
      };
    }
    if (o?.kind === 'ResourceClaim') for (const r of (o.status?.allocation?.devices?.results || []).filter((d) => !d.adminAccess)) {
      const g = gpus.find((x) => x.pool === r.pool && x.device === r.device), pod = (o.status.reservedFor || []).find((u) => u.resource === 'pods' || !u.resource);
      if (g) { g.taken = true; if (pod) g.by = `${m.namespace}/${pod.name}`; }
    }
  }
  return { nodes, pods, gpus, at, every };
}

/** What a counter did between two readings, per second. A counter that went back (a restart) says nothing. */
const rate = (now, was, dt) => (now != null && was != null && now >= was && dt > 0 ? (now - was) / dt : null);
const secondsOf = (r, at) => Date.parse(r.cpuTime || '') / 1000 || at;
const MINUTE = 60;                        // seconds a pod's traffic is evened out over
const QUIET = 22;                         // seconds without an answer after which a kubelet isn't merely busy
const STUCK = 60;                         // seconds a kubelet may repeat a measurement: a well one makes a new one every 10 to 20

export function createRates() {
  let t = null, every = 15;
  const nodes = new Map(), pods = new Map();

  /** CPU and memory. The kubelet measures every 10 to 20 seconds and says when; an answer may hold the last one again. */
  function usage(prev, r, at) {
    const took = secondsOf(r, at), ns = num(r.cpuNanoSeconds), again = prev?.took === took, cpu = rate(ns, prev?.ns, took - prev?.took);
    return { took, ns, again, cores: again ? prev.cores : cpu != null ? cpu / 1e9 : num(r.cpuUsageNanoCores) != null ? r.cpuUsageNanoCores / 1e9 : null, mem: num(r.memWorkingSetBytes) };
  }

  /** A machine's traffic is measured with its CPU. Each port by itself: a new one's counter is no burst. */
  function machine(prev, r, at) {
    const now = usage(prev, r, at), ports = Object.fromEntries((r.interfaces || []).filter((i) => i?.name && !VIRTUAL.test(i.name)).map((i) => [i.name, i]));
    const both = Object.keys(ports).filter((k) => prev?.ports[k]), sum = (k) => { const v = both.map((p) => rate(num(ports[p][k]), num(prev.ports[p][k]), now.took - prev.took)); return v.length && v.every((x) => x != null) ? v.reduce((a, b) => a + b) : null; };
    return { ...now, ports, rxRate: now.again ? prev.rxRate : sum('rxBytes'), txRate: now.again ? prev.txRate : sum('txBytes') };
  }

  /** A pod's traffic comes with no time of its own, so it is evened out over a minute of answers. */
  function pod(prev, r, at) {
    const me = { at, rx: num(r.rxBytes), tx: num(r.txBytes) }, back = prev && (me.rx < prev.past.at(-1).rx || me.tx < prev.past.at(-1).tx), all = [...(prev && !back ? prev.past : []), me], past = all.slice(Math.max(0, all.findLastIndex((p) => at - p.at >= MINUTE))), first = past[0];
    return { ...usage(prev, r, at), past, rxRate: rate(me.rx, first.rx, at - first.at), txRate: rate(me.tx, first.tx, at - first.at) };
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
        const was = nodes.get(name), answered = num(r.cpuNanoSeconds) != null || num(r.memWorkingSetBytes) != null || Array.isArray(r.interfaces);
        const read = answered ? machine(was?.read, r, at) : was?.read ?? null;
        // `moved`: when it last had a new measurement. A kubelet can go on answering with an old one
        nodes.set(name, {
          ready: r.ready !== false, cores: num(r.cores), memBytes: num(r.memBytes), gpus: r.gpus || [], answered, read,
          heard: answered ? at : was?.heard ?? null, moved: answered && !read.again ? at : was?.moved ?? null, first: was?.first ?? at,
        });
      }
      for (const n of [...nodes.keys()]) if (!here.has(n)) nodes.delete(n);
      for (const [key, r] of Object.entries(raw.pods || {})) pods.set(key, { node: r.node, seen: at, read: pod(pods.get(key)?.read, r, at) });
      // a pod that isn't in the answer is gone, unless its whole machine is silent: then it is what was last known
      for (const [key, p] of pods) if (p.seen !== at && nodes.get(p.node)?.answered !== false) pods.delete(key);
      return true;
    },
    nodes, pods,
  };
}

/**
 * The machines: [{ name, short, state, cordoned, heard, silentFor, cores, memBytes, cpu, mem, rx, tx, gpus, pods, own }].
 *   short      the first part of its name, where that alone tells the machines apart
 *   state      'ready' | 'notready' | 'silent' (its kubelet gave no counters for QUIET seconds, or the same ones for STUCK:
 *              everything below is what was last read)
 *   cpu, mem   of the whole machine, 0 to 1; rx, tx in bytes a second; null when not read
 *   late       set by the page's reader: seconds since cluster-read last had news of any of them, or 0
 *   told       how many seconds old the list is that says Ready, GPUs and pods, for a machine and for each of its pods
 *   overdue    is that so old that cluster-read must have failed to renew it?
 *   own        memory the machine uses outside its pods, 0 to 1
 *   pods       [{ key, ns, name, app, cores, mem, rx, tx, shared, restarts, ready, trouble, told, gpu }], largest first
 */
export function join(rates, cluster) {
  const by = {}, known = cluster?.pods || {}, told = cluster?.at ? Math.max(0, rates.t - cluster.at) : 0, overdue = told > cluster?.every + OVERDUE;
  for (const [key, p] of rates.pods) (by[p.node] ??= {})[key] = p.read;
  // listed and not measured: it can't start, or its machine is silent. One that is measured elsewhere has moved since
  for (const [key, p] of Object.entries(known)) if (rates.nodes.has(p.node) && !rates.pods.has(key) && (p.trouble || rates.nodes.get(p.node).answered === false)) (by[p.node] ??= {})[key] = null;
  const first = (name) => name.split('.')[0], firsts = [...rates.nodes.keys()].map(first), apart = new Set(firsts).size === firsts.length && firsts.every((f) => /[a-z]/.test(f));
  return [...rates.nodes].map(([name, n]) => {
    // a busy kubelet may miss some of cluster-read's questions: that is no news until it has been QUIET, and has missed two
    const r = n.read, stuck = n.heard != null && n.heard - n.moved > STUCK, silent = stuck || (!n.answered && (n.heard == null || rates.t - n.heard > Math.max(QUIET, 1.5 * rates.every)));
    const pods = Object.entries(by[name] || {}).map(([key, p]) => {
      const k = known[key], [ns, ...rest] = key.split('/'), own = k && !k.shared, started = k?.trouble === 'Pending' && p?.mem;
      return {
        key, ns, name: rest.join('/'), app: k?.app || ns.replace(/^app-/, ''), cores: p?.cores ?? null, mem: p?.mem ?? null,
        // until the list has it, nobody knows whether it is the machine's own traffic
        rx: own ? p?.rxRate ?? null : null, tx: own ? p?.txRate ?? null : null, shared: !!k?.shared,
        // one that uses memory has started since, and whether it is Ready by now isn't known
        restarts: k?.restarts ?? null, ready: k && !started ? k.ready : null, trouble: started ? '' : k?.trouble || '', told, gpu: false,
      };
    }).sort((a, b) => (b.mem || 0) - (a.mem || 0) || (a.key < b.key ? -1 : 1));
    // claims say which card is taken; without /cluster only that there is one
    const cards = cluster ? cluster.gpus.filter((g) => g.node === name) : [];
    const gpus = cards.length ? cards.map(({ name: label, memory, taken, by: pod }) => ({ name: label, memory, taken, by: pod })) : n.gpus.map((g) => ({ name: g.product || 'GPU', memory: g.memory || '', taken: null, by: null }));
    for (const g of gpus) { const p = pods.find((q) => q.key === g.by); if (p) p.gpu = true; }
    const inPods = pods.reduce((s, p) => s + (p.mem || 0), 0), share = (v, all) => (v != null && all ? Math.min(1, Math.max(0, v / all)) : null);
    return {
      name, short: apart ? first(name) : name, state: silent ? 'silent' : n.ready ? 'ready' : 'notready', cordoned: !!cluster?.nodes[name]?.cordoned, told, overdue,
      heard: n.heard, silentFor: silent ? rates.t - ((stuck ? n.moved : n.heard) ?? n.first) : 0, everHeard: n.heard != null,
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
