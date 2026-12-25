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
})(window);
