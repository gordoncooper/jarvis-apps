// Recall without a server, for a look round: ?source=sample. A small invented library, searched in the page with the
// same words.js and rank.js the server uses. What's added, changed or removed lives until the page is closed.

import { quoted } from "./quote.js";
import { eachWord, parse } from "./words.js";
import { excerpt, light, matcher, read } from "./rank.js";
import { ticked, titled } from "./note.js";

// --- What's in it ----------------------------------------------------------------------------------------------------

const DAY = 864e5, now = Date.now(), MINE = 0, APPS = 1, HOUSE = 2;
const NOTES = [
[HOUSE, 41, `# Boiler, what Marek showed me

Boiler pressure wants to be 1.0 to 1.5 bar when it's **cold**. If it drops under 1, open the silver tap under the boiler (LEFT one, quarter turn!!) and stop at 1.3. Close both ends after or it creeps up overnight.

Don't top it up hot. The needle lies until it has cooled down.

## December

Rang Marek 2 Dec, pressure lost again, third time. He says expansion vessel. £180 to £240 fitted, he can come on the 9th.

- [ ] clear the cupboard so he can get at it
- [ ] find the 2023 service receipt`],
[MINE, 77, `utility room / misc

Gauge on the heating was down at 0.7 again this morning. Third time since the clocks changed. Topped it up from the loop, held till Thursday.

Also:
- descaler
- new filter for the dryer, the round one
- the tap by the back door weeps`],
[HOUSE, 230, `# Who has a key

| Key | Who | Tag |
| --- | --- | --- |
| Boathouse, front | Ruth, Dennis, me | green |
| Club room | Ruth only | none |
| Slip gate padlock | everyone with a boat | 4417 |

Change the padlock number when the season ends. Dennis lost his in the harbour in May and has the spare.`],
[APPS, 345, `# Mooring fees 2026

Moorings go up 4% from April. Visitors £14 a night, club boats free.

Three still owe for last year, see the list Dennis keeps. Tell them kindly, once, and then in writing.`],
[APPS, 12, `# The server in the cupboard

It's the small black box on the top shelf. If the house loses power it comes back by itself, but the disk has to be unlocked: the key is on the USB stick in the desk.

Backups run at 3 in the morning. Last time I tried a restore it took 40 minutes for the photos.`],
[APPS, 3, `# Packing list, Lisbon

- [x] Passports, and the cards
- [ ] Two plugs for abroad
- [ ] Walking shoes
- [ ] Sunscreen`],
];
/** An app that saves notes here, as the server tells of one: its label, and the word on it. */
const PLANNER = "App:planner", WRITERS = { [PLANNER]: "planner" };
const ABOUT = "Ada and Joe live here with Pip, who is six. Joe likes to be called Captain. The cat is Ottoline, and she has her pill at eight. Pip can't have nuts, not even a trace. Nobody rings the bell before nine.";
const TOLD = [[2, "The bins go out on Wednesday evening.", "remember that the bins go out on Wednesday evening now"], [6, "Ruth has the spare key for the car.", "can you remember that Ruth has the spare key for the car"], [19, "The boiler man comes on Tuesday 9 December.", "remember the boiler man comes next Tuesday"]];
const MANUAL = [[12, "3 Commissioning", `3.2 First fill

Vent every radiator, lowest first, then the pump. Air left in the system shows as a kettling noise and a gauge that wanders.

Set the system pressure to 1.3 bar with the boiler cold and check it again after 24 hours. Record the setting on the commissioning sheet inside the front cover.
`], [37, "7 Upkeep", `7.2 Cleaning the condensate trap

Unscrew the trap at the base, rinse it under a tap and refill it with clean water before refitting. A dry trap lets combustion products into the room.

`], [37, "7 Upkeep › 7.3 Restoring the water pressure", `7.3 Restoring the water pressure

If the pressure shown on the boiler falls below 0.8 bar, the display shows F22 and the burner is locked out. Fit the filling loop between the cold main and the return, open valve A fully, then open valve B slowly until the gauge reads between 1.0 and 1.5 bar with the system cold.

Close both valves and remove the loop. A loop left connected isn't permitted under the water regulations.

NOTE  If the gauge goes above 2.5 bar, bleed a radiator until it returns to the green zone (Fig. 22).
`], [38, "7 Upkeep › 7.4 If it keeps falling", `7.4 If it keeps falling

A boiler that needs its pressure restored more than twice a year has a leak or a failed expansion vessel. Check the relief valve outlet outside for drips first. Then check the vessel charge, which is 0.75 bar with the system drained.

F22      Low water
F28      No ignition. Check the gas cock, then the trap
F75      Pump runs but the sensor sees no change
`], [52, "9 Technical data", `9 Technical data

Max. boiler pressure, heating circuit (PMS)     3.0 bar
Expansion vessel, usable volume                 8 l
Nominal flow at 20 K                            1,032 l/h
Weight, empty                                   34 kg
`], [58, "10 Every year", `10 Every year

Inspect the flue terminal and seals at every annual service. Replace the burner seal whatever it looks like.
`]];
const PAGES = [
[HOUSE, "https://coldhouse.example/losing-pressure", 23, "Why is my heating losing pressure? | The Cold House", `# Why is my heating losing pressure?

When a boiler loses pressure every few days and there isn't a damp patch anywhere, suspect the expansion vessel before you suspect the pipes. Press the pin on its valve: water instead of air means the diaphragm has gone.

## If it only happens when it's hot

Then it's the vessel for certain. Water grows as it warms, there's nowhere for it to go, and the relief valve lets it out through the wall. You'll find the drip outside, under a copper pipe that points at the ground.

## What it costs

A new vessel is £60 to £90 for the part. *Don't* let anyone sell you a new boiler for this.

> Same boiler, same pressure drop, turned out to be the relief valve weeping outside.

141 comments`],
[MINE, "https://woodenboats.example/clinker", 258, "Cleaning a clinker hull without wrecking it", `# Cleaning a clinker hull without wrecking it

Keep a pressure washer well away from the lands. It drives water between the planks and lifts the varnish you were trying to save.

1. Rinse with a hose, from the keel down.
2. Use a soft brush and plain soap.
3. Let it dry for a week in the shade before you touch it.`],
];
const WATCH = { "docs/alerts.md": `# Alerts

\`pressure_low\` fires under 1.0 bar for 15 minutes. It was 5 minutes until the boiler paged us during every shower.

| Alert | When | For | Tells |
| --- | --- | --- | --- |
| pressure_low | bar < 1.0 | 15 min | phone |
| flame_out | burner off, demand on | 5 min | phone, email |
| sensor_quiet | no reading | 60 min | email |

## Trying one

\`\`\`sh
heatwatch fake --pressure 0.6 --minutes 20
\`\`\`

Alerts come from the boiler's own bus, not the smart meter.`,
"src/rules/pressure.py": `"""Says when the heating is losing water."""

from heatwatch import Reading, notify

LOW_BAR = 1.0  # the boiler itself gives up at 0.8 and shows F22


def check(reading: Reading, since: float) -> None:
\tif reading.bar < LOW_BAR and reading.boiler_online:
\t\tif since > 900:
\t\t\tnotify("Pressure low", bar=reading.bar)


def trend(history: list[Reading]) -> float:
\t"""Bar lost in a day, from the last week."""
\tfirst, last = history[0], history[-1]
\tdays = max(1, (last.at - first.at) / 86400)
\treturn (first.bar - last.bar) / days
`,
"README.md": `# heating-watch

Reads the boiler every minute and tells you before the house is cold. Runs on anything that runs Python.

- [Alerts](docs/alerts.md)
- What it needs: a bus adapter and one free socket` };
const SLIPWAY = { "README.md": `# Slipway

Slipway takes boat bookings for small clubs. Members pick a boat and a tide, and the duty officer gets a list by email the night before.`,
"docs/restore.md": `# Restoring

To restore one booking list, stop the app first, then run the restore against last night's snapshot. Check that the key is there before you start: without it the snapshot can't be opened.` };

/** What stands for the embeddings: words that mean the same here. */
const ALIKE = ["boiler heating radiator combi gauge", "pressure bar gauge", "leak drip weeps weeping", "restore backup backups snapshot recover", "key keys padlock", "mooring moorings berth", "price cost costs fees £"].map((s) => s.split(" "));

/** What stands for the language model: which sentences answer what. */
const ANSWERS = [
[/pressure|boiler/i, ["If it drops under 1, open the silver tap under the boiler (LEFT one, quarter turn!!) and stop at 1.3", "falls below 0.8 bar, the display shows F22 and the burner is locked out", "suspect the expansion vessel before you suspect the pipes"]],
[/key/i, ["| Boathouse, front | Ruth, Dennis, me | green |"]],
[/restore|backup/i, ["Backups run at 3 in the morning", "it took 40 minutes for the photos"]],
];

// --- The library -----------------------------------------------------------------------------------------------------

let ids = 0, version = 0, moves = 0, locked = true, all = true, heard = () => {};
const news = () => { version++; heard(); };
const docs = [], sources = [];
const source = (kind, key, title, more) => { const s = { id: ++ids, kind, key, title, shelf: MINE, told: false, state: "ready", problem: "", note: "", added: now, checked: now - 4e6, changed: now, total: 0, done: 0, skipped: null, labels: [], ...more }; sources.push(s); return s; };

/** Pieces the way the server cuts them, near enough: at headings and blank lines, each knowing its line and how deep it lies. */
function cut(text, type) {
  const pieces = [], trail = [];
  let line = 1, at = 0, piece = null;
  for (const raw of text.split(/(?<=\n)/)) {
    const m = type === "code" ? null : /^(#{1,3})\s+(.+)/.exec(raw);
    if (m) { trail.length = m[1].length - 1; trail.push(m[2].trim()); }
    if (!piece || m && piece.text.trim() || piece.text.length > 700 && /\n\s*\n$/.test(piece.text)) pieces.push((piece = { text: "", trail: trail.filter(Boolean).join(" › "), loc: line, at }));
    piece.text += raw;
    line++; at += Math.max(1, Math.ceil(raw.length / 90));
  }
  return pieces;
}
function keep(s, d, text, pieces = cut(text, d.type)) {
  const doc = { labels: [], id: ++ids, source: s.id, key: "", state: "ready", problem: "", note: "", original: 0, bytes: text.length, added: now, changed: now, ...d, all: pieces.map((p, seq) => ({ ...p, seq })) };
  docs.push(doc);
  news();
  return doc;
}

const notes = [MINE, APPS, HOUSE].map((shelf) => source("notes", "", "Notes", { shelf })), files = [MINE, APPS, HOUSE].map((shelf) => source("files", "", "Files", { shelf }));
const told = source("notes", "", "Remembered", { shelf: HOUSE, told: true }), about = keep(notes[HOUSE], { title: "About this home", type: "markdown", about: 1, changed: now - 30 * DAY }, ABOUT);
notes[HOUSE].about = about.id;
for (const [days, text, heard] of TOLD) keep(told, { title: text, type: "markdown", told: 1, heard, added: now - days * DAY, changed: now - days * DAY }, text);
for (const [shelf, days, text] of NOTES) keep(notes[shelf], { title: titled(text), type: "markdown", added: now - days * DAY, changed: now - days * DAY }, text);
{
  let at = 0;
  const pieces = MANUAL.map(([loc, trail, text]) => { const p = { text, trail, loc, at }; at += Math.ceil(text.length / 80); return p; });
  keep(files[HOUSE], { title: "Harland 24i Combi, installation and servicing", key: "harland-24i.pdf", type: "pdf", added: now - 400 * DAY, changed: now - 400 * DAY }, pieces.map((p) => p.text).join(""), pieces);
  keep(files[MINE], { title: "scan_20231107_0003.pdf", key: "scan_20231107_0003.pdf", type: "pdf", state: "failed", problem: "There's no text in it: it's a picture of a page.", added: now - 60 * DAY, changed: now - 60 * DAY }, "", []);
}
const watched = source("repo", "example/heating-watch", "example/heating-watch", { shelf: APPS, added: now - 90 * DAY, skipped: { counts: { "pictures, sound and other files without text": 14, "bigger than 1 MB": 1 }, examples: { "pictures, sound and other files without text": ["docs/board.jpg", "docs/wiring.png"], "bigger than 1 MB": ["data/january.csv"] } } });
for (const [key, text] of Object.entries(WATCH)) keep(watched, { title: key.endsWith(".md") ? titled(text) : key.split("/").pop(), key, type: key.endsWith(".md") ? "markdown" : "code", changed: now - 9 * DAY }, text);
const slip = source("repo", "example/slipway", "example/slipway", { shelf: APPS, added: now - 5 * 6e4, state: "reading", total: 4120, done: 2310 });
for (const [key, text] of Object.entries(SLIPWAY)) keep(slip, { title: titled(text), key, type: "markdown" }, text);
for (const [shelf, key, days, title, text] of PAGES) { const s = source("page", key, title, { shelf, added: now - days * DAY, changed: now - days * DAY }); keep(s, { title, type: "html", changed: now - days * DAY }, text); }
source("page", "https://oldharbour.example/wiki", "Old Harbour wiki", { shelf: APPS, added: now - 120 * DAY, problem: "It hasn't answered since 9 December." });

/** What a label is on: a whole repository or page, or else the document. */
const holder = (d) => { const s = sources.find((s) => s.id === d.source); return /page|repo/.test(s.kind) ? s : d; }, known = new Set(), gone = [], past = new Map();
for (const [what, ...names] of [[/^Boiler, what/, "heating"], [/^Why is my heating/, "heating"], [/^Harland/, "heating", "manuals"], [/^utility room/, "heating"], [/^Mooring fees/, "boat", "money"], [/^Cleaning a clinker/, "boat"], [/^Who has a key/, "keys"], [/^The server/, "computers"], [/^Packing/, PLANNER, "travel"]]) for (const d of docs) if (what.test(d.title)) for (const name of names) { holder(d).labels.push(name); known.add(name); }
watched.labels.push("computers", "heating");
const reads = (d) => d.all.map((p) => p.text).join(""), says = (d, text) => Object.assign(d, { all: cut(text, "markdown").map((p, seq) => ({ ...p, seq })), changed: Date.now(), title: d === about ? d.title : titled(text) });
const before = (d) => reads(d) && past.set(d.id, [{ id: ++ids, at: d.changed, text: reads(d), app: d.app ?? null }, ...(past.get(d.id) ?? [])].slice(0, 10));
{
  const list = docs.find((d) => /^Packing/.test(d.title));
  list.app = WRITERS[PLANNER];
  past.set(list.id, [["- [ ] Walking shoes", null, 4], ["- [ ] Umbrella", list.app, 5]].map(([line, app, days]) => ({ id: ++ids, at: now - days * DAY, app, text: reads(list).replace("- [ ] Walking shoes\n- [ ] Sunscreen", line) })));
}

// --- The same functions as live.js --------------------------------------------------------------------------------------

const later = (ms, signal) => new Promise((done, fail) => { setTimeout(done, ms); signal?.addEventListener("abort", () => fail(Object.assign(new Error("stopped"), { name: "AbortError" }))); });
const no = (words) => Object.assign(new Error(words), { said: true });
const sourceOf = (d) => sources.find((s) => s.id === d.source);
/** What this device may see: all of it, or The house alone. */
const visible = (s) => all || s.shelf === HOUSE, seenDocs = () => docs.filter((d) => visible(sourceOf(d)));
const docOf = (id) => { const d = seenDocs().find((d) => d.id === Number(id)); if (!d) throw no("That isn't in here any more. It may have been removed."); return d; };
const seen = (d) => { const s = sourceOf(d); return { doc: d.id, title: d.title, key: d.key, type: d.type, kind: s.kind, source: s.id, from: s.title, url: s.kind === "page" ? s.key : "", changed: d.changed, pieces: d.all.length, shelf: s.shelf, told: s.told }; };

function vocabulary() { const all = new Map(); for (const d of seenDocs()) for (const p of d.all) eachWord(p.text, (w) => all.set(w, (all.get(w) ?? 0) + 1)); return all; }
function near(word, all) {
  const slips = (a, b) => { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; };
  return word.length < 4 ? undefined : [...all.keys()].filter((w) => w[0] === word[0] && Math.abs(w.length - word.length) < 3 && slips(w, word) <= (word.length > 5 ? 2 : 1)).sort((a, b) => slips(a, word) - slips(b, word))[0];
}

function search({ q, typing, kind, source, label }, meaning) {
  const query = parse(q, Boolean(typing)), all = vocabulary(), instead = [];
  let match = matcher(query);
  for (const t of query.terms) {
    const n = [...all].reduce((sum, [w, n]) => sum + (matcher({ terms: [t] })(w) ? n : 0), 0);
    if (!n && !t.whole) { const w = near(t.w, all); if (w) { t.alts = [w]; instead.push([t.w, w]); } }
    t.idf = Math.log(1 + 40 / (n + 0.5));
  }
  match = matcher(query);
  const found = [];
  for (const d of seenDocs()) {
    const s = sourceOf(d);
    if (kind && s.kind !== kind || source && s.id !== Number(source) || label && !holder(d).labels.includes(label)) continue;
    for (const p of d.all) {
      const r = read({ title: d.title, trail: p.trail, text: p.text, path: d.key }, query, match), low = p.text.toLowerCase();
      const alike = query.terms.length > 0 && query.terms.every((t) => ALIKE.some((g) => g.includes(t.w) && g.some((w) => low.includes(w))));
      const lit = light(r), by = meaning && alike ? (lit < 2 ? "meaning" : "both") : "words";
      if (r.cover >= 0.3 || by === "meaning") found.push({ d, p, r, lit, by, score: r.score + (by === "words" ? 0 : 0.3) });
    }
  }
  return { query, instead, found: found.sort((a, b) => b.score - a.score) };
}
function shown(ask, meaning, last) {
  const { query, instead, found } = search(ask, meaning), groups = new Map(), kinds = {};
  for (const f of found) { if (!groups.has(f.d)) { groups.set(f.d, []); const { kind } = sourceOf(f.d); kinds[kind] = (kinds[kind] ?? 0) + 1; } groups.get(f.d).push(f); }
  const results = [...groups.values()].map(([f, ...rest]) => ({
    ...seen(f.d), seq: f.p.seq, loc: f.p.loc, at: f.p.at, trail: f.p.trail, ...excerpt(f.p.text, f.r.hits, f.d.type), light: f.by === "meaning" ? 3 : f.lit, by: f.by, found: f.r.found, missing: f.r.missing, how: f.r.how,
    more: rest.slice(0, 6).map((m) => ({ seq: m.p.seq, loc: m.p.loc, at: m.p.at, trail: m.p.trail, ...excerpt(m.p.text, m.r.hits, f.d.type === "code" ? "text" : f.d.type, 110), by: m.by })),
  }));
  return { q: query.text, results, kinds, instead, absent: [], meaning, ms: 1, last };
}

export default {
  /** Heard of at once where something is new, and otherwise after a while, as the server has it. */
  async state(since, signal) {
    if (since === String(version)) { await Promise.race([new Promise((go) => { heard = go; }), later(1500, signal)]); if (slip.state === "reading") { slip.done = Math.min(slip.total, slip.done + 7); if (slip.done === slip.total) slip.state = "ready"; version++; } }
    const counted = sources.filter(visible).map((s) => { const mine = docs.filter((d) => d.source === s.id); return { ...s, docs: mine.length, pieces: mine.reduce((n, d) => n + d.all.length, 0), failed: mine.filter((d) => d.state === "failed").length, waiting: mine.filter((d) => d.state === "waiting").length, noted: 0 }; });
    return { version: String(version), docs: seenDocs().length, pieces: seenDocs().reduce((n, d) => n + d.all.length, 0), moves, edits: version, unlearned: 0, embeddings: true, learning: true, model: true, said: "", locked, all, shut: false, apps: all || docs.some((d) => d.labels.includes(PLANNER) && visible(sourceOf(d))) ? WRITERS : {}, about: { id: about.id, letters: about.all.map((p) => p.text).join("").length, changed: about.changed }, sources: counted };
  },
  async find(ask, heard, signal) {
    if (!ask.q.trim()) return heard({ q: "", results: [], kinds: {}, instead: [], absent: [], meaning: false, ms: 0, last: true });
    heard(shown(ask, false, false));
    await later(120, signal);
    heard(shown(ask, true, true));
  },
  async doc(id, from = 0, n = 60) {
    const { all, ...d } = docOf(id), s = sourceOf(d);
    return { ...d, pieces: all.length, kind: s.kind, url: s.key, from: s.title, commit: "", shelf: s.shelf, told: Number(s.told), labels: holder(docOf(id)).labels, text: all.slice(from, from + n) };
  },
  async places(id, q) {
    const { found } = search({ q, typing: true }, false), mine = found.filter((f) => f.d.id === Number(id)), best = Math.max(0, ...mine.map((f) => f.score));
    return { places: mine.filter((f) => f.score >= best * 0.5).map(({ p }) => ({ seq: p.seq, at: p.at, loc: p.loc })).sort((a, b) => a.seq - b.seq), half: true };
  },
  original: () => "",
  async ask(q, heard, signal) {
    const { found } = search({ q }, true), items = ANSWERS.find(([when]) => when.test(q) && !/flue|when was/i.test(q))?.[1] ?? [];
    const passages = found.slice(0, 8);
    for (const quote of items) if (!passages.some((f) => f.p.text.includes(quote))) for (const d of seenDocs()) for (const p of d.all) if (p.text.includes(quote)) passages.push({ d, p });
    heard({ passages: passages.map(({ d, p }) => ({ ...seen(d), seq: p.seq, loc: p.loc, at: p.at, trail: p.trail, text: p.text, link: "" })), model: true });
    await later(500, signal);
    for (const quote of items) {
      const passage = passages.findIndex((f) => f.p.text.includes(quote));
      if (passage < 0) continue;
      const { p, d } = passages[passage], from = p.text.indexOf(quote);
      await later(450, signal);
      heard({ item: { passage, ...quoted(p.text, d.type, [from, from + quote.length], { trail: p.trail }) } });
    }
    heard({ end: items.length ? "answered" : "none", left: 0, dropped: 0 });
  },
  async docs(id, name = "", page = 1) {
    const mine = seenDocs().filter((d) => d.source === Number(id) && `${d.title} ${d.key}`.toLowerCase().includes(name.toLowerCase())).sort((a, b) => (b.state === "failed") - (a.state === "failed") || b.changed - a.changed);
    return { docs: mine.slice((page - 1) * 100, page * 100).map(({ all, ...d }) => ({ ...d, pieces: all.length })), total: mine.length };
  },
  async things({ shelf, kind, label, from = 0, n = 60 }) {
    const whole = sources.filter((s) => s.kind === "repo" || s.kind === "page" && !docs.some((d) => d.source === s.id)).map((s) => ({ id: 0, source: s.id, kind: s.kind, shelf: s.shelf, title: s.title, type: "", state: s.state, problem: s.problem, note: s.note, url: s.key, time: s.added, text: null, labels: s.labels }));
    const each = docs.map((d) => [d, sourceOf(d)]).filter(([d, s]) => s.kind !== "repo" && !s.told && d !== about).map(([d, s]) => ({ id: d.id, source: s.id, kind: s.kind, shelf: s.shelf, title: d.title, type: d.type, state: d.state, problem: d.problem, note: d.note, url: s.kind === "page" ? s.key : "", time: s.kind === "page" ? s.added : s.kind === "files" ? d.added : d.changed, text: d.all[0]?.text ?? null, labels: holder(d).labels }));
    const some = [...each, ...whole].filter((t) => (all || t.shelf === HOUSE) && (shelf === "" || t.shelf === Number(shelf)) && (!label || t.labels.includes(label))), kinds = {};
    for (const t of some) kinds[t.kind] = (kinds[t.kind] ?? 0) + 1;
    return { things: some.filter((t) => !kind || t.kind === kind).sort((a, b) => b.time - a.time || b.id - a.id || b.source - a.source).slice(from, from + n), kinds };
  },
  async these(ids) { return { docs: seenDocs().filter((d) => ids.includes(d.id)) }; },
  async note(text, id, { shelf = MINE, labels = [] } = {}) { // nobody else is in here, so nothing can clash
    if (Number(id) === about.id && text.length > 1500) throw no("Apps have this in mind in every conversation, so it's at most 1,500 letters.");
    if (Number(id) !== about.id && !text.trim()) throw no("There's nothing written yet.");
    for (const name of labels) known.add(name);
    const old = id ? docOf(id) : null;
    if (!old) { const d = keep(notes[shelf], { title: titled(text), type: "markdown", changed: Date.now(), added: Date.now(), labels }, text.trim()); return { id: d.id, title: d.title }; }
    if (reads(old).trim() !== text.trim()) { if (!old.told) before(old); says(old, text.trim()); old.app = null; news(); }
    return { id: old.id, title: old.title };
  },
  async tick(id, line, at, on) { const d = docOf(id), was = d.changed, text = ticked(reads(d), line, at, on); if (text === null) throw no("This note was changed somewhere else since you opened it."); says(d, text); news(); return { was, changed: d.changed, title: d.title }; },
  async versions(id) { return { changed: docOf(id).changed, versions: past.get(Number(id)) ?? [] }; },
  async bringBack(id, version) { const d = docOf(id), then = past.get(d.id).find((v) => v.id === version); before(d); past.set(d.id, past.get(d.id).filter((v) => v !== then)); says(d, then.text); d.app = then.app; news(); },
  async labels({ shelf = "", kind = "" }) {
    const n = new Map(all && shelf === "" && !kind ? [...known].map((name) => [name, 0]) : []), whole = new Set([...docs.filter((d) => d !== about).map(holder), ...sources.filter((s) => s.kind === "repo")]);
    for (const it of whole) { const s = it.kind ? it : sourceOf(it); if (visible(s) && (shelf === "" || s.shelf === Number(shelf)) && (!kind || s.kind === kind)) for (const name of it.labels) n.set(name, (n.get(name) ?? 0) + 1); }
    return { labels: [...n].sort(([a], [b]) => a.localeCompare(b)).map(([name, n]) => ({ name, n })) };
  },
  async label({ doc, source }, name, on) { const it = source ? sources.find((s) => s.id === Number(source)) : holder(docOf(doc)); it.labels = [...it.labels.filter((l) => l !== name), ...(on ? [name] : [])].sort(); if (on) known.add(name); news(); },
  async forgetLabel(name) { known.delete(name); },
  async removeLabel(name) {
    const at = Date.now(), some = docs.filter((d) => d.labels.includes(name)), id = ++ids;
    for (const s of sources.filter((s) => s.labels.includes(name))) await this.removeSource(s.id);
    for (const d of some) docs.splice(docs.indexOf(d), 1);
    if (some.length) gone.unshift({ d: { id, title: name }, some, at });
    known.delete(name); moves++; news();
    return { id };
  },
  async add(given, shelf, labels) {
    const had = sources.find((s) => s.key === given && s.shelf === shelf), repo = !/^https?:|\.\w+\//.test(given) || /github\.com/.test(given);
    if (had) return { id: had.id, kind: had.kind, title: had.title, had: true };
    const title = given.replace(/^https?:\/\/(?:github\.com\/)?/, ""), s = source(repo ? "repo" : "page", repo ? title : given, title, { shelf, state: "reading", total: repo ? 3 : 0, added: Date.now(), labels });
    for (const name of labels) known.add(name);
    news();
    setTimeout(() => { keep(s, { title, key: repo ? "README.md" : "", type: "markdown", changed: Date.now() }, `# ${title}\n\nThis is the sample, so nothing was fetched. In your own Recall the text of ${title} would stand here, and you could find any word of it.`); Object.assign(s, { state: "ready", done: 1, checked: Date.now(), changed: Date.now() }); news(); }, 2500);
    return { id: s.id, kind: s.kind, title, had: false };
  },
  async file(file, shelf, labels, progress) {
    for (let i = 1; i <= 5; i++) { await later(60); progress(i / 5); }
    const text = /\.(txt|md|markdown|csv|log|js|ts|py|sh|json|ya?ml|html?)$/i.test(file.name) ? await file.text() : null;
    for (const name of labels) known.add(name);
    const d = keep(files[shelf], { title: file.name, key: file.name, type: /\.(md|markdown)$/i.test(file.name) ? "markdown" : "text", changed: Date.now(), added: Date.now(), labels, ...(text === null ? { state: "failed", problem: "The sample reads plain text only. Your own Recall reads PDF and Word too." } : {}) }, text ?? "", text === null ? [] : undefined);
    return { id: d.id, title: d.title, had: false };
  },
  async moveDoc(id, shelf) { const d = docOf(id); d.source = (sourceOf(d).kind === "files" ? files : notes)[shelf].id; moves++; news(); return { id: d.id }; },
  async moveSource(id, shelf) { sources.find((s) => s.id === id).shelf = shelf; moves++; news(); return { id }; },
  async seen() {},
  // Any password will do here: there's nothing to keep.
  async setPassword() { locked = all = true; moves++; news(); }, async signIn() { all = true; moves++; news(); }, async signOut() { all = false; moves++; news(); },
  async refresh(id) { const s = sources.find((s) => s.id === id); Object.assign(s, { state: "waiting" }); news(); setTimeout(() => { Object.assign(s, { state: "ready", checked: Date.now() }); news(); }, 1500); },
  async removeSource(id) { sources.splice(sources.findIndex((s) => s.id === id), 1); for (let i = docs.length; i--; ) if (docs[i].source === id) docs.splice(i, 1); moves++; news(); },
  async removeDoc(id) { const d = docOf(id); docs.splice(docs.indexOf(d), 1); gone.unshift({ d, at: Date.now() }); moves++; news(); },
  async removed() { return { removed: all ? gone.map(({ d, some, at }) => ({ id: d.id, title: d.title, shelf: sourceOf(d)?.shelf, had: some?.length ?? 0, at })) : [] }; },
  async restore(id) { const i = gone.findIndex(({ d }) => d.id === id); if (i >= 0) { const [{ d, some }] = gone.splice(i, 1); docs.push(...(some ?? [d])); if (some) known.add(d.title); } moves++; news(); },
  async forgetDoc(id) { gone.splice(gone.findIndex(({ d }) => d.id === id), 1); news(); },
};
