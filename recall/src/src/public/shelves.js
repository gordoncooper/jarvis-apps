// The three shelves and what stands on each, who can read it, and the password that keeps the upper two to their owner.

import { $, HOUSE, SHELVES, api, away, chevron, count, go, h, here, host, mark, onReturn, onState, past, put, shelver, state, sure, tell, to, touch, when, who, wrong } from "./core.js";

const NAMES = { notes: "note", files: "file", repo: "file", page: "page" };
const rows = new Map(); // by id: { el, ... }

/** The state of a source in a sentence or two, with what can be opened as a link. */
const words = (s) => [stands(s), s.refused > 0 && ` The embeddings server couldn't take ${count(s.refused, "passage")}, so ${s.refused === 1 ? "it's" : "they're"} found by ${s.refused === 1 ? "its" : "their"} words only.`];
function stands(s) {
  const open = (text) => h("a", { href: to({ docs: s.id }) }, text);
  // The page about this home has a row of its own.
  const all = s.docs - (s.about && state.about?.letters ? 1 : 0), n = count(all - s.failed, s.told ? "line" : NAMES[s.kind]), left = Object.values(s.skipped?.counts ?? {}).reduce((a, b) => a + b, 0);
  const but = [s.failed > 0 && [", ", open(`couldn't read ${s.failed}`)], s.noted > 0 && [", ", open(`${s.noted} only in part`)], left > 0 && [", ", open(`left out ${left.toLocaleString("en-GB")}`)]];
  if (s.told) return [s.docs ? `${n}, in the words Jarvis wrote down.` : "Nothing yet. Say “Jarvis, remember that the bins go out on Tuesday.”"];
  if (s.kind === "notes") return [all ? `${n}.` : "No notes yet."];
  if (s.kind === "files") return [s.docs ? n : "No files yet", but, ".", s.waiting > 0 && ` ${count(s.waiting, "file")} still to be read.`];
  if (s.state === "waiting") return [s.docs ? `${n}. Waiting to be looked at again.` : "Waiting its turn."];
  if (s.state === "reading") return [s.total ? `Reading now, ${s.done.toLocaleString("en-GB")} of ${count(s.total, "file")}. What's been read can be found already.` : s.docs ? `${n}. Looking whether it has changed.` : "Fetching it now."];
  if (s.problem) return [s.problem, s.docs > 0 && ` What was read ${s.changed ? when(s.changed) : "before"} is still here.`];
  return [`Read ${when(s.checked)}`, s.kind === "repo" && `, ${n}`, but, ".", s.note && ` ${s.note}`];
}
const lit = (s) => (s.state === "reading" && s.total ? `${Math.max(2, Math.round((100 * s.done) / s.total))}%` : "100%");
const dim = (s) => s.state === "failed" || (s.problem && s.kind !== "files") || (s.state === "waiting" && !s.docs);

/** A whole repository or page to another shelf. */
export const moveSource = (id) => async (shelf) => { const now = await api.moveSource(id, shelf); await touch(); if ("docs" in here() && now.id !== id) go({ docs: now.id }); };

/** One source with what can be done to it. It's drawn once and then kept up to date, so nothing under a finger changes. */
function row(s) {
  const st = h("p.st"), name = h("a", { href: to({ docs: s.id }) }), small = s.kind === "page", own = /notes|files/.test(s.kind);
  const sh = !own && state.all ? shelver(s.title, s.shelf, moveSource(s.id), true) : null;
  const acts = !own && h("div.acts", [
    h("button.t", { type: "button", "aria-label": `Refresh ${s.title}`, onclick: async () => { try { await api.refresh(s.id); touch(); } catch (error) { wrong(error); } } }, "Refresh"),
    sure("button.t", "Remove", "Yes, remove", async () => { try { await api.removeSource(s.id); touch(); tell("It's removed. The original isn't touched."); if ("docs" in here()) go({ shelves: true }); } catch (error) { wrong(error); } })]);
  const ctl = !own && h("div.ctl", { hidden: small }, sh?.el, acts), title = h("h3", name);
  const more = small && h("button.fold", { type: "button", "aria-expanded": "false", "aria-label": `What to do with ${s.title}`, onclick: () => { ctl.hidden = !ctl.hidden; more.setAttribute("aria-expanded", String(!ctl.hidden)); } }, chevron());
  const el = h(`li.so.band${small ? ".small" : ""}`, small ? h("div.top", h("div.names", title, st), more) : [title, st], ctl);
  let drawn = "";
  return { el, update(s) {
    const key = JSON.stringify([s.title, s.state, s.problem, s.note, s.checked && when(s.checked), s.done, s.total, s.docs, s.failed, s.waiting, s.noted, s.refused]);
    if (key !== drawn) { drawn = key; name.textContent = s.title || s.key; st.replaceChildren(...words(s).flat(3).filter(Boolean)); }
    el.className = `so band${small ? " small" : ""} ${dim(s) ? "l1" : "l3"}`;
    el.style.setProperty("--read", lit(s));
    sh?.set(s.shelf);
  } };
}

function place(list, some) {
  const keep = new Set(some.map((s) => s.id));
  for (const [id, r] of rows) if (r.list === list && !keep.has(id)) { r.el.remove(); rows.delete(id); }
  some.forEach((s, i) => {
    let r = rows.get(s.id);
    if (!r) rows.set(s.id, (r = row(s)));
    r.list = list;
    r.update(s);
    if (list.children[i] !== r.el) list.insertBefore(r.el, list.children[i] ?? null);
  });
}

// --- Each shelf ----------------------------------------------------------------------------------------------------------

const about = h("li.so.band.l3", h("h3", h("a", "About this home")), h("p.st"), h("div.ctl", h("div.acts", h("a.t"))));
const shelves = SHELVES.map((name, i) => {
  const list = h("ul", { role: "list" }), can = h("p.sub"), el = h("section.shelf-of", { "aria-label": name }, h("header.band.l4.grid", h("div", h("h2", mark(i), name), can, h("a.t", { href: to({ add: true, on: i }), "aria-label": `Add something to ${name}` }, "Add something"))), i === HOUSE && h("ul", { role: "list" }, about), list);
  $("all").append(el);
  return { list, can, el };
});
const ORDER = ["told", "notes", "files", "repo", "page"], rank = (s) => ORDER.indexOf(s.told ? "told" : s.kind);
let whose = "";
onState((s) => {
  // Signed in or out, everything is drawn anew.
  if (whose !== `${s.all}${s.locked}`) { whose = `${s.all}${s.locked}`; for (const r of rows.values()) r.el.remove(); rows.clear(); $("docs-head").dataset.id = ""; lock(s); }
  shelves.forEach(({ list, can, el }, i) => {
    el.hidden = !s.all && (i < HOUSE || s.shut);
    can.textContent = `${who(i)}.`;
    place(list, s.sources.filter((x) => x.shelf === i && (x.told || x.docs || /repo|page/.test(x.kind))).sort((a, b) => rank(a) - rank(b) || Boolean(b.problem) - Boolean(a.problem) || a.title.localeCompare(b.title, "en", { numeric: true })));
  });
  if (s.about) {
    const { id, letters: n } = s.about, [title, act] = about.querySelectorAll("a");
    about.querySelector(".st").textContent = n ? `${count(n, "letter")}. Jarvis has it in mind in every conversation.` : "Nothing yet. Write who lives here and what matters, and Jarvis has it in mind in every conversation.";
    title.href = to(n ? { doc: id } : { doc: id, edit: true }); act.href = to({ doc: id, edit: true }); act.textContent = n ? "Change it" : "Write it";
  }
  $("pages-find").hidden = s.sources.filter((x) => x.kind === "page").length < 9;
  narrow();
  if (open) header(s);
});
$("pages-find").oninput = narrow;
function narrow() {
  const words = $("pages-find").value.trim().toLowerCase();
  for (const li of $("all").querySelectorAll(".so.small")) li.hidden = Boolean(words) && !li.querySelector("h3").textContent.toLowerCase().includes(words);
}

// --- The password --------------------------------------------------------------------------------------------------------

/** What this device sees and why, and the way to change that. */
function lock(s, asking = "") {
  const box = $("lock"), b = (words, act) => h("button.t", { type: "button", onclick: act }, words);
  const done = async (work, words) => { try { await work(); await touch(); lock(state); tell(words); } catch (error) { wrong(error); } };
  if (asking) {
    const input = h("input", { id: "password", type: "password", autocomplete: asking === "in" ? "current-password" : "new-password", required: true, maxlength: 200 });
    const form = h("form.lock", { onsubmit: (e) => { e.preventDefault(); done(() => (asking === "in" ? api.signIn(input.value) : api.setPassword(input.value)), asking === "in" ? "This device is signed in, and stays so." : "Set. This device is signed in, and every other one has to sign in."); } },
      // For a password manager, which wants a name to go with it.
      h("input", { type: "text", name: "username", autocomplete: "username", value: "Recall", hidden: true }),
      h("label", { for: "password" }, asking === "in" ? "Password" : "A new password"), input,
      h("div.row", h("button.solid", asking === "in" ? "Sign in" : "Set it"), b("Show it", (e) => { input.type = input.type === "text" ? "password" : "text"; e.currentTarget.textContent = input.type === "text" ? "Hide it" : "Show it"; }), b("Never mind", () => lock(state))),
      asking !== "in" && h("p.sub", "If it's ever forgotten, Recall's README has the command that takes it away."));
    put(box, form);
    return input.focus();
  }
  put(box, !s.locked ? [h("p", h("b", "There's no password yet"), ", so anyone on your network can read all three shelves and change what's on them. With one, they see The house, and nothing says that there's more."), h("div.row", h("button.solid", { type: "button", onclick: () => lock(s, "new") }, "Set a password"))]
    : s.all ? [h("p", "This device is signed in, so it shows all three. Others on your network see The house alone."), h("div.row", b("Sign out here", () => done(api.signOut, "Signed out. This device shows The house now.")), b("Another password", () => lock(s, "new")))]
    : [h("p", s.shut ? "Recall went back to an older copy of itself. Someone who's signed in has to look it over before The house can be read here again." : "Everyone at home can read this shelf, add to it, and put right what's on it."), h("div.row", b("Sign in", () => lock(s, "in")))]);
}

// --- What a source holds -------------------------------------------------------------------------------------------------

let open = null, name = "", page = 1, total = 0, asking = 0, version = "", loaded = -1, sorting = false;

export async function show(p) {
  if (!("docs" in p)) return;
  const s = state?.sources.find((x) => x.id === Number(p.docs));
  if (open !== Number(p.docs)) { name = ""; $("docs-find").value = ""; $("docs").replaceChildren(); $("out").replaceChildren(); version = ""; rows.delete("head"); $("docs-head").dataset.id = ""; }
  open = Number(p.docs); sorting = false;
  if (!s) return state && missing();
  header(state);
  // Coming back to it, it's as it was left.
  if (!$("docs").children.length || loaded !== past.changed) await load();
}
function missing() { put($("docs-head"), h("div", h("h1.big", "It isn't in here"), h("p.sub", "It may have been removed, or moved to another shelf."))); for (const id of ["docs-row", "docs"]) $(id).replaceChildren(); $("docs-end").textContent = ""; }

function header(s) {
  const src = s.sources.find((x) => x.id === open), box = $("docs-head");
  if (document.body.dataset.view === "docs" && !src) { box.dataset.id = ""; return missing(); }
  if (!src || document.body.dataset.view !== "docs" && box.dataset.id === String(open)) return;
  if (box.dataset.id !== String(open)) {
    const r = row({ ...src, kind: src.kind === "page" ? "repo" : src.kind });
    rows.set("head", r);
    box.dataset.id = open;
    box.replaceChildren(h("div", h("h1.big", src.title), h("p.where"), src.kind === "page" && h("p", away("a.t", src.key, host(src.key))), h("div.row", src.docs > 0 && h("a.t", { href: to({ q: "", source: src.id }) }, "Search only here"), !src.told && /notes|files/.test(src.kind) && h("a.t", { href: to({ add: true, on: src.shelf }) }, "Add another"))));
    $("docs-row").replaceChildren(r.el);
  }
  put(box.querySelector(".where"), mark(src.shelf), h("b", SHELVES[src.shelf]), `. ${who(src.shelf)}.`);
  rows.get("head").update(src);
  const counts = Object.entries(src.skipped?.counts ?? {}).sort((a, b) => b[1] - a[1]);
  $("out").hidden = !counts.length;
  if (counts.length) $("out").replaceChildren(h("h2.lab", "Left out"), h("ul", counts.map(([why, n]) => h("li", `${why.replace(/^\p{Ll}/u, (c) => c.toUpperCase())}: ${n.toLocaleString("en-GB")}`, src.skipped.examples?.[why]?.length > 0 && h("span.sub", ` such as ${src.skipped.examples[why].slice(0, 3).join(", ")}`)))));
  $("docs-tools").hidden = src.docs < 12;
  const now = [src.docs, src.waiting, src.failed, src.changed, past.changed].join();
  // A page is one document, so it opens as soon as there's something to read.
  if (src.kind === "page" && src.docs && src.state !== "reading") return api.docs(src.id).then(({ docs }) => { if (docs.length === 1 && document.body.dataset.view === "docs" && open === src.id) location.replace(to({ doc: docs[0].id })); }, wrong);
  // The list follows while it's read, but not under someone who is in it.
  if (version && version !== now && page === 1 && scrollY < 300 && !sorting && !$("docs").contains(document.activeElement)) load();
  version = now;
}

/** One of them, with its shelf beside it, so a pile is sorted tap by tap. What's moved stays in sight till the list is opened again, so the next one doesn't jump under the finger. */
function item(d, src) {
  const own = state.all && /notes|files/.test(src.kind) && !src.told, about = src.told && [`Told ${when(d.changed)}. `, d.heard && `Heard: “${d.heard}”`];
  const li = h("li.item.band", { class: `item band ${d.state === "failed" ? "l1" : "l2"}` }, h("a.d", { href: to({ doc: d.id }) }, h("b", src.kind === "repo" ? d.key : d.title),
    h("span.sub", about || (d.state === "failed" ? d.problem : /waiting|reading/.test(d.state) ? "Still to be read" : [d.note && `${d.note} `, src.kind === "repo" ? d.title !== d.key.split("/").pop() && d.title : `Changed ${when(d.changed)}`]))),
    own && shelver(d.title, src.shelf, async (shelf) => { sorting = true; await api.moveDoc(d.id, shelf); li.classList.toggle("gone", shelf !== src.shelf); await touch(); loaded = past.changed; }, true).el,
    src.told && h("div.acts", h("a.t", { href: to({ doc: d.id, edit: true }) }, "Correct it"), sure("button.t", "Remove it", "Yes, remove it", async () => { try { await api.removeDoc(d.id); touch(); li.remove(); tell("It's removed."); } catch (error) { wrong(error); } })));
  return li;
}
async function load(more = false) {
  const mine = ++asking;
  if (!more) page = 1;
  try {
    const got = await api.docs(open, name, page);
    if (mine !== asking) return;
    total = got.total; loaded = past.changed;
    const src = state.sources.find((s) => s.id === open);
    if (!src) return;
    const items = got.docs.filter((d) => d.id !== state.about?.id).map((d) => item(d, src));
    if (more) $("docs").append(...items); else $("docs").replaceChildren(...items);
    if (more) items[0]?.querySelector("a").focus({ preventScroll: true });
    const shown = Math.min(total, page * 100);
    $("docs-more").hidden = shown >= total;
    $("docs-end").textContent = total ? (shown < total ? `${shown.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}` : "") : name ? `Nothing in it has “${name}” in its name.` : "";
  } catch (error) { wrong(error); }
}
onReturn(() => { if (document.body.dataset.view === "docs") show(here()); });
let later;
$("docs-find").oninput = (e) => { name = e.target.value.trim(); clearTimeout(later); later = setTimeout(load, 120); };
$("docs-more").onclick = () => { page++; load(true); };
export const key = (e) => { if (e.key === "Escape" && "docs" in here()) go({ shelves: true }); };
