export interface BackoffOptions {
  /** Pause before the first try. */
  firstMs: number;
  /** Pause before the second. Doubles from there. */
  baseMs: number;
  /** Never longer than this between two tries. */
  maxMs?: number;
  /** Stop when the pauses add up to this. */
  totalMs?: number;
}

const DEFAULT_MAX_MS = 120_000;

/**
 * Pauses for a retry loop: 0, 2 s, 4 s, 8 s ... Up to a tenth is added at random, so
 * that a village full of agents doesn't come back all in the same second after a power cut.
 */
export function* backoffDelays(options: BackoffOptions, random: () => number = Math.random): Generator<number> {
  const max = options.maxMs ?? DEFAULT_MAX_MS;
  const total = options.totalMs ?? Infinity;
  yield options.firstMs;
  let spent = options.firstMs;
  for (let n = 0; ; n++) {
    const delay = Math.min(options.baseMs * 2 ** n, max) * (1 + random() * 0.1);
    if (spent + delay > total) return;
    spent += delay;
    yield Math.round(delay);
  }
}
