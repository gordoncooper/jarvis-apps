// A thing's own page: what it is, what can be done with it, and its text, opened at the spot that was looked for.
// Only the part around the reader is loaded. The rest holds its place, so the scrollbar is as long as the whole of it.

import { $, HOUSE, api, calm, choosing, count, h, here, icon, leave, marked, onReturn, onShelf, onState, put, state, stay, web, when, wrong } from "./core.js";
import { editor } from "./labels.js";
import { listed } from "./note.js";
import { acts, bar, follow, github, homeOf, what } from "./things.js";
import { search } from "./find.js";
import { blocks } from "./text.js";
import { join, matcher, whole } from "./rank.js";
import { eachWord, parse } from "./words.js";

const STEP = 40, view = $("v-doc");
let d = null, q = "", at = -1, find, places = [], parts = [], showing = 0, known = "";

/** `swap` is called once there's something to see, and `again` keeps the place they're reading at, and the box the keyboard is on. */
export async function show(p, swap = () => {}, again = false) {
  const m = /^(\d+)(?::(\d+))?$/.exec(p.doc ?? ""), mine = ++showing, had = again ? parts.filter((x) => x.had).map((x) => x.i) : [];
  try {
    if (!m) throw Object.assign(new Error("There's nothing at that address."), { said: true });
    const now = `${state.moves} ${state.edits} ${state.all}`, [doc, found, ...texts] = await Promise.all([api.doc(m[1], 0, 1), p.q ? api.places(m[1], p.q) : { places: [], half: false }, ...had.map((i) => api.doc(m[1], i * STEP, STEP))]);
    if (mine !== showing) return;
    const y = scrollY, box = view.contains(document.activeElement) && document.activeElement.dataset.at;
    d = doc; q = p.q ?? ""; places = found.places; find = marker(q, search.instead, found.half); known = now;
    if (!again) at = m[2] !== undefined && m[2] < doc.pieces ? Number(m[2]) : -1;
    if (at >= 0 && q && !places.some((x) => x.seq === at)) places = [...places, { seq: at }].sort((a, b) => a.seq - b.seq);
    draw();
    texts.forEach(({ text }, k) => { const x = parts[had[k]]; if (x && text.length) fill(x, text); });
    if (d.pieces && !parts.some((x) => x.had)) await load(at < 0 ? 0 : Math.floor(at / STEP));
    if (mine !== showing) return;
    swap(); aim();
    // Until one is read nobody knows how long the others are, so they're taken to be like it.
    const first = parts.find((x) => x.had), each = first && first.el.offsetHeight / first.had.length;
    for (const x of parts) if (!x.had) x.el.style.height = `${Math.round(each * Math.min(STEP, d.pieces - x.i * STEP))}px`;
    if (!again) light("instant"); else { scrollTo({ top: y, behavior: "instant" }); if (box) view.querySelector(`[data-at="${box}"]`)?.focus({ preventScroll: true }); }
    watch();
  } catch (error) {
    if (mine !== showing) return;
    d = null;
    if (!error.said) return wrong(error);
    gone(error.message);
  }
}
const gone = (words = "It may have been removed, or moved to another shelf.") => put(view, bar({}, [], ""), h("h1", "It isn't in here"), h("p.sub", words));
const visible = () => document.body.dataset.view === "doc";
onReturn(() => { if (visible()) { if (d) watch(); else show(here()); } });
/** Read meanwhile, changed, moved or removed by someone else, or this device signed out: whoever has it open sees that at once. */
onState(async (s) => {
  const was = d, now = `${s.moves} ${s.edits} ${s.all}`;
  if (was && !s.all && was.shelf !== HOUSE) { d = null; gone(); }
  if (!was || !d || !visible()) return;
  if (/waiting|reading/.test(was.state)) return show(here(), undefined, true);
  if (now === known || choosing(view)) return;
  const [moves, , all] = known.split(" ");
  known = now;
  try {
    const { changed, shelf, labels } = await api.doc(was.id, 0, 0);
    if (d !== was) return;
    if (changed !== d.changed) return show(here(), undefined, true);
    if (moves === String(s.moves) && all === String(s.all) && String(labels) === String(d.labels)) return;
    Object.assign(d, { shelf, labels });
    head();
  } catch (error) { if (error.said && d === was) show(here()); }
});

/** The way to the original, at the passage it was opened at. */
function original() {
  const p = parts[Math.floor(at / STEP)]?.had?.[at % STEP], out = true;
  if (d.kind === "page" && !web(d.url)) return null;
  if (d.kind === "page") {
    // The browser finds the passage by its first words, if the page still has them.
    const words = p?.text.split("\n").map((l) => l.replace(/^[#>*\s\d.)-]+|[*_`|]/g, "").trim()).find((l) => l.split(" ").length > 3)?.split(/\s+/).slice(0, 7).join(" ");
    return { words: "Open the page", icon: "out", out, href: d.url + (words ? `${d.url.includes("#") ? "" : "#"}:~:text=${encodeURIComponent(words.toWellFormed()).replaceAll("-", "%2D")}` : "") };
  }
  if (d.kind === "repo") return { words: "Open on GitHub", icon: "out", out, href: github(d, p?.loc ?? 1) };
  const file = d.original && api.original(d.id);
  return file && { words: d.type === "pdf" ? "Open the PDF" : "Download", icon: d.type === "pdf" ? "out" : "save", out, href: file + (d.type === "pdf" ? `#page=${p?.loc ?? 1}` : "") };
}

/** The passage is known only once it's loaded, and it's another one a step further. */
function aim() { const o = original(); if (o) for (const a of view.querySelectorAll(".bar a[target]")) a.href = o.href; }

function draw() {
  const n = Math.ceil(d.pieces / STEP);
  parts = Array.from({ length: n }, (_, i) => ({ i, had: null, el: h("div.part", { "data-i": i }) }));
  const empty = d.state === "failed" ? "" : /waiting|reading/.test(d.state) && !d.pieces ? "It's being read now. What it says will show here by itself." : d.pieces ? "" : d.about ? "Who lives here, what they like to be called, the pets, and what a guest should know. An app that talks with you can have it in mind, and it's empty so far." : "There's no text in it.";
  put(view, h("div", { id: "doc-bar" }), h("header", { id: "doc-head" }), h(`article.body${d.type === "code" ? ".mono" : ""}`, { id: "text" }, empty && h("p.sub", empty), parts.map((x) => x.el)));
  head();
}
/** From one place that was found to the next. */
const stepper = () => h("div.step", { role: "group", "aria-label": "Matches" }, h("span", { id: "stn" }, which()), h("button.icon", { type: "button", "aria-label": "Previous match", onclick: () => step(-1) }, icon("up")), h("button.icon", { type: "button", "aria-label": "Next match", onclick: () => step(1) }, icon("down")));
const which = () => { const now = places.findIndex((x) => x.seq === at); return now < 0 ? count(places.length, "match", "matches") : `Match ${now + 1} of ${places.length}`; };
function head() {
  const t = { ...d, source: d.source, original: original() }, title = h("h1", marked(d.title, find.marks(d.title))), date = d.told ? (d.changed - d.added > 1000 ? `changed ${when(d.changed)}` : `told ${when(d.added)}`) : d.kind === "page" ? `read ${when(d.changed)}` : d.kind === "files" ? `added ${when(d.added)}` : d.about && !d.pieces ? "" : `changed ${when(d.changed)}`;
  $("doc-bar").replaceWith(bar(homeOf(d), acts(t, () => { const { shelf } = d; d = null; leave({ shelf }); }), d.title, "doc-bar", places.length > 1 && stepper()));
  follow(title);
  put($("doc-head"), title,
    h("p.meta", h("span", what(d)), onShelf(d.shelf), date && h("span", date), d.kind === "repo" && h("span", d.from)),
    !d.told && !d.about && d.kind !== "repo" && editor(d.labels, async (name, on, all) => { await api.label({ doc: d.id }, name, on); d.labels = all; }, d.kind === "notes" ? d.shelf : undefined),
    d.heard && h("p.sub", `${d.changed - d.added > 1000 ? "Apps go by the line above. What was heard" : "What was heard"}: “${d.heard}”`), d.state === "failed" && h("p.bad", d.problem), d.note && h("p.sub", d.note));
}

// --- The text ----------------------------------------------------------------------------------------------------------

async function load(i) {
  const x = parts[i];
  if (!x || x.had || x.asked) return;
  x.asked = true;
  try {
    const { text } = await api.doc(d.id, i * STEP, STEP);
    if (parts[i] !== x) return;
    // What's being read stays where it is, whatever comes in above it.
    const { top, height } = x.el.getBoundingClientRect(), above = visible() && top < 0 && top + height < innerHeight * 0.6;
    fill(x, text);
    if (above) scrollBy({ top: x.el.offsetHeight - height, behavior: "instant" });
  } catch (error) { wrong(error); } finally { x.asked = false; }
}
function fill(x, text) { x.had = text; x.el.style.height = ""; render(x); }
const eye = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) load(Number(e.target.dataset.i)); }, { rootMargin: "1200px" });
function watch() { eye.disconnect(); for (const x of parts) eye.observe(x.el); }

function render(x) {
  // A note's first line is its title, which stands over it already.
  const pieces = x.had.map((p) => ({ ...p })), [first] = pieces;
  let above = first.loc - 1;
  if (!x.i && d.kind === "notes" && !d.about) {
    const line = /^\s*(.*)\n*/.exec(first.text), said = line[1].replace(/^#{1,6}\s+/, "").replace(/[*_`]+/g, "").trim();
    if (said.slice(0, 120) === d.title && said.length <= 120 && !listed(line[1])) { first.text = first.text.slice(line[0].length); above += line[0].split("\n").length - 1; }
  }
  let n = 0;
  const starts = pieces.map((p) => { const s = { at: n, loc: p.loc, trail: p.trail }; n += p.text.length; return s; }), i = at - x.i * STEP;
  const lit = i >= 0 && i < pieces.length && d.pieces > 1 ? [starts[i].at, starts[i].at + pieces[i].text.length] : [];
  const text = pieces.map((p) => p.text).join("");
  x.el.replaceChildren(...blocks(text, { type: d.type, starts, cuts: lit, keep: d.kind === "notes", middle: x.i > 0, line: above }).map((b) => { if (lit.length && b.from < lit[1] && b.to > lit[0]) b.el.classList.add("lit"); return b.el; }));
  // A title that the text begins with needn't be said twice.
  const top = !x.i && x.el.querySelector("h2, h3");
  if (top && top.textContent === d.title && top.parentElement === x.el) top.remove();
  if (!find.any) return;
  const walk = document.createTreeWalker(x.el, NodeFilter.SHOW_TEXT), hits = [], strict = find.joined(text);
  while (walk.nextNode()) { const marks = find.marks(walk.currentNode.data, strict); if (marks.length) hits.push([walk.currentNode, marks]); }
  for (const [node, marks] of hits) node.replaceWith(...marked(node.data, marks));
}

/** A box is ticked where it's read. Someone else may have changed the note meanwhile: then it's drawn as it is now. */
view.addEventListener("change", async ({ target: box }) => {
  const { line, at: n } = box.dataset, on = box.checked, mine = d, shown = (yes) => { box.checked = yes; box.closest("li").classList.toggle("done", yes); };
  if (line === undefined) return;
  shown(on);
  try {
    const { was, changed, title } = await api.tick(mine.id, line, Number(n), on);
    if (d !== mine) return;
    if (was !== d.changed || title !== d.title) return show(here(), undefined, true);
    d.changed = changed;
    const x = parts.find((x) => x.el.contains(box)), { text } = await api.doc(mine.id, x.i * STEP, STEP);
    if (d === mine && d.changed === changed) x.had = text;
  } catch (error) { shown(!on); if (error.conflict && d === mine) show(here(), undefined, true); wrong(error); }
});

/** Marks for a query in any text: the same words the search would find. `instead` are the words it used for ones it didn't have; `half` says that the last word was only the beginning of one. */
function marker(q, instead, half) {
  const query = parse(q, half);
  for (const [typed, near] of instead) for (const t of query.terms) if (t.w === typed) t.alts = [near];
  const match = matcher(query), any = query.terms.length > 0;
  return {
    any,
    /** `strict` where the joined words of the query stand whole somewhere near: their parts alone are then somebody else's. */
    marks(text, strict = false) {
      const hits = [];
      if (any) eachWord(text, (w, s, e) => { const m = match(w); if (m) hits.push({ t: m[0], s, e }); });
      const own = whole(query, hits), parts = strict && new Set(query.terms.flatMap((t) => t.parts));
      return join(parts ? own.filter((h) => !parts.has(h.t) || own.some((w) => query.terms[w.t].parts.includes(h.t) && w.s <= h.s && h.e <= w.e)) : own);
    },
    /** Does a joined word of the query stand whole in a text? */
    joined(text) { let yes = false; if (query.terms.some((t) => t.parts.length)) eachWord(text, (w) => { const m = match(w); if (m && query.terms[m[0]].parts.length) yes = true; }); return yes; },
  };
}

/** Brings the passage it was opened at to where the eye is. */
function light(behavior) {
  const el = view.querySelector(".lit"), word = (el ? [...view.querySelectorAll(".lit mark, .lit:is(mark)")] : [])[0] ?? el;
  if ($("stn")) $("stn").textContent = which();
  const y = word ? word.getBoundingClientRect().top + scrollY : 0;
  scrollTo({ top: y < innerHeight * 0.7 ? 0 : y - innerHeight * 0.35, behavior: calm.matches ? "instant" : behavior });
}
async function step(by) {
  if (places.length < 2) return;
  const now = places.findIndex((x) => x.seq === at), was = parts[Math.floor(at / STEP)], { seq } = places[(now + by + places.length) % places.length], x = parts[Math.floor(seq / STEP)];
  at = seq;
  stay({ doc: `${d.id}:${seq}`, q });
  if (was?.had) render(was);
  if (x.had) render(x); else await load(x.i);
  aim();
  light(x === was ? "smooth" : "instant");
}

export function key(e) {
  if (e.key === "n") step(1);
  else if (e.key === "p") step(-1);
  else if (e.key === "Escape") leave(d ? homeOf(d) : {});
}
