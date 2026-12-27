// Finding: results as you type. A row's height comes from its place, so while you type only words and light change.

import { $, SHELVES, api, chevron, count, edge, form, h, mark, marked, onReturn, onState, past, put, spot, state, stay, tell, to, two, where, who, why, wide, wrong } from "./core.js";

const KINDS = { notes: ["Notes", "Notes"], files: ["Files", "Files"], page: ["Web", "Web pages"], repo: ["Repos", "Repositories"] };
const box = $("q"), list = $("list");
let want = { q: "", kind: "", source: "" }, got = null, rows = [], kinds = {}, kindsOf = "", stop, choosing = false, waiting = false, typed = false, seen = 0, held = 0, later, said;

export function show(p) {
  const next = { q: p.q ?? "", kind: p.kind ?? "", source: p.source ?? "" };
  const same = got && next.q === want.q && next.kind === want.kind && next.source === want.source;
  if (same && seen === past.changed) return;
  want = next;
  box.value = want.q;
  return run(false);
}
export const focus = (all) => { box.focus({ preventScroll: true }); if (all) box.select(); };

async function run(typing) {
  stop?.abort();
  const mine = (stop = new AbortController());
  want.q = box.value; typed = typing; choosing = false; seen = past.changed; held = `${state?.pieces} ${state?.moves} ${state?.all}`;
  // A long question gets smaller letters, so it can be read while it's written.
  box.dataset.long = String([17, 26, 38].filter((n) => want.q.length > n).length);
  $("clear").hidden = !want.q;
  if (!want.q.trim()) { got = null; rows = []; return head(); }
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
onReturn(() => { if (waiting) run(typed); });
// Something was read since: it may hold what's looked for. Rows someone is choosing from stay, and they can ask for more.
onState((s) => {
  const now = `${s.pieces} ${s.moves} ${s.all}`;
  if (!got?.last || !want.q.trim() || document.body.dataset.view !== "find" || now === held) return;
  if (rows.length && choosing) head(); else run(typed);
});

function take(a, first) {
  if (!first && choosing) {
    // Someone is choosing: what the meaning adds goes underneath, and nothing changes places.
    const have = new Set(rows.map((r) => r.doc));
    for (const r of a.results) if (!have.has(r.doc)) { rows.push(r); fill(rows.length - 1); }
  } else {
    rows = [...a.results];
    rows.forEach((_, i) => fill(i));
    while (list.children.length > rows.length) list.lastChild.remove();
  }
  got = a;
  past.instead = a.instead;
  if (!want.kind) { kinds = a.kinds; kindsOf = want.q; }
  head();
}

function head() {
  const some = Object.entries(KINDS).filter(([k]) => kinds[k] || k === want.kind), fresh = kindsOf === want.q, all = Object.values(kinds).reduce((a, b) => a + b, 0);
  const chip = (kind, words, n) => h("button", { type: "button", "aria-pressed": String(want.kind === kind), "data-kind": kind, onclick: () => { want.kind = want.kind === kind ? "" : kind; address(); run(false); } }, two(words), " ", fresh && h("small", n.toLocaleString("en-GB")));
  const only = want.source && state?.sources.find((s) => s.id === Number(want.source));
  const at = document.activeElement?.dataset?.kind;
  put($("kinds"), got && [chip("", ["All", "All"], all), some.map(([k, words]) => chip(k, words, kinds[k] ?? ""))]);
  $("kinds").hidden = !got || (!rows.length && !want.kind);
  if (at !== undefined) $("kinds").querySelector(`[data-kind="${at}"]`)?.focus();
  put($("aside"),
    only && h("p", `Only in ${only.title}. `, h("button.t", { type: "button", onclick: () => { want.source = ""; address(); run(false); } }, "Look everywhere")),
    got?.instead.length > 0 && h("p", got.instead.slice(0, 3).map(([typed, near]) => `“${typed}” isn't in here, so this is “${near}”. `)),
    got?.last && choosing && state && `${state.pieces} ${state.moves} ${state.all}` !== held && h("p", "Something is new since. ", h("button.t", { type: "button", onclick: () => run(false) }, "Look again")),
    got?.last && !typed && got.absent.length > 0 && rows.length > 0 && h("p", `${got.absent.slice(0, 3).map((w) => `“${w}”`).join(", ")} ${got.absent.length > 1 ? "are" : "is"} nowhere in here.`));
  foot();
}

function foot() {
  const words = want.q.trim(), none = got && !rows.length, reading = state?.sources.filter((s) => s.state === "reading" || s.waiting) ?? [];
  if (!words) list.replaceChildren();
  $("none").hidden = !none;
  $("end").hidden = Boolean(none) || (Boolean(words) && !got);
  $("end").classList.toggle("blank", !words);
  if (none) {
    put($("none").firstElementChild,
      h("h2", `Nothing in here about “${words}”`),
      h("p", `It looked for the words${got.meaning ? " and for the meaning" : ""}${want.kind || want.source ? ", but only in part of what's here" : `, in ${count(state?.docs ?? 0, "document")}`}. Nothing came close enough to show.`),
      reading.length > 0 && h("p", `${reading.length === 1 ? `${reading[0].title} is` : `${count(reading.length, "source")} are`} still being read. If it turns up there, it'll appear here by itself.`),
      h("div.row", want.kind || want.source ? h("button.solid", { type: "button", onclick: () => { want.kind = want.source = ""; address(); run(false); } }, "Look everywhere") : h("a.solid", { href: to({ add: words }) }, "Write it down"), h("button.t", { type: "button", onclick: () => focus(true) }, "Try other words")));
  } else if (!words) {
    const s = state, on = s?.all ? new Set(s.sources.filter((x) => x.docs).map((x) => x.shelf)) : new Set([2]);
    put($("end"), h("p", s?.docs ? `${count(s.docs, "document")} on ${on.size > 1 ? "your shelves" : SHELVES[[...on][0]]}. Type any word you remember.` : s?.shut && !s.all ? "Recall went back to an older copy of itself. Someone who's signed in has to look it over before The house can be read here again." : "There's nothing in here yet."), s && !s.docs && !(s.shut && !s.all) && h("p", h("a.t", { href: "#add" }, "Put one thing in")));
  } else if (got) {
    const all = Object.values(got.kinds).reduce((a, b) => a + b, 0);
    put($("end"), h("p", all > rows.length ? `These are the best ${rows.length} of ${count(all, "document")}. Another word would narrow it down.` : reading.length ? "That's all of it so far. Something is still being read." : "That's all of it. Nothing dimmer is worth showing."),
      h("p.keys", [["↑", "↓"], "move", ["Enter"], "open", ["M"], "more places", ["/"], "back to the search"].map((k, i, all) => (Array.isArray(k) ? h("span", k.map((x) => h("kbd", x)), all[i + 1]) : null))));
  }
  clearTimeout(said);
  said = setTimeout(() => { $("live").textContent = !words || !got ? "" : none ? "Nothing found" : count(rows.length, "result"); }, 900);
}
onState(() => { if (!want.q.trim()) foot(); });

// --- A row -------------------------------------------------------------------------------------------------------------

/** The same passage starting where its first lit word can be seen. */
function near({ text, marks }, room) {
  if ((marks[0]?.[1] ?? 0) <= room) return { text, marks };
  const space = text.lastIndexOf(" ", marks[0][0] - 24), from = space > marks[0][0] - 60 && space > 0 ? space + 1 : Math.max(0, marks[0][0] - 24);
  return { text: `… ${text.slice(from).toWellFormed()}`, marks: marks.map(([s, e]) => [s - from + 2, e - from + 2]) };
}

const short = (m) => { const { text, marks } = near(m, 60); return marked(text, marks); };

function passage(r, slot) {
  if (r.type !== "code") {
    const { text, marks } = near(r, (wide.matches ? [0, 190, 230, 150] : [0, 110, 100, 60])[slot]), last = r.trail.split(" › ").pop();
    const head = [r.title, last].find((t) => t && text.startsWith(`${t} `) && !marks.some(([s, e]) => s < t.length && e > t.length))?.length ?? 0;
    const part = (s, e) => marked(text.slice(s, e), marks.filter(([a]) => a >= s && a < e).map(([a, b]) => [a - s, b - s]));
    // The title stands beside it already, so it's said again only where it holds more of the words than what follows.
    const words = (some) => new Set(some.map(([s, e]) => text.slice(s, e).toLowerCase())).size, inside = marks.filter(([, e]) => e <= head);
    const again = head > 0 && !(text.startsWith(r.title) && words(inside) <= words(marks.slice(inside.length)));
    return [again && h("b", part(0, head)), part(head, text.length)];
  }
  // Code shows the lines that hold the words, then the ones after the first.
  let at = 0;
  const all = r.text.split("\n").map((line, i) => { const from = at; at += line.length + 1; return { line, n: r.loc + r.line + i, marks: r.marks.filter(([s, e]) => s >= from && e <= from + line.length).map(([s, e]) => [s - from, e - from]) }; });
  const some = all.filter((l) => l.line.trim()).sort((a, b) => Boolean(b.marks.length) - Boolean(a.marks.length) || a.n - b.n).slice(0, slot === 1 ? 4 : slot === 2 ? 3 : 2).sort((a, b) => a.n - b.n);
  const dent = Math.min(...some.map((l) => /^\s*/.exec(l.line)[0].length)), room = wide.matches ? 60 : 30;
  return some.map(({ line, n, marks }) => {
    const from = marks[0]?.[1] > room + dent ? marks[0][0] - 12 : dent;
    return h("span", h("i", String(n)), from > dent && "… ", marked(line.slice(from), marks.map(([s, e]) => [Math.max(0, s - from), e - from])));
  });
}

/** Which shelf it's on: its mark on a phone, and its name on a desk. Someone who isn't signed in sees one shelf, and needn't be told so each time. */
export const standing = (r) => state?.all !== false && h("span.on", { title: `${SHELVES[r.shelf]}. ${who(r.shelf)}.` }, mark(r.shelf), h("span.vh", `On ${SHELVES[r.shelf]}, `), h("span.lg", `${SHELVES[r.shelf]}. `));
/** The insides of a row. `slot` is how much room it has: 1 the first, 2 the next three, 3 the rest. */
export function row(r, slot, q, id) {
  const deep = (x) => x.at / Math.max(1, r.lines), day = r.by === "meaning";
  const more = r.more.length > 0 && h("div.more", { id, hidden: true }, r.more.map((m) => h("a", { href: to({ doc: `${r.doc}:${m.seq}`, q }) }, h("span.sub", spot({ ...m, type: r.type, title: r.title })), h("span", short(m)))));
  return [
    h("div.edge", r.outline && r.at >= 0 && edge(r.outline, [0, 26, 20, 11][slot], [...r.more.map((m) => ({ at: deep(m), day: m.by === "meaning" })), { at: deep(r), now: true, day }])),
    h("div.from", h("h3", { title: r.title.length > 40 && r.title }, h("a", { href: to({ doc: `${r.doc}:${r.seq}`, q }) }, r.title)), h("p", standing(r), two(where(r)))),
    h("div.pass", passage(r, slot)),
    h("div.why", h("span", why(r)), more && h("button.fold", { type: "button", "aria-expanded": "false", "aria-controls": id, "aria-label": `${count(r.more.length, "more place")} in ${r.title}`, onclick: (e) => fold(e.currentTarget) }, h("span", `${r.more.length} more`, h("span.pl", ` place${r.more.length > 1 ? "s" : ""}`)), chevron())),
    more,
  ];
}
const lit = (r, slot) => `res band s${slot} ${r.by === "meaning" ? "lm " : ""}l${r.light} ${form(r.type)}`;

function fill(i) {
  const r = rows[i], slot = i === 0 ? 1 : i < 4 ? 2 : 3, q = want.q.trim(), key = JSON.stringify([slot, q, r.doc, r.seq, r.shelf, r.light, r.by, r.text, r.marks, r.more.length, r.changed]);
  const li = list.children[i] ?? list.appendChild(h("li"));
  if (li.key === key) return;
  li.key = key;
  li.className = lit(r, slot);
  put(li, row(r, slot, q, `more${i}`));
}
function fold(button) {
  const open = button.getAttribute("aria-expanded") !== "true";
  button.setAttribute("aria-expanded", String(open));
  $(button.getAttribute("aria-controls")).hidden = !open;
  choosing = true;
}

// --- Hands -------------------------------------------------------------------------------------------------------------

const address = () => { clearTimeout(later); stay({ q: want.q, kind: want.kind, source: want.source }); };
box.addEventListener("input", () => {
  // Browsers allow only so many changes of the address, so it follows when the typing rests.
  clearTimeout(later);
  later = setTimeout(address, 400);
  run(true);
});
$("ask-it").addEventListener("submit", (e) => {
  e.preventDefault();
  address();
  // Enter first finishes the last word, then opens the best.
  if (typed || !got) { run(false); if (!wide.matches) box.blur(); } else list.querySelector("h3 a")?.click();
});
$("clear").addEventListener("click", () => { box.value = ""; run(false); address(); box.focus(); });
list.addEventListener("focusin", () => { choosing = true; });
list.addEventListener("pointermove", (e) => { if (e.movementX || e.movementY) choosing = true; });
list.addEventListener("click", (e) => { if (e.target.closest("a")) address(); });
addEventListener("scroll", () => { if (scrollY > 8) choosing = true; }, { passive: true });

export function key(e) {
  const links = [...list.querySelectorAll("h3 a")], now = links.findIndex((a) => a.closest("li").contains(document.activeElement));
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const next = now + (e.key === "ArrowDown" ? 1 : -1);
    if (document.activeElement !== box && now < 0) return;
    e.preventDefault();
    if (next < 0) return focus();
    const a = links[Math.min(next, links.length - 1)];
    a?.focus({ preventScroll: true });
    a?.closest("li").scrollIntoView({ block: "nearest" });
  } else if (e.key === "m" && now >= 0) { const b = links[now].closest("li").querySelector(".fold"); if (b) fold(b); }
  else if (e.key === "Escape") { if (now >= 0) focus(); else if (box.value) $("clear").click(); }
}
