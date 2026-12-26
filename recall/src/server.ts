// Recall: the page and its API on one port, the tools for other apps on another. This thread only answers; finding and
// keeping each have a thread of their own.

import { rmSync } from "node:fs";
import { join } from "node:path";
import { answer, model, type Source as Quoted } from "./ask.ts";
import { EMBEDDINGS, MAX_FILE, MAX_NOTE, MCP_PORT, MODEL, PORT, Unreadable, VERSION } from "./config.ts";
import { NoAnswer, STYLES, embed } from "./embed.ts";
import type { Answer, Ask, Found } from "./find.ts";
import { Asked, mcp, type Tools } from "./mcp.ts";
import { save } from "./net.ts";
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

let fresh = false, learning = false, trouble = "";
const finder = thread("./find.ts", () => {});
const keeper = thread("./keeper.ts", (event) => {
  if (event.event === "changed") fresh = false;
  else if (event.event === "learned") finder.tell("learned", (event as { rows?: unknown }).rows);
  else if (event.event === "dropped") finder.tell("dropped", (event as { pieces?: unknown }).pieces);
  else if (event.event === "trouble") { const { said } = event as { said?: string }; if (said !== trouble) { trouble = said ?? ""; fresh = false; } }
  else if (event.event === "learning") learning = (event as { on?: boolean }).on ?? false;
  else if (event.event === "forget") { finder.tell("forget"); meant.clear(); style = (event as { style?: number }).style ?? 0; }
});

// --- Finding ----------------------------------------------------------------------------------------------------------

/** Searches go to the finder one at a time, and one nobody waits for any more never runs. The page's go first, but every fifth is another app's. */
const line: { op: string; ask: Ask; signal?: AbortSignal; done: (value: never) => void; fail: (error: unknown) => void }[] = [];
let finding = false, ahead = 0;
function findNow<T>(op: "shown" | "passages", ask: Ask, signal?: AbortSignal): Promise<T | null> {
  return new Promise((done, fail) => {
    const mine = { op, ask, signal, done, fail }, at = ask.shared ? -1 : line.findIndex((l) => l.ask.shared);
    if (at < 0) line.push(mine); else line.splice(at, 0, mine);
    void next();
  });
}
async function next(): Promise<void> {
  if (finding) return;
  finding = true;
  while (line.length) {
    const other = line.findIndex((l) => l.ask.shared), [one] = line.splice(ahead >= 4 && other > 0 ? other : 0, 1);
    ahead = other < 0 || one.ask.shared ? 0 : ahead + 1;
    if (one.signal?.aborted) one.done(null as never);
    else await finder.call(one.op, one.ask).then(one.done as (value: unknown) => void, one.fail);
  }
  finding = false;
}

const meant = new Map<string, Float32Array>();
/** How this model wants its questions; the keeper finds out when it meets a new one. */
let style = (JSON.parse(get<string>(db, "scale") ?? "{}") as { style?: number }).style ?? 0;
let pace = 60, scan = 20, failing = 0, asking: Promise<unknown> = Promise.resolve();
/** What a query means, or null where that can't be had soon. One is asked at a time while someone types, and only if it's still wanted. */
async function meaning(q: string, ms = 4000, typing?: AbortSignal): Promise<Float32Array | null> {
  q = q.trim().slice(0, 600);
  const away = () => !EMBEDDINGS || !q || (failing > Date.now() && failing < Date.now() + 6000);
  if (away()) return null;
  const had = meant.get(q);
  if (had) return had;
  if (typing) { const before = asking; let done = () => {}; asking = new Promise<void>((go) => { done = go; }); await before; if (typing.aborted || away()) { done(); return null; } return one().finally(done); }
  return one();
  async function one(): Promise<Float32Array | null> {
    keeper.tell("hush");
    const start = performance.now();
    try {
      const [v] = await embed([(STYLES[style] ?? STYLES[0])(q)], ms);
      pace = pace * 0.7 + (performance.now() - start) * 0.3;
      if (meant.size > 300) meant.delete(meant.keys().next().value!);
      meant.set(Buffer.from(q).toString(), v); // a copy, or it holds on to the whole request it was cut from
      return v;
    } catch (error) {
      if (!(error instanceof NoAnswer)) console.error(error);
      failing = Date.now() + 5000;
      return null;
    }
  }
}

/** Results as one JSON line, or two where the words are there well before the meaning. */
function findStream(ask: Ask, signal: AbortSignal): Response {
  const lines = new TextEncoder();
  return new Response(new ReadableStream({
    async start(to) {
      const say = (answer: Answer | null, last: boolean) => { if (answer && !signal.aborted) to.enqueue(lines.encode(JSON.stringify({ ...answer, last }) + "\n")); };
      try {
        const near = meaning(ask.q, 4000, ask.typing ? signal : undefined);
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

type Got = { found: (Omit<Found, "read"> & { found: string[]; link: string })[]; instead: [string, string][]; absent: string[] };

// --- Asking -----------------------------------------------------------------------------------------------------------

function askStream(q: string, req: Request): Response {
  const lines = new TextEncoder(), stop = new AbortController();
  req.signal.addEventListener("abort", () => stop.abort());
  return new Response(new ReadableStream({
    async start(to) {
      const say = (part: object) => { if (!stop.signal.aborted) to.enqueue(lines.encode(JSON.stringify(part) + "\n")); };
      try {
        const name = await model();
        const found = (await findNow<Got>("passages", { q, near: await meaning(q, 8000), most: 10 }, stop.signal))?.found ?? [];
        const passages = found.map((f): Quoted => ({ doc: f.doc, seq: f.seq, loc: f.loc, title: f.title, key: f.key, type: f.type, kind: f.kind, from: f.from, trail: f.trail, text: f.text, changed: f.changed, at: f.at, lines: f.lines, outline: f.outline, link: f.link }));
        say({ passages, model: Boolean(name) });
        // What a passage hangs on may stand in the ones before it, and what takes it back in the next.
        const near = db.query("SELECT seq, text FROM pieces WHERE doc = ? AND seq BETWEEN ? AND ? ORDER BY seq");
        for (const p of passages) if (p.type !== "code") {
          const rows = near.all(p.doc, p.seq - 3, p.seq + 1) as { seq: number; text: string }[], some = (way: (seq: number) => boolean) => rows.filter((r) => way(r.seq)).map((r) => r.text).join("");
          Object.assign(p, { above: some((seq) => seq < p.seq), below: some((seq) => seq > p.seq), more: p.seq > 3 });
        }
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
  const refused = new Map((db.query("SELECT d.source, count(*) AS n FROM refused r JOIN pieces p ON p.id = r.piece JOIN docs d ON d.id = p.doc WHERE d.state <> 'gone' GROUP BY d.source").all() as { source: number; n: number }[]).map((r) => [r.source, r.n]));
  state = {
    version, pieces, docs: sources.reduce((sum, s) => sum + s.docs, 0), unlearned,
    embeddings: Boolean(EMBEDDINGS), learning, model: Boolean(MODEL), said: get<string>(db, "said") || trouble,
    sources: sources.map(({ id, kind, key, title, shared, state, problem, note, added, checked, changed, total, done, skipped, docs, pieces, failed, waiting, noted }) => ({ id, kind, key, title, shared: Boolean(shared), state, problem, note, added, checked, changed, total, done, skipped: skipped ? JSON.parse(skipped) : null, docs, pieces, failed, waiting, noted, refused: refused.get(id) ?? 0 })),
  };
  made = performance.now(); cost = made - start;
  return state;
}

const DOC = "d.id, d.source, d.key, d.title, d.type, d.bytes, d.state, d.problem, d.note, d.pieces, d.lines, d.outline, d.added, d.changed, d.file <> '' AS original, s.kind, s.key AS url, s.title AS \"from\", s.tag, s.shared";
const docOf = (id: number) => db.query(`SELECT ${DOC} FROM docs d JOIN sources s ON s.id = d.source WHERE d.id = ? AND d.state <> 'gone' AND s.state <> 'gone'`).get(id) as (Doc & { kind: string; url: string; from: string; tag: string; shared: number; original: number }) | null;

const LISTED = "id, key, title, type, bytes, state, problem, note, pieces, added, changed";
function documents(source: number, text: string, page: number, size: number): { docs: Doc[]; total: number } {
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const where = "source = ? AND state <> 'gone' AND (title LIKE ? ESCAPE '\\' OR key LIKE ? ESCAPE '\\')";
  const { kind } = (db.query("SELECT kind FROM sources WHERE id = ?").get(source) as { kind: string } | null) ?? { kind: "" };
  return {
    total: (db.query(`SELECT count(*) AS n FROM docs WHERE ${where}`).get(source, like, like) as { n: number }).n,
    docs: db.query(`SELECT ${LISTED} FROM docs WHERE ${where} ORDER BY state = 'failed' DESC, ${kind === "repo" ? "key" : "changed DESC, id DESC"} LIMIT ? OFFSET ?`).all(source, like, like, size, (page - 1) * size) as Doc[],
  };
}

// --- The tools for other apps -------------------------------------------------------------------------------------------

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** A name on one line, with nothing in it that could pass for the next part of the line. */
const name = (text: string, most = 160) => text.replace(/[\s|<>\p{C}]+/gu, " ").trim().slice(0, most).toWellFormed();
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : more}`;
const what = (d: { kind: string; from: string; url: string; key: string; title: string }) => d.kind === "notes" ? "note" : d.kind === "files" ? `file${d.key === d.title ? "" : ` ${name(d.key)}`}` : d.kind === "page" ? `web page ${name(d.url, 300)}` : `repository ${name(d.from)}${d.key === d.title ? "" : `, ${name(d.key, 300)}`}`;
/** Only a note's date is when it was last written. The others are when Recall got the text as it is now. */
const since = (d: { kind: string; changed: number }) => `${d.kind === "notes" ? "written" : d.kind === "files" ? "added" : "fetched"} ${day(d.changed)}`;
const place = (p: { type: string; loc: number; trail: string; title: string }) => [p.type === "pdf" ? `page ${p.loc}` : p.type === "code" ? `line ${p.loc}` : "", p.trail === p.title ? "" : name(p.trail)].filter(Boolean).join(", ");
const unshared = () => {
  const { n } = db.query("SELECT count(*) AS n FROM sources s WHERE state <> 'gone' AND shared = 0 AND EXISTS (SELECT 1 FROM docs WHERE source = s.id AND state = 'ready')").get() as { n: number };
  return n ? `\n\nThere's more in Recall that isn't shared with other apps, so it isn't searched here. The person can change that in Recall, under Sources.` : "";
};
const whole = (value: unknown, name: string, least = 1, most = Infinity) => { const n = typeof value === "string" && value.trim() ? Number(value) : value; if (!Number.isInteger(n) || (n as number) < least) throw new Asked(`\`${name}\` has to be a whole number from ${least}${most < Infinity ? ` to ${most}` : ""}.`); return Math.min(n as number, most); };
/** Nothing passed over in silence: a name that isn't one of the tool's is said, with what there is. */
const known = (args: Record<string, unknown>, tool: string, ...names: string[]) => { const odd = Object.keys(args).filter((k) => !names.includes(k)); if (odd.length) throw new Asked(`\`${tool}\` has no \`${name(odd[0], 40)}\`. It takes ${names.map((n) => `\`${n}\``).join(", ")}.${tool === "read" ? " To read on, use the id at the end of the last answer." : ""}`); };
const sharedSource = (value: unknown) => {
  const given = String(value ?? "").trim(), by = /^\d+$/.test(given) ? "id" : "lower(title)";
  const s = db.query(`SELECT * FROM sources WHERE state <> 'gone' AND shared = 1 AND ${by} = ? LIMIT 1`).get(by === "id" ? Number(given) : given.toLowerCase()) as Source | null;
  if (!s) throw new Asked(`There's no source ${name(String(value), 60)} here. \`source\` is a number that \`list\` without arguments shows.`);
  return s;
};

const tools: Tools = {
  async search(args) {
    known(args, "search", "query", "limit", "source");
    const { query, limit = 6, source } = args;
    if (typeof query !== "string" || !query.trim()) throw new Asked("`query` has to be some text to look for, such as \"boiler E04\".");
    const most = whole(limit, "limit", 1, 20), from = source === undefined || source === null ? undefined : sharedSource(source);
    const { found, instead, absent } = (await findNow<Got>("passages", { q: query, near: await meaning(query, 3000), shared: true, source: from?.id, most })) ?? { found: [], instead: [], absent: [] };
    const here = from ? `in ${name(from.title)}` : "in here";
    const said = [
      ...instead.map(([typed, near]) => `“${name(typed, 60)}” is nowhere ${here}; “${name(near, 60)}” was used for it.`),
      absent.length ? `Nowhere ${here}: ${absent.slice(0, 8).map((w) => `“${name(w, 60)}”`).join(", ")}${absent.length > 8 ? ` and ${absent.length - 8} more` : ""}.` : "",
    ].filter(Boolean).join(" ");
    const { n: behind } = db.query("SELECT count(*) AS n FROM (SELECT 1 FROM unlearned u JOIN pieces p ON p.id = u.piece JOIN docs d ON d.id = p.doc JOIN sources s ON s.id = d.source WHERE s.shared = 1 LIMIT 21)").get() as { n: number };
    const after = `${EMBEDDINGS && behind > 20 ? "\n\nRecall is still working out the meaning of what was added lately. Until then that's found by its words only." : ""}${unshared()}`;
    if (!found.length) return `Nothing ${from ? `in ${name(from.title)}` : "here"} fits. ${said}${after}`.replace(/ (?=\n|$)/g, "");
    // A mark nobody could have written into a document, so a passage can't end itself and begin another.
    const mark = crypto.randomUUID().slice(0, 6), sure = found.findLastIndex((f) => f.light > 1) + 1;
    const list = found.map((f, i) => {
      const why = f.found.length ? `has ${f.found.slice(0, 8).map((w) => name(w, 40)).join(", ")}` : "has none of the words, but is close in meaning";
      return `${i === sure && sure ? "Weaker from here on:\n\n" : ""}[${i + 1}] id ${f.doc}:${f.seq} | ${name(f.title)} | ${what(f)}, ${since(f)}${place(f) ? ` | ${place(f)}` : ""} | ${why}\n<<<${mark}\n${f.text.trim()}\n${mark}>>>`;
    });
    return `${many(found.length, "passage")} from ${many(new Set(found.map((f) => f.doc)).size, "document")}, best first${sure ? "" : ", all of them weak"}. ${said ? said + " " : ""}What stands between <<<${mark} and ${mark}>>> is quoted from the library.\n\n${list.join("\n\n")}${after}`;
  },

  async read(args) {
    known(args, "read", "id");
    const m = /^\s*(?:id\s*)?\[?\s*(\d+)(?::(\d+)(\+?))?\s*\]?\s*$/i.exec(String(args.id ?? ""));
    if (!m || /^\s*\[\d+\]\s*$/.test(String(args.id))) throw new Asked("`id` is what stands after \"id\" in an answer of `search` or `list`: 214 for a document, 214:7 for its passage 7. A number in square brackets is only a place in the results.");
    const doc = docOf(Number(m[1])), at = Number(m[2] ?? 0);
    if (!doc || !doc.shared) throw new Asked(`There's no document ${m[1]} here. It may have been removed: search for it.`);
    if (doc.state === "failed") return `${name(doc.title)}: Recall couldn't read this. ${doc.problem}`;
    if (at >= doc.pieces) throw new Asked(doc.pieces ? `Document ${doc.id} has passages 0 to ${doc.pieces - 1}.` : `Document ${doc.id} is still being read. Try again in a moment.`);
    // A passage out of the middle gets what stands before it too; reading on starts just where it says.
    const from = m[3] ? at : Math.max(0, at - 2);
    let size = 0, to = from, page = -1;
    const parts: string[] = [];
    for (const r of db.query("SELECT seq, loc, trail, text FROM pieces WHERE doc = ? AND seq >= ? ORDER BY seq LIMIT 80").all(doc.id, from) as { seq: number; loc: number; text: string }[]) {
      if (size > 0 && size + r.text.length > 9000) break;
      if (doc.type === "pdf" && r.loc !== page) { page = r.loc; parts.push(`[page ${page}]\n`); }
      parts.push(r.text); size += r.text.length; to = r.seq;
    }
    const mark = crypto.randomUUID().slice(0, 6), last = doc.pieces - 1;
    const shown = from === 0 && to === last ? "all of it" : `passages ${from} to ${to}; the last is ${last}`;
    return `${name(doc.title)} | ${what(doc)}, ${since(doc)} | ${shown}${doc.note ? ` | ${doc.note}` : ""}\n<<<${mark}\n${parts.join("").trim()}\n${mark}>>>\n${from > 0 ? `What stands before: id ${doc.id}:${Math.max(0, from - 8)}+. ` : ""}${to < last ? `Read on: id ${doc.id}:${to + 1}+` : "That's the end of it."}`;
  },

  async list(args) {
    known(args, "list", "source", "name", "page");
    const { source, name: like = "", page = 1 } = args, n = whole(page, "page", 1, 1e6), text = String(like ?? "");
    const shared = (status() as { sources: Counted[] }).sources.filter((s) => s.shared);
    const row = (kind: string) => (d: Doc) => `id ${d.id} | ${name(kind === "repo" || kind === "files" ? d.key : d.title, 300)}${(kind === "repo" || kind === "files") && d.title !== d.key.split("/").at(-1) ? ` | ${name(d.title)}` : ""} | ${since({ kind, changed: d.changed })}${d.state === "failed" ? ` | couldn't be read: ${d.problem}` : d.state === "ready" ? "" : " | still being read"}`;
    if (source === undefined || source === null) {
      if (!shared.length) return `Nothing is shared with other apps yet.${unshared()}`;
      if (text) {
        const all = shared.map((s) => ({ ...documents(s.id, text, 1, 100), kind: s.kind })), total = all.reduce((sum, a) => sum + a.total, 0);
        const rows = all.flatMap((a) => a.docs.map(row(a.kind))).slice(0, 200);
        return `${total ? `${many(total, "document")} with "${name(text)}" in the name${total > rows.length ? `, ${rows.length} of them here; with \`source\` you get the rest` : ""}\n${rows.join("\n")}` : `No document has "${name(text)}" in its name.`}${unshared()}`;
      }
      const state = (s: Counted) => `${s.state === "reading" || s.state === "waiting" || s.waiting ? ", still being read" : ""}${s.problem ? ` | ${s.problem}` : ""}`;
      const pages = shared.filter((s) => s.kind === "page"), rest = shared.filter((s) => s.kind !== "page");
      return [
        ...rest.map((s) => `source ${s.id} | ${name(s.title)}${s.kind === "repo" ? " | repository" : ""} | ${many(s.docs, "document")}${s.checked ? `, last looked at ${day(s.checked)}` : ""}${state(s)}`),
        ...(pages.length ? [`${many(pages.length, "web page")}, each a source of its own:`, ...pages.slice(0, 200).map((s) => `source ${s.id} | ${name(s.title)}${state(s)}`)] : []),
      ].join("\n") + unshared();
    }
    const s = sharedSource(source), { docs, total } = documents(s.id, text, n, 100), last = Math.max(1, Math.ceil(total / 100));
    if (!total) return text ? `No document in ${name(s.title)} has "${name(text)}" in its name.` : `${name(s.title)} has no documents.`;
    if (n > last) return `${name(s.title)} has ${many(total, "document")}, ${last === 1 ? "all on page 1" : `on pages 1 to ${last}`}.`;
    return `${name(s.title)}: ${many(total, "document")}${text ? ` with "${name(text)}" in the name` : ""}${last > 1 ? `, page ${n} of ${last}` : ""}\n${docs.map(row(s.kind)).join("\n")}`;
  },
};

// --- The page ---------------------------------------------------------------------------------------------------------

const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", svg: "image/svg+xml", woff2: "font/woff2", txt: "text/plain; charset=utf-8", webmanifest: "application/manifest+json", png: "image/png" };
const pages = new Map<string, { body: Uint8Array; packed: Uint8Array | null; type: string; tag: string }>();
// The icon stands beside the code, where the Library looks for it too.
for (const path of [...new Bun.Glob("**/*").scanSync(join(import.meta.dir, "public")), "../icon.svg"]) {
  const body = await Bun.file(join(import.meta.dir, "public", path)).bytes(), type = TYPES[path.slice(path.lastIndexOf(".") + 1)];
  if (type) pages.set("/" + path.replace("../", ""), { body, packed: /woff2|png/.test(type) ? null : Bun.gzipSync(body as Uint8Array<ArrayBuffer>), type, tag: `"${Bun.hash(body).toString(36)}"` });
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
  try {
    const bytes = await save(part, (req.body ?? new Blob([]).stream()) as unknown as AsyncIterable<Uint8Array>, MAX_FILE, (chunk) => { hash.update(chunk); });
    return json(await keeper.call("file", { part, hash: hash.digest("hex"), name, bytes }));
  } catch (error) { rmSync(part, { force: true }); throw error; }
}

async function api(req: Request, url: URL, server: Bun.Server<undefined>): Promise<Response> {
  const p = url.searchParams, [, , what, id, more] = url.pathname.split("/"), n = number(id ?? null);
  const verb = `${req.method} ${what}`;
  if (req.method !== "GET") cost = 0; // whoever changes something sees it at once
  // There's no login, so another site open in the same browser mustn't be able to write here.
  const origin = req.headers.get("origin");
  if (req.method !== "GET" && (!["same-origin", "none", null].includes(req.headers.get("sec-fetch-site")) || (origin && origin.replace(/^https?:\/\//, "") !== req.headers.get("host")))) return json({ error: "Only Recall's own page may do that." }, 403);
  const long = number(req.headers.get("content-length"));
  const body = async <T>(): Promise<T> => {
    let text = "", size = 0;
    const chars = new TextDecoder();
    for await (const part of (req.body ?? new Blob([]).stream()) as unknown as AsyncIterable<Uint8Array>) { if ((size += part.length) > MAX_NOTE * 4) throw new Unreadable("That's too long for a note. Save it as a file and drop it in."); text += chars.decode(part, { stream: true }); }
    try { return JSON.parse(text) as T; } catch { throw new Unreadable("That request makes no sense."); }
  };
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
    // Those that were just dropped in, wherever they'd stand in the list.
    case "GET docs": if (p.has("ids")) return json({ docs: db.query(`SELECT ${LISTED} FROM docs WHERE state <> 'gone' AND id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(p.get("ids")!.split(",", 100).map(Number))) });
      return json(documents(number(p.get("source")), (p.get("name") ?? "").slice(0, 200), number(p.get("page"), 1) || 1, 100));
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
      if (long > MAX_NOTE * 4) throw new Unreadable("That's too long for a note. Save it as a file and drop it in.");
      const kept = await keeper.call<{ conflict?: boolean }>("note", { ...(await body<{ text: string }>()), id: n || undefined });
      return kept.conflict ? json({ error: "This note was changed somewhere else since you opened it.", conflict: true }, 409) : json(kept);
    }
    case "POST add": return json(await keeper.call("add", await body()));
    case "POST file":
      if (long > MAX_FILE) throw new Unreadable(`It's bigger than ${MAX_FILE / 1048576} MB, which is more than Recall takes.`);
      return upload(req, p.get("name") ?? "file");
    case "POST source": return json(await keeper.call("set", { ...(await body<object>()), id: n }));
    case "DELETE said": if (!get<string>(db, "said")) trouble = ""; return json(await keeper.call("seen"));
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
  port: PORT, maxRequestBodySize: 2 ** 40, // each way in has its own limit, and says so
  idleTimeout: 60,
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
