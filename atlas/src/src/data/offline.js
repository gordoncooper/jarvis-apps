// data/offline.js: what would stop if this node, app, Service or pod went offline now. Read, not predicted.
//
//   offline(A, id) → null, or { line, stops, needs, stays, ids }
//     line   the answer in one line
//     stops  what has no other ready copy, and what is left pointing at nothing   [{ id, t, sub }]; no id: a summary
//     needs  apps that declare a need for what stops, and who needs those
//     stays  what another ready copy or address carries on
//     ids    everything named here, to light up
//   What a controller checks is no longer checked when what writes its status (managedFields) has no other ready copy.
//   null: not one of those kinds, or not running to begin with (then incidents.js says what it takes down).
//
// It works the same for whatever a cluster runs: names are the cluster's, and each line is one relation its objects
// record (owner, endpoints, backend, address, webhook target, volume). It knows no product and explains none. It does not
// say that an app breaks without what it needs, or that something would start again elsewhere: no object says so. A volume
// does say where it can be used, so what uses one tied to the machine is said to start nowhere else.
// Needs are the one Jarvis convention: core writes a NetworkPolicy env-need-<need> for each need an app declares.
import { selMatch } from './analyze.js';
import { workloadOf } from './incidents.js';

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const and = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const uniq = (xs) => [...new Set(xs)];
const wl = (p) => `${p.ns}/${workloadOf(p)}`;
const kinds = (xs) => { const n = {}; for (const x of xs) n[x.kind] = (n[x.kind] || 0) + 1; return Object.entries(n).map(([k, v]) => plural(v, k, k.replace(/y$/, 'ie') + 's')); };
/** The objects whose status a workload writes: the writer's name ends in the workload's, and in no longer one's. With
    two workloads of that name, only the objects beside it are surely its own. */
function writes(A, p) {
  const name = workloadOf(p), all = uniq(A.pods.map(workloadOf)), ends = (by, w) => `-${by}`.endsWith(`-${w}`);
  const alone = A.pods.every((q) => q.ns === p.ns || workloadOf(q) !== name);
  return A.fx.filter((f) => f.by && !f.paused && ends(f.by, name) && (alone || f.ns === p.ns) && !all.some((w) => w.length > name.length && ends(f.by, w)));
}
const cache = new WeakMap();

export function offline(A, id) {
  if (!A?.R[id] || A.part) return null;      // half a cluster can't say what else stops
  if (!cache.has(A)) cache.set(A, new Map());
  const c = cache.get(A);
  if (!c.has(id)) c.set(id, work(A, A.R[id]));
  return c.get(id);
}

function work(A, r) {
  const isNode = r.kind === 'Node', isSvc = r.kind === 'Service';
  const gone = new Set((isNode ? r.pods : r.kind === 'App' ? A.nsMap[r.ns].pods : r.kind === 'Pod' ? [r] : []).filter((p) => p.ready && !p.svclb));
  if (isNode ? !r.ready : isSvc ? !r.eps.some((e) => e.ready) : !gone.size) return null;

  const appOf = (ns) => A.nsMap[ns]?.labels['hosting.jarvis.io/app'], nameOf = (ns) => appOf(ns) || ns, nsPods = (ns) => A.nsMap[ns]?.pods ?? [];
  const live = (p) => p.ready && !gone.has(p), up = (n) => n.ready && !(isNode && n === r);

  /* Services with no endpoint left */
  const lost = new Set(A.svcs.filter((s) => s === r || (s.eps.some((e) => e.ready) && !s.eps.some((e) => e.ready && !gone.has(e.pod) && !(isNode && (e.ip === r.ip || (!e.pod && e.node === r.name)))))));

  const lbs = A.svcs.filter((s) => s.type === 'LoadBalancer');
  const dark = (s) => s.lb.length > 0 && s.lb.every((ip) => A.nodeByIp[ip] && !up(A.nodeByIp[ip]));      // published on nodes, and none is left
  const shut = (s) => !!s && (lost.has(s) || dark(s));

  /* what people reach from outside: hostnames, and ports a LoadBalancer Service publishes */
  const hosts = [], ports = [], used = new Set();
  for (const x of [...A.routes, ...A.ings]) {
    if (x.redirect) continue;
    const backs = x.backs.map((b) => A.svcBy(b.ns, b.svc)).filter((s) => s && (s === r || s.eps.some((e) => e.ready)));
    const dead = backs.filter((s) => lost.has(s)), ways = A.doorsOf(x), way = ways.length && ways.every(shut) ? ways[0] : null;
    if (!backs.length || !(dead.length || way)) continue;
    dead.forEach((s) => used.add(s));
    if (way) used.add(way);
    for (const t of x.hosts.length ? x.hosts : [x.name]) hosts.push({ id: x.id, ns: x.ns, t, way, of: !way && dead.length < backs.length ? `${dead.length} of ${backs.length} Services behind it` : '' });
  }
  const direct = lbs.filter((s) => lost.has(s) && !used.has(s));
  for (const s of direct) { used.add(s); for (const q of s.ports) ports.push({ id: s.id, ns: s.ns, svc: s.name, port: q.port }); }
  const portText = (xs) => { const n = uniq(xs.map((x) => x.port)).sort((a, b) => a - b); return `published port${n.length > 1 ? 's' : ''} ${and(n.map(String))}`; };
  const reach = (ns) => { const h = uniq(hosts.filter((x) => !x.way && x.ns === ns).map((x) => x.t)), p = ports.filter((x) => x.ns === ns);
    return [...h.slice(0, 2), ...(h.length > 2 ? [`${h.length - 2} more`] : []), ...(p.length ? [portText(p)] : [])].join(', '); };

  const stops = [], stays = [], count = [], told = new Set();      // told: namespaces whose hostnames and ports are said with their app
  const add = (rank, id, t, sub = '') => stops.push({ ...(id ? { id } : {}), t, sub, rank });

  /* what runs only here */
  const groups = new Map(), rest = [], apps = A.nsList.some((n) => appOf(n.name));
  for (const p of gone) { if (!groups.has(wl(p))) groups.set(wl(p), []); groups.get(wl(p)).push(p); }
  let whole = 0, piece = 0;
  const unchecked = [];
  for (const [key, [p]] of groups) {
    const others = A.pods.filter((q) => wl(q) === key && live(q));
    if (others.length) {
      if (p.owner?.kind !== 'DaemonSet') stays.push({ id: p.id, t: workloadOf(p), sub: `${plural(others.length, 'copy', 'copies')} left, on ${and(uniq(others.map((q) => q.node?.short).filter(Boolean)))}`, copies: others.length });
    } else unchecked.push(...writes(A, p));
    if (others.length) { /* carried on */ }
    else if (!isNode) { /* the selection itself: only what else it affects is worth a line */ }
    else if (!appOf(p.ns)) rest.push(p);
    else if (nsPods(p.ns).some(live)) { piece++; add(2, p.id, workloadOf(p), `part of ${nameOf(p.ns)}`); }
    else if (!told.has(p.ns)) { told.add(p.ns); whole++; add(1, p.id, nameOf(p.ns), reach(p.ns)); }
  }
  if (whole) count.push(plural(whole, 'app'));
  if (piece) count.push(plural(piece, 'app part'));
  if (rest.length) {
    count.push(plural(rest.length, apps ? 'other workload' : 'workload'));
    if (apps) add(5, rest.length === 1 ? rest[0].id : null, rest.length === 1 ? workloadOf(rest[0]) : `${rest.length} other workloads`, rest.length === 1 ? '' : rest.map(workloadOf).sort().join(', '));
    else {
      const seen = new Set();
      for (const p of rest) { const mine = (p.svcs ?? []).filter((s) => lost.has(s)), h = uniq(hosts.filter((x) => !x.way && A.R[x.id].backs.some((b) => mine.includes(A.svcBy(b.ns, b.svc)))).map((x) => { seen.add(x.t); return x.t; })), q = ports.filter((x) => mine.some((s) => s.id === x.id));
        q.forEach((x) => { x.said = true; }); add(1, p.id, workloadOf(p), [...h, ...(q.length ? [portText(q)] : [])].join(', ')); }
      hosts.forEach((x) => { if (seen.has(x.t)) x.said = true; });
    }
  }

  /* hostnames and ports not said with their app */
  for (const way of uniq(hosts.map((x) => x.way).filter(Boolean))) {
    const xs = uniq(hosts.filter((x) => x.way === way).map((x) => x.t));
    count.push(plural(xs.length, 'hostname')); add(0, way.id, xs.length === 1 ? xs[0] : `${xs.length} hostnames`, `through Service ${way.name}${lost.has(way) ? '' : ', published only here'}`);
  }
  const own = uniq(hosts.filter((x) => !x.way && !x.said && !told.has(x.ns)).map((x) => x.t)).map((t) => hosts.find((x) => x.t === t));
  own.forEach((x) => add(1, x.id, x.t, x.of));
  if (own.length) count.push(plural(own.length, 'hostname'));
  const left = ports.filter((x) => !x.said && !told.has(x.ns));
  if (left.length) { add(2, left[0].id, portText(left), isNode ? `Service ${and(uniq(left.map((x) => x.svc)))}` : ''); if (!isNode) count.push(uniq(left.map((x) => x.port)).length === 1 ? 'published port' : portText(left)); }

  /* Services nothing above goes through. A node's are said with their workloads, unless they have none */
  const said = new Set([...used].flatMap((s) => s.backs));      // another Service in front of the same pods adds nothing
  const bare = [...lost].filter((s) => s !== r && !used.has(s) && (s.backs.length ? !isNode && !s.backs.every((p) => said.has(p)) : true));
  if (bare.length) { const t = `Service${bare.length > 1 ? 's' : ''} ${and(bare.map((s) => s.name))}`; count.push(t); add(3, bare[0].id, t, isNode ? 'no endpoint left' : ''); }

  /* what else names a Service that is lost */
  const point = (xs, one, field) => {
    if (!xs.length) return;
    const ns = uniq(xs.map((x) => x.name)), t = xs.length === 1 ? ns[0] : plural(xs.length, one);
    add(4, xs[0].id, t, xs.length === 1 ? [one, field].filter(Boolean).join(', ') : `${field ? field + ': ' : ''}${ns.join(', ')}`);
    if (!isNode) count.push(xs.length === 1 ? t : plural(xs.length, one));
  };
  const isLost = (ns, svc) => lost.has(A.svcBy(ns, svc));
  point(A.hooks.filter((h) => h.targets.some((x) => x.fail && isLost(x.ns, x.svc))), 'admission webhook', 'failurePolicy Fail');
  point(A.apis.filter((x) => isLost(x.ns, x.svc)), 'APIService');
  if (unchecked.length) add(6, unchecked[0].token, and(kinds(unchecked)), isNode ? 'no longer checked: what writes their status runs only here' : 'no longer checked: it writes their status');
  /* volumes only this machine can use */
  const here = isNode ? A.vols.filter((v) => v.only === r && v.pods.some((p) => !p.done)) : [];
  if (here.length) add(7, here[0].id, here.length === 1 ? `Volume ${here[0].ns}/${here[0].name}` : `${here.length} volumes`, `tied to this machine: ${and(uniq(here.flatMap((v) => v.pods.filter((p) => !p.done).map(workloadOf))).sort())} can start nowhere else`);
  stops.sort((a, b) => a.rank - b.rank);      // stable: as found within a rank

  /* LoadBalancer Services this node publishes, and other addresses still do */
  if (isNode) {
    const on = lbs.filter((s) => !lost.has(s) && s.lb.includes(r.ip) && s.lb.some((ip) => A.nodeByIp[ip] && up(A.nodeByIp[ip])));
    if (on.length) stays.push({ id: on[0].id, t: plural(on.length, 'LoadBalancer Service'), sub: `still published at ${and(uniq(on.flatMap((s) => s.lb.filter((ip) => A.nodeByIp[ip] && up(A.nodeByIp[ip])))))}` });
  }

  /* who declares a need for what stops, then who needs those */
  const asks = [];
  for (const q of A.pols) {
    if (!q.name.startsWith('env-need-')) continue;
    const to = uniq(q.eg.flatMap((e) => e.peers).filter((x) => x.ns && x.pod).flatMap((x) => A.nsList.filter((m) => selMatch(x.ns, m.labels)).flatMap((m) => m.pods.filter((p) => selMatch(x.pod, p.labels)))));
    if (to.length) asks.push({ by: q.ns, to, svc: q.ann['hosting.jarvis.io/copied-from']?.split(':')[0] });
  }
  const provider = (a) => appOf(a.to[0].ns) || workloadOf(a.to[0]);
  const stopped = (ns) => nsPods(ns).some((p) => p.ready) && !nsPods(ns).some(live);
  const cut = (a) => (isSvc ? (a.svc ? a.svc === `${r.ns}/${r.name}` : a.to.every((p) => r.backs.includes(p))) : a.to.some((p) => p.ready) && !a.to.some(live));
  const seen = new Map(), fits = (ns) => ns !== r.ns && !stopped(ns) && !seen.has(ns) && nsPods(ns).some((p) => !p.done);
  let next = [];
  for (const ns of uniq(asks.filter(cut).map((a) => a.by))) if (fits(ns)) { seen.set(ns, `needs ${and(uniq(asks.filter((a) => a.by === ns && cut(a)).map(provider)))}`); next.push(ns); }
  for (let deep = 0; deep < 3 && next.length; deep++) {
    const from = next; next = [];
    for (const m of from) for (const a of asks) if (a.to.some((p) => p.ns === m) && fits(a.by)) { seen.set(a.by, `needs ${nameOf(m)}, which ${seen.get(m)}`); next.push(a.by); }
  }
  const needs = [...seen].map(([ns, why]) => ({ id: (nsPods(ns).find((p) => p.ready) ?? nsPods(ns)[0]).id, t: nameOf(ns), sub: why + (nsPods(ns).some((p) => p.ready) ? '' : '; already down') }));

  /* one line: one thing is named, several are counted */
  const single = count.length === 1 && /^(1 |Service |published port$)/.test(count[0]);
  const first = count.length ? `${single ? stops.find((x) => count[0] !== 'published port' || x.t.startsWith(count[0])).t : and(count.map((x) => (x === 'published port' ? portText(left) : x)))} ${single ? 'stops' : 'stop'}` : '';
  const then = needs.length === 1 ? `${needs[0].t} loses something it needs` : needs.length ? `${whole ? needs.length : plural(needs.length, 'app')} lose something they need` : '';
  const copies = !isNode && stays[0]?.copies;
  const late = !unchecked.length || isNode ? '' : `${kinds(unchecked).length > 1 ? `${unchecked.length} objects` : kinds(unchecked)[0]} ${unchecked.length === 1 ? 'is' : 'are'} no longer checked`;
  const line = first || then || late ? [first, then, late].filter(Boolean).join(', ')
    : copies ? `nothing stops: ${copies === 1 ? 'another copy is' : `${copies} other copies are`} running`
    : stays.length ? 'nothing stops' : 'nothing else is affected, as far as Atlas can see';

  const ids = new Set([r.id, ...[...stops, ...needs, ...stays].map((x) => x.id).filter(Boolean), ...[...gone].map((p) => p.id), ...[...lost].map((s) => s.id), ...hosts.map((x) => x.id), ...here.map((v) => v.id)]);
  for (const i of [...ids]) { const x = A.R[i]; if (x?.ns) ids.add(`ns:${x.ns}`); }
  const clean = (xs) => xs.map(({ id, t, sub }) => ({ ...(id ? { id } : {}), t, sub: sub || '' }));
  return { line, stops: clean(stops), needs: clean(needs), stays: clean(stays), ids };
}
