// Recall: the page and its API on one port, and a port for each door that other apps come in by. This thread only answers;
// finding and keeping each have a thread of their own.
//
// Whoever asks reads at a shelf, `level` (store.ts), and everything that's answered is held to it: a passage, a count, a
// name, the news of a change. Someone signed in reads at Mine, everyone else on the page at The house.

import { rmSync } from "node:fs";
import { join } from "node:path";
import { answer, model, type Source as Quoted } from "./ask.ts";
import { caller } from "./caller.ts";
import { APPS_PORT, CLUSTER, EMBEDDINGS, HOUSE_PORT, KEPT_MS, MAX_FILE, MAX_NOTE, MODEL, PORT, Unreadable, VERSION, VERSIONS, WRITE_PORT, free, spare } from "./config.ts";
import { door, type Got, type Known, type Library, type Shelved, type Write } from "./doors.ts";
import { NoAnswer, STYLES, embed } from "./embed.ts";
import type { Answer, Ask } from "./find.ts";
import { cookie, locked, rightPassword, setPassword, signedIn, stays } from "./lock.ts";
import { mcp } from "./mcp.ts";
import { save } from "./net.ts";
import { HEAD, unreadable } from "./public/kinds.js";
import { ABOUT, APP, APPS, CARRIED, FILES, HOUSE, MINE, NOBODY, PARTS, TOLD, WORDS, get, open, prepare, type Doc, type Source } from "./store.ts";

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

let learning = false, trouble = "";
/** By who reads there: how often something of theirs was moved, removed or shut away, how often it was put out of their sight, and how often what it says or its labels changed. */
const moves = [0, 0, 0], hidden = [0, 0, 0], edits = [0, 0, 0];
const finder = thread("./find.ts", () => {});
const keeper = thread("./keeper.ts", (event) => {
  if (event.event === "changed") changed();
  else if (event.event === "edited") { const { shelf = MINE } = event as { shelf?: number }; for (let level = MINE; level <= shelf; level++) edits[level]++; changed(100); }
  else if (event.event === "moved") { finder.tell("moved", event); const { shelf = HOUSE, to } = event as { shelf?: number; to?: number }; moved(shelf, to); }
  else if (event.event === "learned") finder.tell("learned", (event as { rows?: unknown }).rows);
  else if (event.event === "dropped") finder.tell("dropped", (event as { pieces?: unknown }).pieces);
  else if (event.event === "trouble") { const { said } = event as { said?: string }; if (said !== trouble) { trouble = said ?? ""; changed(); } }
  else if (event.event === "learning") learning = (event as { on?: boolean }).on ?? false;
  else if (event.event === "forget") { finder.tell("forget"); meant.clear(); style = (event as { style?: number }).style ?? 0; }
});

/** Going back to an older copy shuts out everyone who isn't signed in, till someone who is has looked it over. */
const shut = () => Boolean(get(db, "shut"));
const levelOf = (req: Request) => (signedIn(req) ? MINE : shut() ? NOBODY : HOUSE);

// --- Finding ----------------------------------------------------------------------------------------------------------

type Asking = Ask & { app?: boolean };
/** Searches go to the finder one at a time, and one nobody waits for any more never runs. The page's go first, but every fifth is another app's. */
const line: { op: string; ask: Asking; signal?: AbortSignal; done: (value: never) => void; fail: (error: unknown) => void }[] = [];
let finding = false, ahead = 0;
function search<T>(op: "shown" | "passages", ask: Asking, signal?: AbortSignal): Promise<T | null> {
  return new Promise((done, fail) => {
    const mine = { op, ask, signal, done, fail }, at = ask.app ? -1 : line.findIndex((l) => l.ask.app);
    if (at < 0) line.push(mine); else line.splice(at, 0, mine);
    void next();
  });
}
async function next(): Promise<void> {
  if (finding) return;
  finding = true;
  while (line.length) {
    const other = line.findIndex((l) => l.ask.app), [one] = line.splice(ahead >= 4 && other > 0 ? other : 0, 1);
    ahead = other < 0 || one.ask.app ? 0 : ahead + 1;
    if (one.signal?.aborted) one.done(null as never);
    else await finder.call(one.op, one.ask).then(one.done as (value: unknown) => void, one.fail);
  }
  finding = false;
}
/** What's found, as things stand when it's found: if something was put out of sight meanwhile, it's looked for again. */
async function findNow<T>(op: "shown" | "passages", ask: Asking, signal?: AbortSignal): Promise<T | null> {
  for (;;) { const at = hidden[ask.level], found = await search<T>(op, ask, signal); if (at === hidden[ask.level]) return found; }
}

const meant = new Map<string, Float32Array>();
/** How this model wants its questions; the keeper finds out when it meets a new one. */
let style = (JSON.parse(get<string>(db, "scale") ?? "{}") as { style?: number }).style ?? 0;
let pace = 60, scan = 20, failing = 0, asking: Promise<unknown> = Promise.resolve();
/** What a query means, or null where that can't be had soon. One is asked at a time while someone types, and only if it's still wanted. */
async function meaning(q: string, level: number, ms = 4000, typing?: AbortSignal): Promise<Float32Array | null> {
  q = q.trim().slice(0, 600);
  const away = () => !EMBEDDINGS || !q || (failing > Date.now() && failing < Date.now() + 6000);
  if (away()) return null;
  // By shelf too: an answer that's quicker because someone else asked the same would say that they did.
  const key = Buffer.from(`${level} ${q}`).toString(), had = meant.get(key); // a copy, or it holds on to the whole request it was cut from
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
      meant.set(key, v);
      return v;
    } catch (error) {
      if (!(error instanceof NoAnswer)) console.error(error);
      failing = Date.now() + 5000;
      return null;
    }
  }
}

/** Results as one JSON line, or two where the words are there well before the meaning. */
function findStream(ask: Ask, req: Request): Response {
  const lines = new TextEncoder(), { signal } = req;
  return new Response(new ReadableStream({
    async start(to) {
      const say = (answer: Answer | null, last: boolean) => { if (answer && !signal.aborted && levelOf(req) <= ask.level) to.enqueue(lines.encode(JSON.stringify({ ...answer, ms: ask.level === MINE ? answer.ms : 0, last }) + "\n")); };
      try {
        const near = meaning(ask.q, ask.level, 4000, ask.typing ? signal : undefined);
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
  }), { headers: STREAM });
}
const STREAM = { "content-type": "application/x-ndjson", "cache-control": "no-store", "x-accel-buffering": "no", "cross-origin-resource-policy": "same-origin" };

// --- Asking -----------------------------------------------------------------------------------------------------------

function askStream(q: string, level: number, req: Request): Response {
  const lines = new TextEncoder(), stop = new AbortController();
  req.signal.addEventListener("abort", () => stop.abort());
  return new Response(new ReadableStream({
    async start(to) {
      const say = (part: object) => {
        if (stop.signal.aborted) return;
        // Shut out meanwhile, by a password that was set, say: that's the end of it.
        const may = levelOf(req) <= level;
        to.enqueue(lines.encode(JSON.stringify(may ? part : { end: "failed", left: 0, dropped: 0 }) + "\n"));
        if (!may) stop.abort();
      };
      try {
        const name = await model();
        const found = (await findNow<Got>("passages", { q, level, near: await meaning(q, level, 8000), most: 10 }, stop.signal))?.found ?? [], at = hidden[level];
        const passages = found.map((f): Quoted => ({ doc: f.doc, seq: f.seq, loc: f.loc, title: f.title, key: f.key, type: f.type, kind: f.kind, from: f.from, trail: f.trail, text: f.text, changed: f.changed, at: f.at, lines: f.lines, outline: f.outline, link: f.link, shelf: f.shelf, told: f.told }));
        say({ passages, model: Boolean(name) });
        // What a passage hangs on may stand in the ones before it, and what takes it back in the next.
        const near = db.query("SELECT seq, text FROM pieces WHERE doc = ? AND seq BETWEEN ? AND ? ORDER BY seq");
        for (const p of passages) if (p.type !== "code") {
          const rows = near.all(p.doc, p.seq - 3, p.seq + 1) as { seq: number; text: string }[], some = (way: (seq: number) => boolean) => rows.filter((r) => way(r.seq)).map((r) => r.text).join("");
          Object.assign(p, { above: some((seq) => seq < p.seq), below: some((seq) => seq > p.seq), more: p.seq > 3 });
        }
        if (!found.length) say({ end: "none", left: 0, dropped: 0 });
        else if (!name) say({ end: "failed", left: 0, dropped: 0 });
        else for await (const part of answer(q, passages, stop.signal)) {
          // Something it was given was moved out of sight meanwhile, so what it makes of it isn't for them.
          if (at !== hidden[level] && passages.some((p) => !docOf(p.doc, Math.max(level, levelOf(req))))) { say({ end: "failed", left: 0, dropped: 0 }); break; }
          say(part);
        }
      } catch (error) { console.error("ask:", error); say({ end: "failed", left: 0, dropped: 0 }); }
      try { to.close(); } catch { /* it was closed from the other side */ }
    },
    cancel() { stop.abort(); },
  }), { headers: STREAM });
}

// --- What's there -----------------------------------------------------------------------------------------------------

type View = { state: { locked: boolean }; version: string; fresh: boolean; made: number; cost: number };
const views = new Map<number, View>();
/** What there is, as it's seen from a shelf. Counted again when something changed, but never for more than a tenth of the time. */
function view(level: number): View {
  const start = performance.now(), had = views.get(level);
  if (had && had.state.locked === locked() && (had.fresh || start - had.made < had.cost * 10)) return had;
  const sources = db.query(`
    SELECT s.*, count(d.id) AS docs, coalesce(sum(d.pieces), 0) AS pieces, coalesce(sum(d.state = 'failed'), 0) AS failed, coalesce(sum(d.state IN ('waiting', 'reading')), 0) AS waiting, coalesce(sum(d.note <> ''), 0) AS noted
    FROM sources s LEFT JOIN docs d ON d.source = s.id AND d.state <> 'gone' AND NOT (d.key = ? AND d.pieces = 0) WHERE s.state <> 'gone' AND s.shared >= ? GROUP BY s.id ORDER BY s.kind, s.key = ?, s.shared, s.title`).all(ABOUT, level, TOLD) as (Source & Shelved)[];
  const { n: unlearned } = (level > MINE ? db.query("SELECT count(*) AS n FROM unlearned u JOIN pieces p ON p.id = u.piece JOIN docs d ON d.id = p.doc JOIN sources s ON s.id = d.source WHERE s.shared >= ?").get(level) : db.query("SELECT count(*) AS n FROM unlearned").get()) as { n: number };
  const refused = new Map((db.query("SELECT d.source, count(*) AS n FROM refused r JOIN pieces p ON p.id = r.piece JOIN docs d ON d.id = p.doc WHERE d.state <> 'gone' GROUP BY d.source").all() as { source: number; n: number }[]).map((r) => [r.source, r.n]));
  const labels = Map.groupBy(db.query("SELECT source, name FROM labelled WHERE doc = 0 ORDER BY name").all() as { source: number; name: string }[], (l) => l.source);
  const about = db.query("SELECT d.id, d.source, d.bytes, d.changed FROM docs d JOIN sources s ON s.id = d.source WHERE d.key = ? AND d.state <> 'gone' AND s.shared >= ?").get(ABOUT, level) as Doc | null;
  const state = {
    pieces: sources.reduce((sum, s) => sum + s.pieces, 0), docs: sources.reduce((sum, s) => sum + s.docs, 0), unlearned, moves: moves[level], edits: edits[level],
    embeddings: Boolean(EMBEDDINGS), learning: learning && unlearned > 0, model: Boolean(MODEL), said: level === MINE ? get<string>(db, "said") || trouble : "",
    /** Whether there's a password, whether this device may read every shelf, and whether the others wait to be let in again. */
    locked: locked(), all: level === MINE, shut: shut(), apps: apps(level), about: about && { id: about.id, letters: about.bytes, changed: about.changed },
    sources: sources.map(({ id, kind, key, title, shared, state, problem, note, added, checked, changed, total, done, skipped, docs, pieces, failed, waiting, noted }): Shelved & { refused: number } => ({ id, kind, key: kind === "repo" || kind === "page" ? key : "", title, shelf: shared, told: key === TOLD, about: about?.source === id ? about.id : 0, state, problem, note, added, checked, changed, total, done, skipped: skipped ? JSON.parse(skipped) : null, docs, pieces, failed, waiting, noted, refused: refused.get(id) ?? 0, labels: labels.get(id)?.map((l) => l.name) ?? [] } as never)),
  };
  const now = { state, version: Bun.hash(JSON.stringify(state)).toString(36), fresh: true, made: performance.now(), cost: performance.now() - start };
  views.set(level, now);
  return now;
}

let waiting: (() => void)[] = [], soon: Timer | null = null, due = Infinity;
const news = () => { if (soon) clearTimeout(soon); soon = null; due = Infinity; for (const go of waiting.splice(0)) go(); };
/** Something is new. Those who wait for it hear of it in a moment, since more of it often follows. */
function changed(ms = 1000): void {
  for (const v of views.values()) v.fresh = false;
  if (Date.now() + ms >= due) return;
  if (soon) clearTimeout(soon);
  due = Date.now() + ms; soon = setTimeout(news, ms);
}
/** Something isn't where it was, for who could read it there. That's told at once, and nothing that was counted before counts. `to` is where it stands now, if anywhere. */
function moved(shelf: number, to = shelf): void { for (let level = MINE; level <= shelf; level++) { moves[level]++; if (level > to) hidden[level]++; } views.clear(); news(); }

/** The state, once it's another than the one they have, or after a while all the same. Who asks may be signed out meanwhile. */
async function newer(req: Request, since: string | null): Promise<Response> {
  for (const until = Date.now() + 25_000; ; ) {
    const { state, version, fresh, cost } = view(levelOf(req));
    if (version !== since || Date.now() > until || req.signal.aborted) return json({ ...state, version }, 200, since ? {} : stays(req));
    await new Promise<void>((go) => { const timer = setTimeout(go, fresh ? Math.max(0, until - Date.now()) + 10 : Math.min(2000, cost * 10)); waiting.push(() => { clearTimeout(timer); go(); }); });
  }
}

const docOf = (id: number, level: number) => db.query(`
  SELECT d.id, d.source, d.key, d.title, d.type, d.bytes, d.state, d.problem, d.note, d.pieces, d.lines, d.outline, d.added, d.changed, d.heard, d.file <> '' AS original, d.key = '${ABOUT}' AS about,
    s.kind, CASE WHEN s.kind IN ('repo', 'page') THEN s.key ELSE '' END AS url, s.title AS "from", s.tag, s.shared AS shelf, s.key = '${TOLD}' AS told
  FROM docs d JOIN sources s ON s.id = d.source WHERE d.id = ? AND d.state <> 'gone' AND s.state <> 'gone' AND s.shared >= ?`).get(id, level) as Known | null;
const textOf = (doc: number, from: number, most: number) => db.query("SELECT seq, loc, at, trail, text FROM pieces WHERE doc = ? AND seq >= ? ORDER BY seq LIMIT ?").all(doc, from, most) as ReturnType<Library["text"]>;

const LISTED = "d.id, d.key, d.title, d.type, d.bytes, d.state, d.problem, d.note, d.pieces, d.added, d.changed, d.heard, d.source", LISTS = `FROM docs d JOIN sources s ON s.id = d.source WHERE s.state <> 'gone' AND s.shared >= ? AND d.state <> 'gone' AND NOT (d.key = '${ABOUT}' AND d.pieces = 0)`;
function documents(source: number, text: string, page: number, size: number, level: number, labels?: string[]): { docs: Doc[]; total: number } {
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`, having = JSON.stringify(labels ?? null), names = "(SELECT value FROM json_each(?5))";
  const where = `${LISTS} AND s.id = ? AND (d.title LIKE ? ESCAPE '\\' OR s.kind <> 'notes' AND d.key LIKE ? ESCAPE '\\') AND (?5 = 'null' OR d.id IN (SELECT doc FROM labelled WHERE name IN ${names}) OR s.id IN (SELECT source FROM labelled WHERE name IN ${names}))`; // a note's key is only for Recall
  const { kind } = (db.query("SELECT kind FROM sources WHERE id = ?").get(source) as { kind: string } | null) ?? { kind: "" };
  return {
    total: (db.query(`SELECT count(*) AS n ${where}`).get(level, source, like, like, having) as { n: number }).n,
    docs: db.query(`SELECT ${LISTED} ${where} ORDER BY d.state = 'failed' DESC, ${kind === "repo" ? "d.key" : "d.changed DESC, d.id DESC"} LIMIT ? OFFSET ?`).all(level, source, like, like, having, size, (page - 1) * size) as Doc[],
  };
}

/**
 * Each note, file, page and repository, the newest first and with how it begins, for one shelf or all of them. A repository
 * is one thing, and so is a page that isn't read yet: both go by their source. A note is as new as its last change, and
 * anything else as the day it came, however often it's read again. What the house has two pages for isn't among them.
 */
function things(level: number, shelf: number, kind: string, label: string, from: number, most: number): { things: unknown[]; /** With a label, how many of each kind have it. */ kinds?: Record<string, number> } {
  const some = db.query(`
    SELECT *, (SELECT substr(text, 1, 700) FROM pieces WHERE doc = t.id AND seq = 0) AS text FROM (
      SELECT d.id, s.id AS source, s.kind, s.shared AS shelf, d.title, d.type, d.state, d.problem, d.note, CASE s.kind WHEN 'page' THEN s.key ELSE '' END AS url, CASE s.kind WHEN 'page' THEN s.added WHEN 'files' THEN d.added ELSE d.changed END AS time
      FROM docs d JOIN sources s ON s.id = d.source WHERE s.kind <> 'repo' AND s.key <> '${TOLD}' AND d.key <> '${ABOUT}' AND d.state <> 'gone' AND s.state <> 'gone' AND s.shared >= ?1
      UNION ALL SELECT 0, id, kind, shared, title, '', state, problem, note, key, added
      FROM sources s WHERE state <> 'gone' AND shared >= ?1 AND (kind = 'repo' OR kind = 'page' AND NOT EXISTS (SELECT 1 FROM docs WHERE source = s.id AND state <> 'gone'))
    ) t WHERE (?2 < 0 OR shelf = ?2) AND (?3 = '' OR kind = ?3) AND (?6 = '' OR id > 0 AND id IN (SELECT doc FROM labelled WHERE name = ?6) OR source IN (SELECT source FROM labelled WHERE name = ?6))
    ORDER BY time DESC, id DESC, source DESC LIMIT ?4 OFFSET ?5`).all(level, shelf, kind, most, from, label) as { id: number; source: number }[];
  const labels = labelsOf(some.map((t) => t.id), some.map((t) => t.source));
  const kinds = label ? Object.fromEntries((db.query(`SELECT kind, count(*) AS n FROM ${CARRIED} WHERE name = ?1 AND shelf >= ?2 AND (?3 < 0 OR shelf = ?3) GROUP BY kind`).all(label, level, shelf) as { kind: string; n: number }[]).map((r) => [r.kind, r.n])) : undefined;
  return { things: some.map((t) => ({ ...t, labels: labels(t.id, t.source) })), kinds };
}

// --- Labels, and what was ---------------------------------------------------------------------------------------------

/** The labels of these notes and files, and of these repositories and pages. Whoever asks can read all of them. */
function labelsOf(docs: number[], sources: number[]): (doc: number, source: number) => string[] {
  const all = Map.groupBy(db.query("SELECT doc, source, name FROM labelled WHERE doc IN (SELECT value FROM json_each(?)) AND doc > 0 OR doc = 0 AND source IN (SELECT value FROM json_each(?)) ORDER BY name").all(JSON.stringify(docs), JSON.stringify(sources)) as { doc: number; source: number; name: string }[], (l) => `${l.doc} ${l.source}`);
  return (doc, source) => [...(all.get(`${doc} 0`) ?? []), ...(all.get(`0 ${source}`) ?? [])].map((l) => l.name);
}
/** Each label with how many things have it, as it's seen from a shelf. One that nothing has is named only to someone who sees every shelf: its name may tell what stood on Mine. */
function labels(level: number, shelf: number, kind: string): unknown[] {
  return db.query(`SELECT name, sum(n) AS n FROM (
    SELECT name, 1 AS n FROM ${CARRIED} WHERE shelf >= ?1 AND (?2 < 0 OR shelf = ?2) AND (?3 = '' OR kind = ?3)
    UNION ALL SELECT name, 0 FROM labels WHERE ?1 = ${MINE} AND ?2 < 0 AND ?3 = '') GROUP BY name ORDER BY name`).all(level, shelf, kind);
}
/** The word on each app's label, for whoever sees one of its labels somewhere. */
const apps = (level: number) => Object.fromEntries((db.query(`SELECT label, word FROM ${WORDS} WHERE ?1 = ${MINE} OR label IN (SELECT name FROM ${CARRIED} WHERE shelf >= ?1)`).all(level) as { label: string; word: string }[]).map((a) => [a.label, a.word]));
/** What a note said before, and which app wrote it if one did, where the shelf those words were written on can be read. */
const versions = (doc: number, level: number) => db.query(`SELECT v.id, v.at, v.text, coalesce(a.word, w.app) AS app FROM versions v LEFT JOIN written w ON w.doc = v.doc AND w.at = v.at LEFT JOIN ${WORDS} a ON a.label = '${APP}' || w.app WHERE v.doc = ? AND v.shelf >= ? AND v.until > ? ORDER BY v.at DESC LIMIT ?`).all(doc, level, Date.now() - KEPT_MS, VERSIONS);
/** Notes and files, and a label with the notes and files that went with it as one. */
const removed = () => db.query(`SELECT r.id, r.title, r.at, s.kind, s.shared AS shelf, CASE r.source WHEN 0 THEN (SELECT count(*) FROM removed WHERE at = r.at) - 1 ELSE 0 END AS had
  FROM removed r LEFT JOIN sources s ON s.id = r.source WHERE r.at > ? AND (r.source = 0 AND had > 0 OR s.id > 0 AND r.at NOT IN (SELECT at FROM removed WHERE source = 0)) ORDER BY r.at DESC, r.id`).all(Date.now() - KEPT_MS);

/** Someone at The house waits for what's said aloud, so there the words don't wait long for the meaning. It's known the next time. */
const inTime = (q: string, level: number) => (level === HOUSE ? Promise.race([meaning(q, level, 3000), Bun.sleep(400).then(() => null)]) : meaning(q, level, 3000));
/** What's found or listed, each with the words on its labels. */
function labelled<T extends { source: number }>(all: T[], id: (one: T) => number, level: number): (T & { labels: string[] })[] {
  const words = apps(level), of = labelsOf(all.map(id), all.map((one) => one.source));
  return all.map((one) => ({ ...one, labels: [...new Set(of(id(one), one.source).map((l) => words[l] ?? l))] }));
}
const library = (level: number): Library => ({
  search: async (q, most, source, labels) => {
    const { found = [], instead = [], absent = [] } = (await findNow<Got>("passages", { q, level, source, labels, most, near: await inTime(q, level), app: true })) ?? {};
    return { found: labelled(found, (f) => f.doc, level), instead, absent };
  },
  doc: (id) => { const doc = docOf(id, level); return doc && labelled([doc], (d) => d.id, level)[0]!; }, text: textOf, shut,
  docs: (source, name, page, size, labels) => { const { docs, total } = documents(source, name, page, size, level, labels); return { docs: labelled(docs, (d) => d.id, level), total }; },
  labels: () => { const words = apps(level); return (labels(level, -1, "") as { name: string; n: number }[]).filter((l) => l.n).map(({ name }) => ({ name, word: words[name] ?? name })); },
  sources: () => (view(level).state as unknown as { sources: Shelved[] }).sources,
  behind: () => (db.query("SELECT count(*) AS n FROM (SELECT 1 FROM unlearned u JOIN pieces p ON p.id = u.piece JOIN docs d ON d.id = p.doc JOIN sources s ON s.id = d.source WHERE s.shared >= ? LIMIT 21)").get(level) as { n: number }).n,
});
const keep = { remember: (args: object) => keeper.call<never>("remember", args), forget: (args: object) => keeper.call<never>("forget", args) };
const write: Write = { who: caller, save: (args) => keeper.call("save", args), change: (args) => keeper.call("change", args) };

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

const json = (body: unknown, status = 200, more: Record<string, string> = {}) => Response.json(body, { status, headers: { "cache-control": "no-store", "cross-origin-resource-policy": "same-origin", ...more } });
/** What became of a note, or that someone else changed it first. */
const changedNote = (kept: { conflict?: boolean }) => (kept.conflict ? json({ error: "This note was changed somewhere else since you opened it.", conflict: true }, 409) : json(kept));
const number = (value: string | null, or = 0) => { const n = Number(value); return value !== null && Number.isInteger(n) && n >= 0 ? n : or; };

/** The shelf that's asked for, if whoever asks may put something there. A page from before there were shelves names none, and its notes were for nobody else. */
function shelfFor(value: unknown, level: number): number {
  const shelf = value === undefined || value === null ? (level === MINE ? MINE : -1) : Number(value);
  if (![MINE, APPS, HOUSE].includes(shelf)) throw new Unreadable("It has to go on one of the shelves. This page may be an old one: load it again.");
  if (shelf < level) throw new Unreadable(level === NOBODY ? "Recall went back to an older copy of itself. Someone who's signed in has to look it over first." : "Sign in to put something on that shelf.");
  return shelf;
}

/** What's sent, but what can't be read by its kind is turned away before any of it is kept. All of it is heard out, or the browser would take the answer for a broken line. */
async function* readable(name: string, body: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  let head: Uint8Array | null = new Uint8Array(0), no = "", more = 0;
  for await (const part of body) {
    if (no && (more += part.length) > MAX_FILE) break;
    if (no) continue;
    if (!head) { yield part; continue; }
    head = Buffer.concat([head, part]);
    if (head.length < HEAD) continue;
    if (!(no = unreadable(name, head.subarray(0, HEAD)))) yield head;
    head = null;
  }
  if (head && !(no = unreadable(name, head))) yield head;
  if (no) throw new Unreadable(`Not saved. ${no}`);
}

async function upload(req: Request, p: URLSearchParams, long: number): Promise<Response> {
  const part = join(PARTS, crypto.randomUUID()), hash = new Bun.CryptoHasher("sha256"), name = p.get("name") ?? "file";
  try {
    if (free() < spare() + long) await keeper.call("clear", { need: long });
    const bytes = await save(part, readable(name, (req.body ?? new Blob([]).stream()) as unknown as AsyncIterable<Uint8Array>), MAX_FILE, (chunk) => { hash.update(chunk); });
    return json(await keeper.call("file", { part, hash: hash.digest("hex"), name, bytes, labels: p.getAll("label"), shelf: shelfFor(p.get("shelf"), levelOf(req)), by: levelOf(req) }));
  } catch (error) { rmSync(part, { force: true }); throw error; }
}

async function api(req: Request, url: URL, server: Bun.Server<undefined>): Promise<Response> {
  const p = url.searchParams, [, , what, id, more] = url.pathname.split("/"), n = number(id ?? null);
  // What they may read as the request begins. After waiting for the rest of it that's asked again: a password may have been set.
  const verb = `${req.method} ${what}`, level = levelOf(req), missing = () => json({ error: "That isn't in here any more. It may have been removed." }, 404);
  if (req.method !== "GET") for (const v of views.values()) v.cost = 0; // whoever changes something sees it at once
  // Another site open in the same browser mustn't be able to write here.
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
    case "GET state": return newer(req, p.get("since"));
    case "GET find": {
      const q = (p.get("q") ?? "").slice(0, 600);
      if (!q.trim()) return json({ q, results: [], kinds: {}, instead: [], meaning: false, ms: 0, last: true });
      return findStream({ q, level, typing: p.get("typing") === "1", kind: p.get("kind") || undefined, source: number(p.get("source")) || undefined, labels: p.get("label") ? [p.get("label")!] : undefined }, req);
    }
    case "GET ask": {
      const q = (p.get("q") ?? "").trim().slice(0, 600);
      if (!q) return json({ error: "Ask something first." }, 400);
      server.timeout(req, 0);
      return askStream(q, level, req);
    }
    // Those that were just dropped in, wherever they'd stand in the list.
    case "GET docs": if (p.has("ids")) return json({ docs: db.query(`SELECT ${LISTED} ${LISTS} AND d.id IN (SELECT value FROM json_each(?))`).all(level, JSON.stringify(p.get("ids")!.split(",", 100).map(Number))) });
      return json(documents(number(p.get("source")), (p.get("name") ?? "").slice(0, 200), number(p.get("page"), 1) || 1, 100, level));
    case "GET things": return json(things(level, number(p.get("shelf"), -1), p.get("kind") ?? "", p.get("label") ?? "", number(p.get("from")), Math.min(600, number(p.get("n"), 60))));
    case "GET doc": {
      const doc = docOf(n, level);
      if (!doc) return missing();
      if (more === "original") {
        const file = Bun.file(join(FILES, (db.query("SELECT file FROM docs WHERE id = ?").get(n) as Doc).file || "none"));
        if (!doc.original || !(await file.exists())) return json({ error: "There's no original of that." }, 404);
        const shown = doc.type === "pdf";
        return new Response(file, { headers: { ...GUARD, "content-security-policy": shown ? "frame-ancestors 'none'" : "sandbox; default-src 'none'", "content-type": shown ? "application/pdf" : "application/octet-stream", "content-disposition": `${shown ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.key.toWellFormed())}`, "cache-control": "no-store", "cross-origin-resource-policy": "same-origin" } });
      }
      if (more === "places") { const places = await finder.call("places", { doc: n, level, q: (p.get("q") ?? "").slice(0, 600) }); return docOf(n, levelOf(req)) ? json(places) : missing(); }
      if (more === "versions") return json({ changed: doc.changed, versions: versions(n, level) });
      const from = number(p.get("from")), most = Math.min(200, number(p.get("n"), 60));
      const { tag, ...rest } = doc;
      return json({ ...rest, labels: labelsOf([n], [doc.source])(n, doc.source), commit: (JSON.parse(tag || "{}") as { sha?: string }).sha ?? "", text: textOf(n, from, most) });
    }
    case "POST note": {
      if (long > MAX_NOTE * 4) throw new Unreadable("That's too long for a note. Save it as a file and drop it in.");
      const { text, key, was, labels, shelf } = await body<{ text: string; key?: string; was?: number; labels?: string[]; shelf?: number }>(), by = levelOf(req);
      return changedNote(await keeper.call("note", { text, key, was, labels, id: n || undefined, shelf: n ? HOUSE : shelfFor(shelf, by), by }));
    }
    case "POST tick": { const { line, at, on } = await body<{ line: string; at: number; on: boolean }>(); return changedNote(await keeper.call("tick", { id: n, line, at, on, by: levelOf(req) })); }
    case "POST version": { const { version, was } = await body<{ version: number; was?: number }>(); return changedNote(await keeper.call("back", { id: n, version: Number(version), was, by: levelOf(req) })); }
    case "GET labels": return json({ labels: labels(level, number(p.get("shelf"), -1), p.get("kind") ?? "") });
    case "POST label": { const { doc, source, name, on } = await body<{ doc?: number; source?: number; name: string; on: boolean }>(); return json(await keeper.call("label", { id: Number(doc) || undefined, source: Number(source) || undefined, name, on: on === true, by: levelOf(req) })); }
    case "GET removed": return json({ removed: level === MINE ? removed() : [] });
    case "POST removed": return json(await keeper.call("restore", { id: n, by: level }));
    // One that nothing has, or with `all` a label and everything that has it.
    case "DELETE label": case "DELETE removed": if (level > MINE) return json({ error: "Sign in first." }, 403); return json(await (what === "label" ? keeper.call(p.has("all") ? "removeLabel" : "forgetLabel", { name: p.get("name") ?? "" }) : keeper.call("forgetDoc", { id: n })));
    case "POST add": { const { address, labels, shelf } = await body<{ address: string; labels?: string[]; shelf?: number }>(), by = levelOf(req); return json(await keeper.call("add", { address, labels, shelf: shelfFor(shelf, by), by })); }
    case "POST file": {
      shelfFor(p.get("shelf"), level);
      if (long > MAX_FILE) throw new Unreadable(`It's bigger than ${MAX_FILE / 1048576} MB, which is more than Recall takes.`);
      return upload(req, p, long);
    }
    // Moving one to another shelf.
    case "POST doc": { const { shelf } = await body<{ shelf: number }>(), by = levelOf(req); return json(await keeper.call("move", { id: n, shelf: shelfFor(shelf, by), by })); }
    case "POST source": { const { shelf, refresh } = await body<{ shelf?: number; refresh?: boolean }>(), by = levelOf(req); return json(await keeper.call("set", { id: n, shelf: shelf === undefined ? undefined : shelfFor(shelf, by), refresh: refresh === true, by })); }
    case "DELETE source": return json(await keeper.call("removeSource", { id: n, by: level }));
    case "DELETE doc": return json(await keeper.call("removeDoc", { id: n, by: level }));
    case "DELETE said": if (level > MINE) return json({ error: "Sign in first." }, 403); if (!get<string>(db, "said")) trouble = ""; return json(await keeper.call("seen"));
    case "POST password": {
      if (level > MINE) return json({ error: "Sign in first." }, 403);
      const token = await setPassword((await body<{ password: string }>()).password, () => signedIn(req));
      moved(HOUSE);
      return json({}, 200, { "set-cookie": cookie(req, token) });
    }
    case "POST session": { const token = await rightPassword((await body<{ password: string }>()).password); return token ? json({}, 200, { "set-cookie": cookie(req, token) }) : json({ error: "That isn't the password." }, 403); }
    case "DELETE session": return json({}, 200, { "set-cookie": cookie(req) });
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

for (const [port, way] of [[APPS_PORT, door(APPS, library(APPS), keep)], [WRITE_PORT, door(APPS, library(APPS), keep, write)], [HOUSE_PORT, door(HOUSE, library(HOUSE), keep)]] as const) {
  Bun.serve({
    port, maxRequestBodySize: 1048576, idleTimeout: 60,
    fetch: (req, server) => mcp(req, way, server.requestIP(req)?.address ?? ""),
    error(error) { console.error("mcp:", error); return new Response(null, { status: 500 }); },
  });
}

// A thread that says nothing for two minutes is stuck; so is Recall, and a restart is the way out.
setInterval(() => {
  for (const [name, each] of [["find", finder], ["keep", keeper]] as const) {
    const timer = setTimeout(() => { console.error(`the ${name} thread is stuck`); process.exit(1); }, 120_000);
    each.call("ping").catch(() => {}).finally(() => clearTimeout(timer));
  }
}, 60_000);

process.on("SIGTERM", () => { void Promise.race([keeper.call("leave"), Bun.sleep(3000)]).finally(() => process.exit(0)); });
console.log(`Recall ${VERSION} on ${PORT}, for other apps on ${APPS_PORT} and ${WRITE_PORT}, for the house on ${HOUSE_PORT}; embeddings ${EMBEDDINGS || "not provided"}, model ${MODEL || "not provided"}, cluster ${CLUSTER || "not provided"}`);
