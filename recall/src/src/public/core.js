// What every view uses: the API, the state of the library, the address bar, and the few things that are drawn everywhere.

const { default: live } = await import(new URLSearchParams(location.search).get("source") === "sample" ? "./sample.js" : "./live.js");
export const api = live;
export const $ = (id) => document.getElementById(id);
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

const PATHS = {
  label: "M4 4.5h7.5l8.5 8.5-7 7-8.5-8.5zM8.2 8.7h.01", plug: "M9 3.5v5M15 3.5v5M6.5 8.5h11v3a5.5 5.5 0 01-11 0zM12 17v3.5", past: "M4.5 12a7.5 7.5 0 112.2 5.3M4.5 19.5v-5h5",
  all: "M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5", mine: "M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c.5-4 3.5-6 7.5-6s7 2 7.5 6",
  apps: "M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z", house: "M3.5 11.5L12 4l8.5 7.5M6 9.5V20h12V9.5M10 20v-5.5h4V20",
  notes: "M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 8.5h7M8.5 12h4", files: "M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5", page: "M12 20.5a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM3.5 12h17M12 3.5c5 5.5 5 11.5 0 17M12 3.5c-5 5.5-5 11.5 0 17", repo: "M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5",
  add: "M12 5v14M5 12h14", search: "M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20.5 20.5", back: "M14.5 5.5L8 12l6.5 6.5", next: "M9.5 5.5L16 12l-6.5 6.5", down: "M6 9.5l6 6 6-6", up: "M6 14.5l6-6 6 6", x: "M6 6l12 12M18 6L6 18", more: "M5.5 12h.01M12 12h.01M18.5 12h.01",
  edit: "M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5zM13.5 7l3.5 3.5", move: "M3.5 18.5v-13h6l2 2.5h9v10.5zM9 13.2h6.5M13 10.5l2.7 2.7L13 16", remove: "M4.5 6.5h15M9.5 6V4h5v2M6.5 6.5l1 13.5h9l1-13.5M10.2 10v6.5M13.8 10v6.5", out: "M13.5 4.5h6v6M19.5 4.5L11 13M17.5 14v5.5h-13v-13H10", save: "M12 4v11M7.5 11l4.5 4.5 4.5-4.5M4.5 19.5h15",
  again: "M19.5 12a7.5 7.5 0 11-2.2-5.3L19.5 9M19.5 4v5h-5", settings: "M10.2 5.6L10.5 3.3L13.5 3.3L13.8 5.6L15.3 6.3L17.1 4.8L19.2 6.9L17.7 8.7L18.4 10.2L20.7 10.5L20.7 13.5L18.4 13.8L17.7 15.3L19.2 17.1L17.1 19.2L15.3 17.7L13.8 18.4L13.5 20.7L10.5 20.7L10.2 18.4L8.7 17.7L6.9 19.2L4.8 17.1L6.3 15.3L5.6 13.8L3.3 13.5L3.3 10.5L5.6 10.2L6.3 8.7L4.8 6.9L6.9 4.8L8.7 6.3zM12 14.8a2.8 2.8 0 100-5.6 2.8 2.8 0 000 5.6z", lock: "M6 10.5h12v9.5H6zM8.5 10.5V8a3.5 3.5 0 017 0v2.5", unlock: "M6 10.5h12v9.5H6zM8.5 10.5V8a3.5 3.5 0 016.7-1.5", ask: "M4 5h16v11.5h-8L7.5 20.5v-4H4zM9.8 9a2.2 2.2 0 113 2c-.6.2-.8.6-.8 1M12 14h.01",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", "aria-hidden": "true", class: `i i-${name}` })) svg.setAttribute(k, v);
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

/** An address of the web, and nothing for any other. */
export const web = (url) => (/^https?:\/\//i.test(url) ? url : "");
/** A link that leaves, or nothing where the address isn't one of the web. */
export const away = (name, href, ...inside) => (web(href) ? h(name, { href, target: "_blank", rel: "noopener noreferrer" }, inside) : null);

/** Text with marks in it, as nodes. */
export function marked(text, marks) {
  const out = [];
  let at = 0;
  for (const [s, e] of marks) { if (s > at) out.push(text.slice(at, s)); out.push(h("mark", text.slice(s, e))); at = e; }
  out.push(text.slice(at));
  return out;
}

/** Puts the keyboard there, but never takes it from someone who's at the search. */
export const focus = (el) => { if (document.activeElement !== $("q")) el?.focus({ preventScroll: true }); };

/** Something to do, as { words, icon, run or href, out, danger, phone }: a button, or a link. */
export const doing = (name, a) => h(`${a.href ? "a" : "button"}.${name}${a.danger ? ".danger" : ""}${a.phone ? ".phone" : ""}`, a.href ? { href: a.href, ...(a.out && { target: "_blank", rel: "noopener noreferrer" }) } : { type: "button", onclick: a.run }, icon(a.icon), h("span", a.words));
/** The same behind three dots. */
export function menu(name, acts) {
  const list = h("div.list", { hidden: true }, acts.map((a) => doing("item", a)));
  const b = h("button.icon", { type: "button", "aria-label": name, title: "More", "aria-expanded": "false", onclick: () => open(list.hidden) }, icon("more")), el = h("div.menu", b, list);
  const shown = () => [...list.children].filter((a) => a.offsetParent);
  const open = (yes) => { list.hidden = !yes; b.setAttribute("aria-expanded", String(yes)); if (yes) { list.classList.toggle("above", b.getBoundingClientRect().bottom + list.offsetHeight + 80 > innerHeight); shown()[0].focus({ preventScroll: true }); } };
  list.addEventListener("click", () => open(false));
  // Safari gives a button no focus for a click, and would take it from the menu instead, which then closes under the finger.
  el.addEventListener("mousedown", (e) => e.preventDefault());
  el.addEventListener("focusout", (e) => { if (!el.contains(e.relatedTarget)) open(false); });
  el.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    const all = shown(), way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === "Escape") { open(false); b.focus(); } else if (way) all[(all.indexOf(document.activeElement) + way + all.length) % all.length].focus(); else return;
    e.preventDefault(); e.stopPropagation();
  });
  return el;
}

/** Someone is choosing from a menu in there, so it isn't drawn anew just now. */
export const choosing = (el) => Boolean(el?.querySelector(".menu .list:not([hidden])"));

/** Asks before it goes on: true once they've said `yes`. `inside` can change the button it's given. */
export const sure = (title, yes, inside, danger = false) => new Promise((done) => {
  const go = h(`button.solid${danger ? ".danger" : ""}`, { type: "button", onclick: () => { done(true); el.close(); } }, yes);
  const el = h("dialog", { "aria-label": title, onclose: () => { done(false); el.remove(); }, onclick: (e) => { if (e.target === el) el.close(); } },
    h("div", h("h2", title), typeof inside === "function" ? inside(go) : h("p", inside), h("div.end", h("button.plain", { type: "button", onclick: () => el.close() }, "Cancel"), go)));
  document.body.append(el);
  el.showModal();
});

// --- The shelves -----------------------------------------------------------------------------------------------------

/** From the one only you read to the one everybody does, by their numbers. */
export const SHELVES = ["Mine", "My apps", "The house"], MARKS = ["mine", "apps", "house"], HOUSE = 2;
/** Who reads it. Until there's a password that's more people than its name says, and that's said too. */
export const who = (shelf) => ["Only you", "You and apps that work only for you", "Everyone at home, and the apps that talk to them"][shelf] + (shelf < HOUSE && !state?.locked ? ", but there's no password yet" : "");
/** What it's for, which says who reads it as well. */
export const FOR = ["For what only you should read.", "For you, and for apps that work only for you, such as an assistant of your own. Apps that talk to everyone at home can't read it.", "For what everyone at home may read, and an app may say aloud."];
/** What's read on a label. Beside an app's stands a plug, which says that Recall itself recognised the app: no name that's typed gets one. */
export const isApp = (label) => Object.hasOwn(state?.apps ?? {}, label);
export const word = (label) => (isApp(label) ? state.apps[label] : label);
export const plug = () => h("span.plug", { role: "img", "aria-label": "an app", title: "Recall recognised this app by itself" }, icon("plug"));
export const reads = (label) => [word(label), isApp(label) && plug()];
export const onShelf = (shelf) => h("span.on", icon(MARKS[shelf]), SHELVES[shelf]);

// --- Words -----------------------------------------------------------------------------------------------------------

/** The page's words are English. Its figures and dates are written as they are where the browser is set to. */
const place = () => `en-${new Intl.Locale(new Intl.DateTimeFormat().resolvedOptions().locale).maximize().region}`;
export const figure = (n, as) => n.toLocaleString(place(), as);
export const dated = (ms, as) => new Date(ms).toLocaleString(place(), as);
export const count = (n, one, many = one + "s") => `${figure(n)} ${n === 1 ? one : many}`;
/** 20 minutes ago, yesterday, on Sunday, on 14 November. */
export function when(ms) {
  const minutes = (Date.now() - ms) / 6e4, days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 864e5), said = (as) => `on ${dated(ms, as)}`;
  if (minutes < 1.5) return "just now";
  if (minutes < 60) return `${Math.round(minutes)} minutes ago`;
  if (days < 1) return minutes < 90 ? "an hour ago" : `${Math.round(minutes / 60)} hours ago`;
  if (days < 7) return days === 1 ? "yesterday" : said({ weekday: "long" });
  return said({ day: "numeric", month: "long", ...(new Date(ms).getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
}
export const host = (url) => { try { return new URL(url).host.replace(/^www\./, ""); } catch { return url; } };

/** A name nobody else has. crypto.randomUUID is only there over https. */
export const uuid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
const stored = () => { try { return Object.keys(sessionStorage); } catch { return []; } }, GUEST = "guest ", named = (name) => (state?.all === false ? GUEST + name : name);
/** Words written and not yet sent, kept over a reload of this tab. Whoever isn't signed in has drafts of their own, and sees nothing of the others. */
export const draft = {
  get(name) { try { return sessionStorage.getItem(named(name)) ?? ""; } catch { return ""; } },
  set(name, text) { try { if (text) sessionStorage.setItem(named(name), text); else sessionStorage.removeItem(named(name)); } catch { /* a browser that keeps nothing */ } },
  /** Something was written while signed in, and isn't saved. */
  any: () => stored().some((name) => /^(?:add|link|note \d+)$/.test(name) && sessionStorage.getItem(name).trim()),
  /** Signing out takes those along. */
  drop() { for (const name of stored()) if (!name.startsWith(GUEST)) sessionStorage.removeItem(name); },
  /** Signing in keeps what was begun before it, unless there's something of one's own in that place. */
  adopt() { for (const name of stored()) if (name.startsWith(GUEST)) { const own = name.slice(GUEST.length); if (sessionStorage.getItem(own) === null) sessionStorage.setItem(own, sessionStorage.getItem(name)); sessionStorage.removeItem(name); } },
};

// --- The address -----------------------------------------------------------------------------------------------------

export const read = (hash) => Object.fromEntries(new URLSearchParams(hash.replace(/^#/, "")));
export const here = () => read(location.hash);
export const to = (params) => "#" + (Object.entries(params).filter(([k, v]) => v != null && (v !== "" || k === "q")).map(([k, v]) => (v === true ? k : `${k}=${encodeURIComponent(String(v).toWellFormed()).replace(/%3A/g, ":").replace(/%20/g, "+")}`)).join("&") || "all");
/** Each step of the history knows its number and the address it was reached from. `over` puts the next one in this one's place. */
export const steps = { over: null };
export const go = (params, over = false) => { if (over && to(params) !== location.hash) { steps.over = history.state; location.replace(to(params)); } else if (!over) location.hash = to(params); };
/** Changes where this is without a new step in the history. */
export const stay = (params) => history.replaceState(history.state, "", to(params));
/** Back to where this was reached from, or to `or` where it was opened by its address. */
export const leave = (or) => { if (history.state?.from != null) history.back(); else go(or, true); };

// --- The library's state -----------------------------------------------------------------------------------------------

export let state = null;
const listeners = new Set(), returned = new Set();
export const onState = (fn) => { listeners.add(fn); if (state) fn(state); };
/** Called when the server answers again after it didn't. */
export const onReturn = (fn) => returned.add(fn);
export const sourceOf = (id) => state.sources.find((s) => s.id === Number(id));
/** Something was added, changed or removed here, so what's on screen may be out of date. */
export const touch = () => { touch.times++; return poke(); };
touch.times = 0;

let timer, turn = 0, lost = false, hold;
/** Asks how things are, and then to be told when they're another way: the server keeps the question till then, or for half a minute. */
export async function poke(since = "") {
  clearTimeout(timer); hold?.abort();
  const mine = ++turn, { signal } = (hold = new AbortController());
  try {
    const s = await api.state(since, signal);
    if (mine !== turn) return;
    state = s;
    // The shelf of lines is called another way where an app asks for it by that name.
    for (const each of s.sources) if (each.told) each.title = "Remembered";
    if (lost) { lost = false; tell(""); for (const fn of returned) fn(); }
    for (const fn of listeners) fn(s);
  } catch { if (mine !== turn) return; gone(); }
  clearTimeout(timer);
  timer = lost ? setTimeout(poke, 2500) : setTimeout(poke, document.hidden ? 60_000 : 50, state.version);
}
function gone() { if (!lost) { lost = true; waiting(); } }
const waiting = () => tell(unsent.size ? "Recall isn't answering. What you wrote is kept here, and is sent when it's back." : "Recall isn't answering. It'll carry on by itself.", 0);

/** What was written while the server was away, and how to send it: that happens by itself when it's back. */
const unsent = new Map();
export function resend(name, send) { if (send) unsent.set(name, send); else unsent.delete(name); if (lost) waiting(); }
onReturn(() => { for (const [name, send] of [...unsent]) { unsent.delete(name); send(); } });

let quiet;
/** One quiet line at the foot. `ms` 0 keeps it. `then` is a button's words and what it does. */
export function tell(text, ms = 5000, then = null) {
  clearTimeout(quiet);
  put($("word"), h("span", text), then && h("button", { type: "button", onclick: () => { tell(""); then[1](); } }, then[0]));
  $("word").hidden = !text;
  if (text && ms) quiet = setTimeout(() => tell(""), ms);
}
/** What was said is about somewhere else. */
export const hush = () => { if (!lost) tell(""); };
/** What went wrong: the server's own sentence, or that it's away. */
export function wrong(error) {
  if (error.name === "AbortError") return;
  if (error.said) tell(error.message, 8000);
  else { gone(); clearTimeout(timer); timer = setTimeout(poke, 1500); }
}
