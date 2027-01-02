// Putting something in, and changing what's written: a note, an address, or files. The shelf stands beside Save, already chosen.

import { $, HOUSE, MARKS, SHELVES, api, count, draft, focus, go, h, here, icon, leave, onReturn, onState, put, resend, sourceOf, state, stay, sure, tell, to, touch, uuid, who, wrong } from "./core.js";
import { editor } from "./labels.js";
import { HEAD, unreadable } from "./kinds.js";
import { moveTo } from "./things.js";

const view = $("v-write"), WAYS = { "": ["Note", "notes"], link: ["Web page", "page"], files: ["Files", "files"] };
let showing = 0, missed = false, picked = [], added = []; // files that wait to be put in, and what became of those that were: { name, words, id }

/** The shelf, as any other choice is made: each says who reads it, and the one that's chosen stands there by its name. Whoever isn't signed in has The house. */
function shelves(on) {
  if (!state.all) return h("span.shelf", icon(MARKS[HOUSE]), SHELVES[HOUSE]);
  const now = h("span"), said = () => put(now, icon(MARKS[list.value]), SHELVES[list.value]);
  // It's part of the address, so it's still chosen when they come back to it.
  const list = h("select", { id: "shelf", "aria-label": "Shelf", onchange: () => { said(); if ("add" in here()) { stay({ add: true, as: here().as, on: list.value }); keepShelf(here().as ?? ""); } } }, SHELVES.map((name, i) => h("option", { value: i, selected: i === on }, `${name} (${who(i).replace(/^./, (c) => c.toLowerCase())})`)));
  said();
  return h("label.shelf", now, icon("down"), list);
}
const chosen = () => Number($("shelf")?.value ?? HOUSE);
/** The one that's open, for something new: beside Save, or the shelf they're looking at, or else Mine. */
const open = () => { const p = here(); return "add" in p && $("shelf") ? chosen() : SHELVES[p.shelf] ? Number(p.shelf) : 0; };
const NAMES = { "": "add", link: "link", files: "files" }, begun = (as) => (as === "files" ? picked.length > 0 : draft.get(NAMES[as]).trim() !== "");
/** The shelf belongs to what's begun, and is kept with it. Only an empty form follows the one that's open. */
const keepShelf = (as, shelf = chosen()) => draft.set(`${NAMES[as]} shelf`, begun(as) ? String(shelf) : "");
const shelfOf = (as, on) => Number((begun(as) ? draft.get(`${NAMES[as]} shelf`) : SHELVES[on] && on) || 0);
/** The labels for what's being added, whichever way: they wait beside it till it's saved or given up. */
const labels = (next) => { if (next) draft.set("labels", next.length ? JSON.stringify(next) : ""); return JSON.parse(draft.get("labels") || "[]"); };
const labelled = () => h("div.under", editor(labels(), (name, on, all) => labels(all)));
/** Nothing is left of it here. */
const forget = (as) => { for (const more of ["", " shelf", " key", " for"]) draft.set(NAMES[as] + more, ""); labels([]); };
/** Something was written or chosen here and isn't saved. Signing out throws it away. */
export const unsaved = () => draft.any() || picked.length > 0 || added.some((it) => !it.id && !it.done);
export const discard = () => { draft.drop(); picked = []; };

let all = null;
onState((s) => {
  if (s.all && !all) draft.adopt();
  // Signed out, here or from another device: nothing that was begun or added is for whoever comes next.
  if (all && !s.all) {
    const had = unsaved(), at = document.body.dataset.view === "write";
    picked = []; added = [];
    put(view);
    if (at) { show(here(), () => {}); if (had) tell("This device was signed out. What you wrote comes back when you sign in again.", 9000); }
  }
  all = s.all;
});
const top = (cancel, on, save, words = "Cancel") => h("div.bar", h("button.plain", { type: "button", onclick: cancel }, words), h("div.end", on !== null && [state.all && h("span.sub.desk", "Save to"), shelves(on)], save));

export async function show(p, swap) {
  showing++; missed = false;
  if ("doc" in p) return edit(p.doc, swap);
  const as = p.as in WAYS ? p.as : "";
  // The words that were looked for in vain, say. What's written there already isn't lost to them.
  if (p.add && p.add !== draft.get("add for")) { draft.set("add", [draft.get("add").trimEnd(), p.add].filter(Boolean).join("\n\n")); draft.set("add for", p.add); }
  if (document.body.dataset.view !== "write" && !Object.keys(WAYS).some(begun)) labels([]);
  const on = shelfOf(as, p.on);
  const tabs = h("div.tabs", { role: "group", "aria-label": "What to add" }, Object.entries(WAYS).map(([k, [words, sign]]) => h("a", { href: to({ add: true, as: k, on: p.on }), "aria-current": k === as && "true", onclick: (e) => { e.preventDefault(); go({ add: true, as: k, on: chosen() }, true); } }, icon(sign), words)));
  ({ "": note, link, files: pick })[as](on, tabs);
  swap();
  focus(view.querySelector("textarea, input:not([type=file])"));
}
const cancel = () => leave({});
// A note that couldn't be fetched comes when the server is back.
onReturn(() => { if (missed && document.body.dataset.view === "write") show(here(), () => {}); });
/** What was sent leaves its form if they're still at it. If they left and came back, that's drawn again without it. */
const sent = (box, as, then) => { const p = here(); if ("add" in p && (p.as ?? "") === as) { if (box.isConnected) then(); else show(p, () => {}); } };

function note(on, tabs) {
  const box = h("textarea", { id: "note", "aria-label": "Note", placeholder: "Write your note here. Its first line is its title.", oninput: () => { draft.set("add", box.value); keepShelf(""); look(); } }), hint = h("div");
  const save = h("button.solid", { type: "button", title: "Ctrl+Enter", onclick: () => send(box, save, chosen()) }, "Save");
  const look = () => { save.disabled = !box.value.trim(); const url = /^\s*(https?:\/\/\S+)\s*$/i.exec(box.value)?.[1]; put(hint, url && h("p.hint", "That's an address. ", h("button.link", { type: "button", onclick: () => { draft.set("link", url); keepShelf("link"); forget(""); go({ add: true, as: "link", on: chosen() }, true); } }, "Add the web page itself"))); };
  box.value = draft.get("add");
  put(view, top(() => drop(box.value.trim(), () => { forget(""); cancel(); }), on, save), h("h1.vh", "Add"), tabs, hint, box, labelled());
  keys(save);
  look();
}
async function send(box, save, shelf) {
  if (save.disabled) return;
  save.disabled = box.readOnly = true;
  const text = box.value;
  // One name for this note however often it's sent, so it's never kept twice.
  if (!draft.get("add key")) draft.set("add key", uuid());
  try {
    const { id } = await api.note(text, 0, { key: draft.get("add key"), shelf, labels: labels() });
    forget("");
    await touch();
    sent(box, "", () => go({ doc: id }, true));
    tell(`Saved to ${SHELVES[shelf]}.`);
  } catch (error) { save.disabled = box.readOnly = false; if (!error.said) resend("add", () => { if (draft.get("add") === text) send(box, save, shelf); }); wrong(error); }
}
/** Nothing that was written goes without a word. */
const drop = async (written, go) => { if (!written || (await sure("Throw away what you wrote?", "Throw away", "It isn't saved yet.", true))) go(); };
function keys(save) {
  view.onkeydown = (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save.click(); }
    if (e.key === "Escape" && !document.querySelector("dialog")) { e.preventDefault(); view.querySelector(".bar button").click(); }
  };
}

function link(on, tabs) {
  const box = h("input", { id: "link", type: "text", inputmode: "url", autocomplete: "off", autocapitalize: "off", spellcheck: "false", maxlength: 4000, placeholder: "https://", oninput: () => { draft.set("link", box.value); keepShelf("link"); save.disabled = !box.value.trim(); } });
  const save = h("button.solid", { type: "button", onclick: () => add(box, save, chosen()) }, "Save");
  box.value = draft.get("link"); save.disabled = !box.value.trim();
  put(view, top(() => { forget("link"); cancel(); }, on, save), h("h1.vh", "Add"), tabs, h("form.field", { onsubmit: (e) => { e.preventDefault(); if (!save.disabled) save.click(); } }, h("label", { for: "link" }, "Address"), box, h("p.sub", "The text of the page is kept here, and Recall looks every day whether it has changed. The address of a public GitHub repository works too.")), labelled());
  keys(save);
}

async function add(box, save, shelf) {
  const text = box.value;
  save.disabled = box.readOnly = true;
  try {
    const { id, had } = await api.add(text.trim(), shelf, labels());
    forget("link");
    await touch();
    sent(box, "link", () => go({ docs: id }, true));
    tell(had ? `It was in ${SHELVES[shelf]} already, so it's being looked at again.` : `Saved to ${SHELVES[shelf]}.`);
  } catch (error) { save.disabled = box.readOnly = false; if (!error.said) resend("link", () => { if (draft.get("link") === text) add(box, save, shelf); }); wrong(error); }
}

// --- Files ---------------------------------------------------------------------------------------------------------------

const MOST = 256 * 2 ** 20, size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3)).toLocaleString("en-GB")} kB` : `${(n / 1e6).toLocaleString("en-GB", { maximumFractionDigits: 1 })} MB`);
function pick(on, tabs) {
  const save = h("button.solid", { type: "button", disabled: !picked.length, onclick: () => upload(chosen()) }, picked.length > 1 ? `Save ${picked.length} files` : "Save");
  put(view, top(() => { picked = []; added = []; labels([]); cancel(); }, on, save, added.length && !picked.length ? "Done" : "Cancel"), h("h1.vh", "Add"), tabs,
    h("button.drophere", { type: "button", onclick: () => $("pick").click() }, icon("files"), h("b", picked.length ? "Choose more" : "Choose files"), h("span", h("span.mouse", "Or drop them anywhere on this page, whole folders too. "), "PDF, Word, HTML, Markdown and plain text.")),
    picked.length > 0 && h("ul.queue", picked.slice(0, 100).map((f) => h("li", h("b", f.name), h("small", f.size === undefined ? "" : size(f.size)), h("button.icon", { type: "button", "aria-label": `Leave out ${f.name}`, onclick: () => { picked = picked.filter((x) => x !== f); pick(chosen(), tabs); } }, icon("x")))), picked.length > 100 && h("li", `And ${picked.length - 100} more`)), picked.length > 0 && labelled(),
    added.length > 0 && [h("h2", "Just now"), h("ul.queue", { id: "added" }, added.map((it) => it.row))]);
  keys(save);
}
/** Files from anywhere: they wait here, with those that do already, for their shelf. */
export function files(all) {
  if (!all.length) return;
  const shelf = begun("files") ? shelfOf("files") : open();
  picked = [...picked, ...all];
  keepShelf("files", shelf);
  turn("files");
}
/** To one of the ways to add something, also where it's the one they're at. */
function turn(as) {
  const p = here(), on = open();
  if ("add" in p && p.as === as) show({ ...p, on }, () => {}); else go({ add: true, as, on }, "add" in p);
}
function line(it, words, bad = false) { put(it.row, it.id ? h("a", { href: to({ doc: it.id }) }, it.name) : h("b", it.name), h(`small${bad ? ".bad" : ""}`, words)); }
async function upload(shelf) {
  const some = picked, names = labels(), left = some.map((file) => ({ file, name: file.name, row: h("li") }));
  labels([]); picked = []; added = [...left, ...added].slice(0, 300);
  for (const it of left) line(it, "Waiting");
  pick(shelf, view.querySelector(".tabs"));
  // Two at a time: a big one doesn't hold up the rest, and the server isn't swamped.
  const run = async () => {
    for (let it; (it = left.shift()); ) try {
      const { file } = it;
      // Asked first, since sending one the browser can't open looks just like a server that's away.
      const head = await file.slice?.(0, HEAD).arrayBuffer().catch(() => null), no = head && unreadable(file.name, new Uint8Array(head));
      if (!head) throw Object.assign(new Error("Your browser couldn't open this one, so it isn't in."), { said: true });
      if (file.size > MOST) throw Object.assign(new Error("It's bigger than 256 MB, which is more than Recall takes."), { said: true });
      if (no) throw Object.assign(new Error(`Not saved. ${no}`), { said: true });
      let last = 0;
      const { id, title, had } = await api.file(file, shelf, names, (part) => { const now = Date.now(); if (now - last > 200 || part === 1) { last = now; line(it, part < 1 ? `Sending, ${Math.floor(part * 100)}%` : "Being read"); } });
      Object.assign(it, { id, name: title, shelf, done: had });
      line(it, had ? `It was in ${SHELVES[shelf]} already` : "Being read");
      await touch();
    } catch (error) { it.done = true; line(it, error.said ? error.message : "Recall didn't answer, so this one isn't in. Add it again.", true); if (!error.said) wrong(error); }
  };
  await Promise.all([run(), run()]);
  // One file opens like anything else that's added.
  const [one] = added;
  if (some.length === 1 && one?.id && here().as === "files" && !picked.length) { added = added.slice(1); go({ doc: one.id }, true); tell(`Saved to ${SHELVES[shelf]}.`); }
}
/** What became of them. */
onState(async () => {
  const mine = added.filter((it) => it.id && !it.done).slice(0, 100);
  if (!mine.length) return;
  try {
    const { docs } = await api.these(mine.map((it) => it.id));
    for (const it of mine) { const d = docs.find((x) => x.id === it.id); if (d && !/waiting|reading/.test(d.state)) { it.done = true; it.name = d.title; line(it, d.state === "failed" ? d.problem : d.note || `Saved to ${SHELVES[sourceOf(d.source)?.shelf ?? it.shelf]}`, d.state === "failed"); } }
  } catch { /* it's asked again with the next state */ }
});
$("pick").onchange = (e) => { files([...e.target.files]); e.target.value = ""; };
// Some programs copy words with a picture of them; then it's the words that are meant.
view.addEventListener("paste", (e) => { if (e.clipboardData.files.length && !e.clipboardData.getData("text/plain").trim()) { e.preventDefault(); files([...e.clipboardData.files]); } });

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
let over = 0, ours = false; // a link dragged within the page isn't something to add
addEventListener("dragstart", () => { ours = true; });
addEventListener("dragend", () => { ours = false; });
const holds = (e) => !ours && [...e.dataTransfer?.types ?? []].some((t) => t === "Files" || t === "text/uri-list"), cover = (yes) => { $("drop").hidden = !yes; if (!yes) over = 0; };
addEventListener("dragenter", (e) => { if (holds(e)) { over++; cover(true); } });
addEventListener("dragleave", (e) => { if (holds(e) && --over <= 0) cover(false); });
addEventListener("dragover", (e) => { if (holds(e)) e.preventDefault(); });
addEventListener("drop", async (e) => {
  if (!holds(e)) return;
  e.preventDefault();
  cover(false);
  // They have to be taken now: once this is over, the browser gives nothing more.
  const entries = [...e.dataTransfer.items].map((item) => (item.kind === "file" ? item.webkitGetAsEntry?.() : null)).filter(Boolean), some = [...e.dataTransfer.files];
  if (some.length) { const all = entries.length ? await within(entries) : some; return all.length ? files(all) : tell("There's no file in that folder."); }
  draft.set("link", e.dataTransfer.getData("text/uri-list").split("\n")[0].trim());
  keepShelf("link", open());
  turn("link");
});

// --- Changing what's there -------------------------------------------------------------------------------------------------

const ABOUT = 1500, LINE = 300; // letters, as the server has them
async function edit(id, swap) {
  const mine = showing;
  let note, old = "", had = null;
  try {
    note = await api.doc(id, 0, 200);
    if (note.kind !== "notes") return go({ doc: id }, true);
    old = note.text.map((p) => p.text).join("");
    for (let from = 200; from < note.pieces; from += 200) old += (await api.doc(note.id, from, 200)).text.map((p) => p.text).join("");
  } catch (error) {
    if (mine !== showing) return;
    if (error.said) return go({ doc: id }, true);
    missed = true;
    put(view);
    return wrong(error);
  }
  if (mine !== showing) return;
  const name = `note ${note.id}`, most = note.about ? ABOUT : note.told ? LINE : 0, own = !note.about && !note.told, away = () => leave({ doc: note.id });
  const written = () => { try { return JSON.parse(draft.get(name) || "null"); } catch { return null; } }, keepDraft = (all = box.value !== old) => draft.set(name, all ? JSON.stringify({ text: box.value, was, shelf: own && chosen() !== note.shelf ? chosen() : undefined }) : "");
  had = written();
  const was = had?.was ?? note.changed, still = () => box.isConnected && here().doc === String(id) && "edit" in here();
  /** The shelf is the one that stood there when it was saved, also where it's sent again later. */
  const save = async (over, shelf = own ? chosen() : note.shelf) => {
    const text = box.value;
    keep.disabled = box.readOnly = true;
    try {
      await api.note(text, note.id, over === true ? {} : { was });
      draft.set(name, "");
      await touch();
      if (still()) away(); else if (here().doc === String(id) && "edit" in here()) show(here(), () => {});
      if (shelf !== note.shelf) moveTo(note, shelf, false, text !== old); else tell("Saved.");
    } catch (error) {
      keep.disabled = box.readOnly = false;
      if (error.conflict) return still() ? clash(error.message) : tell(`“${note.title}” was changed somewhere else, so what you wrote isn't saved yet.`, 0, ["Look at it", () => go({ doc: note.id, edit: true })]);
      if (!error.said) { keepDraft(true); resend(name, () => { if (written()?.text === text) save(over, shelf); }); }
      wrong(error);
    }
  };
  // Two people had it open, or this was written before it was changed: neither is lost without someone saying so.
  const clash = (words) => put(other, h("div.hint", { role: "alert" }, h("p", h("b", words)), h("div.row", own && h("button.plain", { type: "button", onclick: another }, "Keep mine as a new note"), h("button.plain", { type: "button", onclick: () => save(true) }, "Replace it with mine"), h("button.plain", { type: "button", onclick: away }, "See how it is now"))));
  const another = async () => { try { const { id } = await api.note(box.value, 0, { key: uuid(), shelf: note.shelf }); draft.set(name, ""); await touch(); go({ doc: id }, true); } catch (error) { wrong(error); } };
  const box = h("textarea", { id: "note", "aria-label": note.title, placeholder: note.about ? "For example: Ada and Joe live here with Pip, who is six. Joe likes to be called Captain." : "", oninput: () => { keepDraft(); left(); } }), other = h("div"), room = h("p.sub", { role: "status" });
  const keep = h("button.solid", { type: "button", title: "Ctrl+Enter", onclick: save }, "Save");
  const left = () => { const n = most - box.value.trimEnd().length; keep.disabled = most && n < 0 || box.value === old && (!own || chosen() === note.shelf); room.classList.toggle("bad", n < 0); room.textContent = !most || note.told && n > 50 ? "" : n < 0 ? `${count(-n, "character")} too many` : `${count(n, "character")} left`; };
  box.value = had?.text ?? old;
  put(view, top(() => drop(box.value !== old, () => { draft.set(name, ""); away(); }), own ? had?.shelf ?? note.shelf : null, keep), h("h1", note.about ? note.title : note.told ? "Correct this line" : "Edit note"),
    note.about ? h("p.sub", "Who lives here, and what they like to be called. The pets. What matters to you all, and what a guest should know. An app that talks with you has it in mind in every conversation, so keep it short.") : note.heard && h("p.sub", `Heard as “${note.heard}”`),
    had && h("p.hint", "This is what you wrote and didn't save."), other, room, box);
  if (had && was !== note.changed) clash("This note was changed somewhere else since you wrote this.");
  keys(keep);
  if (note.told) box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); keep.click(); } });
  $("shelf")?.addEventListener("change", () => { keepDraft(); left(); });
  left();
  swap();
  box.focus({ preventScroll: true });
  box.setSelectionRange(box.value.length, box.value.length);
}
