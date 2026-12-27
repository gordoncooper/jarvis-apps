// The page's password. It lies beside the database and not in it: going back to a copy of the library then neither forgets
// it nor brings an old one back, and deleting the file is the way in for whoever forgot it.

import { timingSafeEqual } from "node:crypto";
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import { join } from "node:path";
import { DATA, NO_ROOM, Unreadable, noRoom } from "./config.ts";

const FILE = join(DATA, "password");
/** As long as a browser keeps a cookie. */
const STAYS = 400 * 24 * 3600;

/** `token` is what a device that signed in shows from then on. Another password makes another, so every device signs in again. */
type Kept = { hash: string; token: string };
let kept: Kept = { hash: "", token: "" }, seen = "";
/** What's in the file now, or null where there's none. One that makes no sense is a password nobody knows, and never none. */
function password(): Kept | null {
  const file = statSync(FILE, { throwIfNoEntry: false }), now = file ? `${file.ino} ${file.mtimeMs} ${file.size}` : "";
  if (!file) { seen = ""; return null; }
  if (now !== seen) {
    seen = now; kept = { hash: "", token: "" };
    try { const { hash, token } = JSON.parse(readFileSync(FILE, "utf8")) as Kept; if (hash && token) kept = { hash, token }; } catch { /* a password nobody knows */ }
  }
  return kept;
}

export const locked = (): boolean => password() !== null;

const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
/** Over https the cookie has a name that no other app's page on this domain can set, and only that one counts. */
const safe = (req: Request) => req.headers.get("x-forwarded-proto") === "https" || req.url.startsWith("https:"), named = (req: Request) => `${safe(req) ? "__Host-" : ""}recall=`;
/** Is this someone who may see every shelf? Everyone is, until there's a password. */
export function signedIn(req: Request): boolean {
  const now = password(), name = named(req);
  return !now || Boolean(now.token) && (req.headers.get("cookie") ?? "").split(/;\s*/).some((c) => c.startsWith(name) && same(Buffer.from(c.slice(name.length)), Buffer.from(now.token)));
}

/** The cookie that keeps a device signed in, or without a token signs it out. */
export const cookie = (req: Request, token = "") => `${named(req)}${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? STAYS : 0}${safe(req) ? "; Secure" : ""}`;
/** The same cookie again, for a device that's signed in: it lasts from now on. */
export const stays = (req: Request): Record<string, string> => { const now = password(); return now?.token && signedIn(req) ? { "set-cookie": cookie(req, now.token) } : {}; };

/** `may` is asked once more just before it's written: someone else may have set one meanwhile. Returns what signs this device in. */
export async function setPassword(text: unknown, may: () => boolean): Promise<string> {
  if (typeof text !== "string" || !text.trim()) throw new Unreadable("Type a password first.");
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url"), body = JSON.stringify({ hash: await Bun.password.hash(text), token }), part = `${FILE}.part`;
  if (!may()) throw new Unreadable("Someone else set a password just now. Sign in with it first.");
  try {
    const file = openSync(part, "w", 0o600);
    try { writeSync(file, body); fsyncSync(file); } finally { closeSync(file); }
    renameSync(part, FILE);
    return token;
  } catch (error) { rmSync(part, { force: true }); throw noRoom(error) ? new Unreadable(NO_ROOM) : error; }
}

let turn: Promise<unknown> = Promise.resolve(), waiting = 0, wrongs = 0;
/** What signs a device in, if this is the password. One try at a time, and each wrong one makes the next wait longer, up to ten seconds. */
export async function rightPassword(text: unknown): Promise<string> {
  if (waiting > 8) throw new Unreadable("Someone is trying one password after another. Wait a minute, then try again.");
  waiting++;
  const mine = turn.then(async () => { const now = password(); return now?.hash && typeof text === "string" && (await Bun.password.verify(text, now.hash).catch(() => false)) ? now.token : ""; });
  turn = mine.then((right) => { waiting--; wrongs = right ? 0 : wrongs + 1; return right ? undefined : Bun.sleep(Math.min(10_000, wrongs * 500)); });
  return mine;
}
