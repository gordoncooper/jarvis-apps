// The hourly copy: whole at one moment, made in a process of its own, since a live database can restore corrupt.
// Ends with 3 where there's no room for it.

import { Database } from "bun:sqlite";
import { renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { COPIES, free, noRoom, spare } from "./config.ts";
import { COPIED, LIVE, PARTIAL, copies } from "./store.ts";

const hasMeta = (db: Database) => Boolean(db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").get());
const name = `recall-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.db`;
/** Recall, which began this, ended meanwhile. Then the copy ends too, and has nothing to say. */
const parent = Number(process.argv[2]) || process.ppid, left = () => process.ppid !== parent;
if (left()) process.exit(1);
rmSync(PARTIAL, { force: true });
const size = (path: string) => statSync(path).size;
if (!size(LIVE)) process.exit(1);
let db: Database | undefined;
try {
  db = new Database(LIVE, { readwrite: true });
  db.run("PRAGMA busy_timeout = 30000");
  if (!hasMeta(db)) { db.close(); process.exit(1); }
  // Older copies make way for the new one where that's enough, but the newest never does.
  const old = copies().slice(1).map((name) => join(COPIED, name));
  let room = free() - spare() - size(LIVE);
  if (room + old.reduce((sum, path) => sum + size(path), 0) < 0) { db.close(); process.exit(3); }
  for (let path; room < 0 && (path = old.pop()); ) { room += size(path); rmSync(path); }
  db.query("VACUUM INTO ?").run(PARTIAL);
  db.close();
  db = undefined;
  if (left()) throw new Error("left");
  const made = new Database(PARTIAL, { readonly: true });
  const whole = hasMeta(made);
  made.close();
  if (!whole) { rmSync(PARTIAL, { force: true }); process.exit(1); }
  renameSync(PARTIAL, join(COPIED, name));
} catch (error) {
  db?.close();
  // Half a copy only takes the room the library needs.
  rmSync(PARTIAL, { force: true });
  if (left()) process.exit(1);
  if (noRoom(error)) process.exit(3);
  throw error;
}
for (const name of copies().slice(COPIES)) rmSync(join(COPIED, name));
