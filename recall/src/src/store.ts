// The one database: what's in the library, its words, its meaning, and what is still to do. The states are the queue,
// so a restart carries on where it stopped.

import { Database } from "bun:sqlite";
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "./config.ts";

/**
 * The three shelves, by the number a source has in the column that 0.1.0 calls `shared`. So a library goes there and back
 * as it is: what wasn't shared stands on Mine, what was on My apps.
 * Who reads at a shelf reads it and the ones below: sources whose number is theirs or more. NOBODY reads nothing.
 */
export const MINE = 0, APPS = 1, HOUSE = 2, NOBODY = 3;
export type SourceKind = "notes" | "files" | "repo" | "page";
/** The source that holds what an app was asked to remember, a note to a line, and the note that says who lives here. No file can be called the second. */
export const TOLD = "told", ABOUT = "/about";
/** `tries` counts the times Recall stopped while reading it, `fails` the times it couldn't be read since it last could. */
/** `waiting` is to be read, `ready` was, `failed` couldn't be, `gone` is being removed. */
export type State = "waiting" | "reading" | "ready" | "failed" | "gone";
export type Source = {
  id: number; kind: SourceKind; key: string; title: string; /** Its shelf. */ shared: number; state: State; problem: string; note: string; tag: string;
  added: number; checked: number; changed: number; next: number; tries: number; fails: number; total: number; done: number; skipped: string;
};
export type Doc = {
  id: number; source: number; key: string; title: string; type: string; file: string; bytes: number; hash: string; state: State; problem: string; note: string;
  pieces: number; lines: number; outline: string; added: number; changed: number; tries: number; /** Of a line that's remembered, the words it's from. */ heard: string;
  /** The shelf its words were written on, or null where that's the one it's on. */ wrote: number | null;
};
/**
 * The label of an app that saves notes here: this, and the name of the app in the env. Nobody can type one, since what's
 * typed is kept in small letters. What stands on it is the app's folder, or where two of one folder write here, that name.
 */
export const APP = "App:", WORDS = `(SELECT '${APP}' || name AS label, CASE count(*) OVER (PARTITION BY folder) WHEN 1 THEN folder ELSE name END AS word FROM writers)`;
/** What has a label now, and where: a note or a file by `doc`, and a whole repository or page with 0 for it. */
export const CARRIED = `(SELECT l.name, l.doc, s.id AS source, s.shared AS shelf, s.kind FROM labelled l LEFT JOIN docs d ON d.id = l.doc JOIN sources s ON s.id = coalesce(d.source, l.source) WHERE s.state <> 'gone' AND coalesce(d.state, '') <> 'gone')`;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, shared INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'ready', problem TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', tag TEXT NOT NULL DEFAULT '',
  added INTEGER NOT NULL, checked INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0, fails INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, skipped TEXT NOT NULL DEFAULT '', UNIQUE (kind, key, shared));
CREATE UNIQUE INDEX IF NOT EXISTS sources_own ON sources (kind, key) WHERE kind IN ('notes', 'files');
CREATE TABLE IF NOT EXISTS docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, source INTEGER NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, type TEXT NOT NULL DEFAULT '', file TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, problem TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  pieces INTEGER NOT NULL DEFAULT 0, lines INTEGER NOT NULL DEFAULT 0, outline TEXT NOT NULL DEFAULT '', added INTEGER NOT NULL, changed INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, heard TEXT NOT NULL DEFAULT '', wrote INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS docs_key ON docs (source, key) WHERE state <> 'gone';
CREATE INDEX IF NOT EXISTS docs_todo ON docs (state) WHERE state IN ('waiting', 'reading', 'gone');
CREATE INDEX IF NOT EXISTS docs_file ON docs (file) WHERE file <> '';
CREATE TABLE IF NOT EXISTS pieces (
  id INTEGER PRIMARY KEY AUTOINCREMENT, doc INTEGER NOT NULL, seq INTEGER NOT NULL, loc INTEGER NOT NULL, at INTEGER NOT NULL, trail TEXT NOT NULL, text TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS pieces_doc ON pieces (doc, seq);
-- The words of each piece, as words.js gives them, so the tokenizer has only spaces to find. src holds its source, s12.
CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5 (src, title, trail, body, content = '', contentless_delete = 1, prefix = '2 3',
  tokenize = "ascii tokenchars '~._:/@'");
CREATE VIRTUAL TABLE IF NOT EXISTS vocabulary USING fts5vocab (words, row);
CREATE TABLE IF NOT EXISTS vectors (piece INTEGER PRIMARY KEY, v BLOB NOT NULL);
-- Pieces whose meaning isn't known yet.
CREATE TABLE IF NOT EXISTS unlearned (piece INTEGER PRIMARY KEY);
-- Those the embeddings server couldn't take, which are found by their words only.
CREATE TABLE IF NOT EXISTS refused (piece INTEGER PRIMARY KEY);
-- Every label there is, also one that nothing has now. Of what has it, doc or source is 0.
CREATE TABLE IF NOT EXISTS labels (name TEXT PRIMARY KEY) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS labelled (name TEXT NOT NULL, doc INTEGER NOT NULL, source INTEGER NOT NULL, PRIMARY KEY (name, doc, source)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS labelled_by ON labelled (doc, source);
-- What a note said from \`at\` to \`until\`. \`shelf\` is the one those words were written on.
CREATE TABLE IF NOT EXISTS versions (id INTEGER PRIMARY KEY, doc INTEGER NOT NULL, shelf INTEGER NOT NULL, at INTEGER NOT NULL, until INTEGER NOT NULL, text TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS versions_doc ON versions (doc, shelf);
CREATE INDEX IF NOT EXISTS versions_until ON versions (until);
-- The apps that save notes here, and which of them wrote what a note says since \`at\`. All else is a person's.
CREATE TABLE IF NOT EXISTS writers (name TEXT PRIMARY KEY, folder TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS written (doc INTEGER NOT NULL, at INTEGER NOT NULL, app TEXT NOT NULL, PRIMARY KEY (doc, at)) WITHOUT ROWID;
-- Notes and files that were removed, as they were, and the shelf at which whoever did it reads. They stand in no other
-- table, so nothing else can show them. A label that was removed is one too, with no source: what it was on has its \`at\`.
CREATE TABLE IF NOT EXISTS removed (
  id INTEGER PRIMARY KEY, source INTEGER NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, type TEXT NOT NULL, file TEXT NOT NULL, bytes INTEGER NOT NULL,
  added INTEGER NOT NULL, changed INTEGER NOT NULL, heard TEXT NOT NULL, wrote INTEGER, text TEXT NOT NULL, at INTEGER NOT NULL, by INTEGER NOT NULL);
`;

export const FILES = join(DATA, "files");
export const PARTS = join(DATA, "parts");
export const COPIED = join(DATA, "copies");
export const LIVE = join(DATA, "recall.db");
/** A copy that's still being made. */
export const PARTIAL = join(COPIED, "part");

/** `cache` is in MiB. Only the keeper writes; a reader is told so. */
export function open(cache: number, readonly = false): Database {
  const db = new Database(LIVE, { create: !readonly, readwrite: true });
  db.run("PRAGMA busy_timeout = 10000");
  // On storage that can't share memory between connections this answers another mode, and that works too.
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA synchronous = NORMAL");
  db.run(`PRAGMA cache_size = ${-cache * 1024}`);
  if (readonly) db.run("PRAGMA query_only = 1");
  return db;
}

/** Whole, empty of tables, or damaged. Anything else that goes wrong, such as a full disk, is thrown: it says nothing about the data. */
function state(path: string): "whole" | "empty" | "damaged" {
  if (!statSync(path).size) return "damaged";
  try {
    const db = new Database(path, { readwrite: true });
    try {
      if ((db.query("PRAGMA quick_check(1)").get() as { quick_check: string }).quick_check !== "ok") return "damaged";
      return db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").get() ? "whole" : "empty";
    } finally { db.close(); }
  } catch (error) {
    // SQLITE_ERROR is a schema that can't be read.
    if (/CORRUPT|NOTADB|^SQLITE_ERROR$/.test(String((error as { code?: string }).code))) return "damaged";
    throw error;
  }
}

/** Makes the folders and the tables. A database that came back damaged is set aside for the newest copy that's whole. */
export function prepare(): void {
  for (const folder of [DATA, FILES, PARTS, COPIED]) mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(PARTS)) rmSync(join(PARTS, name), { force: true, recursive: true });
  for (const end of ["", "-journal"]) rmSync(PARTIAL + end, { force: true });
  const there = existsSync(LIVE), live = there ? state(LIVE) : "gone";
  let said = "";
  if (live !== "whole" && (live === "damaged" || copies().length)) {
    const copy = copies().find((name) => state(join(COPIED, name)) === "whole"), aside = `recall.db.damaged-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`;
    const kept = there && statSync(LIVE).size ? ` The damaged one is kept as ${aside}.` : "";
    if (copy) {
      // The copy is whole on this disk, and knows what it is, before anything moves. Then one rename puts it in place, so
      // wherever this is stopped, the next start finds either the damaged one or the copy.
      const back = join(PARTS, "back");
      copyFileSync(join(COPIED, copy), back);
      const db = new Database(back, { readwrite: true });
      set(db, "said", `The library was ${there ? "damaged" : "gone"}, so this is the copy made ${copy.slice(7, 17)} at ${copy.slice(18, 23).replace("-", ":")} UTC. What you added since then has to be added again, and what you removed, changed or moved is as it was. Look over what's on My apps and The house. Until you open them again, no app reads anything here.${kept}`);
      // Something may have been moved to Mine since, and that must not come undone.
      set(db, "shut", 1);
      db.close();
      if (kept) try { linkSync(LIVE, join(DATA, aside)); } catch { renameSync(LIVE, join(DATA, aside)); } // not every disk has links
      for (const end of ["-wal", "-shm"]) if (existsSync(LIVE + end)) renameSync(LIVE + end, join(DATA, aside + end));
      renameSync(back, LIVE);
    } else if (kept && live === "damaged") {
      for (const end of ["", "-wal", "-shm"]) if (existsSync(LIVE + end)) renameSync(LIVE + end, join(DATA, aside + end));
      said = `The library was damaged and there was no copy to go back to, so it starts empty.${kept}`;
    }
  }
  const db = open(16);
  // Written once and not at every start, so a full disk doesn't keep Recall from starting. An earlier Recall makes it its own number again.
  if (said || (db.query("PRAGMA user_version").get() as { user_version: number }).user_version !== 5) db.transaction(() => {
    // 0.1.0 held an address once. Now each shelf may have it, so that nobody learns from "it's here already" what's on another.
    const once = /UNIQUE \(kind, key\)/.test((db.query("SELECT sql FROM sqlite_master WHERE name = 'sources'").get() as { sql: string } | null)?.sql ?? "");
    if (once) db.run("ALTER TABLE sources RENAME TO before");
    db.run(SCHEMA);
    if (once) { db.run("INSERT INTO sources SELECT * FROM before"); db.run("DROP TABLE before"); }
    const has = (db.query("PRAGMA table_info(docs)").all() as { name: string }[]).map((c) => c.name);
    for (const [name, type] of [["heard", "TEXT NOT NULL DEFAULT ''"], ["wrote", "INTEGER"]]) if (!has.includes(name)) db.run(`ALTER TABLE docs ADD COLUMN ${name} ${type}`);
    furnish(db);
    if (said) set(db, "said", said);
    db.run("PRAGMA user_version = 5");
  })();
  db.close();
}

/** Every shelf has a place for notes and one for files, and The house its two pages. The first of each kind has no key, which is how 0.1.0 knows its own. */
function furnish(db: Database): void {
  const now = Date.now(), one = <T>(sql: string, ...args: (string | number)[]) => db.query(sql).get(...args) as T | null;
  const add = (kind: string, key: string, title: string, shelf: number) => db.query("INSERT INTO sources (id, kind, key, title, shared, added) VALUES (?, ?, ?, ?, ?, ?)").run(newId(db, "sources"), kind, key, title, shelf, now);
  for (const [kind, title] of [["notes", "Notes"], ["files", "Files"]]) for (const shelf of [MINE, APPS, HOUSE])
    if (!one("SELECT 1 FROM sources WHERE kind = ? AND shared = ? AND key <> ?", kind, shelf, TOLD)) add(kind, one("SELECT 1 FROM sources WHERE kind = ? AND key = ''", kind) ? crypto.randomUUID() : "", title, shelf);
  if (!one("SELECT 1 FROM sources WHERE key = ?", TOLD)) add("notes", TOLD, "Told to Jarvis", HOUSE);
  if (!one("SELECT 1 FROM docs WHERE key = ? AND state <> 'gone'", ABOUT)) db.query("INSERT INTO docs (id, source, key, title, type, state, added, changed) VALUES (?, (SELECT id FROM sources WHERE kind = 'notes' AND shared = ? AND key <> ?), ?, 'About this home', 'markdown', 'ready', ?, ?)").run(newId(db, "docs"), HOUSE, TOLD, ABOUT, now, now);
}

/** A number that isn't taken, and says nothing about how many others there are. */
export function newId(db: Database, table: "sources" | "docs" | "versions"): number {
  const taken = db.query(`SELECT 1 FROM ${table} WHERE id = ?1${table === "docs" ? " UNION SELECT 1 FROM removed WHERE id = ?1" : ""}`);
  for (;;) { const id = 100_000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9_900_000); if (!taken.get(id)) return id; }
}

/** When a copy was begun, which its name says, or 0 where that's still to come: the clock was wrong then. */
export function begun(copy: string): number {
  const at = Date.parse(copy.slice(7, 26).replace(/T(\d\d)-(\d\d)-(\d\d)/, "T$1:$2:$3") + "Z");
  return at > Date.now() + 300_000 ? 0 : at || 0;
}
/** The hourly copies, newest first, and last the ones from a wrong clock. */
export const copies = () => readdirSync(COPIED).filter((name) => /^recall-.*\.db$/.test(name)).sort().reverse().sort((a, b) => Number(!begun(a)) - Number(!begun(b)));

export function get<T>(db: Database, key: string): T | undefined {
  return (db.query("SELECT value FROM meta WHERE key = ?").get(key) as { value: T } | null)?.value;
}
export function set(db: Database, key: string, value: string | number | Uint8Array): void {
  db.query("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(key, value);
}

/** A repository's key: owner/name, owner/name@ref or owner/name@ref:folder. */
export function ofKey(key: string): { repo: string; ref: string; path: string } {
  const m = /^([^@:]+)(?:@([^:]+))?(?::(.*))?$/.exec(key)!;
  return { repo: m[1], ref: m[2] ?? "", path: m[3] ?? "" };
}

export type { Database };
