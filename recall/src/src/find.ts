// Finding. It runs in a thread of its own, so a search never holds up the page, and taking in never holds up a search.

import { parse, type Query, type Term } from "./public/words.js";
import { excerpt, light, matcher, read, type Read } from "./public/rank.js";
import type { Scale } from "./embed.ts";
import { Meanings, dot } from "./meaning.ts";
import { MINE, get, ofKey, open, type Database } from "./store.ts";

/** `level` is the shelf at which whoever asks reads: they get what stands there and below, and nothing in the answer comes from what's above. */
export type Ask = { q: string; level: number; typing?: boolean; near?: Float32Array | null; kind?: string; source?: number; /** Any of these. */ labels?: string[]; most?: number };
export type Passage = {
  piece: number; doc: number; seq: number; loc: number; at: number; trail: string; text: string;
  title: string; key: string; type: string; source: number; kind: string; from: string; url: string; sha: string; changed: number; lines: number; outline: string; pieces: number; shelf: number; told: number;
};
export type Found = Passage & { score: number; read: Read; meaning: number; by: "words" | "meaning" | "both"; light: number };
export type Shown = {
  doc: number; seq: number; loc: number; at: number; trail: string; title: string; key: string; type: string; kind: string; source: number; from: string; url: string; changed: number; lines: number; outline: string; pieces: number; shelf: number; told: number;
  text: string; marks: [number, number][]; line: number; light: number; by: Found["by"]; found: string[]; missing: string[]; how: Read["how"];
  more: { seq: number; loc: number; at: number; trail: string; text: string; marks: [number, number][]; by: Found["by"] }[];
};
export type Answer = { q: string; results: Shown[]; kinds: Record<string, number>; instead: [string, string][]; absent: string[]; meaning: boolean; ms: number };

/** A word as FTS5 takes it, whatever is in it. */
const quoted = (w: string) => `"${w.replaceAll('"', '""')}"`;
const CANDIDATES = 160;
const NEAR = 80;

/**
 * How words and meaning add up, measured on test/questions.json with two unlike models; the best is a wide plateau.
 * `power` keeps passages with only some of the words from standing over one that means the same. `alone` is how near
 * a passage with none of the words has to be: 0 is nothing to do with it, 1 as near as a question and its answer.
 * `code` is what code is worth to a question in plain words.
 */
export const WEIGHTS = { power: 1.7, meaning: 0.32, alone: 0.9, code: 0.9 };

/**
 * How well a passage fits a question, 0 to 1, for a program that has to tell a match from a guess: 0.5 or more is one.
 * Chosen on forty questions to a made-up home, where it keeps every right passage and lets one in eight remarks about
 * something else through; on the questions of test/ it keeps 19 in 20 of those that are found by any of their words.
 */
export const fit = ({ read: { cover }, meaning }: Pick<Found, "read" | "meaning">, learned: boolean): number => Math.round(100 * Math.min(1, learned ? Math.max((cover + meaning / 2) / 1.9, meaning / 3) : cover / 1.25)) / 100;

export class Finder {
  meanings = new Meanings();
  private count = 0;
  private counted = 0;
  constructor(private db: Database) {}

  /** What FTS5 finds, best first by its own ranking, with each term's weight worked out on the way. `apart` where there's more than the asker may know of, and `only` the passages that count, where not all do. */
  private words(q: Query, allowed: number[] | null, gone: number[], apart: boolean, only: string): number[] {
    const { db } = this;
    const terms = q.terms.filter((t) => t.weight > 0);
    if (!terms.length) return [];
    // A word that is nearly everywhere says little about where to look, if others say more.
    const rare = terms.filter((t) => t.known && t.idf > 1);
    const looked = rare.length >= 2 || (rare.length && rare[0].w.length > 2) ? rare : terms;
    const ways = (t: Term) => [...new Set([quoted(t.w), quoted("~" + t.s), quoted(t.s), ...t.alts.map(quoted), ...(t.prefix && !/^[a-z0-9]$/.test(t.w) ? [quoted(t.w) + "*"] : [])])].join(" OR ");
    // With the plus SQLite looks each match up among them. Without it, it asks FTS5 anew for every one of them.
    const among = only && " AND +rowid IN (SELECT value FROM json_each(?2))", also = only ? [only] : [];
    const within = allowed ? ` AND src : (${allowed.map((id) => `"s${id}"`).join(" OR ") || '"none"'})` : "";
    if (apart) {
      // FTS5 ranks by how rare a word is in all there is, so its order would tell what the rest holds. Here only the passages
      // they may read count: those with the most of the words, a heading's twice, then the newest.
      const worth = new Map<number, number>(), sql = db.query(`SELECT rowid FROM words WHERE words MATCH ?1${among} ORDER BY rowid DESC LIMIT 20000`);
      for (const t of looked) for (const where of ["{title trail body}", "{title trail}"]) for (const [id] of sql.values(`${where} : (${ways(t)})${within}`, ...also) as [number][]) worth.set(id, (worth.get(id) ?? 0) + t.idf);
      return [...worth].sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, CANDIDATES * 3).map(([id]) => id);
    }
    let match = `{title trail body} : (${looked.map(ways).join(" OR ")})${within}`;
    if (gone.length) match += ` NOT src : (${gone.map((id) => `"s${id}"`).join(" OR ")})`;
    return (db.query(`SELECT rowid FROM words WHERE words MATCH ?1${among} ORDER BY bm25(words, 0, 2.5, 2, 1) LIMIT ${CANDIDATES}`).all(match, ...also) as { rowid: number }[]).map((r) => r.rowid);
  }

  /**
   * Gives each term its weight by how rare it is, and a word that's nowhere the nearest ones that are somewhere. With
   * `within` only those sources count, so what someone gets tells them nothing about the words in the rest.
   */
  private weigh(q: Query, within: number[] | null): { instead: [string, string][]; absent: string[] } {
    const { db } = this;
    const total = within
      ? (db.query("SELECT coalesce(sum(pieces), 0) AS n FROM docs WHERE source IN (SELECT value FROM json_each(?))").get(JSON.stringify(within)) as { n: number }).n
      : this.total();
    const all = db.query("SELECT coalesce(sum(doc), 0) AS n FROM vocabulary WHERE term IN (?, ?, ?)"), some = db.query("SELECT count(*) AS n FROM (SELECT 1 FROM words WHERE words MATCH ? LIMIT 20000)");
    const starting = db.query("SELECT coalesce(sum(doc), 0) AS n FROM (SELECT doc FROM vocabulary WHERE term >= ? AND term < ? LIMIT 300)");
    const src = within && ` AND src : (${within.map((id) => `"s${id}"`).join(" OR ") || '"none"'})`;
    const count = (sql: typeof some, ...args: string[]) => (sql.get(...args) as { n: number }).n;
    const often = (t: Pick<Term, "w" | "s">) => (src ? count(some, `{title trail body} : (${quoted(t.w)} OR ${quoted("~" + t.s)} OR ${quoted(t.s)})${src}`) : count(all, t.w, "~" + t.s, t.s === t.w ? "" : t.s));
    const begin = (w: string) => (src ? count(some, `{title trail body} : (${quoted(w)}*)${src}`) : count(starting, w, w + "\u{10ffff}"));
    const instead: [string, string][] = [], absent: string[] = [];
    let looked = 0;
    for (const t of q.terms) {
      let n = often(t);
      if (!n && t.prefix && !/^[a-z0-9]$/.test(t.w)) n = begin(t.w);
      if (!n && !t.whole) {
        // Nowhere as it stands: as the beginning of another word, else as a slip. Looking for slips takes time, so only for the first few.
        if (!t.prefix && t.w.length > 2 && (n = begin(t.w))) t.prefix = true;
        else if (looked++ < 4) {
          t.alts = this.nearest(t.w, src ? (w) => often({ w, s: w }) : null);
          if (t.alts.length) { instead.push([t.raw, t.alts[0]]); n = t.alts.reduce((sum, w) => sum + often({ w, s: w }), 0); }
        }
      }
      t.known = n > 0;
      t.idf = Math.log(1 + (total - Math.min(n, total) + 0.5) / (n + 0.5));
      // A joined word that is nowhere leaves it to its parts.
      if (t.whole && t.parts.length && !n) t.weight = 0;
    }
    for (const t of q.terms) if (!t.known && t.weight === 1) absent.push(t.raw);
    // A word that's nowhere can't tell one passage from another, so it counts for no more than one that can.
    const most = Math.max(0, ...q.terms.filter((t) => t.known).map((t) => t.idf));
    if (most) for (const t of q.terms) if (!t.known) t.idf = Math.min(t.idf, most);
    return { instead, absent };
  }

  private total(): number {
    if (Date.now() - this.counted > 5000 || Date.now() < this.counted) {
      this.count = (this.db.query("SELECT coalesce(sum(pieces), 0) AS n FROM docs").get() as { n: number }).n;
      this.counted = Date.now();
    }
    return this.count;
  }

  /** Words one or two slips away from `w`, the most used first, as `often` counts them where only some sources may count. */
  private nearest(w: string, often: ((w: string) => number) | null): string[] {
    if (w.length < 4 || w.length > 24 || !/^(?:\p{Script=Latin}+|\p{Script=Cyrillic}+|\p{Script=Greek}+|\p{Script=Arabic}+|\p{Script=Hebrew}+)$/u.test(w)) return [];
    const most = w.length > 7 ? 2 : 1;
    const found: [string, number, number][] = [];
    // The first letter is nearly always right; a swap of the first two is the exception.
    for (const first of new Set([w[0], w[1]])) {
      for (const { term, doc } of this.db.query("SELECT term, doc FROM vocabulary WHERE term >= ? AND term < ?").iterate(first, first + "\u{10ffff}") as Iterable<{ term: string; doc: number }>) {
        if (Math.abs(term.length - w.length) > most || (first !== w[0] && term[1] !== w[0])) continue;
        const slips = distance(w, term, most);
        if (slips <= most) found.push([term, slips, doc]);
      }
    }
    for (const slips of [1, 2]) {
      let some = found.filter((f) => f[1] === slips);
      if (often) some = some.map(([term]): [string, number, number] => [term, slips, often(term)]).filter((f) => f[2]);
      if (some.length) return some.sort((a, b) => b[2] - a[2]).slice(0, 3).map((f) => f[0]);
    }
    return [];
  }

  /** The passages for a query, best first, each with why. All of it reads the library as it was at one moment, so nothing that's moved meanwhile is half here. */
  find = (ask: Ask) => this.db.transaction(() => this.look(ask))();

  private look(ask: Ask): { found: Found[]; query: Query; instead: [string, string][]; absent: string[]; meaning: boolean } {
    const { db } = this;
    const q = parse(ask.q, ask.typing);
    const sources = db.query("SELECT id, kind, shared, state FROM sources").all() as { id: number; kind: string; shared: number; state: string }[];
    const gone = sources.filter((s) => s.state === "gone").map((s) => s.id);
    const some = Boolean(ask.level > MINE || ask.kind || ask.source);
    const allowed = sources.filter((s) => s.state !== "gone" && s.shared >= ask.level && (!ask.kind || s.kind === ask.kind) && (!ask.source || s.id === ask.source)).map((s) => s.id);
    const { instead, absent } = this.weigh(q, some ? allowed : null);
    // A label stands on single notes as well, so it's the passages themselves that are picked.
    const only = ask.labels ? (db.query("WITH l AS (SELECT doc, source FROM labelled WHERE name IN (SELECT value FROM json_each(?))) SELECT p.id FROM pieces p JOIN docs d ON d.id = p.doc WHERE d.id IN (SELECT doc FROM l) OR d.source IN (SELECT source FROM l)").values(JSON.stringify(ask.labels)) as [number][]).map(([id]) => id) : null;
    const none = some && !allowed.length;
    const ids = new Set(none ? [] : this.words(q, some ? allowed : null, gone, ask.level > MINE, only ? JSON.stringify(only) : ""));
    const W = WEIGHTS;

    // By meaning: the nearest by the small numbers, put in exact order by the full ones.
    const exact = new Map<number, number>();
    let near: ReturnType<Meanings["search"]> | null = null;
    if (ask.near && ask.near.length === this.meanings.dims && this.meanings.size && !none) {
      near = this.meanings.search(ask.near, NEAR, some || gone.length ? new Set(allowed) : null, only && new Set(only));
      if (!near.count) near = null;
    }
    if (near && ask.near) {
      for (const { piece, v } of db.query("SELECT piece, v FROM vectors WHERE piece IN (SELECT value FROM json_each(?))").all(JSON.stringify(near.top.map((t) => t[0]))) as { piece: number; v: Uint8Array }[]) {
        exact.set(piece, dot(new Float16Array(v.buffer, v.byteOffset, v.byteLength / 2), ask.near));
        ids.add(piece);
      }
    }
    // How near counts from what this question lies to the library on the whole, and in a small one from what the model
    // was found to give two things that have nothing to do with each other.
    const scale = near ? (JSON.parse(get<string>(db, "scale") ?? "null") as Scale | null) ?? { style: 0, far: near.mean, near: near.mean + near.spread * 4 } : null;
    const usual = near && scale ? (near.mean * near.count + scale.far * 50) / (near.count + 50) : 0;
    const closeness = (piece: number) => {
      const n = near ? exact.get(piece) ?? near.near(piece) : undefined;
      return n === undefined ? 0 : Math.max(0, (n - usual) / (scale!.near - scale!.far));
    };

    const match = matcher(q);
    // Asked in plain words, prose that says it comes a little before code that does it.
    const words = !/[a-z][A-Z]|_|[A-Z]{3}|[(){};=]|\w\.\w/.test(ask.q);
    const found: Found[] = [];
    for (const p of db.query(`
      SELECT p.id AS piece, p.doc, p.seq, p.loc, p.at, p.trail, p.text, d.title, d.key, d.type, d.source, d.changed, d.lines, d.outline, d.pieces, s.kind, s.title AS "from", CASE WHEN s.kind IN ('repo', 'page') THEN s.key ELSE '' END AS url, s.shared AS shelf, s.key = 'told' AS told, CASE s.tag WHEN '' THEN '' ELSE coalesce(json_extract(s.tag, '$.sha'), '') END AS sha
      FROM pieces p JOIN docs d ON d.id = p.doc JOIN sources s ON s.id = d.source
      WHERE p.id IN (SELECT value FROM json_each(?)) AND d.state <> 'gone' AND s.state <> 'gone' AND s.shared >= ?`).all(JSON.stringify([...ids]), ask.level) as Passage[]) {
      const r = read({ title: p.title, trail: p.trail, text: p.text, path: p.kind === "page" ? new URL(p.url).hostname : p.kind === "notes" ? undefined : p.key }, q, match);
      if (q.phrases.length && !r.phrase) continue;
      const meaning = closeness(p.piece);
      if (r.cover < 0.3 && meaning < W.alone) continue;
      const lit = light(r), score = (Math.max(0, r.score) ** W.power + W.meaning * meaning) * (words && p.type === "code" ? W.code : 1);
      const by = meaning < W.alone ? "words" : lit < 2 ? "meaning" : "both";
      // By meaning alone the light is how near it is: a question and its answer lie at 1 or more.
      found.push({ ...p, score, read: r, meaning, light: by === "meaning" ? Math.min(4, Math.max(1, Math.floor((meaning - W.alone) / 0.35) + 1)) : lit, by });
    }
    found.sort((a, b) => b.score - a.score || b.changed - a.changed || a.piece - b.piece);
    return { found, query: q, instead, absent, meaning: near !== null };
  }

  /** The same, one result a document, as the page shows it. */
  shown(ask: Ask): Answer {
    const start = performance.now();
    const { found, query, instead, absent, meaning } = this.find(ask);
    const docs = new Map<number, Found[]>();
    for (const f of found) { const had = docs.get(f.doc); if (had) had.push(f); else docs.set(f.doc, [f]); }
    // How many documents of each kind, whichever kind is looked at.
    const kinds: Record<string, number> = {};
    for (const [, kind] of new Map((ask.kind ? this.find({ ...ask, kind: undefined }).found : found).map((f) => [f.doc, f.kind]))) kinds[kind] = (kinds[kind] ?? 0) + 1;
    const results = [...docs.values()].slice(0, ask.most ?? 24).map(([best, ...rest]): Shown => {
      const cut = excerpt(best.text, best.read.hits, best.type);
      return {
        doc: best.doc, seq: best.seq, loc: best.loc, at: best.at, trail: best.trail, title: best.title, key: best.key, type: best.type, kind: best.kind, source: best.source, from: best.from, url: link(best, cut.line),
        changed: best.changed, lines: best.lines, outline: best.outline, pieces: best.pieces, shelf: best.shelf, told: best.told, text: cut.text, marks: cut.marks, line: cut.line, light: best.light, by: best.by, found: best.read.found, missing: best.read.missing, how: best.read.how,
        more: rest.filter((r) => r.score > best.score * 0.45).slice(0, 6).map((r) => { const c = excerpt(r.text, r.read.hits, r.type === "code" ? "text" : r.type, 110); return { seq: r.seq, loc: r.loc, at: r.at, trail: r.trail, text: c.text, marks: c.marks, by: r.by }; }),
      };
    });
    return { q: query.text, results, kinds, instead, absent, meaning, ms: Math.round((performance.now() - start) * 10) / 10 };
  }

  /** Where in one document the query is found, from its start to its end, and whether its last word is only half of the one meant. */
  places({ doc, q: text, level }: { doc: number; q: string; level: number }): { places: { seq: number; at: number; loc: number }[]; half: boolean } {
    const { db } = this;
    const q = parse(text), last = q.terms.findLast((t) => !t.whole), typed = parse(text, true).terms.findLast((t) => !t.whole)?.prefix;
    this.weigh(q, level > MINE ? (db.query("SELECT id FROM sources WHERE state <> 'gone' AND shared >= ?").all(level) as { id: number }[]).map((s) => s.id) : null);
    const ends = db.query("SELECT min(id) AS a, max(id) AS b FROM pieces WHERE doc = ?").get(doc) as { a: number; b: number };
    if (!ends.a) return { places: [], half: false };
    const within = (what: string, most: number) => db.query("SELECT p.seq, p.at, p.loc, p.trail, p.text FROM words w JOIN pieces p ON p.id = w.rowid WHERE w.words MATCH ? AND w.rowid BETWEEN ? AND ? AND p.doc = ? LIMIT ?").all(what, ends.a, ends.b, doc, most) as { seq: number; at: number; loc: number; trail: string; text: string }[];
    const ways = (t: Term) => [...[t.w, "~" + t.s, t.s, ...t.alts].map(quoted), ...(t.prefix ? [`${quoted(t.w)}*`] : [])].join(" OR ");
    if (last && typed && !within(`{title trail body} : (${ways(last)})`, 1).length) last.prefix = true;
    const half = Boolean(last?.prefix), any = q.terms.filter((t) => t.weight > 0).map(ways).join(" OR ");
    if (!any) return { places: [], half };
    const match = matcher(q), rows = within(`body : (${any})`, 5000);
    const scored = rows.map((r) => ({ r, score: read({ title: "", trail: r.trail, text: r.text }, q, match).score }));
    const best = Math.max(0, ...scored.map((s) => s.score));
    return { places: scored.filter((s) => s.score >= best * 0.5).sort((a, b) => b.score - a.score).slice(0, 200).map(({ r }) => ({ seq: r.seq, at: r.at, loc: r.loc })).sort((a, b) => a.seq - b.seq), half };
  }

  /** Full passages, at most `most`, and at most three of one document. */
  passages(ask: Ask): { found: (Found & { fit: number })[]; instead: [string, string][]; absent: string[] } {
    const per = new Map<number, number>(), { found, instead, absent, meaning } = this.find(ask);
    return { found: found.map((f) => ({ ...f, fit: fit(f, meaning) })).filter((f) => { const n = (per.get(f.doc) ?? 0) + 1; per.set(f.doc, n); return n <= 3; }).slice(0, ask.most ?? 8), instead, absent };
  }
}

/** Where the original is, at the spot where that can be said. */
export function link(p: Pick<Passage, "kind" | "url" | "key" | "sha" | "loc" | "type">, line = 0): string {
  if (p.kind === "page") return p.url;
  if (p.kind !== "repo") return "";
  const { repo, ref } = ofKey(p.url);
  return `https://github.com/${repo}/blob/${p.sha || (ref || "HEAD").split("/").map(encodeURIComponent).join("/")}/${p.key.split("/").map(encodeURIComponent).join("/")}${p.type === "html" ? "" : `${p.type === "markdown" ? "?plain=1" : ""}#L${p.loc + line}`}`; // an HTML file's lines aren't its text's
}

/** Slips between two words: a letter wrong, missing, extra, or two swapped. Gives up past `most`. */
export function distance(a: string, b: string, most: number): number {
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      now[j] = Math.min(one[j] + 1, now[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) now[j] = Math.min(now[j], two[j - 2] + 1);
      if (now[j] < least) least = now[j];
    }
    if (least > most) return most + 1;
    two = one; one = now;
  }
  return one[b.length];
}

/** The meaning on disk into memory, in steps, so words can be searched meanwhile. */
export async function load(finder: Finder, db: Database): Promise<void> {
  let last = 0;
  for (;;) {
    const rows = db.query("SELECT v.piece, d.source, v.v FROM vectors v JOIN pieces p ON p.id = v.piece JOIN docs d ON d.id = p.doc WHERE v.piece > ? ORDER BY v.piece LIMIT 1000").all(last) as { piece: number; source: number; v: Uint8Array }[];
    if (!rows.length) return;
    for (const r of rows) finder.meanings.add(r.piece, r.source, new Float16Array(r.v.buffer, r.v.byteOffset, r.v.byteLength / 2));
    last = rows[rows.length - 1].piece;
    await Bun.sleep(0);
  }
}

if (!Bun.isMainThread) {
  const db = open(48, true);
  const finder = new Finder(db);
  self.onmessage = ({ data }: MessageEvent) => {
    const { id, op, args } = data as { id: number; op: string; args: never };
    try {
      let answer: unknown = null;
      if (op === "shown") answer = finder.shown(args);
      else if (op === "passages") { const { found, ...rest } = finder.passages(args); answer = { ...rest, found: found.map(({ read: r, ...f }) => ({ ...f, found: r.found, link: link(f) })) }; }
      else if (op === "places") answer = finder.places(args);
      else if (op === "learned") for (const [piece, source, v] of args as [number, number, Float16Array][]) finder.meanings.add(piece, source, v);
      else if (op === "moved") { const { pieces, source } = args as { pieces: number[]; source: number }; for (const piece of pieces) finder.meanings.move(piece, source); }
      else if (op === "dropped") for (const piece of args as number[]) finder.meanings.drop(piece);
      else if (op === "forget") finder.meanings.clear();
      if (id) self.postMessage({ id, answer });
    } catch (error) { if (id) self.postMessage({ id, error: String((error as Error).stack ?? error) }); else throw error; }
  };
  await load(finder, db);
}
