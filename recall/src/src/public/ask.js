// Asking: the library's own sentences that answer it, each in its place, or it says that it isn't in here.

import { $, api, count, edge, form, h, marker, onReturn, put, state, stay, to, two, where, wrong } from "./core.js";
import { row, standing } from "./find.js";
import { excerpt } from "./rank.js";

const box = $("a"), out = $("answer");
let asked = null, stop, waiting = false;

export function show(p) {
  if (p.ask && p.ask !== asked) { box.value = p.ask; return ask(p.ask); }
  if (!p.ask && asked === null) intro();
}
export const focus = () => box.focus({ preventScroll: true });
/** What was typed under Find is a start, which the first key replaces. */
export const prefill = (q) => { if (q && !asked && (!box.value || box.value === begun)) box.value = begun = q; };
let begun = "";
box.addEventListener("focus", () => { if (begun && box.value === begun) box.select(); });

const line = (...inside) => h("p.foot.band.l3", { role: "status" }, inside);
const ready = () => state?.model !== false;
function intro() { put(out, ready() ? h("p.end", "Ask the way you'd ask someone who had read it all. The answer is what's written in here, word for word.") : line("There's no language model here to pick out an answer. You'll get the passages that come nearest.")); }

async function ask(q) {
  stop?.abort();
  const mine = (stop = new AbortController()), items = [], mk = marker(q), list = h("ol"), status = line("Looking"), nearest = h("div");
  asked = q; waiting = false;
  let passages = [], late;
  const reading = () => { clearTimeout(late); status.replaceChildren(`Reading the ${count(passages.length, "passage")} that come nearest`); };
  mine.signal.addEventListener("abort", () => clearTimeout(late));
  out.replaceChildren(list, status, nearest);
  const hear = (part) => {
    if (mine.signal.aborted) return;
    if (part.passages) {
      passages = part.passages;
      if (part.model) {
        reading(); nearest.replaceChildren(near(passages, mk));
        // Behind someone else's chat it's as silent as while it reads.
        late = setTimeout(() => status.replaceChildren("No word from the model yet. It may still be reading, or waiting its turn behind another chat."), 5000);
      }
    } else if (part.waiting) { clearTimeout(late); status.replaceChildren("Waiting for its turn with the model"); }
    else if (part.item) { reading(); items.push(part.item); list.append(said(part.item, passages[part.item.passage], q)); nearest.replaceChildren(); }
    else if (part.end) { clearTimeout(late); done(part, items, passages, mk, status, nearest, q); }
  };
  try { await api.ask(q, hear, mine.signal); } catch (error) {
    clearTimeout(late);
    if (mine.signal.aborted) return;
    waiting = !error.said && !items.length;
    status.replaceChildren(waiting ? "Recall isn't answering. It'll ask again by itself." : "The answer stopped part way.");
    asked = null;
    wrong(error);
  }
}
onReturn(() => { if (waiting) ask(box.value.trim()); });

function done({ end, left, dropped }, items, passages, mk, status, nearest, q) {
  const kept = left > 0 && `${count(left, "paragraph")} in them ${left === 1 ? "gives" : "give"} orders to an AI, and ${left === 1 ? "was" : "were"} left out. `;
  const docs = new Set(items.map((i) => passages[i.passage].doc)).size;
  if (end === "answered") { status.replaceChildren(docs === 1 ? "All of it comes from this one place. " : `Everything above comes from these ${docs} places. `, kept || ""); return; }
  status.remove();
  const isnt = end === "none";
  put(nearest,
    h("div.isnt.band.l0", { role: "status" },
      h("h2", isnt ? "It isn't in here" : ready() ? "No answer came" : "The nearest passages"),
      h("p", isnt ? (passages.length ? "Nothing you've added answers that. These came nearest." : "Nothing you've added comes near that.") : ready() ? (dropped ? "What the model picked isn't written in here, or is about something else, so it isn't shown. These are the passages it read." : "The model didn't answer. These are the passages it would have read.") : "There's no language model here to pick out an answer, so read them yourself.", " ", kept),
      h("div.row", isnt ? h("a.t", { href: to({ add: `${q}\n` }) }, "Know the answer? Write it down") : ready() && h("button.t", { type: "button", onclick: () => ask(q) }, "Ask again"))),
    near(passages, mk));
}

/** The sentence with what it hangs on, lit, and what stands around it, dimmer, so it's read in its place. */
const said = ({ lead, under, before, quote, after }, p, q) => h("li.ans.band.l4",
  h(`p.say.${form(p.type)}`, lead && h("mark", lead.startsWith(`${p.title}\n`) ? lead.slice(p.title.length + 1) : lead), before && h("span", before), h("mark", quote), after && h("span", after)),
  h("div.edge", edge(p.outline, 22, [{ at: p.at / Math.max(1, p.lines), now: true }])),
  h("p.at", under.split(" › ").filter((head, i) => i || head !== p.title).join(" › ")),
  h("div.src", h("a", { href: to({ doc: `${p.doc}:${p.seq}`, q }) }, h("b", p.title), h("span", standing(p), two(where(p))))));

function near(passages, mk) {
  const docs = new Set();
  return h("ol", passages.filter((p) => !docs.has(p.doc) && docs.add(p.doc)).slice(0, 4).map((p) => {
    const r = mk.read(p), one = { ...p, ...r, ...excerpt(p.text, r.hits, p.type, 240), more: [], light: 0, by: r.found.length ? "words" : "meaning" };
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
