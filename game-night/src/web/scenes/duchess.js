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
  function lampCold(p, x, y, s) { var q = p.at(x, y, s); q.cut('M-20 0 L-14 -8 L14 -8 L20 0 Z', { fill: '#8a6a4a', lift: 2 }); q.cut('M-13 -8 Q-18 -24 -6 -28 L6 -28 Q18 -24 13 -8 Z', { fill: '#9a7650', lift: 2 }); q.cut('M-9 -30 Q-16 -46 -6 -56 L-5 -74 L5 -74 L6 -56 Q16 -46 9 -30 Z', { fill: '#8fa2c4', lift: 1.5, alpha: .75 }); q.ink('M0 -30 L0 -40', { w: 2, even: 1 }); }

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
} };

})(window);
