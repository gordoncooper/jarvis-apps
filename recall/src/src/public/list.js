// The things themselves, the newest first: all of them, or a shelf's. And what one repository holds, or what's remembered.

import { $, FOR, HOUSE, SHELVES, api, choosing, count, go, h, icon, menu, onShelf, onState, put, sourceOf, state, to, when, word, wrong } from "./core.js";
import { KINDS, acts, bar, doingWell, follow, github, nameOf, tile, what } from "./things.js";
import { plainly } from "./rank.js";
import { editor, filter, tags } from "./labels.js";

const SIZE = 60, MOST = 600, cards = new Map(), seen = { list: "", docs: "" };
let want = {}, got = [], of = null, ended = false, asking = 0, home = null, late;
const visible = (view) => document.body.dataset.view === view;

/** `least` is how many of them there were when it was left. */
export async function show(p, least = 0) {
  const shelf = !state.all ? HOUSE : SHELVES[p.shelf] ? Number(p.shelf) : -1, kind = p.kind in KINDS ? p.kind : "", label = p.label ?? "";
  const { all } = state, same = want.shelf === shelf && want.kind === kind && want.label === label && want.all === all;
  if (same && seen.list === state.version) return;
  if (!same) {
    // What's there stays till the next is here, but not for long, and not at all where it isn't theirs to see any more.
    seen.list = ""; clearTimeout(late);
    const clear = () => { got = []; home = null; top(); $("things").replaceChildren(); cards.clear(); $("none").hidden = true; }, was = want.all;
    if (want.label !== label || want.shelf !== shelf) of = null;
    want = { shelf, kind, label, all };
    if (was && !all) clear(); else late = setTimeout(clear, 300);
    got = [];
  }
  await load(Math.max(SIZE, least, got.length));
}
export const amount = () => got.length;
onState((s) => { if (visible("list") && s.version !== seen.list) load(Math.max(SIZE, got.length)); });

async function load(n, more = false) {
  const mine = ++asking, { shelf, kind, label } = want, { version, about, sources } = state, told = sources.find((s) => s.told);
  try {
    const some = async () => {
      const all = [], from = more ? got.length : 0;
      let kinds;
      for (let part = MOST; part === MOST && all.length < n; ) { const some = await api.things({ shelf: shelf < 0 ? "" : shelf, kind, label, from: from + all.length, n: Math.min(MOST, n - all.length) }); all.push(...some.things); part = some.things.length; kinds = some.kinds; }
      return { all, kinds };
    };
    const [{ all: things, kinds }, ...house] = await Promise.all([some(), ...(shelf === HOUSE && !kind && !label && !more && about && told ? [api.doc(about.id, 0, 60), api.docs(told.id)] : [])]);
    if (mine !== asking) return;
    clearTimeout(late);
    seen.list = version; ended = things.length < n; got = more ? [...got, ...things] : things; of = kinds;
    if (!more) home = house.length ? { about: house[0], told: { ...told, lines: house[1].docs } } : null;
    draw();
  } catch (error) { if (mine === asking) wrong(error); }
}
new IntersectionObserver(([end]) => { if (end.isIntersecting && !ended && got.length) load(SIZE, true); }, { rootMargin: "900px" }).observe($("more"));

/** How many things there are on a shelf, or on all of them, by their kind. */
export function numbers(shelf) {
  const n = {};
  for (const s of state.sources) if (!s.told && (shelf < 0 || s.shelf === shelf)) n[s.kind] = (n[s.kind] ?? 0) + (s.kind === "page" || s.kind === "repo" ? 1 : s.docs - Number(Boolean(s.about && state.about?.letters)));
  return n;
}

/** The name of it, what it's for, and the kinds that are on it. */
function top() {
  // With a label, the numbers are of what has it, once they're here.
  const { shelf, kind, label } = want, n = label ? of ?? {} : numbers(shelf), kinds = Object.keys(KINDS).filter((k) => n[k] || label && k === kind), all = kinds.reduce((sum, k) => sum + (n[k] ?? 0), 0);
  put($("list-head"), h("h1", SHELVES[shelf] ?? "Everything"), shelf >= 0 && !shut() && h("p.sub", FOR[shelf]));
  const on = { shelf: shelf < 0 ? "" : shelf, kind, label };
  if (!choosing($("list-kinds"))) put($("list-kinds"), (kinds.length > 1 || label && kind) && ["", ...kinds].map((k) => h("button.chip", { type: "button", "aria-pressed": String(k === kind), onclick: () => go({ ...on, kind: k }, true) }, nameOf(k), h("small", (k ? n[k] ?? 0 : all).toLocaleString("en-GB")))),
    (all > 0 || label) && filter(label, () => api.labels(on), (name) => go({ ...on, label: name }, true)));
  $("open").hidden = state.locked || shelf === HOUSE;
  $("house").hidden = !home; $("rest").hidden = !home || !got.length;
  // The one that's chosen is in sight on a phone too.
  const now = $("list-kinds").querySelector("[aria-pressed=true]"); if (now && !choosing($("list-kinds"))) $("list-kinds").scrollLeft = now.offsetLeft - 90;
}
const shut = () => state.shut && !state.all;
function draw() {
  top();
  if (home) house(home);
  const keep = new Set(), { shelf } = want;
  got.forEach((t, i) => {
    const s = sourceOf(t.source), id = `${t.id} ${t.source}`, key = JSON.stringify([t, t.labels.map(word), want.label, shelf < 0, when(t.time), state.all, s && [s.state, s.problem, s.docs, s.done, s.total, when(s.checked)]]);
    if (cards.get(id)?.key !== key && !choosing(cards.get(id)?.el)) { const el = card(t, s); cards.get(id)?.el.replaceWith(el); cards.set(id, { key, el }); }
    keep.add(id);
    const { el } = cards.get(id);
    if ($("things").children[i] !== el) $("things").insertBefore(el, $("things").children[i] ?? null);
  });
  for (const [id, { el }] of cards) if (!keep.has(id)) { el.remove(); cards.delete(id); }
  $("none").hidden = got.length > 0;
  if (!got.length) none(shelf);
}

/** The text of a thing the way it begins, without its title and without Markdown's marks. Where its lines mean something it keeps them, so it looks like itself. */
function begins(t) {
  const raw = t.text.replace(/^[ |:-]+$/gm, "").replace(/^\|(.*)\|\s*$/gm, (_, row) => row.split("|").map((cell) => cell.trim()).join(" · "));
  const text = plainly(raw, t.type, 0, raw.length, new Set([...raw.matchAll(/\n/g)].map((m) => m.index).slice(0, /markdown|html/.test(t.type) ? undefined : 1))).replace(/^· /gm, "• ");
  const line = text.slice(0, text.indexOf("\n") + 1 || undefined).trim();
  return line && t.title.startsWith(line) ? text.slice(line.length).trimStart() : text;
}

function card(t, s) {
  const whole = !t.id, busy = /waiting|reading/.test(t.state), [words, bad] = whole && s ? doingWell(s) : busy ? ["Being read now"] : t.state === "failed" ? ["", t.problem] : [t.text ? begins(t) : "", s?.problem];
  return h("li.card", h("a", { href: to(whole ? { docs: t.source } : { doc: t.id }) },
    h("div.name", tile(t.kind), h("div", h("h3", t.title), t.kind !== "notes" && h("p.of", what(t)))),
    words && h(`p.text${whole || busy ? ".sub" : ""}`, words), bad && h("p.bad", bad), whole && s?.state === "reading" && s.total > 0 && h("progress", { max: s.total, value: s.done }),
    h("div.foot", want.shelf < 0 && onShelf(t.shelf), tags(t.labels, want.label), h("span", when(t.time).replace(/^on /, "")))), menu(`More for ${t.title}`, acts(t)));
}

/** What the house has two pages for, saying what they say. */
function house({ about, told }) {
  const text = about.text.map((p) => p.text).join("").trim(), lines = told.lines.slice(0, 3);
  put($("house"),
    h("section.panel", h("header", h("h2", "About this home"), text && h("a.link", { href: to({ doc: about.id, edit: true }) }, "Edit")),
      text ? h("a.say", { href: to({ doc: about.id }) }, text) : [h("p.sub", "Who lives here, what they like to be called, and what a guest should know. An app that talks with you can have it in mind."), h("a.plain", { href: to({ doc: about.id, edit: true }) }, icon("edit"), h("span", "Write it"))]),
    h("section.panel", h("header", h("h2", told.title), told.docs > lines.length && h("a.link", { href: to({ docs: told.id }) }, `See all ${told.docs}`)),
      lines.length ? h("ul", lines.map((d) => h("li", h("a", { href: to({ doc: d.id }) }, h("span", d.title), h("small", when(d.changed).replace(/^on /, "")), icon("next"))))) : h("p.sub", "What you ask an app to remember comes here, such as “remember that the bins go out on Tuesday.”")));
}

const add = (words, name, as, shelf) => h(`a.${name}`, { href: to({ add: true, as, on: shelf < 0 ? "" : shelf }) }, icon({ link: "page", files: "files" }[as] ?? "notes"), h("span", words));
function none(shelf) {
  if (shut()) return put($("none"), h("p", "Recall went back to an older copy of itself. Someone who's signed in has to look it over before The house can be read here again."));
  if (want.label) return put($("none"), h("h2", `Nothing here has the label “${word(want.label)}”`), h("div.row", h("button.solid", { type: "button", onclick: () => go({ shelf: shelf < 0 ? "" : shelf, kind: want.kind }, true) }, "Any label")));
  put($("none"), h("h2", shelf < 0 ? "Nothing in here yet" : home ? "Nothing else in here yet" : "Nothing here yet"),
    h("p", ["A present you're planning, what the doctor said.", "Projects, work, things to look up.", "The Wi-Fi password, a recipe, who has the spare key."][shelf] ?? "Put in what you'd like to find again, and later any word you remember brings it back."),
    h("div.row", add("Write a note", "solid", "", shelf), add("Add a web page", "plain", "link", shelf), add("Add files", "plain", "files", shelf)));
}

// --- What a repository holds, and what's remembered ----------------------------------------------------------------------

let open = null, name = "", page = 1, total = 0, filling = 0, soon;
export async function holds(p) {
  const s = sourceOf(p.docs);
  if (!s) {
    open = null;
    $("docs-bar").replaceWith(bar({}, [], "", "docs-bar"));
    put($("docs-head"), h("h1", "It isn't in here"), h("p.sub", "It may have been removed, or moved to another shelf."));
    return rest(true);
  }
  // Notes and files stand on their shelf. Only those that couldn't be read are looked for here, where they come first.
  if (/notes|files/.test(s.kind) && !s.told && !s.failed) return go({ shelf: s.shelf, kind: s.kind }, true);
  // A page is one document, so it opens as soon as there's something to read.
  if (s.kind === "page" && s.docs) try { const { docs } = await api.docs(s.id); if (docs.length) return go({ doc: docs[0].id }, true); } catch (error) { wrong(error); }
  if (open !== s.id) { open = s.id; seen.docs = ""; name = $("docs-find").value = ""; page = 1; $("docs").replaceChildren(); }
  head(s);
  if (seen.docs !== state.version) await fill();
}
onState((s) => { if (visible("docs") && open && s.version !== seen.docs) holds({ docs: open }); });
const rest = (hidden) => { for (const id of ["docs-find", "docs", "docs-more"]) $(id).hidden = hidden; };

function head(s) {
  const own = /notes|files/.test(s.kind), [words, bad] = own ? ["", `${count(s.failed, "file")} couldn't be read`] : doingWell(s), t = { ...s, id: 0, source: s.id, url: s.kind === "page" ? s.key : github({ url: s.key }), original: s.kind === "repo" && { words: "Open on GitHub", icon: "out", href: github({ url: s.key }), out: true } }, out = Object.entries(s.skipped?.counts ?? {}).sort((a, b) => b[1] - a[1]);
  if (choosing($("docs-head"))) return;
  if (!choosing($("docs-bar"))) $("docs-bar").replaceWith(bar({ shelf: s.shelf }, own ? [] : acts(t, () => go({ shelf: s.shelf }, true)), s.title, "docs-bar"));
  const title = h("h1", s.title);
  follow(title);
  put($("docs-head"), title,
    s.told ? h("p.sub", "What people here asked an app to remember. It may be said aloud, so put right what's wrong.")
      : [h("p.meta", h("span", what({ ...s, url: s.key, key: "" })), onShelf(s.shelf), words && h("span", words)), !own && editor(s.labels, (name, on) => api.label({ source: s.id }, name, on)), bad && h("p.bad", bad), s.note && h("p.sub", s.note),
        out.length > 0 && h("details", h("summary", `${count(out.reduce((sum, [, n]) => sum + n, 0), "file")} left out`), h("ul", out.map(([why, n]) => h("li", `${n.toLocaleString("en-GB")}: ${why}`, s.skipped.examples?.[why]?.length > 0 && h("small", `Such as ${s.skipped.examples[why].slice(0, 3).join(", ")}`))))),
        s.docs > 0 && h("a.plain", { href: to({ q: "", source: s.id }) }, icon("search"), h("span", "Search in it"))]);
}
async function fill(more = false) {
  const mine = ++filling, { version } = state, s = sourceOf(open);
  try {
    const some = [];
    for (let i = more ? page : 1; i <= page; i++) { const got = await api.docs(open, name, i); if (mine !== filling) return; total = got.total; some.push(...got.docs); }
    seen.docs = version;
    const items = some.map((d) => h("li", h("a", { href: to({ doc: d.id }) }, h("b", s.told ? d.title : d.key), h("small", d.state === "failed" ? d.problem : s.told ? [`${when(d.changed).replace(/^on /, "")}`, d.heard && `. Heard: “${d.heard}”`] : d.note || (d.title !== d.key.split("/").pop() && d.title)))));
    if (more) $("docs").append(...items); else $("docs").replaceChildren(...items);
    rest(false);
    $("docs-find").hidden = s.docs < 12 && !name; $("docs-more").hidden = page * 100 >= total;
    if (name && !total) put($("docs"), h("li.sub", `Nothing in it has “${name}” in its name.`));
  } catch (error) { wrong(error); }
}
$("docs-find").oninput = (e) => { name = e.target.value.trim(); page = 1; clearTimeout(soon); soon = setTimeout(fill, 120); };
$("docs-more").onclick = () => { page++; fill(true); };
