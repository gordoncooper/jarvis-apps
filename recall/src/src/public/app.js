// The frame: the way around, which view the address asks for, the keys, and what has to be said at the top.

import { $, HOUSE, MARKS, SHELVES, api, focus, h, here, hush, icon, onState, poke, put, state, steps, to, wrong } from "./core.js";
import * as list from "./list.js";
import * as find from "./find.js";
import * as thing from "./thing.js";
import * as write from "./write.js";
import * as settings from "./settings.js";

const VIEWS = { list, find, doc: thing, docs: { show: list.holds }, write, settings };
const TITLES = { find: "Search", settings: "Settings" };
// What isn't an address of ours, an old one of the shelves among them, shows everything.
const viewOf = (p) => ("doc" in p ? ("edit" in p ? "write" : "doc") : "add" in p ? "write" : "docs" in p ? "docs" : "q" in p || "ask" in p ? "find" : "settings" in p ? "settings" : "list");
const left = new Map(); // where each step of the history was scrolled to, and how much of a list there was
let step = 0, last = 0, at = null, now = "";

async function route(e) {
  // Everything has an address of its own, or going there would scroll this to its top before it's left.
  if (!location.hash) history.replaceState(history.state, "", "#all");
  const p = here(), view = viewOf(p), was = location.hash, before = e ? new URL(e.oldURL).hash : null;
  if (now) left.set(step, { y: scrollY, n: list.amount() });
  const back = history.state?.step !== undefined;
  if (!back) history.replaceState(steps.over ?? { step: ++last, from: before }, "");
  steps.over = null;
  last = Math.max(last, (step = history.state.step));
  at = was; now = view;
  // The old view stays until the new one has something to show, but not for long.
  const swap = () => {
    clearTimeout(slow);
    if (at !== was || steps.over || document.body.dataset.at === was) return;
    Object.assign(document.body.dataset, { view, at: was });
    for (const v in VIEWS) $(`v-${v}`).hidden = v !== view;
    if (view !== "find" && location.hash === was) $("q").value = p.q ?? ""; // it's another where they've begun to type meanwhile
    if (view === "write") hush();
    around(p, view);
    if (!back) scrollTo(0, 0);
  }, slow = setTimeout(swap, 300);
  await VIEWS[view].show(p, view === "list" ? left.get(step)?.n : swap);
  swap();
  if (at !== was) return;
  document.title = [view === "find" ? p.q || p.ask : TITLES[view] ?? $(`v-${view}`).querySelector("h1")?.textContent, "Recall"].filter(Boolean).join(" | ");
  if (back) {
    scrollTo(0, left.get(step)?.y ?? 0);
    // The keyboard goes on from what was opened.
    const [what] = (before ?? "").split(/[:&]/);
    if (what) $(`v-${view}`).querySelector(`a[href^="${what}"]`)?.focus({ preventScroll: true });
  } else if (view === "find") { if (document.activeElement !== $("q") && !p.q && !p.ask) $("q").focus(); }
  else if (!$(`v-${view}`).contains(document.activeElement)) { const h1 = $(`v-${view}`).querySelector("h1"); h1?.setAttribute("tabindex", "-1"); focus(h1); }
}
history.scrollRestoration = "manual";

/** Everything and the shelves, with the one they're on, and Add, which puts it there. */
function around(p = here(), view = viewOf(p)) {
  const place = view === "list" ? (state.all ? p.shelf ?? "" : HOUSE) : null;
  for (const a of $("nav").querySelectorAll("a")) {
    const { shelf } = a.dataset, mine = shelf === undefined ? a.id === "to-settings" && view === "settings" || a.id === "to-add" && "add" in p : shelf === String(place);
    mine ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  }
  $("to-add").href = to({ add: true, on: view === "list" && SHELVES[place] ? place : null });
}
onState((s) => {
  const total = (shelf) => Object.values(list.numbers(shelf)).reduce((a, b) => a + b, 0) || "", signed = `${s.all}${s.locked}`;
  if ($("places").dataset.for !== signed) {
    $("places").dataset.for = signed;
    put($("places"), s.all && h("a", { href: "#all", "data-shelf": "" }, icon("all"), h("span", "Everything"), h("small")), s.all && h("p", "Shelves"), SHELVES.map((name, i) => (s.all || i === HOUSE) && h("a", { href: to({ shelf: i }), "data-shelf": i }, icon(MARKS[i]), h("span", name), h("small"))));
    put($("to-settings"), icon(s.all ? "settings" : "lock"), h("span", s.all ? "Settings" : "Sign in"));
    document.body.classList.toggle("guest", !s.all);
    if (/list|docs/.test(now)) VIEWS[now].show(here());
  }
  if (now) around();
  for (const a of $("places").querySelectorAll("a")) a.querySelector("small").textContent = total(a.dataset.shelf === "" ? -1 : Number(a.dataset.shelf)).toLocaleString("en-GB");
  $("no-password").hidden = s.locked;
  $("notice").hidden = !s.said;
  $("said").textContent = s.said;
  $("seen").textContent = s.shut ? "I've looked it over. Open it again" : "OK";
  if (now === "settings") settings.show(here());
});
$("seen").onclick = () => api.seen().then(() => poke(), wrong);

document.addEventListener("click", (e) => {
  // The place they're at already: up to its top.
  const a = e.target.closest("nav a, .gear");
  if (a && a.getAttribute("href") === location.hash) { e.preventDefault(); scrollTo(0, 0); }
});
document.addEventListener("keydown", (e) => {
  const box = $("q"), typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement !== box;
  if (typing || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || document.querySelector("dialog")) return;
  if (e.key === "/" && document.activeElement !== box) { e.preventDefault(); box.focus(); return box.select(); }
  if (document.activeElement === box && !/^(Arrow(Up|Down)|Escape)$/.test(e.key)) return;
  VIEWS[now]?.key?.(e);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) poke(); });
addEventListener("online", () => poke());
for (const el of document.querySelectorAll("[data-icon]")) el.prepend(icon(el.dataset.icon));

while (!state) { await poke(); if (!state) await new Promise((go) => setTimeout(go, 1500)); }
const early = $("q").value;
addEventListener("hashchange", route);
route();
if (early) find.early(early); // once the page it was typed over is a step of its own
