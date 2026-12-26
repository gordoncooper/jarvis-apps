// Adding: one box that says what it makes of what it's given, and files from anywhere on the page.

import { $, api, count, draft, go, h, here, onState, resend, state, tell, to, touch, uuid, wrong } from "./core.js";

const box = $("paste"), what = $("what"), rows = $("rows");
let asNote = false, sending = false, given = "", looked = "note", name = "";
const added = []; // the latest first: { name, words, link, id, source, done }

box.value = draft.get("add"); given = draft.get("add for");

const EXAMPLES = ["The stopcock is behind the washing machine, quarter turn to the right.", "Spare boathouse key: with Ruth at number 9, green tag.", "Van tyres 2.9 bar front, 3.4 back. Low sidelights are W5W."];

export function show(p) {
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
  note: ["A note", "Its first line is its name. You can find it as soon as you keep it.", "Keep this note"],
  page: ["A web page", "Its text is kept here, and Recall looks every day whether it has changed. Your other apps can read it until you switch that off.", "Read this page"],
  repo: ["A public repository", "Its docs and code. You can find each file as soon as it's read, and it's looked at again every day. Your other apps can read it until you switch that off.", "Read this repository"],
};
function draw() {
  const text = box.value, first = state && !state.docs, looks = guess(text);
  draft.set("add", text);
  if (looks !== looked) { looked = looks; asNote = false; }
  const kind = asNote ? "note" : looks;
  $("add-title").textContent = first ? "Put one thing in" : "Add something";
  $("wipe").hidden = !text;
  if (!text.trim()) asNote = false;
  what.hidden = !text.trim();
  if (what.dataset.kind !== `${kind}${looks}`) {
    what.dataset.kind = `${kind}${looks}`;
    const [title, words, button] = kinds[kind];
    what.firstElementChild.replaceChildren(h("h2", title), h("p", words), h("div.row", h("button.solid", { type: "button", onclick: send }, button),
      looks !== "note" && h("button.t", { type: "button", onclick: () => { asNote = !asNote; draw(); } }, kind === "note" ? `Read it as ${looks === "repo" ? "a repository" : "a page"} instead` : "Keep these words as a note instead")));
  }
  $("eg").hidden = !first || Boolean(text) || added.length > 0;
  $("lately").hidden = !added.length;
}
onState(draw);

async function send() {
  const text = box.value, kind = asNote ? "note" : guess(text);
  if (sending || !text.trim()) return;
  sending = true;
  const first = !state?.docs;
  // One name for this note however often it's sent, so it's never kept twice.
  if (!draft.get("add key")) draft.set("add key", uuid());
  name ||= draft.get("add key") || uuid();
  try {
    const { id, title, had } = kind === "note" ? await api.note(text, 0, { key: name }) : await api.add(text.trim());
    name = ""; draft.set("add key", "");
    box.value = ""; asNote = false; draft.set("add for", (given = ""));
    list({ name: title, words: kind === "note" ? "A note. You can find it already." : had ? "It was in here already, so it's being looked at again." : "Being read.", link: kind === "note" ? { doc: id } : { docs: id }, source: kind === "note" ? 0 : id, done: kind === "note" });
    await touch();
    if (!("add" in here())) return void (kind === "note" && tell("Your note is in.")); // they've gone somewhere else meanwhile
    if (first && kind === "note") { tell("It's in. Type any word of it."); go({ q: "" }); } else go(kind === "note" ? { doc: id } : { docs: id });
  } catch (error) {
    if (!error.said) resend("add", () => { if (box.value === text) send(); });
    wrong(error);
  } finally { sending = false; draw(); }
}
box.addEventListener("input", draw);
box.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey || (guess(box.value) !== "note" && !asNote))) { e.preventDefault(); send(); } });
$("wipe").onclick = () => { box.value = ""; draw(); focus(); };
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

export async function files(all) {
  const some = [...all];
  if (!some.length) return;
  if (!("add" in here())) go({ add: true });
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
        const { id, title, had } = await api.file(file, (part) => { const now = Date.now(); if (now - last > 200 || part === 1) { last = now; line(it, part < 1 ? `Sending, ${Math.floor(part * 100)}%` : "Sent. Now it's being read."); } });
        Object.assign(it, { id, name: title, link: { doc: id }, done: had });
        line(it, had ? "It was in here already." : "Being read.");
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
    line(it, src.problem || `Read, ${count(src.docs, "document")}. You can find it already.`);
  }
  const mine = open.filter((a) => a.id);
  if (!mine.length) return;
  try {
    const { docs } = await api.these(mine.map((a) => a.id));
    for (const it of mine) {
      const d = docs.find((x) => x.id === it.id);
      if (!d || /waiting|reading/.test(d.state)) continue;
      it.done = true; it.name = d.title;
      line(it, d.state === "failed" ? d.problem : d.note || "Read. You can find it already.");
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
const cover = (on) => { $("drop").hidden = !on; if (!on) over = 0; };
addEventListener("dragenter", (e) => { if (holds(e)) { over++; cover(true); } });
addEventListener("dragleave", (e) => { if (holds(e) && --over <= 0) cover(false); });
addEventListener("dragover", (e) => { if (holds(e)) e.preventDefault(); });
addEventListener("drop", (e) => {
  if (!holds(e)) return;
  e.preventDefault();
  cover(false);
  // They have to be taken now: once this is over, the browser gives nothing more.
  const entries = [...e.dataTransfer.items].map((item) => (item.kind === "file" ? item.webkitGetAsEntry?.() : null)).filter(Boolean);
  if (entries.some((entry) => entry.isDirectory)) {
    go({ add: true });
    return within(entries).then((all) => (all.length ? files(all) : tell("There's no file in that folder.")));
  }
  if (e.dataTransfer.files.length) return files(e.dataTransfer.files);
  box.value = e.dataTransfer.getData("text/uri-list").split("\n")[0].trim(); asNote = false;
  go({ add: true });
  draw();
});
export const key = () => {};
