/* theatre.js: the building. Sky, floor, curtains, proscenium, footlights, boxes, and the
   one lighting rig that every sheet is lit by. The footlights are the clock: put one out
   and that end of the stage goes dark. */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, I = S.INK, mix = P.mix, rgba = P.rgba, E = P.Path.ellipse, R = P.Path.rect, poly = P.Path.poly;

/* ---------- light ---------- z: 0 at the footlights, 1 at the back cloth */
function Rig(o) {
  this.candles = o.candles; this.sky = o.sky; this.spot = o.spot; this.dim = o.dim === undefined ? 1 : o.dim; this.y = o.y;
}
Rig.prototype.ambient = function (z) { return mix(mix('#4a4568', '#6b6590', Math.max(0, z)), '#0c0a18', 1 - this.dim); };
Rig.prototype.lamps = function (z) {
  var out = [], d = this.dim, y = this.y, u = Math.max(0, Math.min(1, z));
  this.candles.forEach(function (c) { if (c.on) out.push({ x: c.x, y: y, r: 340 + 620 * u, i: (.80 - .62 * u) * d, c: '#ffbb7a' }); });
  if (this.sky) out.push({ x: this.sky.x, y: this.sky.y, r: this.sky.r || 760, i: .95 * Math.pow(u, 1.3) * d, c: this.sky.c || '#ff9358' });
  if (this.spot && z >= 0) out.push({ x: this.spot.x, y: this.spot.y, r: this.spot.r, sy: 1.25, i: .62 * (1 - u) * d, c: '#fff0cf' });
  return out;
};
Rig.prototype.back = function (z) { return z > .12 && this.sky ? rgba('#ffb27a', .10 + .5 * z) : null; };
Rig.prototype.foot = function (z) { return z >= 0 ? rgba('#ffd59a', .42 * (1 - z)) : null; };
Rig.prototype.shadow = function (z) {
  return [{ x: 0, y: -3, b: 7, a: .42 }, { x: 15, y: -15, b: 20, a: .26 }, { x: -17, y: -17, b: 24, a: .24 }, { x: 2, y: -30, b: 46, a: .24 }];
};

/* ---------- the back cloth: torn tissue, lit from behind ---------- */
function sky(o) {
  var s = new P.Sheet({ x: o.x, y: o.y, w: o.w, h: o.h, pad: 0, seed: o.seed || 9, cls: o.cls });
  root.Theatre.job(function () { paintSky(s, o); });
  return s;
}
function paintSky(s, o) {
  var g = s.g, r = s.r, k = s.k, W = s.c.width, H = s.c.height, i, j;
  var b = o.bands || [['#121b3c', 0], ['#1d2f58', .15], ['#2c4f6e', .25], ['#5a7484', .345], ['#a58a86', .425], ['#d98a6c', .49], ['#ea7b48', .56], ['#f09a4c', .635], ['#f6bd62', .72]];
  g.fillStyle = b[0][0]; g.fillRect(0, 0, W, H);
  function torn(y, amp, slope) { return P.Path.ragged(r, -20, y - slope, W / k + 20, y + slope, amp, 5); }
  function lay(top, bot, c, a) {
    var pts = top.concat(bot.slice().reverse()), path = P.trace([{ p: pts.map(function (q) { return [q[0] * k, q[1] * k]; }), z: true }]);
    g.save(); g.shadowColor = 'rgba(30,8,40,.35)'; g.shadowBlur = 9 * k; g.shadowOffsetY = -2 * k; g.globalAlpha = a; g.fillStyle = c; g.fill(path); g.restore();
    g.save(); g.clip(path);
    [[4.5, .16], [2.4, .30], [1, .5]].forEach(function (q) { g.lineWidth = q[0] * 2 * k * (.8 + r() * .5); g.strokeStyle = rgba(mix(c, '#fff1d8', .62), q[1]); g.stroke(path); });
    g.restore();
  }
  b.forEach(function (q, n) {
    if (!n) return;
    var y = q[1] * o.h, t = torn(y, 9, (r() - .5) * 16);
    lay(t, [[-20, o.h + 30], [o.w + 20, o.h + 30]], q[0], .86);
  });
  (o.clouds || [[.60, .30, .50, 24, '#8d7f98', .6], [.17, .385, .42, 22, '#c98482', .7], [.86, .43, .44, 18, '#ee9a6a', .75], [.36, .50, .56, 15, '#f7b877', .8], [.90, .18, .34, 20, '#33507a', .6], [.30, .20, .26, 14, '#3f5a80', .5]]).forEach(function (c) {
    var cx = c[0] * o.w, cy = c[1] * o.h, L = c[2] * o.w / 2, n = Math.round(L / 3), T = [], B = [], a1 = 0, a2 = 0;
    for (i = 0; i <= n; i++) { var u = i / n * 2 - 1, e = Math.pow(1 - u * u, .7); a1 = a1 * .8 + (r() - .5) * 7; a2 = a2 * .8 + (r() - .5) * 5; T.push([cx + u * L, cy - e * c[3] * (.8 + .35 * Math.sin(u * 7 + cx)) - a1 * e]); B.push([cx + u * L, cy + e * c[3] * .45 + a2 * e]); }
    lay(T, B, c[4], c[5]);
  });
  /* the lamp behind the cloth */
  var sx = (o.sun[0] - o.x) * k, sy = (o.sun[1] - o.y) * k;
  g.save(); g.globalCompositeOperation = 'lighter';
  [[o.w * .60, '#ff5a2a', .30], [o.w * .34, '#ff9a3c', .34], [o.w * .15, '#ffe0a0', .30]].forEach(function (q) { var h = g.createRadialGradient(sx, sy, 0, sx, sy, q[0] * k); h.addColorStop(0, rgba(q[1], q[2])); h.addColorStop(.45, rgba(q[1], q[2] * .4)); h.addColorStop(1, rgba(q[1], 0)); g.fillStyle = h; g.fillRect(0, 0, W, H); });
  g.restore();
  /* creases: tissue is never ironed */
  g.save(); g.globalCompositeOperation = 'overlay';
  for (i = 0; i < 90; i++) {
    var x = r() * W, y = r() * H, a = r() * 6.3, l = (30 + r() * 110) * k, dx = Math.cos(a), dy = Math.sin(a), w = (8 + r() * 22) * k, al = .05 + r() * .08;
    [[1, '255,255,255'], [-1, '0,0,0']].forEach(function (q) {
      var h = g.createLinearGradient(x, y, x - dy * w * q[0], y + dx * w * q[0]); h.addColorStop(0, 'rgba(' + q[1] + ',' + al + ')'); h.addColorStop(1, 'rgba(' + q[1] + ',0)');
      g.fillStyle = h; g.beginPath(); g.moveTo(x - dx * l, y - dy * l); g.quadraticCurveTo(x, y, x + dx * l, y + dy * l); g.quadraticCurveTo(x - dy * w * 2 * q[0], y + dx * w * 2 * q[0], x - dx * l, y - dy * l); g.fill();
    });
  }
  var pat = g.createPattern(P.grain(), 'repeat'); g.globalAlpha = .5; g.scale(k, k); g.fillStyle = pat; g.fillRect(0, 0, W / k, H / k); g.restore();
  /* stars are pinholes */
  for (i = 0; i < (o.stars === undefined ? 34 : o.stars); i++) { var px = r() * W, py = Math.pow(r(), 1.5) * H * .34, R0 = (.8 + r() * 1.3) * k; var hh = g.createRadialGradient(px, py, 0, px, py, R0 * 6); hh.addColorStop(0, 'rgba(255,236,190,.55)'); hh.addColorStop(1, 'rgba(255,236,190,0)'); g.fillStyle = hh; g.fillRect(px - R0 * 6, py - R0 * 6, R0 * 12, R0 * 12); g.fillStyle = '#fff6dd'; g.beginPath(); g.arc(px, py, R0, 0, 7); g.fill(); }
  /* corners fall off */
  var v = g.createRadialGradient(sx, sy, o.w * .3 * k, sx, sy, o.w * .95 * k); v.addColorStop(0, 'rgba(8,6,24,0)'); v.addColorStop(1, 'rgba(8,6,24,.55)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  if (o.dim) { g.fillStyle = 'rgba(8,5,20,' + o.dim + ')'; g.fillRect(0, 0, W, H); }
}

/* ---------- the floor, with its grooves ---------- */
function floor(p, x0, x1, y0, y1, o) {
  o = o || {}; var n = o.grooves || 6, i, r = p.s.r, w = x1 - x0;
  p.cut(R(x0, y0, w, y1 - y0), { fill: o.fill || '#a9703f', lift: 0, edge: 0, curl: 0 });
  for (i = 0; i <= n; i++) {
    var u = i / n, y = y0 + (y1 - y0) * Math.pow(u, 1.45), t = 1 + 3.4 * u;
    p.ink('M' + x0 + ' ' + y + ' L' + x1 + ' ' + y, { w: t * 1.7, even: 1, c: '#160a12', a: .85 }); p.ink('M' + x0 + ' ' + (y + t * 1.25) + ' L' + x1 + ' ' + (y + t * 1.25), { w: t * .55, even: 1, c: '#ffd9a0', a: .5 });
    if (i < n) { var y2 = y0 + (y1 - y0) * Math.pow((i + 1) / n, 1.45); for (var j = 0; j < 5; j++) { var x = x0 + w * r(); p.ink('M' + x + ' ' + (y + (y2 - y) * (.3 + r() * .5)) + ' L' + (x + 60 + r() * 240) + ' ' + (y + (y2 - y) * (.3 + r() * .5)), { w: 1, a: .22 }); } }
  }
}
/* the shadow something throws on the floor, away from the footlights */
function footShadow(p, x, y, w, a) { var g = p.s.g, m = p.m, k = p.scale(); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; var X = m[0] * x + m[4], Y = m[3] * y + m[5]; g.translate(X, Y); g.scale(1, .14); var h = g.createRadialGradient(0, -40 * k, 0, 0, -40 * k, w * k); h.addColorStop(0, 'rgba(14,5,16,' + (a || .7) + ')'); h.addColorStop(1, 'rgba(14,5,16,0)'); g.fillStyle = h; g.fillRect(-w * k, -w * k - 40 * k, w * 2 * k, w * 2 * k); g.restore(); }

/* ---------- pleated paper ---------- */
function pleats(p, x0, x1, y0, y1, o) {
  o = o || {}; var c = o.fill || I.madder, n = o.n || Math.round((x1 - x0) / 17), w = (x1 - x0) / n, i, pull = o.pull || 0, r = p.s.r, tie = o.tie || .62;
  for (i = 0; i < n; i++) {
    var a = x0 + i * w, b = a + w * 1.04, u = i / n, sgn = pull < 0 ? u : 1 - u, m = -pull * (pull < 0 ? u : (1 - u)), sw = function (v) { return Math.pow(Math.abs(Math.sin(v * Math.PI * o.scallop)), .8) * (o.drop || 26); }, yb = y1 + (o.scallop ? sw((i + 1) / n) : (r() - .5) * 5), ya = o.scallop ? y1 + sw(i / n) : yb + (i % 2 ? 2 : -1);
    var mid = y0 + (y1 - y0) * tie, k = pull ? pull * (pull < 0 ? 1 - u * 0 : 1) * (pull < 0 ? u : 1 - u) : 0;
    p.cut('M' + a + ' ' + y0 + ' L' + b + ' ' + y0 + ' Q' + (b - k * .2) + ' ' + (mid - 90) + ' ' + (b - k) + ' ' + mid + ' Q' + (b - k * .5) + ' ' + (mid + 60) + ' ' + (b - k * .55) + ' ' + yb + ' L' + (a - k * .55) + ' ' + ya + ' Q' + (a - k * .5) + ' ' + (mid + 60) + ' ' + (a - k) + ' ' + mid + ' Q' + (a - k * .2) + ' ' + (mid - 90) + ' ' + a + ' ' + y0 + ' Z', { fill: i % 2 ? mix(c, '#1a0818', .42) : mix(c, '#ffcf9a', .10), lift: i % 2 ? .6 : 2.4, curl: 0, wash: .6 });
  }
}
function fringe(p, x0, x1, y1, o) {
  var n = o.n || 160, sw = function (v) { return Math.pow(Math.abs(Math.sin(v * Math.PI * o.scallop)), .8) * (o.drop || 26); }, top = [], bot = [], i, r = p.s.r;
  for (i = 0; i <= n; i++) { var u = i / n, x = x0 + (x1 - x0) * u, y = y1 + sw(u); top.push([x, y - 4]); bot.push([x, y + 9 + r() * 3], [x + (x1 - x0) / n * .5, y + 3]); }
  p.cut(poly(top.concat(bot.reverse())), { fill: o.fill || I.gamboge, lift: 2.5, jit: 0 });
}
/* a folded paper rosette */
function rosette(p, r1, o) {
  o = o || {}; var n = o.n || 26, i, c = o.fill || I.gamboge, a0 = (o.from || 0) * Math.PI / 180, a1 = (o.to === undefined ? 360 : o.to) * Math.PI / 180, r0 = o.inner || r1 * .12;
  for (i = 0; i < n * 2; i++) { var a = a0 + (a1 - a0) * i / (n * 2), b = a0 + (a1 - a0) * (i + 1.06) / (n * 2), out = i % 2 ? r1 : r1 * .965; p.cut(poly([[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * (i % 2 ? r1 * .955 : r1), Math.sin(a) * (i % 2 ? r1 * .955 : r1)], [Math.cos(b) * out, Math.sin(b) * out], [Math.cos(b) * r0, Math.sin(b) * r0]]), { fill: i % 2 ? mix(c, '#2a0f1c', .45) : mix(c, '#fff0c8', .16), lift: i ? .4 : 3, curl: 0, edge: .5, jit: .2 }); }
  if (o.button !== 0) { p.cut(E(0, 0, r1 * .2), { fill: o.button || I.madder, lift: 3 }); p.pin(0, 0, r1 * .07); }
}
/* a line of punched holes with the light coming through */
function pierce(p, pts, o) {
  o = o || {}; var sz = o.size || 9, i;
  for (i = 0; i < pts.length; i++) {
    var q = pts[i], g = p.at(q[0], q[1], sz / 10, q[2] || 0), t = o.motif || 'drop', v = o.i ? o.i(q[0], q[1]) : .8, big = i % 2 === 0;
    var d = t === 'drop' ? (big ? 'M0 -13 Q9 2 0 10 Q-9 2 0 -13 Z' : E(0, 2, 3.4)) : t === 'dia' ? (big ? 'M0 -11 L7 0 L0 11 L-7 0 Z' : E(0, 0, 3.4)) : P.Path.star(0, 0, 10, .45);
    g.lit(d, { c: o.c || '#ffb052', i: v, halo: v > .4 ? 2.4 : 0 });
  }
}

/* ---------- proscenium ---------- opening o.x0..o.x1, o.y0..o.y1 inside a wall W x H */
function opening(o, n, dy) {
  var x0 = o.x0 + n, x1 = o.x1 - n, y0 = o.y0 + n + (dy || 0), y1 = o.y1, c = 62, k = 20;
  return 'M' + x0 + ' ' + y1 + ' L' + x0 + ' ' + (y0 + c + k) + ' Q' + (x0 + 2) + ' ' + (y0 + c) + ' ' + (x0 + k) + ' ' + (y0 + c) + ' Q' + (x0 + k) + ' ' + (y0 + k * .8) + ' ' + (x0 + k + c) + ' ' + (y0 + k * .8) + ' Q' + (x0 + k + c) + ' ' + y0 + ' ' + (x0 + k * 2 + c) + ' ' + y0 + ' L' + (x1 - k * 2 - c) + ' ' + y0 + ' Q' + (x1 - k - c) + ' ' + y0 + ' ' + (x1 - k - c) + ' ' + (y0 + k * .8) + ' Q' + (x1 - k) + ' ' + (y0 + k * .8) + ' ' + (x1 - k) + ' ' + (y0 + c) + ' Q' + (x1 - 2) + ' ' + (y0 + c) + ' ' + x1 + ' ' + (y0 + c + k) + ' L' + x1 + ' ' + y1 + ' Z';
}
function proscenium(p, o) {
  var W = o.w, H = o.h, bright = function (x, y) { return Math.max(.12, Math.min(1, .15 + o.glow(x) * Math.pow(Math.max(0, y - o.y0 + 160) / (o.y1 - o.y0 + 160), 1.5))); }, i;
  var out = function (n, dy) { return R(0, 0, W, H) + ' ' + opening(o, n, dy); };
  p.cut(out(18), { fill: I.gamboge, lift: 0 });
  p.cut(out(9), { fill: '#23525c', lift: 7 });
  p.cut(out(0), { fill: '#d08a34', lift: 5 });
  p.cut(out(-7), { fill: '#1a3f4a', lift: 7, curl: .03 });
  /* columns: folded card, base and capital */
  [[8, o.x0 - 22], [o.x1 + 22, W - 8]].forEach(function (c, side) {
    var a = c[0], b = c[1], w = b - a, m = (a + b) / 2, n = 6;
    for (i = 0; i < n; i++) p.cut(R(a + 6 + i * (w - 12) / n, 118, (w - 12) / n + .5, H - 190), { fill: i % 2 ? '#16343e' : '#34707a', lift: i % 2 ? 0 : 1.5, curl: 0 });
    p.cut('M' + (a - 2) + ' 96 L' + (b + 2) + ' 96 Q' + (b - 2) + ' 124 ' + (b - 10) + ' 130 L' + (a + 10) + ' 130 Q' + (a + 2) + ' 124 ' + (a - 2) + ' 96 Z', { fill: I.gamboge, lift: 4 });
    rosette(p.at(m, 100), w * .36, { n: 11, fill: '#d9973a', button: I.madder });
    p.cut('M' + (a - 2) + ' ' + H + ' L' + (a + 2) + ' ' + (H - 40) + ' L' + (a + 10) + ' ' + (H - 78) + ' L' + (b - 10) + ' ' + (H - 78) + ' L' + (b - 2) + ' ' + (H - 40) + ' L' + (b + 2) + ' ' + H + ' Z', { fill: I.gamboge, lift: 4 });
    p.cut(R(a + 4, H - 52, w - 8, 9), { fill: I.madder, lift: 2 });
    var pts = []; for (i = 0; i < 17; i++) pts.push([m, 160 + i * (H - 270) / 16]); pierce(p, pts, { size: 8.5, motif: 'dia', i: bright });
  });
  /* the header */
  var hp = []; for (i = 0; i <= 38; i++) { var x = 130 + i * (W - 260) / 38; if (Math.abs(x - W / 2) > 150) hp.push([x, 37]); } pierce(p, hp, { size: 13, motif: 'drop', i: function (x) { return .34 + o.glow(x) * .3; } });
  p.cut(R(0, 0, W, 9), { fill: I.gamboge, lift: 2 }); p.cut('M104 62 L' + (W - 104) + ' 62 L' + (W - 104) + ' 68 L104 68 Z', { fill: I.gamboge, lift: 2 });
  if (o.crest !== false) {
    var g = p.at(W / 2, 98, 1.06);
    rosette(g, 88, { n: 24, from: 180, to: 360, fill: '#d08f3a', button: 0 }); rosette(g, 60, { n: 18, from: 180, to: 360, fill: '#a8352c', button: 0 });
    g.cut('M-126 -8 Q-60 -18 0 -17 Q60 -18 126 -8 L114 9 L126 25 Q60 15 0 16 Q-60 15 -126 25 L-114 9 Z', { fill: I.cream, lift: 4 });
    if (o.motto) { var c = p.s.g, m2 = g.m; c.save(); c.setTransform(m2[0], m2[1], m2[2], m2[3], m2[4], m2[5]); c.fillStyle = '#4a1518'; c.font = '900 19px Besley, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.motto, 0, 1, 206); c.restore(); }
    S.goatHead(g.at(-10, -36, .56), {});
  }
}

/* ---------- footlights ---------- */
function candle(p, o) {
  var h = o.h, r = p.s.r, w = 13;
  p.cut('M-27 0 Q-24 -13 -15 -15 L15 -15 Q24 -13 27 0 Z', { fill: '#b9792d', lift: 2, over: 1 }); p.cut('M-31 3 L-28 -3 L28 -3 L31 3 Z', { fill: '#d99a3f', lift: 2, over: 1 });
  if (o.on) {
    p.cut('M' + (-w) + ' -13 L' + (-w + 1) + ' ' + (-h + 6) + ' Q-8 ' + (-h - 3) + ' 0 ' + (-h + 1) + ' Q8 ' + (-h - 4) + ' ' + (w - 1) + ' ' + (-h + 4) + ' L' + (w) + ' ' + (-h * .62) + ' Q' + (w + 5) + ' ' + (-h * .54) + ' ' + (w + 3) + ' ' + (-h * .42) + ' Q' + (w + 1) + ' ' + (-h * .36) + ' ' + w + ' ' + (-h * .42) + ' L' + w + ' -13 Z', { fill: '#f6e4bd', lift: 3, over: 1 });
    p.ink('M0 ' + (-h) + ' L1 ' + (-h - 10), { w: 3, even: 1, atop: false, a: 1 });
    p.s.late.push(function (g) { var m = p.m, k = p.scale(), X = m[4], Y = m[5] - h * k; var gr = g.createLinearGradient(0, Y - 6 * k, 0, Y + h * k * .75); gr.addColorStop(0, 'rgba(255,214,130,.95)'); gr.addColorStop(.5, 'rgba(255,150,60,.35)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(X - 18 * k, Y - 8 * k, 36 * k, h * k * .8); g.restore(); });
  } else {
    p.cut('M' + (-w - 5) + ' -13 Q' + (-w - 3) + ' -20 ' + (-w + 1) + ' -21 L-6 -25 Q0 -20 7 -26 L' + (w - 1) + ' -20 Q' + (w + 6) + ' -18 ' + (w + 6) + ' -13 Z', { fill: '#a99b86', lift: 2, over: 1 });
    p.ink('M0 -22 Q-2 -30 4 -34', { w: 3.4, even: 1, atop: false, a: 1, c: '#0c070c' });
  }
}
/* the moving parts: a flame with its glow, or a thread of smoke. transform and opacity only */
function flame(x, y, seed, s) {
  var el = document.createElement('div'); el.className = 'flame'; el.style.left = x + 'px'; el.style.top = y + 'px';
  var sh = new P.Sheet({ x: -24, y: -66, w: 48, h: 72, pad: 0, seed: seed, cls: 'tongue' }), g = sh.g, k = sh.k; g.scale(k, k); g.translate(24, 66);
  [['M0 4 C-15 -2 -14 -22 -5 -36 Q0 -46 2 -58 Q6 -44 10 -34 C17 -18 14 -2 0 4 Z', 'rgba(240,110,34,.92)'], ['M0 3 C-11 -2 -10 -18 -3 -29 Q1 -36 2 -45 Q5 -35 7 -28 C12 -15 10 -2 0 3 Z', '#ffb53c'], ['M0 1 C-7 -3 -7 -14 -1 -22 Q1 -26 2 -31 Q3 -25 5 -20 C8 -11 7 -3 0 1 Z', '#ffeeb0']].forEach(function (q, i) { g.save(); if (!i) { g.shadowColor = 'rgba(255,140,40,.9)'; g.shadowBlur = 10 * k; } g.fillStyle = q[1]; g.fill(new Path2D(q[0])); g.restore(); });
  var gl = document.createElement('div'); gl.className = 'halo'; el.appendChild(gl); el.appendChild(sh.el);
  el.style.setProperty('--d', (-(seed * 1.37 % 3)).toFixed(2) + 's'); if (s) el.style.transform = 'scale(' + s + ')';
  return el;
}
function wisp(x, y, seed) {
  var sh = new P.Sheet({ x: x - 24, y: y - 120, w: 48, h: 124, pad: 0, seed: seed, cls: 'wisp' }), p = sh.pen.at(x, y);
  p.ink('M0 0 C-10 -18 12 -34 2 -54 C-8 -72 12 -84 4 -112', { w: 3.4, c: '#d9d2dc', a: .55, atop: false, jit: 0 });
  sh.el.style.setProperty('--d', (-(seed % 4)) + 's'); return sh.el;
}

/* ---------- small paper tokens: hearts and roses ---------- */
var HEART = 'M0 14 C-6 7 -17 1 -17 -8 C-17 -16 -7 -19 0 -9 C7 -19 17 -16 17 -8 C17 1 6 7 0 14 Z';
function heart(p, full) {
  if (full) { p.cut(HEART, { fill: '#cf3a2f', lift: 2.6, jit: .25 }); p.ink('M0 -8 L0 11', { w: 1.1, a: .35, c: '#4a0c10' }); }
  else { p.cut(HEART, { fill: '#120b16', lift: 0, edge: .5, core: '#c9a47a', jit: .25 }); }
}
function rose(p) {
  p.cut('M2 6 L15 13 L11 1 Z', { fill: '#5f8a4c', lift: 1.5 }); p.cut('M-2 6 L-15 12 L-10 0 Z', { fill: '#4c7440', lift: 1.5 });
  p.cut(S.leafy(p.s.r, 0, 0, 14, 13.5, 2.2, 9), { fill: '#f2b04a', lift: 2.2 }); p.cut(E(0, -.5, 9.5, 9), { fill: '#f7c56a', lift: 1.8 }); p.cut(E(.5, -1, 5, 4.6), { fill: '#ffe0a0', lift: 1.4 });
  p.ink('M-3 -1 Q0 -6 4 -2 Q6 3 0 4 Q-8 4 -8 -3 Q-6 -11 3 -10', { w: 1.6, a: .55, c: '#6b2a12' });
}

/* ---------- the front of the house, piece by piece ---------- the TV hangs these itself */
function lights(n, burnt) { var out = [], i; for (i = 0; i < n; i++) out.push({ x: 166 + i * 1209 / (n - 1), on: i < n - burnt }); return out; }
function curtains(rig) {
  var s = new P.Sheet({ x: 60, y: 60, w: 1420, h: 710, z: .06, seed: 81, pad: 20 });
  pleats(s.pen, 96, 186, 80, 756, { n: 6, pull: 60, tie: .66 }); pleats(s.pen, 1354, 1444, 80, 756, { n: 6, pull: -60, tie: .66 });
  return s.light(rig, { back: null });
}
function pelmet(rig) {
  var s = new P.Sheet({ x: 60, y: 60, w: 1420, h: 170, z: .03, seed: 82, pad: 20 });
  pleats(s.pen, 96, 1444, 78, 116, { n: 91, scallop: 7, drop: 34, fill: '#c23a2e' }); fringe(s.pen, 96, 1444, 116, { scallop: 7, drop: 34, n: 190 });
  return s.light(rig, { back: null, ambient: '#6a4458' });
}
function arch(lit, L, motto) {
  function glow(x) { var g = 0; lit.forEach(function (c) { if (c.on) g += Math.max(0, 1 - Math.abs(c.x - x) / 420); }); return Math.min(1, g * .6); }
  var s = new P.Sheet({ x: 0, y: 0, w: WALL, h: 800, z: -.02, seed: 90, pad: 0 });
  proscenium(s.pen, { w: WALL, h: 800, x0: L.x0, x1: L.x1, y0: L.y0, y1: 900, glow: glow, motto: motto });
  var fr = new Rig({ candles: lit, y: 742 }), lm = fr.lamps; fr.lamps = function (z) { return lm.call(fr, z).concat([{ x: 770, y: 96, r: 210, i: .95, c: '#ffcf96' }]); };
  return s.light(fr, { ambient: '#45406a' });
}
/* the board under a stage: where the words go. x1 is how far it runs, y the top of the lip */
function board(lit, x1, y, seed) {
  var s = new P.Sheet({ x: 0, y: y - 2, w: x1, h: 1082 - y, z: 0, seed: seed || 101, pad: 0 }), p = s.pen, b = y + 66, h = 1058 - b;
  p.cut(R(-10, y + 42, x1 + 20, 1120 - y), { fill: '#23505b', lift: 0, curl: 0 }); p.cut(R(34, b, x1 - 68, h) + ' ' + R(40, b + 6, x1 - 80, h - 12), { fill: I.gamboge, lift: 1.5 }); p.cut(R(-10, y, x1 + 20, 46), { fill: '#b98048', lift: 6, ly: .8 });
  p.ink('M0 ' + (y + 42) + ' L' + x1 + ' ' + (y + 42), { w: 3, even: 1, a: .7 }); p.ink('M0 ' + (y + 22) + ' L' + x1 + ' ' + (y + 22), { w: 2, even: 1, a: .5 });
  return s.light(new Rig({ candles: lit, y: y + 24 }), { ambient: '#4c4a72', shadow: null, back: null, foot: null });
}
/* a playbill to write on: cream card, a double red rule, a nick or two in the edge */
function playbill(x, y, w, h, o) {
  o = o || {}; var s = new P.Sheet({ x: x, y: y, w: w, h: h, z: 0, seed: o.seed || 105, pad: 34 }), q = s.pen.at(x + w / 2, y + h / 2), a = w / 2 - 2, b = h / 2 - 2, n = o.nicks === false ? 0 : 12;
  q.cut('M' + -a + ' ' + -b + ' L' + a + ' ' + -b + ' L' + a + ' ' + (-b + 80) + ' Q' + (a - n) + ' ' + (-b + 84) + ' ' + a + ' ' + (-b + 92) + ' L' + a + ' ' + b + ' L' + -a + ' ' + b + ' L' + -a + ' ' + (b - 56) + ' Q' + (-a + n) + ' ' + (b - 60) + ' ' + -a + ' ' + (b - 68) + ' Z', { fill: o.fill || '#f8e8c2', lift: 0, curl: .06 });
  if (o.rule !== false) [[12, 3], [18, 1.4]].forEach(function (r) { var c = a - r[0], d = b - r[0], t = r[1]; q.cut(R(-c, -d, c * 2, d * 2) + ' ' + R(-c + t, -d + t, (c - t) * 2, (d - t) * 2), { fill: '#a5281f', lift: 0, edge: 0 }); });
  if (o.pins) [[-a + 22, -b + 20], [a - 22, -b + 20]].forEach(function (v) { q.pin(v[0], v[1], 6); });
  return s.light(o.rig || null, { ambient: o.ambient || '#c0aa98', back: null, foot: null, shadow: [{ x: 0, y: 5, b: 9, a: .55 }, { x: 0, y: 14, b: 30, a: .4 }] });
}
/* one candle on its own sheet, so it can be lit or put out by itself */
function footlight(x, y, h, on, scale) {
  scale = scale || 1; var s = new P.Sheet({ x: x - 40 * scale, y: y - 86 * scale, w: 80 * scale, h: 96 * scale, z: 0, seed: 120 + Math.round(x), pad: 0 });
  candle(s.pen.at(x, y, scale), { h: h, on: on });
  return s.light(new Rig({ candles: [{ x: x, on: on }], y: y - 20 }), { ambient: '#8a8098', shadow: [{ x: 0, y: 3, b: 6, a: .5 }], back: null, foot: null });
}

/* ---------- the boxes ---------- the company sits in them, two to six; at least four are built */
var WALL = 1540, SIDE = 380;
function slots(n) {
  var c = Math.max(4, n), H = c === 4 ? 258 : (1080 - 40) / c, y0 = c === 4 ? 40 : 30, out = [], i;
  for (i = 0; i < c; i++) out.push({ i: i, x: WALL, y: y0 + i * H, h: H, s: H / 258, sill: y0 + i * H + 158 * H / 258 });
  return out;
}
function archway(b) { var X = b.x, y = b.y, s = b.s, r = 50 * s, t = y + 10 * s, d = y + 172 * s; return 'M' + (X + 30) + ' ' + d + ' L' + (X + 30) + ' ' + (t + r) + ' Q' + (X + 34) + ' ' + (t + 2) + ' ' + (X + 100) + ' ' + t + ' L' + (X + 280) + ' ' + t + ' Q' + (X + 346) + ' ' + (t + 2) + ' ' + (X + 350) + ' ' + (t + r) + ' L' + (X + 350) + ' ' + d + ' Z'; }
function balcony(b) { var X = b.x, a = b.y + 164 * b.s, c = b.y + 240 * b.s, e = a + 12; return 'M' + (X + 14) + ' ' + a + ' L' + (X + 366) + ' ' + a + ' L' + (X + 366) + ' ' + e + ' Q' + (X + 360) + ' ' + (c - 10) + ' ' + (X + 344) + ' ' + c + ' L' + (X + 36) + ' ' + c + ' Q' + (X + 20) + ' ' + (c - 10) + ' ' + (X + 14) + ' ' + e + ' Z'; }
function rail(b) { return R(b.x + 8, b.y + 158 * b.s, 364, 13); }
/* the red paper inside. on: the light is on this one */
function inside(list, on) {
  var a = list[0], z = list[list.length - 1], s = new P.Sheet({ x: a.x, y: list.length > 1 ? 0 : a.y, w: SIDE, h: list.length > 1 ? 1080 : a.h, z: 0, seed: 131, pad: 0 }), p = s.pen;
  if (list.length > 1) p.cut(R(a.x, 0, SIDE, 1080), { fill: '#1d4550', lift: 0, curl: 0 });
  list.forEach(function (b) { var d = archway(b); p.cut(d, { fill: '#7a2330', lift: 0 }); p.lit(d, { c: on ? '#f0924a' : '#8a3a34', c2: on ? '#7a2023' : '#34131f', halo: 0, ox: -.35, oy: .5, i: on ? 1 : .55 }); });
  return s.light(null);
}
/* the wall in front, with holes for the boxes, and their balconies */
function boxFront(list) {
  var X = WALL, s = new P.Sheet({ x: X, y: 0, w: SIDE, h: 1080, z: 0, seed: 133, pad: 0 }), f = s.pen, d = R(X, 0, SIDE, 1080);
  list.forEach(function (b) { d += ' ' + archway(b); }); f.cut(d, { fill: '#1d4550', lift: 0, curl: .02 });
  list.forEach(function (b) { f.cut(balcony(b), { fill: '#2b5a66', lift: 6 }); f.cut(rail(b), { fill: '#a87432', lift: 4 }); });
  f.cut(R(X, 0, 12, 1080), { fill: '#a87432', lift: 5 });
  return s.light(new Rig({ candles: [], y: 200 }), { ambient: '#7a7598', back: null, shadow: [{ x: 0, y: 6, b: 14, a: .6 }] });
}
function litBalcony(b) {
  var s = new P.Sheet({ x: b.x, y: b.y + 150 * b.s, w: SIDE, h: 100 * b.s + 10, z: 0, seed: 137, pad: 0 });
  s.pen.cut(balcony(b), { fill: '#a5281f', lift: 0 }); s.pen.cut(rail(b), { fill: '#f0b64a', lift: 4 });
  return s.light(new Rig({ candles: [{ x: b.x + 190, on: 1 }], y: b.y + 190 * b.s }), { ambient: '#8a7f98', back: null, shadow: [{ x: 0, y: 5, b: 10, a: .5 }] });
}
/* who sits there. mood: 'dim', 'lit', or 'ghost' for somebody who's gone and hasn't left */
function portrait(b, role, mood) {
  var s = new P.Sheet({ x: b.x + 20, y: b.y - 12 * b.s, w: 176, h: 196 * b.s, pad: 0, z: 0, seed: 140 + b.i });
  S.person(s.pen.at(b.x + 108, b.y + 340 * b.s, (role === 'conjuror' ? 1.44 : 1.58) * b.s), look(role, { look: mood === 'lit' ? -.9 : -.7, rod: false }));
  var lit = mood === 'lit';
  s.light(new Rig({ candles: [{ x: b.x + 130, on: 1 }], y: b.y + 190 * b.s }), { ambient: lit ? '#e0c0a8' : '#9d8a9c', back: null, foot: lit ? 'rgba(255,220,160,.5)' : 'rgba(255,190,130,.18)', shadow: mood === 'ghost' ? null : [{ x: 8, y: -5, b: 14, a: .55 }] });
  if (mood === 'ghost') { var g = s.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(186,220,236,.60)'; g.fillRect(0, 0, s.c.width, s.c.height); g.restore(); }
  return s;
}
/* a box whose owner has stepped out: its curtain is drawn */
function drawn(b) {
  var s = new P.Sheet({ x: b.x + 26, y: b.y + 6 * b.s, w: 328, h: 160 * b.s, z: 0, seed: 170 + b.i, pad: 0 });
  pleats(s.pen, b.x + 28, b.x + 352, b.y + 4 * b.s, b.y + 176 * b.s, { n: 17, fill: '#7d2a30' });
  return s.light(new Rig({ candles: [], y: 0 }), { ambient: '#a08a98', back: null, foot: null, shadow: null });
}
function small(w, h, draw) { var s = new P.Sheet({ x: 0, y: 0, w: w, h: h, pad: 0, seed: 3 }); draw(s.pen, s); s.light(null, { shadow: [{ x: 0, y: 2, b: 5, a: .6 }] }); s.el.style.left = s.el.style.top = ''; return s.el; }

/* everything at once, as the scene test page wants it. o: put, stage, lights, rig, open, motto, card */
function frontOfHouse(o) {
  var put = o.put, list = slots(4);
  put(curtains(o.rig), 0); put(pelmet(o.rig), 0); put(arch(o.lights, o.open, o.motto), 0); put(board(o.lights, WALL, 746), 0);
  put(inside(list), 0); put(boxFront(list), 0);
  o.lights.forEach(function (c, i) { c.h = 46 + (i * 37 % 5) * 3.5; put(footlight(c.x, 780, c.h, c.on), 0); });
  o.lights.forEach(function (c, i) { o.stage.appendChild(c.on ? flame(c.x + 1, 780 - c.h - 4, i + 3, .94) : wisp(c.x + 4, 746, i)); });
}

/* ---------- the company ---------- how each part is dressed, on the stage, in a box, or as a shadow */
var COMPANY = {
  lead: { coat: '#f4e2ba', to: '#d8b27e', cape: I.madder, hat: 'feather', ruff: '#fff6e0', belt: I.umber, mouth: 'smile', hairKind: 'long', hair: '#6b3a22' },
  stagehand: { coat: I.brick, hat: 'cap', hairKind: 'wild', skin: '#7c4a34', hair: '#23151a', belt: I.umber, wide: 1, extra: function (p, h) { S.rope(p.at(-12, h + 46, .72)); } },
  understudy: { coat: '#7a5a94', hat: 'none', hairKind: 'bun', hair: '#3a2430', collar: I.cream, tache: '#d9682c', skin: '#e2ab80', brow: 8, wide: 1, buttons: 3 },
  conjuror: { coat: '#2f6470', hat: 'top', hatFill: '#54305c', hairKind: 'bun', hair: '#2a1a24', collar: I.madder, skin: '#d99a6c', brow: 5, mouth: 'smile' },
  musician: { coat: '#7f8c42', hat: 'bowler', tache: '#4a2a1c', skin: '#a9714a', hair: '#2a1a1a', extra: function (p, h) { S.squeezebox(p.at(0, h + 64, .8)); } },
  wardrobe: { coat: '#c98a2e', to: '#8a5a24', hat: 'kerchief', hatFill: '#5f9a86', hairKind: 'wild', hair: '#a5522a', skin: '#efc39a', apron: '#f0dfc0', girth: 1.18, mouth: 'smile',
    extra: function (p, h) { p.cut('M-17 ' + (h + 8) + ' Q-20 ' + (h + 44) + ' -14 ' + (h + 78) + ' L-8 ' + (h + 77) + ' Q-13 ' + (h + 42) + ' -9 ' + (h + 8) + ' Q0 ' + (h + 18) + ' 9 ' + (h + 8) + ' Q13 ' + (h + 40) + ' 9 ' + (h + 62) + ' L15 ' + (h + 63) + ' Q20 ' + (h + 40) + ' 17 ' + (h + 8) + ' Q0 ' + (h + 26) + ' -17 ' + (h + 8) + ' Z', { fill: '#f2d45c', lift: 2.5 }); } }
};
function look(role, more) { var o = {}, k, who = COMPANY[role] || COMPANY.lead; for (k in who) o[k] = who[k]; for (k in more) o[k] = more[k]; return o; }

/* ---------- a painted backcloth ---------- the studio's picture, on paper, by the same light */
function painted(img, rig) {
  var s = new P.Sheet({ x: 90, y: 70, w: 1360, h: 600, pad: 0, z: 1, seed: 33 }), g = s.g, W = s.c.width, H = s.c.height, k = s.k;
  var q = Math.max(W / img.width, H / img.height), w = img.width * q, h = img.height * q;
  g.drawImage(img, (W - w) / 2, (H - h) * .4, w, h);
  g.save(); g.globalCompositeOperation = 'overlay'; g.scale(k, k); g.globalAlpha = .55; g.fillStyle = g.createPattern(P.grain(), 'repeat'); g.fillRect(0, 0, 1360, 600); g.scale(2.4, 2.4); g.globalAlpha = .4; g.fillStyle = g.createPattern(P.wash(), 'repeat'); g.fillRect(0, 0, 1360, 600); g.restore();
  s.light(rig, { ambient: '#a89cb4', back: null, foot: null, shadow: null });
  var v = g.createRadialGradient(W / 2, H * .62, W * .25, W / 2, H * .62, W * .72); v.addColorStop(0, 'rgba(14,6,26,0)'); v.addColorStop(1, 'rgba(14,6,26,.62)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  return s;
}

/* ---------- the act drop ---------- a cloth with a lamp behind it: titles are written on it,
   shadows fall on it. under goes behind them, over in front, so they are seen through the paper */
var HEM = 668;
function cloth() {
  var X = 90, W = 1360, c = new P.Sheet({ x: X, y: 70, w: W, h: HEM - 70, z: 0, seed: 23, pad: 0 }), g = c.g, k = c.k, w = c.c.width, h = c.c.height, i;
  var gr = g.createRadialGradient(w / 2, h * .82, 0, w / 2, h * .82, w * .62); [[0, '#ffdf95'], [.24, '#fbb752'], [.50, '#e67a34'], [.76, '#a53a28'], [1, '#451424']].forEach(function (q) { gr.addColorStop(q[0], q[1]); }); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  var t = new P.Sheet({ x: X, y: 70, w: W, h: HEM - 40, z: 0, seed: 29, pad: 0 }), x = t.g, r = t.r;
  x.save(); x.beginPath(); x.rect(0, 0, w, h); x.clip();
  for (i = 0; i < 70; i++) { var px = r() * w, py = r() * h, a = r() * 6.3, l = (20 + r() * 90) * k, dx = Math.cos(a), dy = Math.sin(a), ww = (6 + r() * 16) * k; [[1, '255,240,200'], [-1, '60,10,10']].forEach(function (q) { var cg = x.createLinearGradient(px, py, px - dy * ww * q[0], py + dx * ww * q[0]); cg.addColorStop(0, 'rgba(' + q[1] + ',.06)'); cg.addColorStop(1, 'rgba(' + q[1] + ',0)'); x.fillStyle = cg; x.beginPath(); x.moveTo(px - dx * l, py - dy * l); x.quadraticCurveTo(px, py, px + dx * l, py + dy * l); x.quadraticCurveTo(px - dy * ww * 2 * q[0], py + dx * ww * 2 * q[0], px - dx * l, py - dy * l); x.fill(); }); }
  /* it has been folded, once each way, to go in the trunk */
  [[0, h * .34, 1], [0, h * .68, 1], [w * .125, 0], [w * .375, 0], [w * .625, 0], [w * .875, 0]].forEach(function (q) { var v = q[2], n = 42 * k; [[1, '255,226,160', .13], [-1, '80,14,10', .15]].forEach(function (e) { var cg = v ? x.createLinearGradient(0, q[1], 0, q[1] + e[0] * n) : x.createLinearGradient(q[0], 0, q[0] + e[0] * n, 0); cg.addColorStop(0, 'rgba(' + e[1] + ',' + e[2] + ')'); cg.addColorStop(1, 'rgba(' + e[1] + ',0)'); x.fillStyle = cg; if (v) x.fillRect(0, Math.min(q[1], q[1] + e[0] * n), w, n); else x.fillRect(Math.min(q[0], q[0] + e[0] * n), 0, n, h); }); });
  [.25, .5, .75].forEach(function (u) { x.fillStyle = 'rgba(90,24,16,.17)'; x.fillRect(w * u - 9 * k, 0, 18 * k, h); x.fillStyle = 'rgba(255,236,190,.22)'; x.fillRect(w * u + 9 * k, 0, 1.4 * k, h); });
  x.globalAlpha = .09; x.fillStyle = x.createPattern(P.grain(), 'repeat'); x.save(); x.scale(1.5, 1.5); x.fillRect(0, 0, w, h); x.restore(); x.restore(); x.globalAlpha = 1;
  var tp = t.pen;
  [[0, 7], [15, 3]].forEach(function (q) { function fr(n) { var a0 = X + 96 + n, a1 = X + W - 96 - n, b0 = 158 + n, b1 = HEM - 34 - n, e = 34; return 'M' + (a0 + e) + ' ' + b0 + ' L' + (a1 - e) + ' ' + b0 + ' Q' + (a1 - e) + ' ' + (b0 + e) + ' ' + a1 + ' ' + (b0 + e) + ' L' + a1 + ' ' + (b1 - e) + ' Q' + (a1 - e) + ' ' + (b1 - e) + ' ' + (a1 - e) + ' ' + b1 + ' L' + (a0 + e) + ' ' + b1 + ' Q' + (a0 + e) + ' ' + (b1 - e) + ' ' + a0 + ' ' + (b1 - e) + ' L' + a0 + ' ' + (b0 + e) + ' Q' + (a0 + e) + ' ' + (b0 + e) + ' ' + (a0 + e) + ' ' + b0 + ' Z'; } tp.cut(fr(q[0]) + ' ' + fr(q[0] + q[1]), { fill: '#8a2c22', lift: 0, edge: 0, alpha: .6, grain: 0, curl: 0, jit: .2 }); });
  tp.cut(R(X - 10, HEM - 9, W + 20, 17), { fill: '#6b4326', lift: 5, over: 1, ly: .8 }); t.light(null, { shadow: [{ x: 0, y: 6, b: 12, a: .6 }] });
  return { under: c, over: t };
}
/* ---------- the safety curtain ---------- iron, or grey card doing its best */
function iron() {
  var X = 90, W = 1360, s = new P.Sheet({ x: X, y: 70, w: W, h: 690, z: .04, seed: 61, pad: 0 }), p = s.pen, i, j;
  p.cut(R(X, 70, W, 688), { fill: '#5d707c', lift: 0, curl: .05 });
  for (i = 0; i < 5; i++) for (j = 0; j < 3; j++) { var x = X + 26 + i * 264, y = 96 + j * 218; p.cut(R(x, y, 252, 206), { fill: mix('#6a7f8c', '#2a3440', .08 + ((i * 7 + j * 5) % 5) * .05), lift: 3 }); [[12, 12], [240, 12], [12, 194], [240, 194]].forEach(function (q) { p.pin(x + q[0], y + q[1], 4.5); }); }
  p.cut(R(X, 742, W, 16), { fill: '#2c343c', lift: 4 });
  p.cut(R(X + 210, 268, W - 420, 220), { fill: '#e6d3a6', lift: 6 }); p.cut(R(X + 222, 280, W - 444, 196) + ' ' + R(X + 227, 285, W - 454, 186), { fill: '#a5281f', lift: 0, edge: 0 });
  return s.light(new Rig({ candles: lights(7, 0), y: 760 }), { ambient: '#8e8aa4', back: null, foot: null, shadow: [{ x: 0, y: 6, b: 16, a: .6 }] });
}

/* turn a finished sheet into its own shadow on a lit cloth. holes: path strings to let light through */
function silhouette(s, c, blur, holes, m) {
  var g = s.g; s.late = []; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = c; g.fillRect(0, 0, s.c.width, s.c.height);
  (holes || []).forEach(function (h) { g.globalCompositeOperation = 'destination-out'; g.fill(P.trace(P.snip(h, m.m, s.r, { k: s.k }))); }); g.restore();
  return s.light(null, { blur: blur });
}

root.Theatre = {
  /* a slow piece of drawing. Stage.plan puts these in a queue; otherwise they're done on the spot */
  job: function (f) { f(); },
  Rig: Rig, lights: lights, sky: sky, floor: floor, footShadow: footShadow, painted: painted,
  pleats: pleats, fringe: fringe, rosette: rosette, pierce: pierce, opening: opening, proscenium: proscenium,
  curtains: curtains, pelmet: pelmet, arch: arch, board: board, playbill: playbill, cloth: cloth, iron: iron, HEM: HEM,
  candle: candle, footlight: footlight, flame: flame, wisp: wisp, heart: heart, rose: rose, HEART: HEART, small: small,
  slots: slots, inside: inside, boxFront: boxFront, litBalcony: litBalcony, portrait: portrait, drawn: drawn,
  look: look, COMPANY: COMPANY, silhouette: silhouette, frontOfHouse: frontOfHouse
};
})(window);
