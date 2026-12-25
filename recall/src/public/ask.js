// Asking: every sentence stands beside the words it comes from, or it says that it isn't in here.

import { $, api, count, edge, form, h, marker, onReturn, put, state, stay, to, where, wrong } from "./core.js";
import { row } from "./find.js";
import { excerpt } from "./rank.js";

const box = $("a"), out = $("answer");
let asked = null, stop, waiting = false;

export function show(p) {
  if (p.ask && p.ask !== asked) { box.value = p.ask; return ask(p.ask); }
  if (!p.ask && asked === null) intro();
}
export const focus = () => box.focus({ preventScroll: true });
/** What was typed under Find is a start. */
export const prefill = (q) => { if (q && !asked) box.value = q; };

const line = (...inside) => h("p.foot.band.l3", { role: "status" }, inside);
const ready = () => state?.model !== false;
function intro() { put(out, ready() ? h("p.end", "Ask the way you'd ask someone who had read it all. The answer comes with the words it's taken from.") : line("There's no language model here to word an answer. You'll get the passages that come nearest.")); }

async function ask(q) {
  stop?.abort();
  const mine = (stop = new AbortController()), items = [], mk = marker(q), list = h("ol"), status = line("Looking"), nearest = h("div");
  asked = q; waiting = false;
  let passages = [];
  out.replaceChildren(list, status, nearest);
  const hear = (part) => {
    if (mine.signal.aborted) return;
    if (part.passages) {
      passages = part.passages;
      if (part.model) { status.replaceChildren(`Reading the ${count(passages.length, "passage")} that come nearest`); nearest.replaceChildren(near(passages, mk)); }
    } else if (part.waiting) status.replaceChildren("Waiting for its turn with the model");
    else if (part.item) { items.push(part.item); list.append(said(part.item, passages[part.item.passage], q)); nearest.replaceChildren(); }
    else if (part.end) done(part, items, passages, mk, status, nearest, q);
  };
  try { await api.ask(q, hear, mine.signal); } catch (error) {
    if (mine.signal.aborted) return;
    waiting = !error.said && !items.length;
    status.replaceChildren(waiting ? "Recall isn't answering. It'll ask again by itself." : "The answer stopped part way.");
    asked = null;
    wrong(error);
  }
}
onReturn(() => { if (waiting) ask(box.value.trim()); });

function done({ end, left }, items, passages, mk, status, nearest, q) {
  const kept = left > 0 && `${count(left, "paragraph")} in them ${left === 1 ? "gives" : "give"} orders to an AI, and ${left === 1 ? "was" : "were"} left out. `;
  const docs = new Set(items.map((i) => passages[i.passage].doc)).size;
  if (end === "answered") { status.replaceChildren(docs === 1 ? "All of it comes from this one place. " : `Everything above comes from these ${docs} places. `, kept || ""); return; }
  status.remove();
  const isnt = end === "none";
  put(nearest,
    h("div.isnt.band.l0", { role: "status" },
      h("h2", isnt ? "It isn't in here" : ready() ? "No answer came" : "The nearest passages"),
      h("p", isnt ? (passages.length ? "Nothing you've added answers that. These came nearest." : "Nothing you've added comes near that.") : ready() ? "The model didn't answer. These are the passages it would have read." : "There's no language model here to word an answer, so read them yourself.", " ", kept),
      h("div.row", isnt ? h("a.t", { href: to({ add: `${q}\n` }) }, "Know the answer? Write it down") : ready() && h("button.t", { type: "button", onclick: () => ask(q) }, "Ask again"))),
    near(passages, mk));
}

function said({ say, quote, at }, p, q) {
  const strip = h("div.edge"), set = form(p.type), bare = (s) => (set === "mono" ? s : s.replace(/\*{1,3}|`+/g, ""));
  // A little of what stands before and after the quote, so it's read in its place.
  const line = p.text.lastIndexOf("\n", at[0]) + 1, s = Math.max(line, at[0] - 90), next = p.text.indexOf("\n", at[1]), e = Math.min(next < 0 ? p.text.length : next, at[1] + 60);
  const before = bare(p.text.slice(s, at[0])).replace(s > line ? /^\S*\s/ : /^[#>|\s-]+/, s > line ? "… " : "");
  // The outline isn't part of the answer, so it's asked for and fills in.
  api.doc(p.doc, p.seq, 1).then((d) => strip.replaceChildren(edge(d.outline, 22, [{ at: (d.text[0]?.at ?? 0) / Math.max(1, d.lines), now: true }])), () => {});
  return h("li.ans.band.l4", h(`p.say${say ? "" : `.own.${set}`}`, say || `“${bare(quote)}”`), strip,
    h("div.src", h("a", { href: to({ doc: `${p.doc}:${p.seq}`, q }) }, h("b", p.title), h("span", where(p)[0])), h(`blockquote.quote.${set}`, before, h("mark", bare(quote)), bare(p.text.slice(at[1], e)), e === at[1] + 60 && " …")));
}

function near(passages, mk) {
  const docs = new Set();
  return h("ol", passages.filter((p) => !docs.has(p.doc) && docs.add(p.doc)).slice(0, 4).map((p) => {
    const r = mk.read(p), one = { ...p, ...r, ...excerpt(p.text, r.hits, p.type === "code", 240), more: [], light: 0, by: r.found.length ? "words" : "meaning" };
    return h("li", { class: `res band l0 s3 ${form(p.type)}` }, row(one, 3, mk.query.text));
  }));
}

$("ask-form").addEventListener("submit", (e) => { e.preventDefault(); send(); });
box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
function send() {
  const q = box.value.replace(/\s+/g, " ").trim();
  if (!q) return;
  stay({ ask: q });
  ask(q);
}
export const key = () => {};
