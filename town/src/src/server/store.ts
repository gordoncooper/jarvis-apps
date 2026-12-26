// The town's records in SQLite. What matters is kept for good and small: papers, one row a day,
// and the facts that weighed something. Talk, diaries and trifles are let go in time.

import { Database } from "bun:sqlite";
import { copyFileSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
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
/** The shape of these records. A later Town that changes it writes a higher number, and this one then keeps its hands off. */
const FORMAT = 1;

const size = (path: string): number => { try { return statSync(path).size; } catch { return 0; } };
const sumOf = (text: string): string => Bun.hash.crc32(text).toString(16);
const parsed = <T>(json: string): T | null => { try { return JSON.parse(json) as T; } catch { return null; } };

/** What a file holds: a town, whole; one a later version wrote; nothing yet; or something no longer to be trusted. */
function look(path: string): "town" | "later" | "empty" | "damaged" {
  if (!size(path)) return "empty";
  try {
    // Not read-only: a file cut off in the middle of a save mends itself from its journal, if it may write.
    const db = new Database(path, { readwrite: true });
    try {
      // The check knows SQLite's own pages, not what's written on them: the state has a sum of its own.
      if ((db.query("PRAGMA quick_check(1)").get() as { quick_check: string }).quick_check !== "ok") return "damaged";
      if ((db.query("PRAGMA user_version").get() as { user_version: number }).user_version > FORMAT) return "later";
      if (!db.query("SELECT 1 FROM sqlite_schema WHERE name = 'town'").get()) return "empty";
      const row = db.query("SELECT state FROM town WHERE id = 1").get() as { state: string } | null;
      if (!row) return "empty";
      const sum = db.query("SELECT value FROM notes WHERE name = 'sum'").get() as { value: string } | null;
      if (sum && sum.value !== sumOf(row.state)) return "damaged";
      const v = parsed<{ v?: unknown }>(row.state)?.v;
      return v === FORMAT ? "town" : typeof v === "number" && v > FORMAT ? "later" : "damaged";
    } finally { db.close(); }
  } catch { return "damaged"; }
}

export class LaterRecords extends Error {
  constructor() { super(`a later version of Town wrote these records, and this one reads only format ${FORMAT}. Nothing was changed: run that version again, or empty the volume for a new town`); }
}

export class Records implements Store {
  private readonly db: Database;
  private readonly copies: string;

  constructor(dir: string, log: (line: string) => void = () => undefined) {
    mkdirSync(dir, { recursive: true });
    this.copies = join(dir, "copies");
    mkdirSync(this.copies, { recursive: true });
    const path = join(dir, "town.db");
    // Lost, emptied or damaged, it gives way to the newest whole copy. A new town starts only where there's none.
    // One that a later version wrote is neither: going back to this version may not cost anyone their town.
    const was = look(path);
    const copy = was === "town" || was === "later" ? undefined : this.list().reverse().find((name) => ["town", "later"].includes(look(join(this.copies, name))));
    if (was === "later" || (copy && look(join(this.copies, copy)) === "later")) throw new LaterRecords();
    if (was !== "town") {
      if (copy || was === "damaged") {
        if (size(path)) renameSync(path, `${path}.torn`);
        rmSync(`${path}-journal`, { force: true });
        if (copy) copyFileSync(join(this.copies, copy), path);
        log(`town.db was ${was === "damaged" ? "damaged" : "missing or empty"}; ${copy ? `carrying on from the copy ${copy}` : "there is no whole copy, so this is a new town"}`);
      }
    }
    this.db = new Database(path, { create: true });
    // A rollback journal, not WAL: the volume may be a network share.
    this.db.run("PRAGMA journal_mode = TRUNCATE");
    this.db.run("PRAGMA synchronous = FULL");
    this.db.run("PRAGMA cache_size = -4000");
    this.db.run(`PRAGMA user_version = ${FORMAT}`);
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
      const text = JSON.stringify(state);
      db.query("INSERT OR REPLACE INTO town VALUES (1, ?)").run(text);
      this.note("sum", sumOf(text));
      if (out.days.length) {
        db.query("DELETE FROM facts WHERE weight < ? AND t < ?").run(LASTING, state.t - KEEP_DAYS.facts * DAY);
        db.query("DELETE FROM talks WHERE t < ?").run(state.t - KEEP_DAYS.talks * DAY);
        db.query("DELETE FROM diaries WHERE day < ?").run(Math.floor(state.t / DAY) - KEEP_DAYS.diaries);
      }
    })();
  }

  paper(no: number): Issue | null {
    const row = this.db.query("SELECT json FROM papers WHERE no = ?").get(no) as { json: string } | null;
    return row && parsed<Issue>(row.json);
  }

  papers(before: number, count: number): { no: number; date: string; head: string }[] {
    const rows = this.db.query("SELECT no, json_extract(json, '$.date') AS date, json_extract(json, '$.stories[0].head') AS head FROM papers WHERE no < ? AND json_valid(json) ORDER BY no DESC LIMIT ?").all(before, count);
    return rows as { no: number; date: string; head: string }[];
  }

  diary(who: string, count: number): Entry[] {
    return (this.db.query("SELECT json FROM diaries WHERE who = ? ORDER BY day DESC LIMIT ?").all(who, count) as { json: string }[]).map((r) => parsed<Entry>(r.json)).filter((x) => x !== null);
  }

  row(day: number): DayRow | null {
    const row = this.db.query("SELECT json FROM days WHERE day <= ? ORDER BY day DESC LIMIT 1").get(day) as { json: string } | null;
    return row && parsed<DayRow>(row.json);
  }

  weighty(since: number, count: number): Fact[] {
    const rows = this.db.query("SELECT json FROM facts WHERE t >= ? AND kind NOT IN ('past', 'decided', 'visitor') ORDER BY weight DESC, t DESC LIMIT ?").all(since, count) as { json: string }[];
    return rows.map((r) => parsed<Fact>(r.json)).filter((f) => f !== null && !f.secret) as Fact[];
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
    // A bad copy may not push out a good one.
    if (look(half) !== "town") throw new Error("the copy did not come out whole");
    renameSync(half, join(this.copies, name));
    for (const old of this.list().slice(0, -COPIES)) rmSync(join(this.copies, old), { force: true });
    return name;
  }

  close(): void { this.db.close(); }
}
