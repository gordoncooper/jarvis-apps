// The town's records in SQLite. What matters is kept for good and small: papers, one row a day,
// and the facts that weighed something. Talk, diaries and trifles are let go in time.

import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { DAY } from "../town/clock.ts";
import type { DayRow, Entry, Issue } from "../town/press.ts";
import type { Store } from "../town/runner.ts";
import type { Fact, State } from "../town/state.ts";
import type { Out } from "../town/town.ts";

/** Weight from which a fact stays in the archive. */
const LASTING = 36;
const KEEP_DAYS = { facts: 40, talks: 10, diaries: 60 } as const;
const COPIES = 3;

const sound = (path: string): boolean => {
  try {
    // Not read-only: a file cut off in the middle of a save mends itself from its journal, if it may write.
    const db = new Database(path, { readwrite: true });
    try { return (db.query("PRAGMA quick_check(1)").get() as { quick_check: string }).quick_check === "ok"; } finally { db.close(); }
  } catch { return false; }
};

export class Records implements Store {
  private readonly db: Database;
  private readonly copies: string;

  constructor(dir: string, log: (line: string) => void = () => undefined) {
    mkdirSync(dir, { recursive: true });
    this.copies = join(dir, "copies");
    mkdirSync(this.copies, { recursive: true });
    const path = join(dir, "town.db");
    // A backup taken mid-write can come back torn: then the newest sound hourly copy takes its place.
    if (existsSync(path) && !sound(path)) {
      rmSync(`${path}.torn`, { force: true });
      renameSync(path, `${path}.torn`);
      rmSync(`${path}-journal`, { force: true });
      const copy = this.list().reverse().find((name) => sound(join(this.copies, name)));
      if (copy) copyFileSync(join(this.copies, copy), path);
      log(copy ? `town.db was damaged; carrying on from the copy ${copy}` : "town.db was damaged and there is no sound copy; starting a new town");
    }
    this.db = new Database(path, { create: true });
    // A rollback journal, not WAL: the volume may be a network share.
    this.db.run("PRAGMA journal_mode = TRUNCATE");
    this.db.run("PRAGMA synchronous = FULL");
    this.db.run("PRAGMA cache_size = -4000");
    this.db.run(`CREATE TABLE IF NOT EXISTS town (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL)`);
    this.db.run(`CREATE TABLE IF NOT EXISTS facts (id INTEGER PRIMARY KEY, t INTEGER NOT NULL, weight INTEGER NOT NULL, kind TEXT NOT NULL, json TEXT NOT NULL)`);
    this.db.run(`CREATE INDEX IF NOT EXISTS facts_t ON facts (t, weight)`);
    this.db.run(`CREATE TABLE IF NOT EXISTS talks (id INTEGER PRIMARY KEY, t INTEGER NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, json TEXT NOT NULL)`);
    this.db.run(`CREATE TABLE IF NOT EXISTS papers (no INTEGER PRIMARY KEY, day INTEGER NOT NULL, json TEXT NOT NULL)`);
    this.db.run(`CREATE TABLE IF NOT EXISTS diaries (who TEXT NOT NULL, day INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (who, day)) WITHOUT ROWID`);
    this.db.run(`CREATE TABLE IF NOT EXISTS notes (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID`);
    this.db.run(`CREATE TABLE IF NOT EXISTS days (day INTEGER PRIMARY KEY, json TEXT NOT NULL)`);
  }

  load(): State | null {
    const row = this.db.query("SELECT state FROM town WHERE id = 1").get() as { state: string } | null;
    return row ? JSON.parse(row.state) as State : null;
  }

  /** Reads a small setting, or keeps it. */
  note(name: string, value?: string): string | null {
    if (value !== undefined) this.db.query("INSERT OR REPLACE INTO notes VALUES (?, ?)").run(name, value);
    return (this.db.query("SELECT value FROM notes WHERE name = ?").get(name) as { value: string } | null)?.value ?? null;
  }

  /** The state and all that led to it, together or not at all. */
  save(out: Out, state: State): void {
    const { db } = this;
    db.transaction(() => {
      const fact = db.query("INSERT OR REPLACE INTO facts VALUES (?, ?, ?, ?, ?)");
      for (const f of out.facts) fact.run(f.id, f.t, f.weight, f.kind, JSON.stringify(f));
      const talk = db.query("INSERT OR REPLACE INTO talks VALUES (?, ?, ?, ?, ?)");
      for (const k of out.talks) if (k.by === "model" || k.matter !== "small") talk.run(k.id, k.t0, k.a, k.b, JSON.stringify({ matter: k.matter, by: k.by, place: k.place, lines: k.lines }));
      const paper = db.query("INSERT OR REPLACE INTO papers VALUES (?, ?, ?)");
      for (const p of out.papers) paper.run(p.no, p.day, JSON.stringify(p));
      const diary = db.query("INSERT OR REPLACE INTO diaries VALUES (?, ?, ?)");
      for (const d of out.diaries) diary.run(d.who, d.day, JSON.stringify(d));
      const day = db.query("INSERT OR REPLACE INTO days VALUES (?, ?)");
      for (const d of out.days) day.run(d.day, JSON.stringify(d));
      db.query("INSERT OR REPLACE INTO town VALUES (1, ?)").run(JSON.stringify(state));
      if (out.days.length) {
        db.query("DELETE FROM facts WHERE weight < ? AND t < ?").run(LASTING, state.t - KEEP_DAYS.facts * DAY);
        db.query("DELETE FROM talks WHERE t < ?").run(state.t - KEEP_DAYS.talks * DAY);
        db.query("DELETE FROM diaries WHERE day < ?").run(Math.floor(state.t / DAY) - KEEP_DAYS.diaries);
      }
    })();
  }

  paper(no: number): Issue | null {
    const row = this.db.query("SELECT json FROM papers WHERE no = ?").get(no) as { json: string } | null;
    return row ? JSON.parse(row.json) as Issue : null;
  }

  papers(before: number, count: number): { no: number; date: string; head: string }[] {
    const rows = this.db.query("SELECT no, json_extract(json, '$.date') AS date, json_extract(json, '$.stories[0].head') AS head FROM papers WHERE no < ? ORDER BY no DESC LIMIT ?").all(before, count);
    return rows as { no: number; date: string; head: string }[];
  }

  diary(who: string, count: number): Entry[] {
    return (this.db.query("SELECT json FROM diaries WHERE who = ? ORDER BY day DESC LIMIT ?").all(who, count) as { json: string }[]).map((r) => JSON.parse(r.json) as Entry);
  }

  row(day: number): DayRow | null {
    const row = this.db.query("SELECT json FROM days WHERE day <= ? ORDER BY day DESC LIMIT 1").get(day) as { json: string } | null;
    return row ? JSON.parse(row.json) as DayRow : null;
  }

  weighty(since: number, count: number): Fact[] {
    const rows = this.db.query("SELECT json FROM facts WHERE t >= ? AND kind NOT IN ('past', 'decided', 'visitor') ORDER BY weight DESC, t DESC LIMIT ?").all(since, count) as { json: string }[];
    return rows.map((r) => JSON.parse(r.json) as Fact).filter((f) => !f.secret);
  }

  size(): number {
    const { page_count } = this.db.query("PRAGMA page_count").get() as { page_count: number };
    const { page_size } = this.db.query("PRAGMA page_size").get() as { page_size: number };
    return page_count * page_size;
  }

  private list(): string[] { return readdirSync(this.copies).filter((name) => /^town-\d+\.db$/.test(name)).sort(); }

  /** A whole, sound copy beside the live file, for the backup to take. Keeps the last three. */
  copy(stamp: number): string {
    const name = `town-${String(stamp).padStart(14, "0")}.db`;
    const half = join(this.copies, "half.tmp");
    rmSync(half, { force: true });
    this.db.query("VACUUM INTO ?").run(half);
    renameSync(half, join(this.copies, name));
    for (const old of this.list().slice(0, -COPIES)) rmSync(join(this.copies, old), { force: true });
    return name;
  }

  close(): void { this.db.close(); }
}
