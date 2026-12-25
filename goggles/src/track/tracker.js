// track/tracker.js: every code in view, from one picture to the next.
//
// The reader (finder.worker.js) says what a code is and roughly where, a few times a second. From then on each picture is
// enough: plan() says which patches of it to look at, track() lines each code up in its patch. A code that can't be seen
// is carried along with the picture for a moment, then let go.
import { apply, corners, fromCorners, inverse, mul } from './homography.js';
import { agreement, createPattern, refine, search } from './lock.js';
import { oneEuro, poseOf } from './pose.js';

export const CELL = 256;                 // each window reaches us as a square of this many pixels
export const MOST = 12;                  // codes followed at once
const HOLD = 0.7, FADE = 0.6;            // seconds a lost code stays, then seconds it takes to go
const LOCKED = 0.5, AGAIN = 0.65;        // how well a code must fit to stay locked, and to be locked again
const SMEAR = 0.12;                      // of the way a code went since the last picture: a shutter open for about half of it
const MOVES = 90;                        // pictures a reading may be old
const ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function createTracker() {
  const tags = new Map();
  let W = 0, H = 0, frame = 0, past = [];  // past: for each picture { by, at: where every locked code was }

  /** The way from picture `f` to this one: a code locked in both knows it exactly, else what the whole picture did. */
  function since(f) {
    const then = past[past.length - 1 - (frame - f)];
    if (!then) return null;
    for (const [key, Q] of then.at) { const t = tags.get(key); if (t?.state === 'locked') return mul(t.H, inverse(Q)); }
    return past.slice(past.length - (frame - f)).reduce((a, p) => mul(p.by, a), ONE);
  }

  /** What the reader found in picture `at`: [{ text, corners, n, dark }]. */
  function found(list, at) {
    const by = since(at), then = past[past.length - 1 - (frame - at)];
    if (!by) return;
    // machines' codes are nearly the same picture, so the reader has the last word on which one hangs where
    for (const f of list) for (const [key, Q] of then.at) if (key !== f.text && near(Q, ...middle(f.corners))) tags.delete(key);
    const stays = (t, f) => t?.state === 'locked' && then.at.has(t.key) && near(then.at.get(t.key), ...middle(f.corners));
    for (const f of list) {
      const h = fromCorners(f.corners), t = tags.get(f.text);
      // the same code may hang twice, on the front and on a side: the lamp stays where it stands
      if (!h || list.some((o) => o.text === f.text && stays(t, o))) continue;
      if (!t && tags.size < MOST) tags.set(f.text, { key: f.text, pattern: createPattern(f.n, f.dark), H: null, was: null, rough: mul(by, h), state: 'new', lost: 0, fit: 0, tries: 0, shown: null, smooth: steady() });
      else if (t && !t.rough) { t.rough = mul(by, h); t.tries = 0; }
    }
  }
  const middle = (c) => apply(fromCorners(c), 0, 0);
  const near = (Q, x, y) => { const [a, b] = apply(Q, 0, 0), c = corners(Q); return Math.hypot(x - a, y - b) < 0.35 * Math.max(Math.hypot(c[0][0] - c[2][0], c[0][1] - c[2][1]), Math.hypot(c[1][0] - c[3][0], c[1][1] - c[3][1])); };

  /** A new picture, `by` from the last one: which patches of it to read, { x, y, side } in its pixels. */
  function plan(w, h, by) {
    if (w !== W || h !== H) { tags.clear(); past = []; W = w; H = h; }
    frame++;
    past.push({ by, at: new Map() });
    if (past.length > MOVES) past.shift();
    const out = [];
    for (const t of tags.values()) {
      if (t.rough) t.rough = mul(by, t.rough);
      // two guesses: with the picture, and on as it was going
      const at = (t.guess = t.rough ? [t.rough] : t.was ? [mul(by, t.H), mul(mul(t.H, inverse(t.was)), t.H)] : [mul(by, t.H)]);
      const c = at.flatMap(corners), xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), d = Math.min(...ys), e = Math.max(...ys);
      const side = Math.min(2 * Math.max(W, H), Math.max(b - a, e - d) * 1.3 + 32);
      out.push((t.patch = { x: (a + b - side) / 2, y: (d + e - side) / 2, side }));
    }
    return out;
  }

  /** The patches' pixels, in plan()'s order: `cell(i)` gives CELL×CELL grey levels. `dt` in seconds. */
  function track(cell, dt) {
    let i = 0;
    for (const t of [...tags.values()]) {
      const { x, y, side } = t.patch, k = CELL / side, to = [k, 0, -x * k - 0.5, 0, k, -y * k - 0.5, 0, 0, 1], back = inverse(to);
      const img = { data: cell(i++), w: CELL, x0: Math.max(0, -x * k), y0: Math.max(0, -y * k), x1: Math.min(CELL - 1, (W - x) * k - 1), y1: Math.min(CELL - 1, (H - y) * k - 1) };
      const p = t.pattern, held = t.state !== 'locked';
      let best = { score: -1 };
      for (const g of t.guess) { const h = mul(to, g), score = agreement(p, img, h); if (score > best.score) best = { H: h, score }; }
      // most pictures differ from the last by a fraction of a module: a round or two does. If that fits worse than the last
      // one did, it may have slipped between two modules: look around first, and keep what fits best
      const from = t.state === 'new' ? null : apply(t.H, 0, 0), smear = (h) => { if (!from) return [0, 0]; const [u, v] = apply(h, 0, 0); return [SMEAR * (u - (from[0] - x) * k), SMEAR * (v - (from[1] - y) * k)]; }, soft = Math.max(1, k);
      let got = !held && best.score > 0.8 ? refine(p, img, best.H, { soft, smear: smear(best.H), near: true }) : null;
      if (!got || got.fit < Math.max(0.85, t.fit - 0.03)) {
        best = search(p, img, best.H, held ? 4 : 2.5);
        let far = best.score > 0.25 ? refine(p, img, best.H, { soft, smear: smear(best.H) }) : null;
        if (far && held) far = refine(p, img, far.H, { soft, smear: smear(far.H), near: true }) || far;
        if (far && !(got?.fit > far.fit)) got = far;
      }
      const next = got && got.fit > (held ? AGAIN : LOCKED) && !(held && other(t, img, got)) ? mul(back, got.H) : null;
      if (next && sane(next, t, past[past.length - 1].by)) {
        t.was = held ? null : t.H;
        t.H = next.map((v) => v / next[8]);
        t.state = 'locked'; t.lost = 0; t.rough = null;
        t.fit = got.fit;
        past[past.length - 1].at.set(t.key, t.H);
        t.shown = t.smooth(poseOf(t.H, W, H), dt);
      } else if (t.state === 'new') {
        if (++t.tries > 6) tags.delete(t.key);
      } else {
        if (t.state === 'locked') t.smooth = steady();
        t.state = 'held'; t.was = null;
        t.lost += dt;
        const m = past[past.length - 1].by;
        t.H = mul(m, t.H).map((v) => v / mul(m, t.H)[8]);
        const s = t.shown, [a, b] = apply(m, s.x, s.y), up = [m[0] * s.up[0] + m[1] * s.up[1], m[3] * s.up[0] + m[4] * s.up[1]], z = Math.hypot(...up);
        t.shown = { ...s, x: a, y: b, size: s.size * z, up: [up[0] / z, up[1] / z] };
        if (t.rough && ++t.tries > 6) t.rough = null;
        if (t.lost > HOLD + FADE) tags.delete(t.key);
      }
    }
    // two codes in one place: the one that fits less well is a mistake
    const on = [...tags.values()].filter((t) => t.state === 'locked');
    for (const a of on) for (const b of on) if (a !== b && a.fit < b.fit && near(b.H, ...apply(a.H, 0, 0))) tags.delete(a.key);
  }

  /** Does another code we know fit this place better? */
  const other = (t, img, got) => [...tags.values()].some((o) => o !== t && o.pattern.n === t.pattern.n && agreement(o.pattern, img, got.H) > got.score);

  /** A lock can only be where a code can be: the right way round, inside the picture, and near where it just was. */
  function sane(Q, t, by) {
    const c = corners(Q), area = c.reduce((s, p, i) => { const q = c[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    if (!(area > 300)) return false;
    for (let i = 0; i < 4; i++) { const [a, b, d] = [c[i], c[(i + 1) % 4], c[(i + 2) % 4]]; if ((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) <= 0) return false; }
    if (t.state !== 'locked') return true;
    const o = corners(mul(by, t.H)), was = o.reduce((s, p, i) => { const q = o[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    return area / was > 0.6 && area / was < 1.6;
  }

  return {
    found, plan, track,
    get frame() { return frame; },
    /** The codes to draw: { key, H, state, alpha, x, y, size, up, yaw, pitch, dist }. */
    list: () => [...tags.values()].filter((t) => t.shown && t.state !== 'new').map((t) => ({ key: t.key, H: t.H, state: t.state, fit: t.fit, alpha: t.lost <= HOLD ? 1 : Math.max(0, 1 - (t.lost - HOLD) / FADE), ...t.shown })),
  };
}

/**
 * Place, size and up are shown as they were measured: they are good to a tenth of a pixel, and any smoothing lags behind
 * the hand by more than that. The two angles are what a flat square tells least about, so those are steadied.
 */
function steady() {
  const yaw = oneEuro(0.8, 1, true), pitch = oneEuro(0.8, 1, true);
  return (p, dt) => ({ ...p, yaw: yaw(p.yaw, dt), pitch: pitch(p.pitch, dt) });
}
