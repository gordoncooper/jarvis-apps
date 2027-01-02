// A document's text as elements: Markdown, plain text or code. It's anyone's text, so nothing in it becomes HTML, links
// go only to the web, and every loop moves forward: twice the text takes twice the time, whatever it holds.

import { away, h } from "./core.js";

const DEEP = 8;

/**
 * Blocks of a text, each { el, from, to }, in order and without gaps. A block never crosses one of the `cuts`, so what
 * lies between two of them can be lit by itself. `starts` are the pieces: { at, loc, trail }. `line` is how many lines of
 * the document stand before this text, which a box that's ticked has to know.
 */
export function blocks(text, { type, cuts = [], starts = [], keep = false, middle = false, line = 0 }) {
  const lines = [];
  // A page of a PDF ends where it ends, whether or not a line does.
  if (type === "pdf") cuts = [...cuts, ...starts.filter((s, i) => i && s.loc !== starts[i - 1].loc).map((s) => s.at)].sort((a, b) => a - b);
  for (let s = 0, c = 0, n = line, whole = ""; s < text.length; ) {
    while (c < cuts.length && cuts[c] <= s) c++;
    const nl = text.indexOf("\n", s), end = nl < 0 ? text.length : nl + 1, e = c < cuts.length && cuts[c] < end ? cuts[c] : end;
    if (!s || text[s - 1] === "\n") whole = text.slice(s, end).replace(/\n$/, "");
    lines.push({ s, e, raw: text.slice(s, e).replace(/\n$/, ""), cut: cuts.includes(s), whole, n });
    if (text[e - 1] === "\n") n++;
    s = e;
  }
  const out = [];
  // Without an element it's only space, which goes with what stands before it.
  const add = (el, from, to) => {
    if (!el && out.length && !lines[from].cut) out[out.length - 1].to = lines[to - 1].e;
    else out.push({ el: el ?? h("div"), from: lines[from].s, to: lines[to - 1].e });
  };
  if (type === "code") code(lines, starts, add);
  else if (type === "text" || type === "pdf") plain(lines, starts, add, type);
  else markdown(lines, add, { keep, inside: middle && startsInFence(lines), ours: type !== "markdown" });
  return out;
}

// --- Code ------------------------------------------------------------------------------------------------------------

function code(lines, starts, add) {
  for (let i = 0, p = -1, n = 0; i < lines.length; ) {
    const from = i, box = h("div.code");
    do {
      // Each piece knows its line. One that starts inside a very long line goes on with it.
      while (p + 1 < starts.length && starts[p + 1].at <= lines[i].s) { p++; n = starts[p].loc; }
      const whole = i === 0 || lines[i - 1].e - lines[i - 1].s > lines[i - 1].raw.length;
      box.append(h("div", h("i", { "data-n": whole ? n : "" }), h("span", lines[i].raw)));
      n++; i++;
    } while (i < lines.length && !lines[i].cut);
    add(box, from, i);
  }
}

// --- Plain text --------------------------------------------------------------------------------------------------------

function plain(lines, starts, add, type) {
  let p = 0, page = starts[0]?.loc;
  for (let i = 0; i < lines.length; ) {
    while (p + 1 < starts.length && starts[p + 1].at <= lines[i].s) p++;
    const from = i, turned = type === "pdf" && (i === 0 || starts[p]?.loc !== page);
    page = starts[p]?.loc;
    while (i < lines.length && lines[i].raw.trim() && (i === from || !lines[i].cut)) i++;
    const some = lines.slice(from, i).map((l) => l.raw), box = h("div");
    if (i === from) i++;
    if (turned) box.append(h("p.pg", `Page ${page}`));
    // The PDF reader marks what was printed large; elsewhere a line drawn under a line makes it a heading.
    if (type === "pdf" && /^#{1,6} /.test(some[0] ?? "")) box.append(h("h3", some.shift().replace(/^#+ /, "")));
    const drawn = some.length > 1 && /^\s*([=\-~*_])\1{2,}\s*$/.test(some[1].slice(0, 200)) && some.splice(0, 2)[0].trim();
    if (drawn) box.append(h("h3", drawn));
    if (some.length) {
      const heading = some.length === 1 && starts[p]?.trail.split(" › ").pop() === some[0].trim();
      // Columns need their spaces; lines that were only broken to fit a page run on; anything else keeps its lines.
      const columns = some.length > 1 && some.filter((l) => /\S(?: {3,}|\t)\S/.test(l)).length > some.length / 2;
      const broken = some.length > 1 && some.slice(0, -1).every((l) => l.length > 50 && !/^\s*(?:[-*•]|\d+[.)])\s/.test(l)) && some.filter((l) => /[.!?:;]$/.test(l.slice(-1))).length < some.length / 2;
      box.append(heading ? h("h3", some[0].trim()) : columns ? inColumns(some) : h(broken ? "p" : "p.keep", some.join("\n").trim()));
    }
    add(box.firstChild && box, from, i);
  }
}

/** Lines whose words stand in columns: a table, where every line has as many cells or one, or else just as they were typed. */
function inColumns(lines) {
  const rows = lines.map((l) => l.trim().split(/ {3,}|\t+/)), wide = Math.max(...rows.map((r) => r.length));
  if (rows.some((r) => r.length !== wide && r.length > 1) || rows.filter((r) => r.length > 1).length < 2) return h("pre.cols", lines.join("\n"));
  return h("div.wide", h("table", h("tbody", rows.map((r) => h("tr", r.map((c) => h("td", r.length < wide && { colspan: wide }, c)))))));
}

// --- Markdown ----------------------------------------------------------------------------------------------------------

const FENCE = /^\s{0,12}(`{3,}|~{3,})\s*([^\s`]*)/, ITEM = /^(\s*)([-*+]|(\d{1,9})[.)])(?:\s+|$)/, RULE = /^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const heading = (raw) => /^\s{0,3}(#{1,6})\s/.exec(raw)?.[1].length ?? 0;
const isRow = (raw) => raw.includes("|") && raw.length < 4000;
const isDivider = (raw) => raw.includes("|") && raw.includes("-") && raw.length < 1000 && /^[\s|:-]+$/.test(raw);

/** A stretch from the middle of a long document may start inside a code block: then its first fence is a closing one. */
function startsInFence(lines) {
  const fences = lines.map((l) => FENCE.exec(l.raw)).filter(Boolean);
  return fences.length % 2 === 1 && !fences[0][2];
}

/** `ours` is the text of a page or a Word file, where only the marks Recall put there are marks: # - | and fences. */
function markdown(lines, add, { keep, inside, ours, depth = 0 }) {
  const inline = ours ? (text) => [text.replaceAll("\\|", "|")] : inlined;
  let fence = inside ? "`" : "", head = null;
  for (let i = 0; i < lines.length; ) {
    const from = i, { raw } = lines[i];
    const more = () => i < lines.length && !lines[i].cut;
    const open = FENCE.exec(raw);
    if (fence || open) {
      if (!fence) { fence = open[1][0]; i++; }
      const text = [];
      let closed = false;
      while (i < lines.length && (i === from || !lines[i].cut)) {
        const m = FENCE.exec(lines[i].raw);
        if (m && m[1][0] === fence && !m[2]) { closed = true; i++; break; }
        text.push(lines[i++].raw);
      }
      if (closed) fence = "";
      add(h("pre", text.join("\n")), from, i);
      continue;
    }
    if (!raw.trim()) { i++; add(null, from, i); continue; }
    const level = heading(raw);
    if (level) {
      const title = raw.trim().replace(/^#+\s*/, "");
      let end = title.length;
      while (title[end - 1] === "#") end--;
      i++;
      add(h(`h${Math.min(4, level + 1)}`, inline(end && title[end - 1] !== " " ? title : title.slice(0, end))), from, i);
      continue;
    }
    if (!ours && raw.length < 200 && RULE.test(raw)) { i++; add(h("hr"), from, i); continue; }
    if (isRow(raw) && (isDivider(lines[i + 1]?.raw ?? "") || (head && lines[i].cut))) {
      const cells = (row) => row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).slice(0, 40).map((c) => c.trim().replaceAll("\\|", "|"));
      if (isDivider(lines[i + 1]?.raw ?? "")) { head = cells(raw); i += lines[i + 1].cut ? 1 : 2; }
      const body = [];
      while (more() || i === from) { if (!isRow(lines[i].raw)) break; if (!isDivider(lines[i].raw)) body.push(cells(lines[i].raw)); i++; }
      add(h("div.wide", h("table", head.some(Boolean) && h("thead", h("tr", head.map((c) => h("th", inline(c))))), h("tbody", body.map((r) => h("tr", r.map((c) => h("td", inline(c)))))))), from, i);
      if (more()) head = null;
      continue;
    }
    if (!ours && /^\s{0,3}>/.test(raw)) {
      const inner = [];
      while ((i === from || more()) && /^\s{0,3}>/.test(lines[i].raw)) { inner.push({ ...lines[i], s: 0, e: 0, cut: false, raw: lines[i].raw.replace(/^\s*> ?/, "") }); i++; }
      const box = h("blockquote");
      if (depth < DEEP) markdown(inner, (el) => el && box.append(el), { keep, depth: depth + 1 }); else box.append(inner.map((l) => l.raw).join("\n"));
      add(box, from, i);
      continue;
    }
    if (ours ? /^ *- /.test(raw) : ITEM.test(raw)) { i = list(lines, i, add, keep, inline); continue; }
    if (!ours && /^(?: {4}|\t)/.test(raw) && (!i || !lines[i - 1].raw.trim())) {
      const text = [];
      while ((i === from || more()) && (/^(?: {4}|\t)/.test(lines[i].raw) || !lines[i].raw.trim())) text.push(lines[i++].raw.replace(/^(?: {4}|\t)/, ""));
      add(h("pre", text.join("\n").trimEnd()), from, i);
      continue;
    }
    // A paragraph, or a heading with a line drawn under it.
    let line = "", under = 0;
    while (i === from || (more() && lines[i].raw.trim() && !heading(lines[i].raw) && !FENCE.test(lines[i].raw) && !ITEM.test(lines[i].raw) && (ours || !/^\s{0,3}>/.test(lines[i].raw)))) {
      if (!ours && i > from && raw.length < 100 && i === from + 1 && /^\s{0,3}(?:=+|-{2,})\s*$/.test(lines[i].raw)) { under = lines[i].raw.includes("=") ? 2 : 3; i++; break; }
      if (!ours && i > from && RULE.test(lines[i].raw.slice(0, 200))) break;
      line += (line ? "\n" : "") + lines[i++].raw.trimEnd();
    }
    add(under ? h(`h${under}`, inline(line)) : h(keep ? "p.keep" : "p", inline(line)), from, i);
  }
}

/** A list with what's nested in it. Answers the line after it. */
function list(lines, from, add, keep, inline) {
  const stack = []; // { el, indent }, the outermost first
  let i = from, root;
  while (i < lines.length && (i === from || !lines[i].cut)) {
    const m = ITEM.exec(lines[i].raw);
    if (!m) break;
    const indent = m[1].replaceAll("\t", "    ").length;
    while (stack.length > 1 && indent < stack[stack.length - 1].indent) stack.pop();
    // Numbers after points, or points after numbers, are a list of their own.
    if (stack.length && indent <= stack[stack.length - 1].indent + 1 && Boolean(m[3]) !== (stack[stack.length - 1].el.tagName === "OL")) { if (stack.length === 1) break; stack.pop(); }
    if (!stack.length || (indent > stack[stack.length - 1].indent + 1 && stack.length < DEEP)) {
      const el = m[3] ? h("ol", { start: m[3] }) : h("ul");
      if (stack.length) stack[stack.length - 1].el.lastElementChild.append(el); else root = el;
      stack.push({ el, indent });
    }
    const { raw, whole, n } = lines[i++], box = /^\[([ xX])\]\s+/.exec(raw.slice(m[0].length)), done = box && box[1] !== " ";
    let text = raw.slice(m[0].length + (box?.[0].length ?? 0));
    // Lines that carry it on, and a blank one if what follows is still inside the item.
    while (i < lines.length && !lines[i].cut && !ITEM.test(lines[i].raw) && !FENCE.test(lines[i].raw) && !heading(lines[i].raw)) {
      const blank = !lines[i].raw.trim();
      if (blank && !/^\s{2,}\S/.test(lines[i + 1]?.raw ?? "") && !ITEM.test(lines[i + 1]?.raw ?? "")) break;
      if (!blank && !lines[i - 1].raw.trim() && !/^\s{2,}/.test(lines[i].raw)) break;
      text += "\n" + lines[i++].raw.trim();
    }
    // A box is ticked where the text is a note's own. Elsewhere it only shows.
    stack[stack.length - 1].el.append(box ? h(`li.todo${done ? ".done" : ""}`, h("label", h("input", { type: "checkbox", checked: done, disabled: !keep, "data-line": whole, "data-at": n }), h("span", inline(text.trim())))) : h(keep ? "li.keep" : "li", inline(text.trim())));
  }
  add(root, from, i);
  return i;
}

const TOKEN = /\\[!-/:-@[-`{-~]|(`+)|(\*{1,3}|_{1,3}|~~)|(!?\[)|\]|<(https?:\/\/[^\s<>]{1,2000})>|https?:\/\/[^\s<>"'`|]{1,2000}/g;
const TARGET = /\(\s{0,4}<?((?:[^\s()<>]|\([^\s()<>]{0,200}\)){0,2000})>?(?:\s{1,4}["'(][^"'()\n]{0,300}["')])?\s{0,4}\)/y;

/** Bold, italics, code, links and pictures' names inside a line. What isn't closed stays as it was typed. */
function inlined(text) {
  if (!/[\\`*_~[\]<]|https?:/.test(text)) return [text];
  // Where each length of ` run stands, so an unclosed one costs one look.
  const ticks = new Map();
  for (const m of text.matchAll(/`+/g)) (ticks.get(m[0].length) ?? ticks.set(m[0].length, { at: [], i: 0 }).get(m[0].length)).at.push(m.index);
  const open = [{ mark: "", nodes: [] }];
  const top = () => open[open.length - 1], put = (...nodes) => top().nodes.push(...nodes);
  const drop = () => { const { mark, nodes } = open.pop(); put(mark, ...nodes); };
  const wrap = (mark, make) => { while (top().mark !== mark) drop(); const { nodes } = open.pop(); put(make(nodes)); };
  const has = (mark) => open.some((o) => o.mark === mark);
  let at = 0, m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(text))) {
    if (m.index > at) put(text.slice(at, m.index));
    at = TOKEN.lastIndex;
    const [token, tick, stress, square, bracketed] = m, before = text[m.index - 1] ?? " ", after = text[at] ?? " ";
    if (token[0] === "\\") put(token[1]);
    else if (tick) {
      const run = ticks.get(tick.length);
      while (run.at[run.i] <= m.index) run.i++;
      const end = run.at[run.i];
      if (end === undefined) put(tick);
      else { put(h("code", text.slice(at, end).replace(/^ (.+) $/, "$1"))); TOKEN.lastIndex = at = end + tick.length; }
    } else if (stress) {
      const inWord = stress[0] === "_" && /[\p{L}\p{N}]/u.test(before) && /[\p{L}\p{N}]/u.test(after);
      if (!inWord && /\S/.test(before) && has(stress)) wrap(stress, (nodes) => (stress === "~~" ? h("s", nodes) : stress.length === 1 ? h("em", nodes) : stress.length === 2 ? h("strong", nodes) : h("strong", h("em", nodes))));
      else if (!inWord && /\S/.test(after) && open.length < DEEP) open.push({ mark: stress, nodes: [] });
      else put(stress);
    } else if (square) { if (open.length < DEEP && !has(square)) open.push({ mark: square, nodes: [] }); else put(square); }
    else if (token === "]") {
      const mark = open.findLast((o) => o.mark === "[" || o.mark === "![")?.mark;
      TARGET.lastIndex = at;
      const target = mark && TARGET.exec(text);
      if (target) { TOKEN.lastIndex = at = TARGET.lastIndex; wrap(mark, (nodes) => (mark === "[" && away("a", target[1], nodes)) || h("span", nodes)); }
      else { if (mark) { while (top().mark !== mark) drop(); drop(); } put(token); }
    } else {
      const url = bracketed ?? token.replace(/[.,;:!?)\]*_~]+$/, "");
      put(has("[") ? url : away("a", url, url) ?? url);
      if (!bracketed) TOKEN.lastIndex = at = m.index + url.length;
    }
  }
  put(text.slice(at));
  while (open.length > 1) drop();
  return top().nodes;
}
