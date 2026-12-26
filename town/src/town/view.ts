// What someone watching is shown. The page draws this and nothing else, wherever the town runs.

import { DAY } from "./clock.ts";
import { CAST, IDS } from "./folk.ts";
import type { PlaceId, Pose } from "./map.ts";
import type { Building, Fact, Going, Line, Sky } from "./state.ts";
import type { Town } from "./town.ts";
import { words } from "./think.ts";
import type { Digest, Entry, Issue } from "./press.ts";

export interface Seen {
  x: number; z: number; face: number; place: PlaceId; inside: boolean;
  go: { pts: [number, number][]; t0: number; t1: number; face: number; place: PlaceId; inside: boolean } | null;
  label: string; kind: string; pose: Pose; mood: number;
}
export interface SeenTalk { id: number; matter: string; a: string; b: string; t0: number; t1: number; lines: Line[]; waiting: boolean; by: string }
/** none: no model given; ready, thinking: it answers; away: it doesn't, just now. */
export interface Mind { state: "none" | "ready" | "thinking" | "away"; model: string; about: string; queue: number; seconds: number }
export type Pace = "slow" | "even" | "brisk";

export interface Live {
  t: number;
  /** Town minutes a second. */
  rate: number;
  people?: Record<string, Seen>;
  talks?: SeenTalk[];
  sky?: Sky;
  going?: Going[];
  works?: Building[];
  issue?: number;
  mind?: Mind;
  pace?: Pace;
  /** Which page the server serves now: an open one that began with another is out of date. */
  page?: string;
  /** Why you'd care about each of them, for someone just arrived. */
  hooks?: Record<string, string>;
  news?: { id: number; t: number; said: string; who: string[]; place: PlaceId | null }[];
}

export interface Card {
  id: string; mood: string; mind: string; hook: string; doing: string; homeId: PlaceId; purse: number;
  ties: { id: string; how: string; warm: number; note?: string }[];
  known: { t: number; said: string; how: string; from?: string; secret?: boolean }[];
  diary: Entry[];
  chat: { you: boolean; say: string }[];
}

/** Everything the page can ask for, answered by a server or by a town in the page itself. */
export interface Link {
  open(live: (update: Live) => void, lost: (gone: boolean) => void): void;
  card(id: string): Promise<Card>;
  paper(no: number): Promise<Issue | null>;
  papers(before: number): Promise<{ no: number; date: string; head: string }[]>;
  since(day: number): Promise<Digest | null>;
  say(id: string, text: string): Promise<{ say?: string; why?: string }>;
  drop(kind: string, note?: string): Promise<{ said?: string; why?: string; at?: { x: number; z: number } }>;
  pace(pace: Pace): Promise<void>;
}

const near = (v: number): number => Math.round(v * 100) / 100;

export function seenOf(town: Town, id: string): Seen {
  const l = town.live(id);
  return {
    x: near(l.at.x), z: near(l.at.z), face: near(l.at.face), place: l.at.place, inside: l.at.inside,
    go: l.go ? { pts: l.go.pts.map(([x, z]) => [near(x), near(z)]), t0: l.go.t0, t1: l.go.t1, face: near(l.go.to.face), place: l.go.to.place, inside: l.go.to.inside } : null,
    label: town.label(id), kind: l.doing.kind, pose: l.doing.pose, mood: Math.round(l.mood),
  };
}

export const talksOf = (town: Town): SeenTalk[] => town.s.talks.map((k) => ({ id: k.id, matter: k.matter, a: k.a, b: k.b, t0: k.t0, t1: k.t1, lines: k.lines, waiting: k.by === "waiting", by: k.by }));

export const newsOf = (facts: readonly Fact[]): NonNullable<Live["news"]> =>
  facts.filter((f) => !f.secret && f.weight >= 26 && f.kind !== "past" && f.kind !== "decided").map((f) => ({ id: f.id, t: f.t, said: f.said, who: f.who, place: f.place }));

export function cardOf(town: Town, id: string, diary: Entry[]): Card {
  const l = town.live(id);
  const mine = town.s.knows[id]!;
  const ties = IDS.filter((x) => x !== id).map((x) => {
    const tie = town.tie(id, x);
    const love = town.loves(id) === x ? town.partner(id)!.stage : undefined;
    const sore = town.fact(tie.sore);
    const how = love === "wed" ? "married to" : love === "engaged" ? "engaged to" : love === "courting" ? "walking out with" : tie.spark > 45 ? "in love with, and hasn't said" : words.warm(tie.warm);
    return { id: x, how, warm: Math.round(tie.warm), weight: Math.abs(tie.warm) + (love ? 100 : 0) + (tie.spark > 45 ? 60 : 0) + (sore ? 25 : 0), ...(sore ? { note: sore.said } : {}) };
  }).sort((x, y) => y.weight - x.weight).slice(0, 7).map(({ weight: _, ...rest }) => rest);
  const known = Object.keys(mine).map((key) => ({ f: town.s.facts[key], k: mine[key]! })).filter((x): x is { f: Fact; k: (typeof x)["k"] } => !!x.f && x.f.kind !== "visitor" && !(x.f.past && x.f.secret) && x.k.t > town.t - DAY * 4)
    .sort((x, y) => y.k.t - x.k.t).slice(0, 14).map(({ f, k }) => ({ t: k.t, said: f.said, how: k.how, ...(k.from ? { from: k.from } : {}), ...(f.secret ? { secret: true } : {}) }));
  const plan = l.plans.find((p) => p.who && p.do !== "scene");
  const them = plan?.who ? town.short(plan.who) : "";
  const p = CAST[id]!;
  const he = p.they === "she" ? "She" : "He";
  const means = plan ? { meet: `${he} is meeting ${them} for ${plan.thing}.`, shelter: `${he} came out for ${plan.thing} with ${them}, and it rained.`, help: plan.mine ? `${them} has promised a hand with ${plan.thing}.` : `${he} has promised ${them} a hand with ${plan.thing}.`, apologise: `${he} means to say sorry to ${them}.`, confront: `${he} means to have it out with ${them}.`, give: `${he} has something for ${them}.`, tell: `${he} has something to tell ${them}.`, "sit with": `${he} is going to look in on ${them}, who's ill.` }[plan.do as string] : undefined;
  const fresh = l.mind && town.t - (l.last.mind ?? 0) < DAY * 2;
  return {
    id, hook: town.hook(id), mood: words.mood(l.mood), doing: town.label(id), homeId: town.home(id), purse: Math.round(l.purse),
    mind: fresh ? l.mind : means ?? "", ties, known, diary, chat: (town.s.chats[id] ?? []).map(({ you, say }) => ({ you, say })),
  };
}
