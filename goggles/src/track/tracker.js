// track/tracker.js: every code in view, from one picture to the next.
//
// The reader (finder.worker.js) says what a code is and roughly where, a few times a second. From then on each picture is
// enough: plan() says which patches of it to look at, track() lines each code up in its patch. A code that can't be seen
// is carried along with the picture for a moment, then let go.
import { apply, corners, fromCorners, inverse, jacobian, mul } from './homography.js';
import { agreement, createPattern, refine, search } from './lock.js';
import { oneEuro, poseOf } from './pose.js';

export const CELL = 256;                 // each window reaches us as a square of this many pixels
export const MOST = 12;                  // codes followed at once
const HOLD = 0.7, FADE = 0.6;            // seconds a lost code stays, then seconds it takes to go
const TRUST = 1, DOUBT = 1.5;            // the same in its own widths, where only the whole picture says where it went
const LOCKED = 0.5, AGAIN = 0.65;        // how well a code must fit to stay locked, and to be locked again
const SMEAR = 0.12;                      // of the way a code went since the last picture: a shutter open for about half of it
const MOVES = 90;                        // pictures a reading may be old
const ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function createTracker() {
  const tags = new Map();
  const known = new Map();                  // every machine's pattern, by text
  let W = 0, H = 0, frame = 0, sure = true, past = [];  // past: for each picture { by, at: where every locked code was }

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
    list = list.filter((f) => fromCorners(f.corners));
    know(list);
    // machines' codes are nearly the same picture, so the reader has the last word on which one hangs where
    for (const f of list) for (const [key, Q] of then.at) if (key !== f.text && near(Q, ...middle(f.corners))) tags.delete(key);
    const stays = (t, f) => t?.state === 'locked' && then.at.has(t.key) && near(then.at.get(t.key), ...middle(f.corners));
    for (const f of list) {
      const h = fromCorners(f.corners), t = tags.get(f.text);
      // the same code may hang twice, on the front and on a side: the lamp stays where it stands
      if (!h || (t?.state === 'locked' && t.fit > 0.9) || list.some((o) => o.text === f.text && stays(t, o))) continue;
      if (!t && tags.size < MOST) tags.set(f.text, { key: f.text, pattern: known.get(f.text), H: null, was: null, rough: mul(by, h), state: 'new', lost: 0, far: 0, fit: 0, tries: 0, shown: null, smooth: steady() });
      else if (t) { t.rough = mul(by, h); t.tries = 0; }
    }
  }
  const middle = (c) => apply(fromCorners(c), 0, 0);
  const near = (Q, x, y) => { const [a, b] = apply(Q, 0, 0), c = corners(Q); return Math.hypot(x - a, y - b) < 0.35 * Math.max(Math.hypot(c[0][0] - c[2][0], c[0][1] - c[2][1]), Math.hypot(c[1][0] - c[3][0], c[1][1] - c[3][1])); };

  /** A new picture, `by` from the last one: which patches of it to read, { x, y, side } in its pixels. */
  function plan(w, h, by, ok = true) {
    sure = ok;
    if (w !== W || h !== H) { tags.clear(); past = []; W = w; H = h; }
    frame++;
    past.push({ by, at: new Map() });
    if (past.length > MOVES) past.shift();
    const out = [];
    for (const t of tags.values()) {
      if (t.rough) t.rough = mul(by, t.rough);
      // two guesses: with the picture, and on as it was going, or as the code beside it was
      const on = !t.rough && (t.was ? mul(t.H, inverse(t.was)) : beside(t));
      const at = (t.guess = t.rough ? [t.rough] : [mul(by, t.H), ...(on ? [mul(on, t.H)] : [])]);
      const c = at.flatMap(corners), xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), d = Math.min(...ys), e = Math.max(...ys);
      const side = Math.min(2 * Math.max(W, H), Math.max(b - a, e - d) * 1.3 + 32);
      out.push((t.patch = { x: (a + b - side) / 2, y: (d + e - side) / 2, side }));
    }
    return out;
  }

  /** The patches' pixels, in plan()'s order: `cell(i)` gives CELL×CELL grey levels. `dt` in seconds. */
  function track(cell, dt) {
    // looking for a lost code takes ten times as long as following one: three of them a picture, in turns
    const lost = [...tags.values()].filter((t) => t.state === 'held' && !t.rough), turns = Math.ceil(lost.length / 3);
    const { by, at } = past[past.length - 1];
    // the locked ones first: they say best where the others went. One that isn't where it was going is looked for again there
    const todo = [...tags.values()].map((t, i) => ({ t, i })).sort((a, b) => (b.t.state === 'locked') - (a.t.state === 'locked'));
    for (const { t, i, again } of todo) {
      const step = t.H && beside(t, at);
      if (again && step) t.guess = [mul(step, t.H)];
      const { x, y, side } = t.patch, k = CELL / side, to = [k, 0, -x * k - 0.5, 0, k, -y * k - 0.5, 0, 0, 1], back = inverse(to);
      const img = { data: cell(i), w: CELL, x0: Math.max(0, -x * k), y0: Math.max(0, -y * k), x1: Math.min(CELL - 1, (W - x) * k - 1), y1: Math.min(CELL - 1, (H - y) * k - 1) };
      const p = t.pattern, held = t.state !== 'locked';
      const rest = turns > 1 && lost.includes(t) && (lost.indexOf(t) + frame) % turns !== 0;
      let best = { score: -1 };
      if (!rest) for (const g of t.guess) { const h = mul(to, g), score = agreement(p, img, h); if (score > best.score) best = { H: h, score }; }
      // most pictures differ from the last by a fraction of a module: a round or two does. If that fits worse than the last
      // one did, it may have slipped between two modules: look around first, and keep what fits best
      const soft = Math.max(1, k), smear = (h) => { const c = apply(h, 0, 0), [u, v] = apply(to, ...apply(held ? mul(inverse(by), mul(back, h)) : t.H, 0, 0)); return [SMEAR * (c[0] - u), SMEAR * (c[1] - v)]; };
      let got = !held && best.score > 0.8 ? refine(p, img, best.H, { soft, smear: smear(best.H), near: true }) : null;
      if (!rest && (!got || got.fit < Math.max(0.85, t.fit - 0.03) || got.score < best.score - 0.003)) {
        best = search(p, img, best.H, held ? 4 : 2.5);
        let far = best.score > 0.25 ? refine(p, img, best.H, { soft, smear: smear(best.H) }) : null;
        if (far && held) far = refine(p, img, far.H, { soft, smear: smear(far.H), near: true }) || far;
        if (far && !(got?.fit > far.fit)) got = far;
      }
      if (got && got.fit > LOCKED && t.state !== 'new' && other(t, img, got, held)) { tags.delete(t.key); continue; }
      // where the reader has just read this very code, less will do
      const next = got && got.fit > (held && !t.rough ? AGAIN : LOCKED) ? mul(back, got.H) : null;
      if (next && sane(next, t, by)) {
        t.was = held ? null : t.H;
        t.H = next.map((v) => v / next[8]);
        t.state = 'locked'; t.lost = 0; t.far = 0; t.rough = null;
        t.fit = got.fit;
        at.set(t.key, t.H);
        t.shown = t.smooth(poseOf(t.H, W, H), dt);
      } else if (t.state === 'new') {
        if (++t.tries > 6) tags.delete(t.key);
      } else if (t.state === 'locked' && !again && !t.rough) {
        todo.push({ t, i, again: true });
      } else {
        if (t.state === 'locked') t.smooth = steady();
        t.state = 'held'; t.was = null;
        const m = step || by;
        t.lost += dt;
        t.H = mul(m, t.H).map((v) => v / mul(m, t.H)[8]);
        const s = t.shown, [a, b] = apply(m, s.x, s.y), j = jacobian(m, s.x, s.y), up = [j[0] * s.up[0] + j[1] * s.up[1], j[2] * s.up[0] + j[3] * s.up[1]], z = Math.hypot(...up);
        t.shown = { ...s, x: a, y: b, size: s.size * z, up: [up[0] / z, up[1] / z] };
        // the picture's own way is a guess, and the further the worse: a lamp left standing would stand on the next machine
        if (!step) t.far += sure ? Math.hypot(a - s.x, b - s.y) / s.size : TRUST;
        if (t.rough && ++t.tries > 6) t.rough = null;
        if (left(t) <= 0) tags.delete(t.key);
      }
    }
    // two codes in one place: the one that isn't seen there, or fits less well, is a mistake
    const on = [...tags.values()].filter((t) => t.state !== 'new');
    for (const a of on) for (const b of on) if (a !== b && b.state === 'locked' && (a.state === 'held' || a.fit < b.fit) && near(b.H, ...apply(a.H, 0, 0))) tags.delete(a.key);
  }

  /** How the nearest of the codes in `at` moved in its last step: the wall behind them, which fills the picture, moves less. */
  function beside(t, at = tags) {
    const [x, y] = apply(t.H, 0, 0);
    let best = null, least = 6 * t.shown.size;
    for (const o of tags.values()) if (at.has(o.key) && o.state === 'locked' && o.was && o !== t) { const [a, b] = apply(o.was, 0, 0), d = Math.hypot(a - x, b - y); if (d < least) { least = d; best = o; } }
    return best && mul(best.H, inverse(best.was));
  }

  /**
   * Is it another machine's code that hangs here? Two of them agree on up to nine squares in ten, so a place is asked which
   * one it is: by all of them when a code is found again, by one of them in turn in every picture after that.
   */
  const other = (t, img, got, all) => (all ? [...known] : [[...known][frame % known.size]]).some(([key, p]) => key !== t.key && p.n === t.pattern.n && agreement(p, img, got.H) > got.score + 0.03);
  /** The codes there can be: { text, n, dark }. */
  const know = (list) => { for (const f of list) if (!known.has(f.text)) known.set(f.text, createPattern(f.n, f.dark)); };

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
    found, plan, track, know,
    clear() { tags.clear(); past = []; },
    get frame() { return frame; },
    /** The codes to draw: { key, H, state, alpha, x, y, size, up, yaw, pitch, dist }. */
    list: () => [...tags.values()].filter((t) => t.shown && t.state !== 'new').map((t) => ({ key: t.key, H: t.H, state: t.state, fit: t.fit, alpha: left(t), ...t.shown })),
  };
}

/** How much is left of a lamp whose code isn't seen, from 1 to 0. */
const left = (t) => Math.max(0, Math.min(1, 1 - (t.lost - HOLD) / FADE, 1 - (t.far - TRUST) / DOUBT));

/**
 * Place, size and up are shown as they were measured: they are good to a tenth of a pixel, and any smoothing lags behind
 * the hand by more than that. The two angles are what a flat square tells least about, so those are steadied.
 */
function steady() {
  const yaw = oneEuro(0.8, 1, true), pitch = oneEuro(0.8, 1, true);
  return (p, dt) => ({ ...p, yaw: yaw(p.yaw, dt), pitch: pitch(p.pitch, dt) });
}
