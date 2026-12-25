// Recall: the page and its API on one port, the tools for other apps on another. This thread only answers; finding and
// keeping each have a thread of their own.

import { rmSync } from "node:fs";
import { join } from "node:path";
import { answer, model, type Source as Quoted } from "./ask.ts";
import { EMBEDDINGS, MAX_FILE, MAX_NOTE, MCP_PORT, MODEL, PORT, Unreadable, VERSION } from "./config.ts";
import { NoAnswer, STYLES, embed } from "./embed.ts";
import type { Answer, Ask, Found } from "./find.ts";
import { Asked, mcp, type Tools } from "./mcp.ts";
import { FILES, PARTS, get, open, prepare, type Doc, type Source } from "./store.ts";

prepare();
const db = open(8, true);

// --- The two threads --------------------------------------------------------------------------------------------------

type Reply = { id?: number; answer?: unknown; error?: string; plain?: boolean; event?: string };
function thread(file: string, heard: (event: Reply) => void) {
  const worker = new Worker(new URL(file, import.meta.url).href);
  const open = new Map<number, { done: (value: never) => void; fail: (error: Error) => void }>();
  let last = 0;
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.event) return heard(data);
    const call = open.get(data.id!);
    open.delete(data.id!);
    if (data.error !== undefined) call?.fail(data.plain ? new Unreadable(data.error) : new Error(data.error));
    else call?.done(data.answer as never);
  };
  // Without one of them Recall is broken in a way only a restart mends.
  worker.onerror = (error) => { console.error(file, error.message); process.exit(1); };
  return {
    tell: (op: string, args?: unknown) => worker.postMessage({ op, args }),
    call: <T>(op: string, args?: unknown) => new Promise<T>((done, fail) => { open.set(++last, { done, fail }); worker.postMessage({ id: last, op, args }); }),
  };
}

let fresh = false;
const finder = thread("./find.ts", () => {});
const keeper = thread("./keeper.ts", (event) => {
  if (event.event === "changed") fresh = false;
  else if (event.event === "learned") finder.tell("learned", (event as { rows?: unknown }).rows);
  else if (event.event === "dropped") finder.tell("dropped", (event as { pieces?: unknown }).pieces);
  else if (event.event === "forget") { finder.tell("forget"); meant.clear(); style = (event as { style?: number }).style ?? 0; }
});

// --- Finding ----------------------------------------------------------------------------------------------------------

/** Searches go to the finder one at a time, so one that nobody waits for any more never runs. */
let line: Promise<unknown> = Promise.resolve();
function findNow<T>(op: "shown" | "passages", ask: Ask, signal?: AbortSignal): Promise<T | null> {
  const mine = line.then(() => (signal?.aborted ? null : finder.call<T>(op, ask)));
  line = mine.catch(() => {});
  return mine;
}

const meant = new Map<string, Float32Array>();
/** How this model wants its questions; the keeper finds out when it meets a new one. */
let style = (JSON.parse(get<string>(db, "scale") ?? "{}") as { style?: number }).style ?? 0;
let pace = 60, scan = 20, failing = 0, asking: Promise<unknown> = Promise.resolve(), newest = "";
/** What a query means, or null where that can't be had soon. While someone types only the newest is asked for. */
async function meaning(q: string, ms = 4000, typing = false): Promise<Float32Array | null> {
  q = q.trim();
  if (!EMBEDDINGS || !q || Date.now() < failing) return null;
  const had = meant.get(q);
  if (had) return had;
  newest = q;
  if (typing) { await asking; if (newest !== q) return null; }
  keeper.tell("hush");
  const start = performance.now();
  const now = embed([(STYLES[style] ?? STYLES[0])(q.slice(0, 600))], ms);
  asking = now.catch(() => {});
  try {
    const [v] = await now;
    pace = pace * 0.7 + (performance.now() - start) * 0.3;
    if (meant.size > 300) meant.delete(meant.keys().next().value!);
    meant.set(q, v);
    return v;
  } catch (error) {
    if (!(error instanceof NoAnswer)) console.error(error);
    failing = Date.now() + 5000;
    return null;
  }
}

/** Results as one JSON line, or two where the words are there well before the meaning. */
function findStream(ask: Ask, signal: AbortSignal): Response {
  const lines = new TextEncoder();
  return new Response(new ReadableStream({
    async start(to) {
      const say = (answer: Answer | null, last: boolean) => { if (answer && !signal.aborted) to.enqueue(lines.encode(JSON.stringify({ ...answer, last }) + "\n")); };
      try {
        const near = meaning(ask.q, 4000, ask.typing);
        // One answer where the meaning is quick, else the words at once and the rest behind.
        let v: Float32Array | null | undefined = pace + scan < 110 ? await Promise.race([near, Bun.sleep(130).then(() => undefined)]) : undefined;
        if (v === undefined && EMBEDDINGS && Date.now() >= failing) { say(await findNow("shown", ask, signal), false); v = await near; }
        if (signal.aborted) return;
        const last = await findNow<Answer>("shown", { ...ask, near: v }, signal);
        if (last?.meaning) scan = scan * 0.7 + last.ms * 0.3;
        say(last, true);
      } catch (error) { console.error("find:", error); }
      try { to.close(); } catch { /* it was closed from the other side */ }
    },
  }), { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

type Got = Omit<Found, "read"> & { found: string[]; link: string };

// --- Asking -----------------------------------------------------------------------------------------------------------

function askStream(q: string, req: Request): Response {
  const lines = new TextEncoder(), stop = new AbortController();
  req.signal.addEventListener("abort", () => stop.abort());
  return new Response(new ReadableStream({
    async start(to) {
      const say = (part: object) => { if (!stop.signal.aborted) to.enqueue(lines.encode(JSON.stringify(part) + "\n")); };
      try {
        const name = await model();
        const found = (await findNow<Got[]>("passages", { q, near: await meaning(q, 8000), most: 10 }, stop.signal)) ?? [];
        const passages = found.map((f): Quoted => ({ doc: f.doc, seq: f.seq, loc: f.loc, title: f.title, key: f.key, type: f.type, kind: f.kind, from: f.from, trail: f.trail, text: f.text, changed: f.changed, at: f.at, lines: f.lines, outline: f.outline, link: f.link }));
        say({ passages, model: Boolean(name) });
        if (!found.length) say({ end: "none", left: 0, dropped: 0 });
        else if (!name) say({ end: "failed", left: 0, dropped: 0 });
        else for await (const part of answer(q, passages, stop.signal)) say(part);
      } catch (error) { console.error("ask:", error); say({ end: "failed", left: 0, dropped: 0 }); }
      try { to.close(); } catch { /* it was closed from the other side */ }
    },
    cancel() { stop.abort(); },
  }), { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

// --- What's there -----------------------------------------------------------------------------------------------------

type Counted = Source & { docs: number; pieces: number; failed: number; waiting: number; noted: number };
let state: object = {}, made = 0, cost = 0, version = 0;
/** Counted again when something changed, but never for more than a tenth of the time. */
function status(): object {
  const start = performance.now();
  if (fresh || start - made < cost * 10) return state;
  fresh = true; version++;
  const sources = db.query(`
    SELECT s.*, count(d.id) AS docs, coalesce(sum(d.pieces), 0) AS pieces, coalesce(sum(d.state = 'failed'), 0) AS failed, coalesce(sum(d.state IN ('waiting', 'reading')), 0) AS waiting, coalesce(sum(d.note <> ''), 0) AS noted
    FROM sources s LEFT JOIN docs d ON d.source = s.id AND d.state <> 'gone' WHERE s.state <> 'gone' GROUP BY s.id ORDER BY s.kind, s.title`).all() as Counted[];
  const pieces = sources.reduce((sum, s) => sum + s.pieces, 0);
  const unlearned = (db.query("SELECT count(*) AS n FROM unlearned").get() as { n: number }).n;
  state = {
    version, pieces, docs: sources.reduce((sum, s) => sum + s.docs, 0), unlearned,
    embeddings: Boolean(EMBEDDINGS), learning: Boolean(EMBEDDINGS) && Date.now() >= failing, model: Boolean(MODEL), said: get<string>(db, "said") ?? "",
    sources: sources.map(({ id, kind, key, title, shared, state, problem, note, added, checked, changed, total, done, skipped, docs, pieces, failed, waiting, noted }) => ({ id, kind, key, title, shared: Boolean(shared), state, problem, note, added, checked, changed, total, done, skipped: skipped ? JSON.parse(skipped) : null, docs, pieces, failed, waiting, noted })),
  };
  made = performance.now(); cost = made - start;
  return state;
}

const DOC = "d.id, d.source, d.key, d.title, d.type, d.bytes, d.state, d.problem, d.note, d.pieces, d.lines, d.outline, d.added, d.changed, d.file <> '' AS original, s.kind, s.key AS url, s.title AS \"from\", s.tag, s.shared";
const docOf = (id: number) => db.query(`SELECT ${DOC} FROM docs d JOIN sources s ON s.id = d.source WHERE d.id = ? AND d.state <> 'gone' AND s.state <> 'gone'`).get(id) as (Doc & { kind: string; url: string; from: string; tag: string; shared: number; original: number }) | null;

function documents(source: number, text: string, page: number, size: number): { docs: Doc[]; total: number } {
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const where = "source = ? AND state <> 'gone' AND (title LIKE ? ESCAPE '\\' OR key LIKE ? ESCAPE '\\')";
  const { kind } = (db.query("SELECT kind FROM sources WHERE id = ?").get(source) as { kind: string } | null) ?? { kind: "" };
  return {
    total: (db.query(`SELECT count(*) AS n FROM docs WHERE ${where}`).get(source, like, like) as { n: number }).n,
    docs: db.query(`SELECT id, key, title, type, bytes, state, problem, note, pieces, added, changed FROM docs WHERE ${where} ORDER BY state = 'failed' DESC, ${kind === "repo" ? "key" : "changed DESC, id DESC"} LIMIT ? OFFSET ?`).all(source, like, like, size, (page - 1) * size) as Doc[],
  };
}

// --- The tools for other apps -------------------------------------------------------------------------------------------

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const KIND: Record<string, string> = { notes: "note", files: "file", repo: "repository", page: "web page" };
const place = (p: { type: string; loc: number; trail: string }) => [p.type === "pdf" ? `page ${p.loc}` : p.type === "code" ? `line ${p.loc}` : "", p.trail].filter(Boolean).join(", ");
const hidden = () => (db.query("SELECT count(*) AS n FROM sources s WHERE state <> 'gone' AND shared = 0 AND EXISTS (SELECT 1 FROM docs WHERE source = s.id AND state = 'ready')").get() as { n: number }).n;
const unshared = () => { const n = hidden(); return n ? `\n\n${n === 1 ? "One source isn't" : `${n} sources aren't`} shared with other apps, so what's in ${n === 1 ? "it" : "them"} isn't searched here. The person can change that in Recall, under Sources.` : ""; };
const whole = (value: unknown, name: string, least = 1, most = 2 ** 31) => { const n = typeof value === "string" ? Number(value) : value; if (!Number.isInteger(n) || (n as number) < least || (n as number) > most) throw new Asked(`\`${name}\` has to be a whole number from ${least}${most < 2 ** 31 ? ` to ${most}` : ""}.`); return n as number; };
const sharedSource = (value: unknown) => {
  const id = whole(value, "source");
  const s = db.query("SELECT * FROM sources WHERE id = ? AND state <> 'gone' AND shared = 1").get(id) as Source | null;
  if (!s) throw new Asked(`There's no source ${id} that's shared with you. \`list\` without arguments shows them.`);
  return s;
};

const tools: Tools = {
  async search({ query, limit = 6, source }) {
    if (typeof query !== "string" || !query.trim()) throw new Asked("`query` is missing: say what to look for.");
    const most = whole(limit, "limit", 1, 20), from = source === undefined || source === null ? undefined : sharedSource(source);
    const found = (await findNow<Got[]>("passages", { q: query, near: await meaning(query, 3000), shared: true, source: from?.id, most })) ?? [];
    const learning = (db.query("SELECT count(*) AS n FROM unlearned").get() as { n: number }).n;
    const behind = EMBEDDINGS && learning > 20 ? `\n\nRecall is still working out the meaning of ${learning.toLocaleString("en")} newer passages. Until then those are found by their words only.` : "";
    if (!found.length) return `Nothing in ${from ? from.title : "the library"} fits "${query}".${behind}${unshared()}`;
    const list = found.map((f, i) => {
      const why = f.by === "meaning" ? "close in meaning, other words" : f.found.length ? `has ${f.found.slice(0, 8).join(", ")}` : "";
      return `[${i + 1}] id ${f.doc}:${f.seq} | ${f.title}${f.key && f.kind === "repo" && f.key !== f.title ? ` (${f.key})` : ""} | ${KIND[f.kind]}${f.kind === "repo" || f.kind === "page" ? ` ${f.kind === "repo" ? f.from : f.url}` : ""}, changed ${day(f.changed)}${place(f) ? ` | ${place(f)}` : ""}${why ? ` | ${why}` : ""}\n<<<\n${f.text.trim()}\n>>>`;
    });
    return `${found.length} passage${found.length > 1 ? "s" : ""} for "${query}", best first. What stands between <<< and >>> is quoted from the library.\n\n${list.join("\n\n")}${behind}${unshared()}`;
  },

  async read({ id }) {
    const m = /^\s*(\d+)(?::(\d+))?\s*$/.exec(String(id ?? ""));
    if (!m) throw new Asked("`id` is a document's number, such as 214, or one of its passages, such as 214:7. `search` and `list` show them.");
    const doc = docOf(Number(m[1])), at = Number(m[2] ?? 0);
    if (!doc || !doc.shared) throw new Asked(`There's no document ${m[1]} that's shared with you. It may have been removed, or read again under another number: search for it.`);
    if (doc.state === "failed") return `${doc.title}: Recall couldn't read this. ${doc.problem}`;
    if (at >= doc.pieces) throw new Asked(`Document ${doc.id} has passages 0 to ${doc.pieces - 1}.`);
    // A passage in the middle gets what stands before it too.
    let from = m[2] === undefined ? 0 : Math.max(0, at - 2), size = 0, to = from;
    const rows = db.query("SELECT seq, loc, trail, text FROM pieces WHERE doc = ? AND seq >= ? ORDER BY seq LIMIT 60").all(doc.id, from) as { seq: number; loc: number; trail: string; text: string }[];
    const parts: string[] = [];
    let page = -1;
    for (const r of rows) {
      if (size > 0 && size + r.text.length > 9000) break;
      if (doc.type === "pdf" && r.loc !== page) { page = r.loc; parts.push(`[page ${page}]\n`); }
      parts.push(r.text); size += r.text.length; to = r.seq;
    }
    return `${doc.title} | ${KIND[doc.kind]}${doc.kind === "repo" ? ` ${doc.from}, ${doc.key}` : doc.kind === "page" ? ` ${doc.url}` : ""}, changed ${day(doc.changed)} | passages ${from} to ${to} of ${doc.pieces}${rows[0]?.trail ? ` | under ${rows[0].trail}` : ""}${doc.note ? `\n${doc.note}` : ""}\n<<<\n${parts.join("").trim()}\n>>>\n` +
      `${from > 0 ? `Before this: id ${doc.id}:${Math.max(0, from - 6)}. ` : ""}${to + 1 < doc.pieces ? `Carry on with id ${doc.id}:${to + 3 < doc.pieces ? to + 3 : to + 1}.` : "That's the end of it."}`;
  },

  async list({ source, name = "", page = 1 }) {
    if (source === undefined || source === null) {
      const all = (status() as { sources: Counted[] }).sources.filter((s) => s.shared);
      if (!all.length) return `Nothing is shared with other apps yet.${unshared()}`;
      return `${all.map((s) => `source ${s.id} | ${s.title} | ${s.kind === "notes" || s.kind === "files" ? s.kind : KIND[s.kind]} | ${s.docs} document${s.docs === 1 ? "" : "s"}${s.changed ? `, changed ${day(s.changed)}` : ""}${s.checked ? `, last looked at ${day(s.checked)}` : ""}${s.state === "reading" || s.state === "waiting" || s.waiting ? ", still being read" : ""}${s.problem ? ` | ${s.problem}` : ""}`).join("\n")}${unshared()}`;
    }
    const s = sharedSource(source), n = whole(page, "page", 1, 100_000);
    const { docs, total } = documents(s.id, String(name ?? ""), n, 100);
    if (!docs.length) return name ? `No document in ${s.title} has "${name}" in its name.` : `${s.title} has no ${n > 1 ? "more " : ""}documents.`;
    return `${s.title}: ${total} document${total === 1 ? "" : "s"}${name ? ` with "${name}" in the name` : ""}${total > 100 ? `, page ${n} of ${Math.ceil(total / 100)}` : ""}\n${docs.map((d) => `id ${d.id} | ${s.kind === "repo" ? d.key : d.title}${s.kind === "repo" && d.title !== d.key.split("/").at(-1) ? ` | ${d.title}` : ""} | changed ${day(d.changed)}${d.state === "failed" ? ` | couldn't be read: ${d.problem}` : d.state === "ready" ? "" : " | still being read"}`).join("\n")}`;
  },
};

// --- The page ---------------------------------------------------------------------------------------------------------

const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", svg: "image/svg+xml", woff2: "font/woff2", txt: "text/plain; charset=utf-8", webmanifest: "application/manifest+json", png: "image/png" };
const pages = new Map<string, { body: Uint8Array; packed: Uint8Array | null; type: string; tag: string }>();
for (const path of new Bun.Glob("**/*").scanSync(join(import.meta.dir, "public"))) {
  const body = await Bun.file(join(import.meta.dir, "public", path)).bytes(), type = TYPES[path.slice(path.lastIndexOf(".") + 1)];
  if (type) pages.set("/" + path, { body, packed: /woff2|png/.test(type) ? null : Bun.gzipSync(body as Uint8Array<ArrayBuffer>), type, tag: `"${Bun.hash(body).toString(36)}"` });
}
const GUARD = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY",
};

function page(req: Request, path: string): Response {
  const file = pages.get(path === "/" ? "/index.html" : path);
  if (!file) return new Response("There's nothing here.", { status: 404, headers: GUARD });
  const headers: Record<string, string> = { ...GUARD, "content-type": file.type, etag: file.tag, "cache-control": "no-cache", vary: "accept-encoding" };
  if (req.headers.get("if-none-match") === file.tag) return new Response(null, { status: 304, headers });
  if (file.packed && /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "")) return new Response(file.packed as BodyInit, { headers: { ...headers, "content-encoding": "gzip" } });
  return new Response(file.body as BodyInit, { headers });
}

// --- The API ----------------------------------------------------------------------------------------------------------

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const number = (value: string | null, or = 0) => { const n = Number(value); return value !== null && Number.isInteger(n) && n >= 0 ? n : or; };

async function upload(req: Request, name: string): Promise<Response> {
  const part = join(PARTS, crypto.randomUUID()), hash = new Bun.CryptoHasher("sha256");
  let bytes = 0;
  const file = Bun.file(part).writer({ highWaterMark: 1048576 });
  try {
    for await (const chunk of (req.body ?? new Blob([]).stream()) as unknown as AsyncIterable<Uint8Array>) {
      bytes += chunk.length;
      if (bytes > MAX_FILE) throw new Unreadable(`It's bigger than ${MAX_FILE / 1048576} MB, which is more than Recall takes.`);
      hash.update(chunk);
      file.write(chunk);
      await file.flush();
    }
    await file.end();
    return json(await keeper.call("file", { part, hash: hash.digest("hex"), name, bytes }));
  } catch (error) {
    try { await file.end(); } catch { /* already closed */ }
    rmSync(part, { force: true });
    throw error;
  }
}

async function api(req: Request, url: URL, server: Bun.Server<undefined>): Promise<Response> {
  const p = url.searchParams, [, , what, id, more] = url.pathname.split("/"), n = number(id ?? null);
  const verb = `${req.method} ${what}`;
  if (req.method !== "GET") cost = 0; // whoever changes something sees it at once
  // There's no login, so another site open in the same browser mustn't be able to write here.
  if (req.method !== "GET" && !["same-origin", "none", null].includes(req.headers.get("sec-fetch-site"))) return json({ error: "Only Recall's own page may do that." }, 403);
  const body = async <T>(): Promise<T> => { try { return (await req.json()) as T; } catch { throw new Unreadable("That request makes no sense."); } };
  switch (verb) {
    case "GET state": return json(status());
    case "GET find": {
      const q = (p.get("q") ?? "").slice(0, 600);
      if (!q.trim()) return json({ q, results: [], kinds: {}, instead: [], meaning: false, ms: 0, last: true });
      return findStream({ q, typing: p.get("typing") === "1", kind: p.get("kind") || undefined, source: number(p.get("source")) || undefined }, req.signal);
    }
    case "GET ask": {
      const q = (p.get("q") ?? "").trim().slice(0, 600);
      if (!q) return json({ error: "Ask something first." }, 400);
      server.timeout(req, 0);
      return askStream(q, req);
    }
    case "GET docs": return json(documents(number(p.get("source")), (p.get("name") ?? "").slice(0, 200), number(p.get("page"), 1) || 1, 100));
    case "GET doc": {
      const doc = docOf(n);
      if (!doc) return json({ error: "That isn't in here any more. It may have been removed." }, 404);
      if (more === "original") {
        const file = Bun.file(join(FILES, (db.query("SELECT file FROM docs WHERE id = ?").get(n) as Doc).file || "none"));
        if (!doc.original || !(await file.exists())) return json({ error: "There's no original of that." }, 404);
        const shown = doc.type === "pdf";
        return new Response(file, { headers: { ...GUARD, "content-security-policy": shown ? "frame-ancestors 'none'" : "sandbox; default-src 'none'", "content-type": shown ? "application/pdf" : "application/octet-stream", "content-disposition": `${shown ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.key.toWellFormed())}` } });
      }
      if (more === "places") return json(await finder.call("places", { doc: n, q: (p.get("q") ?? "").slice(0, 600) }));
      const from = number(p.get("from")), most = Math.min(200, number(p.get("n"), 60));
      const { tag, ...rest } = doc;
      return json({ ...rest, commit: (JSON.parse(tag || "{}") as { sha?: string }).sha ?? "", text: db.query("SELECT seq, loc, at, trail, text FROM pieces WHERE doc = ? AND seq >= ? ORDER BY seq LIMIT ?").all(n, from, most) });
    }
    case "POST note": {
      if (number(req.headers.get("content-length")) > MAX_NOTE * 4) throw new Unreadable("That's too long for a note. Save it as a file and drop it in.");
      return json(await keeper.call("note", { ...(await body<{ text: string }>()), id: n || undefined }));
    }
    case "POST add": return json(await keeper.call("add", await body()));
    case "POST file": return upload(req, p.get("name") ?? "file");
    case "POST source": return json(await keeper.call("set", { ...(await body<object>()), id: n }));
    case "DELETE said": return json(await keeper.call("seen"));
    case "DELETE source": return json(await keeper.call("removeSource", { id: n }));
    case "DELETE doc": return json(await keeper.call("removeDoc", { id: n }));
  }
  return json({ error: "There's nothing here." }, 404);
}

const failed = (error: unknown) => {
  if (error instanceof Unreadable) return json({ error: error.message }, 400);
  console.error(error);
  return json({ error: "Something went wrong in Recall. Try it again." }, 500);
};

Bun.serve({
  port: PORT, maxRequestBodySize: MAX_FILE + 1048576, idleTimeout: 60,
  async fetch(req, server) {
    const url = new URL(req.url);
    try {
      if (url.pathname === "/healthz") return new Response("ok\n");
      if (url.pathname.startsWith("/api/")) return await api(req, url, server);
      return req.method === "GET" || req.method === "HEAD" ? page(req, url.pathname) : new Response(null, { status: 405 });
    } catch (error) { return failed(error); }
  },
  error: failed,
});

Bun.serve({
  port: MCP_PORT, maxRequestBodySize: 1048576, idleTimeout: 60,
  fetch: (req) => mcp(req, tools),
  error(error) { console.error("mcp:", error); return new Response(null, { status: 500 }); },
});

// A thread that says nothing for two minutes is stuck; so is Recall, and a restart is the way out.
setInterval(() => {
  for (const [name, each] of [["find", finder], ["keep", keeper]] as const) {
    const timer = setTimeout(() => { console.error(`the ${name} thread is stuck`); process.exit(1); }, 120_000);
    each.call("ping").catch(() => {}).finally(() => clearTimeout(timer));
  }
}, 60_000);

process.on("SIGTERM", () => { void Promise.race([keeper.call("leave"), Bun.sleep(3000)]).finally(() => process.exit(0)); });
console.log(`Recall ${VERSION} on ${PORT}, for other apps on ${MCP_PORT}; embeddings ${EMBEDDINGS || "not provided"}, model ${MODEL || "not provided"}`);
