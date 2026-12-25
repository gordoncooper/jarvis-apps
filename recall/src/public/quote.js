// @ts-check
// A sentence as it may be shown away from its text: with all it hangs on. Without the "Never:" over a list, a line of it
// says the opposite; so does half an item, or a table's row without its first cell.

import { plainly } from "./rank.js";

/** @typedef {{kind: "text"|"item"|"row"|"head", s: number, e: number, indent: number, quoted: number, gap: boolean}} Block */
/** @typedef {{lead: string, under: string, before: string, quote: string, after: string}} Quoted */

const LONGEST = 600, AROUND = 160;
const LIST = /^([ \t]*)(?:[-*+•–▪◦‣·●○■➢]|\d{1,3}[.)])[ \t]/;
// What ends a sentence. "Mr.", "approx.", "U.S." and "3. Januar" end nothing.
const ENDS = /(?<!(?:^|[\s(])(?:(?:\p{L}\.)*\p{L}|\d{1,3}|M[rs]|Mrs|Dr|St|[JS]r|Co|Ltd|Inc|Hr|Fr|Nr|Jan|Feb|Mar|Apr|Ju[nl]|Aug|Sept?|Oct|Nov|Dec|approx|appr|incl|excl|etc|ca|resp|bzw|usw|evtl|inkl|zzgl|vgl|Prof|Messrs|Capt|Rev|Sgt|Dept|Figs?|Abs|Abb|Str|env|chap|sect|secs?|paras?|nos?|art|pp|vol|ext|tel))\.["'’”)\]*_]*(?=\s+["'“‘(\[*_]*[\p{Lu}\p{N}])|[!?]["'’”)\]*_]*(?=\s)|[。！？]/gu;

/** Paragraphs, items of lists, rows of tables and headings, in order. @param {string} text @returns {Block[]} */
function blocks(text) {
  /** @type {Block[]} */
  const out = [];
  let gap = true, s = 0;
  while (s < text.length) {
    const nl = text.indexOf("\n", s), e = nl < 0 ? text.length : nl, raw = text.slice(s, e), last = out.at(-1);
    const marks = /^[ \t]*(?:>[ \t]?)*/.exec(raw)?.[0] ?? "", quoted = marks.split(">").length - 1, rest = quoted ? raw.slice(marks.length) : raw;
    if (!rest.trim()) gap = true;
    else {
      const item = LIST.exec(rest), kind = /^\s*\|/.test(rest) ? "row" : /^\s*#{1,6}\s/.test(rest) ? "head" : item ? "item" : "text";
      if (kind === "text" && !gap && last && last.quoted === quoted && (last.kind === "text" || last.kind === "item")) {
        last.e = s + raw.trimEnd().length;
        if (/^\s*(?:={3,}|-{3,})\s*$/.test(rest) && last.kind === "text") last.kind = "head"; // a line drawn under it
      } else out.push({ kind, s: s + raw.length - raw.trimStart().length, e: s + raw.trimEnd().length, indent: (/^[ \t]*/.exec(rest)?.[0] ?? "").replaceAll("\t", "    ").length, quoted, gap });
      gap = false;
    }
    s = e + 1;
  }
  return out;
}

/** The sentence in text[s, e) that holds [from, to), no longer than LONGEST. @param {string} text @param {number} s @param {number} e @param {number} from @param {number} to @returns {[number, number]} */
function sentence(text, s, e, from, to) {
  let start = s, end = e;
  for (const m of text.slice(s, e).matchAll(ENDS)) {
    const after = s + m.index + m[0].length;
    if (after <= from) start = after;
    else if (after >= to) { end = after; break; }
  }
  while (start < from && /\s/.test(text[start])) start++;
  if (end - start <= LONGEST) return [start, end];
  // One that goes on for ever: its own line, else the words round what was picked.
  const line = Math.max(start, text.lastIndexOf("\n", from - 1) + 1), nl = text.indexOf("\n", to), stop = nl < 0 ? end : Math.min(end, nl);
  if (stop - line <= LONGEST) return [line, stop];
  const room = Math.max(0, (LONGEST - (to - from)) >> 1), a = text.indexOf(" ", Math.max(line, from - room)) + 1, b = text.lastIndexOf(" ", Math.min(stop, to + room));
  return [a > line && a <= from ? a : from, b >= to ? b : to];
}

/** @param {string} text @param {Block} b */
const ending = (text, b) => text.slice(Math.max(b.s, b.e - 20), b.e).replace(/[\s*_)"'’”\]]+$/, "").at(-1) ?? "";
/** @param {string} row */
const cells = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
/** @param {string} row */
const divides = (row) => /^\s*\|[\s|:-]*-[\s|:-]*$/.test(row);

/**
 * The blocks this one hangs on, the outermost first: what leads in its list, the item it's under, its table's head.
 * @param {string} text @param {Block[]} all @param {number} at
 */
function leads(text, all, at) {
  /** @type {Block[]} */
  const out = [];
  const body = (/** @type {Block} */ b) => text.slice(b.s, b.e);
  let now = all[at], i = at;
  if (now.kind === "row") {
    while (i > 0 && all[i - 1].kind === "row" && !all[i].gap) i--;
    if (at > i + 1 && divides(body(all[i + 1]))) {
      // A row that fills only the first of three cells or more is the name of the rows below it.
      for (let r = at - 1; r > i + 1; r--) { const c = cells(body(all[r])); if (c.length > 2 && c[0] && !c.slice(1).some(Boolean)) { if (cells(body(now)).slice(1).some(Boolean)) out.unshift(all[r]); break; } }
      if (cells(body(all[i])).some(Boolean)) out.unshift(all[i]);
    }
    now = all[i];
  }
  let gap = now.gap;
  for (i--; i >= 0 && out.length < 5; i--) {
    const b = all[i];
    if (b.kind === "head" || b.kind === "row") break;
    if (now.kind === "item") {
      if (b.kind === "item" && b.quoted === now.quoted) { if (b.indent < now.indent) { out.unshift(b); now = b; } gap = b.gap; continue; }
      if (b.kind === "text" && b.gap && b.indent > now.indent) { gap = b.gap; continue; } // more of an item above
      // What stands right over a list belongs to it, and so does what isn't a finished sentence.
      if (gap && /[.!?。！？]/.test(ending(text, b))) break;
    } else if (!/[:：]/.test(ending(text, b))) break;
    out.unshift(b); now = b; gap = b.gap;
  }
  return out;
}

/**
 * What a picked stretch of a passage is shown as: whole, with what it hangs on, and a little of what stands around it.
 * `above` is the text before the passage, where a long list may have begun.
 * @param {string} text @param {string} type @param {[number, number]} at @param {string} [above] @returns {Quoted}
 */
export function quoted(text, type, [from, to], above = "") {
  const all = above + text;
  from += above.length; to += above.length;
  const plain = (/** @type {number} */ s, /** @type {number} */ e) => plainly(all, type, s, e);
  if (type === "code") {
    const nl = all.indexOf("\n", to), s = all.lastIndexOf("\n", from - 1) + 1, e = nl < 0 ? all.length : nl, [a, b] = e - s > LONGEST ? sentence(all, s, e, from, to) : [s, e];
    return { lead: "", under: "", before: "", quote: all.slice(a, b).replace(/^\n+|\s+$/g, ""), after: "" };
  }
  const list = blocks(all), i = Math.max(0, list.findLastIndex((b) => b.s <= from)), j = Math.max(i, list.findLastIndex((b) => b.s < to)), first = list[i], last = list[j];
  if (!first) return { lead: "", under: "", before: "", quote: plain(from, to), after: "" };
  let s = first.s, e = last.e;
  // An item or a row is whole or it says something else; of a paragraph it's the sentence.
  if (i !== j ? e - s > LONGEST : first.kind === "text" || e - s > LONGEST) [s, e] = sentence(all, first.s, i === j ? last.e : first.e, Math.max(first.s, from), Math.min(i === j ? last.e : first.e, to));
  let before = plain(first.s, s), after = i === j ? plain(e, last.e) : "";
  if (before.length > AROUND) before = `… ${before.slice(before.indexOf(" ", before.length - AROUND) + 1)}`;
  if (after.length > AROUND) after = `${after.slice(0, after.lastIndexOf(" ", AROUND))} …`;
  const lead = leads(all, list, i).map((b) => {
    if (b.kind === "row") return `${plain(b.s, b.e).replace(/[\s·]+$/, "")}:`;
    return b.e - b.s > 240 && b.kind === "text" ? plain(...sentence(all, b.s, b.e, b.e - 1, b.e)) : plain(b.s, b.e);
  }).join(" ");
  const head = list.findLast((b) => b.kind === "head" && b.s < first.s);
  return { lead, under: head ? plain(head.s, head.e).replace(/\s*[=-]{3,}$/, "") : "", before: before.trim(), quote: plain(s, e).trim(), after: after.trim() };
}
