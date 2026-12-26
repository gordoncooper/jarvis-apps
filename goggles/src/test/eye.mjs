// test/eye.mjs: what the page's shaders do, in Node: patches and a thumbnail out of a grey picture.
import { CELL, createTracker } from '../src/track/tracker.js';
import { drift, pyramid, STILL } from '../src/track/drift.js';

export function patch(l, W, H, { x, y, side }) {
  const o = new Uint8Array(CELL * CELL), k = side / CELL;
  for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    let v = 0;
    for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const fx = Math.min(W - 1.001, Math.max(0, x + (i + a) * k - 0.5)), fy = Math.min(H - 1.001, Math.max(0, y + (j + b) * k - 0.5)), p = fx | 0, q = fy | 0, u = fx - p, w = fy - q;
      v += (l[q * W + p] * (1 - u) + l[q * W + p + 1] * u) * (1 - w) + (l[(q + 1) * W + p] * (1 - u) + l[(q + 1) * W + p + 1] * u) * w;
    }
    o[j * CELL + i] = v / 4 + 0.5;
  }
  return o;
}

export function thumb(l, W, H, k = Math.max(W, H) > 1000 ? 20 : 8) {
  const w = W / k, h = H / k, data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 2; j < k; j += 5) for (let i = 2; i < k; i += 5) s += l[(y * k + j) * W + x * k + i]; data[y * w + x] = s / Math.ceil((k - 2) / 5) ** 2; }
  return { data, w, h, k };
}

/** Feeds grey pictures to a tracker as the page does. */
export function createEye() {
  const tracker = createTracker();
  let last = null, ms = 0, n = 0;
  return {
    tracker,
    see(l, W, H, dt) {
      const t = thumb(l, W, H), p = pyramid(t), t0 = performance.now(), d = last ? drift(last, p) : [1, 0, 0, 0, 1, 0, 0, 0, 1], k = t.k;
      last = p;
      // from thumbnail pixels to the picture's
      const by = [d[0], d[1], k * (d[2] + 0.5) - 0.5 * k * (d[0] + d[1]), d[3], d[4], k * (d[5] + 0.5) - 0.5 * k * (d[3] + d[4]), 0, 0, 1];
      const win = tracker.plan(W, H, by, d !== STILL), t1 = performance.now(), cells = win.map((w) => patch(l, W, H, w)), t2 = performance.now();
      tracker.track((i) => cells[i], dt, (ps) => { const c = ps.map((w) => patch(l, W, H, w)); return (i) => c[i]; });
      ms += performance.now() - t0 - (t2 - t1); n++;
      return tracker.list();
    },
    get ms() { return ms / n; },
  };
}
