// track/reader.js: reads the codes in a whole picture. Runs in finder.worker.js, and in Node for the tests.
//
// zxing reads a code whose modules are about 2.5 pixels wide, or 3 to 4 when it is turned away; across a room they are
// smaller than that. And it doesn't take a code seen from far above or from the side for one. So after the whole picture,
// the few places that look like a code are read again: larger and sharpened, then also stretched one way and the other,
// which undoes the slant.
import { readBarcodes } from '../vendor/zxing-wasm/reader/index.js';
import { codeOf } from '../ui/codes.js';

const OPTIONS = { formats: ['QRCode'], tryRotate: false, tryInvert: false, tryDownscale: false, tryHarder: true, maxNumberOfSymbols: 16 };
const TILE = 16, AT_ONCE = 4;

/** zxing takes RGBA. Grey levels in, the same grey three times out. */
function rgba(grey) {
  const px = new Uint32Array(grey.length);
  for (let i = 0; i < px.length; i++) px[i] = 0xff000000 | (grey[i] * 0x010101);
  return new Uint8ClampedArray(px.buffer);
}

async function read(grey, w, h, toPicture) {
  const got = await readBarcodes({ data: rgba(grey), width: w, height: h }, OPTIONS);
  return got.filter((r) => r.isValid && !r.isMirrored && r.symbol?.width === r.symbol?.height && r.symbol.width >= 21).map((r) => {
    const p = r.position, n = r.symbol.width;
    return { text: r.text, n, dark: exact(r.text, n, Uint8Array.from(r.symbol.data, (v) => +(v < 128))), corners: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft].map((c) => toPicture(c.x, c.y)) };
  });
}

/** A small code is read with a few squares wrong, which the reader mends. /tags makes them all, so make it again: that one is exact. */
function exact(text, n, dark) {
  const c = codeOf(text);
  let off = 0;
  if (c.n === n) for (let i = 0; i < dark.length; i++) off += c.dark[i] ^ dark[i];
  return c.n === n && off < dark.length * 0.12 ? c.dark : dark;
}

/** Where fine black and white detail crosses in both directions, as a small code does: squares { x, y, side }, busiest first. */
export function busyPlaces(grey, w, h, max = 4) {
  const W = Math.floor(w / TILE), H = Math.floor(h / TILE), e = new Float32Array(W * H);
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    let gx = 0, gy = 0;
    for (let y = ty * TILE + 1; y < (ty + 1) * TILE - 1; y += 2) for (let x = tx * TILE + 1, i = y * w + x; x < (tx + 1) * TILE - 1; x += 2, i += 2) { gx += Math.abs(grey[i + 1] - grey[i - 1]); gy += Math.abs(grey[i + w] - grey[i - w]); }
    e[ty * W + tx] = Math.min(gx, gy) / ((TILE / 2 - 1) ** 2);
  }
  // it starts where there is much of it, and takes in what joins on with half as much
  const top = Math.max(12, 0.35 * e.reduce((a, b) => Math.max(a, b), 0)), seen = new Uint8Array(W * H), out = [];
  for (let s = 0; s < e.length; s++) {
    if (seen[s] || e[s] < top) continue;
    let x0 = W, x1 = 0, y0 = H, y1 = 0, sum = 0;
    const todo = [s];
    seen[s] = 1;
    while (todo.length) {
      const i = todo.pop(), x = i % W, y = (i / W) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sum += e[i];
      for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (a >= 0 && b >= 0 && a < W && b < H && !seen[b * W + a] && e[b * W + a] >= top / 2) { seen[b * W + a] = 1; todo.push(b * W + a); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    // a small code is a handful of tiles, about as wide as high
    if (Math.max(bw, bh) > 18 || Math.max(bw, bh) < 2 || Math.max(bw, bh) > 4 * Math.min(bw, bh)) continue;
    const side = Math.max(bw, bh) * TILE + 2.5 * TILE;
    out.push({ x: ((x0 + x1 + 1) * TILE - side) / 2, y: ((y0 + y1 + 1) * TILE - side) / 2, side, sum });
  }
  return out.sort((a, b) => b.sum - a.sum).slice(0, max);
}

/** A square of the picture, kx times as wide and ky as high, its edges brought back: minus its blur, then a cubic between pixels. */
export function enlarge(grey, w, h, { x, y, side }, kx, ky) {
  const X = Math.max(0, Math.round(x)), Y = Math.max(0, Math.round(y)), sw = Math.min(w - X, Math.round(side)), sh = Math.min(h - Y, Math.round(side));
  const G = [0.054, 0.242, 0.4, 0.242, 0.054], AMOUNT = 4, a = new Float32Array(sw * sh), s = new Float32Array(sw * sh), at = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { let v = 0; for (let q = -2; q < 3; q++) v += G[q + 2] * grey[(Y + j) * w + X + at(i + q, sw)]; a[j * sw + i] = v; }
  for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) { let v = 0; for (let q = -2; q < 3; q++) v += G[q + 2] * a[at(j + q, sh) * sw + i]; const o = grey[(Y + j) * w + X + i]; s[j * sw + i] = o + AMOUNT * (o - v); }
  const between = (k) => Array.from({ length: k }, (_, i) => { const p = (i + 0.5) / k - 0.5, f = p - Math.floor(p); return { o: Math.floor(p), w: [-1, 0, 1, 2].map((q) => { const t = Math.abs(f - q); return t < 1 ? 1.5 * t ** 3 - 2.5 * t * t + 1 : t < 2 ? -0.5 * t ** 3 + 2.5 * t * t - 4 * t + 2 : 0; }) }; });
  const c = between(kx), d = between(ky), bw = sw * kx, bh = sh * ky, t = new Float32Array(bw * sh), out = new Uint8ClampedArray(bw * bh);
  for (let j = 0; j < sh; j++) for (let i = 0; i < bw; i++) { const { o, w: W } = c[i % kx], b = ((i / kx) | 0) + o; let v = 0; for (let q = 0; q < 4; q++) v += W[q] * s[j * sw + at(b + q - 1, sw)]; t[j * bw + i] = v; }
  for (let j = 0; j < bh; j++) { const { o, w: W } = d[j % ky], b = ((j / ky) | 0) + o, r = [0, 1, 2, 3].map((q) => at(b + q - 1, sh) * bw); for (let i = 0; i < bw; i++) out[j * bw + i] = W[0] * t[r[0] + i] + W[1] * t[r[1] + i] + W[2] * t[r[2] + i] + W[3] * t[r[3] + i]; }
  return { grey: out, w: bw, h: bh, x: X, y: Y };
}

/** Every code in the picture: [{ text, n, dark, corners }]. `known` are middles of codes already followed: { x, y, r }. */
export async function readCodes(grey, w, h, known = [], turn = 0) {
  const out = await read(grey, w, h, (x, y) => [x, y]);
  const have = [...known, ...out.map((f) => ({ x: (f.corners[0][0] + f.corners[2][0]) / 2, y: (f.corners[0][1] + f.corners[2][1]) / 2, r: Math.hypot(f.corners[0][0] - f.corners[2][0], f.corners[0][1] - f.corners[2][1]) / 2 }))];
  const places = busyPlaces(grey, w, h, Infinity).filter((q) => !have.some((o) => Math.hypot(q.x + q.side / 2 - o.x, q.y + q.side / 2 - o.y) < Math.max(o.r, q.side / 3)));
  // books and vents are busier than a small code: each reading takes the next four
  const first = places.length > AT_ONCE ? (turn * AT_ONCE) % places.length : 0;
  for (const p of [...places, ...places].slice(first, first + Math.min(AT_ONCE, places.length))) {
    for (const [kx, ky] of [[3, 3], [2, 3], [3, 2]]) {
      const b = enlarge(grey, w, h, p, kx, ky), got = await read(b.grey, b.w, b.h, (x, y) => [b.x + x / kx, b.y + y / ky]);
      for (const f of got) if (!out.some((o) => o.text === f.text)) out.push(f);
      if (got.length) break;
    }
  }
  return out;
}
