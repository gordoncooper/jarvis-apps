/* paper.js: the material. Cuts shapes out of card, grains them, lights them, and
   drops their shadows. Knows nothing about villages or goats; see scenery.js.

   A Sheet is one flat that slides in one groove: one <canvas>, drawn once at load.
   After that the page only moves it about (transform, opacity).

     var s = new Sheet({x:0, y:0, w:800, h:600, z:.5, seed:3});
     var p = s.pen.at(400, 500, 1.2);          // move, scale, turn
     p.cut('M0 0 L40 -90 L80 0 Z', {fill:'#a8352c', lift:4});
     s.light(rig);                             // candles, sky, spot
     parent.appendChild(s.el);

   Written for old TV browsers: no modules, no ?. or ??, nothing after Chrome 60. */
(function (root) {
'use strict';
var TAU = Math.PI * 2;

function rng(seed) {
  var a = (seed * 2654435761) >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function canvas(w, h) {
  var c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}

/* ---------- colour ---------- */
function rgb(c) {
  if (c[0] === '#') {
    if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)];
  }
  return c.match(/[\d.]+/g).slice(0, 3).map(Number);
}
function rgba(c, a) { var v = rgb(c); return 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + a + ')'; }
function mix(a, b, t) {
  a = rgb(a); b = rgb(b);
  return '#' + [0, 1, 2].map(function (i) {
    return ('0' + Math.round(a[i] + (b[i] - a[i]) * t).toString(16)).slice(-2);
  }).join('');
}

/* ---------- the paper itself: one grain tile, reused everywhere ---------- */
var grainTile = null, washTile = null;
function grain() {
  if (grainTile) return grainTile;
  var n = 512, c = canvas(n, n), x = c.getContext('2d'), r = rng(77), i, j;
  var img = x.createImageData(n, n), d = img.data;
  function field(cell, amp) {
    var m = n / cell, g = [], k;
    for (k = 0; k < m * m; k++) g.push((r() - .5) * 2 * amp);
    return function (px, py) {
      var fx = px / cell, fy = py / cell, ix = fx | 0, iy = fy | 0;
      var tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      var a = g[(iy % m) * m + ix % m], b = g[(iy % m) * m + (ix + 1) % m];
      var e = g[((iy + 1) % m) * m + ix % m], f = g[((iy + 1) % m) * m + (ix + 1) % m];
      return a + (b - a) * tx + (e - a) * ty + (a - b - e + f) * tx * ty;
    };
  }
  var f2 = field(2, 20), f4 = field(4, 16), f16 = field(16, 9), f64 = field(64, 9);
  for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
    var v = 128 + (r() - .5) * 30 + f2(i, j) + f4(i, j) + f16(i, j) + f64(i, j), k = (j * n + i) * 4;
    d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  /* fibres */
  x.lineCap = 'round';
  for (i = 0; i < 520; i++) {
    var px = r() * n, py = r() * n, a = r() * TAU, l = 5 + r() * 22, b = a + (r() - .5) * 1.8;
    x.strokeStyle = r() < .6 ? 'rgba(255,255,255,' + (.10 + r() * .22) + ')' : 'rgba(0,0,0,' + (.08 + r() * .2) + ')';
    x.lineWidth = .5 + r() * .9;
    x.beginPath(); x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a) * l * .5, py + Math.sin(a) * l * .5, px + Math.cos(b) * l, py + Math.sin(b) * l);
    x.stroke();
  }
  return (grainTile = c);
}
function wash() {
  if (washTile) return washTile;
  var n = 256, c = canvas(n, n), x = c.getContext('2d');
  x.drawImage(grain(), 0, 0, 24, 24, 0, 0, n, n);            /* a scrap, blown up: watercolour pooling */
  x.globalAlpha = .5; x.drawImage(grain(), 100, 100, 60, 60, 0, 0, n, n);
  return (washTile = c);
}

/* ---------- geometry: path string -> polygons cut by hand ---------- */
function mul(m, n) {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
          m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
          m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
function parse(d) {
  var t = d.match(/[MLHVCQZ]|-?\d*\.?\d+(?:e-?\d+)?/g) || [], i = 0, out = [], cur = null, c = '', x = 0, y = 0;
  function n() { return parseFloat(t[i++]); }
  while (i < t.length) {
    if (/[A-Z]/.test(t[i])) c = t[i++];
    if (c === 'M') { x = n(); y = n(); cur = { s: [['M', x, y]], z: false }; out.push(cur); c = 'L'; }
    else if (c === 'L') { x = n(); y = n(); cur.s.push(['L', x, y]); }
    else if (c === 'H') { x = n(); cur.s.push(['L', x, y]); }
    else if (c === 'V') { y = n(); cur.s.push(['L', x, y]); }
    else if (c === 'Q') { var a = n(), b = n(), e = n(), f = n(); cur.s.push(['C', x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, e + (a - e) * 2 / 3, f + (b - f) * 2 / 3, e, f]); x = e; y = f; }
    else if (c === 'C') { var q = [n(), n(), n(), n(), n(), n()]; cur.s.push(['C'].concat(q)); x = q[4]; y = q[5]; }
    else if (c === 'Z') { cur.z = true; x = cur.s[0][1]; y = cur.s[0][2]; }
    else i++;
  }
  return out;
}
/* Scissors go round a curve in short straight snips, and never quite follow a ruler. */
function snip(d, m, r, o) {
  var k = o.k || 1;
  return parse(d).map(function (sub) {
    var P = function (x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; };
    var ctl = sub.s.map(function (s) { return s[0] === 'C' ? [P(s[1], s[2]), P(s[3], s[4]), P(s[5], s[6])] : [P(s[1], s[2])]; });
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    ctl.forEach(function (c) { var e = c[c.length - 1]; x0 = Math.min(x0, e[0]); x1 = Math.max(x1, e[0]); y0 = Math.min(y0, e[1]); y1 = Math.max(y1, e[1]); });
    var size = Math.max(x1 - x0, y1 - y0) || 1;
    var facet = (o.facet || Math.max(3, Math.min(13, size / 14))) * (o.facet ? k : 1);
    var jit = (o.jit === undefined ? Math.min(.8, size / 160) : o.jit) * k;
    var pts = [], corners = [], prev = ctl[0][0];
    pts.push(prev); corners.push(true);
    function push(p, corner) { pts.push(p); corners.push(corner); }
    for (var i = 1; i < ctl.length; i++) {
      var c = ctl[i], len, n, j, t, u;
      if (c.length === 1) {
        len = Math.hypot(c[0][0] - prev[0], c[0][1] - prev[1]); n = Math.max(1, Math.round(len / (70 * k)));
        for (j = 1; j <= n; j++) { t = j / n; push([prev[0] + (c[0][0] - prev[0]) * t + (j < n ? (r() - .5) * jit * 2 : 0), prev[1] + (c[0][1] - prev[1]) * t + (j < n ? (r() - .5) * jit * 2 : 0)], j === n); }
      } else {
        len = Math.hypot(c[0][0] - prev[0], c[0][1] - prev[1]) + Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]);
        n = Math.max(3, Math.min(90, Math.round(len / facet)));
        for (j = 1; j <= n; j++) {
          t = j / n; if (j < n) t += (r() - .5) * .35 / n; u = 1 - t;
          push([u * u * u * prev[0] + 3 * u * u * t * c[0][0] + 3 * u * t * t * c[1][0] + t * t * t * c[2][0] + (r() - .5) * jit * 2,
                u * u * u * prev[1] + 3 * u * u * t * c[0][1] + 3 * u * t * t * c[1][1] + t * t * t * c[2][1] + (r() - .5) * jit * 2], j === n);
        }
      }
      prev = c[c.length - 1];
    }
    pts.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
    return { p: pts, c: corners, z: sub.z, box: [x0, y0, x1, y1], size: size };
  });
}
function trace(polys) {
  var p = new Path2D();
  polys.forEach(function (s) {
    s.p.forEach(function (q, i) { if (i) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); });
    if (s.z) p.closePath();
  });
  return p;
}
/* Where scissors meet in an inside corner they overshoot a little. */
function overcuts(polys, r, k) {
  var out = [];
  polys.forEach(function (s) {
    if (!s.z || s.size < 50 * k) return;
    var p = s.p, n = p.length, area = 0, i;
    for (i = 0; i < n; i++) { var q = p[(i + 1) % n]; area += p[i][0] * q[1] - q[0] * p[i][1]; }
    for (i = 0; i < n; i++) {
      if (!s.c[i]) continue;
      var a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
      var ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      var lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
      var cr = (ux * vy - uy * vx) / (lu * lv);
      if (cr * (area > 0 ? 1 : -1) < -.45 && r() < .7) {
        var l = (3 + r() * 5) * k;
        out.push([b[0], b[1], b[0] + ux / lu * l, b[1] + uy / lu * l]);
      }
    }
  });
  return out;
}

/* ---------- a sheet ---------- */
function Sheet(o) {
  this.o = o; this.k = o.k || Sheet.k || 1;
  this.x = o.x || 0; this.y = o.y || 0; this.w = o.w; this.h = o.h; this.z = o.z || 0;
  this.pad = o.pad === undefined ? 60 : o.pad;
  this.c = canvas((o.w + this.pad * 2) * this.k, (o.h + this.pad * 2) * this.k);
  this.g = this.c.getContext('2d');
  this.r = rng(o.seed || 1);
  this.late = [];
  this.el = this.c;
  this.c.className = 'sheet' + (o.cls ? ' ' + o.cls : '');
  this.c.style.left = (this.x - this.pad) + 'px'; this.c.style.top = (this.y - this.pad) + 'px';
  this.c.style.width = (this.c.width / this.k) + 'px'; this.c.style.height = (this.c.height / this.k) + 'px';
  this.pen = new Pen(this, [this.k, 0, 0, this.k, (this.pad - this.x) * this.k, (this.pad - this.y) * this.k]);
}
Sheet.k = 1;
Sheet.prototype.map = function () { return this.pen.m; };

function copyOf(c) { var n = canvas(c.width, c.height); n.getContext('2d').drawImage(c, 0, 0); return n; }

/* Light the finished sheet: multiply by a light map, then add rims, then things that glow. */
Sheet.prototype.light = function (rig, o) {
  o = o || {};
  var g = this.g, c = this.c, k = this.k, W = c.width, H = c.height, raw = copyOf(c), m = this.map(), z = this.z, self = this;
  if (rig) {
    var q = 4, lm = canvas(W / q, H / q), l = lm.getContext('2d');
    l.setTransform(m[0] / q, 0, 0, m[3] / q, m[4] / q, m[5] / q);
    l.fillStyle = o.ambient || rig.ambient(z);
    l.fillRect(this.x - this.pad, this.y - this.pad, this.w + this.pad * 2, this.h + this.pad * 2);
    l.globalCompositeOperation = 'lighter';
    rig.lamps(z).forEach(function (a) {
      l.save(); l.translate(a.x, a.y); l.scale(a.sx || 1, a.sy || 1);
      var gr = l.createRadialGradient(0, 0, 0, 0, 0, a.r);
      gr.addColorStop(0, rgba(a.c, a.i)); gr.addColorStop(.35, rgba(a.c, a.i * .56)); gr.addColorStop(.7, rgba(a.c, a.i * .15)); gr.addColorStop(1, rgba(a.c, 0));
      l.fillStyle = gr; l.fillRect(-a.r, -a.r, a.r * 2, a.r * 2); l.restore();
    });
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true;
    g.drawImage(lm, 0, 0, lm.width, lm.height, 0, 0, lm.width * q, lm.height * q);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(raw, 0, 0);
    g.restore();
    this.rim(raw, o.back === undefined ? rig.back(z) : o.back, 0, 1.7 * k);
    this.rim(raw, o.foot === undefined ? rig.foot(z) : o.foot, 0, -1.4 * k);
  }
  this.late.forEach(function (f) { f(g); });
  this.late = [];
  var sh = o.shadow === undefined ? (rig ? rig.shadow(z) : null) : o.shadow;
  if (sh) this.shade(raw, sh);
  if (o.blur && 'filter' in g) {
    var b = copyOf(c); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.filter = 'blur(' + o.blur * k + 'px)'; g.drawImage(b, 0, 0); g.restore();
  }
  return self;
};
/* A bright edge: the card's thickness catching the light. */
Sheet.prototype.rim = function (raw, col, dx, dy) {
  if (!col) return;
  var W = this.c.width, H = this.c.height, t = canvas(W, H), x = t.getContext('2d');
  x.drawImage(raw, 0, 0); x.globalCompositeOperation = 'destination-out'; x.drawImage(raw, dx, dy);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, W, H);
  var g = this.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'lighter'; g.drawImage(t, 0, 0); g.restore();
};
/* Soft shadows on whatever stands behind. Several, because there are several candles. */
Sheet.prototype.shade = function (raw, list) {
  var W = this.c.width, H = this.c.height, k = this.k, g = this.g, t = canvas(W, H), x = t.getContext('2d');
  list.forEach(function (s) {              /* a wide blur has no detail to lose, so do it small */
    var q = s.b * k >= 14 ? 4 : 1, w = Math.ceil(W / q), h = Math.ceil(H / q), u = q > 1 ? canvas(w, h) : t, y = q > 1 ? u.getContext('2d') : x;
    y.save(); y.shadowColor = rgba(s.c || '#0a0510', s.a); y.shadowBlur = s.b * k / q; y.shadowOffsetX = s.x * k / q + w * 2; y.shadowOffsetY = s.y * k / q; y.drawImage(raw, -w * 2, 0, W / q, H / q); y.restore();
    if (q > 1) x.drawImage(u, 0, 0, w, h, 0, 0, w * q, h * q);
  });
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.drawImage(t, 0, 0); g.restore();
};

/* ---------- the pen ---------- */
function Pen(sheet, m) { this.s = sheet; this.m = m; }
Pen.prototype.at = function (x, y, s, deg, flip) {
  s = s === undefined ? 1 : s; var a = (deg || 0) * Math.PI / 180, c = Math.cos(a) * s, n = Math.sin(a) * s;
  var m = mul(this.m, [c, n, -n, c, x, y]);
  if (flip) m = mul(m, [-1, 0, 0, 1, 0, 0]);
  return new Pen(this.s, m);
};
Pen.prototype.skew = function (kx, ky) { return new Pen(this.s, mul(this.m, [1, ky || 0, kx || 0, 1, 0, 0])); };
Pen.prototype.stretch = function (sx, sy) { return new Pen(this.s, mul(this.m, [sx, 0, 0, sy, 0, 0])); };
Pen.prototype.scale = function () { return Math.sqrt(Math.abs(this.m[0] * this.m[3] - this.m[1] * this.m[2])); };

/* cut(d, o): fill, lift (height above what is beneath), grain, wash, edge, curl, raw (skip hand jitter), alpha */
Pen.prototype.cut = function (d, o) {
  o = o || {};
  var s = this.s, g = s.g, r = s.r, k = s.k, polys = o.polys || snip(d, this.m, r, { k: k, facet: o.facet, jit: o.jit }), path = trace(polys);
  var lift = (o.lift === undefined ? 2.5 : o.lift) * k, W = s.c.width * 2 + 4000;
  var bx = [1e9, 1e9, -1e9, -1e9];
  polys.forEach(function (q) { bx[0] = Math.min(bx[0], q.box[0]); bx[1] = Math.min(bx[1], q.box[1]); bx[2] = Math.max(bx[2], q.box[2]); bx[3] = Math.max(bx[3], q.box[3]); });
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  if (lift > 0) {
    g.save(); g.globalCompositeOperation = o.over ? 'source-over' : 'source-atop';
    [[.5, .55, .42], [1.5, 2.2, .34]].forEach(function (q) {
      g.shadowColor = 'rgba(10,4,14,' + q[2] * (o.dark === undefined ? 1 : o.dark) + ')'; g.shadowBlur = lift * q[1] * 1.6 + 1;
      g.shadowOffsetX = W + (o.lx === undefined ? .35 : o.lx) * lift * q[0]; g.shadowOffsetY = (o.ly === undefined ? -.9 : o.ly) * lift * q[0];
      g.save(); g.translate(-W, 0); g.fillStyle = '#000'; g.fill(path, 'evenodd'); g.restore();
    });
    g.restore();
  }
  if (o.alpha !== undefined) g.globalAlpha = o.alpha;
  g.fillStyle = o.fill || '#ccc'; g.fill(path, 'evenodd');
  g.globalAlpha = 1;
  g.save(); g.clip(path, 'evenodd');
  var w = bx[2] - bx[0], h = bx[3] - bx[1], size = Math.max(w, h), gr;
  if (o.to) {                                                /* a second colour, washed upwards */
    gr = g.createLinearGradient(bx[0], bx[3], bx[0] + (o.toX || 0) * w, bx[1]); gr.addColorStop(0, rgba(o.to, 0)); gr.addColorStop(1, rgba(o.to, 1)); g.fillStyle = gr; g.fillRect(bx[0], bx[1], w, h);
  }
  if (o.curl !== 0 && size > 14 * k) {                       /* no sheet lies quite flat */
    var cu = o.curl || .13; gr = g.createLinearGradient(bx[0], bx[3], bx[0] + w * (.3 + r() * .5), bx[1]);
    gr.addColorStop(0, 'rgba(255,240,210,' + cu + ')'); gr.addColorStop(.5, 'rgba(255,240,210,0)'); gr.addColorStop(.5, 'rgba(20,6,30,0)'); gr.addColorStop(1, 'rgba(20,6,30,' + cu * 1.15 + ')');
    g.fillStyle = gr; g.fillRect(bx[0], bx[1], w, h);
  }
  var pat, a = o.grain === undefined ? 1 : o.grain;
  if (a > 0) {
    g.globalCompositeOperation = 'overlay';
    pat = g.createPattern(wash(), 'repeat'); g.save(); g.globalAlpha = .55 * a * (o.wash === undefined ? 1 : o.wash); g.translate(r() * 256, r() * 256); g.rotate(r() * 6); g.scale(1.6 * k, 1.2 * k); g.fillStyle = pat; g.fillRect(-6000, -6000, 12000, 12000); g.restore();
    pat = g.createPattern(grain(), 'repeat'); g.save(); g.globalAlpha = Math.min(1, .62 * a); g.translate(r() * 512, r() * 512); g.rotate(r() < .5 ? 0 : Math.PI / 2); g.scale(k, k); g.fillStyle = pat; g.fillRect(-6000, -6000, 12000, 12000); g.restore();
    g.globalCompositeOperation = 'source-over';
  }
  if (o.draw) { g.save(); o.draw(g, bx, r); g.restore(); }
  /* cut edge: the card's pale core on the lit side, a dark line on the other */
  var e = o.edge === undefined ? 1 : o.edge, ew = Math.min(1.5, .6 + size / 220) * k;
  if (e > 0) {
    g.lineJoin = 'round';
    g.save(); g.translate(-ew * .45, ew * .55 * (o.up ? -1 : 1) * -1); g.lineWidth = ew * 1.5; g.strokeStyle = 'rgba(12,4,16,' + .42 * e + ')'; g.stroke(path); g.restore();
    g.save(); g.lineWidth = ew * 1.9; g.strokeStyle = rgba(o.core || '#fff0d2', .5 * e); g.translate(ew * .5, -ew * .5); g.stroke(path); g.restore();
  }
  var ov = o.edge === 0 ? [] : overcuts(polys, r, k);
  g.lineCap = 'round';
  ov.forEach(function (q) { g.strokeStyle = 'rgba(10,3,14,.6)'; g.lineWidth = 1.1 * k; g.beginPath(); g.moveTo(q[0], q[1]); g.lineTo(q[2], q[3]); g.stroke(); });
  g.restore(); g.restore();
  return { path: path, polys: polys, box: bx };
};
/* ink(d, o): an engraver's line, swelling in the middle */
Pen.prototype.ink = function (d, o) {
  o = o || {};
  var s = this.s, g = s.g, k = s.k, w = (o.w || 1.6) * this.scale();
  var polys = snip(d, this.m, s.r, { k: k, facet: 4, jit: o.jit === undefined ? .25 : o.jit });
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = rgba(o.c || '#1a0f1c', o.a === undefined ? .8 : o.a);
  if (o.atop !== false) g.globalCompositeOperation = 'source-atop';
  polys.forEach(function (q) {
    var p = q.p, n = p.length, L = [], R = [], i;
    if (n < 2) return;
    for (i = 0; i < n; i++) {
      var a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      var t = i / (n - 1), sw = o.even ? w / 2 : w / 2 * (.25 + .75 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))));
      L.push([p[i][0] - dy / l * sw, p[i][1] + dx / l * sw]); R.unshift([p[i][0] + dy / l * sw, p[i][1] - dx / l * sw]);
    }
    g.beginPath(); L.concat(R).forEach(function (v, j) { if (j) g.lineTo(v[0], v[1]); else g.moveTo(v[0], v[1]); }); g.closePath(); g.fill();
  });
  g.restore();
};
/* hatch(d, o): engraved shading inside a shape. a: angle, gap, w, fade: 'l','r','t','b' */
Pen.prototype.hatch = function (d, o) {
  o = o || {};
  var s = this.s, g = s.g, k = s.k, r = s.r, polys = snip(d, this.m, r, { k: k }), path = trace(polys), b = polys[0].box, sc = this.scale();
  var w = b[2] - b[0], h = b[3] - b[1], R = Math.hypot(w, h) / 2, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, gap = Math.max(2.6 * k, (o.gap || 5) * sc);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clip(path, 'evenodd'); g.globalCompositeOperation = 'source-atop';
  g.translate(cx, cy); g.rotate((o.a === undefined ? 60 : o.a) * Math.PI / 180); g.fillStyle = rgba(o.c || '#1a0f1c', o.k === undefined ? .5 : o.k);
  var from = o.from === undefined ? -1 : o.from, to = o.till === undefined ? 1 : o.till;
  for (var y = from * R; y < to * R; y += gap * (.85 + r() * .3)) {
    var t = (y / R - from) / (to - from), lw = Math.max(.5 * k, (o.w || 1.5) * sc * (o.fade === 'in' ? t : o.fade === 'out' ? 1 - t : 1));
    var x0 = -R * (.8 + r() * .4), x1 = R * (o.len === undefined ? 1 : o.len) * (.8 + r() * .4);
    g.beginPath(); g.moveTo(x0, y); g.quadraticCurveTo((x0 + x1) / 2, y - lw + (r() - .5) * k, x1, y); g.quadraticCurveTo((x0 + x1) / 2, y + lw * .4, x0, y); g.fill();
  }
  g.restore();
};
/* lit(d, o): a hole in the card with light behind it, drawn after the lighting so it stays bright */
Pen.prototype.lit = function (d, o) {
  o = o || {};
  var s = this.s, k = s.k, m = this.m, polys = snip(d, m, s.r, { k: k }), path = trace(polys), b = polys[0].box, self = this;
  s.late.push(function (g) {
    var cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, R = Math.hypot(b[2] - b[0], b[3] - b[1]) / 2, c = o.c || '#ffc46a', i = o.i === undefined ? 1 : o.i;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    if (o.halo !== 0) {
      var hr = R * (o.halo || 3); g.globalCompositeOperation = 'lighter';
      var h = g.createRadialGradient(cx, cy, R * .4, cx, cy, hr); h.addColorStop(0, rgba(c, .30 * i)); h.addColorStop(.4, rgba(c, .10 * i)); h.addColorStop(1, rgba(c, 0));
      if (!o.free) g.globalCompositeOperation = 'source-atop'; g.fillStyle = h; g.fillRect(cx - hr, cy - hr, hr * 2, hr * 2);
      g.globalCompositeOperation = 'source-over';
    }
    g.save(); g.clip(path, 'evenodd');
    var gr = g.createRadialGradient(cx + R * (o.ox || 0), cy + R * (o.oy === undefined ? .3 : o.oy), 0, cx, cy, R * 1.25);
    gr.addColorStop(0, mix(c, '#fff6dc', .72 * i)); gr.addColorStop(.45, c); gr.addColorStop(1, o.c2 || mix(c, '#b2401c', .75));
    g.fillStyle = gr; g.fillRect(b[0] - 2, b[1] - 2, b[2] - b[0] + 4, b[3] - b[1] + 4);
    if (i < 1) { g.fillStyle = 'rgba(30,8,14,' + (1 - i) * .8 + ')'; g.fillRect(b[0] - 2, b[1] - 2, b[2] - b[0] + 4, b[3] - b[1] + 4); }
    /* thickness of the card around the hole */
    var ew = Math.min(3.2, .8 + R / 26) * k; g.lineWidth = ew * 2; g.strokeStyle = 'rgba(70,16,10,.75)'; g.translate(-ew * .35, ew * .4); g.stroke(path);
    g.restore();
    if (o.bars) { g.setTransform(1, 0, 0, 1, 0, 0); o.bars.forEach(function (bar) { var bp = trace(snip(bar, m, s.r, { k: k, jit: 0 })); g.lineWidth = (o.bw || 2) * self.scale(); g.strokeStyle = o.bc || '#2a1016'; g.stroke(bp); }); }
    g.restore();
  });
};
/* bloom: light in the air */
Pen.prototype.bloom = function (x, y, r, c, a, over) {
  var m = this.m, k = this.scale(), cx = m[0] * x + m[2] * y + m[4], cy = m[1] * x + m[3] * y + m[5], R = r * k;
  this.s.late.push(function (g) {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = over ? 'lighter' : 'source-atop';
    var h = g.createRadialGradient(cx, cy, 0, cx, cy, R); h.addColorStop(0, rgba(c, a)); h.addColorStop(.3, rgba(c, a * .45)); h.addColorStop(1, rgba(c, 0));
    g.fillStyle = h; g.fillRect(cx - R, cy - R, R * 2, R * 2); g.restore();
  });
};
/* a brass paper-fastener: how a paper arm is joined to a paper body */
Pen.prototype.pin = function (x, y, r) {
  var s = this.s, g = s.g, m = this.m, k = this.scale(), cx = m[0] * x + m[2] * y + m[4], cy = m[1] * x + m[3] * y + m[5], R = (r || 3) * k;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = 'rgba(10,4,14,.5)'; g.beginPath(); g.arc(cx + R * .2, cy - R * .35, R * 1.12, 0, TAU); g.fill();
  var h = g.createRadialGradient(cx - R * .3, cy + R * .35, 0, cx, cy, R); h.addColorStop(0, '#fff0b8'); h.addColorStop(.4, '#d9a441'); h.addColorStop(1, '#7a4a17');
  g.fillStyle = h; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill(); g.restore();
};

/* ---------- path helpers ---------- */
var Path = {
  ellipse: function (x, y, a, b) {
    var k = .5523; b = b === undefined ? a : b;
    return 'M' + (x - a) + ' ' + y + ' C' + [x - a, y - b * k, x - a * k, y - b, x, y - b, x + a * k, y - b, x + a, y - b * k, x + a, y, x + a, y + b * k, x + a * k, y + b, x, y + b, x - a * k, y + b, x - a, y + b * k, x - a, y].join(' ') + ' Z';
  },
  rect: function (x, y, w, h) { return 'M' + x + ' ' + y + ' L' + (x + w) + ' ' + y + ' L' + (x + w) + ' ' + (y + h) + ' L' + x + ' ' + (y + h) + ' Z'; },
  poly: function (p, open) { return 'M' + p.map(function (q) { return q[0].toFixed(2) + ' ' + q[1].toFixed(2); }).join(' L') + (open ? '' : ' Z'); },
  star: function (x, y, R, q, rot, wob, r) {
    var p = []; for (var i = 0; i < 10; i++) { var a = (rot || -90) * Math.PI / 180 + i * Math.PI / 5, l = (i % 2 ? R * (q || .45) : R) * (r ? 1 + (r() - .5) * (wob || 0) : 1); p.push([x + Math.cos(a) * l, y + Math.sin(a) * l]); }
    return Path.poly(p);
  },
  /* one edge with a torn or notched profile, from (x0,y0) to (x1,y1) */
  ragged: function (r, x0, y0, x1, y1, amp, step) {
    var n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)), out = [], a = 0;
    for (var i = 0; i <= n; i++) { a = a * .72 + (r() - .5) * amp; out.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n + a + (r() - .5) * amp * .35]); }
    return out;
  }
};

root.Paper = { Sheet: Sheet, Pen: Pen, Path: Path, rng: rng, mix: mix, rgba: rgba, canvas: canvas, grain: grain, wash: wash, snip: snip, trace: trace, TAU: TAU };
})(window);
