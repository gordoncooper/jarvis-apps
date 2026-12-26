// @ts-check
// How well a passage answers a query, and why, from what can be checked in the passage itself.

import { HAS_UNSPACED, eachWord, stem, squash } from "./words.js";

/** @typedef {import("./words.js").Query} Query */
/** @typedef {{t: number, level: number, s: number, e: number, i: number}} Hit */
/** `how` is where the words found stand: together, in one sentence, in one passage, or some only in its headings. */
/** @typedef {{score: number, cover: number, hits: Hit[], found: string[], missing: string[], how: "together"|"sentence"|"passage"|"heading"|"none", phrase: boolean}} Read */

/** Looks up a word among the query's terms. @param {Query} q */
export function matcher(q) {
  /** @type {Map<string, number>} */ const exact = new Map();
  /** @type {Map<string, number>} */ const stems = new Map();
  /** @type {Map<string, number>} */ const alts = new Map();
  /** @type {[string, number][]} */ const starts = [];
  q.terms.forEach((t, i) => {
    exact.set(t.w, i);
    if (!stems.has(t.s)) stems.set(t.s, i);
    for (const alt of t.alts) { alts.set(alt, i); if (!stems.has(stem(alt))) alts.set("~" + stem(alt), i); }
    if (t.prefix) starts.push([t.w, i]);
  });
  /** @param {string} word @returns {[number, number] | null} the term, and how good the match is */
  return (word) => {
    let i = exact.get(word);
    if (i !== undefined) return [i, 1];
    const s = stem(word);
    if ((i = stems.get(s)) !== undefined) return [i, 0.92];
    if ((i = alts.get(word) ?? alts.get("~" + s)) !== undefined) return [i, 0.8];
    for (const [w, t] of starts) if (word.startsWith(w)) return [t, 0.6 + (0.35 * w.length) / word.length];
    return null;
  };
}

/**
 * @param {{title: string, trail: string, text: string, path?: string}} piece @param {Query} q
 * @param {ReturnType<typeof matcher>} match @returns {Read}
 */
export function read(piece, q, match) {
  const n = q.terms.length;
  /** @type {Hit[]} */
  const hits = [];
  const best = new Float64Array(n), count = new Float64Array(n), head = new Float64Array(n);
  /** @type {Set<number>} */ const beside = new Set();
  /** Which joined words have their parts side by side in a text: in their order, or a name and its number either way round. @param {{t: number, i: number}[]} seen */
  const look = (seen) => q.terms.forEach(({ parts, raw }, i) => {
    if (parts.length < 2) return;
    const words = seen.filter((h) => !q.terms[h.t].parts.length), ways = [parts, ...(parts.length === 2 && /\p{L}/u.test(raw) ? [[parts[1], parts[0]]] : [])];
    if (words.some((h, at) => ways.some((way) => way.every((part, k) => words[at + k]?.t === part && words[at + k].i === h.i + k)))) beside.add(i);
  });
  let words = 0;
  eachWord(piece.text, (word, s, e, whole) => {
    if (!whole) words++;
    const m = match(word);
    if (!m || !q.terms[m[0]].weight) return;
    hits.push({ t: m[0], level: m[1], s, e, i: words });
    if (m[1] > best[m[0]]) best[m[0]] = m[1];
    count[m[0]] += m[1];
  });
  look(hits);
  /** @param {string} text @param {number} worth */
  const above = (text, worth) => {
    /** @type {{t: number, i: number}[]} */ const seen = [];
    let i = 0;
    eachWord(text, (word, _s, _e, whole) => {
      if (!whole) i++;
      const m = match(word);
      if (!m) return;
      seen.push({ t: m[0], i });
      if (m[1] * worth > head[m[0]]) head[m[0]] = m[1] * worth;
    });
    look(seen);
  };
  above(piece.trail, 0.8);
  above(piece.title, 0.72);
  if (piece.path) above(piece.path, 0.6);

  // LV 450 or min_bar stands for its parts, which then weigh little, unless they stand here side by side and only it doesn't.
  const weight = q.terms.map((t) => t.weight), parts = new Set();
  q.terms.forEach((t, i) => {
    if (!t.whole || !t.parts.length || !t.weight) return;
    if (!best[i] && !head[i] && beside.has(i)) weight[i] = 0;
    else for (const part of t.parts) { weight[part] = 0.3; parts.add(part); }
  });
  // Then the L of another code is no match for L-07, wherever L-07 itself stands.
  const own = whole(q, hits);
  if (own.length < hits.length) hits.splice(0, hits.length, ...own);
  let got = 0, all = 0, covered = 0, inBody = 0;
  /** @type {string[]} */ const found = [];
  /** @type {string[]} */ const missing = [];
  for (let i = 0; i < n; i++) {
    const t = q.terms[i], worth = t.idf * weight[i];
    if (!worth) continue;
    all += worth;
    const often = count[i] ? 0.8 + (0.2 * count[i]) / (count[i] + 1 + words / 300) : 0;
    const body = best[i] * often;
    got += worth * Math.min(1.1, Math.max(body, head[i]) + (body && head[i] ? 0.14 : 0));
    const seen = body > 0 || head[i] > 0;
    if (seen) covered += worth;
    if (!parts.has(i)) { (seen ? found : missing).push(t.raw); if (body) inBody++; }
  }
  if (!all) return { score: 0, cover: 0, hits, found, missing, how: "none", phrase: false };
  const cover = covered / all;
  // Where they stand is asked of single words, so 18mm and 18 mm are as close as each other.
  const single = q.terms.map((t) => !t.parts.length), main = single.filter(Boolean).length, near = window(hits.filter((h) => single[h.t]), n);
  const flat = q.phrases.length || n > 1 ? squash(piece.text) : "";
  const phrase = q.phrases.length ? q.phrases.every((p) => holds(flat, p, false)) : n > 1 && holds(flat, squash(q.text), Boolean(q.terms[n - 1].prefix));
  let score = (got / all) * (0.55 + 0.45 * cover);
  if (near.terms > 1) score += 0.16 * cover * (near.terms / Math.max(near.terms, near.width)) * (near.terms / main);
  if (phrase) score += 0.12;
  if (piece.text.length < 60) score *= 0.94;
  /** @type {Read["how"]} */
  let how = "none";
  if (hits.length || cover) {
    if (inBody < found.length) how = missing.length && inBody ? "passage" : "heading";
    else if (near.width <= near.terms + 1) how = "together";
    else how = /[.!?。！？]["'’”)]*\s|\n\s*\n/.test(piece.text.slice(near.s, near.e)) ? "passage" : "sentence";
  }
  return { score, cover, hits, found, missing, how, phrase };
}

/** The hits without the stray parts of joined words that are found whole among them. @template {{t: number, s: number, e: number}} H @param {Query} q @param {H[]} hits @returns {H[]} */
export function whole(q, hits) {
  /** @type {Map<number, H[]>} */ const by = new Map();
  for (const h of hits) if (q.terms[h.t].parts.length) for (const part of q.terms[h.t].parts) { const had = by.get(part); if (had) had.push(h); else by.set(part, [h]); }
  return by.size ? hits.filter((h) => { const all = by.get(h.t); return !all || all.some((w) => w.s <= h.s && h.e <= w.e); }) : hits;
}

/** Is a run of words in a text, from the beginning of one to the end of one? `half` lets it end inside one. @param {string} flat @param {string} p @param {boolean} half */
function holds(flat, p, half) {
  if (!p) return false;
  const free = (/** @type {number} */ at, /** @type {string} */ own) => at < 0 || at >= flat.length || flat[at] === " " || HAS_UNSPACED.test(own);
  for (let at = flat.indexOf(p); at >= 0; at = flat.indexOf(p, at + 1)) if (free(at - 1, p[0]) && (half || free(at + p.length, p[p.length - 1]))) return true;
  return false;
}

/** The tightest stretch that holds every term found. @param {Hit[]} hits @param {number} n */
function window(hits, n) {
  const have = new Int32Array(n);
  let terms = 0;
  for (const h of hits) if (!have[h.t]++) terms++;
  have.fill(0);
  let inside = 0, from = 0, width = Infinity, s = 0, e = 0;
  for (let to = 0; to < hits.length; to++) {
    if (!have[hits[to].t]++) inside++;
    while (inside === terms) {
      const w = hits[to].i - hits[from].i + 1;
      if (w < width) { width = w; s = hits[from].s; e = hits[to].e; }
      if (!--have[hits[from++].t]) inside--;
    }
  }
  return { terms, width: Math.max(1, width), s, e };
}

/**
 * How much light a result gets, 4 to 0, from facts and never from the other results, so a weak search looks weak.
 * @param {Read} r
 */
export function light(r) {
  if (r.phrase) return 4;
  if (r.cover >= 0.999) return r.how === "together" ? 4 : r.how === "sentence" ? 3 : 2;
  if (r.cover >= 0.75) return r.how === "together" || r.how === "sentence" ? 3 : 2;
  if (r.cover >= 0.5) return r.how === "together" || r.how === "sentence" ? 2 : 1;
  return r.cover >= 0.3 ? 1 : 0;
}

const OPEN = "☐ ", DONE = "☑ ";
const LETTER = String.raw`[\p{L}\p{N}]`, RUN = String.raw`(?:[^*_\n]|\n(?!\s*\n))`;
const INLINE = [
  /(?<!`)(`+)(?!`)((?:[^\n]|\n(?!\s*\n))+?)(?<!`)\1(?!`)/g,
  /()\\[*_`#[\]|<>~\\-]/g,
  /(!?\[)([^\][]{1,300})(\]\([^\s)]{0,400}(?: "[^"\n]{0,200}")?\))/g,
  // Twice, for one in the other.
  ...[1, 2].flatMap(() => [new RegExp(String.raw`(?<!${LETTER}|[\\*])(\*{1,3})(?![\s*])(${RUN}*?)(?<![\s\\])\1(?!${LETTER}|\*)`, "gu"), new RegExp(String.raw`(?<!${LETTER}|[\\_])(_{1,3})(?![\s_])(${RUN}*?)(?<![\s\\])\1(?!${LETTER}|_)`, "gu")]),
];

/** Markdown's own marks in a text, which are for a machine: from, to, and what stands there instead. @param {string} text @param {string} type @returns {[number, number, string][]} */
function marksOf(text, type) {
  /** @type {[number, number, string][]} */
  const cuts = [];
  if (type === "pdf") for (const m of text.matchAll(/^#{1,6} /gm)) cuts.push([m.index, m.index + m[0].length, ""]);
  if (!/^(?:markdown|html|word)$/.test(type)) return cuts;
  // A page's and a Word file's text has only the marks Recall put there itself: # - | and fences.
  const ours = type !== "markdown";
  // What's been dealt with is blanked out, letter for letter, so nothing is looked at twice.
  let left = "", fence = "";
  for (const { 0: line, index: at } of text.matchAll(/[^\n]*(?:\n|$)/g)) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1][0];
    /** @param {number} from @param {number} to @param {string} [put] */
    const cut = (from, to, put = "") => { if (to > from) cuts.push([at + from, at + to, put]); };
    const end = line.trimEnd().length;
    let from = 0;
    if (mark && (!fence || fence === mark)) { fence = fence ? "" : mark; cut(0, end); from = line.length; }
    else if (fence || (ours ? /^\|(?:---\|)+\s*$/ : /^\s*(?:(?:[-*_=]\s*){3,}|\|[\s|:-]*-[\s|:-]*)$/).test(line)) { if (!fence) cut(0, end); from = line.length; }
    else {
      const lead = (ours ? /^\s*(?:#{1,6} |(- |\|[\s|]*))/ : /^\s*(?:>\s?)*(?:#{1,6}\s+|([-*+]\s+(?:\[[ xX]\]\s+)?|\|[\s|]*))?/).exec(line);
      const box = /\[([ xX])\]/.exec(lead?.[1] ?? "")?.[1];
      if (lead?.[0].trim()) cut(0, (from = lead[0].length), box ? (box === " " ? OPEN : DONE) : lead[1] ? "· " : "");
      if (lead?.[1]?.[0] === "|") for (const m of line.slice(from).matchAll(/(?<!\\)\|[\s|]*/g)) cut(from + m.index, from + m.index + m[0].length, from + m.index + m[0].length < line.length ? "· " : "");
    }
    left += " ".repeat(Math.min(from, end)) + line.slice(Math.min(from, end));
  }
  (ours ? [/()\\\|/g] : INLINE).forEach((mark, i) => {
    left = left.replace(mark, (all, ...rest) => {
      const at = Number(rest.find((x) => typeof x === "number")), one = ours || i === 1, before = one ? 1 : rest[0].length, inner = one ? all[1] : rest[1], after = all.length - before - inner.length;
      cuts.push([at, at + before, ""]);
      if (after) cuts.push([at + before + inner.length, at + all.length, ""]);
      return "\u0001".repeat(before) + (i > 1 ? inner : "\u0001".repeat(inner.length)) + "\u0001".repeat(after);
    });
  });
  return cuts.sort((a, b) => a[0] - b[0]);
}

/**
 * A stretch of a text as it reads: without Markdown's marks and in one line, but code as it is. `to[i]` is where each
 * letter went, -1 for one that's left out. Ends past `most`. The line ends in `breaks` stay.
 * @param {string} text @param {string} type @param {number} from @param {number} end @param {number} most @param {Set<number>} [breaks]
 */
function reading(text, type, from, end, most, breaks) {
  const cuts = marksOf(text, type), code = type === "code", to = new Int32Array(text.length + 1).fill(-1);
  let out = "", c = 0, i = from;
  while (i < end && (out.length <= most || (code && text[i - 1] !== "\n"))) {
    while (c < cuts.length && cuts[c][1] <= i) c++;
    if (c < cuts.length && cuts[c][0] <= i) {
      const put = cuts[c][2];
      if (put && (out || put !== "· ")) out = `${out.replace(/[ ·]+$/, "")}${out && !out.endsWith("\n") ? " " : ""}${put}`;
      i = cuts[c][1];
      continue;
    }
    if (code || /\S/.test(text[i])) { to[i] = out.length; out += text[i]; }
    else if (breaks?.has(i)) out = `${out.trimEnd()}\n`;
    else if (out && !/\s$/.test(out)) out += " ";
    i++;
  }
  return { out, to, all: i >= end };
}

/** The same without the way there: from `from` to `end`. @param {string} text @param {string} type @param {number} from @param {number} end @param {Set<number>} [breaks] */
export const plainly = (text, type, from, end, breaks) => reading(text, type, from, end, Infinity, breaks).out;

/**
 * The part of a passage worth showing, and where its marks are. Code keeps its lines, anything else becomes one line.
 * @param {string} text @param {Hit[]} hits @param {string} type @param {number} [most]
 * @returns {{text: string, marks: [number, number][], line: number}}
 */
export function excerpt(text, hits, type, most = 340) {
  const code = type === "code";
  let from = 0;
  if (hits.length) {
    // The stretch of `most` characters that holds the most different terms, then the best matches.
    let top = -1;
    for (let i = 0; i < hits.length; i++) {
      const seen = new Map();
      for (let j = i; j < hits.length && hits[j].e - hits[i].s <= most * 0.7; j++) seen.set(hits[j].t, Math.max(seen.get(hits[j].t) ?? 0, hits[j].level));
      let worth = 0;
      for (const level of seen.values()) worth += level;
      if (worth > top + 0.05) { top = worth; from = hits[i].s; }
    }
  } else from = text.search(/\S/);
  from = start(text, Math.max(0, from), code);
  const { out, to, all } = reading(text, type, from, text.length, most);
  // Too long ends between two words.
  const space = out.lastIndexOf(" ", most), end = all && out.length <= most ? out.length : code ? out.length : space > most - 40 ? space : most;
  /** @type {[number, number][]} */
  const marks = [];
  for (const [s, e] of join(hits)) if (to[s] >= 0 && to[e - 1] >= to[s] && to[e - 1] < end) marks.push([to[s], to[e - 1] + 1]);
  let line = 0;
  for (let i = 0; i < from; i++) if (text[i] === "\n") line++;
  return { text: out.slice(0, end).trimEnd(), marks, line };
}

/** Back from a hit to where reading can start: its line in code, its sentence, or a few words before. @param {string} text @param {number} at @param {boolean} code */
function start(text, at, code) {
  if (code) return text.lastIndexOf("\n", at - 1) + 1;
  const before = text.slice(Math.max(0, at - 110), at);
  let cut = -1;
  for (const m of before.matchAll(/(?:[.!?。！？]["'’”)]*\s+|\n\s*(?:[-*+>]\s+|#+\s+|\d+[.)]\s+)?)/g)) cut = m.index + m[0].length;
  if (cut >= 0) return at - before.length + cut;
  if (at <= 110) return text.search(/\S/) < at ? Math.max(0, text.search(/\S/)) : at;
  const near = text.slice(at - 60, at), space = near.indexOf(" ");
  return space < 0 ? at : at - 60 + space + 1;
}

/** Marks that touch or overlap become one. @param {{s: number, e: number}[]} spans @returns {[number, number][]} */
export function join(spans) {
  /** @type {[number, number][]} */
  const out = [];
  for (const { s, e } of [...spans].sort((a, b) => a.s - b.s || b.e - a.e)) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}
