// track/tracker.js: every code in view, from one picture to the next.
//
// The reader (finder.worker.js) says what a code is and roughly where, a few times a second. From then on each picture is
// enough: plan() says which patches of it to look at, track() lines each code up in its patch. A code that can't be seen
// is carried along with the picture for a moment, then let go.
import { apply, corners, fromCorners, inverse, jacobian, mul } from './homography.js';
import { agreement, createPattern, refine, scan, search } from './lock.js';
import { oneEuro, poseOf } from './pose.js';

export const CELL = 256;                 // each window reaches us as a square of this many pixels
export const MOST = 12;                  // codes followed at once
const HOLD = 0.7, FADE = 0.6;            // seconds a lost code stays, then seconds it takes to go
// The same where only the whole picture says where it went, in code widths of doubt. A row of machines looks alike one
// machine on: a step of more than half the way there, SAFE, is taken for a shorter one. PUSH is how much longer than the
// last a step can be, over seconds squared: a hand gets going at up to 15 m/s²
const TRUST = 0.25, DOUBT = 0.25, SAFE = 0.6, PUSH = 170;
const APART = 1.28;                      // widths: no two codes hang closer, for their paper
const LOCKED = 0.5, AGAIN = 0.65;        // how well a code must fit to stay locked, and to be locked again or place others
const SMEAR = 0.12;                      // of the way a code went since the last picture: a shutter open for about half of it
const MOVES = 90;                        // pictures a reading may be old
const ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function createTracker() {
  const tags = new Map();
  const known = new Map();                  // every machine's pattern, by text
  let W = 0, H_ = 0, frame = 0, sure = true, past = [];  // past: for each picture { by, at: where every locked code was }
  // the shelf stands as it did since picture `base`. Where every code was lost at once, `gap`, it may be another view or a
  // box was moved, until two codes are found standing to each other as before
  let base = 0, gap = 0;

  const picture = (f) => past[past.length - 1 - (frame - f)];
  /**
   * How the view went from picture `f` to this one, by the code that is in both and was nearest to (x, y) there. That is
   * exact, even if it was lost between, while nothing on the shelf is moved and no code hangs twice. One that fits badly
   * lies a little askew, which is much a few boxes away. `but` one, if asked.
   */
  function way(f, x, y, but) {
    const { at } = picture(frame);
    let best = null, least = Infinity;
    for (const [key, Q] of picture(f).at) if (key !== but && at.has(key) && tags.get(key)?.fit > AGAIN) { const [a, b] = apply(Q, 0, 0), d = Math.hypot(a - x, b - y); if (d < least) { least = d; best = mul(at.get(key), inverse(Q)); } }
    return best;
  }
  /** From picture `f` to this one by any code, else by what the whole picture did. */
  function since(f) {
    if (!picture(f)) return null;
    return way(f, W / 2, H_ / 2) || past.slice(past.length - (frame - f)).reduce((a, p) => mul(p.by, a), ONE);
  }
  /**
   * Where t hangs, by the codes seen now: { H, f }, from the last picture `f` before `from` that had it and one of them, not
   * step by step.
   */
  function seat(t, from = frame) {
    for (let f = from - 1; picture(f); f--) {
      const Q = picture(f).at.get(t.key), m = Q && way(f, ...apply(Q, 0, 0), t.key);
      if (m) return { H: one(mul(m, Q)), f };
    }
    return null;
  }
  const one = (H) => H.map((v) => v / H[8]);

  /** What the reader found in picture `at`: [{ text, corners, n, dark }]. */
  function found(list, at) {
    const by = since(at), then = picture(at);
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
      if (!t && tags.size < MOST) tags.set(f.text, { ...tag(f.text), rough: mul(by, h) });
      else if (t) { t.rough = mul(by, h); t.tries = 0; }
    }
  }
  const middle = (c) => apply(fromCorners(c), 0, 0);
  const near = (Q, x, y) => { const [a, b] = apply(Q, 0, 0), c = corners(Q); return Math.hypot(x - a, y - b) < 0.35 * Math.max(Math.hypot(c[0][0] - c[2][0], c[0][1] - c[2][1]), Math.hypot(c[1][0] - c[3][0], c[1][1] - c[3][1])); };

  /** A new picture, `by` from the last one: which patches of it to read, { x, y, side } in its pixels. */
  function plan(w, h, by, ok = true) {
    sure = ok;
    if (w !== W || h !== H_) { tags.clear(); past = []; base = gap = 0; W = w; H_ = h; }
    frame++;
    past.push({ by, at: new Map() });
    if (past.length > MOVES) past.shift();
    const out = [];
    for (const t of tags.values()) {
      if (t.rough) t.rough = mul(by, t.rough);
      // two guesses: with the picture, and on as it was going, or as the code beside it was
      const on = !t.rough && (t.was ? mul(t.H, inverse(t.was)) : beside(t));
      const at = (t.guess = t.rough ? [t.rough] : [mul(by, t.H), ...(on ? [mul(on, t.H)] : [])]);
      out.push((t.patch = patchOf(at.flatMap(corners))));
    }
    return out;
  }

  /**
   * The patches' pixels, in plan()'s order: `cell(i)` gives CELL×CELL grey levels; `more(patches)` gives another such for
   * places nobody planned for. `dt` in seconds.
   */
  function track(cell, dt, more) {
    const { by, at } = past[past.length - 1], all = [...tags.values()], before = new Map(all.map((t) => [t.key, t.H]));
    // looking for a lost code takes ten times as long as following one: three of them a picture, in turns
    const held = all.filter((t) => t.state === 'held' && !t.rough), turns = Math.ceil(held.length / 3), rests = (t) => turns > 1 && held.includes(t) && (held.indexOf(t) + frame) % turns !== 0;
    let followed = !all.some((t) => t.state === 'locked');
    all.forEach((t, i) => { if (tags.get(t.key) === t && !at.has(t.key) && !rests(t)) seek(t, t.patch, cell(i), t.guess); });
    if (!followed) { base = gap || base; gap = frame; }

    // One that isn't where it was going is where the others went. With none of them left, the whole view moved, or a hand is
    // before it: whichever of our codes hangs around there now says how far, by its name
    const lost = () => all.filter((t) => tags.get(t.key) === t && !at.has(t.key));
    if (more && lost().length) {
      if (!at.size) for (const t of lost().sort((a, b) => off(a) - off(b)).slice(0, 2)) if (around(t)) break;
      const next = lost().map((t) => ({ t, guess: seat(t)?.H })).filter((l) => l.guess), patches = next.map((l) => patchOf(corners(l.guess)));
      if (next.length) { const c = more(patches); next.forEach(({ t, guess }, i) => { if (!at.has(t.key)) seek(t, patches[i], c(i), [guess]); }); }
    }
    // do two of them stand to each other as they did before?
    if (gap && [...at.keys()].some((key) => { const t = tags.get(key), was = seat(t, gap); return was?.f >= base && Math.hypot(...shift(mul(was.H, inverse(t.H)), t.shown)) < 0.1; })) gap = 0;
    for (const t of lost()) {
      if (t.state !== 'new') carry(t);
      if (t.rough && ++t.tries > 6) t.rough = null;
      // gone, or in the place of another machine's code. One that only went dark is where the next look around starts
      if (t.state === 'new' ? !t.rough : t.lost > HOLD + FADE || [...at.values()].some((Q) => near(Q, ...apply(t.H, 0, 0)))) tags.delete(t.key);
    }

    /** Looks for t's code in a patch, near where it is guessed to be. Whatever code of ours is there is taken for what it is. */
    function seek(t, patch, data, guesses) {
      const { to, back, k, img } = window(patch, data), p = t.pattern, held = t.state !== 'locked', soft = Math.max(1, k);
      let best = { score: -1 };
      for (const g of guesses) { const h = mul(to, g), score = agreement(p, img, h); if (score > best.score) best = { H: h, score }; }
      // most pictures differ from the last by a fraction of a module: a round or two does. If that fits worse than the last
      // one did, it may have slipped between two modules: look around first, and keep what fits best
      const smear = (h) => { const c = apply(h, 0, 0), [u, v] = apply(to, ...apply(held ? mul(inverse(by), mul(back, h)) : t.H, 0, 0)); return [SMEAR * (c[0] - u), SMEAR * (c[1] - v)]; };
      let got = !held && best.score > 0.8 ? refine(p, img, best.H, { soft, smear: smear(best.H), near: true }) : null;
      if (!got || got.fit < Math.max(0.85, t.fit - 0.03) || got.score < best.score - 0.003) {
        best = search(p, img, best.H, held ? 4 : 2.5);
        let far = best.score > 0.25 ? refine(p, img, best.H, { soft, smear: smear(best.H) }) : null;
        if (far && held) far = refine(p, img, far.H, { soft, smear: smear(far.H), near: true }) || far;
        if (far && !(got?.fit > far.fit)) got = far;
      }
      // where the reader has just read this very code, less will do
      if (!(got?.fit > (held && !t.rough ? AGAIN : LOCKED))) return;
      const H = one(mul(back, got.H)), went = (A, B) => (B ? Math.hypot(...shift(mul(A, inverse(B)), t.shown)) : 0);
      // too blurred to say whose it is: still the one followed until now, if no other can have got here since the last picture
      const key = whose(t.key, img, got) || (!held && went(H, t.H) + went(t.H, t.was) + PUSH * dt * dt < APART ? t.key : '');
      if (!key || !sane(H, held || key !== t.key ? null : mul(by, t.H))) return;
      if (!held && key === t.key && (!t.rough || near(mul(by, t.H), ...apply(H, 0, 0)))) followed = true;
      lock(key, H, got.fit);
    }

    /** All around where t was, a code's width each way: first for what all our codes have in common, then for whose it is. */
    function around(t) {
      const from = t.rough || mul(by, t.H), patch = patchOf(corners(from), 2.5), { to, back, k, img } = window(patch, more([patch])(0)), n = t.pattern.n, spot = scan(common(n), img, mul(to, from));
      if (spot.score < 0.4) return false;
      let best = { score: 0.25 };
      for (const [key, p] of known) if (p.n === n) { const s = search(p, img, spot.H, 1); if (s.score > best.score) best = { ...s, key, p }; }
      const soft = Math.max(1, k), rough = best.p && refine(best.p, img, best.H, { soft }), got = rough && (refine(best.p, img, rough.H, { soft, near: true }) || rough);
      if (!(got?.fit > AGAIN) || whose(best.key, img, got) !== best.key) return false;
      const H = one(mul(back, got.H));
      if (sane(H)) lock(best.key, H, got.fit);
      return at.size > 0;
    }

    function lock(key, H, fit) {
      if (at.has(key)) return;
      let t = tags.get(key);
      if (!t) { if (tags.size >= MOST) return; tags.set(key, (t = tag(key))); all.push(t); }
      if (t.state !== 'locked') t.smooth = steady();
      Object.assign(t, { was: t.state === 'locked' ? before.get(key) : null, H, fit, state: 'locked', lost: 0, far: 0, rough: null });
      at.set(key, H);
      t.shown = t.smooth(poseOf(H, W, H_), dt);
    }

    /** With the others that are seen, or along with the whole picture, which is a guess. */
    function carry(t) {
      if (t.state === 'locked') t.last = t.was ? shift(mul(t.H, inverse(t.was)), t.shown) : [0, 0];
      const place = seat(t), m = place ? mul(place.H, inverse(t.H)) : by, s = t.shown, reach = PUSH * dt * dt;
      t.state = 'held'; t.was = null;
      t.lost += dt;
      t.H = one(mul(m, t.H));
      const [x, y] = apply(m, s.x, s.y), j = jacobian(m, s.x, s.y), up = [j[0] * s.up[0] + j[1] * s.up[1], j[2] * s.up[0] + j[3] * s.up[1]], z = Math.hypot(...up), went = shift(m, s), can = Math.max(Math.hypot(...went), Math.hypot(...t.last)) + reach;
      t.shown = { ...s, x, y, size: s.size * z, up: [up[0] / z, up[1] / z] };
      if (place?.f >= (gap || base)) t.far = 0;
      else {
        // others are seen and it isn't known how this one stands to them, or the hand can't have gone the way the picture says
        const lost = at.size || Math.hypot(went[0] - t.last[0], went[1] - t.last[1]) > reach + 0.15 || (!sure && can > SAFE);
        t.far += lost ? TRUST + DOUBT : sure ? 0.05 * Math.hypot(...went) + Math.max(0, can - SAFE) : TRUST + DOUBT / 2;
      }
      t.last = went;
    }
  }

  /** How far a movement takes something at s, in its own widths. */
  const shift = (m, s) => { const [x, y] = apply(m, s.x, s.y); return [(x - s.x) / s.size, (y - s.y) / s.size]; };
  const off = (t) => { const [x, y] = apply(t.rough || t.H, 0, 0); return Math.hypot(x - W / 2, y - H_ / 2); };
  const patchOf = (c, wide = 1) => {
    const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), d = Math.min(...ys), e = Math.max(...ys), side = Math.min(2 * Math.max(W, H_), Math.max(b - a, e - d) * 1.3 * wide + 32);
    return { x: (a + b - side) / 2, y: (d + e - side) / 2, side };
  };
  /** A patch as a picture of its own: the maps to it and back, and the part of it that lies in the camera's. */
  function window({ x, y, side }, data) {
    const k = CELL / side, to = [k, 0, -x * k - 0.5, 0, k, -y * k - 0.5, 0, 0, 1];
    return { k, to, back: inverse(to), img: { data, w: CELL, x0: Math.max(0, -x * k), y0: Math.max(0, -y * k), x1: Math.min(CELL - 1, (W - x) * k - 1), y1: Math.min(CELL - 1, (H_ - y) * k - 1) } };
  }

  /** How the nearest locked code moved in its last step: the wall behind them, which fills the picture, moves less. */
  function beside(t) {
    const [x, y] = apply(t.H, 0, 0);
    let best = null, least = Infinity;
    for (const o of tags.values()) if (o.was && o !== t) { const [a, b] = apply(o.was, 0, 0), d = Math.hypot(a - x, b - y); if (d < least) { least = d; best = o; } }
    return best && mul(best.H, inverse(best.was));
  }

  /**
   * Whose code hangs here, where `key`'s was found? Two machines' codes agree on up to nine squares in ten, so a place is
   * asked in every picture. The right one fits a quarter better than another; '' when none stands out.
   */
  function whose(key, img, got) {
    const { n } = known.get(key);
    let best = got.score, next = 0;
    for (const [k, p] of known) if (k !== key && p.n === n) { const v = agreement(p, img, got.H); if (v > best) { next = best; best = v; key = k; } else if (v > next) next = v; }
    return best > 1.1 * next ? key : '';
  }
  /** The squares all our codes of one size have alike: the three marks in the corners, at least. */
  let alike = { size: 0 };
  function common(n) {
    if (alike.size !== known.size || alike.n !== n) {
      const all = [...known.values()].filter((p) => p.n === n), probe = [], m = n + 2, [first] = all;
      for (let v = 1; v <= n; v++) for (let u = 1; u <= n; u++) { const i = v * m + u; if (all.every((p) => p.light[i] === first.light[i])) probe.push((u - 0.5 - first.half) / first.half, (v - 0.5 - first.half) / first.half, first.light[i] - 0.5); }
      alike = { size: known.size, n, half: first.half, probe: Float64Array.from(probe) };
    }
    return alike;
  }
  const tag = (key) => ({ key, pattern: known.get(key), H: null, was: null, rough: null, state: 'new', lost: 0, far: 0, last: [0, 0], fit: 0, tries: 0, shown: null, smooth: steady() });
  /** The codes there can be: { text, n, dark }. */
  const know = (list) => { for (const f of list) if (!known.has(f.text)) known.set(f.text, createPattern(f.n, f.dark)); };

  /** A lock can only be where a code can be: the right way round, and about as large as `at`, where it was going. */
  function sane(Q, at) {
    const c = corners(Q), area = c.reduce((s, p, i) => { const q = c[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    if (!(area > 300)) return false;
    for (let i = 0; i < 4; i++) { const [a, b, d] = [c[i], c[(i + 1) % 4], c[(i + 2) % 4]]; if ((b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) <= 0) return false; }
    if (!at) return true;
    const o = corners(at), was = o.reduce((s, p, i) => { const q = o[(i + 1) % 4]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    return area / was > 0.6 && area / was < 1.6;
  }

  return {
    found, plan, track, know,
    clear() { tags.clear(); past = []; base = gap = 0; },
    get frame() { return frame; },
    /** Is there a code that isn't seen now, its lamp still up or not? */
    get missing() { return [...tags.values()].some((t) => t.state !== 'locked'); },
    /** The codes to draw: { key, H, state, alpha, x, y, size, up, yaw, pitch, dist }. */
    list: () => [...tags.values()].filter((t) => t.shown && t.state !== 'new' && left(t) > 0).map((t) => ({ key: t.key, H: t.H, state: t.state, fit: t.fit, alpha: left(t), ...t.shown })),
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
