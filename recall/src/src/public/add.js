// Adding: one box that says what it makes of what it's given, and files from anywhere on the page. The shelf it goes on is
// the last thing that's asked, and the answer is what puts it there.

import { $, FOR, HOUSE, SHELVES, api, count, draft, go, h, here, last, mark, onState, resend, state, tell, to, touch, uuid, who, wrong } from "./core.js";

const box = $("paste"), what = $("what"), rows = $("rows");
let asNote = false, sending = false, given = "", looked = "note", name = "", on = null;
let picked = []; // files that wait for their shelf
const added = []; // the latest first: { name, words, link, id, source, done }

box.value = draft.get("add"); given = draft.get("add for");

const EXAMPLES = ["The stopcock is behind the washing machine, quarter turn to the right.", "Spare boathouse key: with Ruth at number 9, green tag.", "Van tyres 2.9 bar front, 3.4 back. Low sidelights are W5W."];

export function show(p) {
  // From a shelf's own "Write one".
  on = p.on === undefined ? null : Number(p.on);
  // What comes from "Write it down" is a note, whatever it looks like.
  if (p.add && p.add !== given) {
    // What's written there already isn't lost to it.
    box.value = [box.value.trimEnd(), p.add].filter(Boolean).join("\n\n"); looked = guess(box.value); asNote = !/^https?:/i.test(p.add);
    draft.set("add for", (given = p.add));
  }
  draw();
}
export const focus = () => box.focus({ preventScroll: true });

/** The same reading of an address as the server's: a repository, a page, or neither. */
export function guess(text) {
  text = text.trim();
  if (!text || /\s/.test(text) || text.length > 4000) return "note";
  if (/^[\w-]{1,39}\/[\w.-]{1,100}$/.test(text) && !/^[^/]*\.[a-z]+\//i.test(text)) return "repo";
  if (/^[\w-]+(\.[\w-]+)+(?:[/:?#]|$)/.test(text) && /\.[a-z]{2,}(?:[/:?#]|$)/i.test(text)) text = `https://${text}`;
  if (!/^https?:\/\/[^/]/i.test(text)) return "note";
  const m = /^https?:\/\/(?:www\.)?github\.com\/([^/?#]+)\/[^/?#]+\/?(?:[?#]|$|tree\/)/i.exec(text);
  return m && !/^(orgs|topics|features|settings|marketplace|sponsors|about|search|login)$/.test(m[1]) ? "repo" : "page";
}

const kinds = {
  note: ["A note", "Its first line is its name. You can find it as soon as it's on a shelf."],
  page: ["A web page", "Its text is kept here, and Recall looks every day whether it has changed."],
  repo: ["A public repository", "Its docs and code. You can find each file as soon as it's read, and it's looked at again every day."],
};
/** The shelves as buttons: which one it goes on is also what puts it there. The last one chosen stands out. Someone who isn't signed in has The house. */
function shelves(put) {
  const some = state?.all === false ? [HOUSE] : [0, 1, 2], first = on ?? (some.length < 2 ? HOUSE : last.shelf);
  return h("div.shelves", { role: "group", "aria-label": "Which shelf" }, some.map((shelf) => h(`button.shelf${shelf === first ? ".first" : ""}`, { type: "button", onclick: () => { last.shelf = shelf; put(shelf); } }, mark(shelf), h("span", h("b", SHELVES[shelf]), h("small", `${who(shelf)}.`), h("small", `${FOR[shelf]}.`)))));
}
const firstShelf = () => what.querySelector(".shelf.first") ?? what.querySelector(".shelf");
let drawn = "";
function draw() {
  const text = box.value, first = state?.all && !state.docs, looks = guess(text);
  draft.set("add", text);
  if (looks !== looked) { looked = looks; asNote = false; }
  const kind = picked.length ? "files" : asNote ? "note" : looks;
  $("add-title").textContent = first ? "Put one thing in" : "Add something";
  $("wipe").hidden = !text;
  if (!text.trim()) asNote = false;
  what.hidden = !text.trim() && !picked.length;
  const key = JSON.stringify([kind, looks, picked.length, picked[0]?.name, state?.all, state?.locked, on, last.shelf]);
  if (drawn !== key) {
    drawn = key;
    const [title, words] = kinds[kind] ?? [picked.length === 1 ? picked[0].name : count(picked.length, "file"), `What's in ${picked.length === 1 ? "it" : "them"} is read here, and goes nowhere else.`];
    what.firstElementChild.replaceChildren(h("h2", title), h("p", words), h("p.ask", state?.all === false ? "It goes on the shelf for everyone at home." : "Which shelf does it go on?"), shelves(kind === "files" ? upload : send), h("div.row",
      kind === "files" ? h("button.t", { type: "button", onclick: () => { picked = []; draw(); } }, "Never mind")
        : looks !== "note" && h("button.t", { type: "button", onclick: () => { asNote = !asNote; draw(); } }, kind === "note" ? `Read it as ${looks === "repo" ? "a repository" : "a page"} instead` : "Keep these words as a note instead")));
  }
  $("eg").hidden = !first || Boolean(text) || added.length > 0 || picked.length > 0;
  $("lately").hidden = !added.length;
}
onState(draw);

async function send(shelf) {
  const text = box.value, kind = asNote ? "note" : guess(text), where = `on ${SHELVES[shelf]}`;
  if (sending || !text.trim()) return;
  sending = true;
  const first = !state?.docs;
  // One name for this note however often it's sent, so it's never kept twice.
  if (!draft.get("add key")) draft.set("add key", uuid());
  name ||= draft.get("add key") || uuid();
  try {
    const { id, title, had } = kind === "note" ? await api.note(text, 0, { key: name, shelf }) : await api.add(text.trim(), shelf);
    name = ""; draft.set("add key", "");
    box.value = ""; asNote = false; draft.set("add for", (given = ""));
    list({ name: title, words: kind === "note" ? `A note ${where}. You can find it already.` : had ? `It was ${where} already, so it's being looked at again.` : `Being read, ${where}.`, link: kind === "note" ? { doc: id } : { docs: id }, source: kind === "note" ? 0 : id, done: kind === "note" });
    await touch();
    if (!("add" in here())) return void (kind === "note" && tell(`Your note is ${where}.`)); // they've gone somewhere else meanwhile
    if (first && kind === "note") { tell(`It's ${where}. Type any word of it.`); go({ q: "" }); } else go(kind === "note" ? { doc: id } : { docs: id });
  } catch (error) {
    if (!error.said) resend("add", () => { if (box.value === text) send(shelf); });
    wrong(error);
  } finally { sending = false; draw(); }
}
box.addEventListener("input", draw);
box.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey || (guess(box.value) !== "note" && !asNote))) { e.preventDefault(); const to_ = firstShelf(); if (to_?.classList.contains("first")) to_.click(); else to_?.focus(); } });
// What's written next is another note, also where the first may have arrived without a word back.
$("wipe").onclick = () => { box.value = name = ""; draft.set("add key", ""); draw(); focus(); };
$("eg").firstElementChild.append(...EXAMPLES.map((text) => h("button", { type: "button", onclick: () => { box.value = text; draw(); focus(); } }, text)));

// --- Files ---------------------------------------------------------------------------------------------------------------

function list(it) {
  added.unshift(it);
  it.row = h("li");
  rows.prepend(it.row);
  while (added.length > 60) added.pop().row.remove();
  line(it);
  return it;
}
function line(it, words = it.words) {
  it.words = words;
  const text = [h("b", it.name), h("span.sub", words)];
  it.row.replaceChildren(it.link ? h("a", { href: to(it.link) }, text) : h("div", text));
}

/** Files from anywhere: they wait for a shelf, unless they were let go on one. */
export function files(all, shelf) {
  const some = [...all];
  if (!some.length) return;
  if (!("add" in here())) go({ add: true });
  picked = some;
  if (shelf !== undefined) return upload(shelf);
  draw();
  firstShelf()?.focus({ preventScroll: true });
}
async function upload(shelf) {
  const some = picked;
  picked = [];
  const waiting = some.map((file) => [file, list({ name: file.name, words: "Waiting", file: true })]);
  draw();
  const one = some.length === 1;
  // Two at a time: a big one doesn't hold up the rest, and the server isn't swamped.
  const run = async () => {
    for (let next; (next = waiting.shift()); ) {
      const [file, it] = next;
      try {
        // Asked first, since sending one the browser can't open looks just like a server that's away.
        if (!(await file.slice?.(0, 1).arrayBuffer().catch(() => null))) throw Object.assign(new Error("Your browser couldn't open this one, so it isn't in."), { said: true });
        if (file.size > 256 * 2 ** 20) throw Object.assign(new Error("It's bigger than 256 MB, which is more than Recall takes."), { said: true });
        let last = 0;
        const { id, title, had } = await api.file(file, shelf, (part) => { const now = Date.now(); if (now - last > 200 || part === 1) { last = now; line(it, part < 1 ? `Sending, ${Math.floor(part * 100)}%` : "Sent. Now it's being read."); } });
        Object.assign(it, { id, name: title, link: { doc: id }, done: had });
        line(it, had ? `It was on ${SHELVES[shelf]} already.` : `Being read, on ${SHELVES[shelf]}.`);
        await touch();
        if (one && "add" in here() && !box.value.trim()) go({ doc: id });
      } catch (error) { it.done = true; line(it, error.said ? error.message : "Recall didn't answer, so this one isn't in. Add it again."); if (!error.said) wrong(error); }
    }
  };
  await Promise.all([run(), run()]);
}
/** Every file in what was dropped, whatever folder it's in, but not what's hidden there. One that can't be opened comes back as it is. */
async function within(entries) {
  const all = [];
  for (const entry of entries) {
    try {
      if (entry.isFile) { all.push(await new Promise((ok, no) => entry.file(ok, no))); continue; }
      const reader = entry.createReader(), inside = [];
      // It gives them a hundred at a time, and none when that was all.
      for (let some; (some = await new Promise((ok, no) => reader.readEntries(ok, no))).length; ) inside.push(...some);
      all.push(...(await within(inside.filter(({ name }) => !/^\.|^(?:thumbs\.db|desktop\.ini)$/i.test(name)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })))));
    } catch { all.push(entry); }
  }
  return all;
}
/** What became of what was added, while its rows are looked at. */
onState(async (s) => {
  const open = added.filter((a) => a.link && !a.done);
  for (const it of open.filter((a) => a.source)) {
    const src = s.sources.find((x) => x.id === it.source);
    if (!src || src.state === "waiting" || src.state === "reading") continue;
    it.done = true; it.name = src.title;
    line(it, src.problem || `Read, ${count(src.docs, "document")}, on ${SHELVES[src.shelf]}. You can find it already.`);
  }
  const mine = open.filter((a) => a.id);
  if (!mine.length) return;
  try {
    const { docs } = await api.these(mine.map((a) => a.id));
    for (const it of mine) {
      const d = docs.find((x) => x.id === it.id);
      if (!d || /waiting|reading/.test(d.state)) continue;
      it.done = true; it.name = d.title;
      line(it, d.state === "failed" ? d.problem : d.note || `Read, and on ${SHELVES[s.sources.find((x) => x.id === d.source)?.shelf ?? HOUSE]}. You can find it already.`);
    }
  } catch { /* it's asked again with the next state */ }
});

for (const b of document.querySelectorAll(".pick")) b.onclick = () => $("pick").click();
$("pick").onchange = (e) => { files(e.target.files); e.target.value = ""; };
// Some programs copy words with a picture of them; then it's the words that are meant.
box.addEventListener("paste", (e) => { if (e.clipboardData.files.length && !e.clipboardData.getData("text/plain").trim()) { e.preventDefault(); files(e.clipboardData.files); } });

let over = 0, ours = false; // a link dragged within the page isn't something to add
addEventListener("dragstart", () => { ours = true; });
addEventListener("dragend", () => { ours = false; });
const holds = (e) => !ours && [...e.dataTransfer?.types ?? []].some((t) => t === "Files" || t === "text/uri-list");
/** What's dragged over the page can be let go on a shelf, and then there's nothing left to ask. */
const zones = () => (state?.all === false ? [HOUSE] : [0, 1, 2]), under = (e) => zones()[Math.min(zones().length - 1, Math.max(0, Math.floor((e.clientY / innerHeight) * zones().length)))];
function cover(yes) {
  const drop = $("drop");
  if (yes && drop.hidden) drop.replaceChildren(...zones().map((shelf) => h("div.band.l2", h("p.big", mark(shelf), SHELVES[shelf]), h("p", who(shelf)))));
  drop.hidden = !yes;
  if (!yes) over = 0;
}
addEventListener("dragenter", (e) => { if (holds(e)) { over++; cover(true); } });
addEventListener("dragleave", (e) => { if (holds(e) && --over <= 0) cover(false); });
addEventListener("dragover", (e) => { if (!holds(e)) return; e.preventDefault(); [...$("drop").children].forEach((zone, i) => { zone.className = `band ${zones()[i] === under(e) ? "l4" : "l2"}`; }); });
addEventListener("drop", (e) => {
  if (!holds(e)) return;
  e.preventDefault();
  cover(false);
  const shelf = under(e);
  last.shelf = shelf;
  // They have to be taken now: once this is over, the browser gives nothing more.
  const entries = [...e.dataTransfer.items].map((item) => (item.kind === "file" ? item.webkitGetAsEntry?.() : null)).filter(Boolean);
  if (entries.some((entry) => entry.isDirectory)) {
    go({ add: true });
    return within(entries).then((all) => (all.length ? files(all, shelf) : tell("There's no file in that folder.")));
  }
  if (e.dataTransfer.files.length) return files(e.dataTransfer.files, shelf);
  box.value = e.dataTransfer.getData("text/uri-list").split("\n")[0].trim(); asNote = false;
  go({ add: true });
  return send(shelf);
});
export const key = () => {};
