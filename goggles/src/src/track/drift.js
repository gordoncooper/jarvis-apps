// track/drift.js: how the whole picture moved since the last one, from two thumbnails.
//
// It is what a phone's motion sensors would say, without asking for them (an iPhone wants a tap and a second prompt).
// It carries a code's last place along when the code can't be seen, and brings a reading that took a few frames up to date.
// A shift, a turn and a zoom, found by least squares from coarse to fine; brightness may change on the way.

const half = ({ data, w, h }) => {
  const W = w >> 1, H = h >> 1, o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; o[y * W + x] = (data[i] + data[i + 1] + data[i + w] + data[i + w + 1]) / 4; }
  return { data: o, w: W, h: H };
};

/** A thumbnail { data, w, h } and its halvings, finest first. */
export function pyramid(img) { const l1 = half(img), l2 = half(l1); return [img, l1, l2]; }

/** Returns the 3×3 map from `a`'s picture to `b`'s, in thumbnail pixels, or the identity when nothing holds. */
export function drift(a, b) {
  // shift x, y; turn; zoom, about the middle, in the finest pixels
  let p = [...far(a[a.length - 1], b[b.length - 1]).map((v) => v * 2 ** (a.length - 1)), 0, 0];
  for (let level = a.length - 1; level >= 0; level--) {
    const A = a[level], B = b[level], s = 1 << level, w = A.w, h = A.h, cx = (w - 1) / 2, cy = (h - 1) / 2, R = Math.max(cx, cy);
    let wild = 12;                                       // grey levels past which a difference is something else than movement
    for (let it = 0; it < 5; it++) {
      const M = new Float64Array(36), g = new Float64Array(6), c = 1 + p[3], sn = p[2], tx = p[0] / s, ty = p[1] / s;
      let n = 0, sum = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const u = x - cx, v = y - cy, X = cx + c * u - sn * v + tx, Y = cy + sn * u + c * v + ty;
        if (!(X >= 0 && Y >= 0 && X < w - 1 && Y < h - 1)) continue;
        const i = X | 0, j = Y | 0, fx = X - i, fy = Y - j, o = j * w + i, q = y * w + x;
        const I = (B.data[o] * (1 - fx) + B.data[o + 1] * fx) * (1 - fy) + (B.data[o + w] * (1 - fx) + B.data[o + w + 1] * fx) * fy;
        const gx = (A.data[q + 1] - A.data[q - 1]) / 2, gy = (A.data[q + w] - A.data[q - w]) / 2, r = I - A.data[q];
        const k = 1 / (1 + (r / wild) ** 2);          // what moves by itself counts for little
        const J = [gx, gy, (gy * u - gx * v) / R, (gx * u + gy * v) / R, A.data[q] / 128, 1];
        for (let m = 0; m < 6; m++) { g[m] += k * J[m] * r; for (let l = m; l < 6; l++) M[m * 6 + l] += k * J[m] * J[l]; }
        n++; sum += Math.min(40, Math.abs(r));
      }
      if (n < w * h * 0.25) return STILL;
      const d = solve6(M, g);
      if (!d) break;
      // b(x) looks like a(x - d): the template's own gradients, so the step is taken away from it
      p = [p[0] - d[0] * s, p[1] - d[1] * s, p[2] - d[2] / R, p[3] - d[3] / R];
      if (level === 0 && it) wild = Math.min(wild, 3 + (2 * sum) / n);
      if (Math.abs(d[0]) + Math.abs(d[1]) < 0.02) break;
    }
  }
  // a thing that comes or goes can lead it astray: then the picture is better explained by not having moved
  const ok = Math.abs(p[2]) < 0.2 && Math.abs(p[3]) < 0.12 && misfit(a[1], b[1], p) <= 1.1 * misfit(a[1], b[1], [0, 0, 0, 0]);
  return ok ? matrix(p, a[0].w, a[0].h, 1) : STILL;
}
/** What drift() gives when nothing holds: this very array. */
export const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function matrix(p, w, h, s) {
  const cx = (w - 1) / 2, cy = (h - 1) / 2, c = 1 + p[3], sn = p[2];
  return [c, -sn, cx + p[0] / s - c * cx + sn * cy, sn, c, cy + p[1] / s - sn * cx - c * cy, 0, 0, 1];
}

/** The whole step of the coarsest picture that fits best, for the least squares don't find their way from much further than one. */
function far(a, b) {
  const R = Math.round(a.w * 0.3), all = (q) => q.data.reduce((x, y) => x + y, 0), light = all(a) / (all(b) || 1);
  let best = [0, 0], least = Infinity;
  for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
    let sum = 0, n = 0;
    for (let y = Math.max(0, -v); y < Math.min(a.h, a.h - v); y++) for (let x = Math.max(0, -u); x < Math.min(a.w, a.w - u); x++) { sum += Math.min(20, Math.abs(light * b.data[(y + v) * a.w + x + u] - a.data[y * a.w + x])); n++; }
    const e = sum / n + 0.02 * Math.hypot(u, v);           // machines in a row look alike: the shorter way, then
    if (e < least) { least = e; best = [u, v]; }
  }
  return best;
}

/** How far apart the two are when `a` is moved by p; one wild pixel counts for no more than twelve grey levels. */
function misfit(a, b, p) {
  const m = matrix(p, a.w, a.h, 2);
  let sum = 0, n = 0;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    const X = m[0] * x + m[1] * y + m[2], Y = m[3] * x + m[4] * y + m[5], i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, o = j * a.w + i;
    if (i < 0 || j < 0 || i >= a.w - 1 || j >= a.h - 1) continue;
    sum += Math.min(12, Math.abs((b.data[o] * (1 - u) + b.data[o + 1] * u) * (1 - v) + (b.data[o + a.w] * (1 - u) + b.data[o + a.w + 1] * u) * v - a.data[y * a.w + x])); n++;
  }
  return n > a.w * a.h * 0.3 ? sum / n : Infinity;
}

function solve6(M, g) {
  const n = 6, A = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => M[Math.min(i, j) * n + Math.max(i, j)] + (i === j ? 1e-3 : 0)), g[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-9) return null;
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const k = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= k * A[i][c]; }
  }
  return A.map((r, i) => r[n] / r[i]);
}
