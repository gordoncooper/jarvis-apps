import { basename, dirname, join } from "node:path";
import type { Store } from "./sqliteStore.js";
import { log } from "../util/log.js";

interface Migration {
  to: number;
  why: string;
  sql: string;
}

/** Only ever add to the end. What has been released must not be edited. */
const MIGRATIONS: Migration[] = [
  {
    to: 10,
    why: "tables of version 3",
    sql: `
      CREATE TABLE channels (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, agent TEXT NOT NULL,
        unit TEXT, colour INTEGER, first_seen INTEGER NOT NULL);
      CREATE TABLE samples (channel_id INTEGER NOT NULL REFERENCES channels(id), at INTEGER NOT NULL,
        value REAL NOT NULL, quality TEXT NOT NULL DEFAULT 'ok', PRIMARY KEY (channel_id, at)) WITHOUT ROWID;
      CREATE TABLE hourly (channel_id INTEGER NOT NULL, at INTEGER NOT NULL, min REAL, max REAL, mean REAL,
        count INTEGER, PRIMARY KEY (channel_id, at)) WITHOUT ROWID;
      CREATE TABLE daily (channel_id INTEGER NOT NULL, at INTEGER NOT NULL, min REAL, max REAL, mean REAL,
        count INTEGER, PRIMARY KEY (channel_id, at)) WITHOUT ROWID;
      CREATE TABLE batches (agent TEXT NOT NULL, batch TEXT NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY (agent, batch)) WITHOUT ROWID;
    `,
  },
  {
    to: 11,
    why: "a token for each agent",
    sql: `
      CREATE TABLE tokens (hash BLOB PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
        made_at INTEGER NOT NULL, ends_at INTEGER);
    `,
  },
  {
    to: 12,
    why: "notes on the time axis",
    sql: `
      CREATE TABLE marks (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, text TEXT NOT NULL, author TEXT);
      CREATE INDEX marks_at ON marks (at);
    `,
  },
  {
    to: 13,
    why: "alert rules leave the file and move in here",
    sql: `
      CREATE TABLE rules (id INTEGER PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL, body TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'ok', state_since INTEGER, silenced_until INTEGER);
    `,
  },
];

export const LATEST = MIGRATIONS[MIGRATIONS.length - 1]!.to;

export async function migrate(store: Store, file: string): Promise<void> {
  const current = store.db.pragma("user_version", { simple: true }) as number;
  if (current > LATEST) {
    throw new Error(
      `schema ${current} is newer than this build knows (${LATEST}). ` +
        `Run the newer version again, or restore a pre-migrate copy. See docs/upgrading.md.`,
    );
  }
  if (current > 0 && current < 10) {
    throw new Error("This file is from version 2. Convert it first: node dist/tools/convert-v2.js");
  }
  const due = MIGRATIONS.filter((m) => m.to > current);
  if (due.length === 0) return;

  if (current > 0) {
    const copy = join(dirname(file), `pre-migrate-${current}-${basename(file)}`);
    log.info("copying the database before changing it", { copy });
    await store.db.backup(copy);
  }
  for (const step of due) {
    log.info(`schema ${step.to}: ${step.why}`);
    store.transaction(() => {
      store.db.exec(step.sql);
      store.db.pragma(`user_version = ${step.to}`);
    });
  }
}
