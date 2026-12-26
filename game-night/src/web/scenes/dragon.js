/* dragon.js: the nine places of The Dragon of Little Sorrow, the people who live there, and the dragon,
   which is built once, below, out of parts, and seen from every side.

   Whatever moves here is a sheet of its own with `keep` set, so that Stage.plan doesn't paste it to
   its neighbours. Things joined to it are hung with no drift, or they'd come apart.               */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre, I = S.INK, mix = P.mix, rgba = P.rgba, E = P.Path.ellipse, R = P.Path.rect, poly = P.Path.poly, smooth = S.smooth;
var CALM = !document.documentElement.animate || !!(root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
var X = 90, W = 1360, NONE = { back: null, foot: null, shadow: null };

/* ---------- small tools ---------- */
function as(who, more) { var o = {}, k; for (k in who) o[k] = who[k]; for (k in more) o[k] = more[k]; return o; }
/* Turn, slide or fade a finished sheet, for ever. x, y: the point on the stage that it turns about. */
function moves(s, x, y, frames, ms, o) {
  s.keep = true; s.el.style.transformOrigin = (x - s.x + s.pad) + 'px ' + (y - s.y + s.pad) + 'px';
  if (!CALM) s.el.animate(frames, as({ duration: ms, iterations: Infinity, easing: 'ease-in-out' }, o));
  return s;
}
/* The rig, by scene: how dark it is, what the candles still reach, and lamps of the scene's own.
   o.lamps: [{ x, y, r, i, c, sx, sy, z0, z1 }], each for the sheets from depth z0 to z1. */
function lights(on, o) {
  var rig = on.rig;
  rig.ambient = function (z) { return mix(o.near, o.deep || o.near, Math.max(0, Math.min(1, z))); };
  rig.lamps = function (z) {
    var out = [], u = Math.max(0, Math.min(1, z)), i = Math.max(0, (o.candle || .8) - (o.fall || .8) * u);
    this.candles.forEach(function (c) { if (c.on && i) out.push({ x: c.x, y: 742, r: 330 + 480 * u, i: i, c: '#ffb573' }); });
    if (this.spot && z >= 0) out.push({ x: this.spot.x, y: this.spot.y, r: 250, sy: 1.25, i: (o.limelight || .5) * (1 - u), c: '#fff0cf' });
    (o.lamps || []).forEach(function (l) { if (z >= (l.z0 === undefined ? 0 : l.z0) && z <= (l.z1 === undefined ? 1 : l.z1)) out.push(l); });
    return out;
  };
  rig.back = function (z) { return z > .08 && o.rim ? rgba(o.rim, .22 + .4 * z) : null; };
  if (o.foot !== undefined) rig.foot = function (z) { return o.foot ? rgba(o.foot, .4 * (1 - z)) : null; };
  return rig;
}
function word(p, t, x, y, size, o) {
  o = o || {}; var g = p.s.g, m = p.m; g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.translate(x, y); if (o.turn) g.rotate(o.turn * Math.PI / 180);
  g.globalAlpha = o.a || .92; g.fillStyle = o.c || '#4a1518'; g.font = '900 ' + size + 'px Besley, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0, o.w || 400); g.restore();
}
/* a flat shadow lying on something: no edge, no grain */
function shade(p, d, a, c) { p.cut(d, { fill: c || '#160a1e', alpha: a, lift: 0, edge: 0, grain: 0, curl: 0 }); }
/* light or dark in the air, on a sheet of its own or over the one that's being cut */
function haze(g, k, x, y, r, sy, stops) {
  g.save(); g.setTransform(k, 0, 0, k * sy, x * k, y * k); var h = g.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(function (q) { h.addColorStop(q[0], q[1]); }); g.fillStyle = h; g.fillRect(-r, -r, r * 2, r * 2); g.restore();
}
/* light that shines through the holes in a sheet: laid under it, once it's lit */
function through(p, x, y, r, sy, stops) { p.s.late.push(function (g) { g.save(); g.globalCompositeOperation = 'destination-over'; haze(g, p.s.k, x - p.s.x + p.s.pad, y - p.s.y + p.s.pad, r, sy, stops); g.restore(); }); }
function many(n, f) { var d = ''; for (var i = 0; i < n; i++) d += f(i) + ' '; return d; }
function bar(p, x0, y0, x1, y1, t, c, o) { var a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a) * t / 2, ny = Math.cos(a) * t / 2; p.cut(poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]), as({ fill: c, lift: 2 }, o)); }

/* ---------- the dragon ---------- faces left. Seven years of green paint, out of five different tins,
   over a pair of curtains, a flour sack, a mattress cover, and whatever else the village could spare. */
var GREEN = ['#6a9a4c', '#4f8450', '#7fa84e', '#457a52', '#5d9150'], CURTAIN = '#b8392e', SACK = '#e0cb98', TICKING = '#6f93a0', OCHRE = '#d99a2e', TOOTH = '#fbeed0', DEEP = '#2b4a3a';

function along(pts, t) {
  var n = pts.length - 1, u = Math.max(0, Math.min(.9999, t)) * n, i = Math.floor(u), f = u - i, a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(n, i + 2)];
  return [0, 1, 2].map(function (k) { return .5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - e[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + e[k]) * f * f * f); });
}
/* one patch, sewn on by a different person each time */
function patch(p, x, y, w, h, c, o) {
  o = o || {}; var q = p.at(x, y, 1, o.turn || 0), a = w / 2, b = h / 2, i, d = '';
  q.cut('M' + -a + ' ' + (-b + 2) + ' L' + (a - 3) + ' ' + -b + ' L' + a + ' ' + (b - 2) + ' L' + (-a + 2) + ' ' + b + ' Z', { fill: c, lift: 1.2 });
  if (o.stripe) { for (i = -a + 6; i < a - 2; i += o.stripe) d += 'M' + i + ' ' + (-b + 3) + ' L' + i + ' ' + (b - 3) + ' '; q.ink(d, { w: 2.4, even: 1, a: .45, c: o.sc || '#f7ecd0' }); }
  if (o.word) word(q, o.word, 0, 1, o.size || h * .42, { w: w * .86, a: .75 });
  d = ''; for (i = -a + 5; i < a - 2; i += 9) d += 'M' + i + ' ' + (-b - 3) + ' L' + (i + 1) + ' ' + (-b + 4) + ' M' + i + ' ' + (b + 3) + ' L' + (i + 1) + ' ' + (b - 4) + ' ';
  for (i = -b + 6; i < b - 2; i += 9) d += 'M' + (-a - 3) + ' ' + i + ' L' + (-a + 4) + ' ' + (i + 1) + ' M' + (a + 3) + ' ' + i + ' L' + (a - 4) + ' ' + (i + 1) + ' ';
  q.ink(d, { w: 1.7, even: 1, a: .75, c: o.thread || '#f3e2bd', jit: 0 });
}
/* neck, back or tail: hoops with canvas over them. pts run from the tail end towards the head: [x, y, half its width].
   up: which side the flags are on (1 or -1); patches: { ring: colour } */
function hoops(p, pts, o) {
  var n = o.n || 12, r = p.s.r, up = o.up || 1, i, j, q = [], c;
  for (i = 0; i <= n + 1; i++) { var t = i / n, a = along(pts, t - .012), b = along(pts, t + .012), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = along(pts, t); q.push({ x: m[0], y: m[1], w: m[2], tx: (b[0] - a[0]) / l, ty: (b[1] - a[1]) / l }); }
  function on(k, u, f) { return [k.x - k.ty * k.w * u * up + k.tx * f, k.y + k.tx * k.w * u * up + k.ty * f]; }
  if (o.flags !== 0) for (i = 0; i < n; i++) {
    var A = on(q[i], .8, 0), B = on(q[i + 1], .8, 0), M = on(q[i], 1, 0), hh = (o.flag || .62) * q[i].w + 7, k = q[i];
    p.cut(poly([A, [M[0] - k.ty * up * hh - k.tx * hh * .25, M[1] + k.tx * up * hh - k.ty * hh * .25], B]), { fill: (o.colours || [OCHRE, CURTAIN])[i % 2], lift: 2 });
  }
  for (i = n - 1; i >= 0; i--) {
    var s = q[i], e = q[i + 1], step = Math.hypot(e.x - s.x, e.y - s.y), f0 = e.w * .24, out = [], teeth = Math.max(4, Math.round(e.w / 7));
    c = (o.patches && o.patches[i]) || mix(GREEN[(i * 2 + (o.from || 0)) % 5], '#0f2030', (o.dim || 0));
    out.push(on(s, -1, 0)); out.push(on(s, 1, 0));
    for (j = 0; j <= teeth; j++) { var u = 1 - 2 * j / teeth, f = f0 * Math.sqrt(Math.max(0, 1 - u * u)); out.push(on(e, u * 1.03, f + step * .12)); if (j < teeth) out.push(on(e, u - 1 / teeth, f + step * .12 + 4 + e.w * .06)); }
    p.cut(poly(out), { fill: c, lift: o.lift || 2.6, wash: 1.3 });
    if (o.belly !== 0) { var a0 = on(s, -1, 0), a1 = on(s, -.42, 0), b1 = on(e, -.42, f0 * .8 + step * .1), b0 = on(e, -1, step * .1); p.cut(poly([a0, a1, b1, b0]), { fill: mix(o.under || '#dcbf7a', i % 2 ? '#7a5a3a' : '#fff0c8', .14 + (o.dim || 0)), lift: 1, edge: .8 }); }
    var h1 = on(s, .96, 0), h2 = on(s, 0, f0 * 1.05), h3 = on(s, -.96, 0); if (i) p.ink('M' + h1.join(' ') + ' Q' + h2.join(' ') + ' ' + h3.join(' '), { w: 1.6, a: .28, even: 1 });
  }
  var edge = [], inn = []; q.slice(0, n + 1).forEach(function (k) { edge.push(on(k, -1, 0)); inn.push(on(k, -.1, 0)); });
  if (o.hatch !== 0) p.hatch(poly(edge.concat(inn.reverse())), { a: o.angle || 70, gap: 5, w: 1.5, k: .34 });
  return q;
}
/* teeth along a line from (x0,y0) to (x1,y1); down: 1 or -1. Tooth number `key` came off a piano. */
function teeth(p, x0, y0, x1, y1, n, h, down, key, o) {
  o = o || {}; var i, r = p.s.r;
  for (i = 0; i < n; i++) {
    var x = x0 + (x1 - x0) * i / n, w = (x1 - x0) / n, y = y0 + (y1 - y0) * i / n + (o.sag || 0) * Math.sin(Math.PI * (i + .5) / n), l = h * (.78 + r() * .4) * (i % 3 === 1 ? 1.12 : 1) * down, v = .1 * w;
    if (i === key) { p.cut(poly([[x + v, y - 3 * down], [x + w - v, y - 3 * down], [x + w - v, y + h * 1.12 * down], [x + v, y + h * 1.14 * down]]), { fill: '#fffaf0', lift: 2.2 }); p.cut(poly([[x + w * .62, y - 3 * down], [x + w * 1.12, y - 3 * down], [x + w * 1.1, y + h * .7 * down], [x + w * .64, y + h * .7 * down]]), { fill: '#1c1620', lift: 2.4, core: '#9a90a8' }); }
    else p.cut('M' + (x + v) + ' ' + (y - 3 * down) + ' L' + (x + w - v) + ' ' + (y - 3 * down) + ' Q' + (x + w * .86) + ' ' + (y + l * .6) + ' ' + (x + w * (.42 + r() * .16)) + ' ' + (y + l) + ' Q' + (x + w * .1) + ' ' + (y + l * .55) + ' ' + (x + v) + ' ' + (y - 3 * down) + ' Z', { fill: mix(mix(TOOTH, OCHRE, r() * .22), o.tint || TOOTH, o.tint ? .45 : 0), lift: 2.2 });
  }
}
/* The head in profile, looking left; the hinge of the jaw is at 0, 0. The jaw is separate, so that it can move.
   eye: 0 shut to 1; warm: how much light comes out between the teeth */
var SKULL = 'M30 26 C54 -10 52 -66 22 -88 C-4 -106 -40 -104 -62 -86 C-84 -68 -112 -62 -146 -60 C-160 -78 -196 -82 -212 -62 C-230 -44 -234 -16 -222 -4 C-216 2 -206 4 -196 3 L-60 8 C-30 10 0 20 30 26 Z';
function throat(p, o) {            /* what's behind the teeth: painted red, with a lamp in it */
  var d = 'M14 0 L-196 -2 L-190 30 C-130 52 -50 44 10 26 Z'; p.cut(d, { fill: '#4b1420', lift: 0 });
  if (o.warm) { p.lit(d, { c: '#ffae42', c2: '#a5341c', i: o.warm, halo: o.halo === undefined ? 1.5 : o.halo, ox: .1, oy: 0, free: 1 }); }
}
function head(p, o) {
  o = o || {}; var i, g = function (k) { return mix(GREEN[k], '#0f2030', o.dim || 0); };
  /* the far horn is the leg of somebody's table */
  p.at(-50, -88, 1, -14).cut('M-8 8 L-7 -8 Q-14 -14 -7 -20 L-6 -34 Q-15 -44 -6 -54 L-5 -66 Q-11 -72 -4 -78 L0 -86 L4 -78 Q11 -72 5 -66 L6 -54 Q15 -44 6 -34 L7 -20 Q14 -14 7 -8 L8 8 Z', { fill: '#8a5230', lift: 2.5 });
  /* a ruff of flags, where the neck joins */
  for (i = 0; i < 6; i++) p.at(30 - i * 5, -4 - i * 17, 1, 62 - i * 14).cut('M-12 6 L0 ' + (-44 - (i % 2) * 10) + ' L12 6 Z', { fill: [CURTAIN, OCHRE, SACK][i % 3], lift: 2.2 });
  p.cut(SKULL, { fill: g(1), lift: 4, to: g(2), wash: 1.4 });
  p.hatch('M30 26 L-196 3 L-190 -14 L-60 -10 L20 -10 Z', { a: 20, gap: 4.5, w: 1.4, k: .36 });
  p.cut('M-222 -4 C-234 -16 -230 -44 -212 -62 C-196 -82 -160 -78 -146 -60 C-140 -44 -142 -20 -150 2 L-196 3 C-206 4 -216 2 -222 -4 Z', { fill: g(4), lift: 2 });
  patch(p, -98, -30, 46, 40, CURTAIN, { turn: -6, stripe: 0 }); patch(p, -24, -12, 40, 28, SACK, { turn: 10, word: 'FLOUR', size: 11 });
  /* nostril, and what comes out of it */
  p.cut(E(-198, -42, 13, 9), { fill: '#24101c', lift: 0 }); if (o.warm) p.bloom(-198, -40, 26, '#ff9a3c', .8 * o.warm);
  p.cut('M-216 -50 Q-200 -66 -180 -50 Q-198 -57 -212 -44 Z', { fill: g(2), lift: 2 });
  /* the eye is a carriage lamp */
  if (o.eye !== undefined && o.eye <= 0) { p.cut(E(-54, -58, 23, 19), { fill: g(3), lift: 2 }); p.ink('M-76 -56 Q-54 -44 -32 -56', { w: 3.4, a: .85 }); }
  else {
    p.cut(E(-54, -58, 25, 21), { fill: '#3a2a20', lift: 2.5 }); p.pin(-76, -58, 2.6); p.pin(-32, -58, 2.6);
    p.lit(E(-54, -58, 19, 16), { c: '#ffd23c', c2: '#e08a1c', halo: o.halo === undefined ? 3.4 : o.halo, oy: .1 });
    p.s.late.push(function () { p.cut('M-57 -72 Q-49 -58 -57 -44 Q-64 -58 -57 -72 Z', { fill: '#1a0c10', lift: 0, edge: 0, grain: 0 }); p.cut('M-84 -66 C-74 -88 -44 -90 -26 -70 L-28 -62 C-46 -74 -66 -72 -82 -58 Z', { fill: mix(g(3), '#0a0818', o.lid || .25), lift: 3 }); });
  }
  /* near ear, and the near horn, which is off a cow */
  p.cut('M4 -78 C26 -104 62 -106 84 -92 C66 -84 56 -66 26 -60 Z', { fill: g(0), lift: 3 }); p.cut('M16 -78 C32 -94 56 -97 70 -91 C56 -86 46 -74 26 -68 Z', { fill: SACK, lift: 1 });
  p.cut('M-30 -92 C-34 -126 -14 -150 22 -156 C6 -142 -4 -120 -4 -90 Z', { fill: '#efe0bd', lift: 3 }); p.ink('M-31 -104 Q-18 -98 -4 -103 M-28 -118 Q-16 -112 -1 -117 M-20 -132 Q-10 -128 3 -131', { w: 2, a: .5 });
  if (o.warm) p.s.late.push(function () { teeth(p, -212, 2, -46, 7, 9, 26, 1, 5, { tint: '#d98a3c' }); p.cut('M-222 -8 C-200 0 -120 2 -34 6 L-34 13 C-120 10 -200 9 -220 1 Z', { fill: '#8a6a34', lift: 0 }); }); else teeth(p, -212, 2, -46, 7, 9, 26, 1, 5);
  p.cut('M-222 -8 C-200 0 -120 2 -34 6 L-34 13 C-120 10 -200 9 -220 1 Z', { fill: g(3), lift: 2 });   /* the lip */
}
function jaw(p, o) {
  o = o || {}; var g = function (k) { return mix(GREEN[k], '#0f2030', o.dim || 0); }, i;
  /* a beard: it was a mop */
  for (i = 0; i < 9; i++) { var x = -186 + i * 9, l = 46 + (i * 29 % 23); p.cut('M' + x + ' 22 Q' + (x - 6) + ' ' + (24 + l * .6) + ' ' + (x + 2) + ' ' + (28 + l) + ' Q' + (x + 9) + ' ' + (26 + l * .5) + ' ' + (x + 10) + ' 22 Z', { fill: mix('#efe3c6', '#8a7a66', (i % 3) * .2), lift: 1.8 }); }
  teeth(p, -200, 12, -52, 15, 8, 22, -1, -1);
  p.cut('M12 -8 C-8 14 -50 18 -110 16 C-150 16 -184 14 -204 4 C-212 14 -206 32 -184 38 C-130 50 -50 52 -8 40 C16 32 28 12 12 -8 Z', { fill: g(0), lift: 3.5, to: g(3) });
  p.hatch('M12 6 L-196 26 L-184 38 L-8 40 Z', { a: 12, gap: 4.5, w: 1.4, k: .4 });
  patch(p, -120, 30, 34, 20, TICKING, { turn: 2, stripe: 7 });
  /* one of Osk's hinges */
  p.cut('M-74 14 Q-66 20 -74 27 L-2 24 L10 8 L6 -4 L-8 2 L-10 14 Z', { fill: '#4a5058', lift: 2.4, core: '#c8d4e0' }); p.pin(-60, 20, 3); p.pin(-36, 19, 3); p.cut(E(0, 0, 13), { fill: '#5b626b', lift: 2.5, core: '#d8e0ea' }); p.pin(0, 0, 6);
}
/* a wing: broomsticks and canvas, from the shoulder at 0, 0. good: how it looks as a shadow */
var RIBS = [[-150, -196], [-216, -96], [-214, 6], [-168, 86], [-96, 130]];
function wing(p, o) {
  o = o || {}; var i, w = [-64, -118], g = function (k) { return mix([GREEN[2], CURTAIN, GREEN[3], SACK, GREEN[0]][k], '#0f2030', o.dim || 0); }, a, b;
  var fans = RIBS.concat([[-20, 60]]);
  for (i = 0; i < 5; i++) { a = fans[i]; b = fans[i + 1]; p.cut('M' + (i < 3 ? w[0] + ' ' + w[1] : '-30 -50') + ' L' + a.join(' ') + ' Q' + ((a[0] + b[0]) / 2 * .80 - 8) + ' ' + ((a[1] + b[1]) / 2 * .86) + ' ' + b.join(' ') + ' L0 0 Z', { fill: g(i), lift: 2.4, wash: 1.3 }); }
  p.hatch(poly([w].concat(fans, [[0, 0]])), { a: 50, gap: 6, w: 1.5, k: .26 });
  for (i = 0; i < 5; i++) bar(p, w[0], w[1], RIBS[i][0] * 1.02, RIBS[i][1] * 1.02, 6, '#a8743c', { lift: 1.8 });
  bar(p, 6, 6, w[0], w[1], 13, '#8f5f37', { lift: 3 }); p.pin(w[0], w[1], 6);
  if (o.string !== 0) bow(p.at(0, 0), 1);
}
function bow(p, s) { p = p.at(0, 0, s || 1); p.cut('M0 0 C-18 -16 -30 -8 -26 2 C-22 10 -10 6 0 0 C18 -16 30 -8 26 2 C22 10 10 6 0 0 Z', { fill: '#f3e6c4', lift: 2 }); p.cut('M-2 0 L-14 26 L-8 27 L1 3 L10 28 L16 25 L3 0 Z', { fill: '#e6d3a4', lift: 1.6 }); p.cut(E(0, 1, 5), { fill: '#fff4d8', lift: 1.5 }); }
function claw(p, l, o) { p.cut('M-7 -4 Q-14 ' + (l * .4) + ' -26 ' + l + ' Q2 ' + (l * .8) + ' 9 -3 Z', as({ fill: '#f2e2bb', lift: 2.2 }, o)); }
function leg(p, o) {               /* a front leg, foot flat on the floor at 0, 0, pointing left */
  o = o || {}; var g = function (k) { return mix(GREEN[k], '#0f2030', o.dim || 0); }, h = o.h || 150;
  p.cut('M-26 -8 C-34 ' + (-h * .4) + ' -48 ' + (-h * .6) + ' -44 ' + -h + ' L50 ' + -h + ' C52 ' + (-h * .6) + ' 34 ' + (-h * .4) + ' 34 -8 Z', { fill: g(3), lift: 3.5, to: g(4) }); p.hatch('M4 -8 L10 ' + -h + ' L50 ' + -h + ' L34 -8 Z', { a: 80, gap: 5, w: 1.5, k: .4 });
  patch(p, -4, -h * .52, 40, 34, o.patch || OCHRE, { turn: 8 });
  p.cut('M-54 2 C-58 -20 -30 -30 0 -30 C28 -30 42 -20 42 2 Z', { fill: g(0), lift: 3 });
  [[-44, 0], [-20, 1], [6, 1]].forEach(function (q, i) { p.cut('M' + (q[0] - 8) + ' -13 Q' + (q[0] - 26) + ' -8 ' + (q[0] - 28) + ' 4 Q' + (q[0] - 8) + ' 5 ' + (q[0] + 10) + ' 2 Q' + (q[0] + 10) + ' -10 ' + (q[0] - 8) + ' -13 Z', { fill: '#f2e2bb', lift: 2 }); if (i === 1 && o.string !== 0) bow(p.at(q[0] - 2, -11), .56); });
}

/* ---------- the people ---------- one design each */
var WHO = {
  mayor: { coat: '#6b3568', to: '#3d2048', look: -.7, hairKind: 'bun', hair: '#cfc6c0', skin: '#e6b48e', collar: I.cream, h: 146, girth: .98, brow: 5, mouth: 'smile', l: [26, -92], r: [-26, 92], hemTrim: OCHRE,
    extra: function (p, h) { p.ink('M-15 ' + (h + 6) + ' Q-16 ' + (h + 40) + ' 0 ' + (h + 52) + ' Q16 ' + (h + 40) + ' 15 ' + (h + 6), { w: 6.5, even: 1, c: '#e8b23e', a: 1 }); p.cut(E(0, h + 58, 13), { fill: '#f0be4a', lift: 2.6 }); p.cut(P.Path.star(0, h + 58, 8), { fill: '#a5681c', lift: 0, edge: .4 }); },
    after: function (p) { p.cut('M-38 -56 Q-32 -36 0 -34 Q32 -36 38 -56 Q22 -51 13 -64 Q0 -78 -13 -64 Q-22 -51 -38 -56 Z', { fill: '#4a2450', lift: 3 }); p.ink('M-37 -55 Q-22 -50 -13 -63 Q0 -77 13 -63 Q22 -50 37 -55', { w: 3.4, even: 1, c: '#e8b23e', a: 1 }); p.cut(E(-14, -47, 7), { fill: CURTAIN, lift: 2 }); p.pin(-14, -47, 2.4); } },
  osk: { coat: '#c9803a', to: '#8a5228', look: .6, hat: 'cap', hatFill: '#4b6674', beard: '#b8542a', hair: '#b8542a', skin: '#e2a77c', apron: '#6a4128', h: 142, girth: .9, brow: 4,
    after: function (p) { p.cut('M14 -30 L31 -37 L32 -33 L15 -26 Z', { fill: '#e8b23e', lift: 1.5 }); } },
  nan: { coat: '#a8432c', look: .4, apron: I.cream, h: 116, girth: 1.34, hairKind: 'wild', hair: '#8a4a26', skin: '#eab491', mouth: 'smile', brow: 3,
    after: function (p) { p.cut(S.leafy(p.s.r, 0, -44, 31, 20, 3, 7), { fill: '#fbf0d6', lift: 3 }); p.cut('M-24 -35 Q0 -42 24 -35 L24 -30 Q0 -37 -24 -30 Z', { fill: CURTAIN, lift: 1.4 }); } },
  pim: { coat: '#4e93ae', to: '#2f5f7c', look: -.6, h: 76, flare: 27, hem: -18, arm: 42, hair: '#6b2f1c', hairKind: 'fringe', skin: '#f0bf98', wide: 1, brow: 6, apron: '#f3e2bd',
    extra: function (p, h) { [-1, 1].forEach(function (k) { p.cut('M' + k * 14 + ' ' + (h - 40) + ' Q' + k * 30 + ' ' + (h - 46) + ' ' + k * 44 + ' ' + (h - 34) + ' L' + k * 47 + ' ' + (h - 26) + ' Q' + k * 28 + ' ' + (h - 34) + ' ' + k * 13 + ' ' + (h - 28) + ' Z', { fill: '#6b2f1c', lift: 2 }); p.cut('M' + k * 40 + ' ' + (h - 42) + ' L' + k * 58 + ' ' + (h - 40) + ' L' + k * 46 + ' ' + (h - 31) + ' L' + k * 56 + ' ' + (h - 20) + ' L' + k * 40 + ' ' + (h - 24) + ' Z', { fill: CURTAIN, lift: 2 }); }); } },
  baker: { coat: '#cfa877', look: .5, apron: '#fff6e2', h: 138, girth: 1.62, skin: '#f0b796', tache: '#7a4526', hair: '#7a4526', mouth: 'smile', brow: 3,
    after: function (p) { p.cut('M-22 -34 L-23 -52 C-42 -58 -40 -86 -18 -82 C-10 -98 14 -96 18 -82 C40 -86 42 -58 23 -52 L22 -34 Q0 -41 -22 -34 Z', { fill: '#fff4dc', lift: 3 }); p.ink('M-10 -52 Q-14 -66 -8 -76 M4 -52 Q6 -66 12 -74', { w: 1.8, a: .35 }); } },
  sprake: { coat: '#5c6a74', to: '#39434e', look: -.8, h: 110, girth: .78, hat: 'bowler', hatFill: '#262b34', band: '#8c96a0', collar: '#f6efdc', tache: '#2b2730', hair: '#2b2730', skin: '#e9c3a4', buttons: 4, mouth: 'flat', brow: 0, legs: '#262b34',
    after: function (p, o) { var f = o.look * 7 + o.look; p.ink(E(f - 8, -25, 6.5) + ' ' + E(f + 8, -25, 6.5), { w: 2, even: 1, c: '#e8d9a8', a: 1 }); } }
};
function folk(p, who, more) { var o = as(WHO[who], more); S.person(p, o); if (o.after) o.after(p.at(o.look * 3, -(o.h || 132) - 8, o.head || 1), o); }
/* Bishop, who has never lost. Faces left. */
function goose(p) {
  p.cut('M-6 -8 L-2 -30 L4 -30 L2 -8 L10 -2 L10 2 L-14 2 L-12 -3 Z', { fill: '#e07a2c', lift: 1.5 });
  p.cut('M-34 -44 C-34 -70 0 -76 26 -70 C44 -66 56 -76 66 -80 C62 -58 50 -30 14 -24 C-14 -20 -34 -26 -34 -44 Z', { fill: '#fbf4e2', lift: 3 });
  p.cut('M-34 -50 C-40 -80 -26 -96 -30 -112 C-34 -128 -56 -128 -58 -112 C-52 -104 -48 -96 -50 -82 C-54 -60 -44 -40 -24 -36 Z', { fill: '#fffaf0', lift: 2.5 });
  p.cut('M-54 -116 L-80 -106 L-56 -103 Z', { fill: '#ee8a30', lift: 2 }); p.ink('M-56 -110 L-74 -107', { w: 1.6 }); p.cut(E(-48, -113, 2.8), { fill: I.line, lift: 0, edge: 0, grain: 0 }); p.ink('M-56 -121 L-42 -117', { w: 3, even: 1 });
  p.cut('M-14 -56 C8 -66 34 -62 50 -66 C40 -46 20 -34 -4 -36 C-16 -38 -20 -48 -14 -56 Z', { fill: '#e9dfc8', lift: 2.4 }); p.ink('M2 -46 Q22 -46 34 -56 M-4 -52 Q16 -54 30 -60', { w: 1.6, a: .4 });
}
/* five petals; a cloud, or a puff of anything */
function bloom(x, y, r, a) { var d = 'M' + (x + Math.cos(a) * r * .55) + ' ' + (y + Math.sin(a) * r * .55), i; for (i = 0; i < 5; i++) { var b = a + (i + .5) * 1.2566, c = a + (i + 1) * 1.2566; d += ' Q' + (x + Math.cos(b) * r * 1.75) + ' ' + (y + Math.sin(b) * r * 1.75) + ' ' + (x + Math.cos(c) * r * .55) + ' ' + (y + Math.sin(c) * r * .55); } return d + ' Z'; }
function puff(x, y, r, n, t) { var d = '', i; n = n || 7; for (i = 0; i <= n; i++) { var c = (t || 0) + i / n * P.TAU, b = c - .5 / n * P.TAU, q = [x + Math.cos(c) * r * 1.2, y + Math.sin(c) * r * .82], m = 1.32 + .16 * Math.sin(i * 2.7); d += i ? ' Q' + (x + Math.cos(b) * r * 1.2 * m) + ' ' + (y + Math.sin(b) * r * .82 * m) + ' ' + q.join(' ') : 'M' + q.join(' '); } return d + ' Z'; }
/* flowers, in a cone of newspaper: the hand is at 0, 0 */
function posy(p, cs, o) {
  o = o || {}; var i, r = p.s.r, d = ['', '', ''], n = o.n || 9;
  p.cut('M-24 -14 L0 30 L22 -16 Z', { fill: '#efe2c0', lift: 2.5 }); p.ink('M-12 -8 L0 20 M8 -10 L2 16', { w: 1.2, a: .35 });
  p.cut(S.leafy(r, 0, -26, 35, 28, 10, 11), { fill: '#5d7a3c', lift: 2 });
  for (i = 0; i < n; i++) { var a = i * 2.4, l = 24 * Math.sqrt((i + .4) / n); d[i % 3] += bloom(Math.cos(a) * l * 1.2, -28 + Math.sin(a) * l, 10.5, a) + ' '; }
  d.forEach(function (q, j) { if (q) p.cut(q, { fill: cs[j], lift: 2.4 }); });
  p.cut(many(n, function (i) { var a = i * 2.4, l = 24 * Math.sqrt((i + .4) / n); return E(Math.cos(a) * l * 1.2, -28 + Math.sin(a) * l, 3); }), { fill: '#7a3a1c', lift: 0, edge: .3 });
}
function crate(p, w, h) { var i; for (i = 0; i < 4; i++) p.cut(R(-w / 2, -h + i * h / 4, w, h / 4 - 5), { fill: mix('#a8743c', '#2a1420', (i % 2) * .16), lift: 2.4 }); [-1, 1].forEach(function (k) { p.cut(R(k * (w / 2 - 6) - 5, -h - 3, 10, h + 5), { fill: '#8a5a30', lift: 2.4 }); }); }

/* ---------- the street ---------- the sun has got down behind the quarry, and shines through the bite */
root.Scenes['dragon/street'] = { sun: [1130, 380], spot: [716, 694], goat: { x: 520, y: 692, s: 1.02 }, draw: function (on) {
  var SX = 1130, SY = 352, i;
  lights(on, { near: '#5c4c72', deep: '#74607e', candle: .6, fall: 1, rim: '#ffd468', lamps: [{ x: SX, y: SY + 40, r: 760, i: .95, c: '#ffc04a', z0: .5 }, { x: SX - 60, y: 660, r: 720, i: .75, c: '#ffb648', z0: .1, z1: .35 }] });
  on.far(function () {
    var sk = T.sky({ x: X, y: 70, w: W, h: 600, sun: [SX, SY], seed: 12, stars: 0, bands: [['#55507c', 0], ['#84708c', .12], ['#b88d86', .20], ['#dba76c', .29], ['#edb850', .39], ['#f5c850', .50], ['#f9d878', .64]], clouds: [[.30, .22, .44, 17, '#a08496', .6], [.50, .33, .40, 15, '#f3c878', .7], [.16, .42, .30, 13, '#f7dc96', .7], [.74, .15, .30, 14, '#c99a8c', .6]] });
    T.job(function () { var p = sk.pen; p.cut(E(SX, SY + 4, 66), { fill: '#fff3c4', lift: 0, edge: .6 }); p.bloom(SX, SY, 300, '#ffd040', .8); sk.late.forEach(function (f) { f(sk.g); }); sk.late = []; });
    on.put(sk, 0);
    on.sheet(.95, 21, 1.5, function (p) {
      var d = 'M80 500 C240 470 420 480 560 440 C700 396 800 312 900 246 C930 226 960 214 996 210', cx = 1126, cy = 214, n = 5;
      for (i = 0; i < n; i++) { var a = (180 - (i + 1) * 172 / n) * Math.PI / 180, b = (180 - (i + .5) * 172 / n) * Math.PI / 180, r1 = 130, r2 = i === 0 || i === n - 1 ? 164 : 186; d += ' Q' + (cx + Math.cos(b) * r2) + ' ' + (cy + Math.sin(b) * r2) + ' ' + (cx + Math.cos(a) * r1) + ' ' + (cy + Math.sin(a) * r1); }
      p.cut(d + ' C1300 236 1380 292 1470 320 L1470 700 L80 700 Z', { fill: '#54446c', lift: 0, facet: 15, curl: .05 });
      p.cut('M80 552 C300 520 480 540 640 492 C800 444 900 440 1010 460 C1150 486 1300 430 1470 450 L1470 700 L80 700 Z', { fill: '#48395f', lift: 5, facet: 17, curl: .05 });
      p.cut('M700 700 C730 610 900 600 890 552 C880 512 780 520 800 470 C820 424 1040 440 1090 392 L1118 394 C1080 452 860 446 846 480 C838 510 960 510 966 556 C972 610 880 640 880 700 Z', { fill: '#d9a56c', lift: 1.5 });
      S.hedge(p, 620, 516, 800, 462, { h: 10, step: 6, fill: '#43345c' }); S.hedge(p, 1180, 470, 1400, 446, { h: 10, step: 6, fill: '#43345c' });
      [[850, 290, 40], [874, 276, 54], [1330, 270, 44]].forEach(function (t) { S.tree(p.at(t[0], t[1]), { kind: 'poplar', h: t[2], fill: '#5b4a70', trunk: '#3a2a44' }); });
      p.bloom(SX, SY + 30, 260, '#ffb02e', .28);
      through(p, SX, SY - 10, 250, 1, [[0, '#fff8d8'], [.22, '#fff2bc'], [.26, 'rgba(255,226,130,.96)'], [.55, 'rgba(255,204,96,.55)'], [1, 'rgba(255,190,80,0)']]);
    });
  });
  /* somebody up there is thinking */
  [[1160, 300, 13], [1186, 250, 21], [1146, 186, 33]].forEach(function (q, j) {
    var s = on.sheet(.85, 31 + j, 0, function (p) { var u = q[2]; p.cut(puff(q[0] - u * .1, q[1] - u * .1, u * .8, 7, j), { fill: '#fffaf0', lift: 0, curl: .1 }); p.cut(puff(q[0] - u * .62, q[1] + u * .3, u * .42, 6, j), { fill: '#fff0d0', lift: 1.6 }); p.cut(puff(q[0] + u * .5, q[1] + u * .34, u * .5, 6, j + 1), { fill: '#fff4dc', lift: 1.6 }); }, { ambient: '#fff0e0', foot: null, shadow: [{ x: 0, y: 3, b: 8, a: .3 }] }, [q[0] - 50, q[1] - 40, 100, 80]);
    moves(s, q[0], q[1], [{ transform: 'translate(' + (1112 - q[0]) + 'px,' + (366 - q[1]) + 'px) scale(.2)', opacity: 0, offset: 0 }, { transform: 'translate(' + (1112 - q[0]) * .4 + 'px,' + (366 - q[1]) * .4 + 'px) scale(.8)', opacity: 1, offset: .16 }, { transform: 'none', opacity: 1, offset: .3 }, { transform: 'translate(2px,-6px) scale(1.04)', opacity: 1, offset: .62 }, { transform: 'translate(6px,-22px) scale(1.2)', opacity: 0, offset: .78 }, { transform: 'translate(6px,-22px) scale(1.2)', opacity: 0, offset: 1 }], 9500, { delay: (2 - j) * -1300 - 2600, easing: 'ease-out' });
  });
  /* one crooked street, all of it leaning in to hear */
  on.sheet(.5, 51, 4, function (p) {
    var w = '#b99a86', t = ['#7d4a4e', '#4f5a72', '#8a5140', '#5d4a6a'];
    S.house(p.at(772, 646, .44), { w: 96, h: 150, roof: 110, gable: 1, bend: 10, wall: w, tiles: t[1], windows: [[-.24, .62], [.24, .62]] });
    S.house(p.at(700, 650, .58), { w: 90, h: 190, roof: 120, gable: 1, bend: 14, lean: .05, wall: w, tiles: t[0] });
    S.house(p.at(610, 654, .78), { w: 92, h: 214, roof: 140, gable: 1, bend: 16, lean: .06, wall: w, tiles: t[3], windows: [[-.24, .66], [.24, .66, 0, 0, .5], [-.24, .2]] });
    S.house(p.at(494, 660, 1.0), { w: 94, h: 226, roof: 130, lean: .05, wall: w, tiles: t[2], chimney: -.24, windows: [[-.24, .68], [.24, .68], [-.24, .22], [.24, .22, 0, 0, .5]] });
    S.house(p.at(352, 668, 1.24), { w: 98, h: 236, roof: 120, gable: 1, bend: 22, lean: .05, wall: w, tiles: t[1], windows: [[-.24, .68], [.24, .68]] });
    S.house(p.at(216, 670, 1.4), { w: 100, h: 220, roof: 120, lean: .03, wall: w, tiles: t[0], windows: [[.24, .7]] });
    S.house(p.at(1362, 668, 1.42), { w: 98, h: 240, roof: 130, gable: 1, bend: -26, lean: -.06, wall: w, tiles: t[2], windows: [[-.24, .68], [.24, .68], [-.24, .2]] });
    S.hedge(p, 90, 672, 800, 660, { h: 12, fill: '#4a5a44', step: 7 });
  });
  /* the longest shadows of the year */
  on.sheet(.22, 41, 0, function (p) {
    T.floor(p, X, X + W, 634, 762, { grooves: 6, fill: '#d9a45c' });
    function cast(x, y, l, prof) { var up = [], dn = []; prof.forEach(function (q) { var px = x - l * q[0], py = y + l * q[0] * .1; up.push([px, py - q[1] * .30]); dn.push([px, py + q[1] * .34]); }); shade(p, smooth(up.concat(dn.reverse()), ' Z'), .62, '#33153a'); }
    var man = [[0, 16], [.12, 40], [.5, 34], [.74, 20], [.78, 9], [.83, 24], [.92, 25], [1, 10]];
    [[890, 690, 330], [1036, 692, 340], [1130, 690, 300], [1230, 692, 330], [1330, 692, 340]].forEach(function (q) { cast(q[0], q[1], q[2], man); });
    cast(716, 698, 330, man); cast(500, 694, 200, [[0, 50], [.5, 44], [1, 20]]);
    shade(p, 'M950 664 L120 712 L120 717 L950 671 Z M950 684 L120 751 L120 757 L950 692 Z M850 673 L210 713 Q170 730 200 748 L850 691 Z', .78, '#240c30');
  }, { back: null, shadow: null });
  /* the welcome */
  on.sheet(.3, 61, 5, function (p) {
    var A = { l: [44, -156], r: [-44, 156], mouth: 'smile' }, red = [CURTAIN, '#f3e2bd', OCHRE], blue = ['#f3e2bd', '#7f86b8', '#d98272'], gold = [OCHRE, '#e2703a', '#fff0c0'];
    folk(p.at(1296, 676, 1.2), 'baker', A); posy(p.at(1296, 520, 1.25), gold, { n: 11 });
    S.person(p.at(1190, 672, 1.14), as(A, { coat: '#4f5d66', look: -.6, girth: 1.3, h: 150, hat: 'none', hairKind: 'wild', hair: '#2a1a1a', beard: '#2a1a1a', skin: '#b87a56', apron: '#4a3226' })); posy(p.at(1186, 503, 1.1), red);
    S.person(p.at(1240, 688, 1.04), as(A, { coat: '#7a6a8c', look: -.7, h: 108, girth: 1.15, hat: 'scarf', hatFill: '#8a9a62' })); posy(p.at(1236, 578, 1), blue);
    folk(p.at(1134, 688, 1.06), 'nan', as(A, { look: -.7 })); posy(p.at(1130, 568, 1.05), red);
    /* the stretcher, on its end. It's a very good stretcher */
    var q = p.at(950, 682, 1, 2);
    bar(q, -34, 4, -34, -306, 9, '#a8743c'); bar(q, 34, 4, 34, -306, 9, '#a8743c');
    q.cut('M-38 -276 L38 -276 L37 -34 Q0 -26 -37 -34 Z', { fill: '#efe0ba', lift: 3 }); q.hatch('M0 -276 L38 -276 L37 -34 L6 -30 Z', { a: 86, gap: 6, w: 1.4, k: .3 });
    q.cut('M-29 -270 Q0 -278 29 -270 Q34 -254 29 -238 Q0 -232 -29 -238 Q-34 -254 -29 -270 Z', { fill: '#fffaf0', lift: 3 });
    word(q, 'HEAD', 0, -214, 19, { c: '#8a2c22' }); word(q, 'FEET', 0, -58, 19, { c: '#8a2c22' }); q.ink('M0 -196 L0 -78 M-7 -90 L0 -76 L7 -90', { w: 3, even: 1, c: '#8a2c22', a: .8 });
    q.pin(-34, -272, 3.4); q.pin(34, -272, 3.4); q.pin(-34, -38, 3.4); q.pin(34, -38, 3.4);
    folk(p.at(1042, 692, 1.12), 'mayor');
    folk(p.at(1190, 704, 1.1), 'pim', { l: [30, -120], r: [-10, 20] });
    /* Bishop, travelling */
    crate(p.at(1306, 712), 92, 78); p.cut(R(1264, 652, 84, 15), { fill: '#1c0f1c', lift: 0 }); p.cut(E(1288, 659, 5) + ' ' + E(1308, 659, 5), { fill: '#fffaf0', lift: 0, edge: .3 }); p.cut(E(1286, 660, 2.4) + ' ' + E(1306, 660, 2.4), { fill: '#120a12', lift: 0, edge: 0 }); p.cut('M1290 666 L1256 676 L1292 678 Z', { fill: '#ee8a30', lift: 2.5 }); p.ink('M1278 653 L1294 656 M1318 653 L1302 656', { w: 3, even: 1 });
  }, { back: 'rgba(255,214,110,.62)' }, [900, 380, 540, 330]);
  on.puppet(872, 694, 190, 300, .2, 63, function (p) {
    folk(p.at(0, 0, 1.1), 'osk', { look: -.8, l: [58, 26], r: [-20, 60],
      extra: function (e, h) { e.cut('M-20 ' + (h + 6) + ' Q0 ' + (h + 22) + ' 20 ' + (h + 6) + ' L24 ' + (h + 74) + ' L16 ' + (h + 74) + ' L13 ' + (h + 20) + ' Q0 ' + (h + 32) + ' -14 ' + (h + 18) + ' Z', { fill: '#f2d45c', lift: 2 }); },
      holdL: function (e) { e = e.at(0, 0, 1, -84); e.cut('M-4 -3 L4 -3 L5 118 L-3 119 Z', { fill: '#f2d45c', lift: 2 }); e.ink(many(9, function (i) { return 'M-4 ' + (8 + i * 12) + ' L' + (i % 3 ? 0 : 4) + ' ' + (8 + i * 12); }), { w: 1.5, even: 1 }); e.cut(E(0, 0, 9), { fill: '#8a5a30', lift: 2 }); } });
  }, 'puppet', null);
  on.sheet(.2, 71, 7, function (p) { S.wagon(p.at(196, 690, 1.14), { word: 'THE UNLIKELY PLAYERS' }); }, null, [90, 330, 440, 390]);
} };

/* ---------- The Bucket ---------- one fire, low on the left. Everybody faces the audience, as people do in
   a theatre, and sits up very straight; it's their shadows that are whispering */
function mug(p, c) { p.cut('M-11 0 L-12 -24 L12 -24 L11 0 Z', { fill: c, lift: 2 }); p.cut('M11 -20 Q24 -20 22 -10 Q20 -3 11 -4 L11 -8 Q17 -8 17 -12 Q17 -16 11 -16 Z', { fill: c, lift: 1.4 }); }
function tag(p, t, o) { o = o || {}; p.cut('M-13 -6 L-7 -11 L15 -10 L14 8 L-8 9 L-13 4 Z', { fill: o.fill || '#fbeccb', lift: 1.8 }); word(p, t, 2, -1, o.size || 12, { w: 24, c: '#7a1c18' }); }
root.Scenes['dragon/inn'] = { sun: [250, 640], spot: [486, 694], goat: { x: 676, y: 694, s: .96 }, draw: function (on) {
  var FX = 262, FY = 610, i, j;
  lights(on, { near: '#3a2434', deep: '#33202e', candle: .5, fall: 1.2, limelight: .55, rim: null, lamps: [
    { x: FX, y: FY, r: 900, i: .95, c: '#ff9a3a', z0: .6 }, { x: FX, y: FY - 20, r: 980, i: .9, c: '#ff9640', z0: .1, z1: .6 }, { x: 1300, y: 330, r: 200, i: .75, c: '#ffcf80' }] });
  /* the back wall: shelves, mugs, and what the mugs cost */
  on.sheet(.9, 11, 0, function (p) {
    p.cut(R(X, 70, W, 640), { fill: '#a5744a', lift: 0, curl: .04 });
    p.ink(many(24, function (i) { return 'M' + (X + 30 + i * 57) + ' 70 L' + (X + 28 + i * 57) + ' 700'; }), { w: 2.4, even: 1, a: .4 });
    var cs = ['#c98a4e', '#8fa08a', '#b8574a', '#d9b06a', '#7a8c9c'], pr = ['1d', '2d', '1d', '3d', '½d', '6d', '2d', '9d'], r = p.s.r;
    [[470, 316, 9], [470, 398, 9], [470, 480, 9]].forEach(function (q, k) {
      p.cut(R(q[0] - 30, q[1], q[2] * 76 + 16, 12), { fill: '#7a4c2c', lift: 5 });
      for (i = 0; i < q[2]; i++) { var x = q[0] + i * 76; mug(p.at(x, q[1], 1.12), cs[(i * 3 + k * 2) % 5]); if ((i + k) % 2 === 0) mug(p.at(x + 34, q[1], .8), cs[(i + k) % 5]); tag(p.at(x + 6, q[1] + 11, 1, r() * 12 - 6), pr[(i * 5 + k * 3) % 8]); }
    });
    /* the back door */
    p.cut('M1172 668 L1172 470 Q1174 430 1222 428 Q1270 430 1272 470 L1272 668 Z', { fill: '#6a4028', lift: 3 }); p.cut('M1182 668 L1182 474 Q1184 440 1222 438 Q1260 440 1262 474 L1262 668 Z', { fill: '#8a5834', lift: 1 });
    p.ink('M1202 442 L1202 668 M1222 438 L1222 668 M1242 442 L1242 668', { w: 1.8, even: 1, a: .5 }); p.cut('M1184 498 L1240 494 L1240 504 L1184 508 Z M1184 610 L1240 606 L1240 616 L1184 620 Z', { fill: '#33343c', lift: 1.6 }); p.pin(1252, 560, 5);
  }, NONE);
  /* what the light can't help showing */
  [[-1, 1], [1, 2]].forEach(function (q) {
    var s = on.sheet(.7, 20 + q[1], 0, function (p, s) {
      function drinker(x, y, k, a, hat) { var e = p.at(x, y, k, a), d = 'M-52 0 C-52 -70 -40 -104 -16 -112 L-14 -124 C-34 -134 -34 -178 0 -180 C34 -178 34 -134 14 -124 L16 -112 C40 -104 52 -70 52 0 Z ' + 'M' + q[0] * 30 + ' -164 L' + q[0] * 48 + ' -148 L' + q[0] * 28 + ' -140 Z'; e.cut(d, { fill: '#1c0a18', lift: 0, edge: 0, grain: 0, curl: 0 });
        if (hat === 1) e.cut(E(0, -178, 40, 18), { fill: '#1c0a18', lift: 0, edge: 0, grain: 0, curl: 0 }); if (hat === 2) e.cut('M-24 -166 L-40 -216 Q0 -236 40 -216 L24 -166 Z', { fill: '#1c0a18', lift: 0, edge: 0, grain: 0, curl: 0 }); }
      if (q[0] < 0) { drinker(804, 610, 1.62, 13, 1); drinker(1086, 610, 1.72, 12, 2); } else { drinker(640, 610, 1.56, -9, 0); drinker(936, 610, 1.6, -11, 0); }
    }, { shadow: null, back: null, foot: null, blur: 3 }, [480, 220, 760, 400]);
    s.el.style.opacity = .56;
    moves(s, 860, 640, [{ transform: 'rotate(' + q[0] * -1.2 + 'deg)' }, { transform: 'rotate(' + q[0] * 2.6 + 'deg) translateX(' + q[0] * 6 + 'px)' }, { transform: 'rotate(' + q[0] * 2 + 'deg)' }, { transform: 'rotate(' + q[0] * 3 + 'deg) translateX(' + q[0] * 9 + 'px)' }, { transform: 'rotate(' + q[0] * -1.2 + 'deg)' }], 7000, { delay: q[1] * -2100 });
  });
  /* half the village, not whispering */
  on.sheet(.42, 31, 2, function (p) {
    folk(p.at(886, 640, 1.3), 'nan', { look: -.3, l: [40, -150], r: [-30, 60], holdL: function (e) { mug(e.at(0, 0, 1.1, 110), '#d9b06a'); } });
    var U = { rod: false, mouth: 'flat' };
    folk(p.at(612, 676, 1.14), 'osk', as(U, { look: .1 })); S.person(p.at(702, 676, 1.1), as(U, { coat: '#7a6a8c', look: .5, h: 122, girth: 1.2, hat: 'scarf', hatFill: '#8a9a62' }));
    folk(p.at(794, 676, 1.18), 'baker', as(U, { look: -.1 }));
    S.person(p.at(978, 676, 1.2), as(U, { coat: '#4f5d66', look: .1, girth: 1.35, h: 146, hairKind: 'wild', hair: '#2a1a1a', beard: '#2a1a1a', skin: '#b87a56', apron: '#4a3226' }));
    folk(p.at(1076, 676, 1.12), 'mayor', as(U, { look: .2, l: undefined, r: undefined }));
    S.person(p.at(1158, 676, 1.06), as(U, { coat: '#6a7a4a', look: -.6, h: 126, girth: .95, hat: 'cap', hatFill: '#7a5a3a', tache: '#d8d0c4', hair: '#d8d0c4' }));
  }, { back: 'rgba(255,170,90,.26)' }, [540, 370, 690, 260]);
  /* the bar, the stairs, and the beam that all of it hangs from */
  on.sheet(.3, 41, 3, function (p) {
    T.floor(p, X, X + W, 640, 762, { grooves: 5, fill: '#9a6438' });
    p.cut(R(566, 580, 654, 96), { fill: '#7a4526', lift: 6 }); for (i = 0; i < 8; i++) p.cut(R(578 + i * 80, 600, 68, 66), { fill: i % 2 ? '#8f5530' : '#854e2c', lift: 2 });
    p.cut('M548 566 L1238 566 L1230 586 L556 586 Z', { fill: '#c08a50', lift: 5 });
    [[640, '#c98a4e'], [742, '#8fa08a'], [850, '#b8574a'], [1026, '#d9b06a'], [1122, '#7a8c9c']].forEach(function (q) { mug(p.at(q[0], 568, 1.15), q[1]); });
    S.sheetOfPaper(p.at(918, 556, 1, 0).skew(-.5, 0), 62, 14, { lines: 2 });
  }, { shadow: [{ x: 6, y: -8, b: 18, a: .5 }] });
  on.sheet(.24, 51, 5, function (p) {
    /* stairs, going up out of sight */
    for (i = 0; i < 8; i++) p.cut('M' + (1236 + i * 24) + ' ' + (690 - i * 42) + ' L1470 ' + (690 - i * 42) + ' L1470 ' + (740 - i * 42) + ' L' + (1236 + i * 24) + ' ' + (740 - i * 42) + ' Z', { fill: mix('#9a6438', '#2a1420', i * .05), lift: 3 }), p.ink('M' + (1236 + i * 24) + ' ' + (699 - i * 42) + ' L1470 ' + (699 - i * 42), { w: 2, even: 1, a: .5 });
    /* the beam */
    p.cut('M80 150 C300 176 520 190 780 192 C1020 194 1260 180 1470 156 L1470 236 C1260 258 1020 268 780 268 C520 268 300 254 80 232 Z', { fill: '#8a5832', lift: 8 });
    p.ink('M90 176 C360 200 600 212 800 210 C1040 210 1260 200 1460 180 M90 214 C330 236 560 246 760 240 C980 236 1250 240 1460 214 M420 226 Q520 214 560 230 M900 224 Q980 216 1060 228', { w: 2.6, a: .55 });
    [[330, 0], [1210, 0]].forEach(function (q) { p.cut('M' + (q[0] - 16) + ' 238 L' + (q[0] + 16) + ' 240 L' + (q[0] + 13) + ' 672 L' + (q[0] - 13) + ' 672 Z', { fill: '#7a4a2a', lift: 6 }); });
  }, { shadow: [{ x: 4, y: 12, b: 26, a: .6 }, { x: 0, y: -10, b: 30, a: .3 }] });
  on.sheet(.12, 61, 6, function (p) {
    /* the fire */
    p.cut('M120 700 L128 470 L108 462 L112 436 L402 436 L406 462 L386 470 L394 700 Z', { fill: '#8d8078', lift: 6 });
    p.cut('M172 700 L176 560 Q180 504 256 502 Q334 504 338 560 L342 700 Z', { fill: '#1c0c10', lift: 0 }); p.lit('M172 700 L176 560 Q180 504 256 502 Q334 504 338 560 L342 700 Z', { c: '#ff8a2a', c2: '#5a1410', halo: 1.8, oy: .8 });
  }, null, [90, 420, 340, 300]);
} };

/* ---------- nights ---------- */
var NIGHT = [['#0b1330', 0], ['#121f49', .18], ['#1a3160', .36], ['#274872', .54], ['#3b6086', .72]];
function nightSky(on, x, seed, o) { o = o || {}; on.put(T.sky({ x: X, y: 70, w: W, h: o.h || 580, sun: [x, 3000], seed: seed, stars: o.stars || 70, bands: o.bands || NIGHT, clouds: o.clouds || [[.14, .3, .4, 16, '#2c4474', .7], [.8, .4, .34, 13, '#42608e', .7], [.5, .6, .4, 12, '#5f7ea6', .5]] }), 0); }
function moon(on, x, y, r) {
  on.sheet(1, 7, 1, function (p) { p.cut(E(x, y, r), { fill: '#f3eedc', lift: 0, edge: .4 }); [[-.26, -.24, .2, .16], [.3, .28, .26, .2], [.14, -.44, .11, .1], [-.42, .3, .12, .1]].forEach(function (c) { p.cut(E(x + c[0] * r, y + c[1] * r, c[2] * r, c[3] * r), { fill: '#dad6ca', lift: 0, edge: .2 }); }); p.bloom(x, y, r * 2.7, '#b9caff', .5, true); }, { ambient: '#eceeff', back: null, foot: null, shadow: null }, [x - r * 2, y - r * 2, r * 4, r * 4]);
}

/* ---------- Osk's yard ---------- he makes hinges, and gates to hang on them. He has also made something else */
function hinge(p, s, c) {          /* a strap hinge, hung up by the barrel, looking exactly like a fish */
  p = p.at(0, 0, s); p.ink('M0 -14 Q6 -8 0 0', { w: 2.4, even: 1, c: '#2a3040', atop: false, a: 1 });
  p.cut('M-9 0 Q0 -9 9 0 C20 18 18 44 7 70 L4 86 L20 106 Q0 98 -20 106 L-4 86 L-7 70 C-18 44 -20 18 -9 0 Z', { fill: c, lift: 3, over: 1, core: '#dfe8f4' });
  p.pin(0, 14, 3); p.pin(0, 40, 2.6); p.pin(0, 62, 2.2); p.ink('M-9 26 Q0 32 9 26 M-9 50 Q0 56 8 50', { w: 1.5, a: .5 });
}
var GATES = [
  function (p, w, h, c) { var i; for (i = 0; i < 5; i++) bar(p, -w / 2, -14 - i * (h - 24) / 4, w / 2, -16 - i * (h - 24) / 4, 11, mix(c, '#fff', (i % 2) * .08)); bar(p, -w / 2 + 6, -12, w / 2 - 8, -h + 14, 9, c); bar(p, -w / 2, 4, -w / 2, -h - 8, 15, c); bar(p, w / 2, 4, w / 2, -h, 13, c); },
  function (p, w, h, c) { var i, n = Math.round(w / 21); bar(p, -w / 2, -h * .28, w / 2, -h * .28, 9, c); bar(p, -w / 2, -h * .72, w / 2, -h * .72, 9, c); for (i = 0; i < n; i++) { var x = -w / 2 + (i + .5) * w / n; p.cut('M' + (x - 7) + ' 2 L' + (x - 7) + ' ' + (-h + 12 - (i % 2) * 7) + ' L' + x + ' ' + (-h - 6 - (i % 2) * 7) + ' L' + (x + 7) + ' ' + (-h + 12 - (i % 2) * 7) + ' L' + (x + 7) + ' 2 Z', { fill: mix(c, '#fff', .1), lift: 2.4 }); } },
  function (p, w, h, c) { var i, n = 5; p.cut('M' + -w / 2 + ' 2 L' + -w / 2 + ' ' + -h * .74 + ' Q0 ' + -h * 1.24 + ' ' + w / 2 + ' ' + -h * .74 + ' L' + w / 2 + ' 2 Z', { fill: c, lift: 3 }); for (i = 1; i < n; i++) p.ink('M' + (-w / 2 + i * w / n) + ' 0 L' + (-w / 2 + i * w / n) + ' ' + -h * (.8 + .17 * Math.sin(Math.PI * i / n)), { w: 2.2, even: 1, a: .6 }); [-.62, -.2].forEach(function (y) { p.cut('M' + -w / 2 + ' ' + (h * y - 7) + ' L' + w * .24 + ' ' + (h * y - 3) + ' L' + w * .3 + ' ' + h * y + ' L' + w * .24 + ' ' + (h * y + 3) + ' L' + -w / 2 + ' ' + (h * y + 7) + ' Z', { fill: '#3a4256', lift: 2, core: '#c8d6ea' }); p.pin(-w / 2 + 10, h * y, 2.4); }); p.ink(E(w * .32, -h * .42, 8), { w: 3, even: 1, c: '#c8d6ea', a: .9 }); },
  function (p, w, h, c) { var i, d = ''; for (i = -4; i < 8; i++) { d += 'M' + (-w / 2 + i * w / 5) + ' 0 L' + (-w / 2 + (i + 4) * w / 5) + ' ' + -h + ' M' + (-w / 2 + (i + 4) * w / 5) + ' 0 L' + (-w / 2 + i * w / 5) + ' ' + -h + ' '; } p.cut(R(-w / 2, -h, w, h), { fill: mix(c, '#101a34', .7), lift: 2 }); p.ink(d, { w: 5, even: 1, c: mix(c, '#fff', .15), a: 1 }); bar(p, -w / 2, 4, -w / 2, -h - 6, 13, c); bar(p, w / 2, 4, w / 2, -h - 6, 13, c); bar(p, -w / 2 - 6, -h, w / 2 + 6, -h, 12, c); bar(p, -w / 2, -4, w / 2, -4, 11, c); },
  function (p, w, h) { var i, n = 8, d = ''; for (i = 0; i <= n; i++) { var x = -w / 2 + i * w / n, t = -h * (.78 + .22 * Math.sin(Math.PI * i / n)); d += R(x - 2.4, t, 4.8, -t + 2) + ' M' + (x - 6) + ' ' + (t + 2) + ' L' + x + ' ' + (t - 16) + ' L' + (x + 6) + ' ' + (t + 2) + ' Z '; } p.cut(d, { fill: '#46506a', lift: 2.4, core: '#c8d6ea' }); p.cut(R(-w / 2, -h * .7, w, 6) + ' ' + R(-w / 2, -16, w, 6), { fill: '#46506a', lift: 2, core: '#c8d6ea' }); p.ink(E(-w * .2, -h * .45, 13) + ' ' + E(w * .2, -h * .45, 13), { w: 3.4, even: 1, c: '#66728e', a: 1, atop: false }); },
  function (p, w, h, c) { p.cut(R(-w / 2, -h, w, h) + ' M0 ' + (-h * .56) + ' C-8 ' + (-h * .64) + ' -22 ' + (-h * .7) + ' -22 ' + (-h * .79) + ' C-22 ' + (-h * .88) + ' -6 ' + (-h * .9) + ' 0 ' + (-h * .79) + ' C6 ' + (-h * .9) + ' 22 ' + (-h * .88) + ' 22 ' + (-h * .79) + ' C22 ' + (-h * .7) + ' 8 ' + (-h * .64) + ' 0 ' + (-h * .56) + ' Z', { fill: c, lift: 3 }); bar(p, -w / 2 + 6, -8, w / 2 - 6, -h * .5, 9, mix(c, '#fff', .12)); bar(p, -w / 2, -h * .52, w / 2, -h * .52, 9, mix(c, '#fff', .12)); bar(p, -w / 2, -5, w / 2, -5, 9, mix(c, '#fff', .12)); },
  function (p, w, h, c) { var i; p.cut('M' + -w / 2 + ' 0 L' + -w / 2 + ' ' + -h * .5 + ' Q0 ' + -h * 1.36 + ' ' + w / 2 + ' ' + -h * .5 + ' L' + w / 2 + ' 0 Z', { fill: mix(c, '#101a34', .66), lift: 2 }); for (i = 0; i < 9; i++) { var a = (-172 + i * 20.5) * Math.PI / 180; bar(p, 0, -h * .14, Math.cos(a) * w * .5, -h * .14 + Math.sin(a) * h * .72, 6, mix(c, '#fff', .12)); } p.cut(E(0, -h * .14, 17), { fill: mix(c, '#fff', .2), lift: 2.4 }); bar(p, -w / 2, 4, -w / 2, -h * .62, 13, c); bar(p, w / 2, 4, w / 2, -h * .62, 13, c); bar(p, -w / 2, -5, w / 2, -5, 10, c); }
];
root.Scenes['dragon/yard'] = { sun: [1130, 200], spot: [470, 694], goat: { x: 284, y: 692, s: 1 }, draw: function (on) {
  var i, SH = '#f7f6ff';
  lights(on, { near: '#435184', deep: '#4a5c9c', candle: .4, fall: .5, limelight: .5, rim: '#b9ceff', foot: '#ffd59a', lamps: [{ x: 1120, y: 250, r: 1050, i: .85, c: '#b4caff' }, { x: 960, y: 560, r: 330, sy: .7, i: .8, c: '#eef2ff', z0: .2, z1: .36 }] });
  on.far(function () {
    nightSky(on, 1130, 41);
    moon(on, 1140, 236, 66);
    on.sheet(.95, 9, 1.5, function (p) { S.hill(p, { pts: [[80, 470], [300, 430], [560, 452], [800, 410], [1080, 440], [1290, 400], [1470, 430]], base: 660, fill: '#2f4674', low: '#141c3c', sheets: 2, step: 34 }); [[220, 440, 130], [262, 446, 100], [1330, 410, 120]].forEach(function (t) { S.tree(p.at(t[0], t[1]), { kind: 'poplar', h: t[2], fill: '#2a3a62', trunk: '#1c2648' }); }); });
  });
  /* every gate he has ever been asked for, and a few he hasn't */
  on.sheet(.66, 15, 2.5, function (p) {
    [[150, 0, 138, 128, '#8a7058'], [292, 2, 104, 210, '#7a5a4a'], [424, 1, 128, 146, '#a08a74'], [556, 4, 116, 178, ''], [682, 5, 108, 156, '#6f6a5c'], [808, 3, 126, 172, '#8d7460'], [944, 6, 128, 214, '#7d6250'], [1080, 1, 122, 178, '#8c7a78'], [1206, 0, 114, 116, '#94785c'], [1318, 2, 92, 226, '#6a5a5e'], [1424, 3, 106, 150, '#8d7460']].forEach(function (g) { GATES[g[1]](p.at(g[0], 644, 1, (g[0] * 7 % 5) - 2), g[2], g[3], g[4]); });
    S.hedge(p, 90, 652, 1460, 650, { h: 12, fill: '#33543f', step: 7 });
  }, null, [90, 390, 1360, 270]);
  /* the hinges, hung in a row, like fish */
  on.sheet(.46, 19, 3.5, function (p) {
    bar(p, 196, 664, 190, 272, 14, '#6f543e'); bar(p, 716, 660, 722, 262, 14, '#6f543e');
    p.ink('M190 288 Q456 336 722 278', { w: 4, even: 1, c: '#c9b48a', a: 1, atop: false });
    for (i = 0; i < 9; i++) { var t = (i + .8) / 9.6, x = 190 + 532 * t; hinge(p.at(x, 304 + 34 * Math.sin(Math.PI * t) * .9 - t * 10, 1, (i * 5 % 7) - 3), [.92, .7, 1.05, .8, .6, 1, .74, .9, .64][i], ['#7d8aa6', '#94a2bc', '#66738f'][i % 3]); }
  }, null, [170, 250, 580, 420]);
  /* the ground, silver, with the long shadows of the gates on it */
  on.sheet(.24, 41, 0, function (p) {
    T.floor(p, X, X + W, 634, 762, { grooves: 5, fill: '#8b86a0' });
    [[150, 90], [292, 64], [424, 80], [556, 70], [682, 66], [808, 80], [944, 80], [1080, 76], [1206, 72], [1318, 56]].forEach(function (g) { var x = g[0], w = g[1]; shade(p, 'M' + (x - w * .7) + ' 636 L' + (x + w * .7) + ' 636 L' + (x + w * .7 - 130) + ' 700 L' + (x - w * .7 - 140) + ' 700 Z', .3, '#141a3c'); });
    /* shavings: he's been at it all evening */
    var r = p.s.r; for (i = 0; i < 34; i++) p.at(720 + r() * 560, 676 + r() * 66, .7 + r() * .7, r() * 360).cut('M-9 0 Q0 -12 9 -2 Q12 6 4 6 Q8 0 2 -3 Q-4 -5 -9 0 Z', { fill: mix('#f0dcb0', '#a89cb8', r() * .5), lift: 1.4 });
    T.footShadow(p, 950, 700, 420, .8);
  }, { back: null, shadow: null }, [90, 626, 1360, 136]);
  /* the workbench, and what's on it, which is nothing */
  on.sheet(.3, 23, 5, function (p) {
    bar(p, 772, 712, 800, 588, 17, '#7a5a40'); bar(p, 832, 712, 806, 588, 17, '#8a6748'); bar(p, 1108, 712, 1134, 588, 17, '#7a5a40'); bar(p, 1168, 712, 1140, 588, 17, '#8a6748'); bar(p, 800, 664, 1140, 660, 11, '#7a5a40');
    p.cut('M730 576 L1206 572 L1210 598 L726 602 Z', { fill: '#a07a56', lift: 6 }); p.ink('M740 586 L1194 583', { w: 2, a: .4 });
    /* a vice, and a hammer put down in a hurry */
    p.cut('M716 566 L744 566 L744 616 L728 624 L716 610 Z', { fill: '#59647e', lift: 3, core: '#c8d6ea' }); p.ink('M702 604 L734 604', { w: 6, even: 1, c: '#8a97b2', a: 1, atop: false });
    p.at(1172, 566, 1, 74).cut('M-4 0 L4 0 L5 -52 L16 -54 L16 -70 L-16 -70 L-18 -58 L-5 -53 Z', { fill: '#59647e', lift: 3 });
    /* long, and about so high */
    p.cut('M770 566 C772 524 788 508 812 506 C900 500 1010 512 1092 498 C1126 494 1150 510 1156 566 L1164 640 Q1150 650 1138 636 Q1122 656 1104 640 Q1086 660 1066 640 Q1046 658 1026 642 Q1004 662 982 642 Q960 660 940 640 Q918 660 896 642 Q874 660 854 640 Q836 656 818 638 Q800 654 786 640 Q770 650 762 634 Z', { fill: SH, lift: 6, to: '#d4daf4' });
    [[812, 508, 800, 640], [850, 506, 842, 636], [896, 504, 900, 636], [944, 506, 936, 636], [990, 508, 986, 636], [1032, 506, 1038, 636], [1080, 500, 1084, 634], [1122, 500, 1128, 632]].forEach(function (f, j) { p.ink('M' + f[0] + ' ' + (f[1] + 10) + ' Q' + (f[0] + (j % 2 ? 12 : -10)) + ' ' + 566 + ' ' + f[2] + ' ' + f[3], { w: 3.4, c: '#6a76a8', a: .6 }); });
    p.hatch('M770 566 L1156 566 L1164 640 L762 634 Z', { a: 84, gap: 8, w: 1.4, k: .18, c: '#4a5690' }); p.ink('M772 562 Q960 574 1154 562', { w: 2.4, c: '#6a76a8', a: .5 });
    p.bloom(960, 550, 260, '#dfe6ff', .22);
  }, null, [690, 480, 540, 240]);
  /* one corner of it won't lie down */
  moves(on.sheet(.29, 25, 5, function (p) { p.cut('M1120 520 C1146 520 1156 540 1158 566 L1170 632 Q1184 660 1206 664 Q1190 640 1186 606 C1184 560 1166 506 1120 502 Z', { fill: SH, lift: 5, to: '#cbd3f2' }); p.ink('M1160 540 Q1172 600 1196 654', { w: 2.4, c: '#6a76a8', a: .5 }); }, null, [1100, 496, 120, 180]), 1140, 512, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-7deg) skewY(-3deg)', offset: .2 }, { transform: 'rotate(1deg)', offset: .42 }, { transform: 'rotate(-3deg)', offset: .55 }, { transform: 'rotate(0deg)', offset: .7 }, { transform: 'rotate(0deg)' }], 5200);
  on.puppet(980, 704, 330, 320, .16, 63, function (p) { folk(p.at(0, 0, 1.34), 'osk', { look: -.7, brow: 9, mouth: 'smile', wide: 1, l: [84, -22], r: [-84, 22] }); });
} };

/* ---------- the edge of the quarry ---------- everybody lying down to look, except one */
function boulder(p, x, y, w, h, c, o) {
  o = o || {}; var r = p.s.r, pts = [], n = 9, i; for (i = 0; i < n; i++) { var a = i / n * P.TAU + .3, k = .86 + r() * .24; pts.push([x + Math.cos(a) * w / 2 * k, y + Math.sin(a) * h / 2 * k]); }
  p.cut(poly(pts), { fill: c, lift: 3.4, to: mix(c, '#c8d870', .22), wash: 1.5 }); p.hatch(poly(pts), { a: 40, gap: 5, w: 1.4, k: .4, from: .1 });
  if (o.moss !== 0) p.cut('M' + (x - w * .4) + ' ' + (y - h * .22) + ' Q' + (x - w * .1) + ' ' + (y - h * .62) + ' ' + (x + w * .36) + ' ' + (y - h * .28) + ' Q' + (x + w * .1) + ' ' + (y - h * .2) + ' ' + x + ' ' + (y - h * .08) + ' Q' + (x - w * .2) + ' ' + (y - h * .22) + ' ' + (x - w * .4) + ' ' + (y - h * .22) + ' Z', { fill: mix('#8fae4c', c, .25), lift: 1.4 });
}
function lying(p, c, hat, o) {       /* what everybody looks like from behind, on their stomachs. The belt is at 0, 0 */
  o = o || {}; var d = mix(c, '#120c20', .30), b = '#2c2030', i;
  if (hat) hat(p.at(0, -58));
  p.cut('M-30 -8 C-34 -34 -26 -56 0 -58 C26 -56 34 -34 30 -8 Z', { fill: d, lift: 3 });
  [-1, 1].forEach(function (k) {
    p.cut('M' + k * 3 + ' 6 L' + k * 27 + ' 4 L' + k * 24 + ' 44 L' + k * 8 + ' 46 Z', { fill: mix(o.legs || '#4a3a4a', '#120c20', .3), lift: 2.4 });
    p.cut('M' + k * 6 + ' 42 L' + k * 26 + ' 40 Q' + k * 30 + ' 62 ' + k * 22 + ' 74 Q' + k * 10 + ' 78 ' + k * 6 + ' 66 Z', { fill: b, lift: 3, core: '#ffd9a0' }); p.ink('M' + k * 8 + ' 60 L' + k * 25 + ' 58', { w: 2, even: 1, c: '#c8a07a', a: .5 });
  });
  p.cut('M0 -10 C-10 -22 -40 -20 -40 4 C-40 24 -16 28 0 16 C16 28 40 24 40 4 C40 -20 10 -22 0 -10 Z', { fill: c, lift: 4 }); p.ink('M0 -10 L0 17', { w: 2.6, a: .6 }); p.hatch('M0 -10 C10 -22 40 -20 40 4 C40 24 16 28 0 16 Z', { a: 60, gap: 5, w: 1.4, k: .3 });
  if (o.patch) { p.cut(R(12, -6, 17, 16), { fill: o.patch, lift: 1.4 }); p.ink('M12 -8 L12 -3 M18 -9 L18 -3 M24 -9 L24 -3 M12 8 L12 13 M18 8 L18 13 M24 8 L24 13', { w: 1.5, even: 1, a: .7, c: '#f3e2bd' }); }
  if (o.tails) p.cut('M-24 -14 L-34 26 L-20 20 L-8 30 L0 14 L8 30 L20 20 L34 26 L24 -14 Z', { fill: d, lift: 3 });
}
root.Scenes['dragon/lip'] = { sun: [860, 150], spot: [1046, 700], goat: { x: 1210, y: 676, s: 1.04 }, draw: function (on) {
  var i, EX = 566, EY = 452, G = ['#5b8046', '#4a7148', '#6d8f4a', '#3f6446'];
  lights(on, { near: '#332748', deep: '#4a3a5e', candle: .55, fall: 1.3, limelight: .6, rim: '#ff9a5a', lamps: [{ x: EX, y: EY, r: 520, i: .8, c: '#ffd84a', z0: .3, z1: .7 }, { x: 480, y: 520, r: 300, i: .6, c: '#ff8a3a', z0: .3, z1: .7 }, { x: 860, y: 170, r: 900, sy: .5, i: .8, c: '#ff6a3a', z0: .7 }, { x: 600, y: 600, r: 700, sy: .4, i: .55, c: '#ffc84a', z1: .29 }] });
  on.far(function () {
    on.put(T.sky({ x: X, y: 70, w: W, h: 330, sun: [860, 210], seed: 14, stars: 26, bands: [['#241a48', 0], ['#4a2850', .16], ['#8a2f42', .27], ['#cc4132', .36], ['#ee6a34', .44], ['#f8a04a', .52]], clouds: [[.3, .24, .5, 12, '#5a2c54', .7], [.74, .36, .5, 11, '#a83a3c', .8], [.5, .48, .4, 8, '#f7b05a', .8]] }), 0);
    /* the far wall, in steps, as if for an audience */
    on.sheet(.92, 21, 1.5, function (p) {
      var r = p.s.r;
      for (i = 0; i < 6; i++) {
        var y = 226 + i * 44, d = 'M80 ' + (y + 30 - i * 3), x = 80, up = 0; while (x < 1470) { var w = 46 + r() * 74; up = (r() - .5) * 16 - 26 * Math.pow(Math.abs(x - 740) / 700, 2) * (1 + i * .3); d += ' L' + x.toFixed(0) + ' ' + (y + up).toFixed(0) + ' L' + (x + w).toFixed(0) + ' ' + (y + up).toFixed(0); x += w; }
        p.cut(d + ' L1470 620 L80 620 Z', { fill: mix('#9a6070', '#33264c', i * .19), lift: 6, facet: 40, curl: .05 });
        p.ink(many(16, function () { var a = 110 + r() * 1300, b = y + 10 + r() * 14; return 'M' + a + ' ' + b + ' L' + a + ' ' + (b + 16 + r() * 12); }), { w: 1.8, a: .4, even: 1 });
      }
      S.tree(p.at(300, 214, .5), { kind: 'bare', h: 120, trunk: '#3a2440' }); S.tree(p.at(1240, 196, .6), { kind: 'bare', h: 120, trunk: '#3a2440' });
    }, { shadow: null });
  });
  /* some rocks. Forty feet of them */
  on.sheet(.5, 31, 3, function (p) {
    p.cut('M80 596 C200 500 420 520 620 520 C860 520 1060 500 1240 540 C1360 560 1440 540 1470 548 L1470 690 L80 690 Z', { fill: '#4a3c58', lift: 5 });
    [[1190, 548, 56, 34, 1], [1130, 528, 70, 46, 0], [1062, 508, 88, 62, 3], [980, 486, 110, 84, 1], [886, 462, 140, 112, 0], [770, 446, 170, 138, 2], [664, 462, 130, 116, 1]].forEach(function (b, j) { p.cut('M' + (b[0] - 12) + ' ' + (b[1] - b[3] * .4) + ' L' + (b[0] + 2) + ' ' + (b[1] - b[3] * .5 - 22 - (j % 3) * 7) + ' L' + (b[0] + 16) + ' ' + (b[1] - b[3] * .4) + ' Z', { fill: j % 2 ? '#8a7a5c' : '#a08a5a', lift: 2.6 }); boulder(p, b[0], b[1], b[2], b[3], G[b[4]]); });
    boulder(p, 800, 540, 130, 58, G[3]); boulder(p, 690, 548, 100, 48, G[1]); boulder(p, 930, 548, 96, 46, G[0]);
    /* and one that's rather like a head */
    p.cut('M604 396 C592 366 604 344 632 336 C622 356 628 376 636 398 Z M566 402 C552 372 558 350 580 340 C576 360 582 380 594 400 Z', { fill: '#cdb88a', lift: 3 });
    p.cut('M640 420 C652 452 640 494 606 504 C548 516 486 520 456 508 C440 500 440 480 456 472 C484 462 502 452 516 432 C540 398 616 392 640 420 Z', { fill: G[2], lift: 5, to: '#92b050', wash: 1.5 }); p.hatch('M640 440 C652 460 640 494 606 504 L470 510 L520 476 Z', { a: 24, gap: 5, w: 1.6, k: .45 });
    p.ink('M452 494 Q520 500 604 484', { w: 4, a: .8 }); p.cut(E(468, 482, 9, 6), { fill: '#2a141c', lift: 0 }); p.bloom(468, 482, 40, '#ff9a3c', .9);
    p.cut(E(EX, EY, 27, 20), { fill: '#33502f', lift: 1.6 }); p.ink('M' + (EX - 24) + ' ' + EY + ' Q' + EX + ' ' + (EY + 9) + ' ' + (EX + 24) + ' ' + EY, { w: 3, a: .9 });
  }, null, [90, 320, 1360, 340]);
  /* the nostril, thinking */
  [0, 1, 2].forEach(function (j) { moves(on.sheet(.49, 33 + j, 0, function (p) { p.cut(puff(452, 456, 12 + j * 3, 7, j), { fill: '#c9b4b4', lift: 0, curl: .1 }); }, { foot: null, shadow: null }, [420, 420, 64, 64]), 460, 480, [{ transform: 'translate(8px,18px) scale(.3)', opacity: 0 }, { transform: 'translate(-4px,-20px) scale(.9)', opacity: .8, offset: .3 }, { transform: 'translate(-26px,-120px) scale(2.1)', opacity: 0 }], 6400, { delay: -2130 * j, easing: 'ease-out' }); });
  /* and now and then the rock looks back */
  var eye = on.sheet(.48, 37, 3, function (p) { p.cut(E(EX, EY, 26, 19), { fill: '#2c2016', lift: 0 }); p.lit(E(EX, EY, 23, 16), { c: '#ffe04a', c2: '#e8901c', halo: 0, oy: .1 }); p.s.late.push(function () { p.cut('M' + (EX - 3) + ' ' + (EY - 15) + ' Q' + (EX + 5) + ' ' + EY + ' ' + (EX - 3) + ' ' + (EY + 15) + ' Q' + (EX - 10) + ' ' + EY + ' ' + (EX - 3) + ' ' + (EY - 15) + ' Z', { fill: '#1a0c10', lift: 0, edge: 0, grain: 0 }); }); p.bloom(EX, EY, 110, '#ffd84a', .5, true); }, { shadow: null, back: null, foot: null }, [EX - 60, EY - 60, 120, 120]);
  moves(eye, EX, EY, [{ transform: 'scale(1,1)' }, { transform: 'scale(1,1)', offset: .5 }, { transform: 'scale(1,.02)', offset: .54 }, { transform: 'scale(1,.02)', offset: .82 }, { transform: 'scale(1,.4)', offset: .88 }, { transform: 'scale(1,.3)', offset: .93 }, { transform: 'scale(1,1)' }], 9000);
  /* the edge, and everybody on it */
  on.sheet(.2, 41, 6, function (p) {
    var r = p.s.r, a = [], x;
    bar(p, 1352, 640, 1350, 512, 14, '#6a4a3c'); bar(p, 1440, 640, 1444, 516, 14, '#6a4a3c'); for (i = 0; i < 4; i++) bar(p, 1352, 624 - i * 28, 1450, 620 - i * 28, 9, '#7d5846'); bar(p, 1356, 622, 1446, 538, 8, '#7d5846');
    for (x = 80; x <= 1470; x += 8) { var y = 640 - 26 * Math.sin((x - 80) / 1390 * Math.PI) + 8 * Math.sin(x / 90); a.push([x, y - 8 - r() * 15], [x + 4, y]); }
    p.cut(poly(a.concat([[1470, 780], [80, 780]])), { fill: '#40344a', lift: 7, to: '#5a5648', facet: 40 });
    for (i = 0; i < 70; i++) { var gx = 100 + r() * 1340, gy = 650 + r() * 96; p.at(gx, gy, .7 + r() * .7).cut('M-7 2 Q-9 -10 -14 -17 Q-5 -13 -2 0 Q0 -14 3 -22 Q5 -10 4 1 Q9 -8 15 -12 Q10 -2 8 2 Z', { fill: mix('#56603f', '#3a2c4a', r() * .6), lift: 1.4 }); }
    var toque = function (q) { q.cut('M-20 4 L-21 -10 C-38 -16 -34 -40 -16 -36 C-8 -50 12 -48 16 -36 C36 -40 38 -16 21 -10 L20 4 Z', { fill: '#fff0d8', lift: 3 }); },
      tricorn = function (q) { q.cut('M-34 2 Q-26 -12 -12 -12 Q0 -30 12 -12 Q26 -12 34 2 Q0 12 -34 2 Z', { fill: '#5a3068', lift: 3 }); q.ink('M-32 1 Q0 10 32 1', { w: 3, even: 1, c: '#e8b23e', a: 1 }); },
      cap = function (q) { q.cut('M-21 4 Q-22 -20 0 -20 Q22 -20 21 4 Z', { fill: '#5d7c8c', lift: 3 }); }, mob = function (q) { q.cut(S.leafy(r, 0, -4, 27, 18, 3, 7), { fill: '#fbf0d6', lift: 3 }); },
      plaits = function (q) { q.cut(E(0, -2, 17, 17), { fill: '#7a3a24', lift: 2.6 }); [-1, 1].forEach(function (k) { q.cut('M' + k * 12 + ' -6 Q' + k * 34 + ' -14 ' + k * 40 + ' 6 L' + k * 32 + ' 8 Q' + k * 28 + ' -2 ' + k * 12 + ' 4 Z', { fill: '#7a3a24', lift: 2 }); q.cut('M' + k * 34 + ' 2 L' + k * 48 + ' 0 L' + k * 40 + ' 9 L' + k * 46 + ' 18 L' + k * 31 + ' 12 Z', { fill: CURTAIN, lift: 2 }); }); },
      scarf = function (q) { q.cut(E(0, -3, 20, 19), { fill: '#a5b46a', lift: 3 }); q.cut('M-6 8 L-16 22 L0 14 L14 24 L7 8 Z', { fill: '#8a9a58', lift: 2 }); };
    lying(p.at(214, 654, 1.12, -3), '#a8432c', mob); lying(p.at(330, 648, 1.42, 2), '#cfa877', toque, { patch: '#8f5636' }); lying(p.at(452, 654, 1.1, -2), '#6b3568', tricorn, { tails: 1 }); lying(p.at(548, 660, .78, 4), '#4e93ae', plaits); lying(p.at(652, 650, 1.16, -1), '#c9803a', cap, { patch: '#4b6674', legs: '#5a4030' }); lying(p.at(772, 654, 1.08, 3), '#7a6a8c', scarf); lying(p.at(884, 658, 1.02, -4), '#5c7a5a', cap);
  }, { back: 'rgba(255,214,90,.7)' });
} };

/* ---------- the quarry floor ---------- */
function cliffs(p, cx, cy, rx, ry, c, o) {        /* the rock all round, with a hole in it for the sky */
  o = o || {}; var r = p.s.r, i, n = o.n || 26, h = []; for (i = 0; i < n; i++) { var a = i / n * P.TAU, k = .88 + r() * .24; h.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k], [cx + Math.cos(a + .11) * rx * k, cy + Math.sin(a + .11) * ry * (k + .03)]); }
  p.cut(R(X - 10, 60, W + 20, 640) + ' ' + poly(h), { fill: c, lift: 9, curl: .06, to: o.to });
  p.ink(many(o.lines || 30, function () { var x = 100 + r() * 1300, y = 110 + r() * 480, l = 30 + r() * 110; return 'M' + x + ' ' + y + ' L' + (x + l) + ' ' + (y + (r() - .5) * 10) + ' L' + (x + l + 4) + ' ' + (y + 18 + r() * 26); }), { w: 2, a: .34, even: 1 });
}
root.Scenes['dragon/quarry'] = { sun: [790, 170], spot: [286, 696], goat: { x: 486, y: 698, s: 1 }, draw: function (on) {
  var i, HX = 738, HY = 384, K = 1.32;
  lights(on, { near: '#3a3f66', deep: '#2a3560', candle: .55, fall: .8, limelight: .6, rim: '#a9c0ff', lamps: [{ x: 790, y: 130, r: 900, i: .7, c: '#a9c2ff', z0: .3 }, { x: HX - 170, y: HY + 50, r: 420, i: .85, c: '#ffa93f', z0: .2, z1: .56 }, { x: 470, y: 640, r: 420, sy: .5, i: .7, c: '#ffa040', z1: .3 }] });
  on.far(function () { nightSky(on, 790, 51, { h: 330, stars: 90, bands: [['#16255c', 0], ['#23397a', .3], ['#34549a', .6]] }); moon(on, 640, 178, 36); });
  on.sheet(.9, 21, 1, function (p) { cliffs(p, 690, 186, 300, 96, '#6474a4', { to: '#4a5a8c' }); }, { back: 'rgba(190,210,255,.5)' });
  on.sheet(.74, 23, 2, function (p) { cliffs(p, 730, 250, 470, 230, '#414c7c', { lines: 22, to: '#2c3664' }); bar(p, 1236, 318, 1236, 286, 3, '#c9b48a'); bar(p, 1252, 318, 1252, 296, 3, '#c9b48a'); p.cut(R(1230, 300, 28, 4), { fill: '#d9c49a', lift: 1 }); }, { back: 'rgba(170,195,255,.45)' });
  /* the crane, which hasn't lifted anything honest for years */
  on.sheet(.6, 27, 3, function (p) {
    bar(p, 214, 650, 232, 176, 20, '#7d6250'); bar(p, 214, 300, 486, 172, 17, '#8d7058'); bar(p, 226, 178, 486, 172, 11, '#7d6250'); bar(p, 232, 420, 330, 246, 12, '#7d6250'); bar(p, 150, 652, 226, 520, 13, '#6d5444'); bar(p, 292, 652, 222, 520, 13, '#6d5444');
    S.wheel(p.at(226, 470), 34, '#8d7058', { spokes: 8 }); p.cut(E(486, 172, 13), { fill: '#59647e', lift: 3 }); p.ink('M226 440 L240 186 L486 162', { w: 3.4, even: 1, c: '#d9c49a', a: 1 });
  }, null, [140, 140, 380, 520]);
  moves(on.sheet(.58, 29, 0, function (p) {
    p.ink('M486 176 L486 352', { w: 3.6, even: 1, c: '#d9c49a', a: 1, atop: false }); p.ink('M458 372 Q486 326 514 372', { w: 4, even: 1, c: '#59647e', a: 1, atop: false });
    p.cut('M452 368 L520 368 L510 432 L462 432 Z', { fill: '#8a6748', lift: 3, over: 1 }); p.cut('M454 380 L518 380 L517 389 L455 389 Z M459 414 L513 414 L512 423 L461 423 Z', { fill: '#59647e', lift: 1.6 }); p.ink('M472 370 L475 430 M486 370 L486 430 M500 370 L497 430', { w: 1.8, a: .5 });
  }, null, [440, 160, 92, 290]), 486, 172, [{ transform: 'rotate(-3deg)' }, { transform: 'rotate(3.4deg)' }, { transform: 'rotate(-3deg)' }], 5200);
  /* the floor: gravel, and a lot of footprints that all belong to the same foot */
  on.sheet(.34, 41, 0, function (p) {
    var r = p.s.r; p.cut('M80 616 Q400 600 780 606 Q1160 600 1470 618 L1470 770 L80 770 Z', { fill: '#6e7296', lift: 0, curl: .04 });
    for (i = 0; i < 90; i++) { var x = 100 + r() * 1340, y = 622 + Math.pow(r(), .8) * 136, s = .5 + (y - 610) / 130; p.at(x, y, s).cut(E(0, 0, 7 + r() * 7, 3 + r() * 3), { fill: mix('#8f95b8', '#4a4e74', r()), lift: 1.4 }); }
    T.footShadow(p, 1080, 700, 640, .9); T.footShadow(p, 640, 690, 300, .5);
  }, { back: null, shadow: null }, [90, 598, 1360, 164]);
  /* the dragon: what isn't head is mostly neck */
  on.sheet(.44, 51, 4, function (p) {
    wing(p.at(1300, 330, 1.25, 26), { string: 0 });
    hoops(p, [[1540, 700, 150], [1452, 560, 158], [1300, 452, 140], [1150, 330, 108], [1010, 250, 84], [890, 246, 72], [800, 316, 68], [752, 372, 62]], { n: 15, from: 1, patches: { 3: SACK, 6: CURTAIN, 9: TICKING, 12: OCHRE }, flag: .5 });
  }, null, [680, 120, 770, 640]);
  on.sheet(.4, 53, 0, function (p) { leg(p.at(1060, 712, 1.5), { h: 170 }); leg(p.at(1300, 718, 1.6), { h: 190, patch: TICKING }); }, null, [940, 380, 510, 350]);
  on.sheet(.39, 55, 0, function (p) { throat(p.at(HX, HY, K, 7), { warm: 1 }); }, { shadow: null, back: null }, [HX - 300, HY - 60, 340, 160]);
  moves(on.sheet(.38, 57, 0, function (p) { jaw(p.at(HX, HY + 10, K, -6)); }, null, [HX - 310, HY - 60, 360, 220]), HX, HY + 10, [{ transform: 'rotate(2deg)' }, { transform: 'rotate(-9deg)', offset: .22 }, { transform: 'rotate(-6deg)', offset: .34 }, { transform: 'rotate(-10deg)', offset: .46 }, { transform: 'rotate(3deg)', offset: .62 }, { transform: 'rotate(2deg)' }], 6200);
  on.sheet(.37, 59, 0, function (p) { head(p.at(HX, HY, K, 7), { eye: 1, warm: 1 }); }, null, [HX - 340, HY - 240, 500, 300]);
} };

/* ---------- the best seat in the quarry ---------- */
function toffee(p, s, c) { p = p.at(0, 0, s); p.cut('M-16 -6 L-8 -2 Q0 -8 8 -2 L16 -7 L13 0 L16 7 L8 3 Q0 9 -8 3 L-16 6 L-13 0 Z', { fill: c, lift: 1.6 }); p.ink('M-8 -2 L-8 3 M8 -2 L8 3', { w: 1, a: .5 }); }
root.Scenes['dragon/ledge'] = { sun: [770, 200], spot: [430, 690], goat: { x: 1130, y: 690, s: 1 }, draw: function (on) {
  var i, gold = ['#e8b23e', '#f4cf6a', '#c98f2c', '#e2703a'];
  lights(on, { near: '#2c3358', deep: '#222c58', candle: .42, fall: .7, limelight: .6, rim: '#9fb6f0', lamps: [{ x: 770, y: 560, r: 420, i: 1, c: '#eaf0ff', z1: .4 }, { x: 960, y: 690, r: 220, sy: .5, i: .7, c: '#ffe6b0', z1: .3 }] });
  on.far(function () {
    nightSky(on, 770, 61, { h: 640, stars: 190, bands: [['#080e28', 0], ['#0e1839', .3], ['#142449', .55], ['#1d355c', .76]], clouds: [[.24, .5, .36, 11, '#1d2f58', .6], [.82, .3, .3, 9, '#1a2b52', .6]] });
    /* the far cliff, very far off */
    on.sheet(.96, 9, 1, function (p) { p.cut('M80 520 L150 508 L170 486 L260 480 L280 498 L390 494 L410 470 L560 466 L584 488 L700 492 L716 476 L880 470 L900 486 L1010 484 L1030 458 L1180 454 L1200 474 L1330 470 L1350 492 L1470 488 L1470 690 L80 690 Z', { fill: '#26365f', lift: 0 }); p.cut('M80 566 L240 556 L262 540 L430 538 L450 556 L640 552 L660 566 L900 560 L920 542 L1120 538 L1140 556 L1470 548 L1470 690 L80 690 Z', { fill: '#1c2a50', lift: 5 }); p.ink(many(18, function (k) { return 'M' + (110 + k * 76) + ' ' + (520 + k * 7 % 23) + ' L' + (112 + k * 76) + ' ' + (546 + k * 5 % 19); }), { w: 1.8, a: .4, even: 1 }); }, { back: 'rgba(150,180,240,.4)' });
  });
  /* a rail for the stars to lean on: rock, moss, and a curtain of ivy down each side */
  on.sheet(.44, 13, 4, function (p) {
    var r = p.s.r;
    p.cut('M80 70 L300 70 C268 150 292 210 250 300 C226 372 262 440 214 520 C196 580 226 620 210 660 L80 660 Z', { fill: '#3d4870', lift: 7, to: '#28325a' }); p.cut('M1470 70 L1240 70 C1276 160 1250 230 1296 320 C1318 392 1284 450 1330 530 C1344 590 1318 620 1334 660 L1470 660 Z', { fill: '#3d4870', lift: 7, to: '#28325a' });
    [[262, 90, 200], [226, 120, 330], [286, 76, 130], [1278, 90, 230], [1318, 110, 350], [1254, 76, 120]].forEach(function (v) { for (i = 0; i < v[2] / 13; i++) p.at(v[0] + Math.sin(i * .9) * 7, v[1] + i * 13, .9, (i % 2 ? 50 : -50) + r() * 24).cut('M0 0 C-8 -6 -9 -15 0 -20 C9 -15 8 -6 0 0 Z', { fill: mix('#4a7a58', '#2a3f5a', r() * .6), lift: 1.8 }); });
  }, null, [90, 70, 1360, 600]);
  /* the ledge, exactly like a box at the theatre */
  on.sheet(.26, 41, 0, function (p) {
    var r = p.s.r;
    p.cut('M80 640 C300 616 560 610 770 610 C980 610 1240 616 1470 640 L1470 770 L80 770 Z', { fill: '#8089ae', lift: 4, to: '#a3acd0', curl: .04 });
    p.ink(many(26, function () { var x = 100 + r() * 1300, y = 634 + r() * 100; return 'M' + x + ' ' + y + ' L' + (x + 30 + r() * 90) + ' ' + (y + (r() - .5) * 8); }), { w: 2, a: .34 });
    p.cut('M80 716 C320 692 560 688 770 688 C980 688 1240 692 1470 716 L1470 770 L80 770 Z', { fill: '#5d6790', lift: 6 }); for (i = 0; i < 15; i++) p.cut('M' + (90 + i * 96) + ' ' + (718 - 26 * Math.sin((i + .5) / 15 * Math.PI)) + ' Q' + (138 + i * 96) + ' ' + (764 - 20 * Math.sin((i + .5) / 15 * Math.PI)) + ' ' + (186 + i * 96) + ' ' + (718 - 26 * Math.sin((i + .5) / 15 * Math.PI)) + ' Z', { fill: mix('#5a8a5c', '#3a5a6a', (i % 3) * .3), lift: 3 });
    p.cut(E(770, 672, 190, 26), { fill: '#eef2ff', lift: 0, edge: 0, alpha: .5 }); shade(p, 'M726 676 L848 676 L980 700 L820 704 Z', .5, '#1a2244');
  }, { back: 'rgba(200,215,255,.4)', shadow: null }, [90, 600, 1360, 162]);
  /* one thin beam, which seems to have been waiting */
  on.sheet(.25, 43, 0, function (p) { p.cut('M792 60 L826 60 L966 678 Q770 704 574 674 Z', { fill: '#cfdcff', lift: 0, edge: 0, grain: 0, curl: 0, alpha: .13 }); p.cut('M800 60 L818 60 L892 676 Q770 692 648 674 Z', { fill: '#e8eeff', lift: 0, edge: 0, grain: 0, curl: 0, alpha: .13 }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null, blur: 16 }, [560, 60, 420, 640]);
  /* the Office of Taxes' own chair */
  on.sheet(.2, 45, 2, function (p) {
    var q = p.at(770, 676, 1.55);
    bar(q, -38, 0, 30, -78, 7, '#9a6a3c'); bar(q, 38, 0, -30, -78, 7, '#8a5c34'); bar(q, -30, -4, 26, -72, 6, '#b07c48'); bar(q, 30, -4, -26, -72, 6, '#a06e3e');
    q.cut('M-44 -72 L44 -72 L37 -60 L-37 -60 Z', { fill: '#c08a50', lift: 3 }); q.cut('M-42 -76 L42 -76 L45 -69 L-45 -69 Z', { fill: '#d9a15e', lift: 2 });
    bar(q, -36, -70, -40, -158, 8, '#a06e3e'); bar(q, 36, -70, 40, -158, 8, '#a06e3e'); q.cut('M-44 -156 Q0 -168 44 -156 L43 -128 Q0 -138 -43 -128 Z', { fill: '#c08a50', lift: 3 }); q.cut('M-42 -112 Q0 -121 42 -112 L41 -98 Q0 -106 -41 -98 Z', { fill: '#b07c48', lift: 3 });
    q.cut('M-31 -153 Q0 -161 31 -153 L30 -133 Q0 -140 -30 -133 Z', { fill: '#e8b23e', lift: 1.6 }); word(q, 'OFFICE OF TAXES', 0, -149.5, 6.4, { w: 54, c: '#4a2410' }); word(q, 'NOT TO BE ENJOYED', 0, -140.5, 5, { w: 52, c: '#4a2410' }); q.pin(-27, -144, 1.5); q.pin(27, -144, 1.5);
    /* opera glasses, on the seat */
    q.at(4, -78, .8).cut('M-22 0 L-20 -22 L-6 -22 L-4 -10 L4 -10 L6 -22 L20 -22 L22 0 L4 0 L2 -5 L-2 -5 L-4 0 Z', { fill: '#5b4a72', lift: 2.4, core: '#ffe6b0' }); q.at(4, -78, .8).cut(R(-22, -4, 18, 4) + ' ' + R(4, -4, 18, 4), { fill: '#e8b23e', lift: 1 });
    /* seven layers of toffee papers */
    var r = p.s.r; for (i = 0; i < 74; i++) { var u = r() * 2 - 1, h = (1 - u * u) * 34; p.at(980 + u * 104, 692 - r() * h, 1, r() * 360); toffee(p.at(980 + u * 104, 692 - r() * h, 1, r() * 360), .7 + r() * .4, mix(gold[Math.floor(r() * 3.99)], '#fff6dc', r() * .3)); }
    [[880, 700], [1106, 704], [1140, 690], [846, 690], [700, 706]].forEach(function (t, j) { toffee(p.at(t[0], t[1], 1, j * 50), .8, gold[j % 4]); });
  }, null, [640, 400, 540, 320]);
  moves(on.sheet(.19, 47, 2, function (p) { toffee(p.at(1012, 652), 1.05, '#f4cf6a'); }, null, [986, 634, 52, 36]), 1012, 662, [{ transform: 'none' }, { transform: 'none', offset: .5 }, { transform: 'translate(10px,-16px) rotate(80deg)', offset: .62 }, { transform: 'translate(22px,-6px) rotate(172deg) scaleY(-1)', offset: .74 }, { transform: 'translate(24px,2px) rotate(180deg)', offset: .8 }, { transform: 'translate(24px,2px) rotate(180deg)', offset: .98 }, { transform: 'none' }], 9000);
} };

/* ---------- inside ---------- the teeth are the front of the theatre, and the lamp's lit */
WHO.drum = { coat: '#8a3550', to: '#5a2140', look: -.5, h: 118, girth: 1.12, hairKind: 'bun', hair: '#efe8dc', skin: '#e9b593', apron: '#5b7f4c', cape: OCHRE, mouth: 'smile', brow: 6, collar: '#f3e2bd',
  after: function (p) { p.cut('M-22 -34 Q-24 -58 0 -60 Q24 -58 22 -34 Q0 -46 -22 -34 Z', { fill: '#4f8a8c', lift: 2.6 }); p.cut('M16 -52 C24 -78 44 -84 56 -70 C46 -70 36 -62 26 -44 Z', { fill: '#e2703a', lift: 2.4 }); p.pin(14, -46, 4); p.ink(E(-12, -24, 7) + ' ' + E(5, -24, 7) + ' M-5 -24 L-2 -24', { w: 1.8, even: 1, c: '#c9912e', a: 1 }); } };
function kettle(p, c) { p.cut('M-24 0 Q-32 -30 -14 -40 L14 -40 Q32 -30 24 0 Z', { fill: c, lift: 3 }); p.cut('M22 -10 L46 -34 L40 -38 L20 -24 Z', { fill: c, lift: 2 }); p.ink('M-18 -36 Q0 -76 18 -36', { w: 4.4, even: 1, c: '#2c2230', a: 1, atop: false }); p.cut('M-13 -40 L13 -40 L9 -46 L-9 -46 Z', { fill: mix(c, '#fff', .2), lift: 1.4 }); p.pin(0, -49, 3.4); p.ink('M-15 -30 Q-20 -18 -16 -6', { w: 3, c: '#fff4dc', a: .4 }); }
function oilLamp(p, s) { p = p.at(0, 0, s || 1); p.cut('M-18 0 L-12 -7 L12 -7 L18 0 Z', { fill: '#b8842c', lift: 2 }); p.cut('M-12 -7 Q-20 -24 -7 -29 L7 -29 Q20 -24 12 -7 Z', { fill: '#d9a441', lift: 2.4 }); p.lit('M-8 -30 Q-17 -46 -7 -58 L-5 -78 L5 -78 L7 -58 Q17 -46 8 -30 Z', { c: '#ffe08a', c2: '#f0a040', halo: 0, oy: .2 }); p.bloom(0, -48, 190, '#ffc860', .55, true); }
root.Scenes['dragon/mouth'] = { sun: [880, 380], spot: [470, 688], goat: { x: 292, y: 690, s: .96 }, draw: function (on) {
  var i, LX = 1204, LY = 392;
  lights(on, { near: '#4a3040', deep: '#4e2f34', candle: .5, fall: .9, limelight: .5, rim: '#ffc060', lamps: [{ x: LX, y: LY - 50, r: 860, i: .95, c: '#ffc868', z0: .15 }, { x: 760, y: 420, r: 460, i: .5, c: '#ffb860', z0: .5 }] });
  /* hoops of willow, going away down the tail; and between them the wrong side of a great many curtains */
  on.sheet(.95, 21, .5, function (p) {
    p.cut(R(X, 70, W, 640), { fill: '#6a4a30', lift: 0 }); var n = 9, cs = ['#7f9a58', '#6a8a58', '#a5523c', '#8aa25c', '#c9b27a', '#64845a', '#8fa8a4', '#7c9656', '#a8803c'];
    for (i = 0; i < n; i++) {
      var u = 1 - i / n, k = Math.pow(u, 1.45), cx = 742 - 60 * (1 - u), cy = 420 - 40 * (1 - u), rx = 50 + 800 * k, ry = 36 + 460 * k, d = E(cx, cy, rx, ry), j, st = '';
      p.cut(d, { fill: mix(cs[i % 9], '#3a1c20', .12 + .5 * i / n), lift: 0, edge: 0, wash: 1.4 });
      for (j = 0; j < 16; j++) { var a = j / 16 * P.TAU + i * .4; st += 'M' + (cx + Math.cos(a) * rx) + ' ' + (cy + Math.sin(a) * ry) + ' L' + (cx - 4 + Math.cos(a) * rx * .84) + ' ' + (cy - 3 + Math.sin(a) * ry * .82) + ' '; } p.ink(st, { w: 2.4, a: .28, even: 1 });
      p.cut(d + ' ' + E(cx, cy, rx - 5 - 11 * k, ry - 5 - 11 * k), { fill: mix('#d9a860', '#5a3020', .5 * i / n), lift: 3 + 5 * k });
      for (j = 0; j < 6; j++) { var b = j / 6 * P.TAU + i; p.at(cx + Math.cos(b) * (rx - 4), cy + Math.sin(b) * (ry - 4), .5 + k * .6, b * 57).cut('M-5 -9 L5 -9 L6 9 L-6 9 Z', { fill: '#efe0ba', lift: 1.2 }); }
    }
    p.cut(E(684, 380, 30, 22), { fill: '#1c0e16', lift: 0 });
  }, NONE);
  /* what makes it go: levers, ropes, pedals off a church organ, and a funnel for the voice */
  on.sheet(.5, 27, 3, function (p) {
    [[420, 100, 560], [474, 100, 520], [860, 100, 470], [930, 100, 430]].forEach(function (q, k) { p.ink('M' + q[0] + ' ' + q[1] + ' L' + (q[0] + 6) + ' ' + q[2], { w: 4, even: 1, c: '#e2cc9a', a: 1, atop: false }); p.at(q[0] + 6, q[2]).cut(E(0, 10, 11, 14) + ' ' + E(0, 10, 5, 7), { fill: ['#b5382c', '#d9a441', '#4f8a8c', '#e2703a'][k], lift: 2.4 }); });
    [[560, 640, 520, 452, '#b5382c'], [618, 640, 604, 430, '#d9a441'], [676, 640, 694, 446, '#4f8a8c']].forEach(function (q) { bar(p, q[0], q[1], q[2], q[3], 13, '#a5703c'); p.cut(E(q[2], q[3] - 8, 15), { fill: q[4], lift: 3 }); p.cut('M' + (q[0] - 20) + ' 650 L' + (q[0] - 13) + ' 604 L' + (q[0] + 13) + ' 604 L' + (q[0] + 20) + ' 650 Z', { fill: '#59485a', lift: 3 }); p.pin(q[0], 618, 4); });
    [['#fff6e2', 'WING'], ['#fff6e2', 'JAW'], ['#fff6e2', 'EYE']].forEach(function (t, k) { p.cut(R(538 + k * 58, 622, 44, 17), { fill: t[0], lift: 1.6 }); word(p, t[1], 560 + k * 58, 631, 11); });
    /* a speaking trumpet, on a bracket, pointing at the world */
    p.cut('M770 330 L800 322 L884 280 L894 366 L806 350 L774 350 Z', { fill: '#d9a441', lift: 4, to: '#a8702c' }); p.cut(E(889, 323, 14, 45), { fill: '#7a4a1c', lift: 2.4 }); p.cut('M752 326 L774 324 L776 354 L752 352 Z', { fill: '#8a5c28', lift: 2 }); p.ink('M820 350 Q824 400 800 470', { w: 5, even: 1, c: '#59485a', a: 1, atop: false });
    /* a playbill for a play that nobody has got the words of */
    p.at(214, 366, 1, -3).cut(R(0, 0, 118, 92), { fill: '#f3e2bd', lift: 3 }); word(p.at(214, 366, 1, -3), 'TONIGHT', 59, 24, 19, { w: 100 }); p.at(214, 366, 1, -3).ink('M16 44 L102 44 M24 56 L94 56 M34 68 L84 68', { w: 2.4, even: 1, a: .5 }); p.pin(222, 372, 3); p.pin(322, 366, 3);
  }, null, [190, 90, 750, 570]);
  /* seven years of making do: a shelf */
  on.sheet(.36, 31, 4, function (p) {
    p.cut('M1010 ' + (LY + 2) + ' L1360 ' + (LY - 2) + ' L1360 ' + (LY + 16) + ' L1010 ' + (LY + 18) + ' Z', { fill: '#a5703c', lift: 6 }); [1050, 1318].forEach(function (x) { p.cut('M' + (x - 7) + ' ' + (LY + 16) + ' L' + (x + 24) + ' ' + (LY + 16) + ' L' + (x - 2) + ' ' + (LY + 54) + ' Z', { fill: '#7d5230', lift: 3 }); });
    /* the kettle's pipe goes up to the nose */
    p.cut('M1080 ' + (LY - 78) + ' L1094 ' + (LY - 78) + ' L1094 176 Q1092 158 1070 158 L900 158 L900 142 L1074 142 Q1108 142 1108 176 L1108 ' + (LY - 60) + ' L1080 ' + (LY - 60) + ' Z', { fill: '#59647e', lift: 4, core: '#d8e4f0' }); [[1094, 300], [1094, 214], [990, 150]].forEach(function (q) { p.cut(E(q[0], q[1], 13, 9), { fill: '#7885a0', lift: 2 }); });
    kettle(p.at(1068, LY + 1, 1.15), '#4f8a8c'); oilLamp(p.at(LX, LY, 1.25));
    p.at(1140, LY).cut('M-15 -20 L15 -20 Q15 0 6 0 L-6 0 Q-15 0 -15 -20 Z', { fill: '#fbf2de', lift: 2 }); p.at(1140, LY).ink('M15 -16 Q27 -16 24 -8 Q20 -2 12 -4', { w: 3, even: 1, c: '#fbf2de', a: 1, atop: false }); p.at(1140, LY).ink('M-13 -12 L13 -12', { w: 2.4, even: 1, c: '#b5382c', a: .9 });
    /* a lemon. It's a long story */
    p.at(1262, LY - 1, 1, -8).cut('M-24 -13 Q-14 -28 4 -26 Q18 -24 27 -13 Q18 0 4 0 Q-14 1 -24 -13 Z', { fill: '#f4d43c', lift: 3 }); p.at(1262, LY - 1, 1, -8).ink('M-10 -20 Q0 -24 10 -21', { w: 2, c: '#fff8d0', a: .7 });
    S.sheetOfPaper(p.at(1298, LY - 52, 1, 5), 42, 50, { lines: 4 }); 
  }, null, [890, 130, 480, 330]);
  [0, 1, 2].forEach(function (j) { moves(on.sheet(.35, 33 + j, 4, function (p) { p.cut(puff(0 + 1126, LY - 44, 11 + j * 2, 7, j), { fill: '#fff4e2', lift: 0, curl: .1 }); }, { ambient: '#fff0dc', foot: null, shadow: null }, [1096, LY - 74, 62, 62]), 1126, LY - 44, [{ transform: 'translate(-4px,2px) scale(.2)', opacity: 0 }, { transform: 'translate(-12px,-34px) scale(.8)', opacity: .85, offset: .3 }, { transform: 'translate(-32px,-92px) scale(1.5)', opacity: .5, offset: .7 }, { transform: 'translate(-40px,-130px) scale(.7)', opacity: 0 }], 4800, { delay: -1600 * j, easing: 'linear' }); });
  /* planks, and a rag rug */
  on.sheet(.24, 41, 0, function (p) {
    T.floor(p, X, X + W, 640, 762, { grooves: 5, fill: '#b0783f' }); p.cut(E(880, 696, 230, 30), { fill: '#a5423a', lift: 2.4 }); p.cut(E(880, 696, 190, 24), { fill: '#e0b85a', lift: 1 }); p.cut(E(880, 696, 146, 18), { fill: '#4f7a7c', lift: 1 }); p.cut(E(880, 696, 96, 11), { fill: '#efe0ba', lift: 1 });
    for (i = 0; i < 4; i++) p.cut('M' + (540 + i * 52) + ' 664 L' + (584 + i * 52) + ' 664 L' + (590 + i * 52) + ' 690 L' + (538 + i * 52) + ' 690 Z', { fill: i % 2 ? '#e9d8b4' : '#3a2a34', lift: 4 });
  }, { back: null, shadow: null }, [90, 630, 1360, 132]);
  /* Ma Drum, on a milking stool, where she has been all this time */
  on.puppet(930, 700, 300, 330, .16, 63, function (p) {
    [-1, 1].forEach(function (k) { bar(p, k * 40, 0, k * 30, -56, 10, '#8a5c34'); }); p.cut('M-52 -64 L52 -64 L48 -50 L-48 -50 Z', { fill: '#a5703c', lift: 3 });
    folk(p.at(0, 4, 1.32), 'drum', { rod: 34, l: [66, 46], r: [-44, -58], holdL: function (e) { e = e.at(0, 0, 1, -112); e.cut('M-4 -26 L4 -26 L4 40 L-4 40 Z', { fill: '#a5703c', lift: 2 }); e.cut(E(0, -30, 10), { fill: '#e2703a', lift: 2.4 }); }, holdR: function (e) { mug(e.at(0, 4, .9, 102), '#fbf2de'); } });
  });
  /* and the teeth. One of them is a piano key */
  on.sheet(.1, 71, 9, function (p) {
    p.cut('M80 60 L1470 60 L1470 196 C1240 150 1010 138 770 138 C530 138 300 150 80 196 Z', { fill: GREEN[1], lift: 0, to: GREEN[3] }); p.cut('M80 178 C300 136 530 124 770 124 C1010 124 1240 136 1470 178 L1470 208 C1240 164 1010 150 770 150 C530 150 300 164 80 208 Z', { fill: '#7c2433', lift: 4 });
    [[150, 108, 86, 40, CURTAIN], [1180, 100, 100, 44, SACK], [430, 92, 70, 36, TICKING]].forEach(function (q) { patch(p, q[0], q[1], q[2], q[3], q[4], { turn: 4 }); });
    for (i = 0; i < 13; i++) { var x0 = 118 + i * 101, u = (x0 + 50 - 770) / 690, y = 146 + 44 * u * u; if (i !== 8) { teeth(p, x0, y, x0 + 101, y, 1, 82, 1, -1, { tint: '#d9a05a' }); continue; }
      [0, 1].forEach(function (k) { p.cut(R(x0 + 10 + k * 41, y - 4, 38, 100), { fill: '#fffaf0', lift: 3 }); }); p.cut(R(x0 + 36, y - 4, 26, 62), { fill: '#1c1620', lift: 3.4, core: '#9a90a8' }); }
    p.cut('M80 770 L80 690 C300 734 530 746 770 746 C1010 746 1240 734 1470 690 L1470 770 Z', { fill: '#7c2433', lift: 4 });
    for (i = 0; i < 14; i++) { var x1 = 104 + i * 96, v = (x1 + 48 - 770) / 690; if (i > 1 && i < 12) continue; teeth(p, x1, 744 - 40 * v * v, x1 + 96, 744 - 40 * v * v, 1, 58, -1, -1, { tint: '#d9a05a' }); }
  }, { ambient: '#b08a78', shadow: [{ x: 0, y: 16, b: 26, a: .7 }] });
} };

/* ---------- the quarry, with the torches lit ---------- */
function crowd(p, x0, x1, y, k, o) {     /* a row of the village, and everybody the village knows, from the knees up */
  var r = p.s.r, n = Math.round((x1 - x0) / (27 * k)), b = ['', '', '', ''], h = ['', ''], t = ['', '', ''], i, c = o.c, s = ['#c97a4a', '#8f5a7a', '#5f7f8f', '#a5903f'], q = ['#f2c296', '#c98a62'], u = ['#7a2f2a', '#e9d8b0', '#4a5a72'];
  for (i = 0; i < n; i++) {
    var x = x0 + (i + .5) * (x1 - x0) / n + (r() - .5) * 8 * k, yy = y - r() * 6 * k, w = (11 + r() * 5) * k, e = Math.floor(r() * 2.99);
    b[Math.floor(r() * 3.99)] += 'M' + (x - w) + ' ' + (yy + 4) + ' Q' + (x - w) + ' ' + (yy - 20 * k) + ' ' + x + ' ' + (yy - 21 * k) + ' Q' + (x + w) + ' ' + (yy - 20 * k) + ' ' + (x + w) + ' ' + (yy + 4) + ' Z ';
    h[r() < .7 ? 0 : 1] += E(x, yy - 28 * k, 8 * k, 9 * k) + ' ';
    if (r() < .75) t[e] += e === 0 ? 'M' + (x - 9 * k) + ' ' + (yy - 31 * k) + ' L' + (x - 7 * k) + ' ' + (yy - 48 * k) + ' L' + (x + 7 * k) + ' ' + (yy - 48 * k) + ' L' + (x + 9 * k) + ' ' + (yy - 31 * k) + ' Z ' : e === 1 ? 'M' + (x - 11 * k) + ' ' + (yy - 26 * k) + ' Q' + x + ' ' + (yy - 52 * k) + ' ' + (x + 11 * k) + ' ' + (yy - 26 * k) + ' Q' + x + ' ' + (yy - 36 * k) + ' ' + (x - 11 * k) + ' ' + (yy - 26 * k) + ' Z ' : 'M' + (x - 14 * k) + ' ' + (yy - 32 * k) + ' L' + (x + 14 * k) + ' ' + (yy - 32 * k) + ' L' + (x + 7 * k) + ' ' + (yy - 40 * k) + ' L' + (x - 7 * k) + ' ' + (yy - 40 * k) + ' Z ';
  }
  b.forEach(function (d, j) { if (d) p.cut(d, { fill: mix(s[j], c, o.m), lift: 1.8, facet: 6 }); }); h.forEach(function (d, j) { if (d) p.cut(d, { fill: mix(q[j], c, o.m * .6), lift: 1.4, facet: 4 }); }); t.forEach(function (d, j) { if (d) p.cut(d, { fill: mix(u[j], c, o.m), lift: 1.4, facet: 6 }); });
}
function tiers(p, o) {               /* steps of quarry, all the way up, and somebody on every one */
  for (var i = 0; i < o.n; i++) {
    var u = i / (o.n - 1), y = o.y0 + (o.y1 - o.y0) * Math.pow(u, 1.12), k = .56 + .52 * u, d = 'M80 ' + (y - 24 * (1 - u)), x; for (x = 130; x <= 1470; x += 66) { var v = (x - 770) / 690; d += ' L' + x + ' ' + (y - 26 * v * v * (1 + u)).toFixed(1); }
    if (i) crowd(p, 100, 1450, y + 3, k, { c: o.c, m: .5 - .34 * u });
    p.cut(d + ' L1470 700 L80 700 Z', { fill: mix(o.far, o.fill, u), lift: 6, facet: 40, curl: .04 }); p.ink(many(12, function (j) { return 'M' + (140 + j * 108 + i * 23) + ' ' + (y + 6) + ' L' + (142 + j * 108 + i * 23) + ' ' + (y + 34); }), { w: 1.8, a: .3, even: 1 });
  }
}
function torch(on, x, y, k, z, seed) {
  on.sheet(z, seed, z * 8, function (p) { bar(p, x, y, x, y - 190 * k, 11 * k, '#6b4630'); p.cut('M' + (x - 13 * k) + ' ' + (y - 186 * k) + ' L' + (x + 13 * k) + ' ' + (y - 186 * k) + ' L' + (x + 17 * k) + ' ' + (y - 214 * k) + ' L' + (x - 17 * k) + ' ' + (y - 214 * k) + ' Z', { fill: '#4a4458', lift: 3, core: '#ffc890' }); p.bloom(x, y - 236 * k, 210 * k, '#ff9a3c', .5, true); }, null, [x - 210 * k, y - 446 * k, 420 * k, 446 * k]);
  moves(on.sheet(z - .005, seed + 1, z * 8, function (p) { var q = p.at(x, y - 210 * k, k); q.cut('M0 4 C-22 -2 -24 -26 -10 -46 Q-2 -58 -4 -74 Q12 -58 14 -42 Q20 -48 19 -56 C30 -34 26 -2 0 4 Z', { fill: '#ff8a2a', lift: 0, edge: .4 }); q.cut('M0 2 C-13 -3 -14 -18 -5 -32 Q1 -40 1 -50 Q10 -36 11 -26 C14 -12 10 0 0 2 Z', { fill: '#ffe28a', lift: 0, edge: 0 }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null }, [x - 34 * k, y - 292 * k, 68 * k, 90 * k]), x, y - 208 * k, [{ transform: 'scale(1,1)' }, { transform: 'scale(.94,1.12) skewX(3deg)' }, { transform: 'scale(1.05,.92) skewX(-4deg)' }, { transform: 'scale(.97,1.07) skewX(2deg)' }, { transform: 'scale(1,1)' }], 900 + seed * 7 % 400);
}
root.Scenes['dragon/stage'] = { sun: [770, 640], spot: [500, 696], goat: { x: 640, y: 700, s: .98 }, draw: function (on) {
  var i, dk = { fill: '#3a0f22', lift: 0, edge: 0, grain: 0, curl: 0 };
  lights(on, { near: '#5a3444', deep: '#54304a', candle: .7, fall: .9, limelight: .6, rim: '#ffb866', lamps: [{ x: 470, y: 520, r: 560, i: .7, c: '#ff9a40', z0: .2 }, { x: 1110, y: 520, r: 560, i: .7, c: '#ff9a40', z0: .2 }, { x: 860, y: 700, r: 620, sy: .8, i: .65, c: '#ffa648', z0: .2 }] });
  on.far(function () {
    nightSky(on, 770, 71, { h: 260, stars: 80, bands: [['#141236', 0], ['#22204c', .3], ['#3a2c5a', .6]], clouds: [[.3, .5, .4, 10, '#3a2c5c', .6]] });
    on.sheet(.9, 21, 1, function (p) { tiers(p, { n: 6, y0: 196, y1: 560, far: '#5c4260', fill: '#a5695a', c: '#4a2440' }); }, { shadow: null });
  });
  /* its shadow has better wings than it has */
  var sh = on.sheet(.8, 25, 1, function (p) {
    p.cut('M890 640 C840 560 830 460 846 380 C700 400 560 330 430 176 C470 190 520 186 560 160 C600 200 640 206 690 176 C720 224 770 246 836 232 C826 196 812 176 770 172 C742 168 722 158 716 142 C744 126 790 118 826 126 C822 112 814 100 800 90 C826 94 846 108 854 126 C862 108 876 96 898 92 C886 104 882 118 884 134 C912 152 922 196 918 236 C980 246 1030 222 1060 176 C1106 206 1150 200 1190 160 C1230 186 1280 190 1320 176 C1200 330 1060 400 930 384 C960 470 960 560 930 640 Z', dk);
  }, { shadow: null, back: null, foot: null, blur: 4 }, [400, 80, 940, 570]);
  sh.el.style.opacity = .55; moves(sh, 880, 640, [{ transform: 'scale(1,1)' }, { transform: 'scale(1.02,1.03) skewX(.6deg)' }, { transform: 'scale(.99,.99) skewX(-.5deg)' }, { transform: 'scale(1,1)' }], 2600);
  on.sheet(.3, 41, 0, function (p) { T.floor(p, X, X + W, 640, 762, { grooves: 5, fill: '#b87a4a' }); T.footShadow(p, 880, 690, 420, .8); T.footShadow(p, 1230, 700, 240, .6); }, { back: null, shadow: null }, [90, 630, 1360, 132]);
  /* the dragon, at its full height, on its best behaviour */
  on.sheet(.46, 51, 4, function (p) {
    hoops(p, [[1330, 676, 10], [1236, 678, 24], [1130, 660, 46], [1010, 610, 70]], { n: 9, from: 2, up: 1, patches: { 4: OCHRE } });
    wing(p.at(846, 420, 1.12, 10), { string: 0 }); wing(p.at(940, 420, 1.12, -10, true), { string: 0 });
  }, null, [560, 130, 800, 560]);
  on.sheet(.42, 53, 0, function (p) {
    hoops(p, [[930, 700, 96], [926, 610, 112], [908, 500, 96], [894, 390, 70], [892, 300, 56], [894, 232, 52], [890, 190, 50]], { n: 13, from: 0, up: 1, patches: { 2: SACK, 5: CURTAIN, 8: TICKING }, flag: .4 });
    leg(p.at(856, 708, .92), { h: 130 }); leg(p.at(1010, 712, .98), { h: 130, patch: TICKING });
    var q = p.at(884, 246, .84, 4); throat(q, { warm: 1, halo: .8 }); jaw(q.at(0, 8, 1, -7)); head(q, { eye: 1, warm: 1, halo: 2.4 }); bow(p.at(900, 372), 1.5);
  }, null, [640, 90, 460, 660]);
  torch(on, 386, 676, .84, .34, 61); torch(on, 706, 662, .66, .4, 63); torch(on, 1108, 672, .72, .38, 65);
  /* pies. There are always pies */
  on.sheet(.22, 71, 6, function (p) {
    bar(p, 1146, 712, 1146, 496, 11, '#8a5c34'); bar(p, 1352, 712, 1352, 496, 11, '#8a5c34'); p.cut('M1130 602 L1368 602 L1360 712 L1138 712 Z', { fill: '#8f3a30', lift: 5 }); for (i = 0; i < 5; i++) p.cut(R(1146 + i * 44, 616, 34, 90), { fill: i % 2 ? '#a5463a' : '#7d3028', lift: 2 });
    p.cut('M1120 594 L1378 594 L1372 610 L1126 610 Z', { fill: '#c08a50', lift: 4 });
    [[1160, 1], [1206, .9], [1250, 1.05], [1184, .9, 1], [1228, .95, 1]].forEach(function (q) { var e = p.at(q[0], q[2] ? 574 : 594, q[1]); e.cut('M-21 0 L-25 -14 L25 -14 L21 0 Z', { fill: '#c98a4e', lift: 2 }); e.cut('M-27 -13 Q-22 -30 0 -30 Q22 -30 27 -13 Q0 -8 -27 -13 Z', { fill: '#e8b06a', lift: 2.4 }); e.ink('M-8 -24 L-4 -18 M4 -25 L6 -18', { w: 2, a: .6 }); });
    folk(p.at(1310, 700, 1.02), 'baker', { look: -.6, rod: false, l: [40, -120], r: [-20, 30] }); p.cut('M1290 598 L1372 598 L1372 612 L1290 612 Z', { fill: '#c08a50', lift: 2 });
    var d = 'M1120 512 L1138 452 L1360 452 L1380 512'; for (i = 0; i < 8; i++) d += ' Q' + (1364 - i * 32.5) + ' 540 ' + (1347.5 - i * 32.5) + ' 512'; p.cut(d + ' Z', { fill: '#f3e2bd', lift: 5 }); for (i = 0; i < 8; i += 2) p.cut('M' + (1138 + i * 27.75) + ' 452 L' + (1165.75 + i * 27.75) + ' 452 L' + (1152.5 + i * 32.5) + ' 512 Q' + (1136 + i * 32.5) + ' 540 ' + (1120 + i * 32.5) + ' 512 Z', { fill: CURTAIN, lift: 1 });
    p.cut('M1186 420 L1312 416 L1314 456 L1188 460 Z', { fill: '#fff4d8', lift: 4 }); word(p, 'PIES', 1250, 439, 30, { c: '#8a2c22' });
  }, null, [1110, 400, 280, 330]);
  /* a little closer than last time */
  moves(on.puppet(262, 706, 200, 300, .17, 75, function (p) {
    bar(p, -40, 0, 26, -62, 7, '#9a6a3c'); bar(p, 40, 0, -26, -62, 7, '#8a5c34'); p.cut('M-42 -66 L42 -66 L38 -56 L-38 -56 Z', { fill: '#c08a50', lift: 3 }); bar(p, -38, -60, -46, -130, 8, '#a06e3e'); p.cut('M-52 -128 L-40 -130 L-34 -96 L-46 -94 Z', { fill: '#c08a50', lift: 2 });
    folk(p.at(0, -6, 1.2), 'sprake', { rod: false, look: .8, l: [38, -78], r: [-40, 74], holdR: function (e) { e = e.at(-4, 6, 1, 78); e.cut('M-32 -18 L0 -12 L32 -18 L32 16 L0 22 L-32 16 Z', { fill: '#7a3a2c', lift: 2.4 }); e.cut('M-29 -21 L0 -14 L29 -21 L29 12 L0 18 L-29 12 Z', { fill: '#fbf2de', lift: 1.6 }); e.ink('M0 -14 L0 18 M-23 -12 L-6 -8 M-23 -4 L-6 0 M6 -8 L23 -12 M6 0 L23 -4', { w: 1.4, a: .5 }); } });
  }), 262, 700, [{ transform: 'translateX(-40px)' }, { transform: 'translateX(-40px)', offset: .3 }, { transform: 'translateX(-32px) rotate(1.4deg)', offset: .33 }, { transform: 'translateX(-20px)', offset: .36 }, { transform: 'translateX(-20px)', offset: .62 }, { transform: 'translateX(-8px) rotate(1.4deg)', offset: .65 }, { transform: 'translateX(6px)', offset: .68 }, { transform: 'translateX(6px)' }], 26000, { direction: 'alternate' });
} };

/* ---------- round the back of it ---------- all the light is on the other side */
root.Scenes['dragon/behind'] = { sun: [770, 420], spot: [560, 700], goat: { x: 1196, y: 700, s: 1 }, draw: function (on) {
  var i, WD = '#7a5236', D = '#3c2a34';
  lights(on, { near: '#4a3450', deep: '#8a4a34', candle: .55, fall: 1.1, limelight: .7, rim: '#ffb050', lamps: [{ x: 770, y: 480, r: 820, i: .9, c: '#ff9c44', z0: .7 }, { x: 620, y: 660, r: 420, sy: .6, i: .6, c: '#ff9a40', z0: .2, z1: .4 }] });
  on.far(function () {
    on.sheet(.95, 21, 1, function (p) { p.cut(R(X, 60, W, 640), { fill: '#7a4a4a', lift: 0 }); tiers(p, { n: 5, y0: 210, y1: 600, far: '#7a4a50', fill: '#c98a5a', c: '#7a3a34' }); p.bloom(770, 560, 520, '#ffb04a', .5); }, NONE);
  });
  /* the back view. It doesn't pretend */
  on.sheet(.5, 31, 3, function (p, s) {
    var hole = 'M392 650 C396 560 420 500 474 486 C530 474 560 520 566 650 Z M700 650 C704 556 730 498 790 490 C850 492 872 552 878 650 Z', door = 'M996 566 L996 430 Q998 392 1040 390 Q1082 392 1084 430 L1084 566 Z', slits = 'M470 372 L520 360 L522 366 L472 379 Z M640 300 L646 356 L652 356 L647 299 Z M900 372 L948 384 L946 391 L899 379 Z M760 420 L812 416 L812 422 L761 427 Z M350 470 L372 420 L378 423 L356 474 Z M1160 470 L1180 516 L1174 519 L1154 473 Z';
    p.cut('M250 650 C230 460 330 250 560 196 C700 164 860 166 980 204 C1200 262 1290 470 1262 650 Z ' + hole + ' ' + slits, { fill: '#6a4a3a', lift: 10, to: '#4a3038', wash: 1.5 });
    /* patches, from behind: hems, tacking and good intentions */
    [[420, 300, 130, 92, '#7d5a40', -14], [560, 236, 120, 70, '#59423a', -6], [700, 372, 130, 80, '#80603f', 4], [860, 250, 130, 84, '#5f4a4c', 8], [1010, 300, 110, 70, '#7a5238', 14], [1150, 420, 100, 100, '#5a4640', 20], [330, 440, 90, 110, '#66503f', -20], [600, 440, 90, 64, '#59423a', 3], [930, 470, 80, 80, '#7d5a40', 5]].forEach(function (q) { patch(p, q[0], q[1], q[2], q[3], q[4], { turn: q[5], thread: '#d9b98a' }); });
    p.at(700, 372, 1, 4).skew(0, 0); word(p.at(700, 372, 1, 4), 'RUOLF', 0, 0, 24, { c: '#3a2430', a: .5 });
    /* the ribs */
    [[-1, 326], [1, 1188]].forEach(function (q) { p.ink('M' + q[1] + ' 650 C' + (q[1] + q[0] * -10) + ' 480 ' + (q[1] - q[0] * 90) + ' 300 756 196', { w: 13, even: 1, c: WD, a: 1 }); });
    p.ink('M640 650 C628 500 660 300 756 184 M922 650 C930 500 880 300 756 184', { w: 12, even: 1, c: WD, a: 1 }); bar(p, 300, 474, 1216, 462, 13, WD); bar(p, 420, 336, 1096, 330, 11, WD); [[326, 474], [640, 470], [922, 466], [1188, 463], [668, 334], [886, 332], [446, 336], [1080, 331]].forEach(function (q) { var e = p.at(q[0], q[1]); e.cut('M-11 -13 L11 -13 L12 13 L-12 13 Z', { fill: '#d9c49a', lift: 2.4 }); e.ink('M-10 -6 L10 -2 M-10 2 L10 6', { w: 1.8, a: .6 }); });
    /* the small door */
    p.cut('M984 578 L984 428 Q988 380 1040 378 Q1092 380 1096 428 L1096 578 Z ' + door, { fill: '#8a5c38', lift: 4 }); p.cut(door + ' M1040 480 C1033 472 1022 466 1022 456 C1022 446 1035 444 1040 455 C1045 444 1058 446 1058 456 C1058 466 1047 472 1040 480 Z', { fill: '#a06e42', lift: 1.4 }); p.ink('M1018 400 L1018 566 M1040 392 L1040 440 M1040 484 L1040 566 M1062 400 L1062 566', { w: 2, a: .5 }); p.pin(1072, 498, 4.4); word(p, 'KNOCK', 1040, 532, 13, { c: '#f3e2bd', a: .8 });
    /* light, wherever it can get through */
    [[494, 368], [646, 328], [924, 382], [786, 421], [364, 446], [1168, 494], [1040, 462]].forEach(function (q) { p.bloom(q[0], q[1], 60, '#ffb04a', .55); }); through(p, 1040, 462, 60, 1, [[0, '#ffe0a0'], [.6, '#ff9a3c'], [1, 'rgba(255,140,50,0)']]);
    [[480, 600], [790, 600]].forEach(function (q) { p.bloom(q[0], q[1], 190, '#ff9a3c', .5); });
  }, { shadow: [{ x: 0, y: 4, b: 30, a: .6 }] }, [220, 150, 1070, 510]);
  /* its legs, which are two barrels and a banister */
  on.sheet(.42, 35, 0, function (p) {
    [[330, 1], [632, 1], [936, 1], [1200, 1]].forEach(function (q, j) { p.cut('M' + (q[0] - 46) + ' 668 C' + (q[0] - 62) + ' 610 ' + (q[0] - 50) + ' 560 ' + (q[0] - 34) + ' 540 L' + (q[0] + 34) + ' 540 C' + (q[0] + 50) + ' 560 ' + (q[0] + 62) + ' 610 ' + (q[0] + 46) + ' 668 Z', { fill: j % 2 ? '#4e3a3a' : '#59423e', lift: 4 }); p.ink('M' + (q[0] - 52) + ' 580 Q' + q[0] + ' 592 ' + (q[0] + 52) + ' 580 M' + (q[0] - 54) + ' 630 Q' + q[0] + ' 642 ' + (q[0] + 54) + ' 630', { w: 6, even: 1, c: '#8a93a8', a: .8 }); });
  }, null, [270, 530, 1000, 150]);
  on.sheet(.26, 41, 0, function (p) {
    T.floor(p, X, X + W, 640, 762, { grooves: 5, fill: '#8a6250' }); [[480, 130], [790, 130]].forEach(function (q) { p.cut('M' + (q[0] - q[1] * .6) + ' 640 L' + (q[0] + q[1] * .6) + ' 640 L' + (q[0] + q[1] * 1.25) + ' 762 L' + (q[0] - q[1] * 1.25) + ' 762 Z', { fill: '#ffb45a', lift: 0, edge: 0, alpha: .3, grain: .4 }); });
  }, { back: null, shadow: null }, [90, 630, 1360, 132]);
  /* ropes going up out of sight, and somebody inside, pulling them one after another */
  [[404, 556], [588, 520], [858, 520], [1118, 566]].forEach(function (q, j) {
    moves(on.sheet(.3, 43 + j, 0, function (p) { var d = '', y; p.ink('M' + q[0] + ' 40 L' + q[0] + ' ' + q[1], { w: 6, even: 1, c: '#d9b98a', a: 1, atop: false }); for (y = 60; y < q[1]; y += 11) d += 'M' + (q[0] - 3) + ' ' + (y + 5) + ' L' + (q[0] + 3) + ' ' + y + ' '; p.ink(d, { w: 1.6, a: .6 }); p.cut('M' + (q[0] - 9) + ' ' + (q[1] - 6) + ' Q' + q[0] + ' ' + (q[1] - 16) + ' ' + (q[0] + 9) + ' ' + (q[1] - 6) + ' L' + (q[0] + 13) + ' ' + (q[1] + 30) + ' L' + (q[0] + 4) + ' ' + (q[1] + 20) + ' L' + (q[0] - 4) + ' ' + (q[1] + 32) + ' L' + (q[0] - 12) + ' ' + (q[1] + 22) + ' Z', { fill: ['#b5382c', '#d9a441', '#4f8a8c', '#e2703a'][j], lift: 2, over: 1 }); }, null, [q[0] - 16, 40, 32, q[1]]), q[0], 60, [{ transform: 'none', offset: 0 }, { transform: 'none', offset: .08 + j * .18 }, { transform: 'translateY(-34px)', offset: .13 + j * .18 }, { transform: 'translateY(8px)', offset: .22 + j * .18 }, { transform: 'none', offset: .27 + j * .18 }, { transform: 'none', offset: 1 }], 6400);
  });
  /* close to us, and nearly black */
  on.sheet(.12, 61, 9, function (p) {
    p.cut('M80 770 L80 600 C130 610 150 660 196 700 L230 770 Z', { fill: D, lift: 4 }); [[-20, 40], [22, 70], [62, 96]].forEach(function (q) { claw(p.at(196 + q[0] * .4, 640 + q[1] * .5, 1.1, -70), 62, { fill: '#8a7460' }); });
    var b = p.at(340, 736, 1.1); b.cut('M-34 -62 L34 -62 L26 0 L-26 0 Z', { fill: '#4a4460', lift: 4 }); b.cut(E(0, -62, 34, 8), { fill: '#2a2236', lift: 1 }); b.ink('M-32 -62 Q0 -112 32 -62', { w: 4, even: 1, c: '#8a93a8', a: 1, atop: false }); word(b, 'FIRE', 0, -30, 17, { c: '#e9d8b0', a: .8 });
    var c = p.at(420, 746, .9); c.cut('M-34 -62 L34 -62 L26 0 L-26 0 Z', { fill: '#59485a', lift: 4 }); c.cut(E(0, -62, 34, 8), { fill: '#2a2236', lift: 1 }); word(c, 'TEA', 0, -30, 18, { c: '#e9d8b0', a: .8 });
    bar(p, 1300, 752, 1352, 560, 10, '#5b4030'); bar(p, 1404, 752, 1352, 560, 10, '#5b4030'); p.ink('M1352 564 L1352 610', { w: 3, even: 1, c: '#8a93a8', a: 1, atop: false }); kettle(p.at(1352, 666, 1.1), '#59485a'); p.lit('M1324 740 Q1318 706 1346 690 Q1344 704 1356 698 Q1376 712 1376 740 Z', { c: '#ff9a3c', c2: '#a5341c', halo: 2.2 }); 
  }, { back: 'rgba(255,170,90,.5)' });
} };
})(window);
