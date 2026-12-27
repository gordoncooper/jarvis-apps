// A thing in the library, wherever it's shown: what it is, what can be done with it, and the way back from it.

import { HOUSE, MARKS, SHELVES, api, away, count, doing, go, h, host, icon, menu, read, sourceOf, state, sure, tell, to, touch, when, who, wrong } from "./core.js";

export const KINDS = { notes: "Notes", files: "Files", page: "Web pages", repo: "Repositories" };
/** A thing's own sign, so a note is told from a file at a glance. */
export const tile = (kind) => h(`span.tile.${kind}`, icon(kind));
/** What it is, in a word or two. `d` is a thing, a document or a result. */
export const what = (d) => (d.told ? "Told to Jarvis" : d.kind === "page" ? host(d.url || d.link || "") || "Web page" : d.kind === "repo" ? d.key || "Repository" : { pdf: "PDF", word: "Word file" }[d.type] ?? (d.kind === "notes" ? "Note" : "File"));

/** How a repository or a page is doing, as [words, what's wrong]. */
export function doingWell(s) {
  if (s.state === "waiting") return [s.docs ? "Waiting to be looked at again" : "Waiting to be read"];
  if (s.state === "reading") return [s.total ? `Reading, ${s.done.toLocaleString("en-GB")} of ${count(s.total, "file")}` : s.docs ? "Looking whether it has changed" : "Being read now"];
  if (s.problem) return ["", s.problem];
  return [s.kind === "repo" ? `${count(s.docs - s.failed, "file")}, read ${when(s.checked)}` : `Read ${when(s.checked)}`];
}

const isWhole = (t) => t.kind === "page" || t.kind === "repo";
/** What can be done with it. A repository's files stand together, so those are only looked at. `gone` is called when it's removed. */
export function acts(t, gone = () => {}) {
  const inside = t.kind === "repo" && t.id, whole = isWhole(t);
  return [
    t.kind === "notes" && { words: t.about && !t.pieces ? "Write it" : "Edit", icon: "edit", href: to({ doc: t.id, edit: true }) },
    t.original || t.kind === "page" && { words: "Open the page", icon: "out", href: t.url, out: true },
    state.all && !t.told && !t.about && !inside && { words: "Move", icon: "move", run: () => move(t) },
    whole && !inside && { words: "Check for changes", icon: "again", run: () => api.refresh(t.source).then(touch, wrong) },
    !t.about && !inside && { words: "Remove", icon: "remove", danger: true, run: async () => {
      if (!(await sure(`Remove “${short(t.title)}”?`, "Remove", whole ? "It goes from Recall. The original isn't touched." : "It goes for good. There's no way to get it back.", true))) return;
      try { await (whole ? api.removeSource(t.source) : api.removeDoc(t.id)); await touch(); tell("Removed."); gone(); } catch (error) { wrong(error); }
    } },
  ].filter(Boolean);
}
const short = (title) => (title.length > 60 ? `${title.slice(0, 57).trimEnd()}…` : title);

/** To another shelf: which one is said in words, with who reads it, and nothing happens till it's chosen and moved. */
async function move(t) {
  let next = t.shelf;
  const picks = (yes) => { yes.disabled = true; return h("div", SHELVES.map((name, i) => h("label.pick", h("input", { type: "radio", name: "shelf", checked: i === t.shelf, onchange: () => { next = i; yes.disabled = i === t.shelf; yes.textContent = yes.disabled ? "Move" : `Move to ${name}`; } }), icon(MARKS[i]), h("span", h("b", name), h("small", i === t.shelf ? `It's here now. ${who(i)}` : who(i)))))); };
  if (await sure(`Move “${short(t.title)}”`, "Move", picks)) moveTo(t, next);
}
export async function moveTo(t, shelf, back = false) {
  const whole = isWhole(t), had = whole ? t.source : t.id, was = t.shelf;
  try {
    const { id } = await (whole ? api.moveSource(had, shelf) : api.moveDoc(had, shelf));
    await touch();
    // The same thing stood there already, and it's that one now.
    if (id !== had) { if (/^#docs?=/.test(location.hash)) go(whole ? { docs: id } : { doc: id }, true); return tell(`It was on ${SHELVES[shelf]} already, so there's one of it now.`); }
    tell(`${back ? "It's back on" : "Moved to"} ${SHELVES[shelf]}.`, 9000, !back && ["Undo", () => moveTo({ ...t, shelf }, was, true)]);
  } catch (error) { wrong(error); }
}

/** The way back, named for where it leads, and what can be done here: all in words on a desk, the first one and the rest behind three dots on a phone. */
export function bar(home, all, name, id) {
  const from = history.state?.from, p = from == null ? home : read(from);
  const words = "docs" in p ? sourceOf(p.docs)?.title ?? "Back" : "q" in p || "ask" in p ? "Results" : ["doc", "add", "settings"].some((k) => k in p) ? "Back" : state.all ? SHELVES[p.shelf] ?? "Everything" : SHELVES[HOUSE];
  return h("div.bar", { id }, h("a.back", { href: to(p), onclick: (e) => { if (from != null) { e.preventDefault(); history.back(); } } }, icon("back"), h("span", words)), h("a.icon.phone", { href: "#q=", "aria-label": "Search" }, icon("search")),
    all.map((a, i) => doing(`plain${i ? ".desk" : ""}`, a)), all.length > 1 && h("div.phone", menu(`More for ${name}`, all.slice(1))));
}
/** Where a thing has its place, for one that was opened by its address. */
export const homeOf = (t) => (t.kind === "repo" && t.id ? { docs: t.source } : { shelf: t.shelf });
/** The way to a file of a repository, at a line. */
export const github = (d, line) => { const [, repo, ref = "HEAD"] = /^([^@:]+)(?:@([^:]+))?/.exec(d.url) ?? [], part = (s) => encodeURIComponent(s.toWellFormed()); return `https://github.com/${repo}` + (d.key ? `/blob/${d.commit || ref.split("/").map(part).join("/")}/${d.key.split("/").map(part).join("/")}${d.type === "markdown" ? "?plain=1" : ""}#L${line}` : ""); };
