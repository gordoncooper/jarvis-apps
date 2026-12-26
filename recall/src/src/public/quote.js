// @ts-check
// A sentence as it may be shown away from its text: in its place, with what stands over it. "Cooked bones" alone says the
// opposite of the list it's from, and no rule tells every line that turns the next one round from one that doesn't, so
// what's over a list or a table is always shown with it, and so are the sentences before and after.

import { plainly } from "./rank.js";

/** `style` is how an item is marked, "(a)" for (c), and `value` its number there, 3, or 0 for a dash or a dot. */
/** @typedef {{kind: "text"|"item"|"row"|"head", s: number, e: number, indent: number, quoted: number, gap: boolean, level: number, style: string, value: number}} Block */
/** `lead` is what it hangs on, `under` the headings it stands under, `before` and `after` what's around it. A line that ends in the text ends in these. */
/** @typedef {{lead: string, under: string, before: string, quote: string, after: string}} Quoted */
/** What's around a passage in its document: the text before and after it, whether there's more before that, and the headings it stands under. */
/** @typedef {{above?: string, below?: string, more?: boolean, trail?: string}} Around */

const LONGEST = 600, AROUND = 200;
const LIST = /^[ \t]*([-*+•–▪◦‣·●○■➢]|\(?(?:\d{1,3}|\p{L}|[ivx]{1,5})[.)]|\d{1,3}(?:\.\d{1,3}){1,3}\.?)[ \t]/iu;
// What ends a sentence. "Mr.", "approx.", "U.S." and "3. Januar" end nothing.
const ENDS = /(?<!(?:^|[\s(])(?:(?:\p{L}\.)*\p{L}|\d{1,3}|M[rs]|Mrs|Dr|St|[JS]r|Co|Ltd|Inc|Hr|Fr|Nr|Jan|Feb|Mar|Apr|Ju[nl]|Aug|Sept?|Oct|Nov|Dec|approx|appr|incl|excl|etc|ca|resp|bzw|usw|evtl|inkl|zzgl|vgl|Prof|Messrs|Capt|Rev|Sgt|Dept|Figs?|Abs|Abb|Str|env|chap|sect|secs?|paras?|nos?|art|pp|vol|ext|tel))\.["'’”)\]*_]*(?=\s+["'“‘(\[*_]*[\p{Lu}\p{N}])|[!?]["'’”)\]*_]*(?=\s)|[。！？]/gu;

/** How an item is marked and which it is. (i) is one of (i), (ii) unless it comes after (h). @param {string} mark @param {Block[]} before @returns {{style: string, value: number}} */
function marked(mark, before) {
  const word = /[\p{L}\d]+$/u.exec(mark.replace(/[.)]$/, ""))?.[0].toLowerCase() ?? "";
  if (!word) return { style: mark, value: 0 };
  if (/\d/.test(word)) return { style: mark.replace(/\d+/g, "1"), value: Number(word) };
  const style = (/** @type {string} */ kind) => mark.toLowerCase().replace(word, kind), letter = word.length === 1 ? (word.codePointAt(0) ?? 0) - 96 : 0;
  const roman = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv"].indexOf(word) + 1, last = roman && letter ? before.findLast((b) => b.style === style("a")) : undefined;
  return roman && last?.value !== letter - 1 ? { style: style("i"), value: roman } : { style: style("a"), value: letter };
}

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
      } else out.push({ kind, ...(kind === "item" ? marked(item?.[1] ?? "", out) : { style: "", value: 0 }), level: kind === "head" ? /#+/.exec(rest)?.[0].length ?? 1 : 0, s: s + raw.length - raw.trimStart().length, e: s + raw.trimEnd().length, indent: (/^[ \t]*/.exec(rest)?.[0] ?? "").replaceAll("\t", "    ").length, quoted, gap });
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

/** Does a block end in a colon? @param {string} text @param {Block} b */
const colon = (text, b) => /[:：][\s*_)"'’”\]]*$/.test(text.slice(Math.max(b.s, b.e - 20), b.e));
/** @param {string} row */
const cells = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
/** @param {string} row */
const divides = (row) => /^\s*\|[\s|:-]*-[\s|:-]*$/.test(row);

/**
 * What an item of a list stands under: the item above that it's part of, or the text over its list. -1 where there's
 * nothing, -2 where that would stand further up than there is text. Its neighbours in the list are not over it, however
 * they end; but in a list all of one depth, the first thing may be the name of the rest: "- Never:", "- grapes". That's
 * asked only for the item that's `picked`.
 * @param {string} text @param {Block[]} all @param {number} at @param {boolean} picked
 */
function over(text, all, at, picked) {
  const now = all[at], beside = (/** @type {Block} */ b) => b.kind === "item" && b.indent === now.indent && b.quoted === now.quoted && b.style === now.style;
  /** The one before it in a numbered list, whatever stands between. @param {number} i */
  const before = (i) => {
    const { value, style, indent, quoted } = all[i];
    if (value > 1) for (let k = i - 1; k >= 0 && all[k].kind !== "head"; k--) if (all[k].kind === "item" && all[k].style === style && all[k].indent === indent && all[k].quoted === quoted) return all[k].value < value ? k : -1;
    return -1;
  };
  // `first` is the topmost found so far of its list; `plain` while nothing but the list itself was passed.
  let first = at, plain = true;
  for (let j = at - 1; j >= 0; j--) {
    const b = all[j], own = before(first);
    if (b.kind === "head") return -1;
    if (b.quoted !== now.quoted) { if (b.kind === "text" && b.quoted < now.quoted) return j; plain = false; continue; }
    if (b.kind === "row" || (b.kind === "item" ? b.indent > now.indent : b.gap && b.indent > now.indent)) { plain = false; continue; }
    if (b.kind === "text") {
      if (own < 0 || (colon(text, b) && j === first - 1)) return j;
      first = j = own; plain = false;
    } else if (b.indent < now.indent) return j;
    else if (beside(b)) {
      if (now.value ? b.value > all[first].value : picked && plain && colon(text, b)) return now.value ? -1 : j;
      first = j;
    } else if (own >= 0) { first = j = own; plain = false; }
    else {
      // Marked in another way, it's over this list, unless its own list hangs on an item beside this one.
      let top = j;
      for (let k; (k = before(top)) >= 0; ) top = k;
      while (!all[top].value && top > 0 && all[top - 1].kind === "item" && all[top - 1].style === all[top].style && all[top - 1].indent === b.indent) top--;
      if ((colon(text, b) && j === first - 1) || !(top > 0 && beside(all[top - 1])) || all.slice(top, j).some(beside)) return j;
      j = top; plain = false;
    }
  }
  return -2;
}

/**
 * The blocks this one hangs on, the outermost first: what stands over its list or table, the item it's under, its table's
 * head. `cut` is true where that would stand further up than there is text.
 * @param {string} text @param {Block[]} all @param {number} at @returns {{out: Block[], cut: boolean}}
 */
function leads(text, all, at) {
  /** @type {Block[]} */
  const out = [];
  const body = (/** @type {Block} */ b) => text.slice(b.s, b.e);
  let i = at;
  if (all[at].kind === "row") {
    while (i > 0 && all[i - 1].kind === "row" && !all[i].gap) i--;
    if (at > i + 1 && divides(body(all[i + 1]))) {
      // A row that fills only the first of three cells or more is the name of the rows below it.
      for (let r = at - 1; r > i + 1; r--) { const c = cells(body(all[r])); if (c.length > 2 && c[0] && !c.slice(1).some(Boolean)) { if (cells(body(all[at])).slice(1).some(Boolean)) out.unshift(all[r]); break; } }
      if (cells(body(all[i])).some(Boolean)) out.unshift(all[i]);
    }
  }
  for (let n = 0; n < 6; n++) {
    const { kind } = all[i];
    let up = kind === "item" ? over(text, all, i, i === at) : i - 1;
    if (up < 0) return { out, cut: up === -2 || (kind === "row" && i === 0) };
    // Over a table stands whatever is above it; over a paragraph only what says so with a colon.
    if (kind !== "item" && (/head|row/.test(all[up].kind) || (kind === "text" && !colon(text, all[up])))) break;
    out.unshift(all[up]);
    i = up;
  }
  return { out, cut: false };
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
  /** As it reads, with the lines that are lines: one that reaches far was only broken to fit. @param {number} s @param {number} e */
  const plain = (s, e) => {
    const breaks = new Set();
    for (let at = s, nl; (nl = all.indexOf("\n", at)) >= 0 && nl < e; at = nl + 1) if (nl - at < 45) breaks.add(nl);
    return plainly(all, type, s, e, breaks).trim();
  };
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
  const lead = [cut && more ? "…" : "", ...out.map((b) => (b.kind === "row" ? `${plain(b.s, b.e).replace(/[\s·]+$/, "")}:` : b.e - b.s > 240 ? edge(b, true) : plain(b.s, b.e)))].filter(Boolean).join("\n");
  let before = plain(first.s, s), after = i === j ? plain(e, last.e) : "";
  if (before) before += " ";
  if (after) after = ` ${after}`;
  // Near the start of its paragraph it has the end of the one before too; at the end, the beginning of what comes after it or its list.
  const up = list[i - 1], down = list.slice(j + 1).find((b) => b.kind !== last.kind || b.kind === "text");
  if (before.length < AROUND / 2 && !out.length && up?.kind === "text") before = `${edge(up, true)}\n${before}`;
  if (after.length < AROUND / 2 && down?.kind === "text") after = `${after}\n${edge(down, false)}`;
  if (before.length > AROUND) before = `… ${before.slice(before.indexOf(" ", before.length - AROUND) + 1)}`;
  if (after.length > AROUND) after = `${after.slice(0, after.lastIndexOf(" ", AROUND))} …`;
  const head = headings(all, type, list, i, start, around);
  return { lead: lead && `${lead}\n`, under: head, before, quote: plain(s, e), after };
}
