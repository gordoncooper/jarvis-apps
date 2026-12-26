/* dice.js: the moment of the evening. The house leans in over the boards, the dice are thrown, and
   the last one takes its time. The faces are known from the start, so the fall is worked out
   backwards from them: each die ends where it should, with the right face up, at the right moment.

   The dice are pasteboard lanterns. A star lets the light out, a blank doesn't, the goat glows green.

     Dice.hand(box, n)               the dice somebody is about to throw (small, on the card)
     Dice.show(v.rolling, age, o)    throw them, or throw the blanks again, or just let them lie
     Dice.leave(then)                sit back again; then() once the verdict has been seen       */
(function (root) {
'use strict';
var P = root.Paper, S = root.Scenery, T = root.Theatre, H = root.House, el = H.el, L = H.L, R = P.Path.rect, I = S.INK;
var A = 256, HALF = A / 2, TILT = 54 * Math.PI / 180, EYE = 2600, END = 3000;
var d = null;                              /* the furniture, once it's built */
var now = null;                            /* the throw on the table */
var timers = [];
function at(ms, f) { timers.push(setTimeout(function () { if (now) f(); }, Math.max(0, ms))); }

/* ---------- faces ---------- */
var GOAT = 'M-6 -20 C-2 -46 -20 -66 -48 -70 C-30 -58 -22 -40 -22 -18 C-34 -24 -50 -20 -60 -6 C-46 0 -30 0 -18 -4 C-20 10 -10 22 2 26 L8 52 L16 36 L22 60 L30 34 L38 46 L38 26 C48 30 60 32 68 28 C74 22 72 12 64 6 C50 0 42 -16 28 -24 C26 -48 10 -76 -18 -86 C2 -66 10 -46 8 -26 Z';
var art = {};
function face(kind, lit) {
  var key = kind + (lit ? '*' : ''); if (art[key]) return art[key];
  var s = new P.Sheet({ x: 0, y: 0, w: A, h: A, pad: 0, seed: kind.length * 7 + 1 }), q = s.pen, star = kind === 'star' ? P.Path.star(128, 134, 92, .47, -90, .05, P.rng(5)) : null;
  if (!lit) {
    q.cut('M5 1 L251 0 L256 5 L255 251 L250 256 L4 255 L0 250 L1 5 Z', { fill: '#c4372b', lift: 0, curl: .10, wash: 1.3, jit: .3 });
    q.cut(R(13, 13, 230, 230) + ' ' + R(18, 18, 220, 220), { fill: '#f0bd6a', lift: 0, edge: .4, jit: .3 });
    if (star) q.cut(star, { fill: '#4a0f16', lift: 0, edge: .9 }); if (kind === 'goat') q.at(124, 142, 1.34).cut(GOAT, { fill: '#4a0f16', lift: 0, edge: .9 });
  } else {
    if (star) q.lit(star, { c: '#ffd566', c2: '#ff9a34', halo: 1.9, free: true, oy: .05 });
    if (kind === 'goat') { q.at(124, 142, 1.34).lit(GOAT, { c: '#cfe27a', c2: '#7fa03c', halo: 1.8, free: true, oy: .05 }); s.late.push(function (g) { g.save(); g.fillStyle = '#4a0f16'; g.beginPath(); g.ellipse(124 + 14 * 1.34, 142 - 8 * 1.34, 8, 4.4, 0, 0, 7); g.fill(); g.restore(); }); }
  }
  s.light(null); return (art[key] = s.c);
}

/* ---------- turning things over ---------- 3 by 3 matrices, by rows; y points down, as on a screen */
function mm(a, b) { var o = [], r, c; for (r = 0; r < 3; r++) for (c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]); return o; }
function turn(x, y, z, deg) { var l = Math.hypot(x, y, z), a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), t = 1 - c; x /= l; y /= l; z /= l; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; }
/* the six sides: how CSS puts them there, and the same as vectors (across, down, out) */
var SIDE = ['rotateX(90deg)', '', 'rotateY(90deg)', 'rotateY(180deg)', 'rotateY(-90deg)', 'rotateX(-90deg)'];
var UP = [[[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]]];
var DARK = [0, .46, .60, .5, .42, .8];
/* what's on the other five sides: a die has three stars, two blanks and a goat, and the front one
   is what nearly came up */
function sides(top) { return top === 'star' ? ['star', 'blank', 'goat', 'star', 'blank', 'star'] : top === 'blank' ? ['blank', 'star', 'star', 'goat', 'blank', 'star'] : ['goat', 'star', 'blank', 'star', 'blank', 'star']; }

/* ---------- a die as one flat picture ---------- for the hand, and for six people throwing at once */
var flat = {};
function sprite(kind, yaw, lit, tumble) {
  var key = [kind, yaw, lit, tumble].join(); if (flat[key]) return flat[key];
  var k = P.Sheet.k * .56, w = Math.ceil(A * 1.72 * k), c = P.canvas(w, w), g = c.getContext('2d'), m = mm(turn(1, 0, 0, -54), turn(0, 1, 0, yaw)), f = sides(kind), i;
  if (tumble) m = mm(turn(1, 0, 0, -54), mm(turn(.7, .3, .6, tumble), turn(0, 1, 0, yaw)));
  for (i = 0; i < 6; i++) {
    var v = UP[i].map(function (q) { return [m[0] * q[0] + m[1] * q[1] + m[2] * q[2], m[3] * q[0] + m[4] * q[1] + m[5] * q[2], m[6] * q[0] + m[7] * q[1] + m[8] * q[2]]; }); if (v[2][2] <= .01) continue;
    var ox = (v[2][0] - v[0][0] - v[1][0]) * HALF * k + w / 2, oy = (v[2][1] - v[0][1] - v[1][1]) * HALF * k + w / 2;
    g.setTransform(v[0][0] * k, v[0][1] * k, v[1][0] * k, v[1][1] * k, ox, oy); g.drawImage(face(f[i]), 0, 0, A, A);
    var dim = tumble ? .62 * (1 - v[2][2]) : DARK[i]; if (dim) { g.fillStyle = 'rgba(26,7,22,' + dim + ')'; g.fillRect(0, 0, A, A); }
    if (lit && i === 0 && kind !== 'blank') g.drawImage(face(kind, true), 0, 0, A, A);
  }
  return (flat[key] = c);
}
function mini(kind, yaw, size, o) {        /* size: the box it's drawn in, 1.72 dice wide */
  var c = H.copy(sprite(kind, yaw, o && o.lit, o && o.tumble)); c.style.width = c.style.height = size + 'px'; c.className = 'm'; return c;
}
var YAW = [14, -11, 24, -19, 6, -25];

/* The hand on the card: each die that joins it drops in with a clack. */
function hand(box, n) {
  var have = box.children.length, size = n > 5 ? 156 : 170, gap = Math.min(size * .74, (640 - size) / Math.max(1, n - 1)), i;
  while (box.children.length > n) box.removeChild(box.lastChild);
  for (i = 0; i < n; i++) {
    var x = 640 - size - (n - 1 - i) * gap, e = box.children[i];
    if (!e) { e = el('die2', box); e.appendChild(mini('star', YAW[i % 6], size)); (function (e, i) { H.move(e.firstChild, [{ transform: 'translateY(-330px) rotate(-200deg)', opacity: 0 }, { transform: 'translateY(0) rotate(0)', opacity: 1, offset: .55, easing: 'ease-out' }, { transform: 'translateY(-26px) rotate(5deg)', offset: .74, easing: 'ease-in' }, { transform: 'none' }], { duration: 520, delay: have ? 0 : i * 110, fill: 'backwards', easing: 'cubic-bezier(.5,0,.9,.6)' }); Sound.play('thud', (have ? .28 : .28 + i * .11), .5); })(e, i); }
    e.firstChild.style.width = e.firstChild.style.height = size + 'px'; e.style.transition = 'transform .3s'; e.style.transform = 'translate(' + x + 'px,' + (82 - size / 2) + 'px)';
  }
}

/* ---------- the place it happens ---------- */
function prepare() {
  if (d) return; d = { ready: false }; var x = L.dice;
  d.jolt = el('jolt', x); d.far = el('far', d.jolt); d.floor = el('part', d.jolt); d.mats = el('mats', d.jolt); d.eye = el('eye', d.jolt); d.world = el('world', d.eye); d.airy = el('part', d.jolt);
  d.front = el('part', x); d.lights = el('part', x); d.goat = el('nanny', x); d.verdict = el('verdict', x); d.big = el('show big', d.verdict); d.note = el('print note2', d.verdict); d.deed = el('print deed', x); d.deed.p = el('', d.deed, '', 'p'); d.card = el('goatcard', x);
  var lit = []; for (var i = 0; i < 7; i++) lit.push({ x: 150 + i * 270, on: true });
  var rig = new T.Rig({ candles: lit, y: 800, sky: { x: 1050, y: 200, r: 700 } });
  ['star', 'blank', 'goat'].forEach(function (k) { H.later(function () { face(k); if (k !== 'blank') face(k, true); }); });
  H.later(function () {
    var f = new P.Sheet({ x: 0, y: 270, w: 1920, h: 560, z: .12, seed: 14, pad: 0 }), q = f.pen, r = f.r;
    q.cut(R(-10, 288, 1940, 560), { fill: '#b98350', lift: 0, edge: 0, curl: 0 });
    for (var z = -290; z < 420; z += 78) { var y = 500 + z * Math.sin(TILT) * EYE / (EYE - z * Math.cos(TILT)), t = EYE / (EYE - z * Math.cos(TILT));
      q.ink('M-10 ' + y + ' L1930 ' + y, { w: 7 * t, even: 1, c: '#1a0b12', a: .9 }); q.ink('M-10 ' + (y + 5 * t) + ' L1930 ' + (y + 5 * t), { w: 2 * t, even: 1, c: '#ffd9a0', a: .5 });
      for (var j = 0; j < 9; j++) { var a = r() * 1900, b = y + 12 + r() * 46; q.ink('M' + a + ' ' + b + ' Q' + (a + 90) + ' ' + (b + 3) + ' ' + (a + 120 + r() * 200) + ' ' + b, { w: 1.4, a: .2 }); } }
    var g = f.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); var k = f.k, h = g.createLinearGradient(0, 18 * k, 0, 170 * k); h.addColorStop(0, 'rgba(20,8,24,.75)'); h.addColorStop(1, 'rgba(20,8,24,0)'); g.fillStyle = h; g.fillRect(0, 0, 1920 * k, 180 * k); g.restore();
    H.hang(f.light(rig, { ambient: '#5a4c66', shadow: null, back: null, foot: null }), d.floor);
  });
  H.later(function () { H.hang(T.board(lit, 1920, 794, 107), d.front); });
  H.later(function () { var s = T.playbill(1212, 860, 676, 196, { seed: 109, ambient: '#e0ccb4' }); H.hang(s, d.card); var r = T.small(60, 60, function (p) { T.rose(p.at(30, 29, 1.6)); }); r.style.left = '1250px'; r.style.top = '953px'; d.card.appendChild(r); d.cardText = el('show', d.card); d.cardNote = el('print', d.card); });
  H.later(function () {
    var gr = new T.Rig({ candles: lit.slice(0, 5), y: 800 }), f = gr.lamps; gr.lamps = function (z) { return f.call(gr, z).concat([{ x: 1560, y: 400, r: 420, i: .75, c: '#d8f08c' }]); };
    var b = new P.Sheet({ x: 1640, y: 430, w: 280, h: 366, z: .02, seed: 9, pad: 0 }); S.goatBody(b.pen.at(1960, 790, 2.75, 0, true), { rod: false }); b.light(gr, { ambient: '#a8947f', foot: 'rgba(255,214,150,.4)' }); H.hang(b, d.goat);
    var h = new P.Sheet({ x: 1610, y: 200, w: 310, h: 430, z: .02, seed: 10, pad: 0 }); S.goatHead(h.pen.at(1806, 452, 2.75, -20, true), {}); h.light(gr, { ambient: '#b09c88', foot: 'rgba(255,214,150,.4)' }); h.el.style.transformOrigin = '86% 68%'; h.el.classList.add('chew'); H.hang(h, d.goat);
  });
  YAW.slice(0, 4).forEach(function (y) { H.later(function () { ['star', 'blank', 'goat'].forEach(function (k) { sprite(k, y); if (k !== 'blank') sprite(k, y, true); }); }); });
  H.later(function () { sprite('goat', 20, false, 70); sprite('star', 40, false, 150); for (var i = 0; i < 4; i++) solid(i); d.ready = true; });
}
/* the same candles as in the house, for as many as are left */
function candles() {
  var n = H.lamps().length; if (d.n !== n) { d.n = n; H.clear(d.lights); d.c = H.lamps().map(function (c, i) { var x = 110 + i * 1700 / (n - 1), h = 36 + (i * 37 % 5) * 3, e = el('candle', d.lights), a = T.footlight(x, 826, h, true, 1.25).el; e.appendChild(T.footlight(x, 826, h, false, 1.25).el); a.classList.add('wax'); e.appendChild(a); e.appendChild(T.flame(x + 1, 826 - (h + 3) * 1.25, i + 3, 1.12)); return { el: e, x: x }; }); d.dark = H.gloom(d.lights, 1920, 830, 690); }
  H.lamps().forEach(function (c, i) { d.c[i].el.classList.toggle('out', !c.on); }); d.dark(d.c.filter(function (c, i) { return !H.lamps()[i].on; }).map(function (c) { return c.x; }), true);
}

/* ---------- the big dice ---------- up to six solid cubes, made once and dressed for each throw */
var pool = [];
function solid(i) {
  if (pool[i]) return pool[i];
  var e = el('die'), sh = P.canvas(230, 300), g = sh.getContext('2d'), f = SIDE.map(function (s, j) { var b = el('side', e), c = P.canvas(A, A); b.style.transform = s + ' translateZ(' + HALF + 'px)'; b.appendChild(c); return c; }), lamp = P.canvas(A, A);
  lamp.className = 'glowing'; e.children[0].appendChild(lamp); sh.className = 'lying'; g.scale(.5, .5); g.translate(210, 430); g.scale(1, -1);
  [[34, 'back'], [26, .62, 1.16, 22, 34], [9, .95, 1.05, 3, 4]].forEach(function (q) {
    g.save(); if ('filter' in g) g.filter = 'blur(' + q[0] / 2 + 'px)'; g.fillStyle = 'rgba(16,4,12,' + q[1] + ')';
    if (q[1] === 'back') { var h = g.createLinearGradient(0, 60, 0, 400); h.addColorStop(0, 'rgba(16,4,12,.75)'); h.addColorStop(1, 'rgba(16,4,12,0)'); g.fillStyle = h; g.beginPath(); g.moveTo(-150, 40); g.lineTo(150, 40); g.lineTo(230, 410); g.lineTo(-170, 410); g.fill(); }
    else { g.translate(q[3], q[4]); g.fillRect(-HALF * q[2], -HALF * q[2], A * q[2], A * q[2]); } g.restore();
  });
  return (pool[i] = { el: e, sh: sh, f: f, lamp: lamp });
}
function dress(p, kind) {
  sides(kind).forEach(function (k, j) { var g = p.f[j].getContext('2d'); g.clearRect(0, 0, A, A); g.drawImage(face(k), 0, 0, A, A); if (DARK[j]) { g.fillStyle = 'rgba(26,7,22,' + DARK[j] + ')'; g.fillRect(0, 0, A, A); } });
  var g = p.lamp.getContext('2d'); g.clearRect(0, 0, A, A); if (kind !== 'blank') g.drawImage(face(kind, true), 0, 0, A, A); p.lamp.style.opacity = 0;
}

function rest(q) { return HALF * (Math.abs(q[3]) + Math.abs(q[4]) + Math.abs(q[5])); }     /* how high the middle of a tilted die sits */
/* Where a die is at a moment, in seconds: dropped from the flies, two bounces, one last tip over an
   edge towards the sofa. The last die balances on that edge first. */
function motion(o) {
  var yaw = turn(0, 1, 0, o.yaw), ya = o.yaw * Math.PI / 180, dir = [Math.sin(ya), Math.cos(ya)], ax = [-dir[1], 0, dir[0]];
  var tip = o.last ? .92 : .30, hop = .20, bounce = .36, fly = .50, t3 = o.end - .10, t2 = t3 - tip, t1 = t2 - hop, t0 = t1 - bounce, ts = t0 - fly;
  var p3 = [o.x, o.z], p2 = [p3[0] - dir[0] * A * o.s, p3[1] - dir[1] * A * o.s], p1 = [p2[0] + o.side * 46, p2[1] - 6], p0 = [p1[0] + o.side * 78, p1[1] - 12], from = [p0[0] + o.side * 190, p0[1] + 260];
  var q2 = mm(turn(ax[0], 0, ax[2], -90), yaw), q1 = mm(turn(ax[0], 0, ax[2], -90), q2), b = [-1, .35, .3], q0 = mm(turn(b[0], b[1], b[2], -205), q1), f = [-.8, -.5, .5];
  return { start: ts, hits: [t0, t1, t3], at: function (t) {
    var u, q, x, z, h;
    function lerp(a, c, v) { x = a[0] + (c[0] - a[0]) * v; z = a[1] + (c[1] - a[1]) * v; }
    if (t >= t3) { u = Math.min(1, (t - t3) / .10); q = mm(turn(ax[0], 0, ax[2], -3.4 * Math.sin(Math.PI * u)), yaw); x = p3[0]; z = p3[1]; h = rest(q); }
    else if (t >= t2) {
      u = (t - t2) / tip; var phi = o.last ? (u < .22 ? 47 * (1 - Math.pow(1 - u / .22, 2)) : u < .74 ? 47 + 2.8 * Math.sin((u - .22) / .52 * Math.PI * 3.5) + (u - .22) * 2.6 : 48.35 + (90 - 48.35) * Math.pow((u - .74) / .26, 2.2)) : 90 * (1.9 * u - 2.9 * u * u + 2 * u * u * u);
      q = mm(turn(ax[0], 0, ax[2], phi), q2); var s = (HALF - HALF * Math.SQRT2 * Math.cos((45 + phi) * Math.PI / 180)) * o.s; x = p2[0] + dir[0] * s; z = p2[1] + dir[1] * s; h = rest(q);
    }
    else if (t >= t1) { u = (t - t1) / hop; q = mm(turn(ax[0], 0, ax[2], 90 * u), q1); lerp(p1, p2, u); h = rest(q) + 4 * 26 * u * (1 - u); }
    else if (t >= t0) { u = (t - t0) / bounce; q = mm(turn(b[0], b[1], b[2], 205 * u), q0); lerp(p0, p1, u); h = rest(q) + 4 * 135 * u * (1 - u); }
    else { u = Math.max(0, (t - ts) / fly); q = mm(turn(f[0], f[1], f[2], -430 * (1 - u)), q0); lerp(from, p0, u); h = rest(q) + 860 * (1 - u * u); }
    return { q: q, x: x, z: z, h: h * o.s };
  } };
}
function pose(o, m, t) {
  var s = m.at(t), q = s.q, k = o.s, up = Math.max(0, s.h - HALF * k);
  s.css = 'matrix3d(' + [q[0] * k, q[3] * k, q[6] * k, 0, q[1] * k, q[4] * k, q[7] * k, 0, q[2] * k, q[5] * k, q[8] * k, 0, s.x, -s.h, s.z, 1].map(function (v) { return Math.abs(v) < 1e-5 ? 0 : +v.toFixed(4); }).join(',') + ')';
  s.sh = 'translate3d(' + (s.x + up * .10).toFixed(1) + 'px,-1px,' + (s.z - up * .28).toFixed(1) + 'px) rotateX(-90deg) rotateZ(' + o.yaw + 'deg) scale(' + (k * (1 + up / 760)).toFixed(3) + ')'; s.so = Math.max(.06, 1 - up / 620); return s;
}
var LIE = [[13, 44, -1], [27, 0, -.3], [-7, 66, .3], [-20, 14, 1], [9, 40, .4], [-14, -4, -.6]];
/* when each one lands: the first at a second and a half, the last at three */
function lands(n, i) { return n === 1 || i === n - 1 ? END / 1000 : 1.5 + (n < 3 ? 0 : i / (n - 2) * .72); }

function throwOne(v, age, again) {
  var dice = v.rolls[0].dice, n = dice.length, goat = dice.indexOf('goat') >= 0, s = n <= 4 ? 1 : n === 5 ? .88 : .76, gap = n <= 4 ? 368 : n === 5 ? 316 : 268, mid = goat ? -88 : 0;
  var thrown = []; dice.forEach(function (f, i) { if (!again || again.indexOf(i) >= 0) thrown.push(i); });
  var list = dice.map(function (f, i) {
    var p = solid(i), lie = LIE[i], fresh = thrown.indexOf(i), o = { x: mid + (i - (n - 1) / 2) * gap, z: lie[1] * s, yaw: lie[0], side: lie[2], s: s, end: lands(thrown.length, Math.max(0, fresh)), last: fresh === thrown.length - 1 }, m = motion(o), fin = pose(o, m, 99);
    if (p.el.parentNode !== d.world) { d.world.appendChild(p.sh); d.world.appendChild(p.el); }
    if (fresh >= 0) { stopAll(p); dress(p, f); }
    p.el.style.transform = fin.css; p.sh.style.transform = fin.sh; p.sh.style.opacity = 1; p.o = o; p.fin = fin;
    if (fresh >= 0 && age < END - 150 && !H.calm) {
      var N = 120, kd = [], ks = [], j; for (j = 0; j <= N; j++) { var t = j / N * END / 1000, q = pose(o, m, t); kd.push({ transform: q.css, offset: j / N }); ks.push({ transform: q.sh, opacity: t < m.start ? 0 : q.so, offset: j / N }); }
      p.a = [p.el.animate(kd, { duration: END, fill: 'both' }), p.sh.animate(ks, { duration: END, fill: 'both' })]; if (age > 60) p.a.forEach(function (a) { a.currentTime = age; });
      m.hits.forEach(function (h, k) { var ms = h * 1000 - age, w = [1, .55, .8][k]; if (ms > 0) { Sound.play('thud', ms / 1000, w); at(ms, function () { knock(w); }); } });
    }
    return { p: p, kind: f, x: o.x, z: o.z, s: s, fresh: fresh >= 0 };
  });
  for (var i = n; i < pool.length; i++) if (pool[i] && pool[i].el.parentNode) { d.world.removeChild(pool[i].el); d.world.removeChild(pool[i].sh); }
  return list;
}
function stopAll(p) { (p.a || []).forEach(function (a) { a.cancel(); }); p.a = null; if (p.aura) { p.aura.parentNode && p.aura.parentNode.removeChild(p.aura); p.aura = null; } }
function knock(w) { H.move(d.jolt, [{ transform: 'none' }, { transform: 'translateY(' + 5 * w + 'px)', offset: .2 }, { transform: 'none' }], 130); }
var FLICK = [{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: .4, offset: .4 }, { opacity: 1 }];
function shine(it, quick) {                /* the star lets its light out */
  var p = it.p; p.lamp.style.opacity = 1; if (!p.aura) { var a = p.aura = el('aura ' + it.kind, d.airy), zz = it.z * Math.cos(TILT) + A * it.s * Math.sin(TILT), pr = EYE / (EYE - zz); a.style.left = (960 + it.x * pr) + 'px'; a.style.top = (500 + (it.z * Math.sin(TILT) - A * it.s * Math.cos(TILT)) * pr) + 'px'; a.style.transform = 'scale(' + it.s + ')'; }
  if (!quick) { H.move(p.lamp, FLICK, 300); H.move(p.aura, FLICK, 300); }
}

/* ---------- everybody at once ---------- each has a mat with their name on it */
var CARD = ['#2b5a66', '#5a3a64', '#7a3a2c', '#46603c', '#6a5226', '#34507a'];
function throwAll(v, age, again) {
  var n = v.rolls.length, cols = n <= 3 ? n : n === 4 ? 2 : 3, rows = Math.ceil(n / cols), w = Math.min(880, Math.floor(1840 / cols) - 24), h = rows === 1 ? 480 : 372, list = [];
  H.clear(d.mats); L.dice.classList.add('on');
  v.rolls.forEach(function (r, i) {
    var inRow = Math.min(cols, n - Math.floor(i / cols) * cols), x = 960 + (i % cols - (inRow - 1) / 2) * (w + 24) - w / 2, y = rows === 1 ? 170 : 20 + Math.floor(i / cols) * (h + 12), m = el('mat', d.mats), paper = el('mpaper', m), bg = matArt(w, h, i);
    m.style.left = x + 'px'; m.style.top = y + 'px'; m.style.width = w + 'px'; m.style.height = h + 'px'; paper.appendChild(bg);
    var name = el('show', m, r.name), job = el('print', m, r.job || ''), yes = el('show yes', m); name.style.width = (w - 56) + 'px'; H.fit(name, 44, 26, w - 56); job.style.width = (w - 56) + 'px'; H.fit(job, 36, 26, w - 56, 78);
    var k = r.dice.length, per = k <= 4 || w > 700 ? k : 3, lines = Math.ceil(k / per), from0 = 74 + job.offsetHeight, room = h - from0 - 10, size = Math.min(rows === 1 ? 300 : w > 700 ? 250 : 212, (w - 20) / per * 1.32, room / (.82 + .7 * (lines - 1))), top = from0 + room / 2;
    r.dice.forEach(function (f, j) {
      var row = Math.floor(j / per), cnt = Math.min(per, k - row * per), dx = w / 2 + (j % per - (cnt - 1) / 2) * size * .76, dy = top + (row - (lines - 1) / 2) * size * .7, e = el('small', m), yaw = YAW[(i + j) % 4], fresh = !again || (again[i] && again[i].indexOf(j) >= 0);
      e.style.left = (dx - size / 2) + 'px'; e.style.top = (dy - size / 2) + 'px'; e.style.width = e.style.height = size + 'px';
      var end = mini(f, yaw, size), lit = f === 'blank' ? null : mini(f, yaw, size, { lit: true }), a, b; e.appendChild(end); if (lit) { lit.style.opacity = 0; e.appendChild(lit); }
      if (fresh && age < END - 150 && !H.calm) {
        a = mini('goat', 20, size, { tumble: 70 }); b = mini('star', 40, size, { tumble: 150 }); e.appendChild(a); e.appendChild(b); end.style.opacity = 0;
        var land = 1250 + (n < 2 ? 1 : i / (n - 1)) * 1450 + j * 75, last = i === n - 1 && j === k - 1; if (last || land > END) land = END; var from = land - 980 - age, side = (i % cols - (cols - 1) / 2) * 60 + (j % 2 ? 90 : -90);
        H.move(e, [{ transform: 'translate(' + side * 3 + 'px,' + (-y - 420) + 'px) rotate(-620deg) scale(1.5)', easing: 'cubic-bezier(.4,0,.9,.7)' }, { transform: 'translate(' + side + 'px,-18px) rotate(-260deg)', offset: .48, easing: 'cubic-bezier(.1,.7,.5,1)' }, { transform: 'translate(' + side * .5 + 'px,-92px) rotate(-130deg)', offset: .66, easing: 'cubic-bezier(.5,0,.9,.5)' }, { transform: 'translate(' + side * .14 + 'px,0) rotate(-26deg)', offset: .84, easing: 'cubic-bezier(.1,.7,.5,1)' }, { transform: 'translate(' + side * .05 + 'px,-14px) rotate(-10deg)', offset: .92 }, { transform: 'none' }], { duration: 980, delay: from, fill: 'backwards' });
        H.move(b, [{ opacity: 1 }, { opacity: 0 }], { duration: 120, iterations: Math.max(1, Math.ceil((land - age) / 120)), easing: 'steps(2,end)' });
        at(from + 900, function () { end.style.opacity = 1; if (a.parentNode) { e.removeChild(a); e.removeChild(b); } }); [.48, .84].forEach(function (u, q) { var ms = from + 980 * u; if (ms > 0) { Sound.play('thud', ms / 1000, q ? .35 : .6); if (!q) at(ms, function () { knock(.5); }); } });
      }
      list.push({ who: i, kind: f, lit: lit, el: e, fresh: fresh });
    });
    m.done = function () { var yep = r.dice.indexOf('star') >= 0; yes.textContent = yep ? 'Yes.' : 'No.'; yes.classList.add('up'); m.classList.toggle('no', !yep); };
  });
  return list;
}
var mats = {};
function matArt(w, h, i) {
  var key = w + 'x' + h + 'x' + i; if (!mats[key]) { var s = new P.Sheet({ x: 0, y: 0, w: w, h: h, pad: 20, seed: 90 + i, z: 0 }); s.pen.cut('M3 2 L' + (w - 2) + ' 0 L' + w + ' ' + (h - 3) + ' L0 ' + h + ' Z', { fill: CARD[i % 6], lift: 0, curl: .07 }); s.pen.cut(R(12, 12, w - 24, h - 24) + ' ' + R(15, 15, w - 30, h - 30), { fill: '#e8c27a', lift: 0, edge: 0, alpha: .8 }); s.light(null, { shadow: [{ x: 0, y: 4, b: 10, a: .7 }, { x: 0, y: 14, b: 26, a: .5 }] }); mats[key] = s.c; }
  var c = H.copy(mats[key]); c.style.width = (w + 40) + 'px'; c.style.height = (h + 40) + 'px'; return c;
}

/* ---------- saying what came up ---------- */
var COUNT = ['No stars.', 'One star.', 'Two stars.', 'Three stars.', 'Four stars.', 'Five stars.', 'Six stars.'];
function said(v) {
  if (v.kind === 'spot') { var n = v.rolls[0].dice.filter(function (f) { return f === 'star'; }).length; return { tier: Math.min(2, n), text: COUNT[n] + ' ' + ['It goes wrong.', 'It works, but…', 'It works.'][Math.min(2, n)] }; }
  var did = v.rolls.filter(function (r) { return r.dice.indexOf('star') >= 0; }).length, all = v.rolls.length;
  return did === all ? { tier: 2, text: all === 1 ? 'It works.' : 'Everybody did it. It works.' } : did * 2 >= all ? { tier: 1, text: 'Enough of you. It works, but…' } : { tier: 0, text: did ? 'Not enough of you. It goes wrong.' : 'Nobody did it. It goes wrong.' };
}
function verdict(text, note) {
  d.big.textContent = text || ''; d.note.textContent = note || ''; d.verdict.classList.toggle('noted', !!note);
  if (text) { d.verdict.style.width = (d.goaty ? 1090 : 1760) + 'px'; H.fit(d.big, note ? 84 : 98, 44); H.fit(d.note, 46, 26); } d.verdict.classList.toggle('up', !!text);
}
function count(quick) {
  var v = now.v, list = now.list, stars = list.filter(function (x) { return x.kind === 'star'; }), wait = quick ? 0 : now.v.kind === 'all' ? Math.min(170, 1300 / Math.max(1, stars.length)) : 270, goats = list.filter(function (x) { return x.kind === 'goat'; }), t = 0, seen = 0, said_ = said(v);
  now.counted = true; d.deed.classList.remove('up');
  function on(it) { if (it.p) shine(it, quick); else { it.lit.style.opacity = 1; if (!quick) H.move(it.lit, FLICK, 280); } }
  if (v.kind === 'all') v.rolls.forEach(function (r, i) { stars.filter(function (x) { return x.who === i; }).forEach(function (x) { var k = seen++; at(t, function () { on(x); if (!quick) Sound.play('star', 0, k % 5); }); t += wait; }); at(t, function () { d.mats.children[i] && d.mats.children[i].done(); }); t += wait * .5; });
  else stars.forEach(function (x, k) { at(t, function () { on(x); if (!quick) { Sound.play('star', 0, k); verdict(COUNT[k + 1], ''); } }); t += wait; });
  if (!stars.length && !quick) t += 260;
  t += quick ? 0 : 120;
  at(t, function () { now.told = Date.now(); d.goaty = goats.length > 0; verdict(said_.text, now.note); if (!quick) Sound.play(['wrong', 'but', 'works'][said_.tier]); });
  if (goats.length) at(t + (quick ? 0 : 620), function () {
    var names = v.rolls.filter(function (r) { return r.dice.indexOf('goat') >= 0; }).map(function (r) { return r.name; });
    goats.forEach(on); d.cardText.textContent = 'The goat gets involved.'; H.fit(d.cardText, 45, 30); d.cardNote.textContent = names.length > 2 ? 'An encore each for ' + names.length + ' of you.' : 'An encore for ' + names.join(' and ') + '.'; H.fit(d.cardNote, 42, 18); d.card.classList.add('up'); d.goat.classList.toggle('in', v.kind === 'spot'); if (!quick) Sound.play('goat', .1);
    now.told = Date.now();
  });
}

/* ---------- from the view ---------- */
/* the blanks somebody has thrown again: only those move */
function redone(was, v) {
  if (v.kind === 'spot') return was.rolls[0].dice.map(function (f, i) { return f === 'blank' ? i : -1; }).filter(function (i) { return i >= 0; });
  var out = {}, any = false; v.rolls.forEach(function (r, i) { var o = was.rolls[i]; if (o && o.name === r.name && JSON.stringify(o.dice) !== JSON.stringify(r.dice)) { any = true; out[i] = o.dice.map(function (f, j) { return f === 'blank' ? j : -1; }).filter(function (j) { return j >= 0; }); } });
  if (!any) v.rolls.forEach(function (r, i) { if (r.name === was.deciding) out[i] = r.dice.map(function (f, j) { return f === 'blank' ? j : -1; }).filter(function (j) { return j >= 0; }); });
  return out;
}
function show(v, age, o) {
  o = o || {}; if (!d) prepare();
  if (!d.ready) { var me = show.wait = { t: Date.now() }; H.later(function () { if (show.wait === me) show(v, age + Date.now() - me.t, o); }); return; }
  show.wait = null;
  var id = o.turn + '/' + v.round, start = !now || now.key !== o.key || now.round !== v.round;
  if (start) {
    var again = now && now.key === o.key && v.round > now.round ? redone(now.v, v) : null; if (!again) sweep(); timers.forEach(clearTimeout); timers = [];
    if (!again) { L.dice.classList.toggle('many', v.kind === 'all'); backdrop(); candles(); }
    d.card.classList.remove('up'); d.goat.classList.remove('in'); d.goaty = false; verdict('');
    now = { key: o.key, round: v.round, v: v, id: id, told: 0, counted: false, note: '' };
    open(); H.still(Math.max(0, END + 500 - age));     /* first, so that the words can be measured */
    d.deed.p.style.maxWidth = d.deed.p.style.wordWrap = ''; d.deed.p.textContent = v.kind === 'all' ? 'Everybody at once.' : ((v.deed || '').indexOf(v.rolls[0].name) === 0 ? v.deed : v.rolls[0].name + ': ' + (v.deed || '')); d.deed.classList.add('up'); H.fit(d.deed.p, 54, 32, 0, 186); H.balance(d.deed.p);
    now.list = v.kind === 'all' ? throwAll(v, age, again) : throwOne(v, age, again);
    if (v.kind !== 'all') H.clear(d.mats); else pool.forEach(function (p) { if (p && p.el.parentNode) { d.world.removeChild(p.el); d.world.removeChild(p.sh); stopAll(p); } });
    if (again && v.kind === 'spot') now.list.forEach(function (x) { if (!x.fresh && x.kind !== 'blank') shine(x, true); });
    var quick = age > END + 200 || (H.calm && age > 100); if (!quick) { if (age < 2500) Sound.play('roll', 0, (END - age) / 1000 - .05); at(END + 130 - age, function () { count(false); }); } else count(true);
  }
  now.v = v; var note = v.deciding ? v.deciding + ' could throw the blanks again.' : ''; if (note !== now.note) { now.note = note; if (now.told) verdict(said(v).text, note); }
}
/* Only the strip that shows above the boards, blown up from the scene's small memory and blurred:
   the eye has moved to the dice, and the village is watching from behind them. */
function backdrop() {
  var s = H.showing(), m = s && s.b && s.b.memory, c = P.canvas(640, 101), g = c.getContext('2d'); H.clear(d.far); g.fillStyle = '#0f0816'; g.fillRect(0, 0, 640, 101);
  if (m) { var k = 640 / m.width; if ('filter' in g) g.filter = 'blur(3px)'; g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, -m.height * .575 * k, 640, m.height * k); if ('filter' in g) g.filter = 'none'; }
  g.fillStyle = 'rgba(15,8,22,.24)'; g.fillRect(0, 0, 640, 101); d.far.appendChild(c);
}
var opened = false;
function open() { if (opened) return; opened = true; L.dice.classList.add('on'); void L.dice.offsetWidth; L.dice.classList.add('open'); setTimeout(function () { if (opened) document.body.classList.add('leaning'); }, 650); }
function sweep() { pool.forEach(function (p) { if (p) stopAll(p); }); H.clear(d.airy); H.clear(d.mats); }
/* the room has to have seen it: a second and a half after the words are up */
function leave(then) {
  show.wait = null; if (!opened) { now = null; return then && then(); }
  var seen = now && now.told ? 1700 - (Date.now() - now.told) : 1700; if (now && !now.counted) { timers.forEach(clearTimeout); timers = []; count(true); }
  setTimeout(function () { opened = false; now = null; document.body.classList.remove('leaning'); L.dice.classList.remove('open'); Sound.hushRoll(); setTimeout(function () { if (!opened) { L.dice.classList.remove('on'); timers.forEach(clearTimeout); timers = []; sweep(); } }, 600); then && then(); }, Math.max(0, seen));
}
root.Dice = { prepare: prepare, hand: hand, show: show, leave: leave, open: function () { return opened; } };
})(window);
