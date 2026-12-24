// data/incidents.js: what is wrong, said once.
//
// The analysis lists every symptom: one pod that fails its probe is also a Service with no endpoints, a
// hostname with no backend and a Warning event. incidents() folds each symptom into what caused it, so one
// broken thing is one line, with what it takes down and where to look first.
//
//   incidents(A, alerts, lab) → [{ key, id, sev, title, why, where, node, impact, ids, cmd, n }]
//     id      the object to select            node    the node it sits on, or null
//     impact  [{ id, t }] what it takes down  ids     every object that belongs to it
//     n       how many findings it folds together
// A: data/analyze.js; alerts: telemetry's { <device key>: [{ sev, t }] }; lab: the store's joined layout.

/** A pod's workload: the Deployment, StatefulSet, DaemonSet or Job it belongs to, or the pod itself. */
export function workloadOf(p) {
  const o = p.owner;
  if (!o) return p.name;
  return o.kind === 'ReplicaSet' ? o.name.replace(/-[a-z0-9]{8,10}$/, '') : o.name;
}
const CRASH = /CrashLoop|OOMKilled|Error|BackOff/;

export function incidents(A, alerts = {}, lab = null) {
  if (!A) return [];
  const wlKey = (p) => `wl:${p.ns}/${workloadOf(p)}`;
  /** What a finding on this object comes down to: the node or workload behind it, or the object itself. */
  function rootOf(id, depth = 0) {
    const r = A.R[id];
    if (!r || depth > 5) return id;
    if (r.kind === 'Pod') return r.node && !r.node.ready ? r.node.id : wlKey(r);
    if (r.kind === 'Service') {
      const down = r.eps.length && !r.eps.some((e) => e.ready) ? r.backs[0] : null;
      return down ? rootOf(down.id, depth + 1) : id;
    }
    const behind = r.backs?.map((b) => A.svcBy(b.ns, b.svc)) ?? r.targets?.map((t) => A.svcBy(t.ns, t.svc)) ?? (r.kind === 'APIService' ? [A.svcBy(r.ns, r.svc)] : []);
    const broken = behind.find((s) => s && A.st[s.id] === 'bad');
    return broken ? rootOf(broken.id, depth + 1) : id;
  }

  const groups = new Map();
  for (const i of A.issues) {
    const key = rootOf(i.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const uniq = (xs) => [...new Map(xs.map((x) => [x.id, x])).values()];
  const eventsOf = (ids) => A.events.filter((e) => ids.has(`${e.obj.kind?.toLowerCase()}:${e.obj.namespace}/${e.obj.name}`));
  const out = [];
  for (const [key, iss] of groups) {
    const sev = iss.some((i) => i.sev === 'bad') ? 'bad' : iss.some((i) => i.sev === 'warn') ? 'warn' : 'info';
    const ids = new Set(iss.map((i) => i.id));
    const base = { key, sev, ids: [...ids], n: iss.length, impact: [], cmd: '' };
    // what a broken root takes down: the hostnames people use first, then Services and the rest
    const hit = uniq(iss.map((i) => A.R[i.id]).filter((r) => r && r.kind !== 'Pod' && r.kind !== 'Node'));
    const hosts = hit.filter((r) => /Route$|^Ingress/.test(r.kind)).map((r) => ({ id: r.id, t: r.hosts[0] || r.name }));
    const rest = hit.filter((r) => !/Route$|^Ingress/.test(r.kind)).map((r) => ({ id: r.id, t: `${r.kind === 'Service' ? 'Service' : r.kind} ${r.name}` }));

    if (key.startsWith('wl:')) {
      const all = A.pods.filter((p) => wlKey(p) === key), sick = all.filter((p) => !p.ready && p.phase !== 'Succeeded');
      const p = sick[0] || all.find((x) => ids.has(x.id)) || all[0], name = workloadOf(p);
      const evs = eventsOf(new Set([...ids, ...all.map((x) => x.id)])).sort((a, b) => b.count - a.count), ev = evs[0];
      const crash = CRASH.test(p.reason || '') || evs.some((e) => CRASH.test(e.reason));
      const lost = sick.length && sick.every((x) => !x.nodeName), unfit = lost && sick.some((x) => x.unfit);      // the scheduler said so
      const title = !sick.length ? `${name} keeps restarting` : unfit ? `${name} fits on no machine` : lost ? `${name} has no machine yet` : sick.length < all.length ? `${name} is degraded` : `${name} is down`;
      const bits = [];
      if (sick.length && all.length > 1) bits.push(`${all.length - sick.length} of ${all.length} pods ready`);
      if (p.reason) bits.push(p.reason);
      if (ev) bits.push(ev.msg + (ev.count > 1 ? ` (×${ev.count})` : ''));
      else if (p.restarts) bits.push(`${p.restarts} restarts`);
      else if (!p.node && sick.length) bits.push('Not scheduled yet');
      out.push({ ...base, id: p.id, title, why: bits.join(' · '), where: p.ns + (p.node ? ` on ${p.node.short}` : ''), node: p.node?.id ?? null, impact: [...hosts, ...rest], ids: [...new Set([...ids, ...sick.map((x) => x.id)])],
        cmd: crash ? `kubectl -n ${p.ns} logs ${p.name} --previous` : `kubectl -n ${p.ns} describe pod ${p.name}` });
      continue;
    }
    const r = A.R[key];
    if (r?.kind === 'Node') {
      const gone = r.pods.filter((p) => !p.svclb && !p.ready);
      out.push({ ...base, id: r.id, title: r.ready ? `${r.short} has no network` : `${r.short} is not Ready`, why: gone.length ? `${gone.length} ${gone.length === 1 ? 'pod' : 'pods'} on it not ready` : '', where: r.ip, node: r.id,
        impact: [...hosts, ...rest, ...gone.map((p) => ({ id: p.id, t: p.name }))], cmd: `kubectl describe node ${r.name}` });
      continue;
    }
    // anything else is its own cause: its worst finding, cut where the sentence turns to the reason
    const first = iss.find((i) => i.sev === sev), cut = /, so |: |\. /.exec(first.t);
    const why = cut ? first.t.slice(cut.index + cut[0].length) : '';
    out.push({ ...base, id: first.id, title: (cut ? first.t.slice(0, cut.index) : first.t).replace(r?.ns ? `${r.ns}/` : /$^/, ''), why: why && why[0].toUpperCase() + why.slice(1), where: r?.ns || '', node: null,
      impact: [...hosts, ...rest].filter((x) => x.id !== first.id) });
  }

  // the machines' own alerts; what the cluster already said above is not said again
  for (const [k, list] of Object.entries(alerts || {})) {
    const d = lab?.devices?.find((x) => x.key === k), id = d?.id ?? `node:${k}`, name = d?.nodeRec?.short ?? d?.name ?? k;
    for (const a of list) {
      if (/is NotReady$/.test(a.t) && out.some((x) => x.id === id)) continue;
      if (A.pods.some((p) => a.t.startsWith(`${p.ns}/${p.name}:`))) continue;
      const [head, tail] = a.t.split(/:\s(.*)/s);
      out.push({ key: `alert:${k}:${head}`, id, sev: a.sev, title: `${name}: ${head}`, why: tail || '', where: 'Machine', node: d?.nodeRec?.id ?? (d ? null : id), impact: [], ids: [id], cmd: '', n: 1 });
    }
  }
  const O = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => O[a.sev] - O[b.sev] || b.impact.length - a.impact.length || a.title.localeCompare(b.title));
}
