// How sure a difference is. No library and no random numbers, so the same answers always give the same verdict.
// tools/calibrate.ts tries these rules on made-up models whose true gap is known; the README has what it found.

const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;

/** Student's t cut-off from the normal one, `z`, for `df` spare samples (Cornish and Fisher's expansion). */
export const cutoff = (z: number, df: number) =>
  z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2) +
  (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * df ** 3);

/** 97.5%: strict enough that looking after each of three passes still calls a false winner less than 1 time in 20. */
const OVERALL = 2.2414;
/** 98.5%: strict enough that eight kinds side by side wrongly mark any of them less than 1 time in 20. */
const ONE_KIND = 2.4324;
/** 1 in 20 over the fourteen speeds the page compares. */
const SPEEDS = 2.9137;

/** A lead that could be this small, in right answers per 100, is no lead: the two lines on the level. */
export const LEVEL = 1;

export type Says = 'a' | 'b' | 'close';
/** Clear of the two lines on one side, or touching them. */
export const lead = (low: number, high: number): Says => (low > LEVEL ? 'b' : high < -LEVEL ? 'a' : 'close');
export interface Gap {
  /** Right answers per 100, b less a, and the range it may truly be in. */
  gap: number; low: number; high: number;
  tasks: number;
  says: Says;
}

/**
 * The gap over tasks both were asked. Each task counts once, as b's share of right answers less a's, however often each
 * was asked: repeats of one task aren't fresh evidence about other tasks. Two made-up tasks, one won by each side, keep
 * the range honest when the models agree on nearly everything (Bonett and Price's adjustment for paired proportions).
 */
export function gapOver(pairs: { a: boolean[]; b: boolean[] }[], o: { oneKind?: boolean } = {}): Gap | null {
  const d = pairs.filter((t) => t.a.length && t.b.length).map((t) => mean(t.b.map(Number)) - mean(t.a.map(Number)));
  if (!d.length) return null;
  const n = d.length + 2, mid = d.reduce((s, v) => s + v, 0) / n;
  const variance = (d.reduce((s, v) => s + v * v, 0) + 2 - n * mid * mid) / (n - 1);
  const half = cutoff(o.oneKind ? ONE_KIND : OVERALL, n - 1) * Math.sqrt(variance / n);
  const low = 100 * Math.max(-1, mid - half), high = 100 * Math.min(1, mid + half);
  return { gap: 100 * mean(d), low, high, tasks: d.length, says: lead(low, high) };
}

export type Quicker = 'a' | 'b' | 'same' | 'unsure';
/** A sample half as long again as its neighbours was held up by something else, and is left out. */
const HELD_UP = Math.log(1.5);
/** Under a tenth apart, nobody would notice. */
const NOTICED = Math.log(1.1);

function timed(x: number[]) {
  const logs = x.map(Math.log), middle = [...logs].sort((p, q) => p - q)[(logs.length - 1) >> 1]!;
  const kept = logs.filter((v) => v <= middle + HELD_UP), at = mean(kept);
  return {
    at, n: kept.length, squares: kept.reduce((s, v) => s + (v - at) ** 2, 0),
    // Up to a third may be held up. More than that isn't bad luck, it's a busy server.
    steady: kept.length > 1 && logs.length - kept.length <= logs.length / 3 && kept.every((v) => Math.abs(v - middle) <= HELD_UP),
  };
}
/** The usual time: the geometric mean without samples that were held up. Null with nothing timed. */
export const usual = (x: number[]) => (x.length ? Math.exp(timed(x).at) : null);

export interface Cell { a: number[]; b: number[] }
/** The cells both were timed in, and the noise they share: a few samples alone say little about it. */
function measured(cells: Cell[]) {
  const sides = cells.map((c) => (c.a.length && c.b.length ? { a: timed(c.a), b: timed(c.b) } : null));
  const all = sides.flatMap((s) => (s ? [s.a, s.b] : [])), df = all.reduce((t, x) => t + x.n - 1, 0);
  // Timers aren't perfect: two stand-ins that agree to the millisecond still get 1% of noise.
  return { sides, df, noise: Math.max(0.01, Math.sqrt(all.reduce((t, x) => t + x.squares, 0) / Math.max(1, df))) };
}
const judged = (apart: number, noticed: boolean, steady: boolean, spread: number, df: number): Quicker =>
  !steady || df < 2 ? 'unsure' : !noticed ? 'same' : Math.abs(apart) > cutoff(SPEEDS, df) * spread ? (apart > 0 ? 'b' : 'a') : 'unsure';

/** Who is quicker in each cell, from seconds per sample. `felt` is the least difference in seconds a person would feel. */
export function quicker(cells: Cell[], felt = 0): Quicker[] {
  const { sides, df, noise } = measured(cells);
  return sides.map((s) => {
    if (!s) return 'unsure';
    const d = s.a.at - s.b.at, noticed = Math.abs(d) >= NOTICED && Math.abs(Math.exp(s.a.at) - Math.exp(s.b.at)) >= felt;
    return judged(d, noticed, s.a.steady && s.b.steady, noise * Math.sqrt(1 / s.a.n + 1 / s.b.n), df);
  });
}
/** Over all the cells both were timed in, each counting the same, so that a length only one of them managed favours nobody. */
export function quickerOver(cells: Cell[]): { a: number | null; b: number | null; says: Quicker } {
  const { sides, df, noise } = measured(cells), both = sides.filter((s) => s !== null);
  if (!both.length) return { a: null, b: null, says: 'unsure' };
  const at = (w: 'a' | 'b') => mean(both.map((s) => s[w].at)), d = at('a') - at('b');
  const spread = (noise * Math.sqrt(both.reduce((t, s) => t + 1 / s.a.n + 1 / s.b.n, 0))) / both.length;
  return { a: Math.exp(at('a')), b: Math.exp(at('b')), says: judged(d, Math.abs(d) >= NOTICED, both.every((s) => s.a.steady && s.b.steady), spread, df) };
}

/** The chance of a split at least this lopsided if every pick were a coin toss. */
export function coinToss(wins: number, of: number): number {
  let term = 0.5 ** of, tail = 0;
  for (let i = 0; i <= Math.min(wins, of - wins); i++) { tail += term; term *= (of - i) / (i + 1); }
  return Math.min(1, 2 * tail);
}

/** The range a share of picks may truly be in (Wilson's 95%), in picks per 100. */
export function share(wins: number, of: number): { low: number; high: number } {
  if (!of) return { low: 0, high: 100 };
  const z = 1.96, p = wins / of, k = 1 + z * z / of, mid = (p + z * z / (2 * of)) / k;
  const half = (z / k) * Math.sqrt(p * (1 - p) / of + z * z / (4 * of * of));
  return { low: 100 * Math.max(0, mid - half), high: 100 * Math.min(1, mid + half) };
}
