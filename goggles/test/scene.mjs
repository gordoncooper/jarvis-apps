// test/scene.mjs: draws a shelf of machines with codes on them as a camera would see it, and says exactly where
// every code is. The ground truth the tracking is measured against, so it shares no code with src/.
//
// A right-handed world in metres: x right, y down, z away from the camera's start. A camera is {R, t, f}: a world
// point X is at R·X + t in front of the lens, f is the focal length in pixels.
import qrcode from '../src/vendor/qrcode-generator/qrcode.mjs';

export const rot = (yaw = 0, pitch = 0, roll = 0) => {
  const [a, b, c] = [yaw, pitch, roll].map((d) => (d * Math.PI) / 180);
  const Y = [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
  const X = [1, 0, 0, 0, Math.cos(b), -Math.sin(b), 0, Math.sin(b), Math.cos(b)];
  const Z = [Math.cos(c), -Math.sin(c), 0, Math.sin(c), Math.cos(c), 0, 0, 0, 1];
  return mul(Z, mul(X, Y));
};
export const mul = (A, B) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6]));
export const app = (R, v, t = [0, 0, 0]) => [0, 1, 2].map((r) => R[r * 3] * v[0] + R[r * 3 + 1] * v[1] + R[r * 3 + 2] * v[2] + t[r]);

/** The modules of a code, black = 1. */
export function modules(text) {
  const q = qrcode(0, 'L');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return { n, bits: Uint8Array.from({ length: n * n }, (_, i) => +q.isDark(Math.floor(i / n), i % n)) };
}

/** A camera that looks at `at` from `dist` metres, `yaw` degrees round it and `pitch` degrees above it. */
export function lookAt(at, { dist, yaw = 0, pitch = 0, roll = 0, f, off = [0, 0] }) {
  const R = rot(yaw, pitch, roll), p = app(R, at);
  return { R, t: [off[0] * dist - p[0], off[1] * dist - p[1], dist - p[2]], f };
}

export const project = (cam, W, H, X) => { const p = app(cam.R, X, cam.t); return [W / 2 + (cam.f * p[0]) / p[2], H / 2 + (cam.f * p[1]) / p[2], p[2]]; };

// ---- noise ----
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const GAUSS = (() => { const r = rng(7), a = new Float32Array(1 << 16); for (let i = 0; i < a.length; i++) a[i] = Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); return a; })();
const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };

// ---- surfaces: rectangles in the world, each with an RGB albedo for a point on it (0 to 1) ----
/** A code on paper, `size` metres across its modules, with four modules of white round it. */
export function tag(text, size, c, R = rot()) {
  const m = modules(text), q = m.n / 2 + 4, s = size / m.n;
  return {
    kind: 'tag', text, size, n: m.n, bits: m.bits, c, R, w: q * s, h: q * s, ss: 5,
    corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => app(R, [(x * size) / 2, (y * size) / 2, 0], c)),
    at(x, y) { const u = Math.floor(x / s + m.n / 2), v = Math.floor(y / s + m.n / 2); return u >= 0 && v >= 0 && u < m.n && v < m.n && m.bits[v * m.n + u] ? [0.045, 0.045, 0.05] : [0.86, 0.86, 0.84]; },
  };
}
export const plate = (c, w, h, at, R = rot(), ss = 1) => ({ kind: 'plate', c, R, w: w / 2, h: h / 2, ss, at });

/** A room: a wall, a shelf, and one machine for each name, side by side, each with its code on the front. */
export function room(names, { host = 'goggles.apps.home.lan', size = 0.12, gap = 0.27, url = (n) => `https://${host}/#node=${n}` } = {}) {
  const x0 = (-(names.length - 1) * gap) / 2;
  const wall = plate([0, 0, 0.35], 9, 6, (x, y) => { const g = 0.36 + 0.1 * smooth(x * 3, y * 3) + 0.05 * smooth(x * 40, y * 40); return [g * 1.02, g * 0.97, g * 0.88]; });
  const board = plate([0, 0.135, 0.02], 7, 0.03, (x, y) => { const g = 0.25 + 0.12 * smooth(x * 6, y * 160); return [g * 1.3, g * 0.85, g * 0.5]; });
  const posters = [-1.2, 1.35].map((x, i) => plate([x, -0.65, 0.33], 0.5, 0.7, (u, v) => { const k = smooth(u * 14 + i * 9, v * 14); return k > 0.55 ? [0.7, 0.25, 0.2] : k > 0.4 ? [0.15, 0.2, 0.4] : [0.8, 0.78, 0.7]; }));
  const boxes = names.map((_, i) => plate([x0 + i * gap, 0.02, 0.004], 0.2, 0.2, (x, y) => { const vent = y > 0.07 && Math.floor(x * 220) % 2 === 0; const g = vent ? 0.03 : 0.1 + 0.02 * smooth(x * 90, y * 90); return [g, g, g * 1.08]; }, rot(), 2));
  const tags = names.map((n, i) => ({ ...tag(url(n), size, [x0 + i * gap, 0.005, 0]), name: n }));
  return [wall, ...posters, board, ...boxes, ...tags];
}

/**
 * One frame. `poses` are the camera's poses while the shutter is open (one: no motion blur). Returns linear-light RGB
 * turned into what a phone's sensor and tone curve give, as {W, H, rgb: Uint8Array}.
 */
export function draw(surfaces, poses, { W, H, blur = 0.8, noise = 0.012, light = 1, slope = 0.25, seed = 1 }) {
  const far = surfaces.filter((s) => s.ss === 1), close = surfaces.filter((s) => s.ss > 1), back = new Float32Array(W * H * 3), one = new Float32Array(W * H * 3);
  // the far things are plain enough for one pose to do
  paint(back, far, poses[poses.length >> 1], W, H);
  let acc = one;
  if (poses.length === 1) { one.set(back); paint(one, close, poses[0], W, H); } else {
    acc = new Float32Array(W * H * 3);
    for (const cam of poses) { one.set(back); paint(one, close, cam, W, H); for (let i = 0; i < acc.length; i++) acc[i] += one[i] / poses.length; }
  }
  const im = blur > 0 ? gauss(acc, W, H, blur) : acc, out = new Uint8Array(W * H * 3);
  let g = Math.floor(rng(seed)() * 65536);
  for (let y = 0, e = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lamp = light * (1 + slope * ((x / W - 0.5) * 1.2 - (y / H - 0.5)));
    for (let c = 0; c < 3; c++, e++) {
      const v = Math.max(0, im[e] * lamp);
      // shot noise grows with the light, then the display curve
      const n = v + GAUSS[g = (g + 1 + (e & 1)) & 65535] * noise * Math.sqrt(v + 0.02);
      out[e] = CURVE[n <= 0 ? 0 : n >= 1 ? 4095 : (n * 4095) | 0];
    }
  }
  return { W, H, rgb: out };
}
const CURVE = Uint8Array.from({ length: 4096 }, (_, i) => 255 * Math.pow(i / 4095, 1 / 2.2) + 0.5);

/** Surfaces over `into`, the far ones first. */
function paint(into, surfaces, cam, W, H) {
  for (const { s } of surfaces.map((q) => ({ s: q, z: app(cam.R, q.c, cam.t)[2] })).sort((a, b) => (a.s.kind === 'tag') - (b.s.kind === 'tag') || b.z - a.z)) {
    const RR = mul(cam.R, s.R), o = app(cam.R, s.c, cam.t);
    // a picture point is M·(x, y, 1) for the surface's point (x, y); the inverse goes from pixel to surface
    const M = [RR[0], RR[1], o[0], RR[3], RR[4], o[1], RR[6], RR[7], o[2]], I = inv(M);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = false;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = app(M, [u * s.w, v * s.h, 1]);
      if (p[2] < 0.02) { behind = true; continue; }
      const px = W / 2 + (cam.f * p[0]) / p[2], py = H / 2 + (cam.f * p[1]) / p[2];
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    if (behind) { x0 = 0; y0 = 0; x1 = W; y1 = H; }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    const k = s.ss, w = 1 / (k * k);
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
      let r = 0, g = 0, b = 0, cover = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
        const dx = (px + (i + 0.5) / k - W / 2) / cam.f, dy = (py + (j + 0.5) / k - H / 2) / cam.f;
        const z = I[6] * dx + I[7] * dy + I[8], x = (I[0] * dx + I[1] * dy + I[2]) / z, y = (I[3] * dx + I[4] * dy + I[5]) / z;
        if (z <= 0 || x < -s.w || x > s.w || y < -s.h || y > s.h) continue;
        const c = s.at(x, y); r += c[0]; g += c[1]; b += c[2]; cover++;
      }
      if (!cover) continue;
      const e = (py * W + px) * 3, keep = 1 - cover * w;
      into[e] = into[e] * keep + r * w; into[e + 1] = into[e + 1] * keep + g * w; into[e + 2] = into[e + 2] * keep + b * w;
    }
  }
}
function inv(m) {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = 1 / (a * A + b * B + c * C);
  return [A * D, (c * h - b * i) * D, (b * f - c * e) * D, B * D, (a * i - c * g) * D, (c * d - a * f) * D, C * D, (b * g - a * h) * D, (a * e - b * d) * D];
}
function gauss(src, W, H, s) {
  const r = Math.ceil(s * 3), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * s * s))), sum = k.reduce((a, b) => a + b), t = new Float32Array(src.length), o = new Float32Array(src.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let j = -r; j <= r; j++) v += k[j + r] * src[(y * W + Math.min(W - 1, Math.max(0, x + j))) * 3 + c]; t[(y * W + x) * 3 + c] = v / sum; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let v = 0; for (let j = -r; j <= r; j++) v += k[j + r] * t[(Math.min(H - 1, Math.max(0, y + j)) * W + x) * 3 + c]; o[(y * W + x) * 3 + c] = v / sum; }
  return o;
}

export function luma({ W, H, rgb }) { const o = new Uint8Array(W * H); for (let i = 0; i < o.length; i++) o[i] = (rgb[i * 3] * 54 + rgb[i * 3 + 1] * 183 + rgb[i * 3 + 2] * 19) >> 8; return o; }

/** 4:2:0 planes of a frame, for a .y4m (BT.601, video range, as Chrome's file camera reads it). */
export function i420({ W, H, rgb }) {
  const Y = new Uint8Array(W * H), U = new Uint8Array((W / 2) * (H / 2)), V = new Uint8Array((W / 2) * (H / 2));
  for (let i = 0; i < W * H; i++) Y[i] = 16 + 0.257 * rgb[i * 3] + 0.504 * rgb[i * 3 + 1] + 0.098 * rgb[i * 3 + 2] + 0.5;
  for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++) {
    let r = 0, g = 0, b = 0;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const e = ((2 * y + j) * W + 2 * x + i) * 3; r += rgb[e]; g += rgb[e + 1]; b += rgb[e + 2]; }
    U[y * (W / 2) + x] = 128 + (-0.148 * r - 0.291 * g + 0.439 * b) / 4 + 0.5;
    V[y * (W / 2) + x] = 128 + (0.439 * r - 0.368 * g - 0.071 * b) / 4 + 0.5;
  }
  return [Y, U, V];
}
