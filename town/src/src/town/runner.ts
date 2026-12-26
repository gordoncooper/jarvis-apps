// Keeps the town's time, one thought at a time, wherever it runs: on the server, or in the page
// for the sample. The clock goes as fast as the thinking allows and no faster.

import { DAY } from "./clock.ts";
import { IDS } from "./folk.ts";
import { digest, type DayRow, type Digest, type Entry, type Issue } from "./press.ts";
import type { Fact, State } from "./state.ts";
import { askFor, visitorAsk, visitorReply, type Ask } from "./think.ts";
import type { Out, Town, Verdict } from "./town.ts";
import { cardOf, newsOf, seenOf, talksOf, type Card, type Link, type Live, type Mind, type Pace, type Seen } from "./view.ts";
import { approach, drop, noted } from "./visitor.ts";

export interface Store {
  save(out: Out, state: State): void;
  paper(no: number): Issue | null;
  papers(before: number, count: number): { no: number; date: string; head: string }[];
  diary(who: string, count: number): Entry[];
  row(day: number): DayRow | null;
  weighty(since: number, count: number): Fact[];
}

/** Resolves to the answer's JSON, or null when there wasn't a usable one; rejects when nobody's home. */
export interface Thinker { name(): string; ask(ask: Ask, signal: AbortSignal): Promise<unknown> }

/** Town minutes a second in the daytime, with someone watching. "even" makes a day of two hours. */
const PACES: Record<Pace, number> = { slow: 5 / 60, even: 10 / 60, brisk: 30 / 60 };
/** With nobody watching, a day takes four times as long: three papers a day, not twelve. */
const UNWATCHED = 0.25;
/** The small hours, when nearly everyone's asleep, go by this much faster. */
const NIGHT = 6;
/** How long the clock will stand still for a thought before the town makes up its own mind. */
const HOLD = 75_000;
/** After a visitor has waited in vain, how long before the next one is made to. */
const SHY = 30_000;

export class Runner {
  private now: number;
  private sent = new Map<string, string>();
  private savedHour = -1;
  private busy: { stop: AbortController; id: number } | null = null;
  private heldSince = 0;
  private misses = 0;
  private awayUntil = 0;
  private wait = 30_000;
  private took = 0;
  private visiting: Promise<unknown> = Promise.resolve();
  private guests = 0;
  private shyUntil = 0;
  /** The longest a visitor waits for an answer, in milliseconds, before a line written beforehand will do. */
  patience = 25_000;
  /** A line for the log. */
  note: (line: string) => void = () => undefined;
  /** For the proofs and the curious. */
  readonly tally = { asked: 0, answered: 0, missed: 0, longest: 0, seconds: 0 };
  pace: Pace = "even";
  watchers = 0;
  /** Minutes in a row that went wrong. */
  faults = 0;
  fault: (error: unknown) => void = () => undefined;

  constructor(readonly town: Town, private readonly store: Store, private readonly thinker: Thinker | null, private readonly push: (live: Live) => void, private readonly clock: () => number = () => Date.now(), private readonly talker: Thinker | null = thinker) {
    this.now = town.t;
    // What happened before anyone looked isn't news.
    this.told = town.out.facts.length;
    town.thinks = thinker !== null;
  }

  // ------------------------------------------------------------ time

  private asleep(): number { return IDS.filter((id) => this.town.live(id).doing.kind === "sleep").length; }

  rate(): number {
    const m = this.town.minute;
    const dead = (m > 1370 || m < 245) && this.asleep() >= 10 && !this.guests;
    let rate = PACES[this.pace] * (this.watchers ? 1 : UNWATCHED) * (dead ? NIGHT : 1);
    // Ease off as a thought falls due, so the town slows to a stroll and never lurches to a stop.
    const due = this.town.s.thoughts.filter((th) => !this.town.answers.has(th.id)).reduce((min, th) => Math.min(min, th.due), Infinity);
    if (due < Infinity) rate *= Math.min(1, Math.max(0.12, (due - this.now) / (dead ? 40 : 4)));
    return rate;
  }

  /** Lets some real seconds go by. */
  step(seconds: number): void {
    const before = this.town.t;
    this.now += Math.min(seconds, 5) * this.rate();
    while (this.town.t + 1 <= this.now) {
      try {
        if (!this.town.tick()) { this.now = Math.min(this.now, this.town.t + 0.98); break; }
        if (this.town.minute === 720) this.report();
        this.faults = 0;
      } catch (error) {
        // One bad minute isn't the end of the town: the next is a different one. Many in a row is.
        if (++this.faults === 1 || this.faults === 100) this.fault(error);
        if (this.faults > 100) return;
      }
    }
    // Eased almost to a stop counts as standing still.
    if (this.now > this.town.t + 0.9 && this.town.waiting()) this.hold(); else this.heldSince = 0;
    this.think();
    this.keep();
    this.tell(before !== this.town.t);
  }

  private hold(): void {
    const t = this.clock();
    this.heldSince ||= t;
    if (t - this.heldSince < HOLD) return;
    const due = this.town.waiting();
    if (due) { this.busy?.id === due.id && this.busy.stop.abort(); this.town.answers.set(due.id, null); this.miss(); }
    this.heldSince = 0;
  }

  // ------------------------------------------------------------ thinking

  private miss(): void {
    this.tally.missed++;
    if (++this.misses < 3) return;
    // Nobody's home. The town gets on with it, and knocks again later.
    this.awayUntil = this.clock() + this.wait;
    this.wait = Math.min(this.wait * 2, 600_000);
    this.town.thinks = false;
    for (const th of this.town.s.thoughts) if (!this.town.answers.has(th.id)) this.town.answers.set(th.id, null);
  }

  private think(): void {
    const { town, thinker } = this;
    if (!thinker || this.busy || this.guests) return;
    if (this.awayUntil) {
      if (this.clock() < this.awayUntil) return;
      this.awayUntil = 0;
      this.misses = 2;
      town.thinks = true;
    }
    const next = town.s.thoughts.filter((th) => !town.answers.has(th.id)).sort((a, b) => a.due - b.due || a.id - b.id)[0];
    if (!next) return;
    const stop = new AbortController();
    this.busy = { stop, id: next.id };
    const began = this.clock();
    this.tally.asked++;
    const ask = askFor(town, next);
    this.tally.longest = Math.max(this.tally.longest, ask.system.length + ask.user.length);
    thinker.ask(ask, stop.signal).then((answer) => {
      if (stop.signal.aborted) return;
      if (town.s.thoughts.some((th) => th.id === next.id)) town.answers.set(next.id, answer ?? null);
      this.answered(began);
    }, () => {
      if (stop.signal.aborted) return;
      if (town.s.thoughts.some((th) => th.id === next.id)) town.answers.set(next.id, null);
      this.miss();
    }).finally(() => { if (this.busy?.stop === stop) this.busy = null; });
  }

  /** Each noon, when the last night's paper is long done: how the model did. */
  private report(): void {
    const { town, tally } = this;
    const all = Object.entries(town.verdicts);
    const fresh = all.map(([what, v]) => { const was = this.reported[what] ?? { kept: 0, dropped: 0, none: 0 }; return { what, kept: v.kept - was.kept, dropped: v.dropped - was.dropped, none: v.none - was.none, last: v.last }; }).filter((v) => v.kept + v.dropped + v.none);
    this.reported = Object.fromEntries(all.map(([what, v]) => [what, { ...v }]));
    if (!fresh.length) return;
    this.note(`the model's answers, day ${town.day + 1}: ${fresh.map((v) => `${v.what} ${v.kept} kept${v.dropped ? `, ${v.dropped} dropped (${v.last})` : ""}${v.none ? `, ${v.none} without an answer` : ""}`).join("; ")}. ${Math.round(tally.seconds / Math.max(1, tally.answered) * 10) / 10} s a thought so far`);
  }
  private reported: Record<string, Verdict> = {};

  private answered(began: number): void {
    const seconds = (this.clock() - began) / 1000;
    this.tally.answered++;
    this.tally.seconds += seconds;
    this.took = this.took ? this.took * 0.8 + seconds * 0.2 : seconds;
    this.misses = 0;
    this.wait = 30_000;
  }

  mind(): Mind {
    const { town, thinker } = this;
    const at = this.busy && town.s.thoughts.find((th) => th.id === this.busy!.id);
    const names = at ? at.who.map((id) => town.short(id)).join(" and ") : "";
    const about = !at ? "" : at.kind === "talk" ? `what ${names} say` : at.kind === "choice" ? `what ${names} will do` : at.kind === "diary" ? `${names}'s diary` : "tomorrow's paper";
    return { state: !thinker ? "none" : this.awayUntil ? "away" : this.busy ? "thinking" : "ready", model: thinker?.name() ?? "", about, queue: town.s.thoughts.length, seconds: Math.round(this.took * 10) / 10 };
  }

  // ------------------------------------------------------------ keeping and telling

  private keep(): void {
    const { town } = this;
    const hour = Math.floor(town.t / 60);
    if (this.savedHour === -1) this.savedHour = hour;
    if (hour === this.savedHour && (this.unsaved || (!town.out.papers.length && !town.out.diaries.length))) return;
    this.save();
    this.savedHour = hour;
  }

  private pending: Fact[] = [];

  save(): void {
    const { out } = this.town;
    // A full disk is a pity, not the end: it all waits here for the next try.
    try { this.store.save(out, this.town.s); this.unsaved = 0; } catch (error) { if (++this.unsaved === 1) this.fault(error); return; }
    this.pending.push(...out.facts.slice(this.told));
    this.told = 0;
    this.town.out = { facts: [], talks: [], papers: [], diaries: [], days: [] };
  }

  /** Saves in a row that failed. */
  unsaved = 0;

  private told = 0;

  /** Sends what has changed since the last time. */
  private tell(moved: boolean): void {
    const live: Live = { t: Math.round(this.now * 1000) / 1000, rate: Math.round(this.rate() * 10000) / 10000 };
    const { town } = this;
    if (moved) {
      const people: Record<string, Seen> = {};
      let some = false;
      for (const id of IDS) { const seen = seenOf(town, id); if (this.fresh(`p.${id}`, seen)) { people[id] = seen; some = true; } }
      if (some) live.people = people;
      const talks = talksOf(town);
      if (this.fresh("talks", talks)) live.talks = talks;
      if (this.fresh("sky", town.s.sky)) live.sky = { ...town.s.sky };
      if (this.fresh("going", town.s.going)) live.going = town.s.going;
      if (this.fresh("works", town.s.works)) live.works = town.s.works;
      if (this.fresh("issue", town.s.issue)) live.issue = town.s.issue;
      const facts = [...this.pending, ...town.out.facts.slice(this.told)];
      this.pending = [];
      this.told = town.out.facts.length;
      const news = newsOf(facts);
      if (news.length) live.news = news;
    }
    const mind = this.mind();
    if (this.fresh("mind", mind)) live.mind = mind;
    this.push(live);
  }

  private fresh(key: string, value: unknown): boolean {
    const text = JSON.stringify(value);
    if (this.sent.get(key) === text) return false;
    this.sent.set(key, text);
    return true;
  }

  /** The town has been moved on by hand: its clock is the one to go by. */
  catchUp(): void { this.now = this.town.t; }

  /** What it has asked and what came of it, for the curious and for whoever minds the model. */
  about(): object { return { ...this.tally, answers: this.town.verdicts }; }

  /** The whole picture, for someone just arrived. */
  hello(): Live {
    const { town } = this;
    return {
      t: this.now, rate: this.rate(), people: Object.fromEntries(IDS.map((id) => [id, seenOf(town, id)])), talks: talksOf(town), sky: town.s.sky, going: town.s.going,
      works: town.s.works, issue: town.s.issue, mind: this.mind(), pace: this.pace, hooks: Object.fromEntries(IDS.map((id) => [id, town.hook(id)])),
      news: newsOf(this.store.weighty(town.t - DAY, 3)).sort((a, b) => a.t - b.t),
    };
  }

  // ------------------------------------------------------------ what a visitor can do

  card(id: string): Card | null { return IDS.includes(id) ? cardOf(this.town, id, this.store.diary(id, 14)) : null; }

  since(day: number): Digest | null {
    const { town, store } = this;
    if (town.day - day < 2) return null;
    const row = store.row(day) ?? store.row(day - 1);
    if (!row) return null;
    const facts = store.weighty((day + 1) * DAY, 24);
    return digest(town, row, facts, store.papers(town.s.issue + 1, Math.min(12, town.day - day)));
  }

  drop(kind: string, note?: string): Awaited<ReturnType<Link["drop"]>> {
    const got = drop(this.town, kind, note);
    this.tell(true);
    return got.ok ? { said: got.said, ...(got.at ? { at: got.at } : {}) } : { why: got.why };
  }

  /** A word with someone. They stop for it, and it comes before anything the town was thinking about. */
  async say(id: string, text: string): Promise<{ say?: string; why?: string }> {
    const { town, talker } = this;
    if (!IDS.includes(id)) return { why: "Nobody by that name." };
    if (this.guests >= 4) return { why: "Several people are talking to the town at once. Try again in a moment." };
    const no = approach(town, id);
    if (no) return { why: no };
    this.guests++;
    this.tell(true);
    try {
      let raw: unknown;
      // A line of their own can answer while the town's thoughts can't get through.
      const own = talker !== this.thinker;
      if (talker && (own ? this.clock() >= this.shyUntil : !this.awayUntil)) {
        const stop = new AbortController();
        const shy = () => { if (own) this.shyUntil = this.clock() + SHY; };
        const timer = setTimeout(() => { shy(); stop.abort(); }, this.patience);
        const late = new Promise<undefined>((resolve) => stop.signal.addEventListener("abort", () => resolve(undefined), { once: true }));
        const turn = this.visiting.then(async () => {
          if (stop.signal.aborted) throw new Error("they waited too long for their turn");
          // Whatever was being thought gives way, and is thought again afterwards.
          this.busy?.stop.abort();
          this.busy = null;
          const began = this.clock();
          const got = await talker.ask(visitorAsk(town, id, text), stop.signal);
          if (!own) this.answered(began);
          return got;
        }).catch(() => { shy(); if (!own) this.miss(); return undefined; });
        this.visiting = turn;
        raw = await Promise.race([turn, late]);
        clearTimeout(timer);
        if (raw === undefined || raw === null) town.judge("visitor", "none");
      }
      const say = visitorReply(town, id, text, raw);
      noted(town, id, text, say);
      const l = town.live(id);
      if (l.doing.kind === "visitor") l.doing.until = town.t + 6;
      return { say };
    } finally { this.guests--; }
  }

}
