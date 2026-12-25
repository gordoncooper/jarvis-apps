// The frame: which view the address asks for, the keys, and the line that says what's going on.

import { $, calm, go, here, onState, past, poke, state, stay, tell } from "./core.js";
import * as find from "./find.js";
import * as ask from "./ask.js";
import * as add from "./add.js";
import * as reader from "./reader.js";
import * as sources from "./sources.js";

const VIEWS = { find, ask, add, doc: reader, sources, docs: sources };
const TITLES = { find: "Recall", ask: "Ask", add: "Add", doc: "Reading", sources: "Sources", docs: "Sources" };
const viewOf = (p) => ["doc", "ask", "add", "docs", "sources"].find((v) => v in p) ?? "find";
const left = new Map(); // where each step of the history was scrolled to
let step = 0, steps = 0, at = null, now = "", opened = null;

async function route() {
  const p = here(), view = viewOf(p), before = at, was = now;
  if (before) left.set(step, scrollY);
  const back = history.state?.step !== undefined;
  if (back) steps = Math.max(steps, (step = history.state.step)); else history.replaceState({ step: (step = ++steps) }, "");
  at = p; now = view;
  // The view it was reached from: known only going forward, and kept while steps are taken inside a document.
  if (view !== "doc") past.came = null; else if (!back && was !== "doc") past.came = before;
  // The old view stays until the new one has something to show, but not for long.
  const swap = () => {
    if (now !== view || document.body.dataset.view === view) return;
    document.body.dataset.view = view;
    for (const v in VIEWS) $(`v-${v}`).hidden = v !== view;
    for (const a of document.querySelectorAll(".nav a")) a.dataset.for.split(" ").includes(view) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    if (view !== "doc") scrollTo(0, back ? left.get(step) ?? 0 : 0);
  };
  if (view !== "doc") swap();
  const slow = setTimeout(swap, 300);
  await VIEWS[view].show(p, swap);
  clearTimeout(slow);
  swap();
  if (now !== view) return;
  document.title = view === "find" ? (p.q ? `${p.q} | Recall` : "Recall") : view === "doc" ? `${document.querySelector("#v-doc h1")?.textContent ?? "Reading"} | Recall` : `${TITLES[view]} | Recall`;
  settle(view, back, was);
}

/** Where the keyboard goes. On a phone that would bring up its own, so there only when asked for. */
function settle(view, back, was) {
  if (back && view === "find" && opened?.isConnected && was === "doc") return opened.focus({ preventScroll: true });
  if (!matchMedia("(hover: hover)").matches || /doc/.test(view)) return;
  if (view !== "sources") VIEWS[view].focus?.();
}

addEventListener("hashchange", route);
history.scrollRestoration = "manual";
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[href^='#']");
  if (!a) return;
  if (a.closest("#list")) opened = a;
  const nav = a.closest(".nav");
  if (!nav) return;
  const q = $("q").value.trim();
  if (a.dataset.for === "ask") ask.prefill(q);
  // Find goes back to what was found, and from there to the box.
  if (a.dataset.for === "find") { e.preventDefault(); if (now === "find") { scrollTo({ top: 0, behavior: calm.matches ? "instant" : "smooth" }); find.focus(true); } else { go({ q }); if (!q) setTimeout(find.focus); } }
});
document.addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement !== $("q");
  if (typing || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if (e.key === "/" && document.activeElement !== $("q")) {
    e.preventDefault();
    if (now !== "find") go({ q: $("q").value.trim() });
    return void setTimeout(find.focus, 0, true);
  }
  if (document.activeElement === $("q") && !/^(Arrow(Up|Down)|Escape)$/.test(e.key)) return;
  VIEWS[now].key?.(e);
});

let wheel = 0, frame = 0;
for (const ev of ["wheel", "touchmove", "keydown"]) addEventListener(ev, () => { wheel = Date.now(); }, { passive: true });
addEventListener("scroll", () => { if (now === "doc") { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => reader.moved(Date.now() - wheel < 1500)); } }, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) poke(); });
addEventListener("online", poke);

onState((s) => {
  const n = (x) => x.toLocaleString("en-GB"), repo = s.sources.find((x) => x.state === "reading" && x.total), waiting = s.sources.reduce((sum, x) => sum + (x.waiting || Number(x.state === "waiting" || x.state === "reading")), 0);
  $("doing").textContent = repo ? `reading ${n(repo.done)} of ${n(repo.total)}` : waiting ? `reading ${n(waiting)} more` : s.unlearned > 20 && s.learning ? `learning, ${n(s.unlearned)} to go` : "";
  const read = () => { try { return localStorage.getItem("recall-read"); } catch { return ""; } };
  $("notice").hidden = !s.said || read() === s.said;
  $("said").textContent = s.said;
  $("notice").querySelector("button").onclick = () => { try { localStorage.setItem("recall-read", s.said); } catch { /* it's shown again next time */ } $("notice").hidden = true; };
});

await poke();
// The first minute: nothing is in here, so the first thing to see is where to put it.
if (state && !state.docs && !location.hash && !state.sources.some((s) => s.waiting || !/notes|files/.test(s.kind))) stay({ add: true });
route();
