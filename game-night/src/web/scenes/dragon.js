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


/*SCENES*/
})(window);
