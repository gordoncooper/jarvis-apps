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

import { groupBy } from '../core/util.js';

/** A pod's workload: the Deployment, StatefulSet, DaemonSet, CronJob or Job it belongs to, or the pod itself. When the
    workloads were not read, by how Kubernetes names what they own. */
export function workloadOf(p) {
  if (p.wk) return p.wk.name;
  const o = p.owner;
  if (!o) return p.name;
  return o.kind === 'ReplicaSet' ? o.name.replace(/-[a-z0-9]{8,10}$/, '') : o.kind === 'Job' ? o.name.replace(/-\d{8}$/, '') : o.name;      // a CronJob names a run by its minute
}
const CRASH = /CrashLoop|OOMKilled|Error|BackOff/;

/** A sentence's first letter, unless a name starts it. */
export const up = (s) => (!s || /^\S+\//.test(s) ? s : s[0].toUpperCase() + s.slice(1));

export function incidents(A, alerts = {}, lab = null) {
  if (!A) return [];
  const wlKey = (p) => `wl:${p.ns}/${workloadOf(p)}`;
  /** What a finding on this object comes down to: the node or workload behind it, or the object itself. */
  function rootOf(id, depth = 0) {
    const r = A.R[id];
    if (!r || depth > 5) return id;
    if (r.flux) return shared(A.R[fluxRoot(r)]);
    if (r.kind === 'Pod') return r.node && !r.node.ready ? r.node.id : heldBy(r) ?? wlKey(r);
    if (r.want !== undefined) return r.pods.some((p) => !p.ready && !p.done) ? rootOf(r.pods.find((p) => !p.ready && !p.done).id, depth + 1) : id;
    if (r.kind === 'Service') {
      const down = r.eps.length && !r.eps.some((e) => e.ready) ? r.backs.find((p) => !p.ready && !p.done) : null;
      const few = empty(r) ? r.idle ?? r.by.find((w) => w.want > 0 && !w.have) : null;
      return down ? rootOf(down.id, depth + 1) : few ? few.id : empty(r) && !A.nsMap[r.ns].pods.length ? A.nsMap[r.ns].id : id;      // nothing runs in the whole namespace
    }
    const behind = r.backs ?? r.targets ?? (r.kind === 'APIService' && r.svc ? [r] : []);
    for (const b of behind) {
      const s = A.svcBy(b.ns, b.svc);
      if (!s) return `svc:${b.ns}/${b.svc}`;      // it names one that isn't there
      if (A.st[s.id] === 'bad' || empty(s)) return rootOf(s.id, depth + 1);
    }
    return id;
  }
  const empty = (s) => !!s.sel && !s.eps.length;
  /** What keeps a pod from any machine: its volume can be used on none that is here, or only on ones that are not Ready. */
  const heldBy = (p) => { const v = p.unfit && p.vols.find((x) => x.tied && !x.tied.some((n) => n.ready)); return v ? v.tied[0]?.id ?? v.id : null; };
  /** A Flux object that isn't Ready, followed through what it waits on to the one that waits on nothing broken.
      A source that still has its last copy holds nothing up: what fails beside it failed on its own. */
  function fluxRoot(f) {
    const path = [f];
    for (;;) {
      const next = path.at(-1).waits.map((id) => A.R[id]).find((x) => x?.bad && !x.kept), i = path.indexOf(next);
      if (!next) return path.at(-1).id;
      if (i >= 0) return path.slice(i).map((x) => x.id).sort()[0];      // they wait on each other
      path.push(next);
    }
  }
  /** The sources that fail at one address: the same spec.url, and nothing looser. */
  const beside = (f) => A.fx.filter((x) => x.bad && x.addr === f.addr);
  const shared = (f) => { const all = f.addr ? beside(f) : []; return all.length > 1 ? `at:${all[0].id}` : f.id; };
  /** What has not been checked comes down to the workload that does the checking, when that is what is down:
      its name ends the one that signs the object's status (managedFields). */
  const checker = (i) => { const p = A.pods.find((x) => !x.ready && !x.done && i.id === `flux:${x.ns}` && `-${i.by}`.endsWith(`-${workloadOf(x)}`)); return p ? rootOf(p.id) : i.of; };

  const groups = new Map();
  for (const i of A.issues) {
    const key = i.of === 'late' ? checker(i) : rootOf(i.of ?? i.id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const uniq = (xs) => [...new Map(xs.map((x) => [x.id, x])).values()];
  const eventsOf = (ids) => A.events.filter((e) => ids.has(e.on?.id));
  const out = [];
  for (const [key, iss] of groups) {
    const sev = iss.some((i) => i.sev === 'bad') ? 'bad' : iss.some((i) => i.sev === 'warn') ? 'warn' : 'info';
    const ids = new Set(iss.map((i) => i.id));
    const base = { key, sev, ids: [...ids], n: iss.length, impact: [], cmd: '' };
    // what a broken root takes down: the hostnames people use first, then Services and the rest
    const hit = uniq(iss.map((i) => A.R[i.id]).filter((r) => r && r.kind !== 'Pod' && r.kind !== 'Node'));
    const hosts = hit.filter((r) => /Route$|^Ingress/.test(r.kind)).map((r) => ({ id: r.id, t: r.hosts[0] || r.name }));
    const rest = hit.filter((r) => !/Route$|^Ingress/.test(r.kind)).map((r) => ({ id: r.id, t: `${r.kind.replace(/^(\w+)WebhookConfiguration$/, '$1 webhook')} ${r.name}` }));

    if (key.startsWith('wl:')) {
      const all = A.pods.filter((p) => wlKey(p) === key), sick = all.filter((p) => !p.ready && !p.done);
      const p = sick[0] || all.find((x) => x.loop) || all.find((x) => ids.has(x.id)) || all[0], name = workloadOf(p);
      const evs = eventsOf(new Set([...ids, ...all.map((x) => x.id)])).sort((a, b) => b.count - a.count), ev = evs[0];
      const crash = p.loop || CRASH.test(p.reason || '') || evs.some((e) => CRASH.test(e.reason));
      const lost = sick.length && sick.every((x) => !x.nodeName), unfit = lost && sick.some((x) => x.unfit);      // the scheduler said so
      const title = !sick.length ? (p.loop ? `${name} keeps restarting` : `${name}: ${ev.reason}`) : unfit ? `${name} fits on no machine` : lost ? `${name} has no machine yet` : sick.every((x) => x.phase === 'Failed') ? `${name} failed` : sick.length < all.length ? `${name} is degraded` : `${name} is down`;
      const bits = [], of = Math.max(all.length, p.wk?.want ?? 0);
      if (sick.length && of > 1) bits.push(`${all.length - sick.length} of ${of} pods ready`);
      const unbound = lost ? p.vols.filter((v) => v.phase === 'Pending') : [];
      if (unbound.length) bits.push(`${unbound.length === 1 ? 'Volume' : 'Volumes'} ${unbound.map((v) => v.name).join(', ')} not bound yet`);
      if (p.reason) bits.push(p.reason);
      if (!sick.length && p.loop) bits.push(p.loop);
      if (ev) bits.push(ev.msg);
      else if (sick.length && p.restarts) bits.push(p.restarts === 1 ? '1 restart' : `${p.restarts} restarts`);
      else if (!p.node && sick.length) bits.push('Not scheduled yet');
      out.push({ ...base, id: p.id, title, why: bits.join(' · '), where: p.ns + (p.node ? ` on ${p.node.short}` : ''), node: p.node?.id ?? null, impact: [...hosts, ...rest], ids: [...new Set([...ids, ...sick.map((x) => x.id)])],
        cmd: crash ? `kubectl -n ${p.ns} logs ${p.name} --previous` : `kubectl -n ${p.ns} describe pod ${p.name}` });
      continue;
    }
    const r = A.R[key];
    if (r?.kind === 'Node' && (!r.ready || r.netUn)) {
      const gone = r.pods.filter((p) => !p.svclb && !p.ready), held = iss.map((i) => A.R[i.id]).filter((p) => p?.kind === 'Pod' && !p.node);      // held: its volume is here, so it waits
      out.push({ ...base, id: r.id, title: r.ready ? `${r.short} has no network` : `${r.short} is not Ready`, why: [gone.length ? `${gone.length} ${gone.length === 1 ? 'pod' : 'pods'} on it not ready` : '', held.length ? `${held.length} ${held.length === 1 ? 'waits for a volume' : 'wait for volumes'} tied to it` : ''].filter(Boolean).join(' · '), where: r.ip, node: r.id,
        impact: [...hosts, ...rest, ...[...gone, ...held].map((p) => ({ id: p.id, t: p.name }))], cmd: `kubectl describe node ${r.name}` });
      continue;
    }
    if (r?.kind === 'App' && r.find.some((f) => f.sev !== 'info')) {      // Jarvis: what its file asks for against what it was granted, worst first
      const all = r.find.filter((f) => f.sev !== 'info').sort((a, b) => (a.sev === 'bad' ? 0 : 1) - (b.sev === 'bad' ? 0 : 1));
      out.push({ ...base, id: r.id, title: `${r.name}: grant mismatch`, why: all[0].t + (all.length > 1 ? ` · and ${all.length - 1} more` : ''), where: r.ns, node: null, cmd: `kubectl -n ${r.ns} get apps.hosting.jarvis.io ${r.name} -o yaml` });
      continue;
    }
    // a Service with nothing behind it, or that isn't there, or a namespace where nothing runs
    const gone = /^svc:/.test(key) && !r, none = iss.filter((i) => A.R[i.id]?.kind === 'Service').length;
    if (gone || r?.kind === 'Service' && empty(r) || r?.kind === 'Namespace' && none) {
      const refused = hit.filter((x) => x.kind.endsWith('WebhookConfiguration') && iss.some((i) => i.id === x.id && i.sev === 'bad')).length, named = [...hosts, ...rest].filter((x) => x.id !== key);
      out.push({ ...base, id: r?.id ?? iss[0].id, title: gone ? `Service ${key.split('/')[1]} is missing` : r.kind === 'Service' ? `Service ${r.name} selects no pods` : `${r.name} has no pods`,
        why: [r?.kind === 'Namespace' ? `${none === 1 ? '1 Service there selects' : `${none} Services there select`} none` : '', refused ? `The API server refuses what ${refused === 1 ? '1 webhook covers' : `${refused} webhooks cover`}` : gone ? (named.length === 1 ? `Named by ${named[0].t}` : `${named.length} objects name it`) : ''].filter(Boolean).join('. '),
        where: r?.kind === 'Namespace' ? '' : r?.ns ?? key.slice(4).split('/')[0], node: null, impact: named });
      continue;
    }
    if (r?.want === 0) {      // asked for no pods, and still needed
      const refused = hit.filter((x) => x.kind.endsWith('WebhookConfiguration')).length;
      out.push({ ...base, id: r.id, title: `${r.kind} ${r.name} is scaled to 0`, why: refused ? `The API server refuses what ${refused === 1 ? '1 webhook covers' : `${refused} webhooks cover`}` : '', where: r.ns, node: null, impact: [...hosts, ...rest] });
      continue;
    }
    const f = r?.flux && r.bad ? r : A.R[key.replace(/^at:/, '')];
    if (f?.flux && f.bad) {
      const all = key === f.id ? [f] : beside(f), n = all.length, kept = all.filter((x) => x.kept).length, more = new Set(iss.map((i) => i.of)).size - n;
      const said = [...groupBy(all, (x) => x.msg.replace(/[.\s]+$/, ''))].sort((a, b) => b[1].length - a[1].length), [msg, by] = said[0], rest = n - by.length;
      out.push({ ...base, id: f.token, title: n > 1 ? `${n} Flux sources of ${f.repo || 'one address'} are not Ready` : `Flux ${f.kind} ${f.name} is not Ready`,
        why: [!kept ? '' : n === 1 ? 'It still has the copy it last fetched' : kept === n ? 'Each still has the copy it last fetched' : `${kept} of ${n} still ${kept === 1 ? 'has the copy it' : 'have the copies they'} last fetched`,
          /* the odd one out comes first: a list cuts a long text short */
          !rest ? up(msg) : by.length === 1 ? `Their messages differ. One: ${msg || 'none'}` : `${rest === 1 ? '1 gives another message' : `${rest} give other messages`}. The other ${by.length}: ${msg || 'none'}`,
          more ? `${more} more ${more === 1 ? 'waits' : 'wait'} on ${n > 1 ? 'them' : 'it'}` : ''].filter(Boolean).join('. '),
        where: [...new Set(all.map((x) => x.ns))].join(', '), node: null });
      continue;
    }
    // anything else is its own cause: its worst finding, cut where the sentence turns to the reason
    const first = iss.find((i) => i.sev === sev && i.id === key) ?? iss.find((i) => i.sev === sev), cut = /, so |: |\. /.exec(first.t);
    const why = cut ? first.t.slice(cut.index + cut[0].length) : '';
    out.push({ ...base, id: first.id, title: (cut ? first.t.slice(0, cut.index) : first.t).replace(r?.ns ? `${r.ns}/` : /$^/, ''), why: up(why),
      where: r?.ns || '', node: null,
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
