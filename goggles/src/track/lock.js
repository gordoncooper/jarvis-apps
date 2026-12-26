// track/lock.js: finds a code's exact place in a picture, from a rough one.
//
// The reader gives four corners to the nearest pixel, and only when it can read the code. This lines up the code's whole
// pattern with the picture, so it is good to a few hundredths of a pixel, and it goes on working when the code is too
// small, too blurred or too slanted to read. It is least squares on brightness (Lucas and Kanade, with the template's own
// gradients): the picture is the pattern, blurred, times a contrast, plus a light that may slope.
import { apply, inverse, jacobian, mul } from './homography.js';

const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
const NP = 14;            // eight for the plane, six for the light

/** What is fixed about one code: its modules, and where to sample it. `dark` holds 1 for a black module. */
export function createPattern(n, dark) {
  const half = n / 2, light = new Float64Array((n + 2) * (n + 2)).fill(1);
  for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) if (dark[v * n + u]) light[(v + 1) * (n + 2) + u + 1] = 0;
  let mean = 0;
  for (let i = 0; i < n * n; i++) mean += dark[i];
  mean = 1 - mean / (n * n);
  // the middle of every other module, for the quick score
  const probe = [];
  for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) if ((u + v) % 2 === 0) probe.push((u + 0.5 - half) / half, (v + 0.5 - half) / half, (dark[v * n + u] ? 0 : 1) - mean);
  return { n, half, light, probe: Float64Array.from(probe), cache: [] };
}

/** The pattern as the lens blurs it, with its slopes, at the samples that say most about where it is. */
function template(p, su, sv) {
  const c = p.cache.find((t) => Math.abs(Math.log(t.su / su)) < 0.15 && Math.abs(Math.log(t.sv / sv)) < 0.15);
  if (c) return c;
  const m = p.n + 2, k = 2 * m, col = (s) => {
    const A = new Float64Array(k * m), D = new Float64Array(k * m), r = 1 / (Math.SQRT2 * s), g = 1 / (Math.sqrt(2 * Math.PI) * s);
    for (let i = 0; i < k; i++) for (let j = 0; j < m; j++) {
      const a = (i + 0.5) / 2 - j, b = a - 1;
      // what lies outside the white border is unknown: let it be white too
      const lo = j === 0 ? 1 : erf(a * r), hi = j === m - 1 ? -1 : erf(b * r);
      A[i * m + j] = 0.5 * (lo - hi);
      D[i * m + j] = (j === 0 ? 0 : g * Math.exp(-((a * r) ** 2))) - (j === m - 1 ? 0 : g * Math.exp(-((b * r) ** 2)));
    }
    return [A, D];
  };
  const [Au, Du] = col(su), [Av, Dv] = col(sv), tmp = (A) => {
    const o = new Float64Array(m * k);                                     // rows of modules × samples across
    for (let v = 0; v < m; v++) for (let i = 0; i < k; i++) { let s = 0; for (let j = 0; j < m; j++) s += A[i * m + j] * p.light[v * m + j]; o[v * k + i] = s; }
    return o;
  };
  const Lu = tmp(Au), Ldu = tmp(Du), T = new Float64Array(k * k), U = new Float64Array(k * k), V = new Float64Array(k * k);
  for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) {
    let t = 0, u = 0, w = 0;
    for (let j = 0; j < m; j++) { t += Av[y * m + j] * Lu[j * k + x]; u += Av[y * m + j] * Ldu[j * k + x]; w += Dv[y * m + j] * Lu[j * k + x]; }
    T[y * k + x] = t; U[y * k + x] = u; V[y * k + x] = w;
  }
  // the steepest samples hold the place, a spread of the rest the light
  const idx = Array.from({ length: k * k }, (_, i) => i), e = idx.map((i) => U[i] * U[i] + V[i] * V[i]);
  const steep = [...idx].sort((a, b) => e[b] - e[a]).slice(0, 520), rest = idx.filter((i) => i % 29 === 5), pick = [...new Set([...steep, ...rest])];
  const N = pick.length, J = new Float64Array(N * NP), xy = new Float64Array(N * 2), h = p.half;
  pick.forEach((i, s) => {
    const x = ((i % k) / 2 + 0.25 - 1 - h) / h, y = (Math.floor(i / k) / 2 + 0.25 - 1 - h) / h, gx = U[i] * h, gy = V[i] * h, o = s * NP, q = gx * x + gy * y;
    xy[s * 2] = x; xy[s * 2 + 1] = y;
    J.set([gx * x, gx * y, gx, gy * x, gy * y, gy, -x * q, -y * q, T[i], T[i] * x, T[i] * y, 1, x, y], o);
  });
  // how well the blurred pattern still agrees with the sharp one: no picture of it can do better
  let ss = 0, tt = 0, st = 0, sm = 0, tm = 0;
  for (let v = 0; v < p.n; v++) for (let u = 0; u < p.n; u++) { const o = (2 * v + 2) * k + 2 * u + 2, a = (T[o] + T[o + 1] + T[o + k] + T[o + k + 1]) / 4, b = p.light[(v + 1) * m + u + 1]; sm += a; tm += b; ss += a * a; tt += b * b; st += a * b; }
  const all = p.n * p.n, peak = (st - (sm * tm) / all) / Math.sqrt((ss - (sm * sm) / all) * (tt - (tm * tm) / all));
  const made = { su, sv, N, J, xy, peak };
  p.cache = [made, ...p.cache.slice(0, 3)];
  return made;
}

// a picture is { data, w } and the part of it that holds something, from (x0, y0) up to (x1, y1)
const sample = ({ data, w, x0, y0, x1, y1 }, x, y) => {
  if (!(x >= x0 && y >= y0 && x < x1 && y < y1)) return -1;
  const i = x | 0, j = y | 0, a = x - i, b = y - j, o = j * w + i;
  return (data[o] * (1 - a) + data[o + 1] * a) * (1 - b) + (data[o + w] * (1 - a) + data[o + w + 1] * a) * b;
};

/** How well the picture under H agrees with the pattern, from -1 to 1. A place one module off scores about 0. */
export function agreement(p, img, H, dx = 0, dy = 0) {
  const q = p.probe;
  let n = 0, s = 0, ss = 0, t = 0, tt = 0, st = 0;
  for (let i = 0; i < q.length; i += 3) {
    const w = H[6] * q[i] + H[7] * q[i + 1] + H[8], v = sample(img, (H[0] * q[i] + H[1] * q[i + 1] + H[2]) / w + dx, (H[3] * q[i] + H[4] * q[i + 1] + H[5]) / w + dy);
    if (v < 0) continue;
    n++; s += v; ss += v * v; t += q[i + 2]; tt += q[i + 2] ** 2; st += v * q[i + 2];
  }
  if (n < (q.length / 3) * 0.6) return 0;
  const vs = ss - (s * s) / n, vt = tt - (t * t) / n;
  // under four grey levels of contrast there is nothing to hold on to
  return vs < n * 16 ? 0 : (st - (s * t) / n) / Math.sqrt(vs * vt);
}

/** H moved to where the pattern agrees best, up to `reach` modules away. */
export function search(p, img, H, reach) {
  const [a, b, c, d] = jacobian(H).map((v) => v / p.half), step = 0.5;
  let best = { score: agreement(p, img, H), dx: 0, dy: 0 };
  if (best.score > 0.9) return { H, score: best.score };
  for (let v = -reach; v <= reach; v += step) for (let u = -reach; u <= reach; u += step) {
    const dx = a * u + b * v, dy = c * u + d * v, score = agreement(p, img, H, dx, dy);
    if (score > best.score) best = { score, dx, dy };
  }
  return { H: mul([1, 0, best.dx, 0, 1, best.dy, 0, 0, 1], H), score: best.score };
}

/** The same from further off: the place up to `reach` codes away that agrees best. Whole modules on half the probes first. */
export function scan(p, img, H, reach = 1.1) {
  const [a, b, c, d] = jacobian(H).map((v) => v / p.half), R = Math.round(reach * p.n), q = p.probe, m = Math.floor(q.length / 6), X = new Float64Array(m), Y = new Float64Array(m), T = new Float64Array(m), { data, w, x0, y0, x1, y1 } = img;
  let t = 0, tt = 0;
  for (let i = 0; i < m; i++) { const [x, y] = apply(H, q[i * 6], q[i * 6 + 1]); X[i] = x + 0.5; Y[i] = y + 0.5; T[i] = q[i * 6 + 2]; t += T[i]; tt += T[i] ** 2; }
  const best = [];
  for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
    const dx = a * u + b * v, dy = c * u + d * v;
    if (!(X[0] + dx > x0 && Y[0] + dy > y0 && X[m - 1] + dx < x1 && Y[m - 1] + dy < y1)) continue;
    let s = 0, ss = 0, st = 0, n = 0;
    for (let i = 0; i < m; i++) { const x = X[i] + dx, y = Y[i] + dy; if (!(x >= x0 && y >= y0 && x <= x1 && y <= y1)) continue; const g = data[(y | 0) * w + (x | 0)]; n++; s += g; ss += g * g; st += g * T[i]; }
    const vs = ss - (s * s) / n, score = n < m || vs < n * 60 ? 0 : (st - (s * t) / n) / Math.sqrt(vs * (tt - (t * t) / n));
    if (best.length < 6 || score > best[best.length - 1].score) {
      const near = best.findIndex((o) => Math.abs(o.u - u) < 3 && Math.abs(o.v - v) < 3);
      if (near >= 0) { if (best[near].score >= score) continue; best.splice(near, 1); }
      best.push({ score, u, v, dx, dy });
      best.sort((x, y) => y.score - x.score);
      if (best.length > 6) best.pop();
    }
  }
  return best.map((o) => search(p, img, mul([1, 0, o.dx, 0, 1, o.dy, 0, 0, 1], H), 1)).reduce((x, y) => (y.score > x.score ? y : x), { H, score: 0 });
}

/**
 * The exact place: H refined until it stops moving. `soft` is the picture's blur in its own pixels, `smear` what
 * the hand's movement adds to it; `near` says H is already within a third of a module, as from one frame to the next.
 * Returns { H, score, fit, noise } or null. fit is the score over the best such a blur allows; noise is how far the picture
 * is from the pattern, in parts of its contrast.
 */
export function refine(p, img, H0, { soft = 1, smear = [0, 0], near = false } = {}) {
  let H = H0, noise = 0.2, sol = null, last = null, most = 0;
  for (let round = near ? 1 : 0; round < 10; round++) {
    // a softer pattern first: it leads from half a module away, where the sharp one overshoots
    const [a, b, c, d] = jacobian(H).map((v) => v / p.half), least = round === 0 ? 0.6 : round === 1 ? 0.35 : 0.12;
    const det = a * d - b * c, along = Math.abs((d * smear[0] - b * smear[1]) / det), down = Math.abs((a * smear[1] - c * smear[0]) / det);
    const t = template(p, clamp(Math.hypot(soft / Math.hypot(a, c), along), least), clamp(Math.hypot(soft / Math.hypot(b, d), down), least));
    // a template made anew has other samples: judge them all again
    if (t !== last) { K.fill(1, 0, t.N); last = t; }
    A.fill(0); G.fill(0);
    const { J, xy, N } = t;
    let n = 0;
    for (let s = 0; s < N; s++) {
      const x = xy[s * 2], y = xy[s * 2 + 1], w = H[6] * x + H[7] * y + H[8], v = sample(img, (H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w), o = s * NP;
      I[s] = v;
      if (v < 0) continue;
      n++;
      if (K[s] === 0) continue;
      for (let i = 0; i < NP; i++) { const q = J[o + i] * K[s]; G[i] += q * v; for (let j = i; j < NP; j++) A[i * NP + j] += q * J[o + j]; }
    }
    if (n < N * 0.6) return null;
    sol = solve(A, G);
    if (!sol || !(sol[8] > 4)) return null;
    // what doesn't belong to the pattern (a finger, a glare) weighs nothing in the next round
    let e = 0;
    for (let s = 0; s < N; s++) { let r = I[s]; if (r < 0) { K[s] = 0; continue; } for (let i = 0; i < NP; i++) r -= J[s * NP + i] * sol[i]; I[s] = Math.abs(r); e += Math.min(I[s], sol[8] * 0.5); }
    noise = Math.max(0.02, (1.25 * e) / n / sol[8]);
    const cut = 4.7 * noise * sol[8];
    for (let s = 0; s < N; s++) if (I[s] >= 0) K[s] = I[s] >= cut ? 0 : (1 - (I[s] / cut) ** 2) ** 2;
    // off its place, or sharper than the picture, the pattern sees too little contrast: the most seen is nearest the truth
    most = Math.max(most, sol[8]);
    const q = sol.map((v) => v / most);
    let move = 0;
    for (let i = 0; i < 8; i++) move = Math.max(move, Math.abs(q[i]));
    // no more than a module at a time, or it can land on the neighbours
    const k = Math.min(1, 1.2 / p.half / move), step = inverse([1 + k * q[0], k * q[1], k * q[2], k * q[3], 1 + k * q[4], k * q[5], k * q[6], k * q[7], 1]);
    if (!step) return null;
    H = mul(H, step);
    H = H.map((v) => v / H[8]);
    if (round > 1 && move * p.half * Math.hypot(a, c) < 0.01) break;           // under a hundredth of a pixel
  }
  const score = agreement(p, img, H);
  return { H, score, fit: score / last.peak, noise };
}
const A = new Float64Array(NP * NP), G = new Float64Array(NP), I = new Float64Array(4096), K = new Float64Array(4096);
const clamp = (s, least) => Math.min(1.2, Math.max(least, s));

/** A·x = g for a symmetric A given by its upper half (Cholesky). */
function solve(A, g) {
  const n = g.length, L = new Float64Array(n * n), y = new Float64Array(n), x = new Array(n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[j * n + i] + (i === j ? 1e-9 : 0);
    for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
    if (i === j) { if (!(s > 1e-12)) return null; L[i * n + i] = Math.sqrt(s); } else L[i * n + j] = s / L[j * n + j];
  }
  for (let i = 0; i < n; i++) { let s = g[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  return x;
}
