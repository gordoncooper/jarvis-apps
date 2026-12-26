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

/** More right answers in 100 than this are too many to give up unsaid. */
const DEAR = 10;
/** Who may well be better although nobody can call it: ahead, and perhaps by more than DEAR. Speed doesn't decide against them. */
export const mayBeBetter = (g: Gap): 'a' | 'b' | null => (g.gap > LEVEL && g.high > DEAR ? 'b' : g.gap < -LEVEL && g.low < -DEAR ? 'a' : null);

export type Quicker = 'a' | 'b' | 'same' | 'unsure';
/** A sample half as long again as its neighbours was held up by something else, and is left out, unless they all vary like that. */
const HELD_UP = Math.log(1.5);
/** Samples that vary by nature, as thinking does, have to speak for themselves. Fewer than this say too little. */
const VARIED = 4;
/** Under a tenth apart, nobody would notice. */
const NOTICED = Math.log(1.1);

function timed(x: number[], varied = false) {
  const logs = x.map(Math.log), middle = [...logs].sort((p, q) => p - q)[(logs.length - 1) >> 1]!;
  const quick = logs.filter((v) => v <= middle + HELD_UP), held = logs.filter((v) => v > middle + HELD_UP), usual = spread(quick);
  // One held up stands well clear of the rest, and up to a third may be. Otherwise it varies by nature, or its server is busy.
  const steady = !varied && quick.length > 1 && held.length <= logs.length / 3 && quick.every((v) => v >= middle - HELD_UP) &&
    held.every((v) => v > usual.at + 4 * Math.sqrt(usual.squares / (quick.length - 1)));
  return { ...(steady ? usual : spread(logs)), steady };
}
const spread = (x: number[]) => { const at = mean(x); return { at, n: x.length, squares: x.reduce((s, v) => s + (v - at) ** 2, 0) }; };
type Timed = ReturnType<typeof timed>;
/** The usual time: the geometric mean, without samples that were held up. Null with nothing timed. */
export const usual = (x: number[]) => (x.length ? Math.exp(timed(x).at) : null);

export interface Cell { a: number[]; b: number[] }
/** The cells both were timed in, and the noise that the steady ones share: a few samples alone say little about it. */
function measured(cells: Cell[]) {
  const both = cells.map((c) => (c.a.length && c.b.length ? c : null)), varies = both.map((c) => !!c && !(timed(c.a).steady && timed(c.b).steady));
  // Both sides are read the same way, or leaving out one side's slow samples would favour it. And six samples of
  // something that varies can look steady by luck: if two cells vary, all of them do.
  const all = varies.filter(Boolean).length > 1, sides = both.map((c, i) => c && { a: timed(c.a, all || varies[i]), b: timed(c.b, all || varies[i]) });
  const steady = sides.flatMap((s) => (s ? [s.a, s.b] : [])).filter((x) => x.steady), df = steady.reduce((t, x) => t + x.n - 1, 0);
  // Timers aren't perfect: two stand-ins that agree to the millisecond still get 1% of noise.
  return { sides, pool: { df, variance: Math.max(1e-4, steady.reduce((t, x) => t + x.squares, 0) / Math.max(1, df)) } };
}
/** Over some cells: how far apart the two are, against how far apart noise alone could put them (Welch and Satterthwaite). */
function judged(of: { a: Timed; b: Timed }[], pool: { df: number; variance: number }, noticed: boolean): Quicker {
  const all = of.flatMap((s) => [s.a, s.b]), steady = all.filter((x) => x.steady), varied = all.filter((x) => !x.steady);
  if (varied.some((x) => x.n < VARIED) || (steady.length > 0 && pool.df < 2)) return 'unsure';
  const parts = [
    ...(steady.length ? [{ v: pool.variance * steady.reduce((t, x) => t + 1 / x.n, 0), df: pool.df }] : []),
    ...varied.map((x) => ({ v: Math.max(1e-4, x.squares / (x.n - 1)) / x.n, df: x.n - 1 })),
  ];
  const v = parts.reduce((t, p) => t + p.v, 0), df = v ** 2 / parts.reduce((t, p) => t + p.v ** 2 / p.df, 0);
  const apart = mean(of.map((s) => s.a.at - s.b.at));
  if (Math.abs(apart) > (cutoff(SPEEDS, df) * Math.sqrt(v)) / of.length && noticed) return apart > 0 ? 'b' : 'a';
  // Close together says they're the same only when both are steady.
  return noticed || varied.length ? 'unsure' : 'same';
}

/** Who is quicker in each cell, from seconds per sample. `felt` is the least difference in seconds a person would feel. */
export function quicker(cells: Cell[], felt = 0): Quicker[] {
  const { sides, pool } = measured(cells);
  return sides.map((s) => (s ? judged([s], pool, Math.abs(s.a.at - s.b.at) >= NOTICED && Math.abs(Math.exp(s.a.at) - Math.exp(s.b.at)) >= felt) : 'unsure'));
}
/** Over all the cells both were timed in, each counting the same, so that a length only one of them managed favours nobody. */
export function quickerOver(cells: Cell[]): { a: number | null; b: number | null; says: Quicker } {
  const { sides, pool } = measured(cells), both = sides.filter((s) => s !== null);
  if (!both.length) return { a: null, b: null, says: 'unsure' };
  const at = (w: 'a' | 'b') => mean(both.map((s) => s[w].at));
  return { a: Math.exp(at('a')), b: Math.exp(at('b')), says: judged(both, pool, Math.abs(at('a') - at('b')) >= NOTICED) };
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
