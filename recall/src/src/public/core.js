// What every view uses: the API, the state of the library, the address bar, and the few things that are drawn everywhere.

import { eachWord, parse } from "./words.js";
import { join, matcher, read, whole } from "./rank.js";

const { default: live } = await import(new URLSearchParams(location.search).get("source") === "sample" ? "./sample.js" : "./live.js");
export const api = live;
export const $ = (id) => document.getElementById(id);
export const wide = matchMedia("(min-width: 1080px)");
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

// --- Drawing ---------------------------------------------------------------------------------------------------------

/** h("p.sub", { onclick }, "text", other): an element. Strings go in as text and never as HTML. */
export function h(name, ...inside) {
  const [tag, ...classes] = name.split(".");
  const el = document.createElement(tag || "div");
  if (classes.length) el.className = classes.join(" ");
  for (const it of inside.flat(9)) {
    if (it == null || it === false) continue;
    if (typeof it !== "object" || it instanceof Node) { el.append(it); continue; }
    for (const [k, v] of Object.entries(it)) {
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v != null && v !== false) el.setAttribute(k, v === true ? "" : v);
    }
  }
  return el;
}
/** Puts other things in an element. */
export const put = (el, ...inside) => el.replaceChildren(...h("div", inside).childNodes);
const svg = (name, attrs, ...inside) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  el.append(...inside);
  return el;
};
export const chevron = (turn = "") => svg("svg", { viewBox: "0 0 12 12", "aria-hidden": "true", class: turn }, svg("path", { d: "M1.5 3.8L6 8.3l4.5-4.5", fill: "none", stroke: "currentColor", "stroke-width": 1.8 }));

/** A link that leaves, or nothing where the address isn't one of the web. */
export const away = (name, href, ...inside) => (/^https?:\/\//i.test(href) ? h(name, { href, target: "_blank", rel: "noopener noreferrer" }, inside) : null);

/** Text with marks in it, as nodes. */
export function marked(text, marks) {
  const out = [];
  let at = 0;
  for (const [s, e] of marks) { if (s > at) out.push(text.slice(at, s)); out.push(h("mark", text.slice(s, e))); at = e; }
  out.push(text.slice(at));
  return out;
}

/** The edge of a document: its own outline from first line to last, lit where the passages lie. `spots` are { at: 0 to 1, now, day }. */
export function edge(outline, rows, spots) {
  const s = svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" });
  const n = outline.length, shown = Math.min(n, rows), room = Math.max(1, shown, rows / 2); // a short one is drawn short
  const line = (cls, y, to = 100, from = 0) => s.append(svg("line", { class: cls, x1: from, x2: to, y1: y.toFixed(1), y2: y.toFixed(1) }));
  for (let i = 0; i < shown; i++) {
    const c = outline[Math.floor((i * n) / shown)];
    if (c !== " ") line(c === "h" ? "h" : "", ((i + 0.5) * 100) / room, c === "h" ? 62 : 14 + Number(c) * 9.4);
  }
  for (const spot of spots) {
    const y = Math.min(98, 2 + (spot.at * 96 * (shown || 1)) / room);
    line(`${spot.day ? "d" : "m"}${spot.now ? " now" : ""}`, y);
    if (spot.now) line("pt", y, 150, 100);
  }
  return s;
}

/** A button that asks once more before it acts. */
export function sure(name, words, again, act) {
  let timer;
  const calmDown = () => { clearTimeout(timer); b.dataset.sure = ""; b.textContent = words; };
  const b = h(name, { type: "button", onblur: calmDown, onclick: () => { if (b.dataset.sure) { calmDown(); act(); return; } b.dataset.sure = 1; b.textContent = again; timer = setTimeout(calmDown, 6000); } }, words);
  return b;
}

// --- Words -----------------------------------------------------------------------------------------------------------

export const count = (n, one, many = one + "s") => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const date = (ms, more) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }), ...more });
/** 20 minutes ago, yesterday, on Sunday, on 14 November. */
export function when(ms) {
  const minutes = (Date.now() - ms) / 6e4, days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5);
  if (minutes < 1.5) return "just now";
  if (minutes < 60) return `${Math.round(minutes)} minutes ago`;
  if (days < 1) return minutes < 90 ? "an hour ago" : `${Math.round(minutes / 60)} hours ago`;
  if (days < 7) return days === 1 ? "yesterday" : `on ${new Date(ms).toLocaleDateString("en-GB", { weekday: "long" })}`;
  return `on ${date(ms)}`;
}
export const host = (url) => { try { return new URL(url).host; } catch { return url; } };

/** Where a passage is from: short for a phone, long for a desk. */
export function where(r) {
  const line = r.loc + (r.type === "code" ? r.line ?? 0 : 0);
  const what = { pdf: "PDF", word: "Word file", code: "Code" }[r.type] ?? { notes: "Note", files: "File", repo: "Docs", page: "Web page" }[r.kind];
  const spot = r.type === "pdf" ? `, page ${line}` : r.type === "code" ? `, line ${line}` : "";
  return [what + spot, r.kind === "repo" ? `${r.key}${spot}` : r.kind === "page" ? `${what}, ${host(r.url || r.link || "") || "saved"}` : `${what}${spot || `, ${date(r.changed)}`}`];
}
export const two = ([short, long]) => (short === long ? short : [h("span.sm", short), h("span.lg", long)]);
/** How a passage is set tells what it came from before its label does. */
export const form = (type) => (type === "code" ? "mono" : /pdf|html|word|text/.test(type) ? "serif" : "sans");
/** The last heading a passage stands under, unless it's only the title again. */
export const under = (r) => { const last = r.trail.split(" › ").pop(); return last === r.title ? "" : last; };
export const spot = (r) => (r.type === "pdf" ? `Page ${r.loc}` : r.type === "code" ? `Line ${r.loc}` : under(r) || `Line ${r.loc}`);

/** Why a passage is here, in words. */
export function why(r) {
  const n = r.found.length, quoted = (words) => words.slice(0, 3).map((w) => `“${w}”`).join(", ");
  if (r.by === "meaning") return !n ? "Same meaning, other words" : r.marks?.length ? `Close in meaning, with ${quoted(r.found)}` : "Close in meaning";
  if (r.missing.length) return n > r.missing.length && r.missing.length < 3 ? `Without ${quoted(r.missing)}` : `Only ${quoted(r.found)}`;
  if (r.how === "heading") return n < 2 ? "In the title or a heading" : "Partly in the title or a heading";
  if (n < 2) { const times = r.marks?.length ?? 1; return `${quoted(r.found)}, ${times < 2 ? "once" : times === 2 ? "twice" : `${times} times`} here`; }
  return `${n === 2 ? "Both" : `All ${n}`} words ${{ together: "together", sentence: "in one sentence" }[r.how] ?? "in one passage"}`;
}

/**
 * Marks for a query in any text: the same words the search would find. `instead` are the words it used for ones it
 * didn't have; `half` says that the last word was only the beginning of one.
 */
export function marker(q, instead = [], half = false) {
  const query = parse(q, half);
  for (const [typed, near] of instead) for (const t of query.terms) if (t.w === typed) t.alts = [near];
  const match = matcher(query);
  return {
    query, match,
    /** `strict` where the joined words of the query stand whole somewhere near: their parts alone are then somebody else's. */
    marks(text, strict = false) {
      const hits = [];
      if (query.terms.length) eachWord(text, (w, s, e) => { const m = match(w); if (m) hits.push({ t: m[0], s, e }); });
      const own = whole(query, hits), parts = strict && new Set(query.terms.flatMap((t) => t.parts));
      return join(parts ? own.filter((h) => !parts.has(h.t) || own.some((w) => query.terms[w.t].parts.includes(h.t) && w.s <= h.s && h.e <= w.e)) : own);
    },
    /** Does a joined word of the query stand whole in a text? */
    joined(text) { let yes = false; if (query.terms.some((t) => t.parts.length)) eachWord(text, (w) => { const m = match(w); if (m && query.terms[m[0]].parts.length) yes = true; }); return yes; },
    read: (piece) => read(piece, query, match),
  };
}

/** A name nobody else has. crypto.randomUUID is only there over https. */
export const uuid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
/** Words written and not yet sent, kept over a reload of this tab. */
export const draft = {
  get(name) { try { return sessionStorage.getItem(name) ?? ""; } catch { return ""; } },
  set(name, text) { try { if (text) sessionStorage.setItem(name, text); else sessionStorage.removeItem(name); } catch { /* a browser that keeps nothing */ } },
};

// --- The address -----------------------------------------------------------------------------------------------------

export const here = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
export const to = (params) => "#" + Object.entries(params).filter(([, v]) => v !== "" && v != null).map(([k, v]) => (v === true ? k : `${k}=${encodeURIComponent(String(v).toWellFormed()).replace(/%3A/g, ":").replace(/%20/g, "+")}`)).join("&");
export const go = (params) => { location.hash = to(params); };
/** Changes where this is without a new step in the history. */
export const stay = (params) => history.replaceState(history.state, "", to(params));

// --- The library's state -----------------------------------------------------------------------------------------------

export let state = null;
const listeners = new Set(), returned = new Set();
export const onState = (fn) => { listeners.add(fn); if (state) fn(state); };
/** Called when the server answers again after it didn't. */
export const onReturn = (fn) => returned.add(fn);
export const busy = (s) => s.sources.some((x) => x.waiting || x.state === "waiting" || x.state === "reading");

/** The view this one was reached from, and the words the last search used instead of ones it didn't have. */
export const past = { came: null, instead: [], changed: 0 };
/** Something was added, changed or removed here, so what's on screen may be out of date. */
export const touch = () => { past.changed++; return poke(); };

let timer, turn = 0, lost = false;
export async function poke() {
  clearTimeout(timer);
  const mine = ++turn;
  try {
    const s = await api.state();
    if (mine !== turn) return;
    state = s;
    if (lost) { lost = false; tell(""); for (const fn of returned) fn(); }
    for (const fn of listeners) fn(s);
  } catch { if (mine !== turn) return; gone(); }
  clearTimeout(timer);
  timer = setTimeout(poke, lost ? 2500 : busy(state) || (state.unlearned && state.learning) ? 1500 : 30_000);
}
function gone() { if (!lost) { lost = true; waiting(); } }
const waiting = () => tell(unsent.size ? "Recall isn't answering. What you wrote is kept here, and is sent when it's back." : "Recall isn't answering. It'll carry on by itself.", 0);

/** What was written while the server was away, and how to send it: that happens by itself when it's back. */
const unsent = new Map();
export function resend(name, send) { if (send) unsent.set(name, send); else unsent.delete(name); if (lost) waiting(); }
onReturn(() => { for (const [name, send] of [...unsent]) { unsent.delete(name); send(); } });

let quiet;
/** One quiet line at the foot. `ms` 0 keeps it. */
export function tell(text, ms = 5000) {
  clearTimeout(quiet);
  $("word").textContent = text;
  $("word").hidden = !text;
  if (text && ms) quiet = setTimeout(() => tell(""), ms);
}
/** What went wrong: the server's own sentence, or that it's away. */
export function wrong(error) {
  if (error.name === "AbortError") return;
  if (error.said) tell(error.message, 8000);
  else { gone(); clearTimeout(timer); timer = setTimeout(poke, 1500); }
}
