// The town itself: one minute at a time, from a seed, with nothing read from outside. With the same
// seed, the same answers to its thoughts and the same visitor, it lives the same life twice.

import { OWES, PAST, PEOPLE, TIES, WANTS } from "./cast.ts";
import { DAY, clockOf, dayOf, minuteOf, within } from "./clock.ts";
import { decide, settle, walkTo } from "./days.ts";
import { TOLD, fill } from "./facts.ts";
import { CAST, IDS, cap, clamp, lengthOf, round } from "./folk.ts";
import { BED, PLACE, SPOTS, spotAt, type PlaceId } from "./map.ts";
import { Rng } from "./rng.ts";
import type { Couple, Doing, Fact, Kind, Known, Living, Plan, Stand, State, Talk, Thought, Tie } from "./state.ts";
import { meet, endTalks } from "./talks.ts";
import { answerDue } from "./think.ts";
import { hourly, minutely, nightly, setBase } from "./turns.ts";
import type { DayRow, Entry, Issue } from "./press.ts";

const PAST_BY_ID = Object.fromEntries(PAST.map((p) => [p.id, p]));

setBase(TIES);

/** Who would mind which old secret, and how much. The rest of PAST hurts nobody by being known. */
const HURTS: Record<string, [string[], number]> = {
  oil: [["ratna", "idwal"], 45], asleep: [["idwal"], 25], drums: [["ratna"], 15], page: [["joaquim"], 12], oath: [["idwal"], 30],
  price: [["idwal", "koldo"], 35], closing: [["ratna"], 30], lost: [["koldo", "nekane"], 25], dresser: [["koldo", "nekane"], 30],
  roof: [["bastjan", "thirza"], 35], sacking: [["bastjan"], 20], perfect: [["bastjan"], 25], cup: [[], 0], brewery: [["wilmot"], 20],
  deposit: [["koldo"], 15], stone: [["idwal"], 25], blame: [["thirza"], 20],
};

const HUSH = ["nekane", "koldo"];

export interface Out { facts: Fact[]; talks: Talk[]; papers: Issue[]; diaries: Entry[]; days: DayRow[] }

/** What has become of the model's answers: used, thrown away and why, or never there. */
export interface Verdict { kept: number; dropped: number; none: number; last?: string }

/** What the town hands over when it wants a thought: the words are built by think.ts. */
export class Town {
  readonly rng: Rng;
  out: Out = { facts: [], talks: [], papers: [], diaries: [], days: [] };
  /** Answers handed in, waiting for their minute. `null` means nobody could think of anything. */
  readonly answers = new Map<number, unknown>();
  /** By what was asked for. Kept for whoever minds the model, and no part of the town. */
  verdicts: Record<string, Verdict> = {};

  constructor(readonly s: State, public thinks: boolean) {
    this.rng = new Rng(s.rng);
  }

  static load(state: State, thinks: boolean): Town { return new Town(state, thinks); }

  static begin(seed: number, thinks = false): Town {
    const rng = Rng.from(seed);
    const start = 4 * 60;
    const s: State = {
      v: 1, seed, rng: rng.s, t: start, next: 1,
      people: {}, ties: {}, couples: [{ a: "gunvor", b: "ousmane", since: -DAY * 3000, stage: "wed" }],
      facts: {}, knows: {}, debts: OWES.map((o) => ({ from: o.from, to: o.to, coins: o.coins, since: -o.daysAgo * DAY })),
      sky: { cloud: 0.3, rain: 0, snow: 0, fog: 0, wind: 0.3 }, aim: { cloud: 0.2, rain: 0, snow: 0, fog: 0, wind: 0.3, until: start + 600, name: "fine" },
      works: [], fund: 90, going: [], talks: [], thoughts: [], spent: { day: 0, talk: 0, choice: 0, diary: 0 },
      used: {}, out: {}, since: {}, scene: null, homes: Object.fromEntries(PEOPLE.map((p) => [p.id, p.home])),
      issue: 0, visitor: { at: -9999, day: 0, count: 0 }, chats: {},
    };
    const town = new Town(s, thinks);
    for (const p of PEOPLE) {
      const spot = SPOTS[p.home][BED]!;
      const at = { ...spotAt(PLACE[p.home], spot), place: p.home, spot: BED, inside: true };
      const want = WANTS[p.id]!;
      s.people[p.id] = {
        at, go: null, doing: { kind: "sleep", label: "asleep", pose: "sleep", since: start, until: start + 1 },
        food: 60, mood: 0, purse: 20 + rng.int(0, 30), ill: 0, plans: [], last: {}, mind: "",
        want: { ...want, since: start, far: 0 },
      };
      s.knows[p.id] = {};
      s.ties[p.id] = {};
    }
    for (const a of IDS) for (const b of IDS) if (a !== b) s.ties[a]![b] = { warm: 8, spark: 0, at: -DAY };
    for (const tie of TIES) {
      s.ties[tie.a]![tie.b] = { warm: tie.ab, spark: tie.sparkAb ?? 0, at: -DAY };
      s.ties[tie.b]![tie.a] = { warm: tie.ba, spark: tie.sparkBa ?? 0, at: -DAY };
    }
    for (const past of PAST) {
      const hurt = HURTS[past.id];
      const f: Fact = {
        id: s.next++, t: start - past.daysAgo * DAY, kind: "past", who: past.who, place: null, said: past.said, about: past.about,
        weight: past.weight, past: past.id, ...(past.secret ? { secret: true } : {}), ...(hurt?.[0].length ? { hurts: hurt[0], sting: hurt[1] } : {}),
      };
      s.facts[f.id] = f;
      town.out.facts.push(f);
      for (const id of past.knows) s.knows[id]![f.id] = { how: past.who.includes(id) ? "did" : "heard", t: f.t, s: 100 };
    }
    return town;
  }

  /** Notes that an answer was used, or why it wasn't. */
  judge(what: string, how: "kept" | "dropped" | "none", why?: string): void {
    const it = (this.verdicts[what] ??= { kept: 0, dropped: 0, none: 0 });
    it[how]++;
    if (how === "dropped") it.last = (why ?? "not the shape asked for").slice(0, 160);
  }

  // ------------------------------------------------------------ looking things up

  get t(): number { return this.s.t; }
  get day(): number { return dayOf(this.s.t); }
  get minute(): number { return minuteOf(this.s.t); }
  live(id: string): Living { return this.s.people[id]!; }
  tie(a: string, b: string): Tie { return this.s.ties[a]![b]!; }
  short(id: string): string { return CAST[id]?.short ?? "someone"; }
  home(id: string): PlaceId { return this.s.homes[id] ?? CAST[id]!.home; }
  partner(id: string): Couple | undefined { return this.s.couples.find((c) => c.a === id || c.b === id); }
  loves(id: string): string | undefined { const c = this.partner(id); return c && (c.a === id ? c.b : c.a); }
  fact(id: number | undefined): Fact | undefined { return id === undefined ? undefined : this.s.facts[id]; }
  pastOf(id: string) { return PAST_BY_ID[id]; }

  sleepy(id: string): boolean { const p = CAST[id]!; return within(this.minute, p.sleep, p.wake); }
  /** Two who share a boat and not a word, until something gives. */
  hushed(a: string, b: string): boolean { return HUSH.includes(a) && HUSH.includes(b) && a !== b && this.tie("nekane", "koldo").warm < 0; }
  /** Why you'd care about someone, as things stand. */
  hook(id: string): string { return this.s.since[id] ?? CAST[id]!.hook; }

  atWorkHour(id: string): boolean {
    const p = CAST[id]!;
    // A night shift belongs to the day it began on.
    const day = p.from > p.until && this.minute < p.until ? this.day - 1 : this.day;
    return within(this.minute, p.from, p.until) && ((day % 7) + 7) % 7 !== p.off;
  }
  awake(id: string): boolean { const k = this.live(id).doing.kind; return k !== "sleep" && k !== "ill"; }

  /** Where someone is at this very minute, on foot or not. */
  spot(id: string, t = this.s.t): { x: number; z: number } {
    const l = this.live(id);
    if (!l.go) return l.at;
    const pts = l.go.pts;
    let left = Math.min(1, Math.max(0, (t - l.go.t0) / Math.max(0.01, l.go.t1 - l.go.t0))) * lengthOf(pts);
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!;
      const [bx, bz] = pts[i]!;
      const len = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2);
      if (left <= len) return { x: ax + ((bx - ax) * left) / (len || 1), z: az + ((bz - az) * left) / (len || 1) };
      left -= len;
    }
    return l.go.to;
  }

  /** The place someone is at, strolling about it included; none while they're on their way. */
  whereabouts(id: string): PlaceId | null { const l = this.live(id); return !l.go ? l.at.place : l.doing.kind !== "walk" ? l.go.to.place : null; }
  beside(a: string, b: string): boolean { const at = this.whereabouts(a); return at !== null && at === this.whereabouts(b); }
  /** What someone is doing, as things are this minute. Completes "Gunvor is …". */
  label(id: string): string { const d = this.live(id).doing; return d.with && d.alone && !this.beside(id, d.with) ? d.alone : d.label; }

  /** Everyone at a place, not on their way to or from it. */
  at(place: PlaceId): string[] { return IDS.filter((id) => this.whereabouts(id) === place); }

  // ------------------------------------------------------------ changing things

  /** How one person feels about another moves by this much, less the nearer it is to an end. */
  feel(a: string, b: string, by: number): void {
    if (a === b || !this.s.ties[a]?.[b]) return;
    const tie = this.tie(a, b);
    const room = by * tie.warm > 0 ? Math.max(0.1, 1 - Math.abs(tie.warm) / 115) : 1;
    tie.warm = round(clamp(tie.warm + by * room, -100, 100));
  }

  cheer(id: string, by: number): void { const l = this.live(id); l.mood = round(clamp(l.mood + by, -100, 100)); }

  pay(id: string, coins: number): void { const l = this.live(id); l.purse = round(Math.max(0, l.purse + coins)); }

  learn(id: string, fact: Fact, how: Known["how"], from?: string): boolean {
    const mine = this.s.knows[id]!;
    if (mine[fact.id]) return false;
    mine[fact.id] = { how, ...(from ? { from } : {}), t: this.s.t, s: 100 };
    return true;
  }

  /** Makes something have happened. Those in it know; so do those who were there, unless it was hidden. */
  happen(kind: Kind, who: string[], more: Partial<Fact> & { by?: string[]; hidden?: boolean } = {}): Fact {
    const { by, hidden, ...rest } = more;
    const place = more.place !== undefined ? more.place : who[0] ? this.live(who[0]).at.place : null;
    const id = this.s.next++;
    const told = TOLD[kind];
    const slots = {
      a: who[0] ? this.short(who[0]) : "", b: who[1] ? this.short(who[1]) : "", place: place ? PLACE[place].name : "town",
      about: more.about ?? "", thing: more.thing ?? "", coins: more.coins ?? 0,
    };
    const said = more.said ?? (told ? cap(fill(told[id % told.length]!, slots)) : "");
    const fact: Fact = { weight: 20, about: more.thing ?? "it", ...rest, id, t: this.s.t, kind, who, place, said };
    this.s.facts[id] = fact;
    this.out.facts.push(fact);
    for (const one of who) this.learn(one, fact, "did");
    for (const one of by ?? (hidden || !place ? [] : this.at(place).filter((x) => this.awake(x)))) this.learn(one, fact, "saw");
    return fact;
  }

  /** The people who'd have seen something at a place: there, or passing by. */
  about(place: PlaceId, within_ = 13): string[] {
    const c = PLACE[place];
    return IDS.filter((id) => {
      if (!this.awake(id)) return false;
      const l = this.live(id);
      if (!l.go && l.at.place === place) return true;
      if (!l.go && l.at.inside) return false;
      const p = this.spot(id);
      return (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < within_ * within_;
    });
  }

  plan(id: string, plan: Plan): void {
    const l = this.live(id);
    if (l.plans.some((p) => p.do === plan.do && p.who === plan.who && p.at === plan.at)) return;
    l.plans.push(plan);
    l.plans.sort((a, b) => a.at - b.at);
    if (l.plans.length > 8) l.plans.length = 8;
  }

  drop(id: string, plan: Plan): void { const l = this.live(id); l.plans = l.plans.filter((p) => p !== plan); }

  // ------------------------------------------------------------ a minute

  /** The clock can't pass a thought that's due and unanswered. */
  waiting(): Thought | undefined { return this.s.thoughts.find((th) => th.due <= this.s.t + 1 && !this.answers.has(th.id)); }

  /** One minute. False when it has to wait for a thought. */
  tick(): boolean {
    if (this.waiting()) return false;
    this.s.t++;
    const { t } = this.s;
    if (minuteOf(t) % 60 === 0) hourly(this);
    minutely(this);
    answerDue(this);
    endTalks(this);
    for (const id of IDS) {
      const l = this.live(id);
      l.food = round(Math.max(0, l.food - (l.doing.kind === "sleep" ? 0.035 : 0.085)));
      // Nobody stays long where whoever they came for isn't.
      if (l.doing.with && (l.doing.kind === "rest" || l.doing.kind === "drink") && l.doing.until > t + 10 && !this.beside(id, l.doing.with)) l.doing.until = t + 10;
      if (l.go) { if (t >= l.go.t1) settle(this, id); }
      else if (t >= l.doing.until) decide(this, id);
    }
    meet(this);
    if (minuteOf(t) === 0) nightly(this);
    return true;
  }

  run(minutes: number): number {
    let done = 0;
    while (done < minutes && this.tick()) done++;
    return done;
  }

  /** Puts someone down on the spot, doing something. */
  put(id: string, doing: Doing): void { this.live(id).doing = doing; }
  send(id: string, to: Stand, then: Doing): void { walkTo(this, id, to, then); }

  /** For logs and tests. */
  where(id: string): string { const l = this.live(id); return `${clockOf(this.s.t)} ${this.short(id)} is ${this.label(id)}${l.go ? ` (to ${l.go.to.place})` : ` (${l.at.place})`}`; }
}
