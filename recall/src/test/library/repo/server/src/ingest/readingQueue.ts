import type { Config } from "../config.js";
import type { Reading, Store } from "../storage/sqliteStore.js";
import { log } from "../util/log.js";

/** How many batches may wait before we tell agents to come back later. */
const MAX_WAITING_BATCHES = 40;

interface Waiting {
  agent: string;
  batch: string;
  readings: Reading[];
  resolve: (stored: number) => void;
  reject: (err: Error) => void;
}

export class QueueFullError extends Error {
  readonly retryAfterS = 5;
  constructor() {
    super("Too many batches are waiting to be written. The disk is slow, or something else has locked the database.");
  }
}

/**
 * Collects batches from all agents and writes them in one transaction. Callers are
 * answered after the write, never before: a 202 means that it is on the disk.
 */
export class ReadingQueue {
  private waiting: Waiting[] = [];
  private size = 0;
  private timer: NodeJS.Timeout | undefined;
  private flushing: Promise<void> | undefined;
  private listeners: Array<(channels: Set<string>) => void> = [];

  constructor(
    private readonly store: Store,
    private readonly limits: Pick<Config["ingest"], "max_batch" | "max_batch_age_ms">,
  ) {}

  add(agent: string, batch: string, readings: Reading[]): Promise<number> {
    if (this.waiting.length >= MAX_WAITING_BATCHES) return Promise.reject(new QueueFullError());
    return new Promise((resolve, reject) => {
      this.waiting.push({ agent, batch, readings, resolve, reject });
      this.size += readings.length;
      if (this.size >= this.limits.max_batch) void this.flushPending();
      else this.timer ??= setTimeout(() => void this.flushPending(), this.limits.max_batch_age_ms);
    });
  }

  onFlushed(listener: (channels: Set<string>) => void): void {
    this.listeners.push(listener);
  }

  /** Only one flush at a time. A second call waits for the first and then takes what has arrived since. */
  async flushPending(): Promise<void> {
    if (this.flushing) await this.flushing;
    if (this.waiting.length === 0) return;
    this.flushing = this.writeAll().finally(() => (this.flushing = undefined));
    return this.flushing;
  }

  private async writeAll(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const taken = this.waiting;
    this.waiting = [];
    this.size = 0;

    const touched = new Set<string>();
    try {
      const counts = this.store.transaction(() =>
        taken.map((w) => {
          // The same batch twice is an agent that did not hear our answer.
          if (this.store.hasBatch(w.agent, w.batch)) return 0;
          this.store.rememberBatch(w.agent, w.batch);
          for (const r of w.readings) touched.add(r.channel);
          return this.store.insertSamples(w.agent, w.readings);
        }),
      );
      taken.forEach((w, i) => w.resolve(counts[i]!));
    } catch (err) {
      log.warn("[store_busy] batch not written, agents will send it again", { batches: taken.length });
      taken.forEach((w) => w.reject(err as Error));
      return;
    }
    for (const listener of this.listeners) listener(touched);
  }

  async drain(): Promise<void> {
    while (this.waiting.length > 0 || this.flushing) await this.flushPending();
  }
}
