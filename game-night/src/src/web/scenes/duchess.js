/* duchess.js: the eight places of "The Duchess Has a Cold", registered as kit/scene.js asks.
   One lamp to a scene. Everybody and everything that turns up twice is cut once, at the top. */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre, I = S.INK, mix = P.mix, rgba = P.rgba, E = P.Path.ellipse, R = P.Path.rect, poly = P.Path.poly;
var CALM = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
var GOLD = '#dd9a3c', GREEN = '#2f8a63', FLOOR = 634;

/* ---------- light ---------- the footlights stay (they're the clock), the sunset goes, and the
   scene brings its own lamps. o: near, far (what's left in the dark, at the front and at the back),
   lamps [{ x, y, r, i, c, sx, sy, z0, z1 }] each for the sheets between z0 and z1, foot, back */
function lampBy(on, o) {
  var rig = on.rig, f = o.foot === undefined ? 1 : o.foot;
  rig.sky = null;
  rig.ambient = function (z) { return mix(o.near, o.far, Math.max(0, Math.min(1, z))); };
  rig.lamps = function (z) {
    var out = [], u = Math.max(0, Math.min(1, z));
    this.candles.forEach(function (c) { if (c.on) out.push({ x: c.x, y: 742, r: 330 + 420 * u, i: (.80 - .66 * u) * f, c: '#ffbb7a' }); });
    o.lamps.forEach(function (l) { if (z >= (l.z0 === undefined ? -1 : l.z0) && z <= (l.z1 === undefined ? 2 : l.z1)) out.push({ x: l.x, y: l.y, r: l.r, i: l.i, c: l.c || '#ffa95e', sx: l.sx, sy: l.sy }); });
    if (z >= 0) out.push({ x: this.spot.x, y: this.spot.y, r: 210, sy: 1.2, i: .34 * (1 - u), c: '#fff0cf' });
    return out;
  };
  rig.back = function (z) { return z > .1 ? rgba(o.back || '#ffb27a', (o.rim || .30)) : null; };
  rig.foot = function (z) { return z >= 0 ? rgba('#ffd59a', .36 * f * (1 - z)) : null; };
}
/* ---------- moving ---------- only what the scene says moves. ox, oy: the point it turns about */
function move(s, frames, ms, ox, oy, o) {
  o = o || {}; s.el.style.transformOrigin = (ox - s.x + s.pad) + 'px ' + (oy - s.y + s.pad) + 'px';
  if (CALM || !s.el.animate) return s;
  s.keep = true; s.el.animate(frames, { duration: ms, iterations: Infinity, easing: o.ease || 'ease-in-out', delay: -(o.at || 0) * ms }); return s;
}
/* a shadow on a wall: one flat dark thing, a little soft. draw(pen) cuts it in black */
function shadow(on, box, c, a, blur, draw) {
  var s = new P.Sheet({ x: box[0], y: box[1], w: box[2], h: box[3], pad: 24, seed: 5 });
  T.job(function () {
    draw(s.pen); s.late = []; var g = s.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = rgba(c, a); g.fillRect(0, 0, s.c.width, s.c.height); g.restore();
    s.light(null, { blur: blur });
  });
  return on.put(s, 2);
}
var FLAT = { fill: '#000', lift: 0, edge: 0, grain: 0, curl: 0 };
function flat(p, d) { p.cut(d, FLAT); }

/* ---------- the gold heron of Hither ---------- 100 high, standing at 0,0, looking right */
var HERON = 'M46 -81 L15 -90 Q9 -97 1 -94 L-24 -101 L-9 -92 L-22 -91 L-3 -86 C-8 -78 1 -72 3 -65 C4 -59 -4 -57 -12 -54 C-26 -48 -36 -36 -46 -20 L-33 -25 L-36 -16 L-20 -24 C-8 -21 6 -25 13 -36 C19 -46 18 -58 13 -67 C10 -73 4 -77 9 -83 Q13 -85 18 -84 Z';
var LEGS = 'M-3 -27 L1 -27 L2 -14 L4 -13 L2.5 -10 L3 -2 L11 0 L-6 0 L-.5 -2 L-.5 -11 Z M4 -26 L8 -28 L15 -17 L4 -10 L6 -5 L1 -9 L10 -17 Z';
function heron(p, o) {
  o = o || {}; var c = o.fill || GOLD, f = { fill: mix(c, '#3a1a10', .18), lift: o.lift === undefined ? 2 : o.lift, over: o.over, edge: o.edge };
  p.cut(LEGS, f); p.cut(HERON, { fill: c, lift: f.lift, over: o.over, edge: o.edge, to: o.to });
  if (o.small) return;
  p.cut('M6 -52 C-6 -54 -22 -42 -34 -24 L-24 -29 L-25 -22 L-14 -29 L-14 -23 C-2 -28 8 -38 6 -52 Z', { fill: mix(c, '#fff0c0', .22), lift: f.lift * .8, over: o.over });
  p.cut(E(9, -89.5, 1.8), { fill: '#2a120c', lift: 0, edge: 0, grain: 0 }); p.ink('M44 -81.4 L17 -86.6', { w: 1.2, a: .7 });
}

/* ---------- the Duchess's dress ---------- held by the shoulders; the hem at 0,0 */
var DRESS = 'M-15 -233 Q0 -218 15 -233 L36 -231 C64 -229 70 -202 60 -184 L74 -122 L54 -115 L38 -172 L25 -146 C46 -130 86 -70 104 0 Q84 9 62 0 Q40 10 20 1 Q0 9 -20 1 Q-42 10 -62 0 Q-84 9 -104 0 C-86 -70 -46 -130 -25 -146 L-38 -172 L-54 -115 L-74 -122 L-60 -184 C-70 -202 -64 -229 -36 -231 Z';
function dress(p) {
  p.cut(DRESS, { fill: GREEN, to: '#1f5a4a', lift: 4 });
  [[-1, -14, -60], [-1, -7, -26], [1, 7, 26], [1, 14, 60], [1, 19, 86], [-1, -19, -86]].forEach(function (f) { p.ink('M' + f[1] + ' -140 Q' + (f[2] * .45) + ' -80 ' + f[2] + ' -4', { w: 3, a: .42 }); });
  p.hatch('M25 -146 C46 -130 86 -70 104 0 L40 0 L10 -146 Z', { a: 72, gap: 6, w: 1.5, k: .32 });
  [[-1, 1], [1, 1]].forEach(function (s) { var k = s[0]; p.cut('M' + k * 34 + ' -229 C' + k * 62 + ' -227 ' + k * 68 + ' -202 ' + k * 58 + ' -184 Q' + k * 46 + ' -176 ' + k * 37 + ' -184 Z', { fill: mix(GREEN, '#fff', .08), lift: 2.5 }); p.ink('M' + k * 44 + ' -222 Q' + k * 52 + ' -204 ' + k * 47 + ' -184', { w: 2, a: .4 }); p.cut('M' + k * 55 + ' -118 L' + k * 74 + ' -125 L' + k * 80 + ' -112 L' + k * 70 + ' -115 L' + k * 66 + ' -106 L' + k * 60 + ' -112 L' + k * 52 + ' -107 Z', { fill: '#efe2c4', lift: 2 }); });
  p.cut('M-26 -149 Q0 -139 26 -149 L28 -139 Q0 -128 -28 -139 Z', { fill: GOLD, lift: 2 });
  p.cut('M-15 -233 Q0 -218 15 -233 L30 -246 L26 -224 L15 -212 L0 -205 L-15 -212 L-26 -224 L-30 -246 Z', { fill: '#efe2c4', lift: 3 });
  p.cut('M-104 -2 Q-84 7 -62 -2 Q-40 8 -20 -1 Q0 7 20 -1 Q42 8 62 -2 Q84 7 104 -2 L101 -13 Q80 -4 62 -13 Q42 -3 20 -12 Q0 -4 -20 -12 Q-42 -3 -62 -13 Q-82 -4 -101 -13 Z', { fill: GOLD, lift: 2 });
  heron(p.at(4, -32, .92), { lift: 3 });
}

/* ---------- the people ---------- one design each */
function as(who, more) { var o = {}, k; for (k in who) o[k] = who[k]; for (k in more) o[k] = more[k]; return o; }
/* Mr Pellow: neat, pale, folded */
var PELLOW = { coat: '#6d7a8c', to: '#3b3f56', legs: '#2a2436', h: 156, girth: .84, flare: 30, hem: -34, buttons: 5, skin: '#f3dfca', hair: '#8c8390', hairKind: 'none', look: .7, mouth: 'flat', brow: 1, nose: 11, arm: 70 };
function pellowHair(q) {
  q.cut('M-20 -20 Q-24 -52 2 -53 Q22 -52 20 -26 L16 -36 Q10 -44 -6 -42 Q-14 -40 -15 -22 Z', { fill: '#ddd5d6', lift: 2 }); q.ink('M-4 -51 Q-14 -44 -16 -30', { w: 1.4, a: .5 }); q.ink('M0 -51 Q14 -48 18 -34', { w: 1.2, a: .4 });
}
function pellow(p, o) {
  var w = as(PELLOW, o), L = w.look, sh = -w.h;
  S.person(p, w);
  p.cut('M-13 ' + (sh - 3) + ' L13 ' + (sh - 3) + ' L9 ' + (sh + 9) + ' L15 ' + (sh + 30) + ' L0 ' + (sh + 40) + ' L-13 ' + (sh + 30) + ' L-8 ' + (sh + 9) + ' Z', { fill: '#f6ead2', lift: 2 }); p.ink('M-8 ' + (sh + 8) + ' Q0 ' + (sh + 13) + ' 8 ' + (sh + 8), { w: 1.6, a: .5 }); p.pin(1, sh + 11, 2.4);
  pellowHair(p.at(L * 3, sh - 8, w.head || 1));
}

/* ================= 1. the yard behind the great house ================= */
root.Scenes['duchess/yard'] = { sun: [1270, 384], spot: [600, 694], goat: { x: 1110, y: 690, s: 1, flip: true }, draw: function (on) {
  var LAMP = [453, 522];
  lampBy(on, { near: '#34355e', far: '#1b2148', back: '#9fb4ff', rim: .3, foot: .82, lamps: [
    { x: LAMP[0], y: LAMP[1], r: 640, i: 1, z1: .45 }, { x: 985, y: 420, r: 460, i: 1, z0: .6, z1: .8, c: '#ffab55' }, { x: 960, y: 480, r: 330, i: .8, z0: .6, z1: .8, c: '#ff9a48' }, { x: 640, y: 660, r: 380, i: .5, z0: .6, z1: .8, c: '#ff9650' }, { x: 1270, y: 380, r: 260, i: .6, z0: .46, z1: .55, c: '#9fb4ff' } ] });
  on.far(function () {
    on.put(T.sky({ x: 90, y: 70, w: 1360, h: 570, sun: [1270, 2600], seed: 31, stars: 60, bands: [['#0d1533', 0], ['#142350', .2], ['#1d3465', .38], ['#2a4678', .54], ['#3b5a8a', .68], ['#54709a', .8]], clouds: [[.12, .34, .4, 18, '#2c4474', .7], [.86, .42, .3, 12, '#48639a', .7], [.93, .66, .3, 14, '#6d86b0', .55]] }), 0);
    on.sheet(1, 7, 1, function (p) { p.cut(E(1272, 384, 74), { fill: '#f1ecda', lift: 0, edge: .4 }); p.cut(E(1254, 366, 15, 12), { fill: '#d9d6cc', lift: 0, edge: .2 }); p.cut(E(1296, 404, 20, 16), { fill: '#d9d6cc', lift: 0, edge: .2 }); p.cut(E(1284, 352, 8), { fill: '#d9d6cc', lift: 0, edge: .2 }); p.bloom(1272, 384, 190, '#b9caff', .5, true); }, { ambient: '#e9ecff', back: null, foot: null, shadow: null }, [1150, 250, 250, 260]);
  });

  /* a garden wall, and what's left of the trees */
  on.sheet(.8, 9, 1.5, function (p) {
    [[236, 1.5], [330, 1.15], [500, 1.7]].forEach(function (t) { S.tree(p.at(t[0], 640, t[1]), { kind: 'bare', h: 230, trunk: '#4a5078' }); });
    p.cut('M150 640 L150 560 L560 556 L560 640 Z', { fill: '#7c82a0', lift: 3 }); p.cut('M150 562 L150 550 L560 546 L560 559 Z', { fill: '#9298b4', lift: 3 });
  }, null, [150, 230, 410, 410]);

  /* the house: rows of shut windows, and one that isn't */
  on.sheet(.7, 11, 2, function (p) {
    p.cut('M552 640 L552 60 L1176 60 L1176 640 Z', { fill: '#b8aa9c', lift: 0, curl: .06 });
    p.cut('M540 176 L1190 176 L1186 160 L546 160 Z', { fill: '#c9bba8', lift: 4 });
    var i, j, d = '';
    for (i = 0; i < 9; i++) for (j = 0; j < 9; j++) { var bx = 566 + j * 70 + (i % 2) * 34, by = 196 + i * 50; if ((i * 5 + j * 3) % 4 < 2) d += 'M' + bx + ' ' + by + ' L' + (bx + 30) + ' ' + by + ' '; }
    p.ink(d, { w: 2, a: .3, jit: .8 });
    for (i = 0; i < 12; i++) [[552, 1], [1176, -1]].forEach(function (q) { var w = i % 2 ? 20 : 30; p.cut(R(q[1] > 0 ? q[0] : q[0] - w, 184 + i * 38, w, 35), { fill: '#cabda9', lift: 1.5 }); });
    for (i = 0; i < 5; i++) for (j = 0; j < 3; j++) {
      if (i === 0 && j < 2) continue; var x = 636 + i * 116, y = 212 + j * 142;
      p.cut(R(x - 34, y - 8, 68, 102), { fill: '#cfc2ae', lift: 2 }); p.cut('M' + (x - 40) + ' ' + (y + 94) + ' L' + (x + 40) + ' ' + (y + 94) + ' L' + (x + 37) + ' ' + (y + 103) + ' L' + (x - 37) + ' ' + (y + 103) + ' Z', { fill: '#d8cbb4', lift: 3 });
      p.cut(R(x - 27, y, 26, 86), { fill: '#5a6a5e', lift: 1.5 }); p.cut(R(x + 1, y, 26, 86), { fill: '#526256', lift: 1.5 });
      var sl = ''; for (var k = 0; k < 8; k++) sl += 'M' + (x - 23) + ' ' + (y + 9 + k * 10) + ' L' + (x - 5) + ' ' + (y + 9 + k * 10) + ' M' + (x + 5) + ' ' + (y + 9 + k * 10) + ' L' + (x + 23) + ' ' + (y + 9 + k * 10) + ' '; p.ink(sl, { w: 2, a: .55, even: 1 });
    }
    /* the one everybody is watching */
    var tall = 'M600 436 L600 236 Q602 196 636 196 Q670 196 672 236 L672 436 Z';
    p.cut('M590 444 L590 234 Q594 184 636 184 Q678 184 682 234 L682 444 Z', { fill: '#c6bbb0', lift: 3 }); p.cut(tall, { fill: '#26315c', lift: 0 });
    p.lit(tall, { c: '#2c417c', c2: '#0f1636', halo: 0, i: .55, ox: .6, oy: -.7, bars: ['M636 196 L636 436', 'M600 250 L672 250', 'M600 312 L672 312', 'M600 374 L672 374'], bw: 4, bc: '#5c5a70' });
    p.cut('M584 444 L688 444 L684 456 L588 456 Z', { fill: '#d0c5b6', lift: 4 });
  }, null, [540, 60, 650, 590]);

  /* what the lantern makes of the dress. Look twice at whose head that is. */
  var sh = shadow(on, [820, 150, 430, 500], '#0b0720', .84, 2.2, function (p) {
    var q = p.at(1030, 640);
    flat(q, 'M-186 6 C-176 -90 -110 -164 -26 -204 C-32 -214 -36 -224 -38 -234 L-84 -206 C-100 -198 -116 -206 -112 -222 C-106 -240 -92 -256 -76 -268 C-96 -296 -72 -328 -38 -328 L-18 -332 L-12 -350 L26 -350 L22 -332 L42 -328 C76 -328 98 -296 80 -268 C96 -256 110 -240 116 -222 C120 -206 104 -198 88 -206 L42 -234 C40 -224 36 -214 32 -204 C116 -164 186 -90 202 6 Z');
    /* a long face, a beard, two horns */
    flat(q, 'M22 -334 L34 -382 C30 -404 10 -416 -10 -410 C-26 -406 -40 -394 -56 -382 C-68 -374 -72 -364 -66 -358 C-58 -352 -46 -356 -34 -354 L-40 -330 L-30 -342 L-26 -326 L-20 -344 L-12 -338 Z');
    flat(q, 'M-6 -404 C-10 -436 6 -470 40 -482 C18 -462 10 -436 14 -402 Z M8 -402 C14 -430 36 -452 66 -456 C44 -444 30 -424 28 -396 Z M20 -396 C34 -402 52 -396 62 -382 C48 -376 34 -376 22 -384 Z');
  });
  move(sh, [{ transform: 'skewX(-1.6deg) scale(1,1)' }, { transform: 'skewX(1.8deg) scale(1.015,1.02)' }, { transform: 'skewX(-1.6deg) scale(1,1)' }], 5200, 1030, 640);

  /* the wall, and the gate with the heron on it */
  on.sheet(.5, 13, 3, function (p) {
    var i, d = '';
    p.cut('M1168 640 L1168 498 L1206 498 L1206 640 Z', { fill: '#8a8ca2', lift: 3 });
    p.cut('M1338 640 L1338 498 L1460 498 L1460 640 Z', { fill: '#8a8ca2', lift: 3 }); p.cut('M1330 500 L1330 486 L1460 486 L1460 500 Z', { fill: '#a2a3b2', lift: 3 });
    [1204, 1344].forEach(function (x) { p.cut(R(x - 13, 462, 26, 178), { fill: '#9798aa', lift: 4 }); p.cut('M' + (x - 19) + ' 464 L' + (x - 14) + ' 450 L' + (x + 14) + ' 450 L' + (x + 19) + ' 464 Z', { fill: '#b0afbb', lift: 3 }); p.cut(E(x, 440, 11), { fill: '#b0afbb', lift: 3 }); });
    for (i = 0; i < 9; i++) { var x = 1224 + i * 12.6; d += R(x - 1.6, 512 - 26 * Math.sin(Math.PI * (i + .5) / 9), 3.2, 124) + ' M' + (x - 4) + ' ' + (513 - 26 * Math.sin(Math.PI * (i + .5) / 9)) + ' L' + x + ' ' + (498 - 26 * Math.sin(Math.PI * (i + .5) / 9)) + ' L' + (x + 4) + ' ' + (513 - 26 * Math.sin(Math.PI * (i + .5) / 9)) + ' Z '; }
    p.cut(d, { fill: '#2b3040', lift: 2 }); p.cut(R(1217, 530, 114, 5) + ' ' + R(1217, 618, 114, 5), { fill: '#2b3040', lift: 2 });
    p.cut('M1252 486 L1296 486 L1290 474 L1258 474 Z', { fill: GOLD, lift: 2 }); heron(p.at(1272, 476, 1.42), { lift: 3 }); p.bloom(1280, 400, 90, '#ffd9a0', .28);
  }, null, [1160, 320, 300, 330]);

  /* cobbles */
  on.sheet(.22, 41, 0, function (p) {
    var y = FLOOR, row, r = p.s.r; p.cut(R(90, FLOOR, 1360, 128), { fill: '#4a4456', lift: 0, edge: 0, curl: 0 });
    for (row = 0; row < 6; row++) { var h = 11 + row * 4.6, w = 26 + row * 8, x = 84 - r() * w, d = ''; while (x < 1456) { var a = w * (.75 + r() * .5); d += E(x + a / 2, y + h / 2 + 1, a / 2 - 1.4, h / 2 - .6) + ' '; x += a; } p.cut(d, { fill: mix('#8d8494', '#6d6478', (row % 3) * .4), lift: 1.6, curl: 0, facet: 5 }); y += h; }
    T.footShadow(p, 372, 694, 230, .8); T.footShadow(p, 830, 694, 170, .8); T.footShadow(p, 1050, 660, 200, .6);
  }, { back: null, shadow: null }, [90, 630, 1360, 132]);

  /* the wagon, shut up for the night. The stage in its side is dark: nobody's on yet. */
  on.sheet(.3, 71, 5, function (p, s) {
    var q = p.at(318, 690, 1); S.wagon(q, {});
    s.late.push(function () {
      q.cut('M-82 -80 L-86 -158 Q-84 -184 3 -184 Q90 -184 92 -158 L88 -80 Z', { fill: '#1d1226', lift: 0 });
      q.cut('M-70 -164 L78 -166 L78 -163 L-70 -161 Z', { fill: '#5b3524', lift: 1 });
      [[-52, '#4a2436', 34], [-26, '#3a3a5c', 46], [6, '#58302c', 40], [34, '#2f4a48', 52], [60, '#4a2c4c', 36]].forEach(function (c) { q.cut('M' + (c[0] - 4) + ' -163 L' + (c[0] + 4) + ' -163 L' + (c[0] + 13) + ' -152 L' + (c[0] + 15) + ' ' + (-150 + c[2]) + ' L' + (c[0] - 14) + ' ' + (-149 + c[2]) + ' L' + (c[0] - 12) + ' -152 Z', { fill: c[1], lift: 1.5 }); });
      [-1, 1].forEach(function (k) { for (var j = 0; j < 3; j++) { var x = 3 + k * (88 - j * 9), y0 = -182 - j; q.cut('M' + x + ' ' + y0 + ' L' + (x - k * 11) + ' ' + (y0 - 1) + ' Q' + (x - k * (13 - j * 1.5)) + ' -124 ' + (x - k * (1 - j)) + ' -108 Q' + (x - k * (8 - j * 2)) + ' -92 ' + (x - k * 8) + ' -80 L' + (x + k * 2) + ' -80 Z', { fill: j % 2 ? '#6e2a24' : '#8a7a68', lift: 1.8 }); } });
      var d = 'M-88 -188 L95 -188 L94 -170'; for (var j = 0; j < 8; j++) { var a = 94 - j * 22.6; d += ' Q' + (a - 11) + ' -152 ' + (a - 22.6) + ' -170'; } q.cut(d + ' Z', { fill: '#a5382a', lift: 2.5 });
      p.bloom(LAMP[0] + 17, LAMP[1], 150, '#ffb04e', .5, true);
    });
  }, null, [150, 395, 400, 300]);

  /* Mr Pellow, and nobody in the dress */
  on.puppet(846, 692, 330, 320, .16, 23, function (p) {
    pellow(p.at(-66, 0, 1.3), { look: .55, l: [-62, -34], r: [-76, -14], rod: 40 });
    p.cut(R(38, -60, 5, 84), { fill: '#b98a4e', lift: 2, facet: 40 });
    dress(p.at(44, 2, 1.08, 1.5));
    [[8, -247], [84, -245]].forEach(function (h) { for (var i = 0; i < 4; i++) p.cut(E(h[0] - 6 + i * 5, h[1] + (i % 3 ? 0 : 2), 3, 7), { fill: '#f6ead2', lift: 1.5 }); });
  });
} };

/* ---------- three guests ---------- as seen from behind (stairs), and from in front (table) */
var DUKE = '#33678c', RED = '#bf3a2e', BLACK = '#2b2632';
function boatHat(q, c) {                   /* the Archduke's: broad in the beam, with a pennant */
  q.cut('M-46 -34 Q-52 -52 -58 -62 Q-26 -50 -16 -66 Q0 -82 16 -66 Q26 -50 58 -62 Q52 -52 46 -34 Q0 -24 -46 -34 Z', { fill: c || '#274a68', lift: 3 }); q.cut('M-48 -42 Q0 -30 48 -42 L46 -34 Q0 -23 -46 -34 Z', { fill: '#e9dcc0', lift: 1.5 });
  q.cut('M14 -64 L18 -96 Q38 -98 50 -88 Q38 -84 24 -82 L20 -62 Z', { fill: '#e9dcc0', lift: 2.5 }); q.cut(E(15, -58, 6), { fill: I.madder, lift: 1.5 });
}
function shako(q, s) {                     /* the General's: upright, and so is what's under it */
  q.cut('M-20 -36 L-24 -84 Q0 -92 24 -84 L20 -36 Q0 -44 -20 -36 Z', { fill: '#3a3048', lift: 3 }); q.cut('M-25 -84 Q0 -93 25 -84 L24 -76 Q0 -85 -24 -76 Z', { fill: GOLD, lift: 1.5 }); q.cut('M-21 -42 Q0 -50 21 -42 L22 -34 Q0 -43 -22 -34 Z', { fill: GOLD, lift: 1.5 });
  q.cut('M' + (s || 0) * 6 + ' -78 C-10 -96 -9 -122 4 -134 C16 -120 16 -96 6 -78 Z', { fill: '#f3e2bd', lift: 2.5 }); q.cut(E((s || 0) * 6, -64, 8), { fill: GOLD, lift: 2 });
}
function topper(q, s) {                    /* the Baron's: with the black ribbon that goes with it */
  s = s || 1; q.cut('M' + -s * 18 + ' -50 C' + -s * 34 + ' -30 ' + -s * 22 + ' -12 ' + -s * 40 + ' 12 L' + -s * 30 + ' 10 L' + -s * 26 + ' 20 C' + -s * 12 + ' -6 ' + -s * 22 + ' -26 ' + -s * 8 + ' -44 Z', { fill: '#453a4e', lift: 2 });
  q.cut('M-23 -38 L-27 -102 Q0 -110 28 -101 L23 -38 Q0 -46 -23 -38 Z', { fill: '#2f2938', lift: 3 }); q.hatch('M6 -40 L8 -106 L28 -101 L23 -38 Z', { a: 84, gap: 4, w: 1.4, k: .5 }); q.cut('M-24 -46 Q0 -54 24 -46 L25 -62 Q0 -70 -25 -62 Z', { fill: '#51465c', lift: 1.2 });
  q.cut('M-42 -42 Q0 -56 42 -42 Q44 -33 36 -34 Q0 -46 -36 -34 Q-44 -33 -42 -42 Z', { fill: '#2f2938', lift: 3 });
}
function bootsFrom(p, x, k, c) { p.cut('M' + (x - k * 5) + ' -96 L' + (x + k * 15) + ' -52 L' + (x + k * 6) + ' -10 L' + (x + k * 22) + ' -4 L' + (x + k * 22) + ' 2 L' + (x - k * 10) + ' 2 L' + (x - k * 6) + ' -50 L' + (x - k * 26) + ' -92 Z', { fill: c, lift: 2 }); }
/* backs. feet at 0,0 */
function dukeBack(p) {                     /* with his knees bent, in case the floor goes */
  bootsFrom(p, -30, -1, '#3a2b2c'); bootsFrom(p, 30, 1, '#3a2b2c');
  S.limb(p, -56, -196, 26, -34, 78, 27, mix(DUKE, '#000', .12), '#c98a62', { cuff: '#e9dcc0' }); S.limb(p, 56, -196, -26, 34, 78, 27, DUKE, '#c98a62', { cuff: '#e9dcc0' });
  p.cut('M-30 -216 Q0 -226 30 -216 C62 -210 68 -190 66 -170 C64 -140 60 -110 74 -66 L34 -76 L4 -62 L2 -100 L-4 -62 L-34 -76 L-74 -66 C-60 -110 -64 -140 -66 -170 C-68 -190 -62 -210 -30 -216 Z', { fill: DUKE, lift: 4, to: '#27506e' });
  p.ink('M0 -214 L0 -100', { w: 2.4, a: .5 }); p.ink('M-40 -200 Q-46 -140 -50 -76', { w: 2.2, a: .4 }); p.ink('M40 -200 Q46 -140 50 -76', { w: 2.2, a: .4 }); p.pin(-13, -112, 4); p.pin(13, -112, 4);
  p.cut('M-66 -128 Q0 -116 66 -128 L66 -114 Q0 -102 -66 -114 Z', { fill: '#e9dcc0', lift: 2 });
  [-1, 1].forEach(function (k) { p.cut('M' + k * 34 + ' -214 Q' + k * 74 + ' -214 ' + k * 80 + ' -188 L' + k * 73 + ' -178 L' + k * 69 + ' -188 L' + k * 62 + ' -178 L' + k * 57 + ' -190 L' + k * 50 + ' -182 Q' + k * 44 + ' -202 ' + k * 34 + ' -204 Z', { fill: GOLD, lift: 3 }); });
  var q = p.at(0, -224, 1.12); q.cut('M-15 8 L-14 -14 L14 -14 L15 8 Z', { fill: '#b57a56', lift: 1 }); q.cut('M-25 -30 Q-28 -4 -14 2 Q0 8 14 2 Q28 -4 25 -30 Z', { fill: '#5a3a28', lift: 2 }); q.cut(E(-26, -18, 5, 8), { fill: '#b57a56', lift: 1.5 }); q.cut(E(26, -18, 5, 8), { fill: '#b57a56', lift: 1.5 }); p.cut('M-30 -222 Q0 -234 30 -222 L32 -206 Q0 -216 -32 -206 Z', { fill: '#e9dcc0', lift: 2 });
  boatHat(q.at(0, 12));
}
function gristBack(p) {
  [-1, 1].forEach(function (k) { p.cut('M' + k * 6 + ' -90 L' + k * 28 + ' -90 L' + k * 24 + ' -6 L' + k * 36 + ' -2 L' + k * 36 + ' 2 L' + k * 8 + ' 2 Z', { fill: '#33283a', lift: 2 }); });
  p.cut('M-24 -212 Q0 -220 24 -212 Q46 -206 44 -180 L38 -132 C42 -100 54 -80 58 -58 Q0 -46 -58 -58 C-54 -80 -42 -100 -38 -132 L-44 -180 Q-46 -206 -24 -212 Z', { fill: RED, lift: 4, to: '#8c2a2c' });
  p.cut('M-38 -204 L-26 -210 L36 -138 L34 -124 Z', { fill: '#efe2c4', lift: 2 }); p.cut('M38 -204 L26 -210 L-36 -138 L-34 -124 Z', { fill: '#efe2c4', lift: 2.5 }); p.cut('M-39 -136 Q0 -126 39 -136 L40 -122 Q0 -112 -40 -122 Z', { fill: '#efe2c4', lift: 2 });
  /* hands behind her back: she's waited for longer than this */
  p.cut('M-46 -188 C-66 -160 -58 -126 -18 -112 L-8 -122 C-34 -138 -40 -158 -30 -182 Z', { fill: mix(RED, '#000', .08), lift: 3 }); p.cut('M46 -188 C66 -160 58 -126 18 -108 L6 -120 C34 -138 40 -158 30 -182 Z', { fill: mix(RED, '#fff', .05), lift: 3 }); p.cut('M-18 -124 Q0 -132 18 -122 Q20 -106 4 -104 Q-16 -104 -18 -124 Z', { fill: '#e8b48a', lift: 2.5 }); p.ink('M-10 -112 L8 -114 M-8 -118 L10 -120', { w: 1.4, a: .5 });
  p.ink('M0 -104 L0 -56', { w: 2, a: .5 }); [-1, 1].forEach(function (k) { p.cut('M' + k * 22 + ' -212 Q' + k * 50 + ' -212 ' + k * 54 + ' -192 L' + k * 48 + ' -184 L' + k * 43 + ' -193 L' + k * 37 + ' -184 Q' + k * 32 + ' -200 ' + k * 22 + ' -202 Z', { fill: GOLD, lift: 3 }); });
  var q = p.at(0, -214, 1.1); q.cut('M-9 6 L-8 -12 L8 -12 L9 6 Z', { fill: '#cf9c76', lift: 1 }); q.cut('M-21 -34 Q-22 -6 0 -4 Q22 -6 21 -34 Z', { fill: '#b9b0b4', lift: 2 }); q.cut(E(0, -12, 11, 10), { fill: '#cbc3c4', lift: 2.5 }); q.ink('M-7 -14 Q0 -22 7 -13 Q4 -6 -3 -9', { w: 1.6, a: .5 }); p.cut('M-18 -214 Q0 -222 18 -214 L19 -203 Q0 -210 -19 -203 Z', { fill: GOLD, lift: 2 });
  shako(q, 0);
}
function baronBack(p) {
  [-1, 1].forEach(function (k) { p.cut('M' + k * 10 + ' -60 L' + k * 44 + ' -60 L' + k * 38 + ' -6 L' + k * 54 + ' -2 L' + k * 54 + ' 2 L' + k * 12 + ' 2 Z', { fill: '#1f1a26', lift: 2 }); });
  S.limb(p, -62, -170, 24, -16, 84, 30, '#352e3e', '#ecc9ae', { cuff: '#efe2c4' });
  p.cut('M-30 -208 Q0 -218 30 -208 C76 -200 96 -130 96 -84 C98 -56 92 -38 88 -30 Q0 -16 -88 -30 C-92 -38 -98 -56 -96 -84 C-96 -130 -76 -200 -30 -208 Z', { fill: '#3a3344', lift: 4, to: '#2b2536' });
  p.ink('M0 -208 L0 -96', { w: 2.4, a: .6 }); p.ink('M0 -96 L-6 -26', { w: 3, a: .6 }); p.hatch('M20 -208 C66 -200 90 -130 96 -84 L88 -30 L30 -24 Z', { a: 78, gap: 6, w: 1.8, k: .55 }); p.pin(-14, -98, 4); p.pin(14, -98, 4);
  /* a very large handkerchief, already in use */
  S.limb(p, 66, -172, -34, -104, 88, 30, '#443c50', '#ecc9ae', { cuff: '#efe2c4', hold: function (h) { h.cut('M-16 -8 L18 -12 L26 14 L12 10 L8 30 L-6 14 L-20 22 Z', { fill: '#fbf2de', lift: 2.5 }); } });
  var q = p.at(0, -208, 1.18); q.cut('M-20 8 Q-26 -30 0 -36 Q26 -30 20 8 Z', { fill: '#e2bba0', lift: 2 }); q.ink('M-15 -2 Q0 4 15 -2 M-16 -9 Q0 -4 16 -9', { w: 1.6, a: .35 }); q.cut('M-23 -34 Q-24 -16 -20 -12 Q0 -20 20 -12 Q24 -16 23 -34 Z', { fill: '#4a3a44', lift: 1.5 }); p.cut('M-32 -204 Q0 -218 32 -204 L34 -194 Q0 -206 -34 -194 Z', { fill: '#efe2c4', lift: 2 });
  topper(q.at(0, 4), 1);
}
/* a present from Yon */
function armour(p) {
  var st = '#93a7b8', dk = '#64788c', lt = '#b7c7d2', i;
  p.cut('M-52 6 L-44 -16 L44 -16 L52 6 Z', { fill: '#6b4630', lift: 3 });
  p.cut(R(58, -470, 7, 466), { fill: '#7d5334', lift: 3, facet: 40 }); p.cut('M61 -500 L70 -470 L66 -440 L56 -440 L52 -470 Z', { fill: lt, lift: 3 }); p.cut('M66 -462 C92 -476 104 -456 100 -424 C90 -438 80 -440 66 -436 Z', { fill: st, lift: 3 }); p.cut('M56 -456 L34 -446 L56 -438 Z', { fill: st, lift: 2 });
  [-1, 1].forEach(function (k) { p.cut('M' + k * 6 + ' -170 L' + k * 38 + ' -170 L' + k * 32 + ' -98 L' + k * 9 + ' -98 Z', { fill: dk, lift: 2.5 }); p.cut('M' + k * 10 + ' -92 L' + k * 32 + ' -92 L' + k * 28 + ' -24 L' + k * 12 + ' -24 Z', { fill: st, lift: 2.5 }); p.cut(E(k * 21, -96, 14, 13), { fill: lt, lift: 3 }); p.pin(k * 21, -96, 3); p.cut('M' + k * 8 + ' -28 L' + k * 30 + ' -28 L' + k * 46 + ' -14 L' + k * 8 + ' -14 Z', { fill: dk, lift: 2.5 }); });
  for (i = 0; i < 3; i++) p.cut('M' + (-42 - i * 3) + ' ' + (-196 + i * 14) + ' Q0 ' + (-184 + i * 14) + ' ' + (42 + i * 3) + ' ' + (-196 + i * 14) + ' L' + (46 + i * 3) + ' ' + (-176 + i * 14) + ' Q0 ' + (-162 + i * 14) + ' ' + (-46 - i * 3) + ' ' + (-176 + i * 14) + ' Z', { fill: i % 2 ? dk : st, lift: 2 });
  p.cut('M-30 -312 Q0 -322 30 -312 Q56 -300 52 -262 Q50 -214 36 -190 Q0 -178 -36 -190 Q-50 -214 -52 -262 Q-56 -300 -30 -312 Z', { fill: st, lift: 4, to: lt }); p.ink('M0 -314 Q4 -250 0 -186', { w: 2.6, a: .5 }); p.hatch('M4 -314 Q56 -300 52 -262 Q50 -214 36 -190 L4 -184 Z', { a: 80, gap: 6, w: 1.4, k: .4 });
  [-1, 1].forEach(function (k) { p.at(k * 52, -290, 1, k * -10).cut('M-13 0 L13 0 L11 66 L-11 66 Z', { fill: dk, lift: 2.5 }); p.at(k * 62, -226, 1, k * (k > 0 ? 4 : -14)).cut('M-11 0 L11 0 L9 58 L-9 58 Z', { fill: st, lift: 2.5 }); p.cut(E(k * 60, -226, 14, 13), { fill: lt, lift: 2.5 }); p.cut('M' + k * 26 + ' -314 Q' + k * 74 + ' -318 ' + k * 76 + ' -270 Q' + k * 58 + ' -282 ' + k * 34 + ' -276 Z', { fill: lt, lift: 4 }); p.pin(k * 52, -296, 3); });
  p.cut(E(62, -164, 13, 12), { fill: dk, lift: 2.5 }); p.cut(E(-50, -164, 13, 12), { fill: dk, lift: 2.5 });
  p.cut('M-24 -320 Q0 -308 24 -320 L20 -332 L-20 -332 Z', { fill: dk, lift: 2 });
  p.cut('M-6 -384 C-30 -420 -70 -408 -78 -372 C-62 -384 -54 -378 -50 -366 C-38 -380 -24 -380 -4 -372 Z', { fill: I.madder, lift: 3 });
  p.cut('M-30 -330 Q-36 -386 0 -390 Q36 -386 30 -330 Q0 -318 -30 -330 Z', { fill: st, lift: 4 }); p.cut('M-34 -352 Q0 -372 34 -352 L28 -332 Q14 -322 0 -312 Q-14 -322 -28 -332 Z', { fill: lt, lift: 3.5 });
  p.cut('M-26 -350 Q0 -364 26 -350 L25 -344 Q0 -357 -25 -344 Z', { fill: '#120c18', lift: 0, edge: .4 }); [-1, 0, 1, 2, -2].forEach(function (k) { p.cut(R(k * 7 - 1.4, -338, 2.8, 12), { fill: '#120c18', lift: 0, edge: 0 }); }); p.pin(-31, -354, 3.4); p.pin(31, -354, 3.4);
}

/* ================= 2. forty stairs ================= */
/* the lamp on the landing. It isn't lit */
function lampCold(p, x, y, s) { var q = p.at(x, y, s); q.cut('M-20 0 L-14 -8 L14 -8 L20 0 Z', { fill: '#8a6a4a', lift: 2 }); q.cut('M-13 -8 Q-18 -24 -6 -28 L6 -28 Q18 -24 13 -8 Z', { fill: '#9a7650', lift: 2 }); q.cut('M-9 -30 Q-16 -46 -6 -56 L-5 -74 L5 -74 L6 -56 Q16 -46 9 -30 Z', { fill: '#8fa2c4', lift: 1.5, alpha: .75 }); q.ink('M0 -30 L0 -40', { w: 2, even: 1 }); }
/* The staircase is worked out on a plan and looked at from the gallery: X across, Z away from us, H up. */
function flight() {
  var way = [[-9.2, 10.2], [-3.2, 10.1], [2.6, 9.4], [5.0, 7.9], [3.9, 6.4], [1.7, 5.35], [.5, 4.6]], F = 346, n = 40, st = [], i;
  function on(t) { var u = t * (way.length - 1), a = Math.min(way.length - 2, u | 0), f = u - a, q = [way[Math.max(0, a - 1)], way[a], way[a + 1], way[Math.min(way.length - 1, a + 2)]]; return [0, 1].map(function (k) { return .5 * (2 * q[1][k] + (q[2][k] - q[0][k]) * f + (2 * q[0][k] - 5 * q[1][k] + 4 * q[2][k] - q[3][k]) * f * f + (3 * q[1][k] - q[0][k] - 3 * q[2][k] + q[3][k]) * f * f * f); }); }
  function see(X, Z, H) { return [770 + F * X / Z, 286 + F * (5.5 - H) / Z]; }
  for (i = 0; i <= n; i++) {
    var t = i / n, c = on(t), a = on(Math.max(0, t - .02)), b = on(Math.min(1, t + .02)), dx = (b[0] - a[0]) * (1 - .55 * t), dz = b[1] - a[1], l = Math.hypot(dx, dz), w = 1.5 + 3.4 * Math.pow(t, 1.7), H = 4.4 * (1 - t);
    /* far is the side against the wall, near is the side towards us */
    st.push({ t: t, H: H, c: c, n: [c[0] + dz / l * w, c[1] - dx / l * w], f: [c[0] - dz / l * w, c[1] + dx / l * w] });
  }
  function pt(s, u, H) { return see(s.f[0] + (s.n[0] - s.f[0]) * u, s.f[1] + (s.n[1] - s.f[1]) * u, H === undefined ? s.H : H); }
  return { st: st, n: n, pt: pt, see: see };
}
root.Scenes['duchess/stairs'] = { spot: [792, 612], goat: { x: 960, y: 640, s: .98 }, draw: function (on) {
  var W = flight(), st = W.st, n = W.n, pt = W.pt;
  lampBy(on, { near: '#2c2748', far: '#2b2a50', back: '#ffc58a', rim: .34, foot: .8, lamps: [{ x: 262, y: 400, r: 1000, i: 1, z0: .15, c: '#ffb468' }, { x: 262, y: 400, r: 300, i: .6, z0: .5, c: '#ff9c50' }, { x: 262, y: 420, r: 900, i: .7, z1: .14, c: '#ffb468' }] });

  /* panelling, and a tall window with nothing in it but the night */
  on.sheet(.8, 11, 1, function (p) {
    var x, y, k; p.cut(R(90, 70, 1360, 580), { fill: '#7a5340', lift: 0, curl: .04 });
    for (x = 0; x < 13; x++) for (y = 0; y < 4; y++) { var X = 110 + x * 104, Y = 96 + y * 142; if (x === 2 || x === 3) { if (y < 2) continue; } p.cut(R(X, Y, 92, 130), { fill: '#8d6249', lift: 3 }); p.cut(R(X + 13, Y + 13, 66, 104), { fill: '#6d4838', lift: 0, edge: .7 }); p.cut(R(X + 20, Y + 20, 52, 90), { fill: '#85593f', lift: 2.5 }); }
    var w = 'M344 336 L344 210 Q346 160 418 158 Q490 160 492 210 L492 336 Z';
    p.cut('M328 346 L328 206 Q332 140 418 140 Q504 140 508 206 L508 346 Z', { fill: '#a07353', lift: 5 }); p.cut(w, { fill: '#25305c', lift: 0 });
    p.lit(w, { c: '#3a5596', c2: '#121a40', halo: .0, i: .75, ox: .4, oy: -.5, bars: ['M418 158 L418 336', 'M344 214 L492 214', 'M344 274 L492 274'], bw: 5, bc: '#4a3040' });
    p.cut('M322 334 L514 334 L508 348 L328 348 Z', { fill: '#b98a64', lift: 4 });
  });

  /* forty stairs, one at a time */
  on.sheet(.45, 17, 3, function (p) {
    var i, a, b, s, s2, d, far = '', near = '';
    /* what's under them */
    function under(i0, i1, side, fill) { var top = [], bot = []; for (i = i0; i <= i1; i++) { top.push(pt(st[i], side)); bot.unshift(pt(st[i], side, 0)); } p.cut(poly(top.concat(bot)), { fill: fill, lift: 4 }); for (i = i0 + 2; i < i1; i += 4) { a = pt(st[i], side); b = pt(st[i], side, 0); p.ink('M' + a[0] + ' ' + (a[1] + 12) + ' L' + b[0] + ' ' + b[1], { w: 2.4, even: 1, a: .45 }); } }
    /* the landing */
    a = pt(st[0], 0); b = pt(st[0], 1);
    p.cut('M320 350 L' + (a[0] + 4) + ' ' + (a[1] - 1) + ' L' + (b[0] + 2) + ' ' + b[1] + ' L300 ' + (b[1] + 6) + ' Z', { fill: '#b07c56', lift: 3 }); p.cut('M300 ' + (b[1] + 6) + ' L' + (b[0] + 2) + ' ' + b[1] + ' L' + (b[0] + 2) + ' 650 L300 650 Z', { fill: '#6a4636', lift: 3 });
    under(0, 22, 1, '#71493a'); under(20, 40, 0, '#71493a');
    function rail(side, i0, i1) { var top = [], low = [], bal = ''; for (i = i0; i <= i1; i++) { a = pt(st[i], side); b = pt(st[i], side, st[i].H + 1.55); var w = 1.1 + 2.6 * st[i].t; bal += R(b[0] - w, b[1], w * 2, a[1] - b[1] + 2) + ' '; top.push([b[0], b[1] - 4 - 5 * st[i].t]); low.unshift([b[0], b[1] + 2 + 3 * st[i].t]); } p.cut(bal, { fill: '#a87a52', lift: 2.5, facet: 60 }); p.cut(S.smooth(top) + ' L' + low.map(function (q) { return q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join(' L') + ' Z', { fill: '#c08a5a', lift: 3 }); }
    rail(0, 0, 16);
    for (i = 0; i < n; i++) {
      s = st[i]; s2 = st[i + 1]; a = [pt(s, 0), pt(s, 1), pt(s2, 1), pt(s2, 0)]; p.cut(poly([pt(s, 0), pt(s, 1), pt(s2, 1, s.H), pt(s2, 0, s.H)]), { fill: mix('#c48f62', '#a8754e', i % 2 * .6), lift: 1.5, curl: 0 });
      p.cut(poly([pt(s2, 0, s.H), pt(s2, 1, s.H), pt(s2, 1), pt(s2, 0)]), { fill: '#6d4636', lift: 0, curl: 0 });
      p.cut(poly([pt(s, .2), pt(s, .8), pt(s2, .8, s.H), pt(s2, .2, s.H)]), { fill: '#d0452f', lift: .8, curl: 0, edge: .8 }); p.cut(poly([pt(s2, .2, s.H), pt(s2, .8, s.H), pt(s2, .8), pt(s2, .2)]), { fill: '#8c2624', lift: 0, curl: 0, edge: .4 });
      if (i > 2 && i < 33) { var g = .30 + .03 * Math.sin(i * 1.3), h = .70 + .03 * Math.sin(i * .9 + 1); p.cut(poly([pt(s, g), pt(s, h), pt(s2, h, s.H), pt(s2, g, s.H)]), { fill: '#3a9a6e', lift: 2, curl: 0 }); p.cut(poly([pt(s2, g, s.H), pt(s2, h, s.H), pt(s2, h + .01), pt(s2, g - .01)]), { fill: '#1f6048', lift: 0, curl: 0, edge: .5 }); }
    }
    rail(1, 0, 40); rail(0, 20, 40);
    [[1, 40], [0, 40]].forEach(function (q) { a = pt(st[q[1]], q[0]); p.cut(R(a[0] - 13, a[1] - 150, 26, 156), { fill: '#a87a52', lift: 4 }); p.cut(R(a[0] - 18, a[1] - 156, 36, 10), { fill: '#c08a5a', lift: 3 }); heron(p.at(a[0], a[1] - 156, .62), { lift: 2 }); });
  });
  /* the lamp on the sill. It isn't lit. Everybody notices that */
  on.sheet(.78, 19, 1, function (p) { lampCold(p, 418, 335, 1.05); }, null, [380, 240, 76, 100]);
  /* the floor of the hall, and one lantern */
  on.sheet(.4, 21, 0, function (p) {
    p.cut('M90 640 L800 640 L880 770 L90 770 Z M1330 640 L1450 640 L1450 770 L1360 770 Z', { fill: '#8a5a48', lift: 0 }); for (var i = 0; i < 6; i++) p.ink('M90 ' + (652 + i * i * 4) + ' L' + (806 + i * 14) + ' ' + (652 + i * i * 4), { w: 2 + i * .5, even: 1, a: .6 });
  }, { shadow: null, back: null }, [90, 634, 1360, 128]);
  on.sheet(.44, 23, 2, function (p) { p.ink('M262 60 L262 366', { w: 4, even: 1, c: '#2a2030', a: 1, atop: false }); S.lantern(p.at(262, 400), 1.5, { r: 150, a: .5 }); }, null, [230, 60, 64, 380]);
  /* a present from Yon, slightly too close */
  on.sheet(.26, 27, 4, function (p) { armour(p.at(1268, 742, .74)); }, null, [1200, 360, 170, 390]);
  /* three guests, looking up */
  on.sheet(.2, 29, 6, function (p) { dukeBack(p.at(286, 756, .98)); gristBack(p.at(440, 758, .96)); baronBack(p.at(606, 760, .96)); }, { back: 'rgba(255,190,110,.7)' }, [190, 420, 540, 330]);
} };

/* ================= the three guests from in front, and the help ================= */
function hero(p, who, more) { var o = as(who, more), L = o.look === undefined ? -.6 : o.look; S.person(p, o); if (o.after) o.after(p.at(L * 3, -(o.h || 132) - 8, o.head || 1), o); }
var DUCHY = {
  duke: { coat: DUKE, to: '#27506e', h: 150, girth: 1.36, skin: '#c98a62', beard: '#5a3a28', hair: '#5a3a28', collar: '#e9dcc0', look: -.3, mouth: 'flat', brow: 6, wide: 1, buttons: 4, rod: false, after: function (q) { boatHat(q); } },
  grist: { coat: RED, h: 156, girth: .98, skin: '#e2ad88', hair: '#b9b0b4', hairKind: 'bun', ruff: '#efe2c4', look: .3, mouth: 'smile', brow: 3, rod: false, extra: function (p, h) { ['#d9a441', '#4f8a8c', '#e9dcc0', '#7a4a8a'].forEach(function (c, i) { p.cut(R(6 + i * 7 - 2, h + 26, 6, 9), { fill: c, lift: 1 }); p.pin(9 + i * 7 - 2, h + 40, 3.2); }); }, after: function (q) { shako(q, .3); } },
  baron: { coat: '#3f374a', to: '#2b2536', h: 142, girth: 1.66, skin: '#f0d0b8', hair: '#4a3a44', look: .2, collar: '#efe2c4', mouth: 'flat', brow: 9, rod: false, after: function (q) { q.cut('M-10 -21 Q-14 -12 -10 -10 Q-6 -12 -10 -21 Z M10 -20 Q6 -9 10 -7 Q14 -9 10 -20 Z', { fill: '#bfe2f4', lift: 1.2, edge: .6 }); topper(q, -1); } },
  tib: { coat: '#7d8ba0', to: '#566078', h: 178, girth: .82, flare: 32, skin: '#efc3a4', hair: '#a5633a', hairKind: 'bun', apron: '#f3ead6', look: -.5, mouth: 'open', brow: 2, legs: '#4a3a44', after: function (q, o) { var f = (o.look === undefined ? -.5 : o.look) * 7; q.cut(S.leafy(q.s.r, 0, -45, 27, 15, 3, 6), { fill: '#f6ecd8', lift: 3 }); q.cut(E(f - 5, -14, 5.4, 5), { fill: '#d9402e', lift: 1.4 }); } }
};

/* ================= 3. dinner ================= */
function fork(p, h) { p.cut('M-1.6 0 L-1.6 ' + -h * .6 + ' Q-5 ' + -h * .64 + ' -5 ' + -h * .74 + ' L-5 ' + -h + ' L-3.4 ' + -h + ' L-3.2 ' + -h * .76 + ' L-1 ' + -h * .76 + ' L-1 ' + -h + ' L1 ' + -h + ' L1 ' + -h * .76 + ' L3.2 ' + -h * .76 + ' L3.4 ' + -h + ' L5 ' + -h + ' L5 ' + -h * .74 + ' Q5 ' + -h * .64 + ' 1.6 ' + -h * .6 + ' L1.6 0 Z', { fill: '#dfe3ea', lift: 1.2, facet: 4 }); }
var ARMS = [[0, -78], [-22, -66], [22, -66], [-42, -52], [42, -52]];
function candelabra(p) {
  p.cut('M-22 0 L-15 -8 L15 -8 L22 0 Z', { fill: GOLD, lift: 2.4 }); p.cut('M-4 -8 L-5 -30 L-3 -56 L3 -56 L5 -30 L4 -8 Z', { fill: GOLD, lift: 2 }); p.cut(E(0, -30, 7), { fill: mix(GOLD, '#fff', .2), lift: 1.6 });
  p.ink('M-42 -34 Q-40 -14 0 -18 Q40 -14 42 -34 M-22 -46 Q-20 -30 0 -34 Q20 -30 22 -46', { w: 4.4, even: 1, c: '#c98a34', a: 1, atop: false });
  ARMS.forEach(function (a, i) { p.cut('M' + (a[0] - 8) + ' ' + (a[1] + 24) + ' L' + (a[0] + 8) + ' ' + (a[1] + 24) + ' L' + (a[0] + 5) + ' ' + (a[1] + 29) + ' L' + (a[0] - 5) + ' ' + (a[1] + 29) + ' Z', { fill: GOLD, lift: 1.4 }); p.cut(R(a[0] - 3.6, a[1], 7.2, 25 - (i % 3)), { fill: '#fff4d6', lift: 1.4 }); });
}
function flames(p) { p.cut(ARMS.map(function (a) { return 'M' + a[0] + ' ' + a[1] + ' C' + (a[0] - 8) + ' ' + (a[1] - 5) + ' ' + (a[0] - 5) + ' ' + (a[1] - 14) + ' ' + a[0] + ' ' + (a[1] - 25) + ' C' + (a[0] + 6) + ' ' + (a[1] - 14) + ' ' + (a[0] + 8) + ' ' + (a[1] - 5) + ' ' + a[0] + ' ' + a[1] + ' Z'; }).join(' '), { fill: '#ffb23c', lift: 0, edge: .3, grain: 0, facet: 3 }); p.cut(ARMS.map(function (a) { return 'M' + a[0] + ' ' + (a[1] - 1) + ' Q' + (a[0] - 5) + ' ' + (a[1] - 8) + ' ' + a[0] + ' ' + (a[1] - 16) + ' Q' + (a[0] + 5) + ' ' + (a[1] - 8) + ' ' + a[0] + ' ' + (a[1] - 1) + ' Z'; }).join(' '), { fill: '#fff6cc', lift: 0, edge: 0, grain: 0, facet: 3 }); }
root.Scenes['duchess/table'] = { spot: [452, 704], goat: { x: 1150, y: 706, s: .98 }, draw: function (on) {
  var i, TY = 566, CX = [224, 382, 540, 698, 846, 1004, 1162, 1320];
  lampBy(on, { near: '#42304a', far: '#33284a', back: '#ffc27a', rim: .4, foot: .8, lamps: [{ x: 360, y: 500, r: 430, i: .7, z0: .2, c: '#ffb860' }, { x: 770, y: 490, r: 470, i: .72, z0: .2, c: '#ffc070' }, { x: 1180, y: 500, r: 430, i: .7, z0: .2, c: '#ffb860' }, { x: 770, y: 590, r: 760, sy: .4, i: .4, z0: .2, z1: .4, c: '#fff0d0' }] });
  /* shutters, closed and barred; and a fireplace that has been told to keep out of it */
  on.sheet(.95, 11, 1, function (p) {
    p.cut(R(90, 70, 1360, 580), { fill: '#6d4a4e', lift: 0, curl: .04 }); p.cut(R(90, 470, 1360, 12), { fill: '#94683f', lift: 3 }); for (i = 0; i < 17; i++) p.cut(R(98 + i * 80, 490, 68, 120), { fill: '#7a5456', lift: 2 });
    [[520, 0], [770, 1], [1020, 2], [1270, 3]].forEach(function (q) {
      var x = q[0]; p.cut('M' + (x - 104) + ' 462 L' + (x - 104) + ' 150 Q' + (x - 100) + ' 104 ' + x + ' 102 Q' + (x + 100) + ' 104 ' + (x + 104) + ' 150 L' + (x + 104) + ' 462 Z', { fill: '#94683f', lift: 5 });
      [-1, 1].forEach(function (k) { var a = k < 0 ? x - 90 : x + 3, d = '', y; p.cut(R(a, 122, 87, 334), { fill: '#7f6a4c', lift: 3 }); p.cut(R(a + 10, 134, 67, 146) + ' ' + R(a + 10, 296, 67, 148), { fill: '#6a583f', lift: 0, edge: .7 }); for (y = 146; y < 440; y += 13) if (y < 272 || y > 304) d += 'M' + (a + 14) + ' ' + y + ' L' + (a + 73) + ' ' + y + ' '; p.ink(d, { w: 3, even: 1, c: '#c4a878', a: .5 }); });
      p.cut(R(x - 100, 214, 200, 13) + ' ' + R(x - 100, 370, 200, 13), { fill: '#4a4458', lift: 4 }); [[-84, 220], [84, 220], [-84, 376], [84, 376]].forEach(function (c) { p.pin(x + c[0], c[1], 5); });
    });
    p.cut('M136 640 L136 330 L388 330 L388 640 Z', { fill: '#a59a94', lift: 6 }); p.cut('M122 334 L402 334 L396 314 L128 314 Z', { fill: '#bdb2a8', lift: 5 }); p.cut('M178 640 L178 460 Q182 400 262 398 Q342 400 346 460 L346 640 Z', { fill: '#1d1220', lift: 0 }); p.bloom(262, 620, 90, '#ff6a2a', .5); p.cut('M150 312 L374 312 L366 150 Q262 118 158 150 Z', { fill: '#8d827e', lift: 4 }); heron(p.at(262, 300, 1.42), { fill: '#c9bcac', lift: 3 });
  });
  /* the other faces they've got */
  [[590, 1, -1], [772, 2, 1], [968, 3, -1]].forEach(function (g) {
    move(shadow(on, [g[0] - 130, 90, 280, 370], '#170b20', .62, 3, function (p) {
      var q = p.at(g[0], 470, 1.72);
      flat(q, 'M-46 0 C-52 -60 -40 -86 -14 -92 L-12 -104 C-40 -112 -42 -160 -2 -164 C34 -162 40 -132 30 -118 L56 -108 L30 -100 C26 -96 20 -94 14 -92 C44 -84 54 -56 48 0 Z');
      if (g[1] === 1) flat(q, 'M-52 -152 Q-44 -196 -30 -204 Q-10 -186 4 -208 Q22 -188 34 -206 Q48 -186 50 -150 Q0 -136 -52 -152 Z'); if (g[1] === 2) flat(q, 'M-26 -150 L-32 -214 Q0 -226 32 -214 L26 -150 Z M0 -212 Q-14 -240 2 -262 Q16 -238 6 -212 Z'); if (g[1] === 3) flat(q, 'M-26 -150 L-32 -232 Q0 -242 34 -230 L28 -150 Z M-46 -152 Q0 -170 48 -152 L46 -142 Q0 -156 -44 -142 Z');
    }), [{ transform: 'scale(1,1) skewX(0deg)' }, { transform: 'scale(1.02,1.03) skewX(' + g[2] * 1.6 + 'deg)' }, { transform: 'scale(1,.99) skewX(' + g[2] * -1 + 'deg)' }, { transform: 'scale(1,1) skewX(0deg)' }], 4200 + g[1] * 700, g[0], 470);
  });
  /* Tib, to and fro behind them, taller than the chairs */
  move(on.puppet(1190, 654, 200, 340, .62, 31, function (p) { hero(p.at(0, 0, 1.28), DUCHY.tib, { rod: false, look: -.7, l: [44, -112], r: [-28, 112], underR: 1, holdL: function (e) { e = e.at(0, 4, 1, 68); e.cut('M-40 0 L40 0 L34 7 L-34 7 Z', { fill: '#dfe3ea', lift: 2.4 }); e.cut('M-30 0 Q-28 -34 0 -36 Q28 -34 30 0 Z', { fill: '#c9d0da', lift: 2.4 }); e.pin(0, -38, 4); } }); }), [{ transform: 'translateX(60px)' }, { transform: 'translateX(-60px)', offset: .22 }, { transform: 'translateX(-60px)', offset: .34 }, { transform: 'translateX(-640px)', offset: .62 }, { transform: 'translateX(-640px)', offset: .74 }, { transform: 'translateX(60px)' }], 26000, 1190, 654);
  /* like three parcels */
  on.sheet(.5, 35, 3, function (p) {
    for (i = 0; i < 9; i++) { var x = 300 + i * 118; if (i === 0 || i === 8) continue; p.cut('M' + (x - 42) + ' 640 L' + (x - 46) + ' 420 Q' + (x - 44) + ' 386 ' + x + ' 376 Q' + (x + 44) + ' 386 ' + (x + 46) + ' 420 L' + (x + 42) + ' 640 Z', { fill: '#8a5a38', lift: 4 }); p.cut('M' + (x - 32) + ' 620 L' + (x - 35) + ' 426 Q' + x + ' 398 ' + (x + 35) + ' 426 L' + (x + 32) + ' 620 Z', { fill: '#8f3a3a', lift: 2 }); }
    hero(p.at(590, 640, 1.16), DUCHY.duke, { l: [34, -96], r: [-34, 96] }); hero(p.at(772, 636, 1.18), DUCHY.grist, { l: [30, -110], r: [-30, 110] }); hero(p.at(968, 642, 1.16), DUCHY.baron, { l: [24, -100], r: [-46, 150], holdR: function (e) { e.cut('M-16 -8 L18 -12 L24 14 L12 10 L8 26 L-6 14 L-20 20 Z', { fill: '#fbf2de', lift: 2.4 }); } });
  }, null, [330, 310, 900, 340]);
  /* one very long table */
  on.sheet(.34, 41, 4, function (p) {
    p.cut('M150 ' + (TY + 28) + ' L1400 ' + (TY + 28) + ' L1412 712 L138 712 Z', { fill: '#f1e6d2', lift: 6, to: '#d6c4b4' }); var d = 'M138 700'; for (i = 0; i < 17; i++) { d += ' Q' + (176 + i * 75) + ' ' + (734 + (i % 2) * 6) + ' ' + (213 + i * 75) + ' 706'; if (i) p.ink('M' + (138 + i * 75) + ' ' + (TY + 34) + ' Q' + (144 + i * 75) + ' 650 ' + (138 + i * 75) + ' 706', { w: 3, a: .28 }); } p.cut(d + ' L1412 690 L138 690 Z', { fill: '#efe3cd', lift: 0, edge: .8 });
    p.cut('M160 ' + TY + ' L1390 ' + TY + ' L1406 ' + (TY + 32) + ' L144 ' + (TY + 32) + ' Z', { fill: '#fffaf0', lift: 5 }); for (i = 0; i < 9; i++) p.cut('M' + (150 + i * 139) + ' ' + (TY + 32) + ' Q' + (219 + i * 139) + ' ' + (TY + 82) + ' ' + (289 + i * 139) + ' ' + (TY + 32) + ' Z', { fill: '#fff6e6', lift: 3 });
  }, null, [130, TY - 6, 1290, 180]);
  /* a hedge of forks at every place; forty candles; and in the middle, the peace */
  on.sheet(.3, 43, 4, function (p) {
    CX.forEach(function (x) { candelabra(p.at(x, TY + 14, .96)); });
    [303, 461, 619, 925, 1083, 1241].forEach(function (x, j) { for (i = 0; i < 6; i++) { fork(p.at(x - 50 + i * 5.6, TY + 24 - (i % 2) * 2, 1, -3 + i), 34); } p.cut(E(x, TY + 22, 26, 7), { fill: '#fffdf6', lift: 2 }); p.cut(E(x, TY + 21, 17, 4), { fill: '#e2d9cc', lift: 0, edge: .6 }); for (i = 0; i < 4; i++) p.at(x + 33 + i * 5.4, TY + 24 - (i % 2) * 2, 1, 2 - i).cut('M-2 0 L-1.6 -16 Q-4 -24 0 -34 Q3 -24 1.6 -16 L2 0 Z', { fill: '#dfe3ea', lift: 1.2, facet: 4 }); if (j % 2) p.cut('M' + (x - 9) + ' ' + (TY + 18) + ' L' + x + ' ' + (TY - 12) + ' L' + (x + 9) + ' ' + (TY + 18) + ' Z', { fill: '#fff6e6', lift: 1.6 }); });
    p.cut('M716 ' + (TY + 20) + ' Q712 ' + (TY + 2) + ' 728 ' + (TY + 4) + ' L820 ' + (TY + 2) + ' Q836 ' + TY + ' 830 ' + (TY + 20) + ' Q772 ' + (TY + 32) + ' 716 ' + (TY + 20) + ' Z', { fill: '#a5304a', lift: 4 }); [[718, 20], [830, 19]].forEach(function (q) { p.cut(E(q[0], TY + q[1], 5, 7), { fill: GOLD, lift: 2 }); }); S.sheetOfPaper(p.at(740, TY - 28, 1).skew(-.1, 0), 66, 34, { lines: 3, word: 'PEACE', size: 11 });
  }, null, [150, 470, 1240, 130]);
  /* they lean, whenever anybody lies */
  move(on.sheet(.29, 45, 4, function (p) { CX.forEach(function (x) { flames(p.at(x, TY + 14, .96)); }); CX.forEach(function (x) { p.bloom(x, TY - 58, 92, '#ffcf80', .5, true); }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null }, [150, 450, 1240, 100]), [{ transform: 'skewX(0deg)' }, { transform: 'skewX(2deg)', offset: .1 }, { transform: 'skewX(-1.6deg)', offset: .2 }, { transform: 'skewX(1deg)', offset: .46 }, { transform: 'skewX(-15deg)', offset: .52 }, { transform: 'skewX(-13deg)', offset: .6 }, { transform: 'skewX(3deg)', offset: .68 }, { transform: 'skewX(0deg)', offset: .76 }, { transform: 'skewX(1.6deg)', offset: .88 }, { transform: 'skewX(0deg)' }], 9000, 770, TY - 40);
  on.sheet(.2, 47, 0, function (p) { T.floor(p, 90, 1450, 712, 768, { grooves: 2, fill: '#8a5a44' }); }, { back: null, shadow: null }, [90, 706, 1360, 60]);
} };

/* ================= 4. the long gallery ================= */
function ancestor(p, w, h, n) {     /* every one with the same long nose. Origin: the middle */
  var bg = ['#3f5a52', '#5a3f4c', '#4a4a68', '#5c4c34'][n % 4], c = ['#b5382c', '#dda02f', '#6f8fa8', '#7a4a8a', '#e9dcc0'][n % 5], sk = ['#e8c4a4', '#d9b090', '#f0d4bc'][n % 3], hr = ['#e9e2da', '#6b4a34', '#c9a25a', '#3a2c34'][n % 4], k = n % 2 ? 1 : -1, q, s = Math.min(w / 120, h / 160);
  p.cut(R(-w / 2, -h / 2, w, h), { fill: GOLD, lift: 7 }); p.cut(R(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16), { fill: mix(GOLD, '#5a2c14', .4), lift: 1 }); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (a) { p.cut(P.Path.star(a[0] * (w / 2 - 6), a[1] * (h / 2 - 6), 13, .6), { fill: mix(GOLD, '#fff', .2), lift: 3 }); }); p.cut(R(-w / 2 + 15, -h / 2 + 15, w - 30, h - 30), { fill: bg, lift: 0, to: mix(bg, '#120c18', .5) });
  q = p.at(0, h / 2 - 16, s); q.cut('M-44 0 C-46 -34 -30 -50 -10 -54 L10 -54 C30 -50 46 -34 44 0 Z', { fill: c, lift: 2.4 }); if (n % 3 === 0) q.cut('M-22 -50 Q0 -36 22 -50 L26 -42 Q0 -24 -26 -42 Z', { fill: '#f3ead6', lift: 2 }); else q.cut('M-10 -54 L0 -20 L10 -54 L4 -58 L-4 -58 Z', { fill: '#f3ead6', lift: 1.6 });
  if (n % 4 === 0) q.cut('M-28 -56 C-42 -80 -34 -118 0 -120 C34 -118 42 -80 28 -56 Q20 -70 0 -70 Q-20 -70 -28 -56 Z', { fill: hr, lift: 2 }); q.cut(E(0, -82, 21, 27), { fill: sk, lift: 2.4 }); q.cut('M' + k * 4 + ' -92 L' + k * 46 + ' -74 Q' + k * 48 + ' -67 ' + k * 38 + ' -68 L' + k * 6 + ' -72 Z', { fill: mix(sk, '#c9583a', .22), lift: 3 }); q.cut(E(k * 2 - 8, -90, 2.4) + ' ' + E(k * 2 + 9, -90, 2.4), { fill: '#1a0f1c', lift: 0, edge: 0 }); q.ink('M' + (k * 2 - 6) + ' -62 L' + (k * 2 + 8) + ' -61', { w: 2, c: '#6a2a24' });
  if (n % 4 === 1) q.cut('M-22 -92 Q-26 -116 0 -117 Q26 -116 22 -92 L15 -101 L-15 -101 Z', { fill: hr, lift: 2 }); if (n % 4 === 2) { q.cut('M-34 -98 Q0 -112 34 -98 L20 -104 L16 -134 L-16 -134 L-20 -104 Z', { fill: '#2f2938', lift: 2.4 }); } if (n % 4 === 3) { q.cut('M-20 -96 L-24 -122 L-11 -108 L0 -126 L11 -108 L24 -122 L20 -96 Z', { fill: GOLD, lift: 2.4 }); }
}
root.Scenes['duchess/gallery'] = { spot: [566, 704], goat: { x: 980, y: 706, s: 1 }, draw: function (on) {
  var i, FL = 616, LAMPS = [230, 384, 538, 692, 846, 1000, 1154, 1308];
  lampBy(on, { near: '#40304c', far: '#5e4a6c', back: '#ffbf7a', rim: .36, foot: .8, lamps: LAMPS.map(function (x) { return { x: x, y: 640, r: 330, i: .42, z0: .12, c: '#ffb45e' }; }).concat([{ x: 770, y: 620, r: 900, sy: .8, i: .45, z0: .8, c: '#ffb060' }]) });
  var wall = on.sheet(.9, 11, 1, function (p) {
    p.cut(R(90, 70, 1360, 560), { fill: '#5f3f52', lift: 0, curl: .04 }); for (i = 0; i < 28; i++) p.cut(R(96 + i * 50, 70, 24, 380), { fill: '#6b485c', lift: 0, edge: .3 }); p.cut(R(90, 452, 1360, 12), { fill: '#a5703c', lift: 3 }); for (i = 0; i < 14; i++) p.cut(R(100 + i * 98, 474, 84, 122), { fill: '#6d4636', lift: 2.4 }); p.cut(R(90, 602, 1360, 16), { fill: '#a5703c', lift: 3 });
    /* a door at each end */
    [[196, 1], [1344, -1]].forEach(function (q) { p.cut('M' + (q[0] - 72) + ' 616 L' + (q[0] - 72) + ' 260 L' + (q[0] + 72) + ' 260 L' + (q[0] + 72) + ' 616 Z', { fill: '#94683f', lift: 6 }); p.cut(R(q[0] - 56, 278, 112, 338), { fill: '#7a4c32', lift: 1 }); [292, 404, 510].forEach(function (y) { p.cut(R(q[0] - 44, y, 88, 90), { fill: '#8f5a3a', lift: 2 }); }); p.cut(E(q[0] + q[1] * 42, 456, 7), { fill: GOLD, lift: 3 }); });
    [[372, 250, 122, 160], [512, 226, 116, 200], [660, 256, 130, 168], [972, 240, 124, 186], [1116, 266, 112, 148], [1228, 214, 80, 104]].forEach(function (f, n) { ancestor(p.at(f[0], f[1], 1, (n % 3) - 1), f[2], f[3], n); }); [[1228, 356, 78, 100, 7], [300, 176, 0, 0, 0]].forEach(function (f) { if (f[2]) ancestor(p.at(f[0], f[1]), f[2], f[3], f[4]); });
    ancestor(p.at(816, 244), 150, 200, 0);
  }, null, [90, 70, 1360, 560]);
  /* the dancers, as they see themselves */
  function pair(x, k, seed, ms, d) {
    move(shadow(on, [x - 210, 90, 420, 530], '#1a0c22', .66, 2.4, function (p) {
      var q = p.at(x, 612, k); flat(q, 'M-78 0 C-74 -90 -50 -130 -40 -170 C-62 -176 -60 -220 -34 -226 L-30 -236 C-52 -246 -50 -284 -24 -286 C2 -284 2 -248 -14 -238 L-8 -226 C4 -220 10 -210 12 -196 L52 -214 L56 -202 L14 -176 C10 -150 30 -80 46 0 Z');
      flat(q, 'M40 0 L48 -120 C40 -150 40 -206 58 -220 L62 -234 C44 -246 48 -284 72 -284 C98 -282 98 -246 80 -234 L82 -222 C108 -214 112 -160 104 -118 L112 0 L88 0 L78 -96 L66 0 Z'); flat(q, 'M60 -206 Q20 -236 -14 -196 L-10 -188 Q20 -216 58 -190 Z'); if (seed % 2) flat(q, 'M58 -268 L52 -316 L92 -316 L88 -268 Z M44 -272 L102 -272 L100 -264 L46 -264 Z'); else flat(q, 'M46 -270 Q40 -304 74 -304 Q106 -302 98 -268 Z M78 -300 Q96 -330 112 -318 Q100 -312 90 -296 Z');
    }), [{ transform: 'translateX(' + -d + 'px) skewX(-2deg)' }, { transform: 'translateX(' + d * .2 + 'px) skewX(2.4deg) scale(1,1.02)' }, { transform: 'translateX(' + d + 'px) skewX(-1.6deg)' }, { transform: 'translateX(' + d * .1 + 'px) skewX(2deg) scale(1,1.02)' }, { transform: 'translateX(' + -d + 'px) skewX(-2deg)' }], ms, x, 612);
  }
  pair(560, 1.4, 1, 7000, 60); pair(1010, 1.52, 2, 8600, 70);
  /* a tablecloth, over somebody who isn't to be looked at */
  move(on.sheet(.7, 17, 1.5, function (p) { p.cut('M726 136 Q816 126 906 136 L912 330 Q900 352 888 334 Q872 358 856 336 Q838 360 820 338 Q802 362 784 338 Q768 358 752 336 Q738 354 722 332 Z', { fill: '#f6ecda', lift: 6, to: '#e2d2c4' }); p.ink('M750 142 Q744 240 752 330 M790 138 Q798 240 786 334 M836 138 Q828 240 838 334 M880 140 Q888 240 878 332', { w: 3, a: .35 }); p.cut('M724 316 Q816 330 910 314 L911 324 Q816 340 723 326 Z', { fill: GREEN, lift: 0, edge: .4 }); }, null, [716, 126, 202, 236]), [{ transform: 'none' }, { transform: 'none', offset: .5 }, { transform: 'skewX(4deg) scaleY(.97)', offset: .58 }, { transform: 'skewX(-3deg)', offset: .68 }, { transform: 'skewX(1.6deg)', offset: .78 }, { transform: 'none', offset: .88 }, { transform: 'none' }], 9000, 816, 136);
  /* a floor that shows everything twice */
  on.sheet(.4, 41, 0, function (p) {
    p.cut(R(90, FL, 1360, 152), { fill: '#7a4c3a', lift: 0, edge: 0, curl: 0 }); var g = p.s.g, k = p.s.k, w = wall.c; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = .5; g.translate(0, (FL - p.s.y + p.s.pad) * k); g.scale(1, -1); if (w.width > 1) g.drawImage(w, 0, (300 - 70 + wall.pad) * k, w.width, 316 * k, 0, -152 * k, w.width, 152 * k); g.restore();
    for (i = 0; i < 19; i++) p.ink('M' + (120 + i * 72) + ' ' + FL + ' L' + (770 + (120 + i * 72 - 770) * 1.3) + ' 768', { w: 1.8, even: 1, a: .4 }); p.ink('M90 ' + (FL + 2) + ' L1450 ' + (FL + 2), { w: 3, even: 1, a: .7 });
    LAMPS.forEach(function (x) { p.bloom(x, 668, 70, '#ffb45a', .5); });
  }, { back: null, shadow: null }, [90, FL, 1360, 146]);
  /* gilt chairs, and everybody's coats */
  on.sheet(.34, 43, 3, function (p) {
    [[318, '#33678c', 1], [444, '', 0], [690, '#bf3a2e', 1], [826, '#3a3344', 1], [1096, '', 0], [1216, '#6d7c3c', 1]].forEach(function (c, j) { var q = p.at(c[0], 652, 1.02); [[-26, 0, -22, -56], [26, 0, 22, -56]].forEach(function (l) { q.cut(poly([[l[0] - 3, 0], [l[0] + 3, 0], [l[2] + 3, l[3]], [l[2] - 3, l[3]]]), { fill: GOLD, lift: 2 }); }); q.cut('M-32 -60 L32 -60 L28 -48 L-28 -48 Z', { fill: '#a5304a', lift: 2.4 }); q.cut('M-28 -58 L-32 -128 Q0 -152 32 -128 L28 -58 L20 -58 L23 -122 Q0 -138 -23 -122 L-20 -58 Z', { fill: GOLD, lift: 3 }); q.cut(E(0, -98, 15, 20), { fill: mix(GOLD, '#fff', .15), lift: 2 }); if (c[1]) { q.cut('M-36 -122 Q0 -148 38 -120 L46 -52 L38 -20 L26 -46 L12 -16 L0 -48 L-14 -22 L-26 -50 L-42 -30 Z', { fill: c[1], lift: 4, to: mix(c[1], '#120c1c', .4) }); q.ink('M-10 -132 Q-14 -80 -18 -34 M16 -132 Q18 -80 16 -28', { w: 2.4, a: .5 }); if (j % 2 === 0) { q.at(2, -146).cut('M-26 0 Q-24 -8 -14 -8 L-12 -34 L14 -34 L16 -8 Q26 -8 28 0 Z', { fill: '#2f2938', lift: 3 }); } } });
  }, null, [270, 500, 1000, 160]);
  /* footlights, near enough */
  on.sheet(.26, 45, 3, function (p) { LAMPS.forEach(function (x, j) { p.cut(R(x - 5, 648 - (j % 3) * 3, 10, 24), { fill: '#fff4d6', lift: 2 }); p.cut('M' + (x - 13) + ' 672 L' + (x + 13) + ' 672 L' + (x + 9) + ' 679 L' + (x - 9) + ' 679 Z', { fill: GOLD, lift: 2 }); p.s.late.push(function () { var y = 648 - (j % 3) * 3; p.cut('M' + x + ' ' + y + ' C' + (x - 9) + ' ' + (y - 6) + ' ' + (x - 6) + ' ' + (y - 16) + ' ' + x + ' ' + (y - 28) + ' C' + (x + 7) + ' ' + (y - 16) + ' ' + (x + 9) + ' ' + (y - 6) + ' ' + x + ' ' + y + ' Z', { fill: '#ffbe4a', lift: 0, edge: 0, over: 1, grain: 0 }); p.cut('M' + x + ' ' + y + ' Q' + (x - 5) + ' ' + (y - 9) + ' ' + x + ' ' + (y - 18) + ' Q' + (x + 5) + ' ' + (y - 9) + ' ' + x + ' ' + y + ' Z', { fill: '#fff8d4', lift: 0, edge: 0, over: 1, grain: 0 }); }); p.bloom(x, 636, 80, '#ffc870', .55, true); }); }, null, [200, 600, 1140, 90]);
} };

/* ================= 5. the landing window ================= */
root.Scenes['duchess/window'] = { spot: [330, 704], goat: { x: 520, y: 706, s: 1 }, draw: function (on) {
  var i, HOLE = 'M420 560 L420 230 Q428 112 720 108 Q1012 112 1020 230 L1020 560 Z';
  lampBy(on, { near: '#333058', far: '#26305e', back: '#a9baff', rim: .3, foot: .85, lamps: [{ x: 560, y: 180, r: 520, i: .5, z0: .4, c: '#a9bdff' }, { x: 720, y: 640, r: 520, sy: .6, i: .45, z1: .5, c: '#a9bdff' }] });
  on.far(function () {
    on.put(T.sky({ x: 400, y: 90, w: 640, h: 300, sun: [720, 2600], seed: 71, stars: 70, bands: [['#0d1636', 0], ['#152450', .24], ['#1f376a', .5], ['#30507f', .74]], clouds: [[.24, .3, .5, 10, '#263f70', .7], [.8, .54, .4, 9, '#3d5a8a', .7]] }), 0);
    on.sheet(.98, 7, 1, function (p) { p.cut(E(560, 196, 34), { fill: '#f1ecda', lift: 0, edge: .4 }); p.cut(E(550, 188, 8, 6), { fill: '#d9d6cc', lift: 0, edge: .2 }); p.bloom(560, 196, 110, '#b9caff', .5, true); }, { ambient: '#e9ecff', back: null, foot: null, shadow: null }, [480, 120, 160, 160]);
    /* the river, wide and black; Yon on the other side of it, and an island that isn't worth it */
    on.sheet(.95, 9, 1, function (p) {
      p.cut('M400 352 C470 334 560 346 660 338 C780 328 900 342 1040 330 L1040 600 L400 600 Z', { fill: '#1b2a52', lift: 0 }); p.cut('M400 366 L1040 360 L1040 530 L400 530 Z', { fill: '#101b3e', lift: 0, edge: .5 });
      var r = p.s.r, d = ''; for (i = 0; i < 30; i++) { var y = 374 + i * 4.8, w = 5 + r() * (8 + i * 1.1), x = 566 + (r() - .5) * (10 + i * 2.4); d += 'M' + (x - w) + ' ' + y + ' Q' + x + ' ' + (y - 3) + ' ' + (x + w) + ' ' + y + ' Q' + x + ' ' + (y + 3) + ' ' + (x - w) + ' ' + y + ' Z '; } p.cut(d, { fill: '#dfe6ff', lift: 0, edge: 0, facet: 5 });
      p.cut('M704 446 Q730 424 790 424 Q850 424 872 446 Q790 458 704 446 Z', { fill: '#2c3a63', lift: 3 }); p.cut('M712 446 Q790 460 866 446 L856 456 Q790 466 724 456 Z', { fill: '#0b1330', lift: 0, edge: 0, alpha: .6 }); S.tree(p.at(790, 430, .8), { kind: 'bare', h: 96, trunk: '#4a5680' });
      p.cut('M400 528 C500 506 600 522 720 512 C840 502 930 520 1040 508 L1040 600 L400 600 Z', { fill: '#141d40', lift: 4 }); p.ink('M446 566 L448 520 M470 566 L470 526 M940 560 L942 506 M966 562 L964 514 M986 562 L988 508', { w: 3, even: 1, c: '#2c3a63', a: 1, atop: false });
    }, null, [400, 320, 640, 280]);
  });
  /* everybody's fires, each at its own speed */
  [[[430, 350], [512, 346], [604, 344], [716, 336], [842, 336], [958, 338]], [[472, 347], [560, 345], [662, 340], [780, 334], [902, 338], [1002, 334]], [[444, 540], [560, 532], [668, 536], [806, 524], [906, 532], [1000, 526]]].forEach(function (list, k) {
    move(on.sheet(.94, 21 + k, 1, function (p) { list.forEach(function (f, j) { var s = k === 2 ? 1.5 : .8, q = p.at(f[0], f[1], s + (j % 3) * .14); q.cut('M0 0 C-7 -2 -7 -10 -2 -17 Q1 -21 1 -26 Q8 -16 7 -9 C7 -2 4 0 0 0 Z', { fill: '#ff8a2e', lift: 0, edge: 0, over: 1, grain: 0 }); q.cut('M0 -1 Q-4 -5 0 -13 Q5 -6 0 -1 Z', { fill: '#ffe08a', lift: 0, edge: 0, over: 1, grain: 0 }); p.bloom(f[0], f[1] - 8, 34 * s, '#ff9a3c', .6, true); if (k < 2) p.cut('M' + (f[0] - 2) + ' ' + (f[1] + 24) + ' L' + (f[0] + 2) + ' ' + (f[1] + 24) + ' L' + (f[0] + 3) + ' ' + (f[1] + 50) + ' L' + (f[0] - 3) + ' ' + (f[1] + 50) + ' Z', { fill: '#ff9a3c', lift: 0, edge: 0, over: 1, alpha: .35, grain: 0 }); }); }, { ambient: '#ffffff', back: null, foot: null, shadow: null }, [410, 300, 620, 260]), [{ opacity: 1 }, { opacity: .7 }, { opacity: 1 }, { opacity: .55 }, { opacity: .9 }, { opacity: 1 }], [1500, 1900, 1300][k], 720, 440);
  });
  /* a tall window with no curtain */
  on.sheet(.5, 31, 3, function (p) {
    p.cut(R(90, 60, 1360, 600) + ' ' + HOLE, { fill: '#7a5a5c', lift: 10, to: '#5a4456' }); for (i = 0; i < 4; i++) p.cut(R(110 + i * 72, 130, 60, 380), { fill: '#86646a', lift: 2.4 }); for (i = 0; i < 6; i++) p.cut(R(1050 + i * 72, 130, 60, 380), { fill: '#86646a', lift: 2.4 });
    p.cut('M396 566 L396 226 Q404 86 720 82 Q1036 86 1044 226 L1044 566 L1020 566 L1020 230 Q1012 112 720 108 Q428 112 420 230 L420 566 Z', { fill: '#b98f74', lift: 6 }); [540, 720, 900].forEach(function (x) { p.cut(R(x - 6, x === 720 ? 104 : 118, 12, 446), { fill: '#a07a66', lift: 4 }); }); [232, 350, 468].forEach(function (y) { p.cut(R(416, y, 608, 9), { fill: '#a07a66', lift: 3 }); });
    p.cut('M372 552 L1068 552 L1080 580 L360 580 Z', { fill: '#cba084', lift: 7 }); p.cut('M384 580 L1056 580 L1050 594 L390 594 Z', { fill: '#94705c', lift: 2 });
  });
  /* the lamp. It would be the easiest thing in the world */
  on.sheet(.44, 33, 4, function (p) { lampCold(p, 830, 566, 1.7); p.at(894, 562, 1, 8).cut(R(-17, -9, 34, 12), { fill: '#e2703a', lift: 2.4 }); p.at(894, 562, 1, 8).ink('M-10 -3 L10 -3', { w: 1.6, even: 1, c: '#fff4d8', a: .9 }); }, null, [770, 420, 160, 160]);
  /* the turn of the stairs */
  on.sheet(.3, 41, 5, function (p) {
    T.floor(p, 90, 1450, 648, 768, { grooves: 4, fill: '#8a6058' }); p.cut('M540 660 L900 660 L1000 762 L440 762 Z', { fill: '#a9bdff', lift: 0, edge: 0, alpha: .16, grain: .3 }); p.ink('M660 660 L620 762 M780 660 L820 762', { w: 5, even: 1, a: .35 });
    for (i = 0; i < 6; i++) { var x = 1120 + i * 40, y = 690 - i * 26; p.cut('M' + x + ' ' + y + ' L1470 ' + y + ' L1470 770 L' + x + ' 770 Z', { fill: mix('#9a6a5a', '#2a1c34', i * .07), lift: 4 }); p.cut('M' + (x - 7) + ' ' + y + ' L1470 ' + y + ' L1470 ' + (y + 8) + ' L' + (x - 7) + ' ' + (y + 8) + ' Z', { fill: '#b98270', lift: 2 }); p.cut('M' + (x + 26) + ' ' + (y + 8) + ' L1470 ' + (y + 8) + ' L1470 ' + (y + 26) + ' L' + (x + 26) + ' ' + (y + 26) + ' Z', { fill: '#a83a3a', lift: 1 }); }
    for (i = 0; i < 6; i++) p.cut(R(1118 + i * 44, 566 - i * 29, 9, 130), { fill: '#b98270', lift: 3 }); p.cut('M1096 574 L1376 388 L1380 402 L1100 590 Z', { fill: '#cba084', lift: 5 }); p.cut(R(1086, 556, 26, 210), { fill: '#b98270', lift: 6 }); p.cut(E(1099, 546, 18), { fill: '#cba084', lift: 4 });
  }, null, [90, 380, 1360, 390]);
} };

/* ================= 6. Mr Pellow's office ================= */
function string(p, r, c) { p.cut(E(0, -r, r), { fill: c, lift: 4 }); var d = '', i; for (i = -3; i < 4; i++) { d += 'M' + -r * .9 + ' ' + (-r + i * r * .26) + ' Q0 ' + (-r * 1.5 + i * r * .28) + ' ' + r * .9 + ' ' + (-r + i * r * .26) + ' M' + i * r * .26 + ' ' + -r * 1.9 + ' Q' + (i * r * .3 + r * .4) + ' ' + -r + ' ' + i * r * .26 + ' ' + -r * .1 + ' '; } p.ink(d, { w: 1.7, even: 1, a: .45 }); }
var BOOT = 'M-22 0 L-24 -14 Q-24 -34 -20 -52 L-26 -176 Q-2 -186 26 -176 L22 -64 Q24 -44 44 -36 L78 -28 Q92 -20 90 -8 L88 0 L26 0 L22 -10 L10 -8 L8 0 Z';
root.Scenes['duchess/desk'] = { spot: [396, 704], goat: { x: 1262, y: 706, s: 1 }, draw: function (on) {
  var i, j, CX = 1010, CY = 470;
  lampBy(on, { near: '#30304a', far: '#2c2c48', back: '#d9e8a8', rim: .3, foot: .75, lamps: [{ x: CX, y: CY + 60, r: 560, i: .95, z0: .1, c: '#ffd98a' }, { x: CX - 120, y: 330, r: 560, i: .5, z0: .6, c: '#a9d08a' }, { x: 214, y: 590, r: 260, i: .8, z0: .3, z1: .8, c: '#ff8a3c' }] });
  /* pigeonholes: every one of them exact */
  on.sheet(.9, 11, 1, function (p) {
    p.cut(R(90, 70, 1360, 580), { fill: '#6a5a50', lift: 0, curl: .03 }); p.cut(R(330, 100, 1060, 430), { fill: '#94683f', lift: 5 }); var dark = '', cs = ['#f3e6c8', '#e0cfa8', '#c9d4d8', '#e9c9b4'];
    for (j = 0; j < 6; j++) for (i = 0; i < 17; i++) dark += R(342 + i * 61.4, 112 + j * 69, 52, 60) + ' '; p.cut(dark, { fill: '#3a2820', lift: 0, edge: .8 });
    cs.forEach(function (c, k) { var d = ''; for (j = 0; j < 6; j++) for (i = 0; i < 17; i++) if ((i * 7 + j * 5) % 4 === k) { var x = 342 + i * 61.4, y = 172 + j * 69, n = (i * 3 + j) % 3; if (n === 0) for (var a = 0; a < 3; a++) d += E(x + 12 + a * 14, y - 9, 6.4) + ' '; else if (n === 1) for (a = 0; a < 4; a++) d += R(x + 5, y - 8 - a * 7, 42, 5) + ' '; else for (a = 0; a < 5; a++) d += R(x + 6 + a * 8.4, y - 44 + (a % 2) * 3, 6, 44 - (a % 2) * 3) + ' '; } p.cut(d, { fill: c, lift: 2, facet: 5 }); });
    var t = ''; for (j = 0; j < 6; j++) for (i = 0; i < 17; i++) t += R(357 + i * 61.4, 170 + j * 69, 22, 8) + ' '; p.cut(t, { fill: '#e8cf8a', lift: 1.2 });
  }, null, [90, 70, 1360, 580]);
  /* the boot, on its way somewhere */
  move(shadow(on, [560, 90, 420, 480], '#0c0a18', .62, 2.6, function (p) { flat(p.at(800, 560, 2.35, -6, true), BOOT); }), [{ transform: 'translateX(0) rotate(0deg)' }, { transform: 'translate(-6px,-16px) rotate(-3.5deg)', offset: .12 }, { transform: 'translateX(-22px) rotate(1deg)', offset: .24 }, { transform: 'translateX(-22px)', offset: .5 }, { transform: 'translate(-14px,-14px) rotate(3deg)', offset: .62 }, { transform: 'translateX(0) rotate(0deg)', offset: .74 }, { transform: 'translateX(0)' }], 5200, 760, 560);
  /* a small stove, doing its best */
  on.sheet(.5, 17, 3, function (p) {
    p.cut(R(200, 60, 28, 420), { fill: '#46465c', lift: 4 }); [150, 300].forEach(function (y) { p.cut(R(194, y, 40, 10), { fill: '#59597a', lift: 2 }); }); p.cut('M150 660 L160 636 L174 636 L172 660 Z M278 660 L268 636 L254 636 L256 660 Z', { fill: '#33334a', lift: 2 }); p.cut('M146 640 L150 500 Q152 474 214 472 Q276 474 278 500 L282 640 Z', { fill: '#46465c', lift: 5 }); p.cut('M136 494 L292 494 L286 480 L142 480 Z', { fill: '#59597a', lift: 4 }); p.lit(R(176, 536, 76, 50), { c: '#ff8a34', c2: '#a5341c', halo: 2, bars: ['M195 536 L195 586', 'M214 536 L214 586', 'M233 536 L233 586'], bw: 5, bc: '#33334a' }); p.cut(R(170, 604, 88, 14), { fill: '#59597a', lift: 2 });
    /* a coal scuttle; eleven pieces, in order */
    p.cut('M306 660 L300 612 L372 606 L366 660 Z', { fill: '#59597a', lift: 4 }); for (i = 0; i < 5; i++) p.cut(E(312 + i * 12, 608, 9, 8), { fill: '#1c1a28', lift: 2 });
  }, null, [130, 60, 250, 610]);
  on.sheet(.3, 41, 0, function (p) { T.floor(p, 90, 1450, 650, 768, { grooves: 4, fill: '#7a5a48' }); p.cut('M560 676 L1240 676 L1300 762 L500 762 Z', { fill: '#4f6a5c', lift: 1.4 }); p.cut('M580 684 L1224 684 L1272 752 L532 752 Z', { fill: '#5f7d6a', lift: 1 }); }, { back: null, shadow: null }, [90, 640, 1360, 128]);
  /* the desk */
  on.sheet(.24, 43, 4, function (p) {
    p.cut(R(604, 576, 136, 142), { fill: '#7a4c30', lift: 5 }); p.cut(R(1064, 576, 136, 142), { fill: '#7a4c30', lift: 5 }); p.cut(R(740, 576, 324, 60), { fill: '#5e3826', lift: 1 }); [[604, 586], [604, 632], [604, 678], [1064, 632], [1064, 678]].forEach(function (q) { p.cut(R(q[0] + 10, q[1], 116, 38), { fill: '#94623c', lift: 3 }); p.cut(E(q[0] + 68, q[1] + 19, 6), { fill: GOLD, lift: 2.4 }); }); p.cut(R(764, 584, 276, 34), { fill: '#94623c', lift: 3 }); p.cut(E(902, 601, 6), { fill: GOLD, lift: 2.4 });
    /* one drawer, open. He'd be mortified */
    p.cut('M1072 588 L1192 588 L1204 604 L1060 604 Z', { fill: '#1c1220', lift: 0 }); p.cut('M1082 584 L1128 580 L1130 600 L1084 602 Z M1138 586 L1176 582 L1180 602 L1140 602 Z', { fill: '#f6ead2', lift: 2 }); p.cut('M1056 602 L1208 602 L1206 634 L1058 634 Z', { fill: '#a5703f', lift: 7 }); p.cut(E(1132, 618, 6), { fill: GOLD, lift: 2.4 });
    p.cut('M580 556 L1224 556 L1236 580 L568 580 Z', { fill: '#b57c4c', lift: 6 }); p.ink('M596 568 L1212 568', { w: 1.8, even: 1, a: .35 });
    /* six balls of string */
    [31, 26, 21.5, 17.5, 14, 10.5].reduce(function (x, r, k) { string(p.at(x + r, 558), r, ['#c9a066', '#d9b77c', '#b8875a', '#d2ab6c', '#c09a5e', '#e2c48a'][k]); return x + r * 2 + 6; }, 596);
    /* the blotter, and what's standing on it */
    p.cut('M822 552 L966 552 L974 564 L814 564 Z', { fill: '#3f6a58', lift: 2 }); p.at(872, 556, .92).cut(BOOT, { fill: '#4a2f28', lift: 5, to: '#2c1a1e' }); p.at(872, 556, .92).ink('M-22 -160 Q0 -170 24 -160 M-18 -56 Q0 -48 22 -58 M30 -34 Q50 -26 70 -24', { w: 2.4, c: '#d9a066', a: .6 }); p.at(872, 556, .92).cut('M-26 -176 Q-2 -186 26 -176 Q0 -166 -26 -176 Z', { fill: '#1c1018', lift: 0, edge: .7 });
    /* ink; and the candle, in its green shade */
    p.cut('M1100 556 L1096 536 L1108 528 L1132 528 L1144 536 L1140 556 Z', { fill: '#33507a', lift: 3 }); p.cut('M1116 532 C1124 492 1146 472 1166 466 C1160 488 1146 508 1124 532 Z', { fill: '#f6ead2', lift: 2.4 });
    p.cut('M' + (CX - 26) + ' 558 L' + (CX - 18) + ' 550 L' + (CX + 18) + ' 550 L' + (CX + 26) + ' 558 Z', { fill: GOLD, lift: 2.4 }); p.cut(R(CX - 5, 506, 10, 46), { fill: '#fff4d6', lift: 2 }); p.cut('M' + (CX + 20) + ' 552 L' + (CX + 24) + ' 430 L' + (CX + 28) + ' 552 Z', { fill: GOLD, lift: 1.6 }); p.cut('M' + (CX - 24) + ' 430 L' + (CX + 24) + ' 430 L' + (CX + 50) + ' 486 L' + (CX - 50) + ' 486 Z', { fill: '#3f8a62', lift: 5 });
    p.s.late.push(function () { p.cut('M' + CX + ' 506 C' + (CX - 9) + ' 500 ' + (CX - 6) + ' 492 ' + CX + ' 482 C' + (CX + 7) + ' 492 ' + (CX + 9) + ' 500 ' + CX + ' 506 Z', { fill: '#ffe08a', lift: 0, edge: 0, over: 1, grain: 0 }); }); p.lit('M' + (CX - 47) + ' 484 L' + (CX + 47) + ' 484 L' + (CX + 40) + ' 492 L' + (CX - 40) + ' 492 Z', { c: '#ffe9a8', halo: 0 }); p.bloom(CX, 504, 190, '#ffe09a', .5, true);
  }, null, [560, 380, 690, 350]);
} };

/* ================= 7. the back stairs ================= */
root.Scenes['duchess/backstairs'] = { spot: [596, 704], goat: { x: 412, y: 706, s: .98 }, draw: function (on) {
  var i, BX = [560, 648, 736, 824, 912, 1000, 1088];
  lampBy(on, { near: '#3a2c44', far: '#30284a', back: '#ffbe7a', rim: .36, foot: .8, lamps: [{ x: 250, y: 520, r: 900, i: .95, z0: .1, c: '#ffb866' }, { x: 250, y: 560, r: 420, i: .5, c: '#ffc880' }, { x: 950, y: 420, r: 300, i: .4, z0: .15, z1: .25, c: '#ffe0b0' }] });
  on.sheet(.9, 11, 1, function (p) {
    var j, d = ['', ''], r = p.s.r; p.cut(R(90, 70, 1360, 590), { fill: '#3f2c3a', lift: 0 }); for (i = 0; i < 25; i++) for (j = -1; j < 24; j++) { var x = 90 + j * 60 + (i % 2) * 30, a = Math.max(90, x + 1.6), b = Math.min(1450, x + 58); if (b > a + 5) d[r() < .62 ? 0 : 1] += R(a, 71 + i * 24, b - a, 21) + ' '; } p.cut(d[0], { fill: '#8a5a52', lift: 1.4, facet: 60 }); p.cut(d[1], { fill: '#9a6a5c', lift: 1.4, facet: 60 });
    /* what each of them is for */
    p.cut(R(516, 222, 618, 20), { fill: '#7a4c32', lift: 5 }); ['HALL', 'BLUE ROOM', 'LIBRARY', 'HER GRACE', 'DINING', 'GARDEN', 'NOBODY'].forEach(function (w, k) { p.cut(R(BX[k] - 37, 194, 74, 20), { fill: '#f3e6c8', lift: 1.6 }); var g = p.s.g, m = p.m; g.save(); g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); g.fillStyle = '#4a1f1c'; g.font = '900 12px Besley, Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(w, BX[k], 204.500, 68); g.restore(); });
  });
  function bell(p, x) { p = p.at(0, 46); p.ink('M' + x + ' 190 C' + (x + 34) + ' 192 ' + (x + 34) + ' 214 ' + (x + 10) + ' 214 C' + (x - 4) + ' 214 ' + (x - 2) + ' 202 ' + (x + 12) + ' 204 Q' + (x + 26) + ' 208 ' + (x + 20) + ' 226', { w: 3.4, even: 1, c: '#8a93a8', a: 1, atop: false }); p.cut('M' + (x + 2) + ' 262 Q' + (x + 6) + ' 250 ' + (x + 8) + ' 238 Q' + (x + 10) + ' 224 ' + (x + 20) + ' 224 Q' + (x + 30) + ' 224 ' + (x + 32) + ' 238 Q' + (x + 34) + ' 250 ' + (x + 38) + ' 262 Q' + (x + 20) + ' 270 ' + (x + 2) + ' 262 Z', { fill: GOLD, lift: 3, over: 1 }); p.cut(E(x + 20, 268, 5), { fill: '#a5702c', lift: 2, over: 1 }); }
  on.sheet(.8, 13, 1.5, function (p) { BX.forEach(function (x, k) { if (k !== 3) bell(p, x - 20); }); }, null, [516, 226, 620, 100]);
  /* one of them is always just finishing */
  move(on.sheet(.79, 15, 1.5, function (p) { bell(p, BX[3] - 20); }, null, [BX[3] - 40, 226, 80, 100]), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(16deg)', offset: .04 }, { transform: 'rotate(-14deg)', offset: .1 }, { transform: 'rotate(11deg)', offset: .16 }, { transform: 'rotate(-8deg)', offset: .22 }, { transform: 'rotate(5deg)', offset: .29 }, { transform: 'rotate(-3deg)', offset: .37 }, { transform: 'rotate(1.4deg)', offset: .46 }, { transform: 'rotate(0deg)', offset: .56 }, { transform: 'rotate(0deg)' }], 5200, BX[3], 234);
  /* the scullery: steam, and plates, and plates */
  on.sheet(.6, 21, 2.5, function (p) {
    p.cut('M150 660 L150 260 L398 260 L398 660 Z', { fill: '#94623c', lift: 6 }); var d = 'M172 660 L172 282 L376 282 L376 660 Z'; p.cut(d, { fill: '#e0944a', lift: 0 }); p.lit(d, { c: '#ffbe62', c2: '#c9692c', halo: 1.3, i: .95, oy: .1 });
    p.s.late.push(function () {
      p.cut(R(172, 520, 204, 14), { fill: '#7a4c32', lift: 3, over: 0 }); p.cut('M184 534 L364 534 L356 628 L192 628 Z', { fill: '#a5806a', lift: 3 }); var k; [[212, 8], [256, 15], [304, 11], [346, 6]].forEach(function (q, z) { for (k = 0; k < q[1]; k++) p.cut(E(q[0] + Math.sin(k * 1.7 + z) * 3, 516 - k * 9, 25, 6), { fill: k % 3 ? '#fff8ea' : '#dfe6ea', lift: 1.6, facet: 5 }); });
      p.cut(R(176, 344, 196, 10), { fill: '#7a4c32', lift: 3 }); [200, 234, 270, 306, 342].forEach(function (x, z) { p.cut('M' + (x - 13) + ' 344 L' + (x - 14) + ' ' + (322 - z % 2 * 8) + ' L' + (x + 14) + ' ' + (322 - z % 2 * 8) + ' L' + (x + 13) + ' 344 Z', { fill: ['#c9803a', '#b56a34'][z % 2], lift: 2 }); });
    });
    /* the door, against the wall */
    p.cut('M398 266 L470 244 L470 690 L398 660 Z', { fill: '#7a4c32', lift: 6 }); p.cut('M408 290 L460 276 L460 440 L408 440 Z M408 460 L460 462 L460 652 L408 636 Z', { fill: '#94623c', lift: 2 }); p.cut(E(414, 450, 5, 7), { fill: GOLD, lift: 2 });
  }, null, [140, 230, 340, 470]);
  [0, 1, 2].forEach(function (k) { var x = 230 + k * 46; move(on.sheet(.58, 23 + k, 2.5, function (p) { p.cut(S.leafy(p.s.r, x, 430, 28, 22, 5, 14), { fill: '#fff4e2', lift: 0, edge: .5, alpha: .8 }); }, { ambient: '#fff0dc', back: null, foot: null, shadow: null }, [x - 34, 400, 68, 60]), [{ transform: 'translate(0,60px) scale(.3)', opacity: 0 }, { transform: 'translate(6px,0) scale(1)', opacity: .8, offset: .3 }, { transform: 'translate(30px,-70px) scale(1.7)', opacity: .5, offset: .65 }, { transform: 'translate(70px,-130px) scale(2.2)', opacity: 0 }], 6600, x, 430, { at: k / 3, ease: 'linear' }); });
  on.sheet(.4, 41, 0, function (p) { T.floor(p, 90, 1450, 650, 768, { grooves: 4, fill: '#9a7464' }); p.cut('M172 654 L376 654 L640 766 L110 766 Z', { fill: '#ffc26a', lift: 0, edge: 0, alpha: .3, grain: .3 }); }, { back: null, shadow: null }, [90, 640, 1360, 128]);
  /* a narrow staircase, going up into the dark */
  on.sheet(.34, 43, 4, function (p) {
    for (i = 11; i >= 0; i--) { var x = 770 + i * 58, y = 690 - i * 42; p.cut('M' + x + ' ' + y + ' L1480 ' + y + ' L1480 770 L' + x + ' 770 Z', { fill: mix('#8a5a3c', '#1c1428', i * .055), lift: 3 }); }
    for (i = 0; i < 12; i++) { x = 770 + i * 58; y = 690 - i * 42; p.cut('M' + (x - 9) + ' ' + y + ' L' + (x + 62) + ' ' + y + ' L' + (x + 62) + ' ' + (y + 9) + ' L' + (x - 9) + ' ' + (y + 9) + ' Z', { fill: mix('#c08a5a', '#1c1428', i * .055), lift: 3 }); }
    for (i = 1; i < 12; i++) p.cut(R(766 + i * 58, 570 - i * 42, 8, 118), { fill: mix('#94623c', '#1c1428', i * .05), lift: 2.4 }); p.cut('M806 548 L1480 60 L1480 80 L812 562 Z', { fill: '#a5703f', lift: 5 }); p.cut(R(752, 520, 24, 176), { fill: '#a5703f', lift: 5 }); p.cut(E(764, 512, 17), { fill: '#c08a5a', lift: 3 }); p.cut('M766 536 L820 540 L812 562 L766 562 Z', { fill: '#a5703f', lift: 4 });
  }, null, [740, 60, 740, 710]);
  /* Tib, on the fourth stair, which puts her about level with the bells */
  on.puppet(962, 566, 220, 330, .22, 51, function (p) {
    [[-22, 0], [16, 4]].forEach(function (q) { p.cut('M' + (q[0] - 13) + ' -76 L' + (q[0] + 15) + ' -78 L' + (q[0] - 14) + ' ' + (40 + q[1]) + ' L' + (q[0] - 34) + ' ' + (36 + q[1]) + ' Z', { fill: '#566078', lift: 3 }); p.cut('M' + (q[0] - 34) + ' ' + (34 + q[1]) + ' L' + (q[0] - 13) + ' ' + (38 + q[1]) + ' L' + (q[0] - 14) + ' ' + (54 + q[1]) + ' L' + (q[0] - 48) + ' ' + (54 + q[1]) + ' Q' + (q[0] - 50) + ' ' + (42 + q[1]) + ' ' + (q[0] - 34) + ' ' + (34 + q[1]) + ' Z', { fill: '#3a2c38', lift: 3 }); });
    hero(p.at(0, -20, 1.2), DUCHY.tib, { h: 146, rod: false, legs: '#566078', look: -.6, l: [28, -118], r: [-14, 30], holdL: function (e) { e.cut('M-15 -10 L16 -14 L20 12 L8 8 L2 22 L-10 10 L-18 14 Z', { fill: '#fbf2de', lift: 2.4 }); } });
  });
  on.sheet(.2, 53, 5, function (p) {
    p.cut('M1046 566 L1094 566 L1100 516 L1040 516 Z', { fill: '#8a93a8', lift: 4 }); p.cut(E(1070, 516, 30, 7), { fill: '#59647e', lift: 1 }); p.cut(E(1070, 516, 24, 5), { fill: '#cfe0ea', lift: 0, edge: .5 }); p.ink('M1042 518 Q1070 470 1098 518', { w: 3.6, even: 1, c: '#59647e', a: 1, atop: false });
    p.cut('M1106 560 L1114 560 L1194 300 L1186 300 Z', { fill: '#c08a5a', lift: 3 }); p.cut('M1094 548 L1126 556 L1118 590 L1108 578 L1100 594 L1092 578 L1082 588 Z', { fill: '#e9dfc8', lift: 3 });
  }, null, [1020, 290, 190, 310]);
} };

/* ================= 8. the passage outside the pantry ================= */
function ham(p) { p.ink('M0 -52 L0 -30', { w: 3.4, even: 1, c: '#d9b77c', a: 1, atop: false }); p.cut('M-8 -34 L8 -34 L10 -16 C34 -4 36 44 14 62 Q0 72 -14 62 C-36 44 -34 -4 -10 -16 Z', { fill: '#b5563f', lift: 4, over: 1, to: '#d98a5a' }); p.cut('M-10 -18 L10 -18 L11 -6 Q0 0 -11 -6 Z', { fill: '#f0dcb8', lift: 1.6 }); p.ink('M-18 6 L16 34 M-22 22 L8 50 M18 4 L-16 36 M22 22 L-8 52', { w: 1.7, a: .4 }); }
root.Scenes['duchess/pantry'] = { spot: [452, 704], goat: { x: 1262, y: 706, s: 1 }, draw: function (on) {
  var i, KX = 846, KY = 478;
  lampBy(on, { near: '#302c4c', far: '#2c2a4c', back: '#ffc07a', rim: .32, foot: .75, lamps: [{ x: 664, y: 690, r: 640, i: 1, z0: .1, c: '#ffbe6a' }, { x: 770, y: 226, r: 340, i: .75, z0: .85, c: '#ffb45e' }] });
  /* behind the grating: everything there isn't, upstairs */
  on.sheet(1, 9, 0, function (p) {
    p.cut(R(520, 100, 500, 210), { fill: '#7a4a34', lift: 0 }); p.cut(R(520, 268, 500, 10), { fill: '#a5703f', lift: 4 }); ['#b5382c', '#d9a441', '#5f8a4c', '#8a4a7a', '#e2703a', '#d9a441', '#4f8a8c', '#b5382c', '#5f8a4c'].forEach(function (c, k) { var x = 548 + k * 56; p.cut('M' + (x - 17) + ' 268 L' + (x - 18) + ' 232 Q' + (x - 16) + ' 222 ' + (x - 10) + ' 220 L' + (x + 10) + ' 220 Q' + (x + 16) + ' 222 ' + (x + 18) + ' 232 L' + (x + 17) + ' 268 Z', { fill: c, lift: 3 }); p.cut(R(x - 12, 213, 24, 9), { fill: '#e9dcc0', lift: 1.6 }); p.cut(R(x - 11, 240, 22, 13), { fill: '#fbf2de', lift: 1 }); });
  }, null, [520, 100, 500, 210]);
  [[590, 0], [700, 1], [826, 2], [940, 3]].forEach(function (h) { move(on.sheet(.95, 11 + h[1], 0, function (p) { ham(p.at(h[0], 176, .86)); }, null, [h[0] - 34, 126, 68, 112]), [{ transform: 'scaleX(1)' }, { transform: 'scaleX(.62)' }, { transform: 'scaleX(1)' }, { transform: 'scaleX(.7) rotate(2deg)' }, { transform: 'scaleX(1)' }], 7000 + h[1] * 1300, h[0], 130, { at: h[1] * .23 }); });
  /* the wall: stone, all the way along */
  on.sheet(.8, 15, 1, function (p) {
    var j, d = ['', '', ''], r = p.s.r, HOLE = R(536, 116, 468, 176); p.cut(R(90, 60, 1360, 600) + ' ' + HOLE, { fill: '#4a4666', lift: 8 });
    for (i = 0; i < 12; i++) for (j = -1; j < 13; j++) { var x = 90 + j * 116 + (i % 2) * 58, y = 64 + i * 50, a = Math.max(92, x + 3), b = Math.min(1448, x + 113); if (y + 45 > 104 && y < 304) { if (a < 530) b = Math.min(b, 528); else a = Math.max(a, 1012); } if (b < a + 8) continue; d[Math.floor(r() * 2.99)] += R(a, y, b - a, 45) + ' '; } ['#8a86a0', '#7d7892', '#96929f'].forEach(function (c, k) { p.cut(d[k], { fill: c, lift: 2.4, facet: 50 }); });
    p.cut(R(520, 100, 500, 208) + ' ' + HOLE, { fill: '#a5a0b4', lift: 5 }); var g = ''; for (i = 0; i < 13; i++) g += R(558 + i * 36, 112, 7, 184) + ' '; p.cut(g, { fill: '#33334a', lift: 4, over: 1, core: '#ffd9a0' }); p.cut(R(530, 200, 480, 8), { fill: '#33334a', lift: 4, over: 1, core: '#ffd9a0' });
    /* the door: stout */
    p.cut('M600 660 L600 312 L940 312 L940 660 Z', { fill: '#a5a0b4', lift: 5 }); p.cut(R(626, 330, 288, 330), { fill: '#6d4630', lift: 1 }); for (i = 0; i < 5; i++) p.cut(R(630 + i * 57, 334, 53, 324), { fill: i % 2 ? '#94623c' : '#8a5a38', lift: 2.6 }); [[372, 1], [592, 1]].forEach(function (q) { p.cut('M626 ' + (q[0] - 13) + ' L852 ' + (q[0] - 8) + ' L880 ' + q[0] + ' L852 ' + (q[0] + 8) + ' L626 ' + (q[0] + 13) + ' Z', { fill: '#46465c', lift: 3.4, core: '#ffd9a0' }); [650, 710, 770, 830].forEach(function (x) { p.pin(x, q[0], 5); }); }); p.cut('M816 430 L878 430 L878 530 L816 530 Z', { fill: '#59597a', lift: 3.4 }); p.cut('M' + (KX - 5) + ' ' + (KY + 22) + ' L' + (KX - 3) + ' ' + (KY + 4) + ' L' + (KX + 3) + ' ' + (KY + 4) + ' L' + (KX + 5) + ' ' + (KY + 22) + ' Z ' + E(KX, KY, 8), { fill: '#120c18', lift: 0 });
  });
  /* the key's shadow: about as long as a man */
  move(shadow(on, [830, 150, 480, 370], '#0c0816', .66, 2, function (p) { var q = p.at(KX + 8, KY - 6, 1, 58); flat(q, 'M-9 0 L-7 -250 L7 -250 L9 0 Z M-7 -26 L-52 -30 L-52 -52 L-34 -54 L-34 -66 L-52 -68 L-52 -92 L-7 -90 Z'); flat(q, E(0, -312, 62, 66) + ' ' + E(0, -312, 36, 40)); }), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(1.2deg) scale(1.01)' }, { transform: 'rotate(-.8deg)' }, { transform: 'rotate(.6deg) scale(1.02)' }, { transform: 'rotate(0deg)' }], 2600, KX, KY);
  on.sheet(.6, 23, 2, function (p) { p.at(KX, KY, 1, 14).cut('M-6 -8 L62 -9 L62 -1 L-6 2 Z', { fill: '#c9a24a', lift: 4 }); p.at(KX, KY, 1, 14).cut(E(88, -5, 29, 31) + ' ' + E(88, -5, 17, 19), { fill: '#d9b25a', lift: 5 }); p.at(KX, KY, 1, 14).cut(R(52, -15, 9, 20), { fill: '#e8c878', lift: 3 }); }, null, [KX - 20, KY - 50, 170, 110]);
  /* flagstones */
  on.sheet(.4, 41, 0, function (p) { p.cut(R(90, 650, 1360, 118), { fill: '#3a3654', lift: 0, edge: 0 }); var d = ['', ''], r = p.s.r, y = 652; for (i = 0; i < 4; i++) { var h = 18 + i * 8, w = 130 + i * 40, x = 60 - r() * w; while (x < 1460) { var b = w * (.8 + r() * .4); d[r() < .5 ? 0 : 1] += 'M' + (x + 3) + ' ' + y + ' L' + (x + b - 3) + ' ' + y + ' L' + (x + b - 1) + ' ' + (y + h - 4) + ' L' + (x + 1) + ' ' + (y + h - 4) + ' Z '; x += b; } y += h; } p.cut(d[0], { fill: '#8d889e', lift: 1.8, facet: 60 }); p.cut(d[1], { fill: '#7d7890', lift: 1.8, facet: 60 }); p.bloom(664, 700, 260, '#ffc06a', .4); }, { back: null, shadow: null }, [90, 646, 1360, 122]);
  /* the company's own trunk, strapped shut. It has been to a great many places, and been asked to leave */
  on.sheet(.3, 43, 4, function (p) {
    p.cut('M176 700 L176 590 L388 590 L388 700 Z', { fill: '#8f4a34', lift: 6, to: '#6a3028' }); p.cut('M170 594 Q176 548 282 546 Q388 548 394 594 Z', { fill: '#a5583c', lift: 5 }); [212, 340].forEach(function (x) { p.cut('M' + (x - 11) + ' 700 L' + (x - 11) + ' 556 L' + (x + 11) + ' 556 L' + (x + 11) + ' 700 Z', { fill: '#4a2f2c', lift: 3 }); p.cut(R(x - 14, 604, 28, 22) + ' ' + R(x - 8, 609, 16, 12), { fill: GOLD, lift: 2.4 }); }); p.cut(R(262, 584, 38, 32), { fill: GOLD, lift: 3 }); p.cut(E(281, 598, 4), { fill: '#2a1420', lift: 0 }); [[176, 696], [388, 696], [176, 594], [388, 594]].forEach(function (q) { p.cut(E(q[0], q[1], 11), { fill: GOLD, lift: 2.4 }); });
    [[252, 654, 40, 24, '#f3e2bd', -8], [306, 664, 34, 26, '#4f8a8c', 10], [262, 628, 26, 14, '#d9a441', 4]].forEach(function (q) { p.at(q[0], q[1], 1, q[5]).cut(R(-q[2] / 2, -q[3] / 2, q[2], q[3]), { fill: q[4], lift: 1.4 }); });
  }, null, [160, 540, 246, 170]);
  /* one candle, on the floor */
  on.sheet(.26, 45, 4, function (p) { p.cut('M642 706 L650 696 L678 696 L686 706 Z', { fill: GOLD, lift: 3 }); p.cut('M684 702 Q704 698 698 690 Q690 684 682 696 Z', { fill: GOLD, lift: 2 }); p.cut(R(656, 652, 16, 46), { fill: '#fff4d6', lift: 2.4 }); p.s.late.push(function () { p.cut('M664 652 C651 644 655 630 664 614 C674 630 678 644 664 652 Z', { fill: '#ffb83e', lift: 0, edge: 0, over: 1, grain: 0 }); p.cut('M664 651 Q657 642 664 628 Q672 642 664 651 Z', { fill: '#fff8d4', lift: 0, edge: 0, over: 1, grain: 0 }); }); p.bloom(664, 632, 170, '#ffc86a', .6, true); }, null, [630, 600, 80, 110]);
  /* Mr Pellow, with a napkin. He's so sorry you had to see this */
  on.puppet(1092, 704, 230, 340, .16, 55, function (p) { pellow(p.at(0, 0, 1.32), { look: -.6, l: [22, -100], r: [-12, 18], holdL: function (e) { e = e.at(-4, -14, 1, 78); e.cut('M-16 -6 L16 -8 L20 58 L8 50 L0 62 L-10 50 L-20 58 Z', { fill: '#fffaf0', lift: 3 }); e.ink('M-6 0 L-8 44 M7 0 L8 44', { w: 1.6, a: .35 }); } }); });
} };
})(window);
