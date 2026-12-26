// The town's one process: it keeps the clock, asks the model, writes the records and shows the
// town to whoever is looking.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { ServerWebSocket } from "bun";
import { prelive } from "./town/begin.ts";
import { Runner } from "./town/runner.ts";
import { Town } from "./town/town.ts";
import type { Live, Pace } from "./town/view.ts";
import { Model } from "./server/model.ts";
import { LaterRecords, Records } from "./server/store.ts";

const log = (line: string): void => console.log(`${new Date().toISOString()} ${line}`);
const { PORT = "8080", DATA = "./data", WWW = "./dist", MODEL_URL = "", TALK_URL = "", SEED = "", BEAT_MS = "500" } = process.env;

// ---------------------------------------------------------------- the page, held in memory

const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", svg: "image/svg+xml", woff2: "font/woff2", json: "application/json", webmanifest: "application/manifest+json" };
interface File { body: Uint8Array<ArrayBuffer>; zip: Uint8Array<ArrayBuffer> | null; type: string; tag: string; lasting: boolean }
const files = new Map<string, File>();
const read = (dir: string): void => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { read(path); continue; }
    const body = new Uint8Array(readFileSync(path));
    const ext = name.split(".").pop() ?? "";
    files.set(`/${relative(WWW, path)}`, { body, zip: ext === "woff2" ? null : Bun.gzipSync(body, { level: 9 }), type: TYPES[ext] ?? "application/octet-stream", tag: `"${Bun.hash(body).toString(36)}"`, lasting: /-[A-Z0-9]{8}\./.test(name) });
  }
};
if (existsSync(WWW)) read(WWW);

const GUARD = {
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
};

function page(request: Request, path: string): Response {
  const file = files.get(path === "/" ? "/index.html" : path);
  if (!file) return new Response("Nothing here.", { status: 404, headers: GUARD });
  const headers: Record<string, string> = { ...GUARD, "Content-Type": file.type, ETag: file.tag, "Cache-Control": file.lasting ? "public, max-age=31536000, immutable" : "no-cache", Vary: "Accept-Encoding" };
  if (request.headers.get("If-None-Match") === file.tag) return new Response(null, { status: 304, headers });
  if (file.zip && /\bgzip\b/.test(request.headers.get("Accept-Encoding") ?? "")) return new Response(file.zip, { headers: { ...headers, "Content-Encoding": "gzip" } });
  return new Response(file.body, { headers });
}

// ---------------------------------------------------------------- the town

const records = (() => {
  try { return new Records(DATA, log); } catch (error) {
    if (!(error instanceof LaterRecords)) throw error;
    log(error.message);
    process.exit(1);
  }
})();
const kept = records.load();
// An env that provides no model leaves the address at a name that can't exist.
const modelAt = (url: string): Model | null => (url && !/\.invalid(?::\d+)?\/*$/.test(url) ? new Model(url.replace(/\/+$/, "")) : null);
const thinker = modelAt(MODEL_URL);
/** For visitors' words alone, where the env gives them a line of their own. */
const talker = modelAt(TALK_URL) ?? thinker;
let town: Town;
if (kept) {
  town = Town.load(kept, thinker !== null);
  log(`the town goes on from day ${town.day + 1}`);
} else {
  const seed = SEED ? Number(SEED) : crypto.getRandomValues(new Uint32Array(1))[0]!;
  town = Town.begin(seed);
  prelive(town);
  log(`a new town, from seed ${seed}`);
}

const looking = new Set<ServerWebSocket<unknown>>();
const MOST = 48;
const runner = new Runner(town, records, thinker, (live: Live) => {
  if (!looking.size) return;
  const text = JSON.stringify(live);
  for (const ws of looking) if (ws.getBufferedAmount() < 1_000_000) ws.send(text); else ws.close(1013, "too slow");
}, undefined, talker);
runner.note = log;
const paceKept = records.note("pace");
if (paceKept === "slow" || paceKept === "even" || paceKept === "brisk") runner.pace = paceKept;
let last = performance.now();
runner.fault = (error) => log(`${runner.unsaved ? "the records could not be saved, and will be tried again" : `a minute went wrong (${runner.faults} in a row)`}: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
runner.save();
const beat = setInterval(() => {
  const now = performance.now();
  runner.step((now - last) / 1000);
  last = now;
}, Number(BEAT_MS));

let copied = 0;
const copying = setInterval(() => {
  if (performance.now() - copied < 3_600_000) return;
  copied = performance.now();
  try { runner.save(); records.copy(Date.now()); } catch (error) { log(`the hourly copy failed: ${String(error)}`); }
}, 30_000);

// ---------------------------------------------------------------- asking and answering

const json = (value: unknown, status = 200): Response => Response.json(value, { status, headers: { ...GUARD, "Cache-Control": "no-store" } });

/** Another site's page may not talk to the town through someone's browser. */
const ours = (request: Request): boolean => {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try { return new URL(origin).host === (request.headers.get("X-Forwarded-Host") ?? request.headers.get("Host")); } catch { return false; }
};

async function asked(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  const got = JSON.parse(text) as unknown;
  return typeof got === "object" && got !== null ? got as Record<string, unknown> : {};
}

const hello = (): string => JSON.stringify({ ...runner.hello(), page: files.get("/index.html")?.tag ?? "" } satisfies Live);

const server = Bun.serve({
  port: Number(PORT),
  hostname: "0.0.0.0",
  idleTimeout: 120,
  maxRequestBodySize: 4096,
  async fetch(request, self) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    try {
      if (url.pathname === "/healthz") return new Response(runner.faults > 100 ? "stopped\n" : "ok\n", { status: runner.faults > 100 ? 500 : 200 });
      if (url.pathname === "/live") {
        if (!ours(request)) return json({ why: "Not from there." }, 403);
        if (looking.size >= MOST) return json({ why: "The town is full of visitors." }, 503);
        return self.upgrade(request, { data: undefined }) ? undefined : json({ why: "This address speaks WebSocket." }, 400);
      }
      if (parts[0] !== "api") return request.method === "GET" || request.method === "HEAD" ? page(request, url.pathname) : json({ why: "No." }, 405);
      const n = Number(parts[2]);
      if (request.method === "GET") {
        if (parts[1] === "town") return json(runner.hello());
        if (parts[1] === "card") { const card = runner.card(parts[2] ?? ""); return card ? json(card) : json({ why: "Nobody by that name." }, 404); }
        if (parts[1] === "paper" && Number.isInteger(n)) { const it = records.paper(n); return it ? json(it) : json({ why: "No such issue." }, 404); }
        if (parts[1] === "papers") return json(records.papers(Number(url.searchParams.get("before") ?? 1e9) || 1e9, 40));
        if (parts[1] === "since" && Number.isInteger(n)) return json(runner.since(n));
        if (parts[1] === "about") return json({ day: town.day, bytes: records.size(), tally: runner.about(), mind: runner.mind(), memory: process.memoryUsage().rss, watchers: looking.size });
      }
      if (request.method === "POST") {
        if (!ours(request)) return json({ why: "Not from there." }, 403);
        const body = await asked(request);
        if (parts[1] === "say") return json(await runner.say(String(body.who), String(body.text ?? "").slice(0, 300)));
        if (parts[1] === "drop") return json(runner.drop(String(body.kind), typeof body.note === "string" ? body.note : undefined));
        if (parts[1] === "pace" && ["slow", "even", "brisk"].includes(String(body.pace))) { runner.pace = body.pace as Pace; records.note("pace", runner.pace); for (const ws of looking) ws.send(JSON.stringify({ t: runner.hello().t, rate: runner.rate(), pace: runner.pace })); return json({}); }
      }
      return json({ why: "Nothing here." }, 404);
    } catch (error) {
      if (error instanceof SyntaxError) return json({ why: "That wasn't JSON." }, 400);
      log(`${request.method} ${url.pathname}: ${String(error)}`);
      return json({ why: "Something went wrong." }, 500);
    }
  },
  websocket: {
    maxPayloadLength: 1024,
    idleTimeout: 60,
    open(ws) { looking.add(ws); runner.watchers = looking.size; ws.send(hello()); },
    // A page in a pocket still holds its socket; it says so, and the town slows down for it.
    message(ws, message) { if (message === "away") looking.delete(ws); else if (message === "back" && !looking.has(ws)) { looking.add(ws); ws.send(hello()); } runner.watchers = looking.size; },
    close(ws) { looking.delete(ws); runner.watchers = looking.size; },
  },
});
log(`listening on ${server.port}${thinker ? talker === thinker ? "" : ", with a line of their own for visitors" : `, with no model: the town uses its own wits${talker ? ", but for visitors" : ""}`}`);

const stop = (): void => {
  clearInterval(beat);
  clearInterval(copying);
  void server.stop(true);
  try { runner.save(); } finally { records.close(); }
  log("the town is asleep");
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
