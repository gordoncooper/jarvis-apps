/* qr.js: a QR code, as rows of true and false. Bytes only, error level M, sizes 1 to 6 (up to 106
   letters), which is any address a table can have.   QR.encode('https://game-night.apps.home.lan/BCDF')     */
(function (root) {
'use strict';
/* per size: codewords in all, check words per block, and the blocks' data lengths */
var SIZES = [null, [26, 10, [16]], [44, 16, [28]], [70, 26, [44]], [100, 18, [32, 32]], [134, 24, [43, 43]], [172, 16, [27, 27, 27, 27]]];
var EXP = [], LOG = [];
(function () { for (var i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
function times(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }

function checks(data, n) {
  var gen = [1], rest = [], i, j;
  for (i = 0; i < n; i++) { var next = []; for (j = 0; j <= gen.length; j++) next[j] = (gen[j] || 0) ^ times(gen[j - 1] || 0, EXP[i]); gen = next; }
  for (i = 0; i < n; i++) rest.push(0);
  data.forEach(function (d) { var f = d ^ rest.shift(); rest.push(0); for (j = 0; j < n; j++) rest[j] ^= times(gen[j + 1], f); });
  return rest;
}
function bytes(text) { var s = unescape(encodeURIComponent(text)), out = []; for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); return out; }

function words(text) {
  var b = bytes(text), v, size, room, bits = [], data = [], i;
  function put(n, len) { for (var k = len - 1; k >= 0; k--) bits.push(n >> k & 1); }
  for (v = 1; v <= 6; v++) { size = SIZES[v]; room = size[2].reduce(function (a, c) { return a + c; }, 0); if (b.length + 2 <= room) break; }
  if (v > 6) throw new Error('too long for a QR code this size');
  put(4, 4); put(b.length, 8); b.forEach(function (x) { put(x, 8); });
  for (i = 0; i < 4 && bits.length < room * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  for (i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);
  var blocks = [], at = 0; size[2].forEach(function (n) { var d = data.slice(at, at + n); at += n; blocks.push([d, checks(d, size[1])]); });
  var out = [], most = Math.max.apply(null, size[2]);
  for (i = 0; i < most; i++) blocks.forEach(function (q) { if (i < q[0].length) out.push(q[0][i]); });
  for (i = 0; i < size[1]; i++) blocks.forEach(function (q) { out.push(q[1][i]); });
  return { v: v, words: out };
}

var MASKS = [
  function (r, c) { return (r + c) % 2 === 0; }, function (r) { return r % 2 === 0; }, function (r, c) { return c % 3 === 0; }, function (r, c) { return (r + c) % 3 === 0; },
  function (r, c) { return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; }, function (r, c) { return r * c % 2 + r * c % 3 === 0; },
  function (r, c) { return (r * c % 2 + r * c % 3) % 2 === 0; }, function (r, c) { return ((r + c) % 2 + r * c % 3) % 2 === 0; }
];
function draw(v, list, mask) {
  var n = 17 + 4 * v, m = [], fixed = [], r, c, i;
  for (r = 0; r < n; r++) { m.push([]); fixed.push([]); for (c = 0; c < n; c++) { m[r].push(false); fixed[r].push(false); } }
  function set(y, x, on) { if (y < 0 || x < 0 || y >= n || x >= n) return; m[y][x] = !!on; fixed[y][x] = true; }
  /* the three eyes, the timing lines, the small eye */
  [[0, 0], [0, n - 7], [n - 7, 0]].forEach(function (p) { for (var y = -1; y < 8; y++) for (var x = -1; x < 8; x++) { var d = Math.max(Math.abs(y - 3), Math.abs(x - 3)); set(p[0] + y, p[1] + x, d !== 2 && d < 4); } });
  for (i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  if (v > 1) for (r = -2; r < 3; r++) for (c = -2; c < 3; c++) set(n - 7 + r, n - 7 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  /* which mask, and that this is level M (00), with its own check bits */
  var f = mask << 10; for (i = 14; i >= 10; i--) if (f >> i & 1) f ^= 0x537 << (i - 10); f = ((mask << 10) | f) ^ 0x5412;
  for (i = 0; i < 15; i++) {
    var on = f >> i & 1;
    if (i < 6) set(i, 8, on); else if (i < 8) set(i + 1, 8, on); else if (i === 8) set(8, 7, on); else set(8, 14 - i, on);
    if (i < 8) set(8, n - 1 - i, on); else set(n - 15 + i, 8, on);
  }
  set(n - 8, 8, true);
  /* the words, up and down in pairs of columns from the right */
  var k = 0, up = true;
  for (c = n - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (i = 0; i < n; i++) { r = up ? n - 1 - i : i; for (var j = 0; j < 2; j++) if (!fixed[r][c - j]) { var bit = k < list.length * 8 && list[k >> 3] >> (7 - (k & 7)) & 1; k++; m[r][c - j] = !!bit !== MASKS[mask](r, c - j); } }
    up = !up;
  }
  return m;
}
/* how hard a pattern is to read: long runs, blocks, false eyes, too much of one colour */
function penalty(m) {
  var n = m.length, p = 0, dark = 0, r, c;
  function line(get) { var run = 0, was = null, bits = ''; for (var i = 0; i < n; i++) { var b = get(i); bits += b ? 1 : 0; if (b === was) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { was = b; run = 1; } } for (var at = 0; at <= n - 11; at++) { var s = bits.substr(at, 11); if (s === '10111010000' || s === '00001011101') p += 40; } }
  for (r = 0; r < n; r++) { line(function (i) { return m[r][i]; }); line(function (i) { return m[i][r]; }); for (c = 0; c < n; c++) { if (m[r][c]) dark++; if (r < n - 1 && c < n - 1 && m[r][c] === m[r + 1][c] && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c + 1]) p += 3; } }
  return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}
function encode(text) {
  var w = words(text), best = null, least = Infinity;
  for (var i = 0; i < 8; i++) { var m = draw(w.v, w.words, i), p = penalty(m); if (p < least) { least = p; best = m; } }
  return best;
}
root.QR = { encode: encode };
if (typeof module !== 'undefined') module.exports = root.QR;
})(typeof window === 'undefined' ? {} : window);
