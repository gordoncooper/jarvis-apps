// @ts-check
// How well a passage answers a query, and why, from what can be checked in the passage itself.

import { eachWord, stem, squash } from "./words.js";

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
  let words = 0;
  eachWord(piece.text, (word, s, e, whole) => {
    if (!whole) words++;
    const m = match(word);
    if (!m || !q.terms[m[0]].weight) return;
    hits.push({ t: m[0], level: m[1], s, e, i: words });
    if (m[1] > best[m[0]]) best[m[0]] = m[1];
    count[m[0]] += m[1];
  });
  /** @param {string} text @param {number} worth */
  const above = (text, worth) => eachWord(text, (word) => {
    const m = match(word);
    if (m && m[1] * worth > head[m[0]]) head[m[0]] = m[1] * worth;
  });
  above(piece.trail, 0.8);
  above(piece.title, 0.72);
  if (piece.path) above(piece.path, 0.6);

  let got = 0, all = 0, covered = 0;
  /** @type {string[]} */ const found = [];
  /** @type {string[]} */ const missing = [];
  for (let i = 0; i < n; i++) {
    const t = q.terms[i], worth = t.idf * t.weight;
    if (!worth) continue;
    all += worth;
    const often = count[i] ? 0.8 + (0.2 * count[i]) / (count[i] + 1 + words / 300) : 0;
    const body = best[i] * often;
    got += worth * Math.min(1.1, Math.max(body, head[i]) + (body && head[i] ? 0.14 : 0));
    const seen = body > 0 || head[i] > 0;
    if (seen) covered += worth;
    // A joined word that is somewhere in the library stands for its parts, which then weigh little.
    if (t.weight === 1) (seen ? found : missing).push(t.raw);
  }
  if (!all) return { score: 0, cover: 0, hits, found, missing, how: "none", phrase: false };
  const cover = covered / all;
  // Where they stand is asked of the terms that count, not of the parts of a word that was found whole.
  const main = q.terms.reduce((sum, t) => sum + (t.weight === 1 ? 1 : 0), 0), near = window(hits.filter((h) => q.terms[h.t].weight === 1), n);
  const flat = q.phrases.length || n > 1 ? squash(piece.text) : "";
  const phrase = q.phrases.length ? q.phrases.every((p) => flat.includes(p)) : n > 1 && flat.includes(squash(q.text));
  const inBody = best.reduce((sum, b, i) => sum + (b > 0 && q.terms[i].weight === 1 ? 1 : 0), 0);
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

/**
 * The part of a passage worth showing, and where its marks are. Code keeps its lines, prose becomes one line.
 * @param {string} text @param {Hit[]} hits @param {boolean} code @param {number} [most]
 * @returns {{text: string, marks: [number, number][], line: number}}
 */
export function excerpt(text, hits, code, most = 340) {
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
  let to = Math.min(text.length, from + most);
  if (to < text.length) to = code ? Math.max(text.lastIndexOf("\n", to), from + 40) : Math.max(text.lastIndexOf(" ", to), from + most - 40);
  /** @type {[number, number][]} */
  const marks = [];
  let out = "", line = 0;
  for (let i = 0; i < from; i++) if (text[i] === "\n") line++;
  const spans = join(hits.filter((h) => h.s >= from && h.e <= to));
  let next = 0, open = -1;
  for (let i = from; i < to; i++) {
    if (next < spans.length && i === spans[next][0]) open = out.length;
    const ch = text[i];
    if (code) out += ch;
    else if (/\s/.test(ch)) { if (out && !out.endsWith(" ")) out += " "; }
    else out += ch;
    if (next < spans.length && i + 1 === spans[next][1]) { marks.push([open, out.length]); next++; }
  }
  return { text: code ? out.replace(/\s+$/, "") : out, marks, line };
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
