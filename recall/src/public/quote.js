// @ts-check
// A sentence as it may be shown away from its text: in its place, with what stands over it. "Cooked bones" alone says the
// opposite of the list it's from, and no rule tells every line that turns the next one round from one that doesn't, so
// what's over a list or a table is always shown with it, and so are the sentences before and after.

import { plainly } from "./rank.js";

/** @typedef {{kind: "text"|"item"|"row"|"head", s: number, e: number, indent: number, quoted: number, gap: boolean, level: number}} Block */
/** `lead` is what it hangs on, `under` the headings it stands under, `before` and `after` what's around it. */
/** @typedef {{lead: string, under: string, before: string, quote: string, after: string}} Quoted */
/** What's around a passage in its document: the text before and after it, whether there's more before that, and the headings it stands under. */
/** @typedef {{above?: string, below?: string, more?: boolean, trail?: string}} Around */

const LONGEST = 600, AROUND = 200;
const LIST = /^([ \t]*)(?:[-*+•–▪◦‣·●○■➢]|\(?(?:\d{1,3}|\p{L}|[ivx]{1,5})[.)]|\d{1,3}(?:\.\d{1,3}){1,3}\.?)[ \t]/iu;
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
        if (/^\s*(?:={3,}|-{3,})\s*$/.test(rest) && last.kind === "text") Object.assign(last, { kind: "head", level: rest.includes("=") ? 1 : 2 }); // a line drawn under it
      } else out.push({ kind, level: kind === "head" ? /#+/.exec(rest)?.[0].length ?? 1 : 0, s: s + raw.length - raw.trimStart().length, e: s + raw.trimEnd().length, indent: (/^[ \t]*/.exec(rest)?.[0] ?? "").replaceAll("\t", "    ").length, quoted, gap });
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

/** Does a block end like one that leads to the next, and not like a finished sentence? @param {string} text @param {Block} b */
const leading = (text, b) => !/[.!?;。！？]$/.test(text.slice(Math.max(b.s, b.e - 20), b.e).replace(/[\s*_)"'’”\]]+$/, ""));
/** @param {string} row */
const cells = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
/** @param {string} row */
const divides = (row) => /^\s*\|[\s|:-]*-[\s|:-]*$/.test(row);

/**
 * The blocks this one hangs on, the outermost first: what stands over its list or table, the item it's under, its table's
 * head. `cut` is true where that would stand further up than there is text.
 * @param {string} text @param {Block[]} all @param {number} at @returns {{out: Block[], cut: boolean}}
 */
function leads(text, all, at) {
  /** @type {Block[]} */
  const out = [];
  const body = (/** @type {Block} */ b) => text.slice(b.s, b.e);
  let now = all[at], i = at, open = now.kind !== "text";
  if (now.kind === "row") {
    while (i > 0 && all[i - 1].kind === "row" && !all[i].gap) i--;
    if (at > i + 1 && divides(body(all[i + 1]))) {
      // A row that fills only the first of three cells or more is the name of the rows below it.
      for (let r = at - 1; r > i + 1; r--) { const c = cells(body(all[r])); if (c.length > 2 && c[0] && !c.slice(1).some(Boolean)) { if (cells(body(now)).slice(1).some(Boolean)) out.unshift(all[r]); break; } }
      if (cells(body(all[i])).some(Boolean)) out.unshift(all[i]);
    }
    now = all[i];
  }
  for (i--; i >= 0 && out.length < 6; i--) {
    const b = all[i];
    if (b.kind === "head" || b.kind === "row") { open = false; break; }
    if (now.kind === "item") {
      if (b.kind === "item") {
        // The item it's under, or one beside it that leads to the rest: "- Never:" and then the things.
        if (b.indent < now.indent || /[:：]$/.test(body(b).trimEnd())) { out.unshift(b); now = b; }
        continue;
      }
      if (b.gap && b.indent > now.indent) continue; // more of an item above
    } else if (now.kind === "text" && !leading(text, b)) break;
    out.unshift(b); now = b; open = false;
  }
  return { out, cut: open && i < 0 };
}

/** The headings over a block, from the top. @param {string} text @param {string} type @param {Block[]} all @param {number} at @param {number} start @param {Around} around */
function headings(text, type, all, at, start, { trail = "", more }) {
  /** @type {string[]} */
  const out = [];
  let level = 7, last = -1;
  for (let i = at - 1; i >= 0; i--) {
    const b = all[i];
    if (b.kind !== "head" || b.level >= level) continue;
    if (last < 0) last = i;
    level = b.level;
    out.unshift(plainly(text, type, b.s, b.e).replace(/\s*[=-]{3,}$/, ""));
  }
  // The passage knows its own; one further down in it has them from the text.
  const inside = last >= 0 && all.some((b, i) => i < last && b.s >= start && b.kind !== "head");
  return inside ? `${level > 1 && more ? "… › " : ""}${out.join(" › ")}` : trail;
}

/**
 * What a picked stretch of a passage is shown as: whole, in its place.
 * @param {string} text @param {string} type @param {[number, number]} at @param {Around} [around] @returns {Quoted}
 */
export function quoted(text, type, [from, to], around = {}) {
  const { above = "", below = "", more = false, trail = "" } = around, all = above + text + below, start = above.length;
  from += start; to += start;
  const plain = (/** @type {number} */ s, /** @type {number} */ e) => plainly(all, type, s, e).trim();
  if (type === "code") {
    const nl = all.indexOf("\n", to), s = all.lastIndexOf("\n", from - 1) + 1, e = nl < 0 ? all.length : nl, [a, b] = e - s > LONGEST ? sentence(all, s, e, from, to) : [s, e];
    return { lead: "", under: trail, before: "", quote: all.slice(a, b).replace(/^\n+|\s+$/g, ""), after: "" };
  }
  const list = blocks(all), i = Math.max(0, list.findLastIndex((b) => b.s <= from)), j = Math.max(i, list.findLastIndex((b) => b.s < to)), first = list[i], last = list[j];
  if (!first) return { lead: "", under: trail, before: "", quote: plain(from, to), after: "" };
  let s = first.s, e = last.e;
  // An item or a row is whole or it says something else; of a paragraph it's the sentence.
  if (i !== j ? e - s > LONGEST : first.kind === "text" || e - s > LONGEST) [s, e] = sentence(all, first.s, i === j ? last.e : first.e, Math.max(first.s, from), Math.min(i === j ? last.e : first.e, to));
  /** The last sentence of a block, or its first. @param {Block} b @param {boolean} end */
  const edge = (b, end) => {
    const [a, z] = b.kind === "text" ? sentence(all, b.s, b.e, end ? b.e - 1 : b.s, end ? b.e : b.s + 1) : [b.s, b.e];
    return `${end && a > b.s ? "… " : ""}${plain(a, z)}${!end && z < b.e ? " …" : ""}`;
  };
  const { out, cut } = leads(all, list, i);
  const lead = [cut && more ? "…" : "", ...out.map((b) => (b.kind === "row" ? `${plain(b.s, b.e).replace(/[\s·]+$/, "")}:` : b.e - b.s > 240 ? edge(b, true) : plain(b.s, b.e)))].filter(Boolean).join(" ");
  let before = plain(first.s, s), after = i === j ? plain(e, last.e) : "";
  // Near the start of its paragraph it has the end of the one before too; at the end, the beginning of what comes after it or its list.
  const up = list[i - 1], down = list.slice(j + 1).find((b) => b.kind !== last.kind || b.kind === "text");
  if (before.length < AROUND / 2 && !out.length && up?.kind === "text") before = `${edge(up, true)} ${before}`.trim();
  if (after.length < AROUND / 2 && down?.kind === "text") after = `${after} ${edge(down, false)}`.trim();
  if (before.length > AROUND) before = `… ${before.slice(before.indexOf(" ", before.length - AROUND) + 1)}`;
  if (after.length > AROUND) after = `${after.slice(0, after.lastIndexOf(" ", AROUND))} …`;
  return { lead, under: headings(all, type, list, i, start, around), before, quote: plain(s, e), after };
}
