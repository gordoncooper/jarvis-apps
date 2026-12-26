// The page: the printed town, the people in it, and the paper on the step.

import bevan from "./fonts/bevan-latin-400-normal.woff2";
import gothic from "./fonts/league-gothic-latin-400-normal.woff2";
import vollkornItalic from "./fonts/vollkorn-latin-400-italic.woff2";
import vollkorn from "./fonts/vollkorn-latin-400-normal.woff2";
import vollkornBold from "./fonts/vollkorn-latin-700-normal.woff2";
import { DAY, SEASON_DAYS, clockOf, dateOf, dayOf, minuteOf, within } from "../town/clock.ts";
import { CAST, IDS } from "../town/folk.ts";
import { PLACE, WORK_AT, type PlaceId } from "../town/map.ts";
import type { Card, Link, Live, Pace, Seen } from "../town/view.ts";
import { DROPS } from "../town/visitor.ts";
import { Bodies, lineAt } from "./bodies.ts";
import { h, memo, swap } from "./dom.ts";
import { ServerLink } from "./link.ts";
import { Paper } from "./paper.ts";
import type { Scene, Sky } from "./scene/contract.ts";
import { makePrintScene } from "./scene/print/scene.ts";

const query = new URLSearchParams(location.search);
const sample = query.get("source") === "sample";

const hour = (query.get("t") ?? "9:10").split(":").map(Number);
/** The town on the server, or one in the page. */
const link: Link = sample
  ? new (await import("./sample.ts")).SampleLink(Number(query.get("seed") ?? 7), Number(query.get("days") ?? 2), (hour[0] ?? 9) * 60 + (hour[1] ?? 0))
  : new ServerLink();

const faces: [string, string, FontFaceDescriptors][] = [["Bevan", bevan, {}], ["League Gothic", gothic, {}], ["Vollkorn", vollkorn, {}], ["Vollkorn", vollkornItalic, { style: "italic" }], ["Vollkorn", vollkornBold, { weight: "700" }]];
await Promise.all(faces.map(async ([name, url, how]) => { const face = new FontFace(name, `url(${url})`, how); document.fonts.add(face); await face.load().catch(() => undefined); }));

const state = {
  t: 0, rate: 0, people: {} as Record<string, Seen>, talks: [] as NonNullable<Live["talks"]>, sky: { cloud: 0.2, rain: 0, snow: 0, fog: 0, wind: 0.3 },
  hooks: {} as Record<string, string>, issue: 0, pace: "even" as Pace, heard: false, who: null as string | null, following: false, place: null as PlaceId | null, wander: false,
  /** Holds the picture, for a photographer. */ still: false,
  /** The page this one began as, by the server's name for it, whether that has changed since, and when anyone last touched it. */ page: "", stale: false, touched: 0,
};

// ---------------------------------------------------------------- the frame around the town

const stage = document.querySelector<HTMLDivElement>(".stage")!;
const canvas = document.querySelector("canvas")!;
const over = document.querySelector<HTMLDivElement>(".over")!;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

const when = h("p", { class: "when" });
const status = h("p", { class: "status", "aria-live": "polite" });
const slips = h("div", { class: "slips", role: "log", "aria-label": "What's happening" });
const strip = h("nav", { class: "strip", "aria-label": "Everyone in Little Neap" });
const card = h("aside", { class: "card", "aria-label": "About someone" });
const tray = h("div", { class: "tray", role: "dialog", "aria-label": "Something for the town" });
const greeting = h("div", { class: "greeting", role: "dialog" });
const paperButton = h("button", { class: "folded", onclick: () => void paper.show(state.issue) });
const wander = h("button", { class: "tool", "aria-pressed": "false", onclick: () => setWander(!state.wander) }, "Show me round");
const tools = h("div", { class: "tools" }, h("button", { class: "tool strong", onclick: () => openTray() }, "Drop something in"), wander, h("button", { class: "tool", onclick: () => { letGo(); scene.lookAt(0, -4, 0); } }, "Whole town"), h("button", { class: "tool", onclick: () => openAbout() }, "About"));
card.hidden = tray.hidden = greeting.hidden = true;

/** On a phone a panel is a sheet from the foot, and the town keeps to the room above it. */
const lift = (): void => {
  const sheet = [greeting, tray, card].find((el) => !el.hidden);
  const wide = matchMedia("(min-width: 900px), (max-height: 500px)").matches;
  document.body.style.setProperty("--cover", sheet && !wide ? `${sheet.offsetHeight}px` : "0px");
};
const lifting = new ResizeObserver(lift);
for (const el of [greeting, tray, card]) lifting.observe(el);

/** The greeting has the page to itself. */
new MutationObserver(() => document.body.classList.toggle("greeted", !greeting.hidden)).observe(greeting, { attributes: true, attributeFilter: ["hidden"] });

const blank = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const pictures = new Map<string, string>();
const face = (id: string): HTMLImageElement => h("img", { src: pictures.get(id) ?? blank, alt: "", "data-face": id, draggable: "false" });

const paper = new Paper({
  link, face,
  visit: (id) => { paper.close(); choose(id); },
  closed: () => paperButton.focus({ preventScroll: true }),
  missing: () => { status.textContent = "Can't reach the paper just now"; },
});

document.body.append(h("header", { class: "mast" }, h("h1", null, "Little Neap"), when, status), slips, tools, paperButton, strip, card, tray, greeting, paper.el);

// ---------------------------------------------------------------- the scene

/** `?ratio=2` pins how finely it's printed, for taking pictures; otherwise that follows the frame rate. */
const pin = query.has("ratio") ? { ratio: Number(query.get("ratio")) || 1 } : undefined;
const scene: Scene = makePrintScene({ canvas, calm, onMoved: () => { if (state.following) { state.following = false; scene.follow(null); drawFollow(); } setWander(false); } }, pin);
scene.setPeople(IDS.map((id) => ({ id, look: CAST[id]!.look })));
const bodies = new Bodies();
const fit = (): void => scene.resize(stage.clientWidth, stage.clientHeight);
fit();

const marks = new Map<string, HTMLButtonElement>();
for (const id of IDS) {
  const button = h("button", { class: "who", onclick: () => choose(id), title: `${CAST[id]!.name}, ${CAST[id]!.job}` }, face(id), h("span", null, CAST[id]!.short));
  marks.set(id, button);
  strip.append(button);
}
scene.portraits(144, (id, url) => { pictures.set(id, url); for (const img of document.querySelectorAll<HTMLImageElement>(`img[data-face="${id}"]`)) img.src = url; });

// ---------------------------------------------------------------- following people

function letGo(): void { state.following = false; scene.follow(null); scene.openRoof(null); drawFollow(); }

function choose(id: string): void {
  state.who = id;
  state.place = null;
  state.following = true;
  setWander(false);
  tray.hidden = greeting.hidden = true;
  scene.follow(id);
  for (const [who, el] of marks) el.classList.toggle("on", who === id);
  marks.get(id)!.scrollIntoView({ block: "nearest", inline: "center", behavior: calm ? "auto" : "smooth" });
  tab = "now";
  void drawCard(true);
}

function shut(): void {
  if (!paper.el.hidden) return paper.close();
  if (!tray.hidden) { tray.hidden = true; return; }
  if (!greeting.hidden) { greeting.hidden = true; return; }
  if (!card.hidden) { card.hidden = true; document.body.classList.remove("reading"); state.who = null; state.place = null; for (const el of marks.values()) el.classList.remove("on"); letGo(); }
}

/** The way in, for anyone who can't tap a roof. */
const inside = (id: string): HTMLElement | null => { const s = state.people[id]; return s?.inside && !s.go ? h("button", { class: "tool follow", onclick: () => openPlace(s.place) }, "Who else is in") : null; };

let tab: "now" | "diary" | "ties" | "talk" = "now";

const followButton = h("button", { class: "tool strong follow", onclick: () => { if (state.who) { state.following = true; scene.follow(state.who); drawFollow(); } } }, "Follow");
const drawFollow = (): void => { followButton.hidden = state.following; };

const stamp = (t: number): string => `${dayOf(t) === dayOf(state.t) ? "Today" : dayOf(t) === dayOf(state.t) - 1 ? "Yesterday" : dateOf(dayOf(t)).split(",")[0]}, ${clockOf(t)}`;
const nameButton = (id: string): HTMLElement => h("button", { class: "name", onclick: () => choose(id) }, CAST[id]!.short);

/** On a desk the pane scrolls under the rest; on a phone the whole card does, and only the tabs stay put. */
const scroller = (): HTMLElement | null => (getComputedStyle(card).overflowY === "auto" ? card : card.querySelector<HTMLElement>(".pane"));
const toEnd = (): void => { const el = scroller(); if (el) el.scrollTop = el.scrollHeight; };

async function drawCard(fresh = false): Promise<void> {
  const id = state.who;
  if (!id) return;
  const got = await link.card(id).catch(() => null);
  if (state.who !== id) return;
  if (!got) {
    if (!fresh) return;
    card.hidden = false;
    document.body.classList.add("reading");
    swap(card, h("div", { class: "head" }, face(id), h("div", null, h("h2", null, CAST[id]!.name), h("p", { class: "job" }, CAST[id]!.job)), h("button", { class: "shut", onclick: shut, "aria-label": "Close" }, "×")), h("p", { class: "pane quiet" }, "Can't reach the town just now."));
    return;
  }

  const p = CAST[id]!;
  const first = card.hidden || fresh;
  card.hidden = false;
  document.body.classList.add("reading");
  const typed = card.querySelector<HTMLInputElement>("input")?.value ?? "";
  const typing = document.activeElement?.closest(".card input") !== null && document.activeElement !== null;
  const old = scroller();
  const scroll = old?.scrollTop ?? 0;
  const atEnd = !old || old.scrollHeight - old.clientHeight - scroll < 30;
  const same = !first && card.dataset.tab === tab;
  card.dataset.tab = tab;
  // Redrawn while someone's on it with the keyboard, it gives them their place back.
  const stops = () => [...card.querySelectorAll<HTMLElement>("button, input")].filter((el) => !el.hidden);
  const held = stops().indexOf(document.activeElement as HTMLElement);
  const name = document.activeElement?.textContent;
  const tabs = (["now", "diary", "ties", "talk"] as const).map((name) => h("button", { role: "tab", "aria-selected": String(tab === name), class: tab === name ? "tab on" : "tab", onclick: () => { tab = name; void drawCard(); } }, { now: "Lately", diary: "Diary", ties: "Others", talk: "Talk" }[name]));
  swap(card,
    h("div", { class: "head" }, face(id), h("div", null, h("h2", null, p.name), h("p", { class: "job" }, `${p.job}, ${p.age}`)), h("button", { class: "shut", onclick: shut, "aria-label": "Close" }, "×")),
    h("p", { class: "portrait" }, p.portrait),
    h("p", { class: "doing" }, `${p.they === "she" ? "She's" : "He's"} ${got.doing}, ${got.mood}.`, " ", inside(id), followButton),
    got.mind ? h("p", { class: "mind" }, got.mind) : null,
    h("div", { class: "tabs", role: "tablist" }, tabs),
    h("div", { class: "pane", role: "tabpanel" }, pane(got)));
  drawFollow();
  if (held >= 0 && !typing) (stops().find((el) => el.textContent === name && name) ?? stops()[held])?.focus({ preventScroll: true });
  const box = scroller()!;
  const top = box === card ? Math.min(scroll, card.querySelector<HTMLElement>(".tabs")!.offsetTop) : 0;
  box.scrollTop = first ? 0 : tab === "talk" && (!same || atEnd) ? box.scrollHeight : same ? scroll : top;
  if (tab === "talk") {
    const input = card.querySelector("input");
    if (input) { input.value = typed; if (typing) input.focus({ preventScroll: true }); }
  }
}

function pane(c: Card): (Node | null)[] {
  const p = CAST[c.id]!;
  const he = p.they === "she" ? "She" : "He";
  switch (tab) {
    case "now": return [h("p", { class: "hook" }, c.hook), h("h3", null, `What ${p.short} knows`),
      ...c.known.map((k) => h("div", { class: k.secret ? "known secret" : "known" }, h("p", { class: "label" }, stamp(k.t), k.how === "heard" && k.from ? [", from ", nameButton(k.from)] : k.how === "saw" ? `, ${he.toLowerCase()} saw it` : "", k.secret ? ". Nobody else is to know" : ""), h("p", null, k.said))),
      c.known.length ? null : h("p", { class: "quiet" }, "Nothing worth telling, these last few days.")];
    case "diary": return c.diary.length ? c.diary.map((d) => h("div", { class: "entry" }, h("p", { class: "label" }, dateOf(d.day)), h("p", null, d.text))) : [h("p", { class: "quiet" }, "Nothing written yet.")];
    case "ties": return c.ties.map((t) => h("div", { class: "tie" }, h("button", { class: "face", onclick: () => choose(t.id), "aria-label": CAST[t.id]!.name }, face(t.id)),
      h("div", null, h("p", null, `${p.short} ${/^(married|engaged|walking|in love)/.test(t.how) ? "is " : ""}${t.how} `, nameButton(t.id), "."), h("span", { class: "warm", style: `--w:${t.warm}` }), t.note ? h("p", { class: "note" }, t.note) : null)));
    case "talk": {
      const input = h("input", { type: "text", maxlength: "300", placeholder: `Say something to ${p.short}`, "aria-label": `Say something to ${p.short}`, autocomplete: "off" });
      const send = h("button", { class: "tool strong", type: "submit" }, "Say it");
      const last = h("p", { class: "quiet" });
      const form = h("form", { class: "say", onsubmit: (e: Event) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) return;
        input.value = "";
        send.disabled = true;
        list.append(h("p", { class: "you" }, text));
        last.textContent = `${p.short} is thinking.`;
        toEnd();
        void link.say(c.id, text).then((got) => {
          last.textContent = got.why ?? "";
          if (got.say) list.append(h("p", { class: "they" }, got.say));
          bubble(c.id, got.say);
        }, () => { last.textContent = "The words didn't get there. Try again."; }).finally(() => { send.disabled = false; toEnd(); });
      } }, input, send);
      const list = h("div", { class: "chat" }, c.chat.length ? c.chat.map((x) => h("p", { class: x.you ? "you" : "they" }, x.say)) : h("p", { class: "quiet" }, `You're a visitor here. ${p.short} will stop for a word, and may take it to heart.`));
      return [list, last, form];
    }
  }
}

let said: { id: string; text: string; until: number } | null = null;
function bubble(id: string, text: string | undefined): void { if (text) said = { id, text, until: performance.now() + 3000 + text.length * 55 }; }

// ---------------------------------------------------------------- a place

function openPlace(place: PlaceId): void {
  state.who = null;
  state.place = place;
  for (const el of marks.values()) el.classList.remove("on");
  state.following = false;
  scene.follow(null);
  const p = PLACE[place];
  scene.lookAt(p.x, p.z, p.open ? 0.55 : 0.78);
  scene.openRoof(p.open ? null : place);
  drawPlace();
}

function drawPlace(): void {
  const place = state.place;
  if (!place) return;
  const here = IDS.filter((id) => state.people[id]?.place === place && !state.people[id]!.go);
  card.hidden = false;
  delete card.dataset.tab;
  document.body.classList.add("reading");
  swap(card, h("div", { class: "head" }, h("div", null, h("h2", null, PLACE[place].name.replace(/^the /, "The ")), h("p", { class: "job" }, here.length ? `${here.length} here now` : "Nobody here just now")), h("button", { class: "shut", onclick: shut, "aria-label": "Close" }, "×")),
    h("div", { class: "pane" }, here.map((id) => h("div", { class: "tie" }, h("button", { class: "face", onclick: () => choose(id), "aria-label": CAST[id]!.name }, face(id)), h("p", null, nameButton(id), ` is ${state.people[id]!.label}.`)))));
}

// ---------------------------------------------------------------- dropping something in

function openTray(): void {
  greeting.hidden = true;
  const say = h("p", { class: "quiet", "aria-live": "polite" }, "It will really happen, and they'll make of it what they will.");
  const put = (kind: string, note?: string) => link.drop(kind, note).then((got) => { say.textContent = got.said ?? got.why ?? ""; say.classList.toggle("done", Boolean(got.said)); if (got.said) { setTimeout(() => { tray.hidden = true; }, 2600); const close = SPOT[kind]; if (close !== undefined && got.at) { letGo(); card.hidden = true; document.body.classList.remove("reading"); scene.lookAt(got.at.x, close ? got.at.z - (kind === "whale" ? 5 : 0) : -4, close); } } }, () => { say.textContent = "It didn't get there. Try again."; });
  const note = h("input", { type: "text", maxlength: "140", placeholder: "What does the note say?", "aria-label": "What the note says", autocomplete: "off" });
  swap(tray, h("div", { class: "head" }, h("h2", null, "Drop something in"), h("button", { class: "shut", onclick: shut, "aria-label": "Close" }, "×")), say,
    h("form", { class: "say", onsubmit: (e: Event) => { e.preventDefault(); void put("note", note.value); } }, note, h("button", { class: "tool strong", type: "submit" }, "Pin it up")),
    h("div", { class: "drops" }, DROPS.filter((d) => d.kind !== "note").map((d) => h("button", { class: "drop", onclick: () => void put(d.kind) }, h("b", null, d.name), h("span", null, d.blurb)))));
  tray.hidden = false;
  // A phone would cover the list with its keyboard.
  if (matchMedia("(pointer: fine)").matches) note.focus({ preventScroll: true });
}
/** How close to look at each: some need room round them. */
const SPOT: Record<string, number> = { whale: 0.42, balloon: 0.4, fire: 0.4, goose: 0.62, marrow: 0.66, fiddler: 0.7, crate: 0.6, note: 0.7, purse: 0.8, lights: 0 };

let mindLine = "";
function openAbout(): void {
  const pace = (["slow", "even", "brisk"] as Pace[]).map((p) => h("button", { class: state.pace === p ? "tool strong" : "tool", "aria-pressed": String(state.pace === p), onclick: () => { state.pace = p; void link.pace(p); openAbout(); } }, { slow: "Unhurried", even: "As it comes", brisk: "Brisk" }[p]));
  swap(tray, h("div", { class: "head" }, h("h2", null, "About Little Neap"), h("button", { class: "shut", onclick: shut, "aria-label": "Close" }, "×")),
    h("p", null, "Sixteen people, one harbour. Work, weather, money, hunger and grudges run by themselves, so the town goes on whether or not you look. When something matters, a language model is asked what they'd say or do, and it can only choose things the town knows how to carry out. What the paper prints happened."),
    h("p", null, mindLine), h("h3", null, "Pace"), h("div", { class: "row" }, pace),
    h("p", { class: "quiet" }, "With somebody watching, a day takes about four hours, two, or forty minutes. With nobody watching, four times as long. Nights go by faster."),
    h("h3", null, "Finding your way"), h("p", { class: "quiet" }, "Drag to move, pinch or scroll to come closer, twist two fingers or drag with the right button to walk round. Tap a person to follow them, a roof to lift it. Escape goes back."));
  tray.hidden = false;
}

// ---------------------------------------------------------------- hello, and welcome back

async function greet(): Promise<void> {
  const seen = Number(memo.get("day") ?? "NaN");
  const day = dayOf(state.t);
  if (Number.isFinite(seen) && day - seen >= 2 && !query.has("quiet")) {
    const got = await link.since(seen).catch(() => null);
    if (got && got.lines.length) {
      swap(greeting, h("h2", null, `${got.days} days have gone by here`),
        h("ul", null, got.lines.map((l) => h("li", null, h("p", null, l.text), h("span", { class: "row" }, l.who.filter((id) => CAST[id]).slice(0, 3).map((id) => h("button", { class: "face", onclick: () => choose(id), "aria-label": `Find ${CAST[id]!.short}` }, face(id))))))),
        got.issues.length ? h("div", { class: "row back" }, got.issues.slice(0, 4).map((i) => h("button", { class: "issue", onclick: () => { greeting.hidden = true; void paper.show(i.no); } }, h("b", null, `No. ${i.no}`), h("i", null, i.head)))) : null,
        h("div", { class: "row" }, h("button", { class: "tool strong", onclick: () => { greeting.hidden = true; void paper.show(state.issue); } }, "Read today's paper"), h("button", { class: "tool", onclick: () => { greeting.hidden = true; } }, "Look for myself")));
      greeting.hidden = false;
    }
  } else if (!Number.isFinite(seen) && !query.has("quiet")) {
    const up = (id: string) => state.people[id] && !["sleep", "ill"].includes(state.people[id]!.kind);
    const three = ["koldo", "gunvor", "wilmot", "bastjan", "thirza", "nekane", "joaquim", "ewart", "ratna"].filter(up).slice(0, 3);
    swap(greeting, h("h2", null, "Sixteen people live here"), h("p", null, "They get on with it whether or not you're looking. Tomorrow's paper will say what came of today. Start with one of them."),
      h("div", { class: "starts" }, three.map((id) => h("button", { class: "start", onclick: () => choose(id) }, face(id), h("b", null, CAST[id]!.name), h("span", null, state.hooks[id] ?? CAST[id]!.hook)))),
      h("div", { class: "row" }, h("button", { class: "tool", onclick: () => { greeting.hidden = true; } }, "I'll look round myself")));
    greeting.hidden = false;
  }
  memo.set("day", String(day));
}

// ---------------------------------------------------------------- word from the town

const SKY_WORDS = (): string => { const s = state.sky; return s.snow > 0.3 ? "snow" : s.rain > 0.6 ? "heavy rain" : s.rain > 0.2 ? "rain" : s.fog > 0.45 ? "fog" : s.wind > 0.8 ? "a gale" : s.wind > 0.62 ? "windy" : s.cloud > 0.55 ? "grey" : "fine"; };

const slipped = new Set<number>();
function slip(n: NonNullable<Live["news"]>[number]): void {
  if (slipped.has(n.id)) return;
  slipped.add(n.id);
  const el = h("button", { class: "slip", onclick: () => { if (n.who[0] && state.people[n.who[0]]) choose(n.who[0]); else if (n.place) openPlace(n.place); } }, h("b", null, dayOf(n.t) === dayOf(state.t) ? clockOf(n.t) : `Yesterday, ${clockOf(n.t)}`), " ", n.said);
  slips.prepend(el);
  while (slips.children.length > 4) slips.lastElementChild!.remove();
  setTimeout(() => el.classList.add("old"), 28_000);
  setTimeout(() => el.remove(), 29_500);
}

let headAt = 0;
async function drawFolded(): Promise<void> {
  if (!state.issue || headAt === state.issue) return;
  const no = headAt = state.issue;
  paper.latest = no;
  const it = await link.paper(no).catch(() => null);
  if (!it) { headAt = 0; return; }
  const unread = Number(memo.get("read") ?? 0) < no;
  swap(paperButton, h("span", { class: "tiny" }, "The Morning Tide"), h("b", null, it.stories[0]?.head ?? ""), h("i", null, unread ? "Just in" : `No. ${no}`));
  paperButton.classList.toggle("new", unread);
}
paperButton.addEventListener("click", () => { memo.set("read", String(state.issue)); headAt = 0; void drawFolded(); });

function live(u: Live): void {
  const first = !state.heard;
  const drift = u.t - state.t;
  state.t = first || Math.abs(drift) > 1.6 ? u.t : state.t + drift * 0.25;
  state.rate = u.rate;
  if (u.people) Object.assign(state.people, u.people);
  if (u.talks) state.talks = u.talks;
  if (u.sky) state.sky = u.sky;
  if (u.pace) state.pace = u.pace;
  if (u.hooks) state.hooks = u.hooks;
  if (u.page) { state.stale = state.page !== "" && u.page !== state.page; state.page ||= u.page; }
  if (u.going) scene.setHappenings(u.going.filter((g) => g.from <= u.t + 1));
  if (u.works) scene.setWorks(u.works.map((w) => ({ kind: w.kind, x: WORK_AT[w.kind][0], z: WORK_AT[w.kind][1], done: w.done })));
  if (u.issue !== undefined) { state.issue = u.issue; void drawFolded(); }
  if (u.mind) {
    const m = u.mind;
    status.textContent = m.state === "thinking" ? `Thinking about ${m.about}` : m.state === "away" ? "The model isn't answering, so they're using their own wits" : "";
    mindLine = m.state === "none" ? "No model is connected, so everyone's words are ones written for them beforehand." : `The model is ${m.model || "not known yet"}. ${m.state === "away" ? "It isn't answering just now." : m.seconds ? `A thought takes it about ${m.seconds} seconds, and the town keeps to that pace.` : ""}`;
  }
  if (u.news) for (const n of u.news.slice(-4)) slip(n);
  if (first) { state.heard = true; document.body.classList.add("ready"); again(); }
  // The whole picture comes to someone just arrived, or back after the page was out of sight.
  if (u.hooks) void greet();
  if (u.people && state.place) drawPlace();
}

// ---------------------------------------------------------------- every frame

const sky: Sky = { minute: 600, season: 0, cloud: 0.2, rain: 0, snow: 0, fog: 0, wind: 0.3 };
const speech = Array.from({ length: 4 }, () => { const el = h("div", { class: "speech" }); el.hidden = true; over.append(el); return { el, text: "" }; });
const chatter = Array.from({ length: 6 }, () => { const el = h("div", { class: "murmur" }, "…"); el.hidden = true; over.append(el); return el; });
let lastFrame = performance.now();
let slow = 0;

const WEIGHT: Record<string, number> = { small: 1, news: 2, invite: 3, favour: 3, secret: 5, truth: 6, quarrel: 7, confront: 7, apologise: 7, confess: 9, propose: 9, part: 9 };

function drawSpeech(now: number): void {
  const talks = state.talks.filter((k) => state.t >= k.t0 && state.t < k.t1 + 0.4);
  const mine = (k: (typeof talks)[number]) => state.who !== null && (k.a === state.who || k.b === state.who);
  const list = talks.map((k) => ({ k, line: lineAt(k, state.t) })).filter((x) => x.line).sort((x, y) => Number(mine(y.k)) - Number(mine(x.k)) || (WEIGHT[y.k.matter] ?? 2) - (WEIGHT[x.k.matter] ?? 2) || y.k.id - x.k.id);
  let used = 0;
  let quiet = 0;
  const boxes: [number, number, number, number][] = [];
  const draw = (id: string, text: string, loud: boolean): void => {
    const at = scene.headOf(id);
    if (!at) return;
    const slot = speech[used];
    if (!slot || !loud) { const m = chatter[quiet++]; if (m) { m.hidden = false; m.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`; } return; }
    used++;
    if (slot.text !== `${id}:${text}`) { slot.text = `${id}:${text}`; swap(slot.el, h("b", null, CAST[id]!.short), h("span", null, text)); }
    slot.el.hidden = false;
    const w = slot.el.offsetWidth;
    const hh = slot.el.offsetHeight;
    const x = Math.max(6, Math.min(stage.clientWidth - w - 6, at.x - w / 2));
    let y = at.y - hh - 12;
    for (const [bx, by, bw, bh] of boxes) if (x < bx + bw && x + w > bx && y < by + bh + 6 && y + hh > by) y = by - hh - 8;
    y = Math.max(stage.clientWidth < 700 && state.who ? 40 : 6, y);
    boxes.push([x, y, w, hh]);
    slot.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    slot.el.style.setProperty("--tail", `${Math.max(12, Math.min(w - 12, at.x - x)).toFixed(0)}px`);
  };
  if (said && now < said.until) draw(said.id, said.text, true); else said = null;
  const most = state.who ? 2 : stage.clientWidth < 700 ? 1 : 2;
  list.forEach(({ k, line }, i) => draw(line!.who, line!.say, mine(k) || (!state.who && i < most)));
  for (let i = used; i < speech.length; i++) speech[i]!.el.hidden = true;
  for (let i = quiet; i < chatter.length; i++) chatter[i]!.hidden = true;
}

const lit: Partial<Record<PlaceId, string>> = {};
function lamps(): void {
  const m = sky.minute;
  const dark = m < 370 || m > 1110 || sky.rain > 0.6 || sky.fog > 0.6;
  for (const key in PLACE) {
    const place = key as PlaceId;
    if (PLACE[place].open) continue;
    const inside = IDS.filter((id) => bodies.of(id).inside === place).map((id) => state.people[id]!);
    const awake = inside.some((s) => s.kind !== "sleep" && s.kind !== "ill");
    const working = IDS.some((id) => CAST[id]!.work === place && state.people[id]?.kind === "work" && state.people[id]!.place === place);
    const now = `${dark && awake ? 1 : 0}|${awake || (working && ["bakery", "smithy", "tavern"].includes(place)) ? 1 : 0}|${working || (place === "tavern" && within(m, 660, 15)) ? 1 : 0}`;
    if (lit[place] === now) continue;
    lit[place] = now;
    const [l, s, o] = now.split("|").map(Number) as [number, number, number];
    scene.setBuilding(place, { lit: l, smoke: s, open: o === 1 });
  }
}

const ease = (from: number, to: number, by: number): number => from + (to - from) * by;

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!state.still) step(now);
}

function step(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  state.t += dt * state.rate;
  if (!state.heard || (paper.open && innerWidth < 900)) return;
  sky.minute = minuteOf(state.t);
  sky.season = ((state.t / DAY) / SEASON_DAYS) % 4;
  for (const key of ["cloud", "rain", "snow", "fog", "wind"] as const) sky[key] = ease(sky[key], state.sky[key], Math.min(1, dt * 0.5));
  bodies.update(dt, state.t, state.rate, state.people, state.talks, sky);
  if (now - slow > 400) { slow = now; tellTime(); lamps(); lead(now); }
  scene.frame(now, sky, bodies.list);
  drawSpeech(now);
}

function tellTime(): void {
  const text = `${dateOf(dayOf(state.t))}, ${clockOf(state.t)}, ${SKY_WORDS()}`;
  if (when.textContent !== text) when.textContent = text;
  const m = minuteOf(state.t);
  document.body.classList.toggle("night", m < 330 || m > 1268);
}

// A resized canvas is a blank one until it's drawn again, so that happens at once.
new ResizeObserver(() => { fit(); step(performance.now()); }).observe(stage);

// ---------------------------------------------------------------- being shown round

let ledAt = -1e9;
function setWander(on: boolean): void {
  if (state.wander === on) return;
  state.wander = on;
  ledAt = -1e9;
  wander.setAttribute("aria-pressed", String(on));
  wander.classList.toggle("strong", on);
}
/** Goes from one thing to the next: words between people first, then whoever's up to something. */
function lead(now: number): void {
  if (!state.wander || now - ledAt < 17_000) return;
  ledAt = now;
  const talk = [...state.talks].filter((k) => k.t1 - state.t > 2).sort((x, y) => (WEIGHT[y.matter] ?? 2) - (WEIGHT[x.matter] ?? 2))[0];
  const about = IDS.filter((id) => { const s = state.people[id]!; return s.kind !== "sleep" && s.kind !== "ill" && !s.inside; });
  const id = talk ? (Math.random() < 0.5 ? talk.a : talk.b) : about[Math.floor(Math.random() * about.length)];
  if (!id) { scene.follow(null); scene.lookAt(0, -4, 0); return; }
  scene.follow(id);
}

// ---------------------------------------------------------------- hands

let down: { x: number; y: number; t: number } | null = null;
canvas.addEventListener("pointerdown", (e) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
canvas.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9 || performance.now() - down.t > 450) return;
  const hit = scene.pick(e.clientX, e.clientY);
  if (hit?.person) choose(hit.person);
  else if (hit?.place && !PLACE[hit.place].open) openPlace(hit.place);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") return shut();
  if (e.target instanceof HTMLInputElement || paper.open) return;
  if (e.target instanceof HTMLElement && e.target.role === "tab" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
    e.preventDefault();
    const tabs = [...card.querySelectorAll<HTMLElement>("[role=tab]")];
    const next = tabs[(tabs.indexOf(e.target) + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
    next.focus();
    next.click();
    return;
  }
  if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && state.who) { e.preventDefault(); const i = IDS.indexOf(state.who); choose(IDS[(i + (e.key === "ArrowRight" ? 1 : IDS.length - 1)) % IDS.length]!); }
});
setInterval(() => { if (state.who && !card.hidden && !document.hidden && tab !== "talk" && !paper.open) void drawCard(); }, 4000);
setInterval(() => { if (!document.hidden && state.heard) memo.set("day", String(dayOf(state.t))); }, 30_000);

// ---------------------------------------------------------------- a newer page

for (const kind of ["pointerdown", "keydown", "wheel", "input", "scroll"]) document.addEventListener(kind, () => { state.touched = performance.now(); }, { capture: true, passive: true });
/** After an upgrade an open page is yesterday's. It starts afresh once nobody would notice, and takes up where it was. */
setInterval(() => {
  if (!state.stale || document.body.classList.contains("lost")) return;
  const busy = paper.open || !tray.hidden || [...document.querySelectorAll("input")].some((el) => el.value);
  if (!document.hidden && performance.now() - state.touched < (busy ? 900_000 : 120_000)) return;
  try { sessionStorage.setItem("town.again", JSON.stringify({ who: state.following ? state.who : null, wander: state.wander })); } catch { /* it opens on the whole town */ }
  location.reload();
}, 5000);
function again(): void {
  try {
    const kept = sessionStorage.getItem("town.again");
    sessionStorage.removeItem("town.again");
    const was = JSON.parse(kept ?? "null") as { who: string | null; wander: boolean } | null;
    if (was?.who && CAST[was.who]) choose(was.who); else if (was?.wander) setWander(true);
  } catch { /* as above */ }
}

// ---------------------------------------------------------------- go

link.open(live, (gone) => { document.body.classList.toggle("lost", gone); if (gone) status.textContent = "Lost sight of the town. Looking for it again"; else if (status.textContent.startsWith("Lost")) status.textContent = ""; });
requestAnimationFrame(frame);

Object.assign(window, { town: { state, scene, bodies, link, choose, openPlace, step, paper } });

