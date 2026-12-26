import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import type { Config } from "../config.js";
import type { Store } from "../storage/sqliteStore.js";
import { log } from "../util/log.js";

export type Kind = "agent" | "reader" | "admin" | "nobody";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const TOKEN_PREFIX = "tp_";
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** Wrong passwords allowed from one address before it has to wait. */
const FREE_GUESSES = 5;
const FIRST_WAIT_MS = 30_000;
const LONGEST_WAIT_MS = 3_600_000;

const sessions = new Map<string, { endsAt: number }>();
const guesses = new Map<string, { wrong: number; blockedUntil: number }>();
let setupCode: string | undefined;

export async function identify(req: IncomingMessage, parts: { config: Config; store: Store }) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return byToken(header.slice(7), parts.store);

  const cookie = /(?:^|;\s*)tp_session=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
  const session = cookie ? sessions.get(cookie) : undefined;
  if (cookie && session && session.endsAt > Date.now()) {
    if (parts.config.auth.session_sliding) session.endsAt = Date.now() + sessionLength(parts.config);
    if (req.method !== "GET") checkCsrf(req);
    return { id: clientAddress(req, parts.config), kind: "admin" as Kind };
  }
  if (parts.config.auth.public_dashboard && req.method === "GET") {
    return { id: clientAddress(req, parts.config), kind: "reader" as Kind };
  }
  throw new ApiError(401, "bad_token", "Sign in, or send a token.");
}

function byToken(token: string, store: Store) {
  const hash = createHash("sha256").update(token).digest();
  const row = store.db.prepare(`SELECT name, kind, ends_at FROM tokens WHERE hash = ?`).get(hash) as
    | { name: string; kind: Kind; ends_at: number | null }
    | undefined;
  if (!row || (row.ends_at !== null && row.ends_at < Date.now())) {
    throw new ApiError(401, "bad_token", "This token is not known here. Make a new one on the Agents page.");
  }
  return { id: row.name, kind: row.kind };
}

export function requireKind(caller: { kind: Kind }, ...allowed: Kind[]): void {
  if (!allowed.includes(caller.kind)) {
    throw new ApiError(403, "not_allowed", `This needs a token of kind ${allowed.join(" or ")}, yours is ${caller.kind}.`);
  }
}

/** The token is shown once and only its hash is kept. */
export function makeToken(store: Store, name: string, kind: Kind): string {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  store.db
    .prepare(`INSERT INTO tokens (hash, name, kind, made_at) VALUES (?, ?, ?, ?)`)
    .run(createHash("sha256").update(token).digest(), name, kind, Date.now());
  return token;
}

export function signIn(address: string, password: string, config: Config): string {
  const record = guesses.get(address) ?? { wrong: 0, blockedUntil: 0 };
  if (record.blockedUntil > Date.now()) {
    const seconds = Math.ceil((record.blockedUntil - Date.now()) / 1000);
    throw new ApiError(429, "slow_down", `Too many wrong passwords. Try again in ${seconds} s.`);
  }
  if (!passwordMatches(password, readFileSync(config.auth.password_file, "utf8"))) {
    record.wrong++;
    if (record.wrong >= FREE_GUESSES) {
      const wait = Math.min(FIRST_WAIT_MS * 2 ** (record.wrong - FREE_GUESSES), LONGEST_WAIT_MS);
      record.blockedUntil = Date.now() + wait;
    }
    guesses.set(address, record);
    throw new ApiError(401, "wrong_password", "That is not the password.");
  }
  guesses.delete(address);
  const id = randomBytes(24).toString("base64url");
  sessions.set(id, { endsAt: Date.now() + sessionLength(config) });
  return id;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64")}$${scryptSync(password, salt, 32, SCRYPT).toString("base64")}`;
}

function passwordMatches(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.trim().split("$");
  if (scheme !== "scrypt" || !salt || !hash) throw new Error("The password file is damaged. Delete it to run setup again.");
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, "base64"), 32, SCRYPT), Buffer.from(hash, "base64"));
}

export async function ensureSetupCode(auth: Config["auth"]): Promise<void> {
  if (existsSync(auth.password_file)) return;
  setupCode = randomBytes(4).toString("hex").replace(/(.{4})/, "$1-");
  log.info(`no password yet, setup code is ${setupCode}`);
}

export function finishSetup(code: string, password: string, auth: Config["auth"]): void {
  if (!setupCode || code !== setupCode) throw new ApiError(403, "wrong_code", "Look for the code in the server's log.");
  if (password.length < 10) throw new ApiError(422, "bad_request", "At least ten characters, please.", { field: "password" });
  writeFileSync(auth.password_file, hashPassword(password), { mode: 0o600 });
  setupCode = undefined;
}

function checkCsrf(req: IncomingMessage): void {
  const cookie = /(?:^|;\s*)tp_csrf=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
  if (!cookie || req.headers["x-tidepool-csrf"] !== cookie) {
    throw new ApiError(403, "csrf", "Reload the page and try again.");
  }
}

const sessionLength = (config: Config) => config.auth.session_hours * 3_600_000;

function clientAddress(req: IncomingMessage, config: Config): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (config.server.trust_proxy && typeof forwarded === "string") return forwarded.split(",").at(-1)!.trim();
  return req.socket.remoteAddress ?? "unknown";
}
