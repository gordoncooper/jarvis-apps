// Labels, the words someone puts on anything that's saved: which to show, which are on it, and one more. And what a note said before.

import { api, count, h, icon, isApp, plug, reads, state, sure, tell, touch, when, word, wrong } from "./core.js";

/** The list that's open, and the way to close it: there's one at a time. */
let shut = null;
addEventListener("pointerdown", (e) => { if (shut && !shut.el.contains(e.target)) shut(); });

/** A button and a list that drops from it. `fill` gives what stands in it, each time it opens, and gets the way to close it. */
function drop(name, face, fill, as) {
  const list = h("div.list.labels", { hidden: true }), button = h(as, { type: "button", "aria-label": name, "aria-expanded": "false", onclick: () => (list.hidden ? open() : close()) }, face), el = h("div.menu.left", button, list);
  const close = () => { if (!list.hidden) { list.hidden = true; button.setAttribute("aria-expanded", "false"); } if (shut === close) shut = null; };
  close.el = el;
  const open = async () => {
    let inside;
    try { inside = await fill(close); } catch (error) { return wrong(error); }
    shut?.();
    shut = close;
    list.replaceChildren(...[inside].flat());
    list.hidden = false; button.setAttribute("aria-expanded", "true");
    place();
    (list.querySelector("input") ?? list.querySelector("button"))?.focus({ preventScroll: true });
  };
  /** Under the button, or over it where there's more room. On a phone it's as wide as the page, and its list scrolls. */
  const place = () => {
    const { top, bottom, left } = button.getBoundingClientRect(), phone = innerWidth <= 760, foot = phone ? 72 : 12, over = bottom + list.offsetHeight + foot > innerHeight && top > innerHeight / 2;
    list.classList.toggle("above", over && !phone); list.classList.toggle("far", left + list.offsetWidth > innerWidth - 12);
    Object.assign(list.style, { maxHeight: `${Math.min(360, over ? top - 20 : innerHeight - bottom - foot)}px`, top: phone && !over ? `${bottom + 6}px` : "", bottom: phone && over ? `${innerHeight - top + 6}px` : "" });
  };
  el.addEventListener("focusout", (e) => { if (e.relatedTarget && !el.contains(e.relatedTarget)) close(); });
  el.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    const all = [...list.querySelectorAll("input, button")], way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === "Escape") { close(); button.focus(); } else if (way) all[(all.indexOf(document.activeElement) + way + all.length) % all.length].focus(); else return;
    e.preventDefault(); e.stopPropagation();
  });
  return el;
}

const sorted = (labels) => [...labels].sort((a, b) => word(a.name).localeCompare(word(b.name)));
/** Beside the kinds: which label, with how much has it here. `counted` asks for them, and `choose` gets the one that's wanted, or "". */
export const filter = (now, counted, choose) => drop(now ? `Label: ${word(now)}` : "Label", [icon("label"), now ? h("span", "label: ", h("b", reads(now))) : h("span", "Label"), icon("down")], async (close) => {
  const all = sorted((await counted()).labels.filter((l) => l.n)), pick = (name) => () => { close(); choose(name); };
  if (now && !all.some((l) => l.name === now)) all.push({ name: now, n: 0 });
  if (!all.length) return h("p.empty", "Nothing here has a label yet. Open anything and give it one.");
  return [now && h("button.item", { type: "button", onclick: pick("") }, icon("x"), h("span", "Any label")), now && state.all && h("button.item.danger", { type: "button", onclick: () => { close(); removeAll(now, choose); } }, icon("remove"), h("span", "Remove it and all that has it")),
    ...all.map((l) => h("button.item", { type: "button", "aria-pressed": String(l.name === now), onclick: pick(l.name === now ? "" : l.name) }, h("span", reads(l.name)), h("small", l.n.toLocaleString("en-GB"))))].filter(Boolean);
}, now ? "button.chip.chosen" : "button.chip");

/** A label with everything that has it, on every shelf. Each kind is said, since only notes and files come back. */
async function removeAll(label, choose) {
  try {
    const { kinds } = await api.things({ label, shelf: "", n: 1 }), { notes = 0, files = 0, page = 0, repo = 0 } = kinds, some = (...all) => all.filter(([n]) => n).map(([n, ...words]) => count(n, ...words)).join(" and "), back = some([notes, "note"], [files, "file"]), not = some([page, "web page"], [repo, "repository", "repositories"]);
    if (!(await sure(`Remove “${word(label)}” and all that has it?`, `Remove ${count(notes + files + page + repo, "thing")}`, [back && `${back} can come back, from Settings, for 30 days.`, not && `${not} can't${back ? "" : " come back"}, and would have to be added again by address.`].filter(Boolean).join(" "), true))) return;
    const { id } = await api.removeLabel(label);
    choose("");
    await touch();
    tell(back ? "Removed. It's in Settings for 30 days." : "Removed.", 8000, back && ["Undo", () => api.restore(id).then(touch).then(() => tell("It's back."), wrong)]);
  } catch (error) { wrong(error); }
}

/** On a card: two of them at most, the one that's looked for first, and how many more there are. */
export function tags(labels, now) {
  const all = [...labels].sort((a, b) => Number(b === now) - Number(a === now)), most = all.length > 2 && word(all[0]).length + word(all[1]).length > 16 ? 1 : 2, more = all.slice(most);
  return all.length > 0 && h("span.tags", { title: all.map(word).join(", ") }, all.slice(0, most).map((l) => h("span.tag", reads(l))), more.length > 0 && h("span.tag", `+${more.length}`));
}

const LONGEST = 40; // letters, as the server has them
/** What's on a thing, or will be on what's being added: take one off, put one on, or make a new one. `set` is told each change by itself, so nobody else's is undone. `shelf` is where a note is: there an app's label lets the app change it. */
export function editor(had, set, shelf = -1) {
  let on = [...had];
  const row = h("div.onit");
  const change = async (name, yes) => {
    const was = on;
    on = yes ? [...on, name] : on.filter((l) => l !== name);
    draw(); row.querySelector(".addl").focus({ preventScroll: true });
    const now = shelf > 0 ? (yes ? " may change this from now on." : " can't change this any more.") : !shelf && yes && " can't read what's on Mine, so it can't change this while it's here.";
    try { await set(name, yes, on); if (now && isApp(name)) tell(word(name) + now); } catch (error) { on = was; draw(); wrong(error); }
  };
  const draw = () => row.replaceChildren(...on.map((l) => h("span.tag.big", icon("label"), reads(l), h("button", { type: "button", "aria-label": `Take off ${word(l)}`, onclick: () => change(l, false) }, icon("x")))),
    drop("Add a label", [icon("add"), h("span", on.length ? "Label" : "Add a label")], async (close) => {
      let all = sorted((await api.labels({})).labels.filter((l) => !on.includes(l.name)));
      const box = h("input", { type: "text", maxlength: LONGEST, autocapitalize: "off", autocomplete: "off", placeholder: all.length ? "Find, or make a new one" : "Name it", "aria-label": "Label" }), some = h("div");
      const add = (name) => () => { close(); change(name, true); }, forget = (l) => async () => { try { await api.forgetLabel(l.name); } catch (error) { return wrong(error); } all = all.filter((o) => o !== l); show(); box.focus(); };
      const show = () => {
        const typed = box.value.trim().toLowerCase().replace(/\s+/g, " "), is = (l) => word(l.name) === typed, fit = all.filter((l) => word(l.name).includes(typed)).sort((a, b) => Number(is(b)) - Number(is(a)));
        some.replaceChildren(...fit.map((l) => h("div.lrow", h("button.item", { type: "button", onclick: add(l.name) }, h("span", reads(l.name)), h("small", shelf > 0 && isApp(l.name) ? "an app, it may change this" : l.n ? l.n.toLocaleString("en-GB") : "no association")),
          !l.n && h("button.icon", { type: "button", "aria-label": `Remove the label ${word(l.name)}`, title: "Remove this label", onclick: forget(l) }, icon("x")))),
          ...(typed && !all.some(is) && !on.some((l) => word(l) === typed) ? [h("button.item", { type: "button", onclick: add(typed) }, icon("add"), h("span", `Make “${typed}”`))] : []), !all.some(is) && on.some((l) => word(l) === typed) ? h("p.empty", "It has that one already.") : "");
      };
      box.addEventListener("input", show);
      box.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); e.stopPropagation(); if (box.value.trim()) some.querySelector("button")?.click(); } });
      show();
      return [box, some];
    }, "button.addl"));
  draw();
  return row;
}

/** What a note said before, who wrote that, and the way back to it. */
export async function versions(d) {
  let all, was, chosen;
  const pane = h("pre.old", { tabindex: 0 }), list = h("ul.vers"), box = h("div");
  const pick = (v) => { chosen = v; pane.textContent = v.text; [...list.children].forEach((li, i) => li.firstChild.setAttribute("aria-pressed", String(all[i] === v))); };
  const draw = async () => {
    ({ versions: all, changed: was } = await api.versions(d.id));
    list.replaceChildren(...all.map((v) => h("li", h("button.item", { type: "button", onclick: () => pick(v) }, h("span", new Date(v.at).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })), h("small", "by ", v.app ? [v.app, plug()] : "a person", ` · ${when(v.at).replace(/^on /, "")}`)))));
    box.replaceChildren(...h("div", h("h2", "Earlier versions"), h("p", all.length ? `${count(all.length, "version")} of “${d.title}”, kept for 30 days.` : "Nothing yet. Once this note changes, what it said before stands here."), all.length > 0 && h("div.both", list, pane),
      h("div.end", h("button.plain", { type: "button", onclick: () => el.close() }, "Close"), all.length > 0 && h("button.solid", { type: "button", onclick: back }, "Bring it back"))).childNodes);
    if (all.length) pick(all[0]);
  };
  const back = async () => {
    try { await api.bringBack(d.id, chosen.id, was); } catch (error) { wrong(error); if (error.conflict) await draw().catch(wrong); return; }
    el.close();
    await touch();
    tell("That's how it reads again. What it said until now is among the earlier versions.");
  };
  const el = h("dialog.broad", { "aria-label": "Earlier versions", onclose: () => el.remove(), onclick: (e) => { if (e.target === el) el.close(); } }, box);
  try { await draw(); } catch (error) { return wrong(error); }
  document.body.append(el);
  el.showModal();
}
