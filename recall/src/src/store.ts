// The one database: what's in the library, its words, its meaning, and what is still to do. The states are the queue,
// so a restart carries on where it stopped.

import { Database } from "bun:sqlite";
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "./config.ts";

export type SourceKind = "notes" | "files" | "repo" | "page";
/** `tries` counts the times Recall stopped while reading it, `fails` the times it couldn't be read since it last could. */
/** `waiting` is to be read, `ready` was, `failed` couldn't be, `gone` is being removed. */
export type State = "waiting" | "reading" | "ready" | "failed" | "gone";
export type Source = {
  id: number; kind: SourceKind; key: string; title: string; shared: number; state: State; problem: string; note: string; tag: string;
  added: number; checked: number; changed: number; next: number; tries: number; fails: number; total: number; done: number; skipped: string;
};
export type Doc = {
  id: number; source: number; key: string; title: string; type: string; file: string; bytes: number; hash: string; state: State; problem: string; note: string;
  pieces: number; lines: number; outline: string; added: number; changed: number; tries: number;
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, shared INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'ready', problem TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', tag TEXT NOT NULL DEFAULT '',
  added INTEGER NOT NULL, checked INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0, fails INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, skipped TEXT NOT NULL DEFAULT '', UNIQUE (kind, key));
CREATE TABLE IF NOT EXISTS docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, source INTEGER NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, type TEXT NOT NULL DEFAULT '', file TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL DEFAULT 0, hash TEXT NOT NULL DEFAULT '', state TEXT NOT NULL, problem TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  pieces INTEGER NOT NULL DEFAULT 0, lines INTEGER NOT NULL DEFAULT 0, outline TEXT NOT NULL DEFAULT '', added INTEGER NOT NULL, changed INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0);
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

/** Damaged, or empty where it shouldn't be. Anything else that goes wrong, such as a full disk, is thrown: it says nothing about the data. */
function damaged(path: string): boolean {
  if (!statSync(path).size) return true;
  try {
    const db = new Database(path, { readwrite: true });
    try { return (db.query("PRAGMA quick_check(1)").get() as { quick_check: string }).quick_check !== "ok"; } finally { db.close(); }
  } catch (error) {
    // SQLITE_ERROR is a schema that can't be read.
    if (/CORRUPT|NOTADB|^SQLITE_ERROR$/.test(String((error as { code?: string }).code))) return true;
    throw error;
  }
}

/** Makes the folders and the tables. A database that came back damaged is set aside for the newest copy that's whole. */
export function prepare(): void {
  for (const folder of [DATA, FILES, PARTS, COPIED]) mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(PARTS)) rmSync(join(PARTS, name), { force: true, recursive: true });
  for (const end of ["", "-journal"]) rmSync(PARTIAL + end, { force: true });
  const there = existsSync(LIVE);
  let said = "";
  if (there ? damaged(LIVE) : copies().length) {
    const copy = copies().find((name) => !damaged(join(COPIED, name))), aside = `recall.db.damaged-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}`;
    const kept = there && statSync(LIVE).size ? ` The damaged one is kept as ${aside}.` : "";
    if (copy) {
      // The copy is whole on this disk, and knows what it is, before anything moves. Then one rename puts it in place, so
      // wherever this is stopped, the next start finds either the damaged one or the copy.
      const back = join(PARTS, "back");
      copyFileSync(join(COPIED, copy), back);
      const db = new Database(back, { readwrite: true });
      set(db, "said", `The library was ${there ? "damaged" : "gone"}, so this is the copy made ${copy.slice(7, 17)} at ${copy.slice(18, 23).replace("-", ":")} UTC. What you added since then has to be added again, and what you removed or changed is as it was. Notes and files aren't shared with other apps until you switch that on again.${kept}`);
      // Sharing may have been switched off since, and that must not come undone.
      db.run("UPDATE sources SET shared = 0 WHERE kind IN ('notes', 'files')");
      db.close();
      if (kept) try { linkSync(LIVE, join(DATA, aside)); } catch { renameSync(LIVE, join(DATA, aside)); } // not every disk has links
      for (const end of ["-wal", "-shm"]) if (existsSync(LIVE + end)) renameSync(LIVE + end, join(DATA, aside + end));
      renameSync(back, LIVE);
    } else if (kept) {
      for (const end of ["", "-wal", "-shm"]) if (existsSync(LIVE + end)) renameSync(LIVE + end, join(DATA, aside + end));
      said = `The library was damaged and there was no copy to go back to, so it starts empty.${kept}`;
    }
  }
  const db = open(16);
  // Written once and not at every start, so a full disk doesn't keep Recall from starting.
  if (said || (db.query("PRAGMA user_version").get() as { user_version: number }).user_version !== 2) db.transaction(() => {
    db.run(SCHEMA);
    const add = db.query("INSERT OR IGNORE INTO sources (kind, key, title, added) VALUES (?, '', ?, ?)");
    add.run("notes", "Notes", Date.now());
    add.run("files", "Files", Date.now());
    if (said) set(db, "said", said);
    db.run("PRAGMA user_version = 2");
  })();
  db.close();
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
