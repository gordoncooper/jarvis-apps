// Finding, as you type, and asking: the same words, answered with sentences from the library itself.

import { $, api, choosing as picking, count, go, h, icon, marked, onReturn, onShelf, onState, put, sourceOf, state, stay, to, touch, when, wrong } from "./core.js";
import { KINDS, nameOf, tile, what } from "./things.js";
import { filter } from "./labels.js";

const box = $("q"), list = $("found"), answer = $("answer");
/** The words the last search used for ones it didn't have: a document it opens marks those. */
export const search = { instead: [] };
let want = { q: "", kind: "", source: "", label: "" }, got = null, rows = [], kinds = {}, kindsOf = "", stop, choosing = false, waiting = false, typed = false, held = "", begun = false, entered = false, later, spoken;
let asked = "", asking, again = false;

/** Whether this is where they are. The view follows the address a moment later. */
const on = () => /^#(q|ask)\b/.test(location.hash);
const library = () => `${state?.pieces} ${state?.edits} ${state?.moves} ${state?.all} ${touch.times}`;
export async function show(p) {
  // More may have been typed while the first letter opened this.
  if (begun && !p.ask) { p = { q: box.value }; later = setTimeout(address, 400); }
  begun = false;
  const next = { q: p.ask || p.q || "", kind: p.kind ?? "", source: p.source ?? "", label: p.label ?? "" };
  const same = got && next.q === want.q && next.kind === want.kind && next.source === want.source && next.label === want.label;
  want = next;
  if (box.value !== want.q) box.value = want.q;
  if (p.ask && p.ask !== asked) ask(p.ask); else if (!p.ask) forget();
  if (!same || held !== library()) await run(document.activeElement === box);
}

async function run(typing) {
  stop?.abort();
  const mine = (stop = new AbortController());
  typed = typing; choosing = false; held = library();
  if (!want.q.trim()) { got = null; rows = []; list.replaceChildren(); return draw(); }
  let first = true;
  try {
    await api.find({ ...want, typing }, (a) => {
      waiting = false;
      // No words match, but the meaning is still to come: what's there stays till then.
      if (mine.signal.aborted || (!a.last && !a.results.length)) return;
      take(a, first);
      first = false;
    }, mine.signal);
  } catch (error) { if (!mine.signal.aborted) { waiting = !error.said; wrong(error); } }
}
onReturn(() => { if (waiting) run(typed); if (again) ask(asked); });
// Something was read since: it may hold what's looked for. Rows someone is choosing from stay, and they can ask for more.
let all = null;
onState((s) => {
  // Signed out: what was found isn't theirs to see any more.
  if (all && !s.all) { forget(); got = null; rows = []; kinds = {}; list.replaceChildren(); draw(); if (on()) run(false); }
  all = s.all;
  if (document.body.dataset.view !== "find" || !got?.last || held === library()) return;
  if (rows.length && choosing) draw(); else run(typed);
});

function take(a, first) {
  // While someone is choosing nothing changes places: what the meaning adds goes underneath.
  const have = new Set(rows.map((r) => r.doc)), more = !first && choosing ? a.results.filter((r) => !have.has(r.doc)) : null;
  rows = more ? [...rows, ...more] : [...a.results];
  list[more ? "append" : "replaceChildren"](...(more ?? rows).map(row));
  got = a;
  search.instead = a.instead;
  if (!want.kind) { kinds = a.kinds; kindsOf = want.q; }
  draw();
}

const narrow = (change) => { Object.assign(want, change); address(); run(false); };
function draw() {
  const words = want.q.trim(), none = got && !rows.length, fresh = kindsOf === want.q, all = Object.values(kinds).reduce((a, b) => a + b, 0), only = want.source && state && sourceOf(want.source), some = Object.keys(KINDS).filter((k) => kinds[k] || k === want.kind);
  const chip = (kind, name, n) => h("button.chip", { type: "button", "aria-pressed": String(want.kind === kind), onclick: () => narrow({ kind }) }, name, fresh && h("small", (n ?? 0).toLocaleString("en-GB")));
  const focused = [...$("kinds").children].indexOf(document.activeElement);
  if (!picking($("kinds"))) put($("kinds"), only && h("button.chip", { type: "button", "aria-pressed": "true", "aria-label": `Only in ${only.title}. Look everywhere`, onclick: () => narrow({ source: "" }) }, `Only in ${only.title}`, icon("x")), got && (some.length > 1 || want.kind) && [chip("", "All", all), some.map((k) => chip(k, nameOf(k), kinds[k]))], got && filter(want.label, () => api.labels({ kind: want.kind }), (label) => narrow({ label })));
  if (focused >= 0) $("kinds").children[focused]?.focus();
  // A question can be put to the model as well, which picks the sentences that answer it.
  $("ask").hidden = !(words.split(/\s+/).length > 1 && state?.model && asked !== words);
  const absent = got?.last && !typed && rows.length > 0 && got.absent.length > 0 && got.absent.slice(0, 3).map((w) => `“${w}”`).join(", ");
  put($("aside"), got?.instead.length > 0 && h("p", got.instead.slice(0, 3).map(([typed, near]) => `“${typed}” isn't in here, so this is “${near}”. `)), absent && h("p", `${absent} ${got.absent.length > 1 ? "are" : "is"} nowhere in here.`),
    got?.last && rows.length > 0 && held !== library() && h("p", "Something new has come in. ", h("button.link", { type: "button", onclick: () => run(false) }, "Look again")));
  const found = got ? Object.values(got.kinds).reduce((a, b) => a + b, 0) : 0, reading = state?.sources.some((s) => s.state === "reading" || s.waiting);
  put($("tail"), !words ? h("p", state?.docs ? "Type any word you remember, or a question." : "There's nothing in here to find yet.")
    : none ? [h("h2", `Nothing about “${words}”`), h("p", reading ? "Something is still being read. If it turns up there, it'll appear here by itself." : want.kind || want.source || want.label ? "That's only in part of what's here." : "Try another word for it, or fewer words."),
        h("div.row", want.kind || want.source || want.label ? h("button.solid", { type: "button", onclick: () => narrow({ kind: "", source: "", label: "" }) }, "Look everywhere") : h("a.plain", { href: to({ add: words }) }, icon("notes"), h("span", "Write a note about it")))]
      : got && h("p", found > rows.length ? `These are the best ${rows.length} of ${found.toLocaleString("en-GB")}. Another word would narrow it down.` : reading ? "That's all so far. Something is still being read." : ""));
  $("tail").classList.toggle("none", Boolean(none) || !words);
  clearTimeout(spoken);
  spoken = setTimeout(() => { $("live").textContent = !words || !got ? "" : none ? "Nothing found" : count(rows.length, "result"); }, 900);
}

// --- A result ------------------------------------------------------------------------------------------------------------

/** The same passage starting where its first marked word can be seen. */
function near({ text, marks }, room) {
  if ((marks[0]?.[1] ?? 0) <= room) return marked(text, marks);
  const space = text.lastIndexOf(" ", marks[0][0] - 24), from = space > marks[0][0] - 60 && space > 0 ? space + 1 : Math.max(0, marks[0][0] - 24);
  return marked(`… ${text.slice(from).toWellFormed()}`, marks.map(([s, e]) => [s - from + 2, e - from + 2]));
}
/** Code shows the lines that hold the words, then the ones after the first. */
function lines(r) {
  let at = 0;
  const all = r.text.split("\n").map((line, i) => { const from = at; at += line.length + 1; return { line, n: r.loc + r.line + i, marks: r.marks.filter(([s, e]) => s >= from && e <= from + line.length).map(([s, e]) => [s - from, e - from]) }; });
  return all.filter((l) => l.line.trim()).sort((a, b) => Boolean(b.marks.length) - Boolean(a.marks.length) || a.n - b.n).slice(0, 3).sort((a, b) => a.n - b.n).map(({ line, n, marks }) => h("span", h("i", String(n)), near({ text: line, marks }, 60)));
}
/** Where in it a passage stands: a page, a line, or the heading it's under. */
const spot = (r, x = r) => (r.type === "pdf" ? `Page ${x.loc}` : r.type === "code" ? `Line ${x.loc}` : x.trail.split(" › ").pop().replace(r.title, ""));
/** What a match lacks, where it isn't all of what was typed and no other place in it may have the rest. */
const lacks = (r) => (r.by === "meaning" ? "Found by its meaning" : !r.more.length && r.missing.length && r.missing.length < 4 ? `Without ${r.missing.map((w) => `“${w}”`).join(", ")}` : "");
export const about = (r) => [h("span", r.type === "pdf" ? `PDF, page ${r.loc}` : what(r)), state?.all && onShelf(r.shelf), /notes|files/.test(r.kind) && h("span", when(r.changed).replace(/^on /, ""))];

function row(r) {
  const open = (seq) => to({ doc: `${r.doc}:${seq}`, q: want.q.trim() });
  const more = r.more.length > 0 && h("ul", { hidden: true }, r.more.map((m) => h("li", h("a", { href: open(m.seq) }, spot(r, m) && h("small", spot(r, m)), h("span", near(m, 60))))));
  // The title stands over it, marked like the rest, so it isn't said twice.
  const cut = r.type !== "code" && r.text.startsWith(`${r.title} `) ? r.title.length + 1 : 0, part = (from, to) => r.marks.filter(([s, e]) => s >= from && e <= to).map(([s, e]) => [s - from, e - from]);
  return h(`li.hit${r.type === "code" ? ".mono" : ""}`, h("a", { href: open(r.seq) }, h("div.name", tile(r.kind), h("h3", marked(r.title, part(0, cut)))), h("p.pass", r.type === "code" ? lines(r) : near({ text: r.text.slice(cut), marks: part(cut, Infinity) }, innerWidth < 760 ? 60 : 150)), h("div.meta", about(r), lacks(r) && h("span", lacks(r)))),
    more && [h("button.link", { type: "button", "aria-expanded": "false", onclick: (e) => { more.hidden = !more.hidden; choosing = true; e.currentTarget.setAttribute("aria-expanded", String(!more.hidden)); } }, "More places in it", icon("down")), more]);
}

// --- An answer -----------------------------------------------------------------------------------------------------------

const forget = () => { asking?.abort(); asked = ""; again = false; answer.replaceChildren(); };
/** The library's own sentences that answer it, each in its place, or that it isn't in here. */
async function ask(q) {
  forget();
  if (state && !state.model) return;
  const mine = (asking = new AbortController()), items = h("ol"), status = h("p.sub", { role: "status" }, "Looking");
  asked = q;
  let passages = [], late;
  const say = (...words) => { clearTimeout(late); put(status, words); };
  mine.signal.addEventListener("abort", () => clearTimeout(late));
  put(answer, h("h2", icon("ask"), "Answer"), items, status);
  $("ask").hidden = true;
  const hear = (part) => {
    if (mine.signal.aborted) return;
    if (part.passages) {
      passages = part.passages;
      if (part.model) say(`Reading the ${count(passages.length, "passage")} that come nearest`);
      // Behind someone else's chat it's as silent as while it reads.
      if (part.model) late = setTimeout(() => put(status, "No word from the model yet. It may still be reading, or waiting its turn behind another chat."), 5000);
    } else if (part.waiting) say("Waiting for its turn with the model");
    else if (part.item) { say("Reading on"); items.append(said(part.item, passages[part.item.passage], q)); }
    else if (part.end) {
      const { left } = part, kept = left > 0 && ` ${count(left, "paragraph")} ${left === 1 ? "gives" : "give"} orders to an AI, and ${left === 1 ? "was" : "were"} left out.`;
      if (part.end === "answered") return say("Word for word from what's in here.", kept);
      say(part.end === "none" ? [h("b", "It isn't in here."), " Nothing you've added answers that. "] : [h("b", "No answer came."), part.dropped ? " What the model picked isn't written in here, so it isn't shown. " : " The model didn't answer. "], kept,
        part.end === "none" ? h("a.link", { href: to({ add: `${q}\n` }) }, "Write it down, if you know it") : h("button.link", { type: "button", onclick: () => ask(q) }, "Ask again"));
    }
  };
  try { await api.ask(q, hear, mine.signal); } catch (error) {
    if (mine.signal.aborted) return;
    again = !error.said && !items.children.length;
    say(again ? "Recall isn't answering. It'll ask again by itself." : "The answer stopped part way.");
    wrong(error);
  }
}
/** The sentence with what it hangs on, and what stands around it, so it's read in its place. */
const said = ({ lead, before, quote, after }, p, q) => h("li", h("p.say", lead && h("b", lead.startsWith(`${p.title}\n`) ? lead.slice(p.title.length + 1) : lead), before && h("span", before), h("mark", quote), after && h("span", after)),
  h("a.from", { href: to({ doc: `${p.doc}:${p.seq}`, q }) }, tile(p.kind), h("b", p.title), h("span.meta", about(p))));

// --- Hands -------------------------------------------------------------------------------------------------------------

const address = () => { clearTimeout(later); if (on()) { stay({ [asked ? "ask" : "q"]: want.q, kind: want.kind, source: want.source, label: want.label }); document.title = want.q ? `${want.q} | Recall` : "Recall"; } };
/** What was typed before this was ready is looked for like anything else that's typed. */
export function early(words) { box.value = words; box.dispatchEvent(new Event("input")); if (entered) $("search").requestSubmit(); }
box.addEventListener("input", () => {
  if (!state) return;
  clearTimeout(later);
  // The first letter opens the results. Browsers allow only so many changes of the address, so it follows when the typing rests.
  if (!on()) { begun = true; return go({ q: box.value }); }
  if (asked) forget();
  want.q = box.value;
  later = setTimeout(address, 400);
  run(true);
});
const QUESTION = /\?\s*$|^\s*(?:who|what|when|where|which|whose|why|how|is|are|do|does|did|can|could|should|will|was|were)\s+\S+\s+\S/i;
const askIt = () => { clearTimeout(later); const q = box.value.replace(/\s+/g, " ").trim(); stay({ ask: q, kind: want.kind, source: want.source, label: want.label }); want.q = q; ask(q); };
$("ask").addEventListener("click", askIt);
$("search").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!state) return void (entered = true);
  const q = box.value.trim();
  if (!matchMedia("(hover: hover)").matches) box.blur();
  if (!on()) return go({ q });
  if (QUESTION.test(q) && state?.model && asked !== q) askIt();
  // Enter finishes the last word, which may have been the beginning of one.
  if (typed) { typed = false; address(); run(false); }
});
$("clear").addEventListener("click", () => { box.value = ""; if (!on()) box.focus(); else if (history.state?.from != null) history.back(); else go({}); });
list.addEventListener("focusin", () => { choosing = true; });
list.addEventListener("pointermove", (e) => { if (e.movementX || e.movementY) choosing = true; });
list.addEventListener("click", (e) => { if (e.target.closest("a")) address(); });
addEventListener("scroll", () => { if (scrollY > 8) choosing = true; }, { passive: true });

export function key(e) {
  const links = [...list.querySelectorAll(":scope > li > a")], now = links.findIndex((a) => a.closest(".hit").contains(document.activeElement));
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const next = now + (e.key === "ArrowDown" ? 1 : -1);
    if (document.activeElement !== box && now < 0) return;
    e.preventDefault();
    if (next < 0) return box.focus();
    links[Math.min(next, links.length - 1)]?.focus();
  } else if (e.key === "Escape") { if (now >= 0) box.focus(); else $("clear").click(); }
}
