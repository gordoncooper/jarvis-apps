// The hourly copy: whole at one moment, made in a process of its own, since a live database can restore corrupt.

import { Database } from "bun:sqlite";
import { renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { COPIES } from "./config.ts";
import { COPIED, LIVE, copies } from "./store.ts";

const name = `recall-${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}.db`;
const part = join(COPIED, "part");
rmSync(part, { force: true });
const db = new Database(LIVE, { readwrite: true });
db.run("PRAGMA busy_timeout = 30000");
db.query("VACUUM INTO ?").run(part);
db.close();
renameSync(part, join(COPIED, name));
for (const old of copies().slice(COPIES)) rmSync(join(COPIED, old));
