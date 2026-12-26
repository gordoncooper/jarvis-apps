/**
 * Counts what each caller has done in the last `spanMs`.
 *
 * It keeps two numbers for each caller, this span and the one before, and weighs the
 * older by how much of it still overlaps. That is off by a few per cent at worst, and
 * takes 32 bytes for each caller and not one timestamp for each request.
 */
export class SlidingLimiter {
  private readonly callers = new Map<string, { start: number; current: number; previous: number }>();

  constructor(
    private readonly limit: number,
    private readonly spanMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Returns 0 if the caller may go on, or else how many milliseconds to wait. */
  hit(id: string): number {
    const now = this.now();
    const start = now - (now % this.spanMs);
    let entry = this.callers.get(id);
    if (!entry || start - entry.start >= 2 * this.spanMs) entry = { start, current: 0, previous: 0 };
    else if (entry.start !== start) entry = { start, current: 0, previous: entry.current };
    this.callers.set(id, entry);

    const overlap = 1 - (now - start) / this.spanMs;
    const estimate = entry.previous * overlap + entry.current;
    if (estimate >= this.limit) return Math.max(start + this.spanMs - now, 1000);
    entry.current++;
    if (this.callers.size > 10_000) this.forgetIdle(start);
    return 0;
  }

  private forgetIdle(start: number): void {
    for (const [id, entry] of this.callers) if (start - entry.start >= this.spanMs) this.callers.delete(id);
  }
}
