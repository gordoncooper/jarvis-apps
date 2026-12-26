/* scenery.js: the stock of cut-outs. Every function takes a pen (see paper.js) whose
   origin is where the thing touches the ground, y going up is negative, and options.
   A new scene is a list of these. Units are roughly TV pixels at scale 1. */
(function (root) {
'use strict';
var P = root.Paper, E = P.Path.ellipse, R = P.Path.rect, poly = P.Path.poly, mix = P.mix;

var INK = {
  night: '#12212a', petrol: '#1f4048', bottle: '#2c5444', moss: '#6d7c3c', sage: '#93a284',
  madder: '#b5382c', brick: '#c4573a', persimmon: '#e2703a', apricot: '#f0ad5e', gamboge: '#dda02f',
  cream: '#f3e2bd', bone: '#e9dcc0', plum: '#4a2c4c', dusk: '#77628c', slate: '#5a6f86', rose: '#d98272',
  umber: '#5b3524', oak: '#8f5f37', line: '#1a0f1c', brass: '#d9a441'
};

function smooth(pts, close) {            /* a curve through points */
  var d = 'M' + pts[0][0] + ' ' + pts[0][1], n = pts.length;
  for (var i = 0; i < n - 1; i++) {
    var a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(n - 1, i + 2)];
    d += ' C' + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(function (v) { return v.toFixed(2); }).join(' ');
  }
  return d + (close || '');
}
/* foliage: a blob gone round with short snips */
function leafy(r, cx, cy, rx, ry, bite, step) {
  var p = [], n = Math.max(12, Math.round((rx + ry) * Math.PI / (step || 9)));
  var ph = r() * 6, q = 2 + Math.round(r() * 2);
  for (var i = 0; i < n; i++) {
    var a = i / n * P.TAU, w = 1 + .07 * Math.sin(a * q + ph) + .04 * Math.sin(a * 5 + ph * 2);
    p.push([cx + Math.cos(a) * rx * w, cy + Math.sin(a) * ry * w]);
    var b = a + P.TAU / n * .42, l = 1 - (bite || 6) / Math.max(rx, ry) * (.6 + r() * .8);
    p.push([cx + Math.cos(b) * rx * w * l, cy + Math.sin(b) * ry * w * l]);
  }
  return poly(p);
}

/* ---------- roof: rows of scalloped shingles, each row its own strip ---------- */
function roof(p, o) {
  var w = o.w, h = o.h, top = o.top === undefined ? .62 : o.top, rows = o.rows || Math.max(3, Math.round(h / 17)), c = o.fill || INK.brick, r = p.s.r, sag = o.sag === undefined ? h * .1 : o.sag, sh = o.shift || 0, i, j;
  var hw = w / 2, tw = hw * top;
  function at(t, u) {                     /* t: 0 eave, 1 ridge; u: -1..1 */
    var W = hw + (tw - hw) * Math.pow(t, .82);
    return [u * W + sh * t, -h * t + sag * (1 - u * u) * (.35 + .65 * t) - (1 - t) * Math.abs(u) * h * .05];
  }
  for (i = 0; i < rows; i++) {
    var t0 = i / rows - .045, t1 = Math.min(1, (i + 1.5) / rows), pts = [], n = Math.max(3, Math.round((hw + (tw - hw) * t0) * 2 / (o.tile || 15)));
    var off = i % 2 ? .5 : 0, d, a, b, m;
    a = at(t0, -1 - .015); d = 'M' + a.join(' ');
    for (j = 0; j < n; j++) {
      var u0 = -1 + 2 * j / n, u1 = -1 + 2 * (j + 1) / n, dp = (h / rows) * (.30 + r() * .2);
      a = at(t0, u0); b = at(t0, u1); m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + dp];
      d += ' Q' + (a[0] + (r() - .5)) + ' ' + (m[1] + dp * .3) + ' ' + m.join(' ') + ' Q' + b[0] + ' ' + (m[1] + dp * .3) + ' ' + b.join(' ');
    }
    for (j = 0; j <= 6; j++) { a = at(t1, 1 - j / 3); d += ' L' + a.join(' '); }
    p.cut(d + ' Z', { fill: mix(c, i % 2 ? '#2a1420' : '#ffd9a0', .05 + r() * .09), lift: 2.4, ly: .7, wash: 1.2 });
  }
  /* ridge strip */
  var rp = []; for (j = 0; j <= 8; j++) { a = at(1, -1.05 + 2.1 * j / 8); rp.push([a[0], a[1] - 4]); }
  for (j = 8; j >= 0; j--) { a = at(1, -1.05 + 2.1 * j / 8); rp.push([a[0], a[1] + 5]); }
  p.cut(poly(rp), { fill: mix(c, '#2a1420', .35), lift: 2.5 });
  return at;
}

/* ---------- windows and doors ---------- */
function pane(p, x, y, w, h, o) {
  o = o || {};
  var arch = o.arch ? 'M' + (x - w / 2) + ' ' + y + ' L' + (x - w / 2) + ' ' + (y - h * .6) + ' Q' + (x - w / 2) + ' ' + (y - h) + ' ' + x + ' ' + (y - h) + ' Q' + (x + w / 2) + ' ' + (y - h) + ' ' + (x + w / 2) + ' ' + (y - h * .6) + ' L' + (x + w / 2) + ' ' + y + ' Z' : R(x - w / 2, y - h, w, h);
  p.cut(o.arch ? 'M' + (x - w / 2 - 5) + ' ' + (y + 5) + ' L' + (x - w / 2 - 5) + ' ' + (y - h * .6) + ' Q' + (x - w / 2 - 5) + ' ' + (y - h - 6) + ' ' + x + ' ' + (y - h - 6) + ' Q' + (x + w / 2 + 5) + ' ' + (y - h - 6) + ' ' + (x + w / 2 + 5) + ' ' + (y - h * .6) + ' L' + (x + w / 2 + 5) + ' ' + (y + 5) + ' Z' : R(x - w / 2 - 5, y - h - 5, w + 10, h + 10), { fill: o.frame || INK.umber, lift: 1.6 });
  if (o.dark) { p.cut(arch, { fill: '#1c1624', lift: 0, edge: .3 }); return; }
  p.lit(arch, { c: o.c || '#ffb950', i: o.i, halo: o.halo, bars: o.bars === 0 ? null : ['M' + x + ' ' + (y - h) + ' L' + x + ' ' + y, 'M' + (x - w / 2) + ' ' + (y - h * .52) + ' L' + (x + w / 2) + ' ' + (y - h * .52)], bw: Math.max(1.6, w * .09) });
}

/* ---------- house: crooked, two storeys, the upper one jutting out ---------- */
function house(p, o) {
  o = o || {};
  var w = o.w || 130, h = o.h || 120, rh = o.roof || 90, wall = o.wall || INK.bone, tim = o.timber || INK.umber, r = p.s.r, q = p.skew(o.lean || 0), split = o.floors === 1 ? 0 : h * .5;
  if (o.chimney !== false) {
    var cx = (o.chimney || .22) * w; q.at(cx, -h - rh * .55, 1, -(o.lean || 0) * 40).cut('M-10 26 L-9 -44 L-13 -45 L-13 -54 L13 -53 L13 -44 L9 -43 L10 26 Z', { fill: mix(INK.brick, INK.plum, .35), lift: 3 });
  }
  function storey(y0, y1, ww, jut) {
    q.cut('M' + (-ww / 2) + ' ' + (-y0) + ' L' + (-ww / 2 - jut) + ' ' + (-y1) + ' L' + (ww / 2 + jut) + ' ' + (-y1 - 2) + ' L' + (ww / 2) + ' ' + (-y0) + ' Z', { fill: wall, lift: 3, to: mix(wall, INK.plum, .4) });
    q.hatch('M' + (ww * .12) + ' ' + (-y0) + ' L' + (ww * .12) + ' ' + (-y1) + ' L' + (ww / 2 + jut) + ' ' + (-y1) + ' L' + (ww / 2) + ' ' + (-y0) + ' Z', { a: 62, gap: 5, w: 1.3, k: .32 });
  }
  function beam(x0, y0, x1, y1, t) {
    var a = Math.atan2(y1 - y0, x1 - x0), nx = -Math.sin(a) * t / 2, ny = Math.cos(a) * t / 2;
    q.cut(poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]), { fill: mix(tim, '#000', r() * .15), lift: 1.4 });
  }
  if (split) {
    storey(0, split, w * .88, 0); storey(split - 4, h, w, 2);
    beam(-w / 2 - 5, -split, w / 2 + 5, -split - 1, 8);
    for (var i = 0; i < 6; i++) q.cut(R(-w * .42 + i * w * .165, -split + 3, 6, 7), { fill: tim, lift: 1.5 });
    beam(-w / 2 + 2, -split, -w / 2 + 1, -h, 7); beam(w / 2 - 2, -split, w / 2 - 1, -h, 7);
    if (o.braces !== false) { beam(-w / 2 + 6, -split - 6, -w * .24, -h + 2, 5); beam(w / 2 - 6, -split - 6, w * .24, -h + 2, 5); }
  } else { storey(0, h, w * .94, 1); beam(-w * .46, 0, -w * .47, -h, 7); beam(w * .46, 0, w * .47, -h, 7); }
  if (o.gable) {                          /* roof seen end-on */
    var bend = o.bend || 0;
    q.cut('M' + (-w / 2 - 2) + ' ' + (-h + 3) + ' Q' + (-w * .16) + ' ' + (-h - rh * .42) + ' ' + bend + ' ' + (-h - rh) + ' Q' + (w * .2) + ' ' + (-h - rh * .4) + ' ' + (w / 2 + 2) + ' ' + (-h + 3) + ' Z', { fill: wall, lift: 2.5, to: mix(wall, INK.plum, .5) });
    beam(0, -h, bend * .4, -h - rh * .55, 6); beam(-w * .27, -h - rh * .24, w * .27, -h - rh * .26, 6); beam(-w / 2 - 4, -h, w / 2 + 4, -h - 1, 7);
    if (o.attic !== false) pane(q, bend * .12, -h - rh * .34, w * .13, w * .17, { arch: 1, i: .9 });
    [[-1, INK.brick], [1, INK.brick]].forEach(function (s) {
      var k = s[0], x = w / 2 + 14;
      q.cut('M' + (k * x) + ' ' + (-h + 12) + ' Q' + (k * w * .2 + bend * .2) + ' ' + (-h - rh * .42) + ' ' + (bend + k * -3) + ' ' + (-h - rh - 15) + ' L' + (bend - k * 1) + ' ' + (-h - rh + 4) + ' Q' + (k * w * .15) + ' ' + (-h - rh * .3) + ' ' + (k * (x - 15)) + ' ' + (-h + 14) + ' Z', { fill: o.tiles || INK.brick, lift: 4 });
    });
  } else roof(q.at(0, -h + 6), { w: w + 34, h: rh, fill: o.tiles || INK.brick, top: o.top, shift: o.shift, sag: o.sag, tile: o.tile });
  (o.windows || [[-.24, .62], [.24, .62]]).forEach(function (v) { pane(q, v[0] * w, -h * v[1], v[2] || w * .17, v[3] || w * .2, { i: v[4], dark: v[5] }); });
  if (o.door !== null) { var dx = (o.door || 0) * w, dh = Math.min(h * .4, 52); q.cut('M' + (dx - 14) + ' 0 L' + (dx - 14) + ' ' + (-dh * .7) + ' Q' + (dx - 13) + ' ' + (-dh) + ' ' + dx + ' ' + (-dh - 2) + ' Q' + (dx + 13) + ' ' + (-dh) + ' ' + (dx + 14) + ' ' + (-dh * .7) + ' L' + (dx + 14) + ' 0 Z', { fill: o.doorFill || INK.petrol, lift: 1.5 }); q.pin(dx + 8, -dh * .42, 1.8); }
}

/* ---------- trees ---------- */
function tree(p, o) {
  o = o || {}; var r = p.s.r, h = o.h || 150, c = o.fill || INK.bottle, i;
  if (o.kind === 'poplar') {
    p.cut('M-5 2 L-3 ' + (-h * .3) + ' L3 ' + (-h * .3) + ' L6 2 Z', { fill: INK.umber, lift: 2 });
    for (i = 0; i < 2; i++) {
      var w = h * (.16 - i * .05), pts = [], n = Math.round(h / 8), y, k, u, x;
      for (k = 0; k <= n; k++) { u = k / n; y = -h * .1 - h * .9 * u - i * h * .02; x = Math.pow(Math.sin(Math.PI * Math.pow(1 - u, .75)), .8) * w; pts.push([x * (.92 + r() * .16) + (i ? -h * .015 : 0), y + r() * 3], [x * (.8 + r() * .08), y - h / n * .3]); }
      for (k = n; k >= 0; k--) { u = k / n; y = -h * .1 - h * .9 * u - i * h * .02; x = -Math.pow(Math.sin(Math.PI * Math.pow(1 - u, .75)), .8) * w; pts.push([x * (.8 + r() * .08), y - h / n * .3], [x * (.92 + r() * .16) + (i ? -h * .015 : 0), y + r() * 3]); }
      p.cut(poly(pts), { fill: mix(c, i ? '#e6d27a' : '#101a24', .16), lift: 3 });
    }
    return;
  }
  /* trunk and forks */
  p.cut('M-10 3 Q-5 ' + (-h * .2) + ' -6 ' + (-h * .42) + ' L' + (-h * .16) + ' ' + (-h * .62) + ' L' + (-h * .13) + ' ' + (-h * .64) + ' L0 ' + (-h * .5) + ' L' + (h * .13) + ' ' + (-h * .68) + ' L' + (h * .16) + ' ' + (-h * .65) + ' L6 ' + (-h * .4) + ' Q5 ' + (-h * .2) + ' 12 3 Z', { fill: o.trunk || INK.umber, lift: 2.5 });
  p.hatch('M0 3 L0 ' + (-h * .45) + ' L8 ' + (-h * .45) + ' L12 3 Z', { a: 80, gap: 4, w: 1.4, k: .5 });
  if (o.kind === 'bare') { [[-.16, -.62, -.24, -.8], [-.1, -.56, -.05, -.84], [.13, -.66, .24, -.82], [.1, -.62, .08, -.9]].forEach(function (b) { p.cut('M' + b[0] * h + ' ' + (b[1] * h + 4) + ' L' + b[2] * h + ' ' + b[3] * h + ' L' + (b[0] * h + 6) + ' ' + b[1] * h + ' Z', { fill: o.trunk || INK.umber, lift: 1.5 }); }); return; }
  var cl = [[-.17, -.62, .2], [.18, -.64, .2], [0, -.78, .24], [-.05, -.56, .16]];
  cl.forEach(function (q, j) {
    p.cut(leafy(r, q[0] * h, q[1] * h, q[2] * h, q[2] * h * .86, h * .035, h * .05), { fill: mix(c, j > 1 ? '#e8d487' : '#14202a', .06 + j * .05), lift: 4 });
    for (i = 0; i < 9; i++) { var a = r() * 6.3, l = r() * .7 * q[2] * h; p.at(q[0] * h + Math.cos(a) * l, q[1] * h + Math.sin(a) * l * .8, h / 150, r() * 80 - 40).ink('M-5 0 Q0 5 5 0', { w: 1.6, a: .4 }); }
  });
}

/* ---------- hills: two or three sheets stacked like contours ---------- */
function hill(p, o) {
  var pts = o.pts, base = o.base, c = o.fill, x0 = pts[0][0], x1 = pts[pts.length - 1][0], i, k;
  p.cut(smooth(pts, ' L' + x1 + ' ' + base + ' L' + x0 + ' ' + base + ' Z'), { fill: c, to: o.to, lift: 0, curl: .05, facet: 17, jit: .9 });
  for (i = 1; i <= (o.sheets || 2); i++) {
    k = i * (o.step || 26);
    var q = pts.map(function (v, j) { return [v[0], v[1] + k * (1 + .5 * Math.sin(j * 1.7 + i * 2)) + 4]; });
    p.cut(smooth(q, ' L' + x1 + ' ' + base + ' L' + x0 + ' ' + base + ' Z'), { fill: mix(c, o.low || '#1a1428', i * .16), lift: 5, curl: .04, facet: 17, jit: .9 });
  }
}
function hedge(p, x0, y0, x1, y1, o) {
  o = o || {}; var r = p.s.r, n = Math.round(Math.hypot(x1 - x0, y1 - y0) / (o.step || 9)), a = [], i, t;
  for (i = 0; i <= n; i++) { t = i / n; a.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - (o.h || 9) * (.6 + r() * .6)], [x0 + (x1 - x0) * (t + .4 / n), y0 + (y1 - y0) * t - (o.h || 9) * .45]); }
  a.push([x1, y1 + 3], [x0, y0 + 3]); p.cut(poly(a), { fill: o.fill || INK.bottle, lift: 2, edge: o.edge });
}

/* ---------- arms ---------- */
function limb(p, x, y, a, b, l, w, c, hand, o) {
  o = o || {}; var q = p.at(x, y, 1, a), t = l * .52, f = l * .5;
  function low() {
    var e = q.at(0, t, 1, b);
    if (o.hold) o.hold(e.at(0, f + 5));
    e.cut('M-5 ' + (f - 4) + ' Q-8 ' + (f + 8) + ' -3 ' + (f + 13) + ' Q3 ' + (f + 16) + ' 6 ' + (f + 9) + ' L9 ' + (f + 2) + ' L5 ' + (f + 1) + ' L5 ' + (f - 4) + ' Z', { fill: hand, lift: 1.5 });
    e.cut('M' + (-w * .46) + ' -5 Q0 ' + (-w * .6) + ' ' + (w * .46) + ' -5 L' + (w * .56) + ' ' + f + ' L' + (-w * .56) + ' ' + f + ' Z', { fill: mix(c, '#fff', .05), lift: 2 });
    if (o.cuff) e.cut(R(-w * .66, f - 6, w * 1.32, 8), { fill: o.cuff, lift: 1.5 });
  }
  if (o.under) low();
  q.cut('M' + (-w * .5) + ' -4 Q0 ' + (-w * .8) + ' ' + (w * .5) + ' -4 L' + (w * .48) + ' ' + (t + 4) + ' Q0 ' + (t + w * .6) + ' ' + (-w * .48) + ' ' + (t + 4) + ' Z', { fill: c, lift: 2.5 });
  if (!o.under) low();
  q.pin(0, 0, 2.6); q.at(0, t).pin(0, 0, 2.2);
}

/* ---------- head: look is -1 (left) to 1 (right) ---------- */
function head(p, o) {
  var L = o.look === undefined ? -.6 : o.look, sk = o.skin || '#e8b48a', hair = o.hair || INK.umber, dk = mix(sk, INK.plum, .4), s = L < 0 ? -1 : 1;
  var hat = o.hat || 'none', H = {};
  /* behind */
  if (o.hairKind === 'long') p.cut('M-21 -30 Q-27 0 -22 20 L-10 16 L10 16 L23 19 Q27 -4 20 -32 Z', { fill: hair, lift: 2 });
  if (o.hairKind === 'bun') p.cut(E(-s * 17, -34, 11), { fill: hair, lift: 2 });
  if (o.hairKind === 'wild') p.cut(leafy(p.s.r, 0, -22, 29, 27, 7, 9), { fill: hair, lift: 2 });
  p.cut('M-7 -4 L-8 14 L8 14 L7 -4 Z', { fill: dk, lift: 1 });
  p.cut(E(-s * 17, -19, 5, 7), { fill: mix(sk, INK.plum, .2), lift: 1 });
  p.cut('M-18 -34 Q-19 -46 0 -47 Q19 -46 18 -34 Q19 -14 ' + (9 + L * 3) + ' -2 Q' + (L * 6) + ' 5 ' + (-9 + L * 3) + ' -2 Q-19 -14 -18 -34 Z', { fill: sk, lift: 2.2 });
  p.hatch('M' + (-s * 4) + ' -46 L' + (-s * 20) + ' -46 L' + (-s * 20) + ' 2 L' + (-s * 6) + ' 2 Z', { a: 55, gap: 3.4, w: .8, k: .16, till: .2, fade: 'out' });
  var f = L * 7;                          /* where the face sits */
  p.s.g.save();
  p.cut(E(f - 9, -14, 4.5, 3.6), { fill: '#d2604a', lift: 0, edge: 0, alpha: .5, grain: .4 }); p.cut(E(f + 9, -14, 4.5, 3.6), { fill: '#d2604a', lift: 0, edge: 0, alpha: .5, grain: .4 });
  p.s.g.restore();
  p.cut(E(f - 7.5 + L, -25, 2.1, o.wide ? 3.3 : 2.6), { fill: INK.line, lift: 0, edge: 0, grain: 0 }); p.cut(E(f + 7.5 + L, -25, 2.1, o.wide ? 3.3 : 2.6), { fill: INK.line, lift: 0, edge: 0, grain: 0 });
  var br = o.brow === undefined ? 2 : o.brow;
  p.ink('M' + (f - 12 + L) + ' ' + (-31 - br * .3) + ' Q' + (f - 8 + L) + ' ' + (-34 - br) + ' ' + (f - 3 + L) + ' ' + (-31.5) , { w: 2.4, even: 1, c: mix(hair, '#1a0f1c', .5) });
  p.ink('M' + (f + 3 + L) + ' ' + (-31.5) + ' Q' + (f + 8 + L) + ' ' + (-34 - br) + ' ' + (f + 12 + L) + ' ' + (-31 - br * .3), { w: 2.4, even: 1, c: mix(hair, '#1a0f1c', .5) });
  var m = o.mouth || 'flat';
  if (m === 'open') p.cut(E(f + L, -6.5, 4, 3.6), { fill: '#4b1220', lift: 0, edge: 0, grain: 0 });
  else p.ink(m === 'smile' ? 'M' + (f - 6 + L) + ' -9 Q' + (f + L) + ' -3.5 ' + (f + 6 + L) + ' -9' : 'M' + (f - 5 + L) + ' -7 L' + (f + 5 + L) + ' -7.6', { w: 2, c: '#5a1a1e' });
  /* nose: a folded wedge, its own little piece */
  p.cut('M' + (f - 1) + ' -26 L' + (f + s * (o.nose || 9)) + ' -15 Q' + (f + s * 6) + ' -11.5 ' + (f - s * 2.5) + ' -13 Z', { fill: mix(sk, '#d2604a', .22), lift: 2.4 });
  if (o.tache) p.cut('M' + f + ' -11 Q' + (f - 8) + ' -15 ' + (f - 17) + ' -7 Q' + (f - 15) + ' -11 ' + (f - 18) + ' -15 Q' + (f - 8) + ' -17 ' + f + ' -13.5 Q' + (f + 8) + ' -17 ' + (f + 18) + ' -15 Q' + (f + 15) + ' -11 ' + (f + 17) + ' -7 Q' + (f + 8) + ' -15 ' + f + ' -11 Z', { fill: o.tache, lift: 1.8 });
  if (o.beard) p.cut('M-18 -20 L-14 -8 L' + (f - 7) + ' -10 L' + (f + 7) + ' -10 L14 -8 L18 -20 L17 0 L11 8 L7 14 L2 24 L-3 15 L-9 10 L-15 2 Z', { fill: o.beard, lift: 2 });
  /* fringe */
  if (o.hairKind && o.hairKind !== 'none') p.cut('M-20 -24 Q-22 -50 0 -51 Q22 -50 20 -24 L15 -34 L9 -36 L2 -39 L' + (-6) + ' -36 L-13 -36 Z', { fill: hair, lift: 1.8 });
  hats[hat] && hats[hat](p, o, s);
}
var hats = {
  none: null,
  top: function (p, o, s) { var c = o.hatFill || INK.petrol; p.cut('M-17 -40 L-20 -92 Q0 -98 21 -91 L17 -40 Z', { fill: c, lift: 2.5 }); p.hatch('M4 -40 L6 -95 L21 -91 L17 -40 Z', { a: 84, gap: 4, w: 1.4, k: .5 }); p.cut('M-18 -44 L-19 -55 L19 -55 L18 -44 Z', { fill: o.band || INK.gamboge, lift: 1.2 }); p.cut('M-31 -41 Q0 -50 31 -41 Q34 -35 28 -35 Q0 -42 -28 -35 Q-34 -35 -31 -41 Z', { fill: c, lift: 3 }); },
  scarf: function (p, o) { var c = o.hatFill || INK.persimmon; p.cut('M-21 -20 Q-26 -52 0 -54 Q26 -52 21 -20 Q23 -8 13 0 L15 -26 Q8 -41 0 -41 Q-8 -41 -15 -26 L-13 0 Q-23 -8 -21 -20 Z', { fill: c, lift: 2.5 }); p.cut('M-6 -1 L-13 13 L-3 8 L0 3 L5 9 L14 12 L6 -1 Z', { fill: c, lift: 2 }); [[-14, -40], [0, -47], [13, -41], [-18, -26], [18, -27]].forEach(function (q) { p.cut(E(q[0], q[1], 2.2), { fill: INK.cream, lift: 0, edge: 0 }); }); },
  cap: function (p, o, s) { var c = o.hatFill || INK.oak; p.cut('M-22 -34 Q-24 -56 2 -56 Q24 -55 22 -34 Q0 -42 -22 -34 Z', { fill: c, lift: 2.5 }); p.cut('M' + (s * -4) + ' -40 Q' + (s * 20) + ' -44 ' + (s * 33) + ' -31 Q' + (s * 18) + ' -34 ' + (s * -4) + ' -35 Z', { fill: mix(c, '#000', .2), lift: 2.5 }); },
  bowler: function (p, o) { var c = o.hatFill || INK.umber; p.cut('M-18 -38 Q-20 -64 0 -65 Q20 -64 18 -38 Z', { fill: c, lift: 2.5 }); p.cut('M-18 -41 L-18.5 -48 L18.5 -48 L18 -41 Z', { fill: o.band || INK.madder, lift: 1 }); p.cut('M-28 -42 Q0 -48 28 -42 Q30 -35 25 -36 Q0 -41 -25 -36 Q-30 -35 -28 -42 Z', { fill: c, lift: 3 }); },
  feather: function (p, o, s) {
    var c = o.hatFill || INK.madder;
    p.cut('M' + (s * -8) + ' -50 C' + (s * -26) + ' -66 ' + (s * -52) + ' -72 ' + (s * -64) + ' -52 L' + (s * -54) + ' -56 L' + (s * -56) + ' -46 L' + (s * -45) + ' -52 L' + (s * -45) + ' -42 L' + (s * -34) + ' -49 L' + (s * -32) + ' -40 L' + (s * -22) + ' -46 Z', { fill: INK.cream, lift: 3 });
    p.ink('M' + (s * -10) + ' -48 C' + (s * -26) + ' -62 ' + (s * -48) + ' -66 ' + (s * -60) + ' -54', { w: 1.6, a: .6 });
    p.cut('M-34 -39 Q-30 -46 -18 -45 Q-16 -62 2 -61 Q18 -61 18 -45 Q34 -48 38 -56 Q42 -36 16 -34 Q-16 -32 -34 -39 Z', { fill: c, lift: 3 });
    p.cut('M-18 -44 L-17 -50 L18 -50 L18 -44 Z', { fill: INK.gamboge, lift: 1 });
  },
  kerchief: function (p, o) { var c = o.hatFill || INK.sage; p.cut('M-20 -33 Q-22 -54 0 -55 Q22 -54 20 -33 Q0 -41 -20 -33 Z', { fill: c, lift: 2.5 }); p.cut('M18 -40 L32 -48 L30 -38 L36 -30 L20 -34 Z', { fill: c, lift: 2 }); },
  helm: function (p, o) { p.cut('M-23 -30 Q-26 -58 0 -60 Q26 -58 23 -30 L31 -26 L-31 -26 Z', { fill: o.hatFill || INK.slate, lift: 3 }); p.pin(-14, -34, 2); p.pin(0, -37, 2); p.pin(14, -34, 2); }
};

/* ---------- person: bell coat, jointed arms, head ----------
   o: coat, trim, girth, h, skirt, apron, collar, cape, look, hat..., l:[a,b] and r:[a,b] arm angles, holdL/holdR */
function person(p, o) {
  o = o || {}; var G = o.girth || 1, c = o.coat || INK.petrol, trim = o.trim || mix(c, '#000', .35), leg = o.legs || INK.umber, sh = -(o.h || 132), hem = o.hem || -26, sw = 19 * G, hw = (o.flare || 37) * G, L = o.look === undefined ? -.6 : o.look, s = L < 0 ? -1 : 1;
  if (o.rod !== false) p.cut(R(-2.4, -20, 4.8, o.rod || 46), { fill: '#b98a4e', lift: 2, facet: 40 });
  if (o.cape) p.cut('M' + (-sw + 3) + ' ' + (sh + 4) + ' Q' + (-s * 10 - hw * 1.1) + ' ' + (sh * .5) + ' ' + (-s * 26 - hw * 1.1) + ' ' + (hem + 12) + ' L' + (-s * 12 - hw * .5) + ' ' + (hem + 4) + ' L' + (-s * 6) + ' ' + (hem + 14) + ' L' + (-s * 12 + hw * .7) + ' ' + (hem + 5) + ' L' + (hw * 1.05 - s * 16) + ' ' + (hem + 11) + ' Q' + (hw * .8) + ' ' + (sh * .5) + ' ' + (sw - 3) + ' ' + (sh + 4) + ' Z', { fill: o.cape, lift: 3, to: mix(o.cape, INK.plum, .5) });
  /* boots */
  [-1, 1].forEach(function (k) { var x = k * hw * .36; p.cut('M' + (x - 6) + ' ' + (hem - 8) + ' L' + (x - 6) + ' -9 L' + (x - 7 + (s < 0 ? -9 : 0)) + ' -4 L' + (x - 7 + (s < 0 ? -9 : 0)) + ' 0 L' + (x + 7 + (s > 0 ? 9 : 0)) + ' 0 L' + (x + 7 + (s > 0 ? 9 : 0)) + ' -4 L' + (x + 6) + ' -9 L' + (x + 6) + ' ' + (hem - 8) + ' Z', { fill: leg, lift: 1.5 }); });
  if (o.back !== undefined || o.l) limb(p, -sw + 4, sh + 13, o.l ? o.l[0] : 14, o.l ? o.l[1] : -8, o.arm || 66, 13 * Math.sqrt(G), mix(c, '#000', .12), o.skin || '#e8b48a', { hold: o.holdL, cuff: o.cuff, under: o.underL });
  var bow = 6 * (G - 1) * 10;
  p.cut('M' + (-sw) + ' ' + (sh + 7) + ' Q' + (-sw * .4) + ' ' + (sh - 3) + ' 0 ' + (sh - 3) + ' Q' + (sw * .4) + ' ' + (sh - 3) + ' ' + sw + ' ' + (sh + 7) + ' C' + (sw + 3 + bow) + ' ' + (sh * .7) + ' ' + (hw * .74 + bow * .6) + ' ' + (sh * .42) + ' ' + hw + ' ' + hem + ' Q' + (hw * .5) + ' ' + (hem + 5) + ' 0 ' + (hem + 3) + ' Q' + (-hw * .5) + ' ' + (hem + 6) + ' ' + (-hw) + ' ' + hem + ' C' + (-hw * .74 - bow * .6) + ' ' + (sh * .42) + ' ' + (-sw - 3 - bow) + ' ' + (sh * .7) + ' ' + (-sw) + ' ' + (sh + 7) + ' Z', { fill: c, lift: 3, to: o.to || mix(c, INK.plum, .35) });
  p.hatch('M' + (-s * sw * .2) + ' ' + sh + ' L' + (-s * hw * .35) + ' ' + hem + ' L' + (-s * hw) + ' ' + hem + ' L' + (-s * (sw + bow)) + ' ' + sh + ' Z', { a: s < 0 ? 98 : 82, gap: 5, w: 1.5, k: .42 });
  if (o.apron) { p.cut('M' + (-sw * .7) + ' ' + (sh * .66) + ' L' + (-hw * .62) + ' ' + (hem - 6) + ' Q0 ' + (hem + 1) + ' ' + (hw * .62) + ' ' + (hem - 6) + ' L' + (sw * .7) + ' ' + (sh * .66) + ' Z', { fill: o.apron, lift: 2 }); p.ink('M' + (-hw * .2) + ' ' + (sh * .55) + ' Q' + (-hw * .26) + ' ' + (sh * .4) + ' ' + (-hw * .28) + ' ' + (hem - 10), { a: .4 }); p.ink('M' + (hw * .18) + ' ' + (sh * .56) + ' Q' + (hw * .22) + ' ' + (sh * .4) + ' ' + (hw * .3) + ' ' + (hem - 12), { a: .4 }); }
  if (o.buttons) for (var i = 0; i < o.buttons; i++) p.pin(L * 3, sh + 22 + i * 15, 2.1);
  if (o.hemTrim) p.cut('M' + (-hw - 1) + ' ' + (hem - 9) + ' Q0 ' + (hem - 4) + ' ' + (hw + 1) + ' ' + (hem - 9) + ' L' + (hw + 2) + ' ' + (hem + 1) + ' Q0 ' + (hem + 6) + ' ' + (-hw - 2) + ' ' + (hem + 1) + ' Z', { fill: o.hemTrim, lift: 1.5 });
  if (o.belt) p.cut('M' + (-sw - 4 - bow) + ' ' + (sh * .6) + ' Q0 ' + (sh * .56) + ' ' + (sw + 4 + bow) + ' ' + (sh * .6) + ' L' + (sw + 6 + bow) + ' ' + (sh * .53) + ' Q0 ' + (sh * .5) + ' ' + (-sw - 6 - bow) + ' ' + (sh * .53) + ' Z', { fill: o.belt, lift: 1.5 });
  if (o.ruff) { var r = p.s.r, q = [], n = 15; for (i = 0; i < n * 2; i++) { var a = i / (n * 2) * P.TAU; q.push([Math.cos(a) * (i % 2 ? 17 : 26), sh + 1 + Math.sin(a) * (i % 2 ? 7 : 12)]); } p.cut(poly(q), { fill: o.ruff, lift: 3 }); }
  if (o.extra) o.extra(p, sh);
  head(p.at(L * 3, sh - 8, o.head || 1), o);
  if (o.collar) p.cut('M-14 ' + (sh - 4) + ' L0 ' + (sh + 12) + ' L14 ' + (sh - 4) + ' L20 ' + (sh + 8) + ' L4 ' + (sh + 20) + ' L0 ' + (sh + 13) + ' L-4 ' + (sh + 20) + ' L-20 ' + (sh + 8) + ' Z', { fill: o.collar, lift: 2 });
  if (o.r) limb(p, sw - 4, sh + 13, o.r[0], o.r[1], o.arm || 66, 13 * Math.sqrt(G), c, o.skin || '#e8b48a', { hold: o.holdR, cuff: o.cuff, under: o.underR });
}

/* ---------- goat, facing right. The head is a separate piece so it can chew. ---------- */
var goatHead = function (p, o) {
  o = o || {}; var c = o.fill || INK.bone, h = o.horn || '#8d7a5c', dk = mix(c, INK.plum, .35);
  /* far horn, far ear */
  p.cut('M10 -20 C10 -44 -2 -62 -26 -66 C-10 -56 0 -40 0 -18 Z', { fill: mix(h, '#000', .3), lift: 1.5 });
  p.cut('M2 -16 C-10 -26 -24 -24 -32 -14 C-22 -6 -8 -6 4 -8 Z', { fill: dk, lift: 1.5 });
  if (o.eat) o.eat(p.at(56, 16));
  /* lower jaw */
  p.cut('M16 8 C28 20 42 20 53 17 L56 10 L30 -2 Z', { fill: dk, lift: 1.5 });
  p.cut('M22 12 L25 30 L30 22 L33 42 L38 24 L43 32 L42 14 Z', { fill: mix(c, '#fff', .2), lift: 2 });
  /* skull */
  p.cut('M-10 6 C-14 -10 -6 -26 10 -27 C22 -27 30 -18 38 -9 C48 -2 58 3 60 8 C62 14 58 18 52 16 C42 14 34 13 26 13 C14 16 0 18 -10 6 Z', { fill: c, lift: 3 });
  p.hatch('M-14 -4 L20 8 L34 16 L-8 20 Z', { a: 25, gap: 4.5, w: 1.3, k: .45 });
  p.cut('M44 -4 C54 0 61 4 60.5 10 C60 16 56 17 51 15.5 C52 9 49 3 42 0 Z', { fill: mix(c, '#c4573a', .3), lift: .8 });
  p.ink('M53 6 Q56 5 57 8', { w: 2.4 }); p.ink('M58 14 Q46 12 38 15', { w: 1.8 });
  /* the eye: amber, with that sideways slot */
  p.cut(E(17, -10, 6.6, 5.6), { fill: '#f2c14b', lift: 1.2, edge: .6 });
  p.cut(R(12.6, -11.6, 9, 3.2), { fill: '#160b12', lift: 0, edge: 0, grain: 0 });
  p.cut('M8 -13 Q16 -20 26 -12 L25 -9.6 Q17 -14.5 9 -10 Z', { fill: dk, lift: 1.4 });
  /* near horn, ringed */
  p.cut('M14 -24 C16 -50 4 -72 -20 -80 C-2 -64 4 -44 2 -21 Z', { fill: h, lift: 3 });
  [[3, -30, 14, -33], [2, -40, 12.5, -44], [-1, -50, 8.5, -56], [-6, -60, 2, -66]].forEach(function (q) { p.ink('M' + q[0] + ' ' + q[1] + ' Q' + ((q[0] + q[2]) / 2) + ' ' + (q[1] + 2) + ' ' + q[2] + ' ' + q[3], { w: 2, a: .6 }); });
  /* near ear */
  p.cut('M2 -14 C-8 -20 -24 -14 -34 0 C-22 4 -6 2 4 -6 Z', { fill: c, lift: 3 });
  p.cut('M-4 -11 C-12 -13 -20 -8 -27 -1 C-19 0 -10 -2 -4 -11 Z', { fill: mix(c, '#c4573a', .45), lift: .5, edge: .3 });
  p.cut('M-4 -20 L4 -36 L8 -26 L14 -38 L18 -26 L26 -30 L22 -17 L10 -12 Z', { fill: mix(c, '#fff', .15), lift: 2 });
};
function goatBody(p, o) {
  o = o || {}; var c = o.fill || INK.bone, dk = mix(c, INK.plum, .42), hoof = '#2e1d22';
  function leg(d, x, f) { p.cut(d, { fill: f, lift: 2 }); p.cut('M' + (x - 7) + ' -9 L' + (x + 6) + ' -9 L' + (x + 8) + ' 0 L' + (x - 7) + ' 0 Z', { fill: hoof, lift: .8 }); }
  if (o.rod !== false) p.cut(R(-8, -40, 5, o.rod || 66), { fill: '#b98a4e', lift: 2, facet: 40 });
  leg('M-46 -72 C-48 -54 -36 -46 -33 -34 L-36 -20 L-37 -8 L-29 -8 L-26 -21 L-24 -35 C-22 -48 -20 -58 -22 -68 Z', -32, dk);
  leg('M10 -62 C10 -48 17 -38 18 -28 L17 -20 L20 -8 L28 -8 L27 -20 L28 -30 C30 -42 33 -50 32 -62 Z', 24.5, dk);
  p.cut('M-64 -86 L-76 -104 L-70 -101 L-72 -112 L-64 -104 L-58 -110 L-54 -90 Z', { fill: mix(c, '#fff', .2), lift: 2 });
  p.cut('M-67 -80 C-66 -98 -48 -99 -30 -95 C-10 -90 6 -92 20 -99 C30 -107 36 -118 42 -132 L66 -114 C64 -98 62 -84 56 -70 L58 -62 L48 -64 L47 -52 L38 -57 L33 -44 L25 -52 L17 -40 L9 -50 L0 -39 L-8 -49 L-17 -41 L-25 -51 L-33 -45 L-40 -54 C-54 -56 -66 -64 -67 -80 Z', { fill: c, lift: 3.5, to: mix(c, '#c98b5a', .35) });
  if (o.patch !== null) p.cut('M-44 -97 C-34 -100 -14 -94 -4 -92 C-2 -80 -10 -70 -22 -70 C-36 -68 -46 -80 -44 -97 Z', { fill: o.patch || '#a5623a', lift: 1 });
  p.hatch('M-67 -66 L56 -60 L47 -40 L-60 -40 Z', { a: 72, gap: 5, w: 1.3, k: .34 }); p.hatch('M34 -118 L44 -132 L60 -118 L56 -90 L40 -92 Z', { a: 60, gap: 5, w: 1.2, k: .3 });
  leg('M-67 -80 C-73 -62 -64 -48 -54 -38 L-57 -30 L-55 -19 L-57 -8 L-48 -8 L-46 -20 L-46 -31 L-42 -38 C-34 -46 -30 -60 -36 -76 C-46 -88 -60 -90 -67 -80 Z', -51, c);
  leg('M22 -72 C22 -54 29 -42 32 -32 L31 -21 L33 -8 L42 -8 L41 -21 L42 -33 C45 -44 53 -54 51 -72 C44 -82 30 -84 22 -72 Z', 38.5, c);
}
function goat(p, o) { o = o || {}; goatBody(p, o); goatHead(p.at(56, -124, 1, o.nod || 0), o); }

/* a page with something printed on it */
function sheetOfPaper(p, w, h, o) {
  o = o || {}; var i;
  p.cut('M0 0 L' + w + ' ' + (-h * .04) + ' L' + (w * 1.02) + ' ' + h * .97 + ' L' + (w * .02) + ' ' + h + ' Z', { fill: o.fill || '#f7e9c6', lift: 2.5 });
  if (o.word && p.s.g.font !== undefined) {
    var g = p.s.g, m = p.m; g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.fillStyle = '#6b1a18'; g.font = '900 ' + (o.size || 12) + 'px Besley, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.word, w / 2, h * .3, w * .88); g.restore();
  }
  for (i = 0; i < (o.lines || 3); i++) p.ink('M' + w * .16 + ' ' + (h * (.5 + i * .12)) + ' L' + w * (i === (o.lines || 3) - 1 ? .6 : .84) + ' ' + (h * (.5 + i * .12)), { w: Math.max(1, h * .03), a: .6, even: 1 });
}
function sword(p, l, o) {
  o = o || {}; l = l || 80;
  p.cut('M-5 -6 L-4 ' + (-l + 12) + ' L0 ' + (-l) + ' L5 ' + (-l + 11) + ' L5 -6 Z', { fill: o.fill || '#d6a663', lift: 2.5 });
  p.ink('M0 -8 L0 ' + (-l + 10), { w: 1.6, a: .5 }); p.ink('M-2.5 ' + (-l * .4) + ' L-1 ' + (-l * .62), { w: 1, a: .4 });
  p.cut('M-16 -9 L16 -8 L16 -2 L-16 -3 Z', { fill: INK.oak, lift: 2.5 }); p.cut('M-3.5 -4 L-3 14 L3 14 L4 -4 Z', { fill: INK.umber, lift: 1.5 }); p.cut(E(0, 16, 4.5), { fill: INK.oak, lift: 1.5 });
}
function squeezebox(p, o) {
  var i; for (i = 0; i < 6; i++) p.at(-20 + i * 8, 0).cut('M0 -17 L5 -19 L10 -17 L10 17 L5 19 L0 17 Z', { fill: i % 2 ? INK.madder : INK.cream, lift: 1.6 });
  p.cut('M-34 -20 L-18 -20 L-18 20 L-34 20 Z', { fill: INK.oak, lift: 3 }); p.cut('M26 -20 L42 -20 L42 20 L26 20 Z', { fill: INK.oak, lift: 3 });
  for (i = 0; i < 3; i++) { p.pin(-26, -11 + i * 11, 2.4); p.pin(34, -11 + i * 11, 2.4); }
}
function rope(p) { for (var i = 0; i < 4; i++) p.at(i * 1.5, i * 3.2, 1 - i * .02, i * 7 - 10).cut(E(0, 0, 25, 31) + ' ' + E(0, 0, 18, 24), { fill: mix('#c99e5e', '#6b4322', i * .1), lift: 2.2 }); p.cut('M-6 -34 L6 -34 L7 -14 L-7 -14 Z', { fill: '#a9793d', lift: 2 }); }

/* ---------- wheel, lantern, wagon ---------- */
function wheel(p, r, c, o) {
  o = o || {}; var i, n = o.spokes || 10, d = E(0, 0, r) + ' ' + E(0, 0, r * .8);
  for (i = 0; i < n; i++) p.at(0, 0, 1, i * 360 / n + 8).cut('M-2.6 0 L-2 ' + (-r * .86) + ' L2 ' + (-r * .86) + ' L2.6 0 Z', { fill: mix(c, '#fff', .1), lift: 1.2 });
  p.cut(d, { fill: c, lift: 3, facet: 9 }); p.cut(E(0, 0, r * .24), { fill: INK.gamboge, lift: 2 }); p.pin(0, 0, r * .1);
}
function lantern(p, s, o) {
  o = o || {}; p = p.at(0, 0, s || 1);
  p.ink('M0 -30 L0 -20', { w: 2, even: 1, atop: false }); p.cut('M-9 -14 L0 -23 L9 -14 Z', { fill: INK.umber, lift: 2, over: 1 }); p.cut('M-8 -14 L8 -14 L10 10 L-10 10 Z', { fill: INK.umber, lift: 1.5, over: 1 });
  p.lit('M-6 -11 L6 -11 L7.6 7 L-7.6 7 Z', { c: '#ffc860', halo: 0 }); p.bloom(0, 0, o.r || 90, '#ffb04e', o.a || .5, true);
}
function wagon(p, o) {
  o = o || {}; var i, body = o.body || INK.madder, W = o.word;
  /* underneath */
  wheel(p.at(-78, -32), 31, INK.umber); wheel(p.at(96, -32), 31, INK.umber);
  p.cut('M-132 -66 L138 -66 L134 -48 L-128 -48 Z', { fill: INK.umber, lift: 3 });
  /* shafts, for the goat, who has let itself out */
  p.cut('M128 -60 L214 -26 L228 -24 L227 -17 L212 -18 L126 -50 Z', { fill: INK.oak, lift: 3 });
  /* stovepipe */
  p.cut('M-86 -236 L-85 -282 L-91 -283 L-90 -292 L-66 -291 L-67 -282 L-72 -281 L-71 -236 Z', { fill: INK.slate, lift: 3 });
  /* body, wider at the top */
  p.cut('M-124 -64 L-140 -206 L146 -206 L130 -64 Z', { fill: body, lift: 4, to: mix(body, INK.plum, .4) });
  for (i = 0; i < 4; i++) { p.ink('M' + (-119 + i * 8) + ' -66 L' + (-134 + i * 8.4) + ' -204', { w: 1.6, a: .4, even: 1 }); p.ink('M' + (125 - i * 8) + ' -66 L' + (140 - i * 8.4) + ' -204', { w: 1.6, a: .4, even: 1 }); }
  /* the little stage in its side */
  p.cut('M-92 -74 L-98 -194 L104 -194 L98 -74 Z', { fill: INK.gamboge, lift: 2.5 });
  var op = 'M-82 -80 L-86 -158 Q-84 -184 3 -184 Q90 -184 92 -158 L88 -80 Z';
  p.cut(op, { fill: '#3a1a22', lift: 0 });
  p.lit(op, { c: '#f7a94a', c2: '#7a2a1c', halo: 1.6, i: .95, oy: .55 });
  /* scenery within the scenery */
  var g = p.s; g.late.push(function () {
    p.cut('M-84 -80 L-85 -104 Q-50 -122 -18 -106 Q20 -92 50 -110 Q76 -118 90 -104 L88 -80 Z', { fill: '#8a3a2a', lift: 2, over: 1 });
    p.cut(E(40, -142, 13), { fill: '#fff0c0', lift: 2, over: 1 });
    [-1, 1].forEach(function (k) { for (var j = 0; j < 4; j++) { var x = 3 + k * (88 - j * 9), y0 = -182 - j * 1; p.cut('M' + x + ' ' + y0 + ' L' + (x - k * 11) + ' ' + (y0 - 1) + ' Q' + (x - k * (13 - j * 1.5)) + ' -124 ' + (x - k * (1 - j)) + ' -108 Q' + (x - k * (8 - j * 2)) + ' -92 ' + (x - k * 8) + ' -80 L' + (x + k * 2) + ' -80 Z', { fill: mix(INK.cream, j % 2 ? '#b5382c' : '#e9b872', j % 2 ? .75 : .45), lift: 1.8, over: 1 }); } });
    var d = 'M-88 -188 L95 -188 L94 -170'; for (var j = 0; j < 8; j++) { var a = 94 - j * 22.6; d += ' Q' + (a - 11) + ' -152 ' + (a - 22.6) + ' -170'; } p.cut(d + ' Z', { fill: '#c23a2c', lift: 2.5, over: 1 });
  });
  /* folded-down board, its legs, the steps */
  p.cut('M-104 -76 L110 -76 L122 -62 L-116 -62 Z', { fill: INK.oak, lift: 4 }); p.cut('M-116 -62 L122 -62 L122 -54 L-116 -54 Z', { fill: mix(INK.oak, '#2a1020', .4), lift: 1 });
  for (i = 0; i < 9; i++) p.ink('M' + (-92 + i * 24) + ' -75 L' + (-103 + i * 26.4) + ' -63', { w: 1.3, a: .5 });
  [-104, 104].forEach(function (x) { p.cut(R(x, -56, 7, 56), { fill: INK.umber, lift: 2 }); });
  for (i = 0; i < 3; i++) p.cut('M' + (-30 - i * 3) + ' ' + (-54 + i * 18) + ' L' + (34 + i * 3) + ' ' + (-54 + i * 18) + ' L' + (36 + i * 3) + ' ' + (-40 + i * 18) + ' L' + (-32 - i * 3) + ' ' + (-40 + i * 18) + ' Z', { fill: mix(INK.oak, i % 2 ? '#fff' : '#2a1020', .12), lift: 2.5 });
  /* roof: bowed, scalloped, with a name board */
  p.cut('M-158 -202 Q-150 -262 3 -266 Q156 -262 164 -202 Q3 -222 -158 -202 Z', { fill: o.roof || INK.petrol, lift: 5 });
  p.hatch('M20 -266 L20 -214 L164 -202 Q156 -262 20 -266 Z', { a: 96, gap: 7, w: 1.6, k: .4 });
  var sc = 'M-160 -203 Q3 -224 166 -203'; for (i = 0; i < 12; i++) { var u0 = 1 - i / 12, u1 = 1 - (i + 1) / 12, um = (u0 + u1) / 2; var fy = function (u) { return -203 - 40 * u * (1 - u) * 1.03; }; sc += ' Q' + (-160 + 326 * um) + ' ' + (fy(um) + 26) + ' ' + (-160 + 326 * u1) + ' ' + (fy(u1) + 5); }
  p.cut(sc + ' Z', { fill: INK.gamboge, lift: 3 });
  if (W) {
    p.cut('M-92 -262 Q3 -284 100 -262 L96 -232 Q3 -252 -88 -232 Z', { fill: INK.cream, lift: 4 });
    var x = p.s.g, m = p.m; x.save(); x.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); x.fillStyle = '#6b1a18'; x.font = '900 18px Besley, serif'; x.textAlign = 'center';
    var tw = x.measureText(W).width, f = Math.min(1, 160 / tw), px = -tw * f / 2; W.split('').forEach(function (ch) { var cw = x.measureText(ch).width * f, cx = px + cw / 2; x.save(); x.translate(4 + cx, -250 + cx * cx * .0022); x.rotate(cx * .0044); x.scale(f, 1); x.fillText(ch, 0, 0); x.restore(); px += cw; }); x.restore();
  }
  wheel(p.at(-92, -36), 36, INK.gamboge, { spokes: 12 }); wheel(p.at(100, -36), 36, INK.gamboge, { spokes: 12 });
  lantern(p.at(152, -168), 1.15, { r: 120, a: .55 });
}

/* ---------- small things ---------- */
function dragon(p, c) { p.cut('M0 0 C6 -3 10 -4 14 -9 C18 -20 30 -30 46 -32 C40 -26 40 -22 42 -16 C36 -18 32 -16 30 -10 C26 -10 22 -7 21 -2 C28 -2 34 -5 40 -4 L46 -9 L46 -3 L52 0 L43 3 C36 5 28 7 18 6 C8 8 -4 12 -14 8 C-22 5 -26 8 -34 14 L-32 7 L-40 6 C-30 0 -24 -2 -16 0 C-18 -8 -26 -10 -30 -8 C-30 -14 -36 -18 -42 -16 C-40 -22 -44 -28 -50 -30 C-32 -32 -16 -22 -10 -8 C-8 -3 -4 -1 0 0 Z', { fill: c || '#241428', lift: 0, edge: .4, over: 1 }); }
function reeds(p, w, h, c) { var r = p.s.r, n = Math.round(w / 9), i; for (i = 0; i < n; i++) { var x = -w / 2 + w * i / n + r() * 8, l = h * (.45 + r() * .6), b = (r() - .5) * h * .5, t = 3 + r() * 4; p.cut('M' + (x - t) + ' 6 Q' + (x + b * .2) + ' ' + (-l * .6) + ' ' + (x + b) + ' ' + (-l) + ' Q' + (x + t * .8 + b * .3) + ' ' + (-l * .5) + ' ' + (x + t) + ' 6 Z', { fill: mix(c || INK.bottle, r() < .5 ? '#0d1a20' : '#6d7c3c', r() * .35), lift: 3 }); if (r() < .2) p.cut(E(x + b * .96, -l + 2, 4, 13), { fill: INK.umber, lift: 2.5 }); } }
function fence(p, w, o) { var i, n = Math.round(w / 30), r = p.s.r; p.cut(R(-w / 2, -34, w, 6), { fill: INK.oak, lift: 2 }); p.cut(R(-w / 2, -17, w, 6), { fill: INK.oak, lift: 2 }); for (i = 0; i < n; i++) p.at(-w / 2 + 10 + i * w / n, 0, 1, (r() - .5) * 12).cut('M-5 4 L-5 -40 L0 -47 L5 -40 L5 4 Z', { fill: mix(INK.oak, '#000', r() * .25), lift: 2.5 }); }
function cottageRow(p, list) { list.forEach(function (h) { house(p.at(h.x, h.y || 0, h.s || 1), h); }); }

root.Scenery = { INK: INK, smooth: smooth, leafy: leafy, roof: roof, pane: pane, house: house, tree: tree, hill: hill, hedge: hedge, person: person, head: head, goat: goat, goatBody: goatBody, goatHead: goatHead, sheetOfPaper: sheetOfPaper, sword: sword, squeezebox: squeezebox, rope: rope, wheel: wheel, lantern: lantern, wagon: wagon, dragon: dragon, reeds: reeds, fence: fence, limb: limb };
})(window);
