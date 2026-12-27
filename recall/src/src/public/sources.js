// Where it all comes from, in plain words, and what each source holds.

import { $, api, away, chevron, count, go, h, here, host, onReturn, onState, past, state, sure, tell, to, touch, when, wrong } from "./core.js";

const NAMES = { notes: "note", files: "file", repo: "file", page: "page" };
const rows = new Map(); // by id: { el, ... }

/** The state of a source in a sentence or two, with what can be opened as a link. */
const words = (s) => [stands(s), s.refused > 0 && ` The embeddings server couldn't take ${count(s.refused, "passage")}, so ${s.refused === 1 ? "it's" : "they're"} found by ${s.refused === 1 ? "its" : "their"} words only.`];
function stands(s) {
  const open = (text) => h("a", { href: to({ docs: s.id }) }, text);
  const n = count(s.docs - s.failed, NAMES[s.kind]), left = Object.values(s.skipped?.counts ?? {}).reduce((a, b) => a + b, 0);
  const but = [s.failed > 0 && [", ", open(`couldn't read ${s.failed}`)], s.noted > 0 && [", ", open(`${s.noted} only in part`)], left > 0 && [", ", open(`left out ${left.toLocaleString("en-GB")}`)]];
  if (s.kind === "notes") return [s.docs ? `${n}.` : "Nothing written yet."];
  if (s.kind === "files") return [s.docs ? n : "No files yet", but, ".", s.waiting > 0 && ` ${count(s.waiting, "file")} still to be read.`];
  if (s.state === "waiting") return [s.docs ? `${n}. Waiting to be looked at again.` : "Waiting its turn."];
  if (s.state === "reading") return [s.total ? `Reading now, ${s.done.toLocaleString("en-GB")} of ${count(s.total, "file")}. What's been read can be found already.` : s.docs ? `${n}. Looking whether it has changed.` : "Fetching it now."];
  if (s.problem) return [s.problem, s.docs > 0 && ` What was read ${s.changed ? when(s.changed) : "before"} is still here.`];
  return [`Read ${when(s.checked)}`, s.kind === "repo" && `, ${n}`, but, ".", s.note && ` ${s.note}`];
}
const lit = (s) => (s.state === "reading" && s.total ? `${Math.max(2, Math.round((100 * s.done) / s.total))}%` : "100%");
const dim = (s) => s.state === "failed" || (s.problem && s.kind !== "files") || (s.state === "waiting" && !s.docs);

function toggle(s) {
  const text = h("span"), b = h("button.sw", { type: "button", role: "switch", "aria-label": `Let other apps read ${s.title}`, onclick: async () => {
    const on = b.getAttribute("aria-checked") !== "true";
    set(on);
    try { await api.share(s.id, on); touch(); } catch (error) { set(!on); wrong(error); }
  } }, h("i", { "aria-hidden": "true" }), text);
  const set = (on) => { b.setAttribute("aria-checked", String(on)); text.textContent = on ? "Other apps too" : "Only you"; };
  set(s.shared);
  return { b, set };
}

/** One source with what can be done to it. It's drawn once and then kept up to date, so nothing under a finger changes. */
function row(s) {
  const st = h("p.st"), name = h("a", { href: to({ docs: s.id }) }), sw = toggle(s), small = s.kind === "page";
  const acts = h("div.acts", s.kind === "notes" ? h("a.t", { href: "#add" }, "Write one") : s.kind === "files" ? h("button.t", { type: "button", onclick: () => $("pick").click() }, "Add one") : [
    h("button.t", { type: "button", "aria-label": `Refresh ${s.title}`, onclick: async () => { try { await api.refresh(s.id); touch(); } catch (error) { wrong(error); } } }, "Refresh"),
    sure("button.t", "Remove", "Yes, remove", async () => { try { await api.removeSource(s.id); touch(); tell("It's removed. The original isn't touched."); if ("docs" in here()) go({ sources: true }); } catch (error) { wrong(error); } })]);
  const ctl = h("div.ctl", { hidden: small }, sw.b, acts), title = h("h2", name);
  const more = small && h("button.fold", { type: "button", "aria-expanded": "false", "aria-label": `What to do with ${s.title}`, onclick: () => { ctl.hidden = !ctl.hidden; more.setAttribute("aria-expanded", String(!ctl.hidden)); } }, chevron());
  const el = h(`li.so.band${small ? ".small" : ""}`, small ? h("div.top", h("div.names", title, st), more) : [title, st], ctl);
  let drawn = "";
  return { el, update(s) {
    const key = JSON.stringify([s.title, s.state, s.problem, s.note, s.checked && when(s.checked), s.done, s.total, s.docs, s.failed, s.waiting, s.noted, s.refused]);
    if (key !== drawn) { drawn = key; name.textContent = s.title || s.key; st.replaceChildren(...words(s).flat(3).filter(Boolean)); }
    el.className = `so band${small ? " small" : ""} ${dim(s) ? "l1" : "l3"}`;
    el.style.setProperty("--read", lit(s));
    sw.set(s.shared);
  } };
}

function place(list, some) {
  const keep = new Set(some.map((s) => s.id));
  for (const [id, r] of rows) if (r.list === list && !keep.has(id)) { r.el.remove(); rows.delete(id); }
  some.forEach((s, i) => {
    let r = rows.get(s.id);
    if (!r) { rows.set(s.id, (r = row(s))); r.list = list; }
    r.update(s);
    if (list.children[i] !== r.el) list.insertBefore(r.el, list.children[i] ?? null);
  });
}

onState((s) => {
  place($("srcs"), s.sources.filter((x) => x.kind !== "page").sort((a, b) => ["notes", "files", "repo"].indexOf(a.kind) - ["notes", "files", "repo"].indexOf(b.kind) || a.title.localeCompare(b.title)));
  const pages = s.sources.filter((x) => x.kind === "page").sort((a, b) => Boolean(b.problem) - Boolean(a.problem) || a.title.localeCompare(b.title, "en", { numeric: true }));
  place($("pages"), pages);
  $("pages-head").hidden = !pages.length;
  $("pages-n").textContent = count(pages.length, "web page");
  $("pages-find").hidden = pages.length < 9;
  narrow();
  if (open) header(s);
});
$("pages-find").oninput = narrow;
function narrow() {
  const words = $("pages-find").value.trim().toLowerCase();
  for (const li of $("pages").children) li.hidden = Boolean(words) && !li.querySelector("h2").textContent.toLowerCase().includes(words);
}

// --- What a source holds -------------------------------------------------------------------------------------------------

let open = null, name = "", page = 1, total = 0, asking = 0, version = "", loaded = -1;

export async function show(p) {
  if (!("docs" in p)) return;
  const s = state?.sources.find((x) => x.id === Number(p.docs));
  if (open !== Number(p.docs)) { name = ""; $("docs-find").value = ""; $("docs").replaceChildren(); $("out").replaceChildren(); version = ""; rows.delete("head"); }
  open = Number(p.docs);
  if (!s) return state && $("docs-head").replaceChildren(h("div", h("h1.big", "It isn't in here"), h("p.sub", "It may have been removed.")));
  header(state);
  // Coming back to it, it's as it was left.
  if (!$("docs").children.length || loaded !== past.changed) await load();
}

function header(s) {
  const src = s.sources.find((x) => x.id === open), box = $("docs-head");
  if (!src || document.body.dataset.view !== "docs" && box.dataset.id === String(open)) return;
  if (box.dataset.id !== String(open)) {
    const r = row({ ...src, kind: src.kind === "page" ? "repo" : src.kind });
    rows.set("head", r);
    box.dataset.id = open;
    box.replaceChildren(h("div", h("h1.big", src.title), src.kind === "page" && h("p", away("a.t", src.key, host(src.key))), h("div.row", h("a.t", { href: to({ q: "", source: src.id }) }, "Search only here"))));
    $("docs-row").replaceChildren(r.el);
  }
  rows.get("head").update(src);
  const counts = Object.entries(src.skipped?.counts ?? {}).sort((a, b) => b[1] - a[1]);
  $("out").hidden = !counts.length;
  if (counts.length) $("out").replaceChildren(h("h2.lab", "Left out"), h("ul", counts.map(([why, n]) => h("li", `${why.replace(/^\p{Ll}/u, (c) => c.toUpperCase())}: ${n.toLocaleString("en-GB")}`, src.skipped.examples?.[why]?.length > 0 && h("span.sub", ` such as ${src.skipped.examples[why].slice(0, 3).join(", ")}`)))));
  $("docs-tools").hidden = src.docs < 12;
  const now = [src.docs, src.waiting, src.failed, src.changed, past.changed].join();
  // A page is one document, so it opens as soon as there's something to read.
  if (src.kind === "page" && src.docs && src.state !== "reading") return api.docs(src.id).then(({ docs }) => { if (docs.length === 1 && document.body.dataset.view === "docs" && open === src.id) location.replace(to({ doc: docs[0].id })); }, wrong);
  // The list follows while it's read, but not under someone who is in it.
  if (version && version !== now && page === 1 && scrollY < 300 && !$("docs").contains(document.activeElement)) load();
  version = now;
}

async function load(more = false) {
  const mine = ++asking;
  if (!more) page = 1;
  try {
    const got = await api.docs(open, name, page);
    if (mine !== asking) return;
    total = got.total; loaded = past.changed;
    const src = state.sources.find((s) => s.id === open);
    const items = got.docs.map((d) => h("li", h(`a.d.band.${d.state === "failed" ? "l1" : "l2"}`, { href: to({ doc: d.id }) }, h("b", src?.kind === "repo" ? d.key : d.title),
      h("span.sub", d.state === "failed" ? d.problem : /waiting|reading/.test(d.state) ? "Still to be read" : [d.note && `${d.note} `, src?.kind === "repo" ? d.title !== d.key.split("/").pop() && d.title : `Changed ${when(d.changed)}`]))));
    if (more) $("docs").append(...items); else $("docs").replaceChildren(...items);
    if (more) items[0]?.querySelector("a").focus({ preventScroll: true });
    const shown = $("docs").children.length;
    $("docs-more").hidden = shown >= total;
    $("docs-end").textContent = total ? (shown < total ? `${shown.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}` : "") : name ? `Nothing in it has “${name}” in its name.` : "";
  } catch (error) { wrong(error); }
}
onReturn(() => { if (document.body.dataset.view === "docs") show(here()); });
let later;
$("docs-find").oninput = (e) => { name = e.target.value.trim(); clearTimeout(later); later = setTimeout(load, 120); };
$("docs-more").onclick = () => { page++; load(true); };
export const key = (e) => { if (e.key === "Escape" && "docs" in here()) go({ sources: true }); };
