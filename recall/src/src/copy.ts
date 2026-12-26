// The hourly copy: whole at one moment, made in a process of its own, since a live database can restore corrupt.
// Ends with 3 where there's no room for it.

import { Database } from "bun:sqlite";
import { renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { COPIES, free, noRoom, spare } from "./config.ts";
import { COPIED, LIVE, PARTIAL, copies } from "./store.ts";

const name = `recall-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.db`;
rmSync(PARTIAL, { force: true });
// Older copies make way for the new one where that's enough, but the newest never does.
const size = (path: string) => statSync(path).size, old = copies().slice(1).map((name) => join(COPIED, name));
let room = free() - spare() - size(LIVE);
if (room + old.reduce((sum, path) => sum + size(path), 0) < 0) process.exit(3);
for (let path; room < 0 && (path = old.pop()); ) { room += size(path); rmSync(path); }
try {
  const db = new Database(LIVE, { readwrite: true });
  db.run("PRAGMA busy_timeout = 30000");
  db.query("VACUUM INTO ?").run(PARTIAL);
  db.close();
  renameSync(PARTIAL, join(COPIED, name));
} catch (error) {
  // Half a copy only takes the room the library needs.
  rmSync(PARTIAL, { force: true });
  if (noRoom(error)) process.exit(3);
  throw error;
}
for (const name of copies().slice(COPIES)) rmSync(join(COPIED, name));
