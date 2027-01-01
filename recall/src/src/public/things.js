// A thing in the library, wherever it's shown: what it is, what can be done with it, and the way back from it.

import { MARKS, SHELVES, api, count, doing, go, h, host, icon, menu, read, state, sure, tell, to, touch, web, when, who, wrong } from "./core.js";
import { versions } from "./labels.js";

export const KINDS = { notes: "Notes", files: "Files", page: "Web pages", repo: "Repositories" };
/** Each kind by its name, or by a shorter one where all of them have to fit a phone. */
export const nameOf = (k) => ({ page: [h("span.desk", KINDS.page), h("span.phone", "Web")], repo: [h("span.desk", KINDS.repo), h("span.phone", "Code")] })[k] ?? KINDS[k] ?? "All";
/** A thing's own sign, so a note is told from a file at a glance. */
export const tile = (kind) => h(`span.tile.${kind}`, icon(kind));
/** What it is, in a word or two. `d` is a thing, a document or a result. */
export const what = (d) => (d.told ? "Remembered" : d.kind === "page" ? host(d.url || d.link || "") || "Web page" : d.kind === "repo" ? d.key || "Repository" : { pdf: "PDF", word: "Word file" }[d.type] ?? (d.kind === "notes" ? "Note" : "File"));

/** How a repository or a page is doing, as [words, what's wrong]. */
export function doingWell(s) {
  if (s.state === "waiting") return [s.docs ? "Waiting to be looked at again" : "Waiting to be read"];
  if (s.state === "reading") return [s.total ? `Reading, ${s.done.toLocaleString("en-GB")} of ${count(s.total, "file")}` : s.docs ? "Looking whether it has changed" : "Being fetched. What it says will show here by itself"];
  if (s.problem) return ["", s.problem];
  return [s.kind === "repo" ? `${count(s.docs - s.failed, "file")}, read ${when(s.checked)}` : `Read ${when(s.checked)}`];
}

const isWhole = (t) => t.kind === "page" || t.kind === "repo";
/** What can be done with it. A repository's files stand together, so those are only looked at. `gone` is called when it's removed. */
export function acts(t, gone = () => {}) {
  const inside = t.kind === "repo" && t.id, whole = isWhole(t);
  return [
    t.kind === "notes" && { words: t.about && !t.pieces ? "Write it" : "Edit", icon: "edit", href: to({ doc: t.id, edit: true }) },
    t.original || t.kind === "page" && web(t.url) && { words: "Open the page", icon: "out", href: t.url, out: true },
    t.kind === "notes" && !t.told && { words: "Earlier versions", icon: "past", run: () => versions(t) },
    state.all && !t.told && !t.about && !inside && { words: "Move", icon: "move", run: () => move(t) },
    whole && !inside && { words: "Check for changes", icon: "again", run: () => api.refresh(t.source).then(touch, wrong) },
    !t.about && !inside && { words: "Remove", icon: "remove", danger: true, run: async () => {
      // A note or a file can come back, so nobody is asked first.
      if (whole && !(await sure(`Remove “${short(t.title)}”?`, "Remove", "It goes from Recall. The original isn't touched.", true))) return;
      const undo = () => api.restore(t.id).then(touch).then(() => tell("It's back."), wrong);
      try { await (whole ? api.removeSource(t.source) : api.removeDoc(t.id)); await touch(); tell(whole || !state.all ? "Removed." : "Removed. It's in Settings for 30 days.", 8000, !whole && ["Undo", undo]); gone(); } catch (error) { wrong(error); }
    } },
  ].filter(Boolean);
}
const short = (title) => (title.length > 60 ? `${title.slice(0, 57).trimEnd()}…` : title);

/** To another shelf: which one is said in words, with who reads it, and nothing happens till it's chosen and moved. */
async function move(t) {
  let next = t.shelf;
  const picks = (yes) => { yes.disabled = true; return h("div", SHELVES.map((name, i) => h("label.pick", h("input", { type: "radio", name: "shelf", checked: i === t.shelf, onchange: () => { next = i; yes.disabled = i === t.shelf; yes.textContent = yes.disabled ? "Move" : `Move to ${name}`; } }), icon(MARKS[i]), h("span", h("b", name), h("small", i === t.shelf ? "It's here now" : who(i)))))); };
  if (await sure(`Move “${short(t.title)}”`, "Move", picks)) moveTo(t, next);
}
export async function moveTo(t, shelf, back = false, saved = "") {
  const whole = isWhole(t), had = whole ? t.source : t.id, was = t.shelf;
  try {
    const { id } = await (whole ? api.moveSource(had, shelf) : api.moveDoc(had, shelf));
    await touch();
    // The same thing stood there already, and it's that one now.
    if (id !== had) { if (/^#docs?=/.test(location.hash)) go(whole ? { docs: id } : { doc: id }, true); return tell(`It was in ${SHELVES[shelf]} already, so there's one of it now.`); }
    tell(`${saved ? "Saved, and moved" : "Moved"} ${back ? "back " : ""}to ${SHELVES[shelf]}.`, 8000, !back && ["Undo", () => moveTo({ ...t, shelf }, was, true)]);
  } catch (error) { wrong(error); }
}

/**
 * The way back, and what can be done here: the first thing and Move in words, and the rest behind three dots. On a phone Move
 * is there too. The name comes in between once it has scrolled away.
 */
export function bar(home, all, name, id, also = null) {
  const [one, ...more] = all, move = more.find((a) => a.icon === "move"), rest = more.filter((a) => a !== move);
  return h("div.bar", { id }, h("a.back", { href: to(history.state?.from == null ? home : read(history.state.from)), onclick: (e) => { if (history.state?.from != null) { e.preventDefault(); history.back(); } } }, icon("back"), h("span", "Back")), h("b.passing", { "aria-hidden": "true" }, name), also,
    h("a.icon.phone", { href: "#q=", "aria-label": "Search" }, icon("search")), one && doing("plain", one), move && h("div.desk", doing("plain", move)), rest.length > 0 ? menu(`More for ${name}`, [move && { ...move, phone: true }, ...rest].filter(Boolean)) : move && h("div.phone", menu(`More for ${name}`, [move])));
}
/** Says when the name over a page has scrolled under its bar. */
const under = new IntersectionObserver(([{ target, isIntersecting, boundingClientRect: { height, top } }]) => { if (height) target.closest("section").querySelector(".bar").classList.toggle("past", !isIntersecting && top < innerHeight / 2); }, { rootMargin: "-90px 0px 0px" });
export const follow = (h1) => { under.disconnect(); under.observe(h1); };
/** Where a thing has its place, for one that was opened by its address. */
export const homeOf = (t) => (t.kind === "repo" && t.id ? { docs: t.source } : { shelf: t.shelf });
/** The way to a file of a repository, at a line. */
export const github = (d, line) => { const [, repo, ref = "HEAD"] = /^([^@:]+)(?:@([^:]+))?/.exec(d.url) ?? [], part = (s) => encodeURIComponent(s.toWellFormed()); return `https://github.com/${repo}` + (d.key ? `/blob/${d.commit || ref.split("/").map(part).join("/")}/${d.key.split("/").map(part).join("/")}${d.type === "markdown" ? "?plain=1" : ""}#L${line}` : ""); };
