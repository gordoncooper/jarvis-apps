// The Morning Tide, laid out as a paper: a masthead, a lead with a cut, columns, small notices.
// Every story can be turned over to see what it stands on.

import { clockOf, WEEK, weekday, dayOf } from "../town/clock.ts";
import { CAST } from "../town/folk.ts";
import { PLACE } from "../town/map.ts";
import type { Issue, Story } from "../town/press.ts";
import type { Link } from "../town/view.ts";
import { h, swap } from "./dom.ts";

export interface PaperHooks { link: Link; face(id: string): HTMLElement; visit(id: string): void; closed(): void; missing(): void }

const short = (id: string): string => CAST[id]?.short ?? "someone";

/** "Gunvor did it. Wilmot saw it at 10:40, and told Dervla at 12:15." */
function trail(story: Story): HTMLElement {
  const list = h("div", { class: "proof" }, h("p", { class: "label" }, story.proof.length ? "What it stands on" : "Nothing in particular. It was a quiet day."));
  for (const p of story.proof) {
    const steps = p.trail.filter((s) => !s.from).map((s) => (s.how === "did" ? `${short(s.who)} was in it.` : s.how === "saw" ? `${short(s.who)} saw it, ${clockOf(s.t)}.` : `${short(s.who)} heard, ${clockOf(s.t)}.`));
    const told = p.trail.filter((s) => s.from).map((s) => `${short(s.from!)} told ${short(s.who)}, ${clockOf(s.t)}.`);
    list.append(h("div", { class: "fact" },
      h("p", null, `${WEEK[weekday(dayOf(p.t))]}, ${clockOf(p.t)}${p.place ? `, ${PLACE[p.place].name}` : ""}: `, h("span", null, p.said)),
      h("p", { class: "steps" }, [...steps, ...told].join(" ") || "Everybody knows.")));
  }
  return list;
}

function storyEl(story: Story, lead: boolean, hooks: PaperHooks): HTMLElement {
  const people = [...new Set(story.proof.flatMap((p) => p.who))].filter((id) => CAST[id]).slice(0, lead ? 3 : 2);
  const back = trail(story);
  back.hidden = true;
  const button = h("button", { class: "how", "aria-expanded": "false", onclick: () => { back.hidden = !back.hidden; button.setAttribute("aria-expanded", String(!back.hidden)); } }, "How we know");
  return h("article", { class: lead ? "story lead" : "story" },
    h(lead ? "h2" : "h3", null, story.head),
    lead && people.length > 0 && h("div", { class: "cuts" }, people.map((id) => h("button", { class: "cut", onclick: () => hooks.visit(id), "aria-label": `Find ${short(id)}` }, hooks.face(id), h("span", null, CAST[id]!.name)))),
    h("p", { class: "body" }, story.body),
    h("p", { class: "foot" }, button, !lead && people.map((id) => h("button", { class: "how", onclick: () => hooks.visit(id) }, `Find ${short(id)}`))),
    back);
}

export class Paper {
  readonly el: HTMLElement;
  private readonly sheet = h("div", { class: "sheet", tabindex: "-1" });
  private readonly shelf = h("div", { class: "shelf" });
  no = 0;
  latest = 0;

  constructor(private readonly hooks: PaperHooks) {
    this.el = h("div", { class: "newsstand", role: "dialog", "aria-modal": "true", "aria-label": "The Morning Tide", onclick: (e: Event) => { if (e.target === this.el) this.close(); } }, this.sheet);
    this.el.hidden = true;
  }

  get open(): boolean { return !this.el.hidden; }

  close(): void { if (this.el.hidden) return; this.el.hidden = true; this.rest(false); this.hooks.closed(); }

  /** While the paper's up, the keyboard stays in it. */
  private rest(still: boolean): void { for (const el of document.body.children) if (el !== this.el) (el as HTMLElement).inert = still; }

  async show(no: number): Promise<void> {
    const it = await this.hooks.link.paper(no).catch(() => null);
    if (!it) { if (!this.open) this.hooks.missing(); return; }
    this.no = no;
    this.draw(it);
    this.el.hidden = false;
    this.rest(true);
    this.el.scrollTop = 0;
    this.sheet.focus({ preventScroll: true });
  }

  private draw(it: Issue): void {
    const [lead, ...rest] = it.stories;
    const turn = (label: string, no: number, on: boolean) => h("button", { class: "turn", disabled: !on, onclick: () => void this.show(no) }, label);
    this.shelf.hidden = true;
    swap(this.sheet,
      h("div", { class: "bar" }, turn("Earlier", it.no - 1, it.no > 1), h("button", { class: "turn", onclick: () => void this.back() }, "All issues"), turn("Later", it.no + 1, it.no < this.latest), h("button", { class: "turn shut", onclick: () => this.close() }, "Close")),
      this.shelf,
      h("header", null, h("p", { class: "ear" }, `No. ${it.no}`), h("h1", null, "The Morning Tide"), h("p", { class: "ear right" }, "One coin")),
      h("p", { class: "dateline" }, h("span", null, `Little Neap, ${it.date}`), h("span", null, it.weather)),
      lead ? storyEl(lead, true, this.hooks) : null,
      h("div", { class: "columns" }, rest.map((s) => storyEl(s, false, this.hooks)),
        h("section", { class: "notices" }, h("h3", null, "Notices"), it.notices.map((n) => h("p", null, n.text, " ", h("button", { class: "how", onclick: () => this.hooks.visit(n.from) }, short(n.from)))))),
      h("footer", null, it.signoff));
  }

  private async back(): Promise<void> {
    if (!this.shelf.hidden) { this.shelf.hidden = true; return; }
    const more = async (before: number): Promise<HTMLElement[]> => {
      const list = await this.hooks.link.papers(before).catch(() => []);
      return [...list.map((i) => h("button", { class: "issue", onclick: () => void this.show(i.no) }, h("b", null, `No. ${i.no}`), h("span", null, i.date), h("i", null, i.head))),
        ...(list.length === 40 ? [h("button", { class: "issue more", onclick: async (e: Event) => { const el = e.currentTarget as HTMLElement; const next = await more(list[39]!.no); el.replaceWith(...next); } }, "Older still")] : [])];
    };
    swap(this.shelf, await more(this.latest + 1));
    this.shelf.hidden = false;
  }
}
