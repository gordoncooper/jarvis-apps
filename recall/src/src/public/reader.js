// A document, opened at the spot. It arrives lit where the words are and dim around them, and comes up as you read on.
// Only the part around the reader is loaded; more joins at both ends, and what's far away goes again.

import { $, api, away, chevron, count, draft, edge, form, go, h, here, host, last, mark, marked, marker, onReturn, onState, put, resend, shelver, spot, stands, state, stay, sure, tell, to, touch, past, uuid, when, who, calm, wrong } from "./core.js";
import { moveSource } from "./shelves.js";
import { blocks } from "./text.js";
import { excerpt } from "./rank.js";

const STEP = 60, KEPT = 9;
let d = null, q = "", at = -1, mk, places = [], chunks = [], arrived = 0, showing = 0;
const loading = { "-1": false, 1: false };
const view = $("v-doc");

export async function show(p, swap) {
  const m = /^(\d+)(?::(\d+))?$/.exec(p.doc), mine = ++showing;
  const seq = m?.[2] === undefined ? -1 : Number(m[2]);
  if (d?.id === Number(m?.[1]) && q === (p.q ?? "") && !("edit" in p) && $("doc") && chunks.some((c) => c.from <= seq && seq < c.to)) { at = seq; swap(); return light(true); }
  try {
    if (!m) throw Object.assign(new Error("There's nothing at that address."), { said: true });
    q = p.q ?? "";
    const from = seq < 100 ? 0 : seq - 20;
    const [doc, found] = await Promise.all([api.doc(m[1], from, seq < 100 ? 120 : STEP), q ? api.places(m[1], q) : { places: [], half: false }]);
    if (mine !== showing) return;
    d = doc; at = seq < doc.pieces ? seq : -1; places = found.places; chunks = [];
    mk = marker(q, past.instead, found.half);
    if ("edit" in p && d.kind === "notes") return await edit(swap);
    draw();
    if (d.text.length) add(d.text, from);
    swap();
    if (d.text.length) light(true);
  } catch (error) {
    if (mine !== showing) return;
    d = null;
    if (!error.said) return wrong(error);
    gone(error.message);
  }
}
const gone = (words) => { d = null; view.replaceChildren(h("div.none.band.l0.grid", h("div", h("h2", "It isn't in here"), h("p", words), h("div.row", h("a.t", { href: to({ q }) }, "Find something else"))))); };
// It reads on by itself when the server is back, and shows a document as soon as it has been read.
onReturn(() => { if (document.body.dataset.view === "doc") { if (d) watch(); else show(here(), () => {}); } });
onState(() => { if (d && document.body.dataset.view === "doc" && /waiting|reading/.test(d.state)) { const was = d; d = null; show({ doc: String(was.id), q }, () => {}).then(() => { d ??= was; }); } });
/** Moved or removed by someone else, or this device signed out: whoever has it open sees that at once. */
let known = "";
onState(async (s) => {
  const now = `${s.moves} ${s.all}`, was = d;
  if (now === known || !(known = now) || !was || !$("doc") || document.body.dataset.view !== "doc") return;
  try { const { shelf } = await api.doc(was.id, 0, 0); if (d === was) stood(shelf); } catch (error) { if (d === was && error.said) gone(error.message); }
});

// --- Around the text ---------------------------------------------------------------------------------------------------

const facts = () => ({
  notes: d.told ? `Told to Jarvis ${when(d.changed)}` : d.about ? (d.pieces ? `Changed ${when(d.changed)}` : "Nothing yet") : `Note, changed ${when(d.changed)}`, files: `${d.type === "pdf" ? "PDF" : "File"}, added ${when(d.added)}`,
  page: `Web page, ${host(d.url)}, read ${when(d.changed)}`, repo: `${d.key}, in ${d.from}`,
})[d.kind];

function back(name) {
  const from = past.came, words = from && "ask" in from ? "Back to the answer" : from && "add" in from ? "Add something else" : from && ("docs" in from || "shelves" in from) ? "Back to the list" : q ? `Back to “${q}”` : "Find something else";
  return h(name, { href: to(from ?? { q }), onclick: (e) => { if (from) { e.preventDefault(); history.back(); } } }, h("span", words));
}

/** Which shelf it's on and who can read it, and the way to another one. A repository's files stand together, so that's done where they are. */
const shelfs = [];
function shelf() {
  const free = state?.all && !d.told && !d.about && d.kind !== "repo", said = h("p.sub.can");
  const control = free && shelver(d.title, d.shelf, async (next) => { await (d.kind === "page" ? moveSource(d.source)(next) : api.moveDoc(d.id, next)); stood(next); last.shelf = next; touch(); });
  const line = !free && h("p"), el = h("div.stood", control?.el ?? line, said, state?.all && d.kind === "repo" && h("a.t", { href: to({ docs: d.source }) }, "Move the whole repository"));
  shelfs.push((now) => { control?.set?.(now); if (line) put(line, stands(now)); said.textContent = `${who(now)}.`; });
  return el;
}
function stood(now) { d.shelf = now; for (const set of shelfs) set(now); for (const el of view.querySelectorAll(".rtop .mark")) el.replaceWith(mark(now)); }

/** The way to the original, at the passage that's lit. */
function original() {
  const p = piece(at) ?? { loc: 1, text: "" };
  if (d.kind === "page") {
    // The browser finds the passage by its first words, if the page still has them.
    const words = p.text.split("\n").map((l) => l.replace(/^[#>*\s\d.)-]+|[*_`|]/g, "").trim()).find((l) => l.split(" ").length > 3)?.split(/\s+/).slice(0, 7).join(" ");
    return away("a", d.url + (words && at >= 0 ? `${d.url.includes("#") ? "" : "#"}:~:text=${encodeURIComponent(words.toWellFormed()).replaceAll("-", "%2D")}` : ""));
  }
  if (d.kind === "repo") {
    const [, repo, ref = "HEAD"] = /^([^@:]+)(?:@([^:]+))?/.exec(d.url) ?? [];
    return away("a", `https://github.com/${repo}/blob/${d.commit || ref.split("/").map(encodeURIComponent).join("/")}/${d.key.split("/").map((s) => encodeURIComponent(s.toWellFormed())).join("/")}${d.type === "markdown" ? "?plain=1" : ""}#L${p.loc}`);
  }
  const file = d.original ? api.original(d.id) : "";
  return file ? h("a", { href: file + (d.type === "pdf" ? `#page=${p.loc}` : ""), target: "_blank", rel: "noopener" }) : null;
}
const outWords = () => ({ page: "Open the page itself", repo: "Open it on GitHub", files: d.type === "pdf" ? `Open the PDF at page ${piece(at)?.loc ?? 1}` : "Download the original" })[d.kind];

/** What can be done with it, for the side on a desk and the front on a phone. */
function actions(name) {
  const out = original();
  if (out) { out.className = `${name} out`; out.append(outWords()); }
  return [
    out,
    d.kind === "notes" && h(`a.${name}`, { href: to({ doc: d.id, q, edit: true }) }, d.told ? "Correct it" : d.about && !d.pieces ? "Write it" : "Edit it"),
    /notes|files/.test(d.kind) && !d.about && sure("button.t", "Remove it", "Yes, remove it", async () => {
      try { await api.removeDoc(d.id); d = null; touch(); tell("It's removed."); if (past.came) history.back(); else go({ q }); } catch (error) { wrong(error); }
    }),
  ];
}

function draw() {
  const out = original(), name = form(d.type);
  if (out) { out.classList.add("out"); out.append("Original"); }
  const about = () => [h("p.sub", facts()), d.heard && h("p.sub", `Heard: “${d.heard}”`), d.note && h("p", d.note), shelf()];
  shelfs.length = 0;
  const empty = d.state === "failed" ? d.problem : /waiting|reading/.test(d.state) && !d.pieces ? "It's being read now. What it says will show here by itself." : d.pieces ? "" : "There's no text in it.";
  view.replaceChildren(
    h("header.rtop.band.l3", back("a.t"), h("button", { type: "button", onclick: start }, mark(d.shelf), d.title)),
    h("aside.places.l0", { "aria-label": "This document" }, back("a.t"), h("h1", { title: d.title }, d.title), about(), h("ol", { id: "plist" })),
    h("div.rwrap",
      h("div.rail.l1", { id: "rail", "aria-hidden": "true", onclick: jump }, h("div.edge", h("div"), h("div.you", { id: "you", hidden: true }))),
      h(`article.doc.up.${name}`, { id: "doc" },
        h("header.front.band.l4", h("h1", d.title), about(), h("div.row", actions("t"))),
        empty && h("div.blk", h("p", empty)),
        h("div", { id: "above" }), h("div", { id: "text" }), h("div", { id: "below" }))),
    h("aside.side.l0", actions("line"), h("button.t", { type: "button", id: "whole", onclick: () => $("doc").classList.add("up") }, "Light the whole page"),
      h("p", { id: "keyed" }, h("kbd", "N"), h("kbd", "P"), "next, previous"), h("p", h("kbd", "Esc"), "back")),
    h("div.step.band.l4", { id: "step" },
      h("button", { type: "button", "aria-label": "Previous place", onclick: () => step(-1) }, chevron("prev")),
      h("p", h("b", { id: "stp" }), h("br"), h("span.sub", { id: "stn" })),
      h("button", { type: "button", "aria-label": "Next place", onclick: () => step(1) }, chevron("next")),
      out ?? (d.kind === "notes" ? h("a", { href: to({ doc: d.id, q, edit: true }) }, "Edit") : null)),
  );
  stood(d.shelf);
}
const start = () => { if (chunks[0]?.from) reopen(0); else scrollTo({ top: 0, behavior: calm.matches ? "instant" : "smooth" }); };

// --- The text ----------------------------------------------------------------------------------------------------------

const piece = (seq) => { const c = chunks.find((c) => c.from <= seq && seq < c.to); return c?.pieces[seq - c.from]; };

function add(pieces, from) {
  const c = { from, to: from + pieces.length, pieces, el: h("div") };
  if (chunks.length && from < chunks[0].from) { chunks.unshift(c); $("text").prepend(c.el); } else { chunks.push(c); $("text").append(c.el); }
  render(c);
  // A title that the text begins with needn't be said twice.
  if (!c.from) view.querySelector(".front h1").hidden = c.el.querySelector("h2, h3")?.textContent === d.title;
}

function render(c) {
  let n = 0;
  const starts = c.pieces.map((p) => { const s = { at: n, loc: p.loc, trail: p.trail }; n += p.text.length; return s; });
  const i = at - c.from, lit = i >= 0 && i < c.pieces.length ? [starts[i].at, starts[i].at + c.pieces[i].text.length] : null;
  const made = blocks(c.pieces.map((p) => p.text).join(""), { type: d.type, starts, cuts: lit ?? [], keep: d.kind === "notes", middle: c.from > 0 });
  const isLit = (b) => Boolean(lit && b && b.from < lit[1] && b.to > lit[0]);
  c.el.replaceChildren(...made.map((b, k) => {
    const now = isLit(b), near = !now && b.to - b.from < 1500 && (isLit(made[k - 1]) || isLit(made[k + 1]));
    return h(`div.blk.l${now ? 4 : near ? 2 : 1}`, now && { tabindex: -1, class: `blk l4 now${isLit(made[k - 1]) ? "" : " first"}${isLit(made[k + 1]) ? "" : " last"}` }, b.el);
  }));
  c.lit = lit ? at : -1;
  if (!mk.query.terms.length) return;
  const walk = document.createTreeWalker(c.el, NodeFilter.SHOW_TEXT), hits = [], strict = mk.joined(c.pieces.map((p) => p.text).join(""));
  while (walk.nextNode()) { const marks = mk.marks(walk.currentNode.data, strict); if (marks.length) hits.push([walk.currentNode, marks]); }
  for (const [node, marks] of hits) node.replaceWith(...marked(node.data, marks));
}

/** Puts the light on `at`, and the passage where the eye is. */
function light(first) {
  for (const c of chunks) if (c.lit !== (c.from <= at && at < c.to ? at : -1)) render(c);
  const p = piece(at), long = d.lines > 88, outline = long ? [...d.outline].flatMap((c) => [c, c]).join("") : d.outline;
  if (p && q && !places.some((x) => x.seq === at)) places = [...places, { seq: at, at: p.at, loc: p.loc }].sort((a, b) => a.seq - b.seq);
  const day = p && !mk.marks(p.text).length, now = places.findIndex((x) => x.seq === at);
  $("rail").firstChild.firstChild.replaceChildren(edge(outline, 88, places.map((x) => ({ at: x.at / Math.max(1, d.lines), now: x.seq === at, day: day && x.seq === at }))));
  $("plist").replaceChildren(...places.map((x, i) => h("li", h("a", { href: to({ doc: `${d.id}:${x.seq}`, q }), "aria-current": i === now && "true", onclick: (e) => { e.preventDefault(); step(0, i); } }, h("b", placeName(x)), h("span", placeText(x))))));
  $("step").classList.toggle("one", places.length < 2);
  $("stp").textContent = p ? placeName({ ...p, seq: at }) : d.title;
  $("stn").textContent = places.length > 1 && now >= 0 ? `${now + 1} of ${places.length}` : count(d.lines, "line");
  $("keyed").hidden = places.length < 2;
  $("whole").hidden = !p;
  for (const a of view.querySelectorAll(".out")) { const o = original(); if (o) a.href = o.href; if (a.closest("article, aside")) a.textContent = outWords(); }
  const el = $("text").querySelector(".now");
  $("doc").classList.toggle("up", !el || first === true);
  if (el) {
    if (first) requestAnimationFrame(() => requestAnimationFrame(() => $("doc")?.classList.remove("up")));
    // In a long passage it's the first lit word that has to be in sight.
    const y = el.getBoundingClientRect().top, word = $("text").querySelector(".now mark")?.getBoundingClientRect().top ?? y;
    const top = at === 0 && word < innerHeight * 0.8 ? 0 : Math.max(0, scrollY + Math.max(y - innerHeight * 0.27, word - innerHeight * 0.6));
    scrollTo({ top, behavior: first || calm.matches ? "instant" : "smooth" });
    arrived = top;
    el.focus({ preventScroll: true });
  } else if (first) scrollTo(0, 0);
  watch();
}
const placeName = (x) => { const p = piece(x.seq); return p ? spot({ ...p, type: d.type, title: d.title }) : `${d.type === "pdf" ? "Page" : "Line"} ${x.loc}`; };
const placeText = (x) => { const p = piece(x.seq); return p ? excerpt(p.text, mk.read({ title: "", trail: "", text: p.text }).hits, d.type === "code" ? "text" : d.type, 90).text : ""; };

function step(by, to_) {
  if (!places.length) return;
  const now = places.findIndex((x) => x.seq === at), i = to_ ?? (now + by + places.length) % places.length;
  stay({ doc: `${d.id}:${places[i].seq}`, q });
  if (piece(places[i].seq)) { at = places[i].seq; light(); } else reopen(places[i].seq);
}
/** Goes somewhere that isn't loaded. */
async function reopen(seq, lit = seq > 0) {
  const was = d, mine = ++showing, from = Math.max(0, seq - (lit ? 20 : 0));
  try {
    const doc = await api.doc(was.id, from, STEP);
    if (mine !== showing) return;
    at = lit ? seq : -1; chunks = [];
    $("text").replaceChildren();
    add(doc.text, from);
    light(true);
    if (!lit && from) scrollTo(0, $("text").getBoundingClientRect().top + scrollY);
  } catch (error) { wrong(error); }
}
function jump(e) {
  if (d.lines <= 88) return;
  const box = $("rail").firstChild.getBoundingClientRect();
  reopen(Math.min(d.pieces - 1, Math.max(0, Math.round(((e.clientY - box.top) / box.height) * d.pieces))), false);
}

// --- More of it --------------------------------------------------------------------------------------------------------

const eye = new IntersectionObserver((seen) => { for (const s of seen) if (s.isIntersecting) more(s.target.id === "above" ? -1 : 1); }, { rootMargin: "1400px" });
function watch() { eye.disconnect(); if ($("above")) { eye.observe($("above")); eye.observe($("below")); } }

async function more(way) {
  const end = way < 0 ? chunks[0] : chunks[chunks.length - 1], was = d;
  if (loading[way] || !end || (way < 0 ? !end.from : end.to >= d.pieces)) return;
  loading[way] = true;
  try {
    const from = way < 0 ? Math.max(0, end.from - STEP) : end.to, { text } = await api.doc(d.id, from, way < 0 ? end.from - from : STEP);
    if (was !== d || !chunks.includes(end) || !text.length) return;
    // What's being read stays where it is, whatever joins or goes above it.
    const before = end.el.getBoundingClientRect().top;
    add(text, from);
    if (chunks.length > KEPT) (way < 0 ? chunks.pop() : chunks.shift()).el.remove();
    scrollBy({ top: end.el.getBoundingClientRect().top - before, behavior: "instant" });
    setTimeout(watch);
  } catch (error) { wrong(error); } finally { loading[way] = false; }
}

/** Reading on lights the page, and the edge says how deep you are. */
export function moved(byHand) {
  if (!d || !$("doc") || !chunks.length) return;
  if (byHand && Math.abs(scrollY - arrived) > innerHeight * 0.5) $("doc").classList.add("up");
  const c = chunks.find((c) => c.el.getBoundingClientRect().bottom > innerHeight / 3), you = $("you");
  you.hidden = !c || d.lines <= 88;
  if (you.hidden) return;
  const box = c.el.getBoundingClientRect(), a = c.pieces[0].at, b = c.to < d.pieces ? c.pieces[c.pieces.length - 1].at : d.lines;
  you.style.top = `${Math.min(99, (100 * (a + (b - a) * Math.max(0, Math.min(1, (innerHeight / 3 - box.top) / box.height)))) / d.lines)}%`;
}

export function key(e) {
  if (e.key === "n") step(1);
  else if (e.key === "p") step(-1);
  else if (e.key === "Escape") { if (past.came) history.back(); else go({ q }); }
}

// --- Changing a note -----------------------------------------------------------------------------------------------------

const ABOUT = 1500, LINE = 300; // letters, as the server has them
async function edit(swap) {
  const note = d, name = `note ${note.id}`, most = note.about ? ABOUT : note.told ? LINE : 0;
  let had = null;
  try { had = JSON.parse(draft.get(name) || "null"); } catch { /* nothing that can be read */ }
  let { text = "", was = note.changed } = had ?? {};
  if (!had) for (let from = 0; from < note.pieces; from += 200) text += (await api.doc(note.id, from, 200)).text.map((p) => p.text).join("");
  const open = () => box.isConnected && document.body.dataset.view === "doc";
  const leave = () => { d = null; if (past.came) history.back(); else go({ doc: note.id, q }); };
  const done = () => { draft.set(name, ""); if (open()) leave(); };
  const save = async (over) => {
    const text = box.value;
    try { await api.note(text, note.id, over === true ? {} : { was }); touch(); done(); } catch (error) {
      if (error.conflict) return clash(error.message);
      if (!error.said) resend(name, () => { if (box.value === text) save(over); });
      wrong(error);
    }
  };
  const another = async () => { try { const { id } = await api.note(box.value, 0, { key: uuid(), shelf: note.shelf }); draft.set(name, ""); touch(); d = null; go({ doc: id }); } catch (error) { wrong(error); } };
  // Two people had it open, or this was written before it was changed: neither is lost without someone saying so.
  const clash = (words) => { put(other, h("p", { role: "alert" }, h("b", words)), h("div.row", !most && h("button.t", { type: "button", onclick: another }, "Keep mine as a new note"), h("button.t", { type: "button", onclick: () => save(true) }, "Replace it with mine"), h("button.t", { type: "button", onclick: leave }, "See how it is now"))); rest.hidden = true; other.scrollIntoView({ block: "nearest" }); };
  const box = h("textarea", { id: "note", placeholder: note.about ? "Ada and Joe live here with Pip, who is six. Joe likes to be called Captain." : "", oninput: () => { draft.set(name, JSON.stringify({ text: box.value, was })); left(); }, onkeydown: (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey || note.told)) { e.preventDefault(); if (!keep.disabled) save(); } if (e.key === "Escape") { e.stopPropagation(); leave(); } } }), other = h("div");
  const keep = h("button.solid", { type: "button", onclick: save }, "Save"), room = h("span.sub", { role: "status" }), rest = h("div.row", keep, h("button.t", { type: "button", onclick: done }, "Leave it as it was"), room);
  const left = () => { const n = most - box.value.trimEnd().length; keep.disabled = Boolean(most) && n < 0; room.textContent = !most ? "" : n < 0 ? `${count(-n, "letter")} too many` : `Room for ${count(n, "letter")}`; };
  box.value = text;
  view.replaceChildren(h("div.head.band.l4.grid.sheet", h("label.big", { for: "note" }, note.about ? note.title : note.told ? "Correct this line" : "Change this note"),
    h("div.sub", note.about ? h("p", "Who lives here, and what they like to be called. The pets. What matters to you all, and what a guest should know. Jarvis has it in mind in every conversation, so keep it short.") : note.heard && h("p", `Heard: “${note.heard}”`), h("p", stands(note.shelf), `. ${who(note.shelf)}.`)),
    had && h("p", "This is what you wrote and didn't save."), box, other, rest));
  if (had && was !== note.changed) clash("This note was changed somewhere else since you wrote this.");
  left();
  swap();
  box.focus();
}
