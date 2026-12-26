// world/layout.js: where everything sits, in world units, on the Floor and Network elevations.
//
// Pure: it reads the cluster model and returns positions (and writes the deck geometry onto the
// namespace records, so descriptions can use it). Machines stand at the front, in as many rows as keep them
// large on a wide screen; namespace decks sit on terraces behind them, grouped into bands, decks within a band
// pulled toward what they talk to. Traffic comes in at the front and leaves at the back.
export const NZ = 16;                 // z of the first node row
export const S = 25;                  // hardware scale: meters → world units
export const NODE_TOP = 0.039 * S;    // height of a mini-PC lying flat
const CELL = 1.45, COLS = 5, RISE = 2.3, NODE_X = 7, NODE_Z = 7.6;
const LAYER = { platform: 1, feature: 1, app: 2 };
/** 0 system, 1 Jarvis platform, 2 hosted apps, 3 the rest: the bands on Network, the pods' colors on the Floor. Kubernetes
 *  keeps names that start with kube- for itself; default is only its own while no pod runs there. */
export const layerOf = (n) => (/^kube-/.test(n?.name || '') || (n?.name === 'default' && !n.pods?.length) ? 0 : LAYER[n?.layer] ?? 3);
/** A deck's name, without the prefix its band already says. */
export const deckName = (n) => (n.layer ? n.name.replace(/^(app|platform)-/, '') : n.name);
export const LAYER_C = [0x9aa8bd, 0xb98cff, 0x46c4f0, 0x6f8dff];

/** The height a Service's column stands at. */
const svcH = (s) => (s.type === 'LoadBalancer' ? 1.2 : s.type === 'NodePort' ? 0.85 : 0.55);

export function layout(A, { showEmpty = false, hardware = false } = {}) {
  const out = { nodes: {}, items: [], podFloor: {}, decks: [], bands: [], ext: {}, bounds: null };
  /* the node row */
  const nodes = A.nodes, N = nodes.length, per = N <= 4 ? Math.max(N, 1) : N <= 10 ? Math.ceil(N / 2) : Math.ceil(Math.sqrt(N * 1.8));
  nodes.forEach((n, i) => {
    const r = Math.floor(i / per), cnt = Math.min(per, nodes.length - r * per);
    n.x = ((i % per) - (cnt - 1) / 2) * NODE_X; n.z = NZ + r * NODE_Z;
    out.nodes[n.id] = { x: n.x, z: n.z };
  });
  const nZ = nodes.length ? Math.max(...nodes.map((n) => n.z)) : NZ, xs = nodes.map((n) => n.x);
  /* pods standing on their nodes (the Floor), each layer together */
  nodes.forEach((n) => {
    const ps = n.pods.filter((p) => !p.svclb).sort((a, b) => layerOf(A.nsMap[a.ns]) - layerOf(A.nsMap[b.ns]) || a.ns.localeCompare(b.ns));
    ps.forEach((p, k) => {
      const layer = Math.floor(k / 24), kk = k % 24, inLayer = Math.min(24, ps.length - layer * 24), rows = Math.ceil(inLayer / 6), row = Math.floor(kk / 6), inRow = Math.min(6, inLayer - row * 6);
      out.podFloor[p.id] = { x: n.x + (kk % 6 - (inRow - 1) / 2) * 0.72, y: NODE_TOP + 0.36 + layer * 0.62, z: n.z + (row - (rows - 1) / 2) * 0.72 };
    });
  });
  /* namespaces: decks on terraces */
  const show = A.nsList.filter((n) => showEmpty || !n.empty), sysNs = show.filter((n) => layerOf(n) === 0), rest = show.filter((n) => !sysNs.includes(n)), groups = [];
  if (A.detect.jarvis) {
    const core = rest.filter((n) => n.layer === 'platform' || n.layer === 'feature').sort((a, b) => a.layer.localeCompare(b.layer) * -1 || a.name.localeCompare(b.name)), apps = rest.filter((n) => n.layer === 'app');
    groups.push(core, apps, rest.filter((n) => !core.includes(n) && !apps.includes(n)));
  } else groups.push(rest);
  show.forEach((n) => {
    n.items = [...n.apps.map((a) => ({ id: a.id, t: 'app' })), ...n.gws.map((g) => ({ id: g.id, t: 'gw' })),
      ...n.svcs.slice().sort((a, b) => (b.type === 'LoadBalancer') - (a.type === 'LoadBalancer') || a.name.localeCompare(b.name)).map((s) => ({ id: s.id, t: 'svc' })),
      ...n.routes.map((r) => ({ id: r.id, t: 'rt' })), ...n.ings.map((r) => ({ id: r.id, t: 'rt' })), ...n.certs.map((c) => ({ id: c.id, t: 'cert' })),
      ...(n.fluxN ? [{ id: 'flux:' + n.name, t: 'flux' }] : []), ...n.pods.map((p) => ({ id: p.id, t: 'pod' })), ...n.vols.map((v) => ({ id: v.id, t: 'vol' })), ...(n.svclb ? [{ id: 'svclb:' + n.name, t: 'svclb' }] : [])];
    n.cols = Math.min(COLS, Math.max(3, Math.ceil(Math.sqrt(n.items.length * 1.7))));      // a deck is as wide as what stands on it
    n.rows = Math.max(1, Math.ceil(n.items.length / n.cols)); n.w = Math.max(n.cols * CELL + 1.4, deckName(n).length * 0.6 + 0.8); n.d = n.rows * CELL + 1.6;
  });
  // who talks to whom: policies, routes and LoadBalancers pull decks toward each other
  const W = new Map(), addW = (a, b, w) => { if (!a || !b || a === b) return; [[a, b], [b, a]].forEach(([x, y]) => { if (!W.has(x)) W.set(x, new Map()); W.get(x).set(y, (W.get(x).get(y) || 0) + w); }); };
  A.reach.forEach((r) => { if (!r.dns) addW(r.from, r.to, 1); });
  A.gws.forEach((g) => g.routes.forEach((r) => r.backs.forEach((b) => addW(A.nsMap[g.ns], A.nsMap[b.ns], 1))));
  A.routes.forEach((r) => r.backs.forEach((b) => addW(A.nsMap[r.ns], A.nsMap[b.ns], 0.5)));
  const exposed = (n) => n.svcs.filter((v) => v.type === 'LoadBalancer' || v.type === 'NodePort').length + n.pods.filter((q) => q.hostNet).length;
  const deg = (n) => [...(W.get(n) || new Map()).values()].reduce((t, v) => t + v, 0);
  const lbX = (n) => { const r = []; n.svcs.forEach((v) => (v.lb || []).forEach((ip) => { const nd = A.nodeByIp[ip]; if (nd) r.push(nd.x); })); n.pods.forEach((q) => { if (q.hostNet && q.node) r.push(q.node.x); }); return r; };
  const GN = A.detect.jarvis ? ['Jarvis platform', 'Hosted apps', 'Other'] : ['Workloads'], GC = A.detect.jarvis ? [0xc98bff, 0x4fd8ff, 0x5c8dff] : [0x4fd8ff];
  const bands = [{ t: 'System', c: 0x7d8aa0, list: sysNs }, ...groups.map((g, i) => ({ t: GN[i] || 'Other', c: GC[i] || 0x5c8dff, list: g }))].filter((g) => g.list.length);
  const rows = [];
  bands.forEach((g) => {
    const gc = Math.ceil(g.list.length / Math.max(1, Math.round(g.list.length / 6.5)));      // wide, shallow terraces: about six decks a row
    const Ls = g.list.slice().sort((x, y) => exposed(y) - exposed(x) || deg(y) - deg(x) || x.name.localeCompare(y.name)); g.rows = [];
    for (let i = 0; i < Ls.length; i += gc) { const r = { list: Ls.slice(i, i + gc), band: g }; rows.push(r); g.rows.push(r); }
  });
  const slotX = (r) => { const tw = r.list.reduce((t, n) => t + n.w, 0) + (r.list.length - 1) * 1.4; let x = -tw / 2; r.list.forEach((n) => { n.x = x + n.w / 2; x += n.w + 1.4; }); };
  rows.forEach(slotX);
  for (let it = 0; it < 8; it++) rows.forEach((r) => {
    const want = new Map();
    r.list.forEach((n) => { let sw = 0, sx = 0; (W.get(n) || new Map()).forEach((w, o) => { if (o.x != null && show.includes(o)) { sw += w; sx += w * o.x; } }); lbX(n).forEach((x) => { sw += 0.6; sx += 0.6 * x; }); want.set(n, sw ? sx / sw : n.x); });
    r.list.sort((x, y) => want.get(x) - want.get(y)); slotX(r);
  });
  let z = NZ - 8.5, y = 6, first = true;
  bands.forEach((g, gi) => {
    if (gi) { y += 0.7; z -= 1; }
    g.rows.forEach((r) => { if (!first) y += RISE; first = false; const d = Math.max(0, ...r.list.map((n) => n.d)); r.y = y; r.zc = z - d / 2; r.d = d; r.list.forEach((n) => { n.y = y; n.z = r.zc; }); z -= d + 1.6; });
  });
  const minZ = z, topY = y;
  bands.forEach((g) => g.rows.forEach((r, ri) => {
    const xl = Math.min(...r.list.map((n) => n.x - n.w / 2)) - 0.7, xr = Math.max(...r.list.map((n) => n.x + n.w / 2)) + 0.7;
    out.bands.push({ t: g.t, c: g.c, first: !ri, count: g.list.length, x: (xl + xr) / 2, y: r.y - 0.62, z: r.zc, w: xr - xl, d: r.d + 1.3, xl });
  }));
  show.forEach((n) => {
    out.decks.push({ id: n.id, x: n.x, y: n.y, z: n.z, w: n.w, d: n.d, sys: sysNs.includes(n) });
    n.items.forEach((it, k) => {
      const x = n.x - n.w / 2 + 1.15 + (k % n.cols) * CELL, zz = n.z - n.d / 2 + 1.15 + Math.floor(k / n.cols) * CELL, top = n.y + 0.12;
      let yy = top + 0.35, h = 1;
      if (it.t === 'svc') { const s = A.R[it.id]; h = svcH(s); yy = s.headless ? top + 0.42 : top + h / 2; }
      else if (it.t === 'gw') yy = top; else if (it.t === 'rt') yy = top + 0.12; else if (it.t === 'svclb') yy = top + 0.09;
      else if (it.t === 'app') yy = top + 0.68; else if (it.t === 'cert') yy = top + 0.52; else if (it.t === 'flux') yy = top + 0.26; else if (it.t === 'vol') yy = top + 0.3;
      out.items.push({ id: it.id, t: it.t, ns: n.id, x, y: yy, z: zz, h, top });
    });
  });
  /* the outside, and what traffic leaves for */
  const xmin = Math.min(-14, ...xs.map((x) => x - 3), ...show.map((n) => n.x - n.w / 2)), xmax = Math.max(14, ...xs.map((x) => x + 3), ...show.map((n) => n.x + n.w / 2)), curtZ = nZ + 10 + (hardware ? 0.5 : 0);
  // front to back: the router and the wall, the machines, the namespaces, then what traffic leaves for, behind and
  // above them: upstream DNS on the left, private ranges in the middle, the public internet on the right
  const backZ = minZ - 7, side = Math.max(16, A.cidrs.length * 5 + 9);
  out.ext = {
    curtZ, xmin, xmax, topY, backZ, wallW: Math.max(38, Math.max(0, ...xs) - Math.min(0, ...xs) + 17),      // a little wider than the machines
    addrs: A.ext.map((ip, i) => ({ id: 'addr:' + ip, x: xmin + 4 + i * 4, y: 5, z: curtZ - 3 })),
    cidrs: A.cidrs.map((c, i) => ({ id: 'ext:' + c, cidr: c, big: !c.endsWith('/32'), x: -((A.cidrs.length - 1) * 10) / 2 + i * 10, y: topY + 1.6 + (i % 2) * 2.4, z: backZ - (i % 2) * 2 })),
    public: { id: 'ext:public', x: side, y: topY + 4.5, z: backZ - 9 },
    resolver: A.zones.some((z) => z.by.length && z.targets.some((t) => t.file)) ? { id: 'ext:resolver', x: -side, y: topY + 2, z: backZ - 3 } : null,
    wan: { id: 'lab:router', x: 0, y: 1.6, z: curtZ },
  };
  // NodePorts answer on every node alike: they leave from one rail behind the machines, not from each of them
  out.npRail = { x0: Math.min(...xs, 0) - 2.6, x1: Math.max(...xs, 0) + 2.6, y: 1.5, z: NZ - 3.6 };
  out.switchZ = nZ + 6.5;
  out.bounds = { cx: (xmin + xmax) / 2, xmin, xmax, zmin: backZ - 12, zmax: curtZ, nZ, ytop: topY, span: Math.max(xmax - xmin, curtZ - backZ), minZ,
    rowW: (xs.length ? Math.max(...xs) - Math.min(...xs) : 0) + 8 };
  return out;
}
