import type { Config } from "../config.js";
import { DAY, HOUR, type Store } from "./sqliteStore.js";
import { log } from "../util/log.js";

/** Stop for breath after each channel and day, so that agents can get a word in. */
const PAUSE_BETWEEN_STEPS_MS = 50;

export function scheduleRetention(store: Store, options: Config["retention"]): () => void {
  let timer: NodeJS.Timeout;
  const plan = () => {
    const wait = msUntil(options.run_at, new Date());
    timer = setTimeout(async () => {
      try {
        await applyRetention(store, options);
      } catch (err) {
        // Not fatal: every step is a transaction, and tomorrow starts where this one stopped.
        log.error("nightly thinning stopped early", { reason: (err as Error).message });
      }
      plan();
    }, wait);
  };
  plan();
  return () => clearTimeout(timer);
}

/** Milliseconds until the next time that the clock on the wall says `hhmm`. */
export function msUntil(hhmm: string, now: Date): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) throw new Error(`retention.run_at: "${hhmm}" is not a time. Write it like "03:40".`);
  const next = new Date(now);
  next.setHours(Number(match[1]), Number(match[2]), 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

export async function applyRetention(store: Store, options: Config["retention"], now = Date.now()): Promise<void> {
  const started = performance.now();
  const channels = store.db.prepare(`SELECT id, name FROM channels`).all() as Array<{ id: number; name: string }>;
  let samples = 0;
  let hours = 0;

  for (const channel of channels) {
    if (options.raw_days > 0 && !options.protect_channels.includes(channel.name)) {
      const cutoff = startOfDay(now - options.raw_days * DAY);
      for (const day of daysWithSamples(store, channel.id, cutoff)) {
        samples += rollUpHourly(store, channel.id, day);
        await pause();
      }
    }
    if (options.hourly_days > 0) {
      const cutoff = startOfDay(now - options.hourly_days * DAY);
      hours += rollUpDaily(store, channel.id, cutoff);
      await pause();
    }
    if (options.daily_days > 0) {
      store.db.prepare(`DELETE FROM daily WHERE channel_id = ? AND at < ?`).run(channel.id, now - options.daily_days * DAY);
    }
  }
  store.db.prepare(`DELETE FROM batches WHERE at < ?`).run(now - 60 * DAY);
  log.info("nightly thinning done", { samples, hours, ms: Math.round(performance.now() - started) });
}

function daysWithSamples(store: Store, channelId: number, before: number): number[] {
  return store.db
    .prepare(`SELECT DISTINCT at / ${DAY} * ${DAY} FROM samples WHERE channel_id = ? AND at < ? ORDER BY 1`)
    .pluck()
    .all(channelId, before) as number[];
}

/**
 * Turns one day of samples into at most 24 rows and removes the samples. Readings marked
 * suspect are removed as well and leave no trace, which is the point of marking them.
 */
export function rollUpHourly(store: Store, channelId: number, day: number): number {
  return store.transaction(() => {
    store.db
      .prepare(
        `INSERT INTO hourly (channel_id, at, min, max, mean, count)
         SELECT channel_id, at / ${HOUR} * ${HOUR}, min(value), max(value), avg(value), count(*)
         FROM samples WHERE channel_id = ? AND at >= ? AND at < ? AND quality = 'ok'
         GROUP BY 2
         ON CONFLICT (channel_id, at) DO UPDATE SET
           mean = (mean * count + excluded.mean * excluded.count) / (count + excluded.count),
           min = min(min, excluded.min), max = max(max, excluded.max), count = count + excluded.count`,
      )
      .run(channelId, day, day + DAY);
    return store.db
      .prepare(`DELETE FROM samples WHERE channel_id = ? AND at >= ? AND at < ?`)
      .run(channelId, day, day + DAY).changes;
  });
}

function rollUpDaily(store: Store, channelId: number, before: number): number {
  return store.transaction(() => {
    store.db
      .prepare(
        `INSERT OR REPLACE INTO daily (channel_id, at, min, max, mean, count)
         SELECT channel_id, at / ${DAY} * ${DAY}, min(min), max(max), sum(mean * count) / sum(count), sum(count)
         FROM hourly WHERE channel_id = ? AND at < ? GROUP BY 2`,
      )
      .run(channelId, before);
    return store.db.prepare(`DELETE FROM hourly WHERE channel_id = ? AND at < ?`).run(channelId, before).changes;
  });
}

const startOfDay = (ms: number) => Math.floor(ms / DAY) * DAY;
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, PAUSE_BETWEEN_STEPS_MS));
