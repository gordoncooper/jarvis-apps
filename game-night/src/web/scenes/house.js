/* house.js: the nine scenes of The House Is Full Tonight. The living are card. The dead are cut
   from tracing paper and drawn on in pencil: whatever stands behind them shows through. */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre, I = S.INK, mix = P.mix, rgba = P.rgba, E = P.Path.ellipse, R = P.Path.rect, poly = P.Path.poly;
var X0 = 90, W = 1360;
var WARM = '#ffc46e', PENCIL = '#5a3f4c';

/* ---------- tracing paper ---------- a pen that cuts the kit's own people out of it */
function Tracing(pen, o) { P.Pen.call(this, pen.s, pen.m); this.o = o || {}; }
Tracing.prototype = Object.create(P.Pen.prototype);
['at', 'skew', 'stretch'].forEach(function (f) {
  Tracing.prototype[f] = function () { return new Tracing(P.Pen.prototype[f].apply(this, arguments), this.o); };
});
Tracing.prototype.cut = function (d, o) {
  o = o || {}; if (o.grain === 0 && o.edge === 0) return dot(this, d, o.fill, .8);        /* eyes and mouths are drawn, not cut */
  if (o.edge === 0) return dot(this, d, o.fill, .3);
  var s = this.s, g = s.g, r = s.r, k = s.k, polys = P.snip(d, this.m, r, { k: k, facet: o.facet, jit: o.jit }), path = P.trace(polys), b = [1e9, 1e9, -1e9, -1e9];
  polys.forEach(function (q) { b[0] = Math.min(b[0], q.box[0]); b[1] = Math.min(b[1], q.box[1]); b[2] = Math.max(b[2], q.box[2]); b[3] = Math.max(b[3], q.box[3]); });
  var w = b[2] - b[0], h = b[3] - b[1], size = Math.max(w, h), a = this.o.a === undefined ? .4 : this.o.a, c = mix(this.o.paper || '#fff0d6', o.fill || '#ccc', this.o.tint === undefined ? .2 : this.o.tint), ew = Math.min(1.5, .5 + size / 160) * k, gr;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = rgba(c, a); g.fill(path, 'evenodd'); g.clip(path, 'evenodd');
  if (size > 16 * k) {                       /* it has been folded, and it holds the light along the fold */
    var t = .3 + r() * .4, x = b[0] + w * t, sl = (r() - .5) * h * .5;
    gr = g.createLinearGradient(x - w * .3, 0, x + w * .3, sl); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.49, 'rgba(255,255,255,' + a * .42 + ')'); gr.addColorStop(.51, 'rgba(120,90,100,' + a * .22 + ')'); gr.addColorStop(1, 'rgba(120,90,100,0)');
    g.fillStyle = gr; g.fillRect(b[0], b[1], w, h);
    g.globalCompositeOperation = 'source-atop'; g.globalAlpha = .16; g.fillStyle = g.createPattern(P.grain(), 'repeat'); g.fillRect(b[0], b[1], w, h); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  g.lineJoin = 'round'; g.lineWidth = ew * 2.6; g.strokeStyle = 'rgba(255,250,236,' + Math.min(.85, a * 1.5) + ')'; g.stroke(path);
  g.lineWidth = ew * .9; g.strokeStyle = rgba(PENCIL, .45); g.stroke(path);
  g.restore(); return { path: path, polys: polys, box: b };
};
Tracing.prototype.ink = function (d, o) { o = o || {}; P.Pen.prototype.ink.call(this, d, { w: (o.w || 1.6) * .9, even: 1, c: o.c && o.c !== '#1a0f1c' ? mix(o.c, PENCIL, .5) : PENCIL, a: Math.min(.8, (o.a || .8)), atop: false, jit: o.jit }); };
Tracing.prototype.hatch = function (d, o) { var q = {}, i; for (i in o) q[i] = o[i]; q.c = PENCIL; q.k = (o.k || .5) * .55; P.Pen.prototype.hatch.call(this, d, q); };
Tracing.prototype.pin = function (x, y, r) { this.ink(E(x, y, (r || 3) * .9), { w: 1.1, a: .7 }); };
function dot(p, d, c, a) { var g = p.s.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = rgba(c || PENCIL, a); g.fill(P.trace(P.snip(d, p.m, p.s.r, { k: p.s.k }))); g.restore(); }

/* ---------- light ---------- each place has lamps of its own; the footlights count for less */
function relight(on, o) {
  var rig = on.rig, was = rig.lamps, y = rig.y;
  if (o.sky) rig.sky = o.sky; else rig.sky = null;
  rig.lamps = function (z) {
    var out = was.call(rig, z).filter(function (l) { if (l.y === y) l.i *= o.candles === undefined ? 1 : o.candles; else if (l.c === '#fff0cf') l.i *= o.spot === undefined ? 1 : o.spot; return l.i > .01; });
    (o.lamps || []).forEach(function (l) { var near = 1 - Math.min(1, Math.abs(z - (l.z === undefined ? z : l.z)) / (l.reach || .6)); if (near > 0) out.push({ x: l.x, y: l.y, r: l.r, sx: l.sx, sy: l.sy, c: l.c || WARM, i: l.i * near }); });
    return out;
  };
  rig.ambient = function (z) { return mix(o.near || '#4a4568', o.back || '#6b6590', Math.max(0, Math.min(1, z))); };
}
var GHOSTLY = { ambient: '#d9ccba', back: null, foot: 'rgba(255,244,220,.3)', shadow: [{ x: 0, y: -2, b: 16, a: .34, c: '#ffe2ae' }] };

/* ---------- movement ---------- only ever transform and opacity, and only where it's wanted */
function move(s, frames, ms, o) {
  s.keep = true; o = o || {}; if (o.at) s.el.style.transformOrigin = ((o.at[0] - s.x + s.pad) / (s.w + s.pad * 2) * 100) + '% ' + ((o.at[1] - s.y + s.pad) / (s.h + s.pad * 2) * 100) + '%';
  if (!s.el.animate || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches)) return s;
  s.el.animate(frames, { duration: ms, iterations: Infinity, easing: o.ease || 'linear', direction: o.back ? 'alternate' : 'normal', delay: o.delay || 0 }); return s;
}

/* A flat's own shadow falls into its holes. Where light has to come through one, clear it. */
function punch(s, p, d) {
  var m = p.m;
  s.shade = function (raw, list) { P.Sheet.prototype.shade.call(s, raw, list); var g = s.g; g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.globalCompositeOperation = 'destination-out'; g.fill(new Path2D(d), 'evenodd'); g.restore(); };
}

/* ---------- things that turn up more than once ---------- */
/* Miss Fontaine's door. Origin: the middle of the threshold. The same door wherever it stands,
   and always the warmest thing there. gap: light round the edge. leaf only: o.leaf */
var DOOR = { w: 118, h: 232 }, LEAF = 'M-58.5 -231.5 L57 -230.5 L56.5 -5 L-59 -4 Z', GAP = R(-62.5, -235.5, 125, 236);
function door(p, o) {
  o = o || {}; var w = DOOR.w, h = DOOR.h, s = p.s;
  p.cut(R(-w / 2 - 20, -h - 21, w + 40, h + 21) + ' ' + GAP, { fill: '#7d4a2c', lift: 5 });
  p.cut(R(-w / 2 - 26, -h - 31, w + 52, 13), { fill: '#94592f', lift: 4 });
  s.late.push(function () { if (!o.through) glow(p); leaf(p); });
}
/* the light on the other side */
function glow(p) {
  var w = DOOR.w, h = DOOR.h, g = p.s.g, m = p.m;
  g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.fillStyle = '#ffd98c'; g.shadowColor = '#ffb04a'; g.shadowBlur = 26 * p.scale(); g.fillRect(-w / 2 - 4, -h - 4, w + 8, h + 7); g.fillRect(-w / 2 - 4, -h - 4, w + 8, h + 7); g.restore();
}
function leaf(p) {
  var w = DOOR.w, h = DOOR.h, i, c = '#c27a3e', g = p.s.g, m = p.m;
  p.cut(LEAF, { fill: c, lift: 0, curl: .1, jit: .3 });
  for (i = 0; i < 4; i++) p.cut(R(-w / 2 + 2 + i * (w - 4) / 4, -h + 2, (w - 4) / 4 - 1, h - 6), { fill: mix(c, i % 2 ? '#7a4020' : '#f0a860', .14), lift: 1.2, facet: 60 });
  [[-h + 14, 17], [-h * .47, 17], [-28, 19]].forEach(function (q) { p.cut(R(-w / 2 + 3, q[0], w - 6, q[1]), { fill: '#a9652f', lift: 2.4 }); p.pin(-w / 2 + 12, q[0] + q[1] / 2, 2); p.pin(w / 2 - 12, q[0] + q[1] / 2, 2); });
  g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.globalCompositeOperation = 'source-atop';
  var q = g.createRadialGradient(0, -h * .5, w * .2, 0, -h * .5, h * .68); q.addColorStop(0, 'rgba(60,18,20,.30)'); q.addColorStop(.7, 'rgba(60,18,20,.12)'); q.addColorStop(1, 'rgba(255,190,90,.10)'); g.fillStyle = q; g.fillRect(-w / 2, -h, w, h - 5); g.restore();
  star(p.at(0, -h * .73));
  p.cut(E(w / 2 - 15, -h * .4, 6.5), { fill: '#e8b04a', lift: 3 }); p.pin(w / 2 - 15, -h * .4, 3.4);
}
function star(p) {
  p.cut(P.Path.star(0, 0, 25, .43), { fill: '#d8dadc', lift: 4, jit: .4 });
  for (var i = 0; i < 5; i++) { var a = (-90 + i * 72) * Math.PI / 180; p.ink('M0 0 L' + Math.cos(a) * 22 + ' ' + Math.sin(a) * 22, { w: 1.2, a: .5, even: 1 }); }
  p.pin(0, 0, 2.6);
}
/* steps up to it: origin is the middle of the top edge */
function steps(p, w, n, rise, o) {
  o = o || {}; for (var i = n - 1; i >= 0; i--) {
    var a = w / 2 + i * (o.out || 20), y = i * rise;
    p.cut('M' + -a + ' ' + (y + 8) + ' L' + a + ' ' + (y + 8) + ' L' + (a + 3) + ' ' + (y + rise + 4) + ' L' + (-a - 3) + ' ' + (y + rise + 4) + ' Z', { fill: mix(o.fill || '#7a5238', '#1a0c18', .3), lift: 3 });
    p.cut('M' + (-a - 6) + ' ' + y + ' L' + (a + 6) + ' ' + y + ' L' + (a + 9) + ' ' + (y + 10) + ' L' + (-a - 9) + ' ' + (y + 10) + ' Z', { fill: o.fill || '#8d6040', lift: 3, ly: .8 });
    p.ink('M' + (-a * .8) + ' ' + (y + 4) + ' L' + a * .5 + ' ' + (y + 5), { w: 1, a: .35 });
  }
}
/* eleven of them, picked this morning. Drawn after the light, because nothing dulls them */
function sweetpeas(p) {
  var r = p.s.r, c = ['#d9468c', '#8a3fb0', '#f08cba', '#6a45c4', '#e4608f', '#b455c0', '#f4a6c6', '#7d3aa6', '#dd4f90', '#9a5ad2', '#ee7fae'];
  /* a card on a string, and another behind it, and another: as thick as a loaf */
  p.ink('M14 -42 Q24 -34 27 -26', { w: 1.6, even: 1, c: '#e9d9b4', a: 1, atop: false });
  for (var j = 7; j >= 0; j--) p.at(33 + j * 1.5, -14 - j * 1.1, 1, 9 + j * 1.2).cut(R(-13, -13, 26, 27), { fill: mix('#f6e8c8', '#8d7a6a', j ? .18 + (j % 2) * .14 : 0), lift: 1, over: 1, grain: .5 });
  p.at(33, -14, 1, 9).ink('M-7 -3 L7 -3 M-7 3 L4 3', { w: 1.4, even: 1, a: .6 });
  c.forEach(function (f, i) {
    var a = (-60 + i * 12 + (r() - .5) * 9) * Math.PI / 180, l = 50 + (i * 37 % 5) * 11, x = Math.sin(a) * l * .74, y = -34 - Math.cos(a) * l;
    p.ink('M0 -30 Q' + x * .25 + ' ' + (y * .7) + ' ' + x + ' ' + y, { w: 2.4, even: 1, c: i % 2 ? '#4f7d44' : '#6b9a50', a: 1, atop: false });
    if (i % 3 === 1) p.ink('M' + x * .55 + ' ' + y * .74 + ' C' + (x * .55 + 9) + ' ' + (y * .74 - 10) + ' ' + (x * .55 + 17) + ' ' + (y * .74 - 8) + ' ' + (x * .55 + 12) + ' ' + y * .7, { w: 1.4, even: 1, c: '#86b060', a: 1, atop: false });
    /* a ruffled banner, two wings folded in front of it, and the keel */
    var q = p.at(x, y, .8 + r() * .2, a * 34, i % 2 === 0), e = 'M0 6 C-8 6 -20 0 -20 -9 Q-21 -17 -14 -16 Q-12 -23 -6 -20 Q-1 -25 4 -20 Q11 -23 13 -16 Q20 -17 19 -9 C19 0 8 6 0 6 Z';
    q.cut(e, { fill: f, to: mix(f, '#ffffff', .25), lift: 2, over: 1 }); q.ink('M0 4 Q-6 -6 -12 -11', { w: 1, c: '#4a1040', a: .45 }); q.ink('M0 4 Q5 -8 10 -13', { w: 1, c: '#4a1040', a: .45 });
    q.cut('M1 9 C-10 8 -11 -5 -3 -8 C2 -9 3 -2 1 9 Z', { fill: mix(f, '#ffffff', .5), lift: 1.4 }); q.cut('M0 9 C10 8 11 -3 5 -7 C0 -6 -1 0 0 9 Z', { fill: mix(f, '#ffffff', .36), lift: 1.4 });
  });
  p.cut('M-17 -44 L-17 -4 Q-16 2 -9 2 L9 2 Q16 2 17 -4 L17 -44 Q0 -40 -17 -44 Z', { fill: '#9cc4bf', lift: 0, alpha: .5, over: 1, edge: 1.2, grain: .4 });
  p.cut('M-16 -14 Q0 -11 16 -14 L16 -4 Q15 1 9 1 L-9 1 Q-15 1 -16 -4 Z', { fill: '#4f8c90', lift: 0, alpha: .5, edge: .3 });
  p.ink('M-11 -37 L-11 -9', { w: 3, even: 1, c: '#ffffff', a: .7 }); p.cut('M-19 -49 L19 -49 L19 -42 L-19 -42 Z', { fill: '#b9c9c2', lift: 1.5, over: 1 });
}
function cup(p, c, roses) {
  p.cut(E(0, 1, 23, 4.5), { fill: mix(c, '#5a3a4a', .2), lift: 2, over: 1 }); p.cut('M12 -18 C28 -20 27 -3 10 -4 L11 -8 C19 -7 19 -15 12 -14 Z', { fill: c, lift: 1.5, over: 1 });
  p.cut('M-15 -21 L15 -21 Q15 0 6 0 L-6 0 Q-15 0 -15 -21 Z', { fill: c, lift: 2, over: 1 }); p.cut(E(0, -21, 15, 3), { fill: '#6b3a22', lift: 0, edge: .6 });
  if (roses) [[-7, -11], [4, -13], [-1, -6]].forEach(function (q) { p.cut(E(q[0], q[1], 3.4), { fill: '#d2405a', lift: .6, edge: .4 }); p.cut(E(q[0] + 3.4, q[1] + 2.6, 1.7), { fill: '#5f8a4c', lift: 0, edge: 0 }); });
}
function boards(on, y, fill, lo, o) { return on.sheet(.22, 41, 0, function (p, s) { T.floor(p, X0, X0 + W, y, 762, { grooves: (o && o.grooves) || 6, fill: fill }); if (o && o.more) o.more(p, s); }, lo || { back: null, shadow: null }, [X0, y - 20, W, 782 - y]); }

/* ---------- the audience ---------- busts, cut once each and printed as often as there are seats */
var HEADS = [
  { hat: 'top', hatFill: '#4a3a54', coat: '#5a4a62', tache: '#8a7a78', brow: 4 }, { bonnet: '#d98a86', coat: '#b06a78', hair: '#8a5a3a', mouth: 'smile' },
  { hat: 'bowler', hatFill: '#6a5040', coat: '#6f6248', mouth: 'smile', wide: 1 }, { bonnet: '#8fa3b8', coat: '#7a88a4', hair: '#c9b8a8', mouth: 'smile', spec: 1 },
  { tall: 1, coat: '#4f5a56', beard: '#b8aca0', brow: 5 }, { hairKind: 'bun', hair: '#9a6a4a', plume: '#c9a24e', coat: '#8f5a7a', pearls: 1, mouth: 'smile' },
  { hat: 'cap', hatFill: '#8a7450', coat: '#7a6a58', wide: 1, mouth: 'open' }, { bonnet: '#c9b26a', coat: '#94804a', hair: '#5a3a2a', wide: 1 }
], busts = null;
function stamp(w, h, seed, draw) { var s = new P.Sheet({ x: -w / 2, y: -h, w: w, h: h, pad: 8, seed: seed }); draw(s.pen, s); return s; }
function print(p, st, x, y, k, flip, a) { var g = p.s.g, m = p.m; g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.translate(x, y); g.scale(flip ? -k : k, k); if (a !== undefined) g.globalAlpha = a; g.drawImage(st.c, st.x - st.pad, st.y - st.pad, st.c.width / st.k, st.c.height / st.k); g.restore(); }
function bonnet(p, c, back) {
  if (back) { p.cut('M-30 -8 C-44 -34 -34 -66 0 -68 C34 -66 44 -34 30 -8 C24 4 -24 4 -30 -8 Z', { fill: c }); return; }
  p.cut('M-30 -10 C-42 -36 -32 -64 0 -66 C32 -64 42 -36 30 -10 L21 -14 C28 -36 20 -50 0 -51 C-20 -50 -28 -36 -21 -14 Z', { fill: c }); p.cut('M-7 4 L-22 -2 L-19 12 L-6 7 L0 16 L6 7 L19 12 L22 -2 L7 4 L0 1 Z', { fill: mix(c, '#fff', .3) });
  p.cut(E(-18, -58, 8, 7), { fill: '#e8a0a0' }); p.cut(E(-7, -65, 7, 6), { fill: '#f0c890' });
}
function headOf(q, o) {                      /* a head and whatever is on it */
  if (o.bonnet) bonnet(q, o.bonnet, true);
  if (o.plume) { q.cut('M10 -46 C14 -78 34 -88 46 -74 C38 -74 28 -66 20 -44 Z', { fill: o.plume }); q.cut('M4 -48 C2 -76 14 -92 28 -90 C20 -80 14 -66 14 -46 Z', { fill: mix(o.plume, '#fff', .3) }); }
  S.head(q, o);
  if (o.bonnet) bonnet(q, o.bonnet);
  if (o.tall) { q.cut('M-18 -40 L-23 -112 Q0 -118 24 -111 L18 -40 Z', { fill: '#4a4450' }); q.cut('M-18 -44 L-19 -56 L19 -56 L18 -44 Z', { fill: '#a07a5a' }); q.cut('M-33 -41 Q0 -51 33 -41 Q35 -34 28 -34 Q0 -42 -28 -34 Q-35 -34 -33 -41 Z', { fill: '#4a4450' }); }
  if (o.spec) { var f = (o.look || 0) * 7; q.ink(E(f - 8, -25, 6.5) + ' ' + E(f + 9, -25, 6.5), { w: 1.8, a: .9 }); }
}
function bust(p, o) {                        /* origin: the seat they're on */
  var q = new Tracing(p, { a: .4, tint: .3 }), c = o.coat;
  q.cut('M-37 0 C-42 -32 -36 -58 -14 -67 L14 -67 C36 -58 42 -32 37 0 Z', { fill: c });
  q.cut('M-13 -67 L0 -34 L13 -67 L6 -72 L-6 -72 Z', { fill: '#ffffff' }); q.ink('M-13 -66 L-17 -44 L-2 -26 M13 -66 L17 -44 L2 -26', { w: 1.7, a: .8 });
  if (o.pearls) for (var i = 0; i < 7; i++) q.cut(E(-12 + i * 4, -62 + Math.sin(i / 6 * Math.PI) * 9, 2.6), { fill: '#ffffff' });
  q.cut('M-36 -34 C-48 -14 -34 0 -8 -4 L-6 -14 C-22 -14 -28 -20 -25 -34 Z', { fill: mix(c, '#000', .15) }); q.cut('M36 -34 C48 -14 34 0 8 -4 L6 -14 C22 -14 28 -20 25 -34 Z', { fill: mix(c, '#000', .15) });
  if (o.book) { q.cut('M-20 -6 L-17 -30 L1 -27 L18 -32 L21 -8 L1 -3 Z', { fill: '#ffffff' }); q.ink('M1 -27 L1 -3 M6 -24 L16 -26 M6 -18 L17 -20', { w: 1.3 }); }
  headOf(q.at((o.look || 0) * 3, -72), o);
}
function audience() {
  if (busts) return busts;
  busts = HEADS.map(function (h, i) { var o = T.look('lead', h), k; o = {}; for (k in h) o[k] = h[k]; o.look = .45; o.skin = '#efcfae'; return stamp(110, 196, 60 + i, function (p) { bust(p, o); }); });
  busts.wray = stamp(110, 196, 77, function (p) { bust(p, { coat: '#4a4660', skin: '#e6cdb8', hair: '#3a3038', hairKind: 'flat', brow: 9, look: .3, nose: 13, book: 1, mouth: 'flat' }); });
  return busts;
}
/* one plush seat, from the front. Origin: the front of the cushion */
function seat(p, o) {
  o = o || {}; var c = o.fill || '#a5322e';
  p.cut('M-45 2 L-47 -54 C-47 -88 -28 -100 0 -101 C28 -100 47 -88 47 -54 L45 2 Z', { fill: mix(c, '#d9973a', .55), lift: 4 });
  p.cut('M-40 0 L-41 -54 C-41 -82 -25 -93 0 -94 C25 -93 41 -82 41 -54 L40 0 Z', { fill: c, lift: 1.5, to: mix(c, '#3a0f22', .45) });
  p.ink('M-20 -4 Q-24 -50 -15 -86 M0 -4 L0 -92 M20 -4 Q24 -50 15 -86', { w: 1.8, a: .35 }); [[-19, -50], [0, -50], [19, -50], [-10, -72], [10, -72]].forEach(function (q) { p.cut(E(q[0], q[1], 2.6), { fill: mix(c, '#2a0a18', .5), lift: 0, edge: .5 }); });
  p.cut('M-44 4 L-42 -13 Q0 -20 42 -13 L44 4 Z', { fill: mix(c, '#ff9a6a', .16), lift: 3 });
  [-1, 1].forEach(function (k) { p.cut('M' + k * 41 + ' 6 L' + k * 41 + ' -28 Q' + k * 41 + ' -35 ' + k * 48 + ' -35 Q' + k * 55 + ' -35 ' + k * 54 + ' -28 L' + k * 53 + ' 6 Z', { fill: '#6d4128', lift: 3 }); });
}

/* =====================================================================================
   The stage of the Paragon, looking out. Seven footlights, and eight hundred people behind them. */
root.Scenes['house/footlights'] = { sun: [770, 640], spot: [420, 700], goat: { x: 606, y: 702, s: .98 }, draw: function (on) {
  var lit = on.rig.candles, shells = lit.map(function (c, i) { var u = (i - 3) / 3; return { x: 770 + u * 545, y: 652 + u * u * 20, on: c.on, s: 1 }; }), aisle = 905;
  relight(on, { candles: .3, spot: .9, near: '#332a4c', back: '#1b1732', lamps: shells.filter(function (s) { return s.on; }).map(function (s) { return { x: s.x, y: s.y - 20, r: 420, i: .52, c: '#ffb45e', sy: 1.15 }; }) });
  function arc(x, y, drop) { var u = (x - 770) / 640; return y + drop * u * u; }
  /* one row: seats, and somebody in every one but one */
  function row(p, q) {
    var b = audience(), st = stamp(120, 116, 91, function (n) { seat(n); }), n = Math.ceil(700 / q.gap), r = p.s.r, i, x, list = [];
    for (i = -n; i <= n; i++) { x = aisle + (i < 0 ? -q.way : q.way) + (i < 0 ? i + 1 : i) * q.gap; if (x > 120 && x < 1420) list.push([x, i]); }
    list.sort(function (a, c) { return Math.abs(c[0] - 770) - Math.abs(a[0] - 770); });
    p.cut(poly([[100, arc(100, q.y, q.drop) + 4], [770, q.y + 4], [1440, arc(1440, q.y, q.drop) + 4], [1440, arc(1440, q.y, q.drop) + 90], [100, arc(100, q.y, q.drop) + 90]]), { fill: '#2a1426', lift: 0, edge: 0 });
    list.forEach(function (v) { var y = arc(v[0], q.y, q.drop), a = (v[0] - 770) / 640 * 5; if (!(q.free && v[1] === -1)) print(p.at(v[0], y, 1, a), st, 0, 0, q.s); });
    list.forEach(function (v) { if (q.free && v[1] === -1) return; var y = arc(v[0], q.y, q.drop), a = (v[0] - 770) / 640 * 5, w = q.wray && v[1] === q.wray, f = w ? b.wray : b[Math.floor(r() * 7.99)]; print(p.at(v[0], y - 6 * q.s, 1, a + (r() - .5) * 7), f, 0, 0, q.s * (.95 + r() * .1), v[0] > 700); });
    return list;
  }
  on.far(function () {
    on.sheet(.95, 21, 1, function (p) {
      var b, r = p.s.r;
      p.cut(R(X0, 70, W, 480), { fill: '#241c3a', lift: 0, curl: 0 }); b = audience();
      [[178, -92, 40, .42, 40], [306, -84, 54, .56, 53]].forEach(function (q, n) {
        function at(x) { return arc(x, q[0], q[1]); }
        var top = [], bot = [], x;
        for (x = 90; x <= 1450; x += 40) { top.push([x, at(x) - 58 * q[3] * 2]); bot.unshift([x, at(x) + 6]); } p.cut(poly(top.concat(bot)), { fill: '#3a1c34', lift: 0, edge: 0 });
        for (x = 104; x < 1440; x += q[4]) print(p.at(x, at(x) + 14 * q[3], 1, -(x - 770) / 640 * 7), b[Math.floor(r() * 7.99)], 0, 0, q[3], x > 700);
        top = []; bot = []; for (x = 90; x <= 1450; x += 20) { top.push([x, at(x)]); bot.unshift([x, at(x) + q[2] * (1 + .5 * Math.pow((x - 770) / 640, 2))]); }
        p.cut(poly(top.concat(bot)), { fill: '#a8763e', lift: 7, to: '#7a3a34' });
        p.cut(poly(top.map(function (v) { return [v[0], v[1] - 5]; }).concat(top.slice().reverse().map(function (v) { return [v[0], v[1] + 7]; }))), { fill: '#d8a450', lift: 3 });
        for (x = 130; x < 1430; x += 80) { var y = at(x), e = q[2] * .62; p.cut('M' + (x - 34) + ' ' + (y + 12) + ' Q' + x + ' ' + (y + 14 + e * 1.3) + ' ' + (x + 34) + ' ' + (y + 12) + ' Q' + x + ' ' + (y + 12 + e * .8) + ' ' + (x - 34) + ' ' + (y + 12) + ' Z', { fill: '#e6c884', lift: 2 }); p.cut(E(x + 40, y + 16, 5), { fill: '#b5382c', lift: 2 }); }
      });
    }, null, [X0, 70, W, 480]);
  });
  on.sheet(.62, 31, 2, function (p) { row(p, { y: 432, drop: 26, s: .56, gap: 55, way: 36 }); row(p, { y: 478, drop: 30, s: .68, gap: 67, way: 44, wray: 2 }); }, null, [X0, 300, W, 260]);
  var b = on.sheet(.5, 35, 2, function (p) { row(p, { y: 534, drop: 34, s: .83, gap: 82, way: 53 }); }, null, [X0, 350, W, 290]);
  move(b, [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(0) scale(1)', offset: .62 }, { transform: 'translateY(7px) scale(1.022)', offset: .72 }, { transform: 'translateY(7px) scale(1.022)', offset: .88 }, { transform: 'translateY(0) scale(1)' }], 11000, { at: [770, 560], ease: 'ease-in-out' });
  on.sheet(.38, 37, 3, function (p) {
    row(p, { y: 606, drop: 38, s: 1.02, gap: 101, way: 66, free: 1 });
    var x = aisle - 66, y = arc(x, 606, 38); seat(p.at(x, y, 1.02), { fill: '#d23c30' }); p.at(x, y - 26, 1.02, -4).cut(R(-17, -24, 34, 22), { fill: '#fff6df', lift: 3 });
  }, null, [X0, 400, W, 290]);
  /* the lip of the stage, and the shells along it */
  on.sheet(.2, 41, 0, function (p, s) {
    var d = 'M' + X0 + ' ' + (arc(90, 650, 24)); for (var x = 130; x <= 1450; x += 40) d += ' L' + x + ' ' + arc(x, 650, 24); d += ' L1450 762 L90 762 Z';
    p.cut(d, { fill: '#b87c46', lift: 0 });
    for (var i = 1; i < 6; i++) { var y = 650 + 112 * Math.pow(i / 5.4, 1.3), q = 'M90 ' + arc(90, y, 24 - i * 4); for (x = 130; x <= 1450; x += 40) q += ' L' + x + ' ' + arc(x, y, 24 - i * 4); p.ink(q, { w: 2 + i * .8, even: 1, c: '#160a12', a: .8, jit: 0 }); p.at(0, 2 + i * .8).ink(q, { w: 1 + i * .2, even: 1, c: '#ffd9a0', a: .4, jit: 0 }); }
    shells.forEach(function (c) { shell(p.at(c.x, c.y + 8, 1), c.on); });
  }, { shadow: [{ x: 0, y: -6, b: 12, a: .6 }] }, [X0, 560, W, 202]);
} };
/* a brass shell, from the side the audience never sees */
function shell(p, on) {
  var i, a, d = 'M-14 0 '; for (i = 0; i <= 8; i++) { a = (-172 + i * 20.5) * Math.PI / 180; var b = a + 10.2 * Math.PI / 180, x = Math.cos(a), y = Math.sin(a); d += (i ? 'Q' + Math.cos(a - .18) * 50 + ' ' + (Math.sin(a - .18) * 58 - 2) + ' ' : 'L') + x * 44 + ' ' + (y * 51 - 2) + ' '; void b; }
  p.cut(d + 'L14 0 Z', { fill: '#c98f3a', lift: 4, to: '#8a5524' });
  p.cut('M-24 4 L-18 -7 L18 -7 L24 4 Z', { fill: '#a86c2c', lift: 3 });
  p.s.late.push(function () {
    for (i = 1; i < 8; i++) { a = (-172 + i * 20.5) * Math.PI / 180; p.ink('M' + Math.cos(a) * 9 + ' ' + (Math.sin(a) * 9 - 4) + ' L' + Math.cos(a) * 43 + ' ' + (Math.sin(a) * 50 - 2), { w: 1.8, even: 1, c: '#5a2c12', a: .6 }); }
    if (!on) { p.ink('M0 -8 Q-2 -16 3 -20', { w: 3, even: 1, c: '#140a10', a: 1 }); return; }
    p.cut('M0 -6 C-13 -11 -12 -27 -4 -38 Q1 -45 2 -53 Q8 -42 10 -33 C15 -20 12 -10 0 -6 Z', { fill: '#ff9a35', lift: 0, edge: 0, over: 1, grain: 0 }); p.cut('M0 -7 C-7 -11 -7 -22 -1 -30 Q1 -34 2 -38 Q5 -30 6 -26 C9 -16 7 -10 0 -7 Z', { fill: '#fff1ba', lift: 0, edge: 0, over: 1, grain: 0 });
  });
  if (on) { p.bloom(0, -26, 64, '#ffd27a', .85); p.bloom(0, -26, 130, '#ffb04a', .4, true); }
}

/* =====================================================================================
   The door with the star on it. One line of light, all the way round. */
root.Scenes['house/door'] = { sun: [770, 380], spot: [452, 694], goat: { x: 1118, y: 692, s: 1 }, draw: function (on) {
  var cx = 770, top = 512, k = 1.34, fl = 592;
  relight(on, { candles: .3, spot: .8, near: '#2a2644', back: '#1d1a34', lamps: [{ x: cx, y: 540, r: 400, i: .8, c: '#ffae5a' }, { x: cx, y: 640, r: 330, sy: .5, i: .75, c: '#ffb860', z: .22, reach: .1 }] });
  on.far(function () {
    on.sheet(.95, 21, 1, function (p) {
      p.cut(R(X0, 70, W, 540), { fill: '#3a3350', lift: 0, curl: 0 });
      /* the backs of other plays, leaning in the dark */
      [[120, 170, 250, -3], [330, 118, 210, 2], [1010, 128, 230, -2], [1190, 176, 270, 3]].forEach(function (f, i) {
        var q = p.at(f[0], 600, 1, f[3]), w = f[2], h = 600 - f[1];
        q.cut(R(0, -h, w, h), { fill: i % 2 ? '#5b5068' : '#4d4560', lift: 7 }); q.cut(R(10, -h + 10, w - 20, h) + ' ' + R(22, -h + 22, w - 44, h), { fill: '#6b5a5c', lift: 2 });
        q.cut(poly([[14, -h * .5], [w - 14, -h * .5 - 8], [w - 14, -h * .5 + 6], [14, -h * .5 + 14]]), { fill: '#6b5a5c', lift: 2 }); q.cut(poly([[18, -h * .5], [w * .5, -h + 16], [w * .5 + 14, -h + 16], [32, -h * .5]]), { fill: '#5f5054', lift: 2 });
      });
    }, null, [X0, 70, W, 540]);
  });
  boards(on, fl - 14, '#b87c46', null, { grooves: 7, more: function (p) {
    /* the dust, as thick as a carpet, and the way somebody walks through it every day */
    var r = p.s.r, path = 'M640 580 L900 580 C916 606 1000 618 990 650 C980 690 770 672 742 706 C728 724 746 744 760 772 L560 772 C544 742 540 716 566 694 C612 652 800 656 806 628 C808 612 660 606 640 580 Z';
    p.cut(R(X0 - 30, fl - 40, W + 60, 260) + ' ' + path, { fill: '#8f889e', lift: 5, curl: .05, wash: 1.6, ly: .8 });
    for (var i = 0; i < 70; i++) { var x = X0 + r() * W, y = fl + r() * 165; p.ink('M' + x + ' ' + y + ' Q' + (x + 12) + ' ' + (y - 3 - r() * 3) + ' ' + (x + 22 + r() * 26) + ' ' + y, { w: 1.6, a: .2, c: r() < .5 ? '#fff4e0' : '#2a2038' }); }
    /* somebody with hooves has been this way too */
    [[1000, 664], [1024, 676], [1050, 668], [1072, 682]].forEach(function (q, j) { [-4, 4].forEach(function (d) { p.at(q[0] + d, q[1], 1, 62 + j * 4).cut('M0 -8 Q5 -2 3 6 L-3 6 Q-5 -2 0 -8 Z', { fill: '#8a5a34', lift: 0, edge: .7 }); }); });
  } });
  /* inside: a lit room, and now and then somebody crosses it */
  on.sheet(.4, 51, 0, function (p, s) { s.late.push(function () { glow(p.at(cx, top, k)); }); }, { back: null, foot: null, shadow: null }, [cx - 130, 150, 260, 400]);
  var sh = on.sheet(.4, 52, 0, function (p) { p.cut('M' + (cx - 30) + ' 160 Q' + cx + ' 150 ' + (cx + 30) + ' 160 L' + (cx + 40) + ' 380 L' + (cx + 62) + ' 540 L' + (cx - 62) + ' 540 L' + (cx - 40) + ' 380 Z', { fill: '#3a0f14', lift: 0, edge: 0, grain: 0 }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null, blur: 7 }, [cx - 70, 150, 140, 400]);
  sh.el.style.opacity = .85;
  move(sh, [{ transform: 'translateX(-170px)' }, { transform: 'translateX(-170px)', offset: .3 }, { transform: 'translateX(-8px)', offset: .44 }, { transform: 'translateX(4px)', offset: .56 }, { transform: 'translateX(170px)', offset: .7 }, { transform: 'translateX(170px)' }], 13000, { ease: 'linear', back: true });
  on.sheet(.36, 53, 2, function (p, s) {
    var w = DOOR.w * k, h = DOOR.h * k, hole = R(cx - w / 2 - 5, top - h - 5, w + 10, h + 9);
    /* the wall it's in */
    p.cut('M548 126 L992 126 L1000 ' + (top + 40) + ' L540 ' + (top + 40) + ' Z ' + hole, { fill: '#5a4660', lift: 8, to: '#2c2440' });
    p.cut('M546 ' + (top - 96) + ' L994 ' + (top - 96) + ' L1000 ' + (top + 40) + ' L540 ' + (top + 40) + ' Z ' + hole, { fill: '#4b3b52', lift: 3 }); p.cut('M544 ' + (top - 106) + ' L996 ' + (top - 106) + ' L996 ' + (top - 94) + ' L544 ' + (top - 94) + ' Z ' + hole, { fill: '#6b4a4a', lift: 3 });
    var q = p.at(cx, top, k), dw = DOOR.w, dh = DOOR.h; punch(s, q, GAP + ' ' + LEAF);
    q.cut(R(-dw / 2 - 20, -dh - 21, dw + 40, dh + 21) + ' ' + GAP, { fill: '#7d4a2c', lift: 5 }); q.cut(R(-dw / 2 - 27, -dh - 32, dw + 54, 13), { fill: '#94592f', lift: 4 });
    steps(p.at(cx, top + 2), 356, 3, 29, { fill: '#96633e', out: 24 });
    p.bloom(cx, top - h / 2, 300, '#ff9a3e', .3); p.bloom(cx, top + 6, 230, '#ffc06a', .6);
    /* the line itself, bright on the wood on both sides of it */
    [[cx - w / 2 - 3, 0], [cx + w / 2 + 3, 0]].forEach(function (v) { for (var y = top - h; y < top; y += 44) p.bloom(v[0], y + 20, 46, '#ffb85e', .34); }); for (var x = cx - w / 2; x <= cx + w / 2; x += 40) { p.bloom(x, top - h - 3, 44, '#ffb85e', .3); p.bloom(x, top, 50, '#ffcf80', .42); }
    s.late.push(function () { leaf(q); sweetpeas(p.at(cx + 146, top + 5, 1.06)); cup(p.at(cx - 140, top + 5, 1.1), '#efe2ca', true); });
  }, null, [510, 116, 520, 500]);
} };

/* ---------- people ---------- the living */
var PARDOE = { coat: '#8a6a48', to: '#5c4430', h: 150, girth: .84, flare: 31, look: -.6, hair: '#d9d2cc', hairKind: 'none', skin: '#ecc3a0', collar: '#f3ead6', legs: '#3a3040', buttons: 5, brow: 1, mouth: 'flat', nose: 11,
  after: function (p) { p.cut('M-20 -20 Q-25 -46 -8 -50 Q-16 -40 -14 -26 Z', { fill: '#ddd6ce', lift: 2 }); p.cut('M20 -20 Q25 -46 8 -50 Q16 -40 14 -26 Z', { fill: '#ddd6ce', lift: 2 }); p.cut('M-17 -44 Q0 -54 17 -45 Q6 -42 -6 -42 Z', { fill: '#e6dfd6', lift: 1.4 }); } };
function mixin(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
function alive(p, who, more) { var o = mixin(who, more); S.person(p, o); if (o.after) o.after(p.at(o.look * 3, -o.h - 8, o.head || 1), o); }
/* and the others: whole people, out of tracing paper */
function ghost(p, who, o) { S.person(new Tracing(p, o || { a: .46, tint: .34 }), who); }
var KIT = { coat: '#a5523c', h: 92, flare: 30, hem: -22, arm: 50, look: -.5, hat: 'cap', hatFill: '#a5523c', hair: '#6b3a22', hairKind: 'fringe', skin: '#f0c9a4', wide: 1, brow: 6, mouth: 'open', legs: '#3a3040', rod: false },
  OLIVE = { coat: '#4f6a72', h: 130, look: .7, hairKind: 'bun', hair: '#b8a898', skin: '#efcfae', apron: '#f3e6d0', collar: '#fff6e4', mouth: 'smile', brow: 5, rod: false };
/* and somebody standing against the light: one dark card, and nothing drawn on it */
function Dark(pen) { P.Pen.call(this, pen.s, pen.m); }
Dark.prototype = Object.create(P.Pen.prototype);
['at', 'skew', 'stretch'].forEach(function (f) { Dark.prototype[f] = function () { return new Dark(P.Pen.prototype[f].apply(this, arguments)); }; });
Dark.prototype.cut = function (d, o) { if (!o || o.edge !== 0) P.Pen.prototype.cut.call(this, d, { fill: '#2a2138', lift: 1.4, edge: .5 }); };
Dark.prototype.ink = Dark.prototype.hatch = Dark.prototype.pin = function () {};
/* puffs, going up. from: where they come out */
function steam(on, x, y, z, o) {
  o = o || {}; [0, 1, 2].forEach(function (j) {
    var s = on.sheet(z, 80 + j, 0, function (p) { var d = '', i, r = 10 + j * 2, n = 7; for (i = 0; i <= n; i++) { var c = i / n * P.TAU, b = c - .5 / n * P.TAU, q = [x + Math.cos(c) * r * 1.2, y + Math.sin(c) * r * .85]; d += i ? ' Q' + (x + Math.cos(b) * r * 1.62) + ' ' + (y + Math.sin(b) * r * 1.15) + ' ' + q.join(' ') : 'M' + q.join(' '); } p.cut(d + ' Z', { fill: '#fff6e6', lift: 0, alpha: .8 }); }, { ambient: '#fff0dc', back: null, foot: null, shadow: null }, [x - 30, y - 30, 60, 60]);
    move(s, [{ transform: 'translate(0,4px) scale(.2)', opacity: 0 }, { transform: 'translate(' + (o.dx || 6) + 'px,-34px) scale(.8)', opacity: .8, offset: .3 }, { transform: 'translate(' + (o.dx || 6) * -1 + 'px,-76px) scale(1.4)', opacity: .4, offset: .7 }, { transform: 'translate(' + (o.dx || 6) + 'px,-112px) scale(1.8)', opacity: 0 }], 5200, { at: [x, y], delay: -1730 * j });
  });
}
/* a hank of rope: fat, round, many times round, and tied across the middle */
function coil(p, k, c) { p = p.at(0, 30, k || 1); c = c || '#b8935c'; var i, d = ''; p.cut(E(0, 0, 30, 31) + ' ' + E(0, 0, 11, 12), { fill: c, lift: 4, facet: 5 }); for (i = 0; i < 4; i++) d += E(0, 0, 14.5 + i * 4.2, 15.5 + i * 4.2) + ' '; p.ink(d, { w: 1.7, even: 1, a: .6 }); for (i = 0; i < 26; i++) { var a = i / 26 * P.TAU; p.ink('M' + Math.cos(a) * 13 + ' ' + Math.sin(a) * 14 + ' L' + Math.cos(a + .16) * 29 + ' ' + Math.sin(a + .16) * 30, { w: 1.1, even: 1, a: .3 }); } p.cut('M-33 -5 L-9 -6 L-9 6 L-33 6 Z M33 -5 L9 -6 L9 6 L33 6 Z', { fill: mix(c, '#fff', .22), lift: 2.4 }); }
function kettle(p, c) { p.cut('M-24 0 Q-32 -30 -14 -40 L14 -40 Q32 -30 24 0 Z', { fill: c, lift: 3 }); p.cut('M22 -10 L46 -34 L40 -38 L20 -24 Z', { fill: c, lift: 2 }); p.ink('M-18 -36 Q0 -76 18 -36', { w: 4.4, even: 1, c: '#2c2230', a: 1, atop: false }); p.cut('M-13 -40 L13 -40 L9 -46 L-9 -46 Z', { fill: mix(c, '#fff', .2), lift: 1.4 }); p.pin(0, -49, 3.4); }
function bricks(p, x0, y0, w, h, c, o) {
  o = o || {}; var r = p.s.r, i, j, d = ['', ''], bh = o.h || 24, bw = o.w || 62; p.cut(R(x0, y0, w, h), { fill: mix(c, '#120c1c', .35), lift: 0, curl: .04 });
  for (i = 0; i * bh < h; i++) for (j = -1; j * bw < w; j++) { var x = x0 + j * bw + (i % 2) * bw / 2, a = Math.max(x0, x + 1.6), b = Math.min(x0 + w, x + bw - 1.6); if (b - a > 6) d[r() < .6 ? 0 : 1] += R(a, y0 + i * bh + 1.6, b - a, Math.min(bh, h - i * bh) - 3.2) + ' '; }
  p.cut(d[0], { fill: c, lift: 1.4, facet: 60 }); p.cut(d[1], { fill: mix(c, '#ffd9b0', .1), lift: 1.4, facet: 60 });
}

/* =====================================================================================
   Backstage. The wrong side of the curtain, and one blade of light under it. */
root.Scenes['house/wings'] = { sun: [770, 600], spot: [560, 700], goat: { x: 1130, y: 702, s: 1.02 }, draw: function (on) {
  var i, HEMY = 612;
  relight(on, { candles: .42, spot: .8, near: '#3a3358', back: '#2c2848', lamps: [{ x: 790, y: HEMY + 22, r: 760, sy: .32, i: 1, c: '#ffc468', z: .3, reach: .22 }, { x: 790, y: HEMY + 10, r: 620, sy: .8, i: .5, c: '#ffb050', z: .5, reach: .2 }] });
  on.sheet(.9, 21, 1, function (p) {
    bricks(p, X0, 70, W, 580, '#4a4062'); [[176, 250, 1.25], [250, 262, 1], [1318, 236, 1.3], [1388, 256, 1.05]].forEach(function (q) { coil(p.at(q[0], q[1]), q[2]); });
    /* five past nine. It has been for some time */
    p.cut(E(214, 176, 44), { fill: '#6d4a34', lift: 4 }); p.cut(E(214, 176, 35), { fill: '#e6d9bd', lift: 1 }); p.ink('M214 176 L193 172 M214 176 L228 150', { w: 4, even: 1, a: .9 }); for (i = 0; i < 12; i++) { var a = i * Math.PI / 6; p.ink('M' + (214 + Math.cos(a) * 29) + ' ' + (176 + Math.sin(a) * 29) + ' L' + (214 + Math.cos(a) * 33) + ' ' + (176 + Math.sin(a) * 33), { w: 2.4, even: 1 }); }
  }, null, [X0, 70, W, 580]);
  /* the curtain: thirty feet of red, mostly mends */
  on.sheet(.5, 31, 3, function (p) {
    p.cut('M296 60 L1262 60 L1268 ' + HEMY + ' L290 ' + HEMY + ' Z', { fill: '#7d2630', lift: 8 });
    T.pleats(p, 296, 1262, 60, HEMY - 4, { fill: '#8f2b34', n: 34 });
    p.cut('M288 ' + (HEMY - 30) + ' L1270 ' + (HEMY - 30) + ' L1272 ' + HEMY + ' L286 ' + HEMY + ' Z', { fill: '#6a2030', lift: 3 }); p.ink('M290 ' + (HEMY - 22) + ' L1268 ' + (HEMY - 22), { w: 2, even: 1, a: .7, c: '#c98a6a' });
    [[410, 250, 104, 84, '#a5463a', -6], [600, 440, 130, 74, '#5b4a6a', 4], [790, 190, 90, 110, '#8a5a3a', 3], [940, 380, 120, 96, '#a5463a', -4], [1140, 240, 96, 78, '#4f5f5a', 8], [1100, 500, 110, 60, '#8a6a3a', -3], [470, 540, 96, 50, '#4f5f5a', 2], [700, 320, 66, 60, '#a08a5a', -9]].forEach(function (q) {
      var e = p.at(q[0], q[1], 1, q[5]), w = q[2] / 2, h = q[3] / 2, d = '', x; e.cut('M' + -w + ' ' + (-h + 3) + ' L' + (w - 4) + ' ' + -h + ' L' + w + ' ' + (h - 3) + ' L' + (-w + 3) + ' ' + h + ' Z', { fill: q[4], lift: 2 }); for (x = -w + 8; x < w - 4; x += 12) d += 'M' + x + ' ' + (-h - 5) + ' L' + (x + 2) + ' ' + (-h + 6) + ' M' + x + ' ' + (h + 5) + ' L' + (x + 2) + ' ' + (h - 6) + ' '; for (x = -h + 8; x < h - 4; x += 12) d += 'M' + (-w - 5) + ' ' + x + ' L' + (-w + 6) + ' ' + (x + 2) + ' M' + (w + 5) + ' ' + x + ' L' + (w - 6) + ' ' + (x + 2) + ' '; e.ink(d, { w: 2, even: 1, a: .8, c: '#e2c49a', jit: 0 });
    });
    p.at(860, 540, 1, -2).cut('M-92 -20 L92 -24 L92 18 L-90 22 Z', { fill: '#e6d9bd', lift: 2 });
    for (i = 0; i < 12; i++) p.bloom(330 + i * 80, HEMY, 74, '#ffb450', .36);
  }, { shadow: [{ x: 0, y: 6, b: 30, a: .6 }] }, [280, 60, 1000, 560]);
  boards(on, 640, '#8a6246', { back: null, shadow: null }, { more: function (p) {
    p.cut('M150 648 L1420 648 L1440 700 L120 700 Z', { fill: '#ffc65e', lift: 0, edge: 0, alpha: .22, grain: .4 }); T.footShadow(p, 760, 706, 420, .6);
  } });
  /* the blade itself */
  on.sheet(.3, 43, 1, function (p) { p.cut('M284 ' + (HEMY + 2) + ' L1274 ' + (HEMY + 2) + ' L1300 648 L256 650 Z', { fill: '#ffdf98', lift: 0, edge: 0, grain: .3 }); p.cut('M284 ' + (HEMY + 2) + ' L1274 ' + (HEMY + 2) + ' L1280 630 L278 632 Z', { fill: '#fff4cc', lift: 0, edge: 0, grain: .2 }); p.bloom(520, 632, 180, '#ffcf70', .5, true); p.bloom(1000, 632, 220, '#ffcf70', .5, true); }, { ambient: '#fff6e0', back: null, foot: null, shadow: null }, [240, 500, 1080, 200]);
  [0, 1].forEach(function (j) { move(on.sheet(.28, 45 + j, 0, function (p) { var r = p.s.r, d = ''; for (i = 0; i < 60; i++) d += E(300 + r() * 960, 480 + r() * 160, 1 + r() * 1.8) + ' '; p.cut(d, { fill: '#ffe9b8', lift: 0, edge: 0, grain: 0, facet: 2 }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null }, [290, 470, 980, 180]), [{ transform: 'translate(0,-26px)', opacity: 0 }, { transform: 'translate(' + (j ? -10 : 12) + 'px,0)', opacity: .8, offset: .4 }, { transform: 'translate(' + (j ? -22 : 20) + 'px,30px)', opacity: 0 }], 9000, { delay: -4500 * j }); });
  /* everybody, close together, as people stand when nobody has said why */
  on.sheet(.17, 51, 5, function (p) {
    function dark(x, k, o) { S.person(new Dark(p.at(x, 704, k)), mixin({ rod: 40, look: .3 }, o)); }
    dark(720, 1.12, { hat: 'cap', girth: 1.1, l: [30, -30], r: [-14, 20] }); dark(806, 1.2, { hat: 'top', look: -.4, cape: '#2a2138' }); dark(886, 1.02, { hairKind: 'long', look: .5, l: [16, -90], r: [-24, 100] }); dark(958, 1.14, { hat: 'bowler', girth: 1.2, look: -.6 });
  }, { ambient: '#4a4064', back: 'rgba(255,196,104,.85)', foot: 'rgba(255,190,110,.5)' }, [650, 380, 400, 360]);
} };

/* =====================================================================================
   Row A, from the aisle. Knees all the way along, and one seat that nobody's in. */
root.Scenes['house/stalls'] = { sun: [1200, 300], spot: [330, 700], goat: { x: 1178, y: 702, s: 1 }, draw: function (on) {
  var i, SX = 760, SY = 610;
  relight(on, { candles: .4, spot: .8, near: '#383058', back: '#282344', lamps: [{ x: SX, y: SY - 60, r: 300, i: 1.1, c: '#ffd070', z: .24, reach: .3 }, { x: 1340, y: 220, r: 620, i: .55, c: '#ffb060', z: .9, reach: .4 }] });
  on.far(function () {
    on.sheet(.95, 21, 1, function (p) {
      p.cut(R(X0, 70, W, 560), { fill: '#40365c', lift: 0, curl: 0 });
      /* the stage, a long way along, still lit */
      p.cut('M1080 70 L1470 70 L1470 420 L1130 372 Z', { fill: '#e8a04a', lift: 0, to: '#ffd68a' }); p.cut('M1060 70 L1150 70 C1130 160 1160 250 1136 380 L1096 368 C1080 260 1090 160 1060 70 Z', { fill: '#a5302e', lift: 6 }); p.cut('M1060 60 L1470 60 L1470 112 Q1420 150 1370 116 Q1320 150 1270 114 Q1220 146 1172 110 Q1120 138 1060 100 Z', { fill: '#a5302e', lift: 6 }); p.cut('M1118 372 L1470 420 L1470 456 L1106 398 Z', { fill: '#7a4a34', lift: 4 }); for (i = 0; i < 4; i++) { p.cut('M' + (1170 + i * 82) + ' ' + (376 + i * 11) + ' Q' + (1184 + i * 82) + ' ' + (350 + i * 11) + ' ' + (1198 + i * 82) + ' ' + (380 + i * 11) + ' Z', { fill: '#e8b24a', lift: 2 }); p.bloom(1184 + i * 82, 368 + i * 11, 60, '#ffcf70', .7); }
      p.bloom(1300, 250, 420, '#ffb45a', .5);
    }, null, [X0, 60, W, 580]);
  });
  /* the rows behind, getting further away */
  on.sheet(.7, 25, 2, function (p) {
    var b = audience(), st = stamp(120, 116, 91, function (n) { seat(n); }), r = p.s.r, k, x;
    [[372, .5, 50], [430, .66, 66], [500, .84, 84]].forEach(function (q) { p.cut(R(X0, q[0] - 6, W, 90), { fill: '#241a34', lift: 0, edge: 0 }); for (k = 0, x = 120; x < 1420 - (500 - q[0]) * .4; x += q[2], k++) print(p.at(x, q[0], 1), st, 0, 0, q[1]); for (x = 120; x < 1420 - (500 - q[0]) * .4; x += q[2]) print(p.at(x, q[0] - 5 * q[1], 1, (r() - .5) * 8), b[Math.floor(r() * 7.99)], 0, 0, q[1], false); });
  }, null, [X0, 280, W, 320]);
  /* Row A, side on: seat, knees, hat on the knees */
  function side(p, o) {
    var c = o.fill || '#a5322e';
    p.cut('M-52 6 L-60 -112 C-60 -132 -34 -136 -28 -118 L-14 6 Z', { fill: mix(c, '#d9973a', .4), lift: 4 }); p.cut('M-46 2 L-53 -106 C-53 -122 -36 -124 -32 -112 L-18 2 Z', { fill: c, lift: 1.6, to: mix(c, '#3a0f22', .4) });
    p.cut('M-34 -6 Q10 -24 58 -14 L60 6 L-34 12 Z', { fill: mix(c, '#ff9a6a', .14), lift: 4 }); p.cut('M-38 -46 L36 -50 Q46 -50 46 -42 L46 -36 L-36 -32 Z', { fill: '#7a4a2e', lift: 3 }); p.cut('M30 -40 L40 -40 L44 78 L26 78 Z', { fill: '#5b3a2c', lift: 3 }); p.cut('M-30 8 L-16 8 L-14 78 L-32 78 Z', { fill: '#5b3a2c', lift: 3 });
  }
  function sat(p, o) {                 /* somebody in it. Traced */
    var q = new Tracing(p, { a: .44, tint: .32 }), c = o.coat; q.cut('M-30 -10 C-40 -50 -34 -92 -12 -100 L10 -98 C22 -80 24 -44 22 -8 Z', { fill: c }); q.cut('M-22 -26 Q10 -40 62 -32 Q78 -30 76 -14 L78 62 L58 62 L54 0 L-20 4 Z', { fill: mix(c, '#3a3040', .4) }); q.cut('M56 58 L80 58 Q104 62 104 74 L56 74 Z', { fill: '#4a3a44' });
    q.cut('M-6 -84 C10 -84 14 -60 40 -44 L56 -42 L54 -32 L30 -32 C8 -44 -10 -60 -6 -84 Z', { fill: mix(c, '#000', .12) }); if (o.lap) { q.cut('M34 -34 L32 -70 L66 -72 L68 -36 Z', { fill: '#4a4450' }); q.cut('M22 -34 L80 -38 L80 -31 L22 -28 Z', { fill: '#4a4450' }); }
    if (o.bag) { q.cut('M44 -34 L40 -62 L48 -58 L54 -64 L60 -58 L68 -63 L66 -34 Z', { fill: '#fff4d8' }); } headOf(q.at(2, -106), mixin(o, { look: .8, skin: '#efcfae' }));
  }
  on.sheet(.36, 35, 4, function (p) {
    p.cut(R(80, 628, 1390, 100), { fill: '#5b2a3c', lift: 0, edge: 0 }); p.ink('M80 690 L1470 690', { w: 3, even: 1, a: .4 });
    var H = HEADS; [[210, 0, { lap: 1 }], [348, 3, { bag: 1 }], [486, 2, {}], [624, 5, {}], [900, 4, { lap: 1 }], [1038, 1, { bag: 1 }], [1176, 6, {}], [1314, 7, { lap: 1 }]].forEach(function (q) { side(p.at(q[0], 634, 1), {}); sat(p.at(q[0], 634, 1), mixin(H[q[1]], q[2])); });
  }, null, [X0, 440, W, 290]);
  /* red carpet, up the aisle */
  boards(on, 706, '#7d2c38', null, { grooves: 2 });
  /* one seat, clean as the day it was made */
  on.sheet(.24, 41, 5, function (p) {
    side(p.at(SX, 640, 1.16), { fill: '#e03a2c' }); p.at(SX + 14, 616, 1.16, -4).cut('M-26 0 L-22 -34 L22 -34 L26 0 Z', { fill: '#fffaf0', lift: 3 }); p.at(SX + 14, 616, 1.16, -4).ink('M-14 -24 L14 -24 M-15 -16 L15 -16 M-16 -8 L4 -8', { w: 2, even: 1, a: .5 });
  }, null, [SX - 110, 470, 230, 280]);
  /* the torch, and what it's looking at */
  var beam = on.sheet(.2, 45, 0, function (p) { p.cut('M1010 470 L1012 482 L' + (SX + 40) + ' 700 L' + (SX - 60) + ' 520 Z', { fill: '#ffe7a0', lift: 0, edge: 0, grain: 0, curl: 0, alpha: .16 }); p.cut(E(SX, SY - 20, 118, 112), { fill: '#ffe08a', lift: 0, edge: 0, grain: 0, curl: 0, alpha: .24 }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null, blur: 7 }, [SX - 150, 440, 420, 300]);
  move(beam, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-1.4deg)', offset: .3 }, { transform: 'rotate(1.2deg)', offset: .55 }, { transform: 'rotate(.4deg)', offset: .8 }, { transform: 'rotate(0deg)' }], 6200, { at: [1010, 476], ease: 'ease-in-out' });
  on.puppet(1040, 704, 220, 330, .15, 53, function (p) {
    ghost(p.at(0, 0, 1.24), mixin(OLIVE, { look: -.7, l: [62, 24], r: [-10, 20], holdL: function (e) { e = e.at(0, 2, 1, -76); e.cut('M-6 -10 L6 -10 L7 24 L12 34 L-12 34 L-7 24 Z', { fill: '#8a93a8', lift: 2 }); } }), { a: .52, tint: .36 });
    p.bloom(-58, -196, 70, '#ffe08a', .6, true);
  }, 'puppet');
} };

/* =====================================================================================
   The foyer bar: rain, coloured glass, and a mirror with nobody in it. */
root.Scenes['house/foyer'] = { sun: [300, 340], spot: [520, 700], goat: { x: 316, y: 702, s: 1 }, draw: function (on) {
  var i, j;
  relight(on, { candles: .5, spot: .8, near: '#3c3560', back: '#38335c', lamps: [{ x: 262, y: 330, r: 520, i: .8, c: '#ff6a5a', z: .8, reach: .5 }, { x: 420, y: 560, r: 460, sy: .5, i: .8, c: '#6ae08a', z: .24, reach: .16 }, { x: 250, y: 660, r: 320, sy: .5, i: .9, c: '#ff5a4a', z: .24, reach: .16 }, { x: 900, y: 330, r: 620, i: .5, c: '#c9d0ff', z: .8, reach: .4 }] });
  on.sheet(.95, 21, 1, function (p) {
    p.cut(R(X0, 70, W, 600), { fill: '#6b4a5c', lift: 0, curl: .04 }); for (i = 0; i < 22; i++) p.cut('M' + (110 + i * 64) + ' 70 L' + (134 + i * 64) + ' 70 L' + (134 + i * 64) + ' 470 L' + (110 + i * 64) + ' 470 Z', { fill: i % 2 ? '#7a5468' : '#74506a', lift: 1 }); p.cut(R(X0, 462, W, 12), { fill: '#b0803e', lift: 3 }); p.cut(R(X0, 474, W, 200), { fill: '#5a3a3c', lift: 1 });
    /* what's behind the bar: a mirror, with the room in it and nobody else */
    p.cut('M640 470 L640 190 Q646 150 700 148 L1200 148 Q1254 150 1260 190 L1260 470 Z', { fill: '#b0803e', lift: 6 }); p.cut('M660 462 L660 200 Q664 170 706 168 L1194 168 Q1236 170 1240 200 L1240 462 Z', { fill: '#4c5a86', lift: 0, to: '#7a8ab4' });
    [[720, 462, 740, 168, 34], [820, 462, 850, 168, 16], [1080, 462, 1120, 168, 46]].forEach(function (q) { p.cut('M' + q[0] + ' ' + q[1] + ' L' + q[2] + ' ' + q[3] + ' L' + (q[2] + q[4]) + ' ' + q[3] + ' L' + (q[0] + q[4]) + ' ' + q[1] + ' Z', { fill: '#dfe6ff', lift: 0, edge: 0, alpha: .14, grain: 0 }); });
    p.cut('M900 452 L900 300 Q904 280 950 278 Q996 280 1000 300 L1000 452 Z', { fill: '#7a3a4a', lift: 0, alpha: .7 }); p.cut(R(916, 306, 30, 60), { fill: '#d9584a', lift: 0, alpha: .8 }); p.cut(R(954, 306, 30, 60), { fill: '#4faa6a', lift: 0, alpha: .8 });
    [250, 330, 410].forEach(function (y) { p.cut(R(676, y, 548, 9), { fill: '#8a5c38', lift: 5 }); }); p.at(1130, 330).cut('M-12 0 L-12 -30 L-5 -42 L-5 -56 L5 -56 L5 -42 L12 -30 L12 0 Z', { fill: '#5f8a6a', lift: 2.4 }); p.at(730, 410).cut('M-14 0 L-11 -24 L11 -24 L14 0 Z', { fill: '#a9b8c9', lift: 2 });
    p.cut(E(950, 148, 40, 26), { fill: '#d9a441', lift: 4 }); p.cut('M930 150 Q950 122 970 150 Q950 162 930 150 Z', { fill: '#f0c868', lift: 2 });
  });
  /* street doors, and the weather */
  on.sheet(.8, 25, 1, function (p, s) {
    p.cut('M148 660 L148 150 Q152 112 300 108 Q448 112 452 150 L452 660 Z', { fill: '#8a5632', lift: 6 }); p.cut('M166 660 L166 170 Q172 130 300 126 Q428 130 434 170 L434 660 Z', { fill: '#5e3826', lift: 1 });
    [[172, 296], [304, 428]].forEach(function (q, k) {
      p.cut(R(q[0], 236, q[1] - q[0], 424), { fill: '#a0663c', lift: 3 }); p.cut(R(q[0] + 16, 540, q[1] - q[0] - 32, 100), { fill: '#7d4c2e', lift: 1.6 }); p.lit(R(q[0] + 16, 254, q[1] - q[0] - 32, 262), { c: k ? '#3f9a62' : '#d9493c', c2: k ? '#174a3a' : '#6a1a2a', halo: 1.2, i: .8 });
      s.late.push(function () { var x = (q[0] + q[1]) / 2, c = k ? ['#7ad89a', '#e8c84a', '#2f7a58'] : ['#f08a5a', '#f0d060', '#8a2a3a']; for (j = 0; j < 8; j++) { p.at(x, 372, 1, j * 45).cut('M0 -12 Q15 -34 0 -58 Q-15 -34 0 -12 Z', { fill: c[j % 2], lift: 0, alpha: .85, edge: .8 }); } p.cut(E(x, 372, 13), { fill: c[1], lift: 0, edge: .8 }); p.ink('M' + (q[0] + 16) + ' 300 L' + (q[1] - 16) + ' 300 M' + (q[0] + 16) + ' 446 L' + (q[1] - 16) + ' 446 M' + x + ' 254 L' + x + ' 300 M' + x + ' 446 L' + x + ' 516', { w: 4, even: 1, c: '#2a1a24', a: 1 }); p.cut(E(k ? q[0] + 11 : q[1] - 11, 530, 6), { fill: '#e8b24a', lift: 2 }); });
    });
    p.lit('M178 222 Q184 146 300 142 Q416 146 422 222 Z', { c: '#e0a03c', c2: '#7a4a2a', halo: .8, i: .8, bars: ['M300 142 L300 222', 'M240 150 L268 222', 'M360 150 L332 222'], bw: 4 });
  }, null, [140, 100, 320, 570]);
  [0, 1].forEach(function (k) { move(on.sheet(.78, 27 + k, 1, function (p) { var r = p.s.r, d = ''; for (i = 0; i < 34; i++) { var x = (i % 2 ? 190 : 322) + r() * 88, y = 200 + r() * 300, l = 14 + r() * 30; d += 'M' + x + ' ' + y + ' L' + (x + 1) + ' ' + (y + l) + ' '; } p.ink(d, { w: 2.4, even: 1, c: '#fff4e4', a: .7, atop: false }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null }, [186, 190, 230, 350]), [{ transform: 'translateY(-26px)', opacity: 0 }, { transform: 'translateY(0)', opacity: .8, offset: .3 }, { transform: 'translateY(30px)', opacity: .8, offset: .75 }, { transform: 'translateY(52px)', opacity: 0 }], 2600, { delay: -1300 * k }); });
  boards(on, 640, '#7a3f48', null, { grooves: 3, more: function (p) {
    /* coloured light, on what's left of the carpet */
    [['M176 646 L292 646 L360 742 L170 742 Z', '#ff4a3c'], ['M306 646 L426 646 L620 742 L420 742 Z', '#4ae07a']].forEach(function (q) { p.cut(q[0], { fill: q[1], lift: 0, edge: 0, alpha: .34, grain: .5 }); }); for (i = 0; i < 9; i++) p.cut(E(520 + i * 108, 700 + (i % 2) * 26, 26, 8), { fill: '#a5604a', lift: 1, alpha: .8 });
  } });
  /* two crowds, with their backs to each other */
  on.sheet(.44, 33, 3, function (p) {
    var back = { rod: false, mouth: 'flat' };
    [[560, 0, -.8, 1.04], [620, 4, -.6, 1.1], [682, 1, -.9, 1], [736, 2, -.7, 1.06]].forEach(function (q) { ghost(p.at(q[0], 668, q[3]), mixin(HEADS[q[1]], mixin(back, { look: q[2], l: [30, -110], hat: HEADS[q[1]].hat === 'top' ? 'top' : HEADS[q[1]].hat, hairKind: 'bun', hair: '#9a6a4a' }))); });
    [[1184, 6, .8, 1.04], [1246, 5, .7, 1.08], [1312, 2, .9, 1], [1368, 3, .7, 1.04]].forEach(function (q) { ghost(p.at(q[0], 668, q[3]), mixin(HEADS[q[1]], mixin(back, { look: q[2], r: [-30, 110], hairKind: 'bun', hair: '#8a5a3a' }))); });
  }, GHOSTLY, [490, 420, 950, 260]);
  /* Alf, who takes up most of the bar */
  on.puppet(960, 676, 330, 390, .38, 37, function (p) { ghost(p.at(0, 0, 1.6), { coat: '#8a5a3a', h: 140, girth: 1.62, look: -.3, apron: '#f3e6d0', tache: '#8a4a2a', hair: '#8a4a2a', hairKind: 'fringe', skin: '#f0bf9a', mouth: 'open', brow: 5, rod: false, l: [58, -96], r: [-58, 96] }, { a: .58, tint: .42 }); }, 'puppet');
  /* the bar: one long curve, polished by elbows */
  on.sheet(.3, 41, 4, function (p) {
    p.cut('M640 700 L646 580 Q960 616 1290 576 L1300 700 Q960 734 640 700 Z', { fill: '#8a5236', lift: 7, to: '#6a3a2e' }); for (i = 0; i < 8; i++) { var x = 664 + i * 79, y = 596 + 14 * Math.sin((i + .5) / 8 * Math.PI); p.cut('M' + x + ' ' + (y + 6) + ' L' + (x + 64) + ' ' + (y + 6) + ' L' + (x + 64) + ' ' + (y + 88) + ' L' + x + ' ' + (y + 88) + ' Z', { fill: i % 2 ? '#a5663e' : '#9a5e3a', lift: 2.4 }); }
    p.cut('M624 566 Q960 604 1306 562 L1310 582 Q960 624 622 586 Z', { fill: '#d09a56', lift: 5 }); p.cut('M650 690 Q960 722 1290 690 L1290 700 Q960 734 650 700 Z', { fill: '#d9a441', lift: 3 });
    /* a pan, which he's sure he left on */
    p.at(880, 588).cut('M-30 -20 L30 -20 Q28 2 14 2 L-14 2 Q-28 2 -30 -20 Z', { fill: '#59647e', lift: 3 }); p.at(880, 588).cut('M28 -18 L74 -24 L75 -18 L29 -11 Z', { fill: '#3a3040', lift: 2 }); cup(p.at(1080, 588, 1), '#efe2ca');
  }, null, [610, 550, 710, 190]);
} };

/* =====================================================================================
   Mr Pardoe's corner. Every rope has a hook, and every hook has a label. */
root.Scenes['house/corner'] = { sun: [860, 360], spot: [410, 700], goat: { x: 250, y: 702, s: .98 }, draw: function (on) {
  var i, LX = 850, LY = 330;
  relight(on, { candles: .4, spot: .75, near: '#302a4e', back: '#262244', lamps: [{ x: LX, y: LY + 150, r: 470, i: 1.05, c: '#ffc874' }, { x: LX, y: 640, r: 380, sy: .6, i: .6, c: '#ffbe66', z: .24, reach: .3 }] });
  on.sheet(.8, 21, 1, function (p) {
    bricks(p, X0, 70, W, 580, '#6a5a72');
    var words = ['RAIN', 'MOON', 'SNOW', 'SEA', 'STAR', 'GARDEN', 'HEAVEN', 'THUNDER', 'PALACE', 'WOOD', 'DAWN', 'NOT YET'];
    function hook(x, y, w, j) { p.cut('M' + (x - 5) + ' ' + (y - 12) + ' L' + (x + 5) + ' ' + (y - 12) + ' L' + (x + 5) + ' ' + (y + 2) + ' Q' + (x + 5) + ' ' + (y + 14) + ' ' + (x + 16) + ' ' + (y + 6) + ' L' + (x + 18) + ' ' + (y + 11) + ' Q' + (x + 4) + ' ' + (y + 24) + ' ' + (x - 5) + ' ' + (y + 8) + ' Z', { fill: '#e8b24a', lift: 2.6 }); coil(p.at(x + 6, y + 14), .98, j % 3 ? '#c9a066' : '#d9b77c'); p.cut(R(x - 30, y - 42, 72, 21), { fill: '#f6e8c8', lift: 1.8 }); var g = p.s.g, m = p.m; g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.fillStyle = '#4a1f1c'; g.font = '900 13px Besley, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(w, x + 6, y - 31, 64); g.restore(); }
    p.cut(R(170, 210, 1210, 20), { fill: '#8a5c3c', lift: 5 }); for (i = 0; i < 12; i++) hook(214 + i * 98, 220, words[i], i);
    p.cut(R(170, 404, 420, 20), { fill: '#8a5c3c', lift: 5 }); p.cut(R(1080, 404, 300, 20), { fill: '#8a5c3c', lift: 5 }); [[214, 'CLOUD 1'], [312, 'CLOUD 2'], [410, 'SPARE'], [508, 'BIRD'], [1124, 'BELL'], [1222, 'IRON'], [1320, 'HOUSE']].forEach(function (q, j) { hook(q[0], 414, q[1], j + 1); });
  });
  /* the lamp, and the small warm room it makes out of a large cold one */
  on.sheet(.5, 27, 2, function (p) {
    p.ink('M' + LX + ' 60 L' + LX + ' ' + (LY - 38), { w: 4, even: 1, c: '#2a2030', a: 1, atop: false }); p.cut('M' + (LX - 14) + ' ' + (LY - 42) + ' L' + (LX + 14) + ' ' + (LY - 42) + ' L' + (LX + 74) + ' ' + (LY + 6) + ' L' + (LX - 74) + ' ' + (LY + 6) + ' Z', { fill: '#3f7a62', lift: 5 }); p.lit('M' + (LX - 70) + ' ' + (LY + 6) + ' Q' + LX + ' ' + (LY + 26) + ' ' + (LX + 70) + ' ' + (LY + 6) + ' Z', { c: '#ffe49a', halo: 0 }); p.bloom(LX, LY + 24, 240, '#ffd27a', .5, true);
  }, null, [LX - 90, 60, 180, 320]);
  on.sheet(.48, 29, 0, function (p) { p.cut('M' + (LX - 66) + ' ' + (LY + 10) + ' L' + (LX + 66) + ' ' + (LY + 10) + ' L' + (LX + 290) + ' 700 L' + (LX - 290) + ' 700 Z', { fill: '#ffd98a', lift: 0, edge: 0, grain: 0, curl: 0, alpha: .13 }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null, blur: 12 }, [LX - 300, LY, 600, 380]);
  on.sheet(.36, 31, 3, function (p) {
    p.cut(R(700, 520, 270, 14), { fill: '#a56e42', lift: 6 }); [724, 940].forEach(function (x) { p.cut('M' + (x - 6) + ' 534 L' + (x + 22) + ' 534 L' + (x - 2) + ' 572 Z', { fill: '#7d4f30', lift: 3 }); });
    p.cut('M732 520 L738 508 L800 508 L806 520 Z', { fill: '#4a4460', lift: 2 }); kettle(p.at(768, 508, 1.02), '#b5463a'); cup(p.at(858, 519, 1), '#efe2ca', true); cup(p.at(922, 519, 1), '#efe2ca', true);
    /* the stool, which nobody has sat on; you could write your name on it */
    [[676, 694, 694, 604], [764, 694, 746, 604], [708, 700, 712, 608], [732, 700, 728, 608]].forEach(function (q) { p.cut(poly([[q[0] - 5, q[1]], [q[0] + 5, q[1]], [q[2] + 5, q[3]], [q[2] - 5, q[3]]]), { fill: '#8a5a38', lift: 2.6 }); }); p.cut(E(720, 600, 52, 11), { fill: '#a56e42', lift: 3 }); p.cut(E(720, 596, 47, 8), { fill: '#c9c0c8', lift: 1, grain: 1.2 }); p.ink('M686 652 L756 650', { w: 5, even: 1, c: '#7a4c30', a: 1 });
    /* the book, with every cue in it */
    p.cut('M1098 704 L1112 566 L1130 566 L1130 704 Z M1190 704 L1176 566 L1158 566 L1158 704 Z', { fill: '#6d4630', lift: 3 }); p.cut('M1066 566 L1222 548 L1226 566 L1070 586 Z', { fill: '#8a5a38', lift: 4 }); p.cut('M1078 560 Q1112 536 1146 552 Q1180 528 1214 544 L1212 550 Q1180 536 1146 560 Q1112 546 1080 568 Z', { fill: '#fff6e0', lift: 3 }); p.ink('M1094 552 L1132 548 M1160 544 L1200 540', { w: 1.6, even: 1, a: .5 });
  }, null, [650, 440, 590, 270]);
  steam(on, 814, 466, .35, { dx: 7 });
  boards(on, 640, '#8a6246', { back: null, shadow: null }, { more: function (p) { p.cut(E(LX, 696, 330, 46), { fill: '#ffd27a', lift: 0, edge: 0, alpha: .2, grain: .3 }); T.footShadow(p, 990, 704, 170, .7); T.footShadow(p, 720, 700, 130, .7); } });
  on.puppet(1000, 704, 210, 330, .16, 55, function (p) { alive(p.at(0, 0, 1.3), PARDOE, { l: [12, -96], r: [-10, 14], holdL: function (e) { e = e.at(0, 2, 1, 84); e.cut(E(0, 0, 13), { fill: '#e8b24a', lift: 2.6 }); e.cut(E(0, 0, 10), { fill: '#fff8e4', lift: .8 }); e.ink('M0 0 L0 -7 M0 0 L5 2', { w: 1.8, even: 1 }); } }); });
} };

/* =====================================================================================
   Under the stage: the works. */
function drum(p, w, r, c) { var i; p.cut(R(-w / 2, -r, w, r * 2), { fill: c, lift: 4, to: mix(c, '#2a1a24', .4) }); for (i = 0; i < w / 11 - 2; i++) p.ink('M' + (-w / 2 + 16 + i * 11) + ' ' + -r + ' Q' + (-w / 2 + 22 + i * 11) + ' 0 ' + (-w / 2 + 16 + i * 11) + ' ' + r, { w: 6, even: 1, c: i % 2 ? '#d9b77c' : '#c09a5e', a: .95 }); [-1, 1].forEach(function (k) { p.cut(R(k * w / 2 - 7, -r - 12, 14, r * 2 + 24), { fill: mix(c, '#fff', .12), lift: 4 }); }); }
function cog(p, r, c) { var i, n = Math.round(r / 7), d = ''; for (i = 0; i < n; i++) { var a = i / n * P.TAU, b = (i + .5) / n * P.TAU; d += (i ? 'L' : 'M') + Math.cos(a) * r + ' ' + Math.sin(a) * r + ' L' + Math.cos(a + .02) * (r + 13) + ' ' + Math.sin(a + .02) * (r + 13) + ' L' + Math.cos(b - .02) * (r + 13) + ' ' + Math.sin(b - .02) * (r + 13) + ' L' + Math.cos(b) * r + ' ' + Math.sin(b) * r + ' '; } p.cut(d + 'Z ' + E(0, 0, r * .74), { fill: c, lift: 4, facet: 60 }); for (i = 0; i < 6; i++) p.at(0, 0, 1, i * 60).cut(R(-r * .06, -r * .8, r * .12, r * .8), { fill: mix(c, '#fff', .1), lift: 3 }); p.cut(E(0, 0, r * .2), { fill: mix(c, '#2a1420', .25), lift: 3 }); p.pin(0, 0, r * .07); }
root.Scenes['house/under'] = { sun: [770, 100], spot: [520, 702], goat: { x: 350, y: 704, s: .98 }, draw: function (on) {
  var i, rays = [[250, 26], [392, 14], [530, 30], [676, 16], [800, 28], [946, 14], [1070, 32], [1216, 16], [1330, 24]];
  relight(on, { candles: .42, spot: .75, near: '#383056', back: '#2e294c', lamps: [{ x: 780, y: 150, r: 700, i: .75, c: '#ffc878' }, { x: 860, y: 620, r: 380, sy: .7, i: .5, c: '#ffc070', z: .2, reach: .3 }] });
  on.sheet(.95, 21, .5, function (p) {
    bricks(p, X0, 70, W, 590, '#6a4f58');
    /* the coal hole */
    p.cut('M1160 640 L1160 520 Q1164 456 1236 454 Q1308 456 1312 520 L1312 640 Z', { fill: '#8d8492', lift: 5 }); p.cut('M1178 640 L1178 526 Q1182 474 1236 472 Q1290 474 1294 526 L1294 640 Z', { fill: '#140e1c', lift: 0 }); for (i = 0; i < 9; i++) p.cut(P.Path.ellipse(1190 + i * 12, 632 - (i * 7 % 13), 11, 9), { fill: '#2a2434', lift: 2 });
  });
  /* the machinery: like the inside of a clock that used to do weather */
  on.sheet(.6, 25, 2, function (p) {
    [[190, 650], [640, 650], [1090, 650]].forEach(function (q) { p.cut(R(q[0] - 13, 120, 26, q[1] - 110), { fill: '#7a5238', lift: 5 }); }); p.cut(R(150, 246, 990, 24), { fill: '#8a5e40', lift: 6 }); p.cut(R(150, 478, 990, 22), { fill: '#7d5238', lift: 5 });
    drum(p.at(414, 258), 300, 42, '#9a6a46'); drum(p.at(872, 258), 330, 34, '#8a5e40'); drum(p.at(870, 488), 260, 40, '#9a6a46');
    p.ink('M330 300 L336 560 M480 300 L470 470 M760 292 L764 448 M980 292 L972 448 M940 528 L948 640 M800 528 L792 640', { w: 5, even: 1, c: '#d9b77c', a: 1, atop: false }); [[336, 566], [948, 646], [792, 646]].forEach(function (q) { p.cut('M' + (q[0] - 17) + ' ' + q[1] + ' L' + (q[0] + 17) + ' ' + q[1] + ' L' + (q[0] + 21) + ' ' + (q[1] + 44) + ' L' + (q[0] - 21) + ' ' + (q[1] + 44) + ' Z', { fill: '#59546e', lift: 3 }); });
  }, null, [140, 110, 1010, 590]);
  on.sheet(.56, 27, 0, function (p) { cog(p.at(414, 474), 66, '#8a5e40'); }, null, [320, 380, 190, 190]);
  move(on.sheet(.55, 29, 0, function (p) { cog(p.at(576, 400), 104, '#a5703f'); }, null, [450, 274, 252, 252]), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], 48000, { at: [576, 400] });
  /* the boards of the stage, from the side the audience never walks on */
  on.sheet(.4, 31, 4, function (p) {
    var x = 80, xs = rays.map(function (q) { return q[0]; }).concat([1480]); xs.forEach(function (n, j) { p.cut('M' + (x + (j ? 5 : 0)) + ' 60 L' + (n - 5) + ' 60 L' + (n - 5) + ' ' + (158 + (j % 3) * 6) + ' L' + (x + (j ? 5 : 0)) + ' ' + (160 + (j % 2) * 7) + ' Z', { fill: j % 2 ? '#8a5e40' : '#7d5238', lift: 6 }); x = n; }); p.cut(R(80, 132, 1400, 20), { fill: '#6d4630', lift: 7 });
    rays.forEach(function (q) { p.bloom(q[0], 160, 60, '#ffd98a', .5); });
  }, null, [80, 60, 1390, 116]);
  on.sheet(.38, 33, 3, function (p) { rays.forEach(function (q) { p.cut('M' + (q[0] - 4) + ' 150 L' + (q[0] + 4) + ' 150 L' + (q[0] + q[1] - 50) + ' 706 L' + (q[0] - q[1] - 50) + ' 700 Z', { fill: '#ffe2a0', lift: 0, edge: 0, grain: 0, curl: 0, alpha: .17 }); }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null, blur: 3 }, [140, 140, 1230, 570]);
  on.sheet(.24, 41, 0, function (p) {
    bricks(p, X0, 660, W, 110, '#7a5a5e', { h: 22, w: 96 }); rays.forEach(function (q) { p.cut('M' + (q[0] - 60) + ' 662 L' + (q[0] - 36) + ' 662 L' + (q[0] - 20) + ' 768 L' + (q[0] - 66) + ' 768 Z', { fill: '#ffd98a', lift: 0, edge: 0, alpha: .26, grain: .3 }); });
    /* a wicker basket, corner of */
    p.cut('M1226 744 L1212 640 L1392 636 L1384 748 Z', { fill: '#b08248', lift: 5 }); var d = ''; for (i = 0; i < 6; i++) d += 'M' + (1216 + i * 1.5) + ' ' + (654 + i * 16) + ' Q1300 ' + (662 + i * 16) + ' ' + (1390 - i) + ' ' + (650 + i * 16) + ' '; for (i = 0; i < 9; i++) d += 'M' + (1224 + i * 19) + ' 640 L' + (1234 + i * 18) + ' 744 '; p.ink(d, { w: 2.2, a: .5, even: 1 }); p.cut('M1204 644 L1398 638 L1396 622 L1208 626 Z', { fill: '#c9985a', lift: 4 }); p.cut('M1240 626 Q1262 600 1290 616 Q1314 596 1340 622 Z', { fill: '#8f5a7a', lift: 2 });
    T.footShadow(p, 860, 706, 170, .7);
  }, { back: null, shadow: null }, [X0, 590, W, 172]);
  /* Kit. Nine, and has been for longer than you'd think */
  on.puppet(870, 706, 210, 300, .16, 57, function (p) {
    p.cut('M-34 0 L-26 -58 L26 -58 L34 0 Z', { fill: '#7f8aa4', lift: 3 }); p.cut('M-36 -10 L36 -10 L36 0 L-36 0 Z', { fill: '#95a0ba', lift: 2 }); p.ink('M-22 -30 L22 -30', { w: 2, a: .4 });
    ghost(p.at(0, -34, 1.24), mixin(KIT, { look: -.7, l: [160, 14], r: [-18, 26], extra: function (e, h) { for (var j = 0; j < 9; j++) { e.cut(E(-9, h + 14 + j * 8.4, 3), { fill: '#f0c868' }); e.cut(E(9, h + 14 + j * 8.4, 3), { fill: '#f0c868' }); } } }), { a: .56, tint: .42 });
  });
} };

/* =====================================================================================
   High above the stage, looking down. Everything's a long way off but the moon. */
root.Scenes['house/flies'] = { sun: [940, 380], spot: [330, 704], goat: { x: 516, y: 706, s: .98 }, draw: function (on) {
  var i, MX = 960, MY = 440, MR = 184, up = 60;
  relight(on, { candles: .3, spot: .8, near: '#3f3763', back: '#4a416c', lamps: [{ x: MX, y: MY, r: 330, i: 1.1, c: '#ffe6a8', z: .4, reach: .2 }, { x: 500, y: 500, r: 420, i: .75, c: '#ffc070', z: .9, reach: .3 }] });
  /* a long way down: the boards */
  on.sheet(.95, 21, 1.5, function (p) {
    p.cut(R(X0, 70, W, 700), { fill: '#7a5444', lift: 0, curl: .04 }); for (i = 0; i < 24; i++) { var x = 60 + i * 62; p.ink('M' + x + ' 70 L' + (640 + (x - 640) * .74) + ' 700', { w: 2.4, even: 1, a: .6 }); } for (i = 0; i < 30; i++) { var a = (i * 53 % 24) * 62 + 60, y = 90 + (i * 97 % 560); p.ink('M' + (a + (640 - a) * .26 * (y - 70) / 630) + ' ' + y + ' L' + (a + 60 + (640 - a - 60) * .26 * (y - 70) / 630) + ' ' + y, { w: 2, even: 1, a: .5 }); }
    p.cut(E(470, 540, 210, 96), { fill: '#ffcf80', lift: 0, edge: 0, alpha: .2, grain: .3 });
  });
  on.sheet(.9, 23, 1.5, function (p) {
    /* three small steps, and a door, seen mostly from the top */
    p.cut('M404 414 L540 414 L552 440 L392 440 Z', { fill: '#94593a', lift: 4 }); var q = p.at(472, 512, .43); door(q, {});
    steps(p.at(472, 512), 128, 3, 13, { fill: '#96633e', out: 12 }); p.bloom(472, 460, 120, '#ffb04a', .5);
    /* and somebody very small, saying no with both arms */
    p.cut('M610 604 L820 640 L824 650 L612 618 Z', { fill: '#1a1230', lift: 0, edge: 0, alpha: .5 }); alive(p.at(606, 610, .52), PARDOE, { rod: false, look: .5, brow: 7, mouth: 'open', l: [86, -6], r: [-86, 6] });
  }, null, [370, 380, 480, 280]);
  /* what holds everything up */
  on.sheet(.6, 27, 3, function (p) {
    p.cut('M80 70 L250 70 L190 770 L80 770 Z', { fill: '#453a56', lift: 8 }); p.cut('M1470 70 L1330 70 L1382 770 L1470 770 Z', { fill: '#453a56', lift: 8 }); for (i = 0; i < 5; i++) { p.cut(poly([[80, 150 + i * 120], [240 - i * 10, 140 + i * 120], [239 - i * 10, 158 + i * 120], [80, 170 + i * 120]]), { fill: '#5b4c68', lift: 3 }); p.cut(poly([[1470, 150 + i * 120], [1338 + i * 9, 140 + i * 120], [1339 + i * 9, 158 + i * 120], [1470, 170 + i * 120]]), { fill: '#5b4c68', lift: 3 }); }
    [[300, 356], [376, 414], [1210, 1130], [1276, 1172], [700, 672], [1160, 1096]].forEach(function (q) { p.ink('M' + q[0] + ' 60 L' + q[1] + ' 640', { w: 4.5, even: 1, c: '#c09a5e', a: 1, atop: false }); }); coil(p.at(214, 300), 1.2); coil(p.at(1362, 420), 1.2);
  });
  /* the moon, on one rope, most of which has gone */
  var m = on.sheet(.4, 31, 5, function (p) {
    p.ink('M' + (MX + 4) + ' 40 L' + (MX + 2) + ' ' + (112 + up), { w: 11, even: 1, c: '#c9a066', a: 1, atop: false }); p.ink('M' + (MX + 1) + ' ' + (150 + up) + ' L' + MX + ' ' + (MY - MR + 6), { w: 11, even: 1, c: '#c9a066', a: 1, atop: false });
    [[-7, -20, -16], [7, 18, -10], [-3, -9, 12], [5, 11, 16]].forEach(function (q) { p.ink('M' + (MX + 3 + q[0] * .5) + ' ' + (108 + up) + ' Q' + (MX + q[0]) + ' ' + (122 + up) + ' ' + (MX + q[1]) + ' ' + (128 + up + q[2] * .4), { w: 2.4, even: 1, c: '#e2c48a', a: 1, atop: false }); p.ink('M' + (MX + 1 + q[0] * .5) + ' ' + (156 + up) + ' Q' + (MX + q[0]) + ' ' + (144 + up) + ' ' + (MX - q[1] * .9) + ' ' + (136 + up - q[2] * .4), { w: 2.4, even: 1, c: '#e2c48a', a: 1, atop: false }); }); p.at(0, up).ink('M' + (MX + 2) + ' 106 Q' + (MX + 5) + ' 130 ' + (MX + 1) + ' 156 M' + (MX - 1) + ' 106 Q' + (MX - 4) + ' 132 ' + (MX + 2) + ' 156', { w: 2.4, even: 1, c: '#e2c48a', a: 1, atop: false });
    p.cut(E(MX, MY, MR), { fill: '#d9b26a', lift: 6 }); p.cut(E(MX, MY, MR - 12), { fill: '#f7e6b4', lift: 2, to: '#e2b868' }); p.cut(E(MX + 6, MY - 4, MR - 34), { fill: '#fbf0c8', lift: 1 });
    for (i = 0; i < 26; i++) { var a = i / 26 * P.TAU; p.pin(MX + Math.cos(a) * (MR - 6), MY + Math.sin(a) * (MR - 6), 2.6); } p.ink('M' + (MX - 60) + ' ' + (MY - MR + 14) + ' L' + (MX - 66) + ' ' + (MY + MR - 14) + ' M' + (MX + 64) + ' ' + (MY - MR + 16) + ' L' + (MX + 60) + ' ' + (MY + MR - 16), { w: 2, even: 1, a: .3 });
    /* it has seen worse */
    p.cut(E(MX - 74, MY + 34, 30, 22), { fill: '#e08a6a', lift: 0, edge: 0, alpha: .5 }); p.cut(E(MX + 86, MY + 34, 30, 22), { fill: '#e08a6a', lift: 0, edge: 0, alpha: .5 });
    p.ink('M' + (MX - 100) + ' ' + (MY - 22) + ' Q' + (MX - 66) + ' ' + (MY + 2) + ' ' + (MX - 34) + ' ' + (MY - 20) + ' M' + (MX + 42) + ' ' + (MY - 20) + ' Q' + (MX + 76) + ' ' + (MY + 2) + ' ' + (MX + 110) + ' ' + (MY - 22), { w: 7, a: .9, c: '#6a3a2c' }); p.ink('M' + (MX - 104) + ' ' + (MY - 62) + ' Q' + (MX - 70) + ' ' + (MY - 84) + ' ' + (MX - 34) + ' ' + (MY - 64) + ' M' + (MX + 42) + ' ' + (MY - 64) + ' Q' + (MX + 78) + ' ' + (MY - 84) + ' ' + (MX + 112) + ' ' + (MY - 62), { w: 5, a: .7, c: '#8a5a34' });
    p.cut('M' + (MX + 4) + ' ' + (MY - 34) + ' Q' + (MX - 26) + ' ' + (MY + 26) + ' ' + (MX - 10) + ' ' + (MY + 40) + ' Q' + (MX + 12) + ' ' + (MY + 48) + ' ' + (MX + 22) + ' ' + (MY + 34) + ' Q' + (MX + 4) + ' ' + (MY + 30) + ' ' + (MX + 12) + ' ' + (MY - 30) + ' Z', { fill: '#f0d08a', lift: 4 }); p.cut('M' + (MX - 36) + ' ' + (MY + 82) + ' Q' + (MX + 4) + ' ' + (MY + 72) + ' ' + (MX + 48) + ' ' + (MY + 82) + ' Q' + (MX + 6) + ' ' + (MY + 104) + ' ' + (MX - 36) + ' ' + (MY + 82) + ' Z', { fill: '#c9624a', lift: 1.4 }); p.ink('M' + (MX - 42) + ' ' + (MY + 80) + ' Q' + (MX + 6) + ' ' + (MY + 90) + ' ' + (MX + 54) + ' ' + (MY + 78), { w: 3, a: .8, c: '#6a2a24' });
    p.bloom(MX, MY, 420, '#ffe6a8', .16, true);
  }, null, [MX - MR - 10, 40, MR * 2 + 20, MY + MR - 30]);
  move(m, [{ transform: 'rotate(-1.6deg)' }, { transform: 'rotate(1.8deg)' }], 3800, { at: [MX, 40], ease: 'ease-in-out', back: true });
  /* a bridge one plank wide, with a rope to hold on to, if you like */
  on.sheet(.22, 41, 7, function (p) {
    p.cut('M80 690 L1470 684 L1470 712 L80 720 Z', { fill: '#a5724a', lift: 7 }); p.cut('M80 720 L1470 712 L1470 730 L80 740 Z', { fill: '#6d4630', lift: 2 }); p.ink('M96 704 L1460 697', { w: 2.4, even: 1, a: .5 }); [130, 700, 1060, 1420].forEach(function (x) { p.cut(R(x - 7, 560, 14, 150), { fill: '#7d5238', lift: 4 }); p.ink(E(x, 572, 9, 6), { w: 4, even: 1, c: '#c9a066', a: 1 }); }); p.ink('M80 580 Q100 566 130 572 Q420 640 700 572 Q880 624 1060 572 Q1240 632 1420 572 L1470 580', { w: 6, even: 1, c: '#c9a066', a: 1, atop: false });
  }, null, [X0, 550, W, 200]);
} };

/* =====================================================================================
   Marrow Point: a rock, a lamp, a storm. All of it home-made. */
root.Scenes['house/rock'] = { sun: [800, 180], spot: [398, 704], goat: { x: 1196, y: 704, s: 1 }, draw: function (on) {
  var i, LX = 822, LY = 208;
  relight(on, { candles: .5, spot: .8, near: '#38406c', back: '#2c3566', lamps: [{ x: LX, y: LY, r: 620, i: .85, c: '#ffe2a0' }, { x: 800, y: 560, r: 340, i: .6, c: '#ffb45e', z: .4, reach: .3 }] });
  on.sheet(.95, 21, .5, function (p) {
    p.cut(R(X0, 70, W, 600), { fill: '#28325c', lift: 0, curl: .05 }); [[250, 200, 150], [1240, 176, 180], [1050, 260, 110], [420, 290, 120]].forEach(function (c) { p.cut(S.leafy(p.s.r, c[0], c[1], c[2], c[2] * .3, 12, 26), { fill: '#3d487a', lift: 5 }); p.ink('M' + (c[0] - 30) + ' ' + (c[1] - c[2] * .28) + ' L' + (c[0] - 30) + ' 60 M' + (c[0] + 40) + ' ' + (c[1] - c[2] * .28) + ' L' + (c[0] + 40) + ' 60', { w: 1.8, even: 1, c: '#8a97c0', a: .6 }); });
  });
  /* the beam. Somebody is turning a handle */
  [0, 1].forEach(function (k) {
    var b = on.sheet(.8, 25 + k, 0, function (p) { p.cut('M' + LX + ' ' + (LY - 8) + ' L' + LX + ' ' + (LY + 8) + ' L' + (k ? 1500 : 130) + ' ' + (LY + 120) + ' L' + (k ? 1500 : 130) + ' ' + (LY - 60) + ' Z', { fill: '#ffe9ae', lift: 0, edge: 0, grain: 0, curl: 0, alpha: .3 }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null, blur: 6 }, [k ? LX - 10 : 130, LY - 70, 690, 200]);
    move(b, k ? [{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'scaleX(0)', opacity: 0, offset: .5 }, { transform: 'scaleX(1)', opacity: 1, offset: .75 }, { transform: 'scaleX(0)', opacity: 0 }] : [{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1, offset: .25 }, { transform: 'scaleX(0)', opacity: 0, offset: .5 }, { transform: 'scaleX(0)', opacity: 0 }], 9000, { at: [LX, LY], ease: 'ease-in-out' });
  });
  /* rain, on strings */
  on.sheet(.7, 29, 2, function (p) { var r = p.s.r, d = '', e = ''; for (i = 0; i < 46; i++) { var x = 120 + i * 29 + r() * 8; if (x > 690 && x < 950) continue; d += 'M' + x + ' 60 L' + (x - 3) + ' ' + (430 + r() * 170) + ' '; for (var y = 90 + r() * 40; y < 560; y += 46 + r() * 40) e += 'M' + (x - 1) + ' ' + y + ' Q' + (x + 6) + ' ' + (y + 13) + ' ' + (x - 1) + ' ' + (y + 17) + ' Q' + (x - 8) + ' ' + (y + 13) + ' ' + (x - 1) + ' ' + y + ' Z '; } p.ink(d, { w: 1.2, even: 1, c: '#a9b6de', a: .6, atop: false, jit: 0 }); p.cut(e, { fill: '#bcd0f6', lift: 1.2, over: 1, facet: 4 }); }, null, [110, 60, 1330, 560]);
  /* the lighthouse, which is patched canvas, and leans */
  on.sheet(.46, 33, 3, function (p) {
    var q = p.at(806, 640, 1, 2.4), cs = ['#d9cdb4', '#c0564a', '#e2d6bc', '#b04a42', '#d2c4a8', '#c0564a'], n = 6;
    for (i = 0; i < n; i++) { var a = i / n, b = (i + 1) / n, w0 = 128 - 58 * a, w1 = 128 - 58 * b; q.cut(poly([[-w0, -390 * a + 4], [w0, -390 * a + 4], [w1, -390 * b], [-w1, -390 * b]]), { fill: cs[i], lift: 2.4, wash: 1.4 }); q.ink('M' + (-w1 + 4) + ' ' + (-390 * b + 4) + ' L' + (w1 - 4) + ' ' + (-390 * b + 4), { w: 2, a: .4, even: 1 }); }
    q.hatch('M20 0 L128 0 L70 -390 L12 -390 Z', { a: 84, gap: 7, w: 1.6, k: .3 }); [[-52, -300, 46, 34, '#8a97a8', -8], [40, -236, 40, 40, '#d9b26a', 6], [74, -110, 44, 34, '#8a97a8', 10], [-84, -160, 36, 44, '#d9b26a', -4]].forEach(function (v) { var e = q.at(v[0], v[1], 1, v[5]), w = v[2] / 2, h = v[3] / 2, d = '', x; e.cut(R(-w, -h, v[2], v[3]), { fill: v[4], lift: 1.6 }); for (x = -w + 5; x < w; x += 9) d += 'M' + x + ' ' + (-h - 4) + ' L' + (x + 1) + ' ' + (-h + 4) + ' M' + x + ' ' + (h + 4) + ' L' + (x + 1) + ' ' + (h - 4) + ' '; e.ink(d, { w: 1.7, even: 1, a: .7 }); });
    q.cut('M-88 -388 L88 -388 L82 -406 L-82 -406 Z', { fill: '#7a4a34', lift: 5 }); for (i = 0; i < 8; i++) q.cut(R(-76 + i * 20.4, -432, 5, 28), { fill: '#7a4a34', lift: 2 }); q.cut(R(-82, -438, 164, 7), { fill: '#94593a', lift: 2 });
    q.cut('M-54 -406 L-54 -470 L54 -470 L54 -406 Z', { fill: '#2c2a48', lift: 1 }); q.cut('M-66 -470 L0 -520 L66 -470 Z', { fill: '#b04a42', lift: 5 });
    /* the lamp is a painted moon. It's been in every play here since the first */
    q.cut(E(0, -438, 31), { fill: '#fbeebb', lift: 2 }); q.ink('M-14 -442 Q-9 -437 -4 -442 M5 -442 Q10 -437 15 -442 M-9 -426 Q1 -419 11 -427', { w: 2.6, c: '#8a5a34', a: .9 }); p.bloom(LX, LY, 170, '#ffe9ae', .7, true); q.ink('M-27 -406 L-27 -470 M27 -406 L27 -470', { w: 4, even: 1, c: '#7a4a34', a: 1 });
    door(p.at(800, 606, .86), {}); p.bloom(800, 520, 150, '#ffb45e', .3);
  }, null, [650, 110, 330, 540]);
  /* the rock: a trunk, with a cloth on it */
  on.sheet(.36, 37, 0, function (p) {
    p.cut('M578 700 C586 650 620 622 668 612 L940 608 C1000 616 1034 654 1046 700 Z', { fill: '#7f859c', lift: 6, to: '#a3a8bc' }); p.ink('M640 624 Q628 660 612 698 M720 612 Q716 650 700 698 M880 610 Q892 654 890 698 M970 620 Q990 660 998 698', { w: 3, a: .4 }); p.cut('M930 640 L1040 640 L1060 700 L934 700 Z', { fill: '#7a4a30', lift: 2 }); p.cut('M930 652 L1044 652 L1048 664 L931 664 Z M976 640 L990 640 L994 700 L979 700 Z', { fill: '#d9a441', lift: 1.6 }); p.cut('M900 604 C950 606 990 624 1006 650 C980 640 960 662 930 700 L880 700 Z', { fill: '#8d93aa', lift: 4 });
  }, null, [570, 596, 500, 110]);
  /* the sea, in two rows, on sticks */
  function sea(z, seed, y, h, c, dir, ms) {
    var s = on.sheet(z, seed, z * 4, function (p) {
      var d = 'M40 ' + (y + 90), x, w = 92; for (x = 40; x < 1500; x += w) d += (x === 40 ? ' L' : ' L') + x + ' ' + y + ' C' + (x + w * .3) + ' ' + (y - h * .1) + ' ' + (x + w * .42) + ' ' + (y - h) + ' ' + (x + w * .74) + ' ' + (y - h * .9) + ' C' + (x + w * .92) + ' ' + (y - h * .8) + ' ' + (x + w * .9) + ' ' + (y - h * .42) + ' ' + (x + w * .72) + ' ' + (y - h * .46) + ' C' + (x + w * .7) + ' ' + (y - h * .1) + ' ' + (x + w * .86) + ' ' + y + ' ' + (x + w) + ' ' + y; p.cut(d + ' L1500 ' + (y + 90) + ' Z', { fill: c, lift: 5, to: mix(c, '#d9ecff', .35) });
      for (x = 40; x < 1500; x += w) { p.ink('M' + (x + w * .2) + ' ' + (y - h * .02) + ' Q' + (x + w * .42) + ' ' + (y - h * .66) + ' ' + (x + w * .7) + ' ' + (y - h * .74), { w: 3.4, c: '#eaf6ff', a: .6 }); p.ink('M' + (x + 8) + ' ' + (y + 22) + ' Q' + (x + 40) + ' ' + (y + 10) + ' ' + (x + 76) + ' ' + (y + 24), { w: 2.4, c: '#dcefff', a: .4 }); }
    }, null, [40, y - h - 6, 1460, h + 80]);
    move(s, [{ transform: 'translate(' + -26 * dir + 'px,0)' }, { transform: 'translate(0,-9px)', offset: .5 }, { transform: 'translate(' + 26 * dir + 'px,0)' }], ms, { at: [770, y], ease: 'ease-in-out', back: true });
  }
  sea(.3, 43, 690, 44, '#3f6ea5', 1, 2600);
  boards(on, 706, '#9a6a48', { back: null, shadow: null }, { grooves: 3 });
  sea(.18, 47, 744, 40, '#5a8fc4', -1, 2300);
} };
})(window);
