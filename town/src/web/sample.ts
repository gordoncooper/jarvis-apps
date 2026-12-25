// The whole town running in the page, with no server and no model: what `?source=sample` shows.
// It's the same simulation from a fixed seed, so it doubles as the way to look at a change.

import { DAY } from "../town/clock.ts";
import { prelive } from "../town/begin.ts";
import type { DayRow, Digest, Entry, Issue } from "../town/press.ts";
import { Runner, type Store } from "../town/runner.ts";
import type { Fact } from "../town/state.ts";
import { Town, type Out } from "../town/town.ts";
import type { Card, Link, Live, Pace } from "../town/view.ts";

class Shoebox implements Store {
  issues: Issue[] = [];
  entries: Entry[] = [];
  rows: DayRow[] = [];
  facts: Fact[] = [];
  save(out: Out): void {
    this.issues.push(...out.papers);
    this.entries.push(...out.diaries);
    this.rows.push(...out.days);
    this.facts.push(...out.facts.filter((f) => f.weight >= 24 && f.kind !== "past" && f.kind !== "decided"));
  }
  paper(no: number): Issue | null { return this.issues.find((i) => i.no === no) ?? null; }
  papers(before: number, count: number): { no: number; date: string; head: string }[] { return this.issues.filter((i) => i.no < before).reverse().slice(0, count).map((i) => ({ no: i.no, date: i.date, head: i.stories[0]?.head ?? "" })); }
  diary(who: string, count: number): Entry[] { return this.entries.filter((e) => e.who === who).reverse().slice(0, count); }
  row(day: number): DayRow | null { return [...this.rows].reverse().find((r) => r.day <= day) ?? null; }
  weighty(since: number, count: number): Fact[] { return this.facts.filter((f) => f.t >= since && !f.secret).sort((a, b) => b.weight - a.weight || b.t - a.t).slice(0, count); }
}

export class SampleLink implements Link {
  private readonly runner: Runner;
  private live: (update: Live) => void = () => undefined;

  /** `at` is minutes into the day to open at, `days` how many the town has lived already. */
  constructor(seed: number, days: number, at: number) {
    const town = Town.begin(seed);
    const box = new Shoebox();
    prelive(town);
    while (town.t < days * DAY + at) town.tick();
    this.runner = new Runner(town, box, null, (update) => this.live(update));
    this.runner.save();
    this.runner.watchers = 1;
  }

  open(live: (update: Live) => void): void {
    this.live = live;
    live(this.runner.hello());
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      if (!document.hidden) this.runner.step((now - last) / 1000);
      last = now;
    }, 250);
  }

  /** For taking pictures: lets the town live on in one go. */
  skip(minutes: number): void { for (let i = 0; i < minutes; i++) this.runner.town.tick(); this.runner.catchUp(); this.runner.save(); this.live(this.runner.hello()); }
  get town(): Town { return this.runner.town; }

  async card(id: string): Promise<Card> { return this.runner.card(id)!; }
  async paper(no: number): Promise<Issue | null> { return this.runner["store"].paper(no); }
  async papers(before: number): Promise<{ no: number; date: string; head: string }[]> { return this.runner["store"].papers(before, 40); }
  async since(day: number): Promise<Digest | null> { return this.runner.since(day); }
  say(who: string, text: string): Promise<{ say?: string; why?: string }> { return this.runner.say(who, text); }
  async drop(kind: string, note?: string): Promise<{ said?: string; why?: string }> { return this.runner.drop(kind, note); }
  async pace(pace: Pace): Promise<void> { this.runner.pace = pace; }
}
