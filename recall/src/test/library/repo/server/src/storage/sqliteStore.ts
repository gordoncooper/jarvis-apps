import Database from "better-sqlite3";
import type { Config } from "../config.js";

export interface Reading {
  channel: string;
  at: number;
  value: number;
  quality: "ok" | "suspect" | "calibrating";
}

export interface Bucket {
  at: number;
  min: number;
  max: number;
  mean: number;
  count: number;
}

export type Resolution = "raw" | "minute" | "hour" | "day";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A graph is never wider than this many points, so there is no use in reading more. */
const TARGET_POINTS = 1500;

export type Store = ReturnType<typeof openStore>;

export function openStore(options: Config["storage"], { readOnly = false } = {}) {
  const db = new Database(options.path, { readonly: readOnly, timeout: options.busy_timeout_ms });
  if (!readOnly) {
    db.pragma("journal_mode = WAL");
    db.pragma(`synchronous = ${options.synchronous}`);
    db.pragma(`wal_autocheckpoint = ${options.checkpoint_pages}`);
  }
  db.pragma("foreign_keys = ON");

  const sql = {
    insertSample: db.prepare(
      `INSERT INTO samples (channel_id, at, value, quality) VALUES (?, ?, ?, ?)
       ON CONFLICT (channel_id, at) DO UPDATE SET value = excluded.value, quality = excluded.quality`,
    ),
    channelByName: db.prepare(`SELECT id FROM channels WHERE name = ?`).pluck(),
    addChannel: db.prepare(`INSERT INTO channels (name, agent, first_seen) VALUES (?, ?, ?)`),
    hasBatch: db.prepare(`SELECT 1 FROM batches WHERE agent = ? AND batch = ?`).pluck(),
    addBatch: db.prepare(`INSERT INTO batches (agent, batch, at) VALUES (?, ?, ?)`),
    latest: db.prepare(`SELECT at, value, quality FROM samples WHERE channel_id = ? ORDER BY at DESC LIMIT 1`),
    raw: db.prepare(
      `SELECT at, value, quality FROM samples
       WHERE channel_id = ? AND at >= ? AND at < ? ORDER BY at LIMIT ?`,
    ),
    minutes: db.prepare(
      `SELECT at / 60000 * 60000 AS at, min(value) AS min, max(value) AS max, avg(value) AS mean, count(*) AS count
       FROM samples WHERE channel_id = ? AND at >= ? AND at < ? AND quality = 'ok'
       GROUP BY 1 ORDER BY 1`,
    ),
    // The current hour has not been rolled up yet, so it is added on from samples.
    hours: db.prepare(
      `SELECT at, min, max, mean, count FROM hourly WHERE channel_id = @channel AND at >= @from AND at < @to
       UNION ALL
       SELECT at / 3600000 * 3600000, min(value), max(value), avg(value), count(*) FROM samples
       WHERE channel_id = @channel AND at >= max(@from, (SELECT coalesce(max(at) + 3600000, 0) FROM hourly WHERE channel_id = @channel))
         AND at < @to AND quality = 'ok'
       GROUP BY 1 ORDER BY 1`,
    ),
    days: db.prepare(
      `SELECT at, min, max, mean, count FROM daily WHERE channel_id = ? AND at >= ? AND at < ? ORDER BY at`,
    ),
    oldestRaw: db.prepare(`SELECT min(at) FROM samples WHERE channel_id = ?`).pluck(),
  };

  const channelIds = new Map<string, number>();

  function channelId(name: string, agent: string, now: number): number {
    const known = channelIds.get(name) ?? (sql.channelByName.get(name) as number | undefined);
    const id = known ?? Number(sql.addChannel.run(name, agent, now).lastInsertRowid);
    channelIds.set(name, id);
    return id;
  }

  return {
    db,

    transaction<T>(work: () => T): T {
      return db.transaction(work).immediate();
    },

    insertSamples(agent: string, readings: Reading[]): number {
      let stored = 0;
      for (const r of readings) {
        stored += sql.insertSample.run(channelId(r.channel, agent, Date.now()), r.at, r.value, r.quality).changes;
      }
      return stored;
    },

    hasBatch: (agent: string, batch: string) => sql.hasBatch.get(agent, batch) === 1,
    rememberBatch: (agent: string, batch: string) => void sql.addBatch.run(agent, batch, Date.now()),

    latestReading(channel: string): { at: number; value: number; quality: string } | undefined {
      const id = sql.channelByName.get(channel);
      return id === undefined ? undefined : (sql.latest.get(id) as never);
    },

    readRange(channel: string, from: number, to: number, resolution: Resolution, limit: number) {
      const id = sql.channelByName.get(channel) as number | undefined;
      if (id === undefined) return undefined;
      if (resolution === "raw") return sql.raw.all(id, from, to, limit) as Reading[];
      if (resolution === "minute") return sql.minutes.all(id, from, to) as Bucket[];
      if (resolution === "hour") return sql.hours.all({ channel: id, from, to }) as Bucket[];
      return sql.days.all(id, from, to) as Bucket[];
    },

    oldestRawSample: (channel: string) => sql.oldestRaw.get(sql.channelByName.get(channel)) as number | null,

    close: () => void db.close(),
  };
}

/** The finest resolution that still fits on a screen. */
export function chooseResolution(from: number, to: number): Resolution {
  const span = to - from;
  if (span <= TARGET_POINTS * 60_000) return "minute";
  if (span <= TARGET_POINTS * HOUR) return "hour";
  return "day";
}

export { HOUR, DAY };
