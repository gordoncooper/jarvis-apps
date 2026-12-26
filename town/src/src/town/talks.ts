// People meeting. Who stops for whom, what it's about, what comes of it, and, when no model is
// asked or none answers, what they say.

import { DAY, minuteOf, weekday } from "./clock.ts";
import { isErrand, line } from "./days.ts";
import { MINE, fill } from "./facts.ts";
import { PRIVATE, asMine, own } from "./press.ts";
import { PLACE, buildingAt, shore, type PlaceId } from "./map.ts";
import type { Fact, Line, Plan, Talk } from "./state.ts";
import { wantChoice, wantTalk } from "./think.ts";
import { CAST, IDS, cap, clamp } from "./folk.ts";
import type { Town } from "./town.ts";

export type MatterKind =
  | "small" | "news" | "secret" | "truth" | "quarrel" | "apologise" | "confront" | "favour" | "invite" | "give" | "confess" | "propose" | "part" | "dun" | "repay";

export interface Matter {
  kind: MatterKind;
  a: string;
  b: string;
  score: number;
  fact?: number;
  thing?: string;
  place?: PlaceId;
  at?: number;
  coins?: number;
  about?: string;
}

/** What can come of a talk. The model picks from these; the code does too. Nothing else can happen. */
export type Deed =
  | { do: "tell"; from: string; fact: number }
  | { do: "quarrel"; about: string }
  /** `from` says sorry, and the other takes it. */
  | { do: "makeup"; from: string; about: string }
  | { do: "favour"; from: string; thing: string; when: "today" | "tomorrow" }
  | { do: "meet"; for: string; place: PlaceId; when: "today" | "tomorrow"; hour: number }
  | { do: "give"; from: string; thing: string }
  | { do: "pay"; from: string; coins: number }
  | { do: "forget"; coins: number }
  | { do: "court"; yes: boolean }
  | { do: "marry"; yes: boolean }
  | { do: "part" };

// ---------------------------------------------------------------- who stops for whom

const FREEISH: Record<string, number> = { rest: 1, drink: 1.5, eat: 1, watch: 1.2, errand: 1.1, work: 0.42, wash: 0.3, walk: 0.8, play: 0.4 };

const speaking = (town: Town, a: string, b: string): number => {
  const x = town.tie(a, b);
  const y = town.tie(b, a);
  if (x.sore !== undefined && x.warm < -20) return 0.12;
  if (y.sore !== undefined && y.warm < -20) return 0.15;
  return clamp(0.35 + (x.warm + y.warm) / 130, 0.12, 1.6);
};

/** Anyone near enough to talk to, who might. */
export function meet(town: Town): void {
  const up: { id: string; x: number; z: number; rate: number }[] = [];
  for (const id of IDS) {
    const l = town.live(id);
    const rate = FREEISH[l.doing.kind];
    if (!rate || (l.go && l.go.t1 - town.t < 1) || l.doing.pose === "swim") continue;
    if (l.plans.some((p) => p.do === "scene" && p.at - town.t < 25)) continue;
    const { x, z } = town.spot(id);
    up.push({ id, x, z, rate });
  }
  const busy = new Set<string>();
  for (let i = 0; i < up.length; i++) {
    for (let j = i + 1; j < up.length; j++) {
      const a = up[i]!;
      const b = up[j]!;
      if (busy.has(a.id) || busy.has(b.id)) continue;
      const la = town.live(a.id);
      const lb = town.live(b.id);
      const both = !la.go && !lb.go;
      if (both ? la.at.place !== lb.at.place || la.at.inside !== lb.at.inside : (a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 20) continue;
      if (!both && ((la.go ? la.go.to.inside && la.go.t1 - town.t < 2 : la.at.inside) || (lb.go ? lb.go.to.inside && lb.go.t1 - town.t < 2 : lb.at.inside))) continue;
      if (town.hushed(a.id, b.id)) continue;
      const since = town.t - Math.max(town.tie(a.id, b.id).at, town.tie(b.id, a.id).at);
      const sought = seeking(town, a.id, b.id) ?? seeking(town, b.id, a.id);
      if (sought ? since < 20 : since < 75) continue;
      const talky = (CAST[a.id]!.temper.talk + CAST[b.id]!.temper.talk) / 100;
      const rate = sought ? 0.75 : 0.024 * a.rate * b.rate * speaking(town, a.id, b.id) * (0.45 + talky * 0.6) * Math.min(1.8, 0.5 + since / 700) * (both ? 1 : 2.2);
      if (!town.rng.chance(rate)) continue;
      begin(town, a.id, b.id, sought);
      busy.add(a.id);
      busy.add(b.id);
    }
  }
}

const seeking = (town: Town, a: string, b: string): Plan | undefined => town.live(a).plans.find((p) => isErrand(p) && p.who === b && p.at <= town.t);

// ---------------------------------------------------------------- what it's about

/** What a quarrel can be about when it isn't about anything. */
export const QUIBBLES = ["whose turn it was", "a borrowed ladder", "the price of fish", "a gate left open", "something said last week", "the noise in the mornings", "a bucket", "who was there first", "the bench by the green", "a tone of voice"];

/** What each of them can use a hand with. */
export const FAVOURS: Record<string, string[]> = {
  bastjan: ["the flour sacks", "the oven door", "the big trays"], selim: ["the barrels", "the cellar steps", "the long table"], nekane: ["the hull", "the big net", "the mooring chain"],
  koldo: ["the late boat", "a net", "the lobster pots"], femke: ["the new keel", "steaming a plank", "the slip"], gunvor: ["the bellows", "a load of iron", "the forge chimney"],
  idwal: ["the hoist", "the sacks", "the sails"], thirza: ["the field wall", "the hay", "the apples"], ewart: ["the delivery", "the top shelf", "the shop blind"],
  dervla: ["folding the paper", "the press roller", "shifting the type cases"], wilmot: ["the heavy parcels", "the mail boat's bag", "the garden"], yetunde: ["the surgery roof", "painting the waiting room", "the woodpile"],
  zdenka: ["the high shelves", "the damp books", "the reading room stove"], ratna: ["the oil cans", "the landing steps", "whitewashing the tower"], ousmane: ["the big loom", "the dye vats", "carrying the bolts of cloth"],
  joaquim: ["the hall clock", "the council papers", "the benches"],
};

export const OUTINGS: { thing: string; place: PlaceId; hour: number }[] = [
  { thing: "supper", place: "tavern", hour: 19 }, { thing: "a game of cards", place: "tavern", hour: 20 }, { thing: "a walk", place: "beach", hour: 18 },
  { thing: "a walk", place: "orchard", hour: 17 }, { thing: "an hour's fishing", place: "quay", hour: 18 }, { thing: "a look at the sea", place: "lookout", hour: 19 },
  { thing: "tea", place: "green", hour: 16 }, { thing: "a drink", place: "tavern", hour: 21 },
];

/** What each of them has to give, that needn't be bought. */
export const GIFTS: Record<string, string[]> = {
  bastjan: ["a loaf, still warm", "a seed cake"], selim: ["a bottle with an inch left in it", "a pickled egg"], nekane: ["two good herring", "a tide table"], koldo: ["a crab in a bucket", "a piece of smoked fish"],
  femke: ["a carved spoon", "a pot of varnish"], gunvor: ["a new hinge", "a boot scraper"], idwal: ["a bag of flour", "a stick of rhubarb"], thirza: ["a bag of russets", "half a dozen eggs"],
  ewart: ["a ball of string", "a tin of biscuits"], dervla: ["yesterday's paper", "a pencil"], wilmot: ["a pair of dry socks", "a cabbage out of the garden"], yetunde: ["a dozen eggs", "a tin of ointment"],
  zdenka: ["a book worth reading", "a pot of tea"], ratna: ["a shell", "a lantern glass"], ousmane: ["a good button", "a scarf"], joaquim: ["a clean copy of the notice", "a jar of plums"],
};

/** Whether telling b this would be telling them about themselves, or about what was done to them. */
const personal = (fact: Fact, b: string): boolean => fact.who.includes(b) || (fact.hurts?.includes(b) ?? false);

export const worth = (town: Town, fact: Fact): number => fact.weight * Math.max(0.12, 1 - (town.t - fact.t) / (DAY * 9));

/** The best thing a could tell b that b hasn't heard. */
export function newsFor(town: Town, a: string, b: string): Fact | undefined {
  const theirs = town.s.knows[b]!;
  let best: Fact | undefined;
  let bestWorth = 11;
  for (const key in town.s.knows[a]!) {
    if (theirs[key]) continue;
    const fact = town.s.facts[key];
    if (!fact || fact.secret || personal(fact, b) || fact.kind === "decided" || fact.kind === "visitor") continue;
    const w = worth(town, fact) * (0.5 + (town.s.knows[a]![key]!.s ?? 50) / 200);
    if (w > bestWorth) { best = fact; bestWorth = w; }
  }
  return best;
}

function matters(town: Town, a: string, b: string): Matter[] {
  const { rng, t } = town;
  const p = CAST[a]!;
  const tie = town.tie(a, b);
  const back = town.tie(b, a);
  const out: Matter[] = [{ kind: "small", a, b, score: 15 }];
  const inn = town.live(a).at.place === "tavern" && !town.live(a).go ? 1.7 : 1;

  const news = newsFor(town, a, b);
  if (news) out.push({ kind: "news", a, b, fact: news.id, score: worth(town, news) * (0.3 + p.temper.talk / 110) });
  if (tie.sore !== undefined && t - (tie.soreAt ?? t) > 60) out.push({ kind: "confront", a, b, fact: tie.sore, score: rng.chance((p.temper.fire + p.temper.nerve) / 900 * inn) ? 75 : 0 });
  if (tie.warm < -15) out.push({ kind: "quarrel", a, b, about: rng.pick(QUIBBLES), score: rng.chance((p.temper.fire / 420) * inn * (tie.warm < -50 ? 1.5 : 1)) ? 60 : 0 });
  else if (p.temper.fire > 55 && town.live(a).mood < -15 && tie.warm < 55) out.push({ kind: "quarrel", a, b, about: rng.pick(QUIBBLES), score: rng.chance(p.temper.fire / 900) ? 55 : 0 });
  for (const key in town.s.knows[a]!) {
    const fact = town.s.facts[key];
    if (!fact || town.s.knows[b]![key] || fact.kind === "decided" || !fact.secret || fact.past || fact.who.includes(b)) continue;
    if (fact.hurts?.includes(b)) {
      if (tie.warm > 25 && fact.who[0] !== a) out.push({ kind: "truth", a, b, fact: fact.id, score: rng.chance(p.temper.nerve / 1500 + p.temper.warmth / 2500) ? 70 : 0 });
    } else if (tie.warm > 45) out.push({ kind: "secret", a, b, fact: fact.id, score: rng.chance(p.temper.talk / 700) ? 58 : 0 });
  }
  if (tie.warm > 5 && back.warm > -10 && !town.sleepy(a) && t - (town.live(a).last.favour ?? -DAY) > DAY * 1.5) out.push({ kind: "favour", a, b, thing: rng.pick(FAVOURS[a]!), score: rng.chance(0.075) ? 52 : 0 });
  const keen = tie.warm + tie.spark * 0.6 + (town.loves(a) === b ? 25 : 0);
  if (keen > 38) {
    const outing = rng.pick(OUTINGS);
    const m = minuteOf(t);
    const today = outing.hour * 60 > m + 80;
    const at = t - m + (today ? 0 : DAY) + outing.hour * 60;
    if (freeAt(town, a, at) && freeAt(town, b, at) && !(outing.place === "tavern" && weekday(Math.floor(at / DAY)) === 0)) {
      out.push({ kind: "invite", a, b, thing: outing.thing, place: outing.place, at, score: rng.chance(0.07 + keen / 1100) ? 53 : 0 });
    }
  }
  const taken = town.partner(a) ?? town.partner(b);
  if (!taken && tie.spark > 64 && tie.warm > 30 && t - (town.live(a).last.asked ?? -DAY * 40) > DAY * 20) out.push({ kind: "confess", a, b, score: rng.chance(p.temper.nerve / 3600) ? 90 : 0 });
  const couple = town.partner(a);
  if (couple && town.loves(a) === b) {
    if (couple.stage === "courting" && t - couple.since > DAY * 20 && tie.warm > 60) out.push({ kind: "propose", a, b, score: rng.chance(p.temper.nerve / 900) ? 92 : 0 });
    if (couple.stage !== "wed" && (tie.warm < 20 || tie.sore !== undefined)) out.push({ kind: "part", a, b, score: rng.chance(tie.warm < 20 ? 0.2 : 0.03) ? 88 : 0 });
  }
  const debt = town.s.debts.find((d) => d.from === b && d.to === a);
  if (debt && a !== "ewart" && t - debt.since > DAY * 8) out.push({ kind: "dun", a, b, coins: debt.coins, score: rng.chance(p.temper.order / 2600) ? 62 : 0 });
  const mine = town.s.debts.find((d) => d.from === a && d.to === b);
  if (mine && town.live(a).purse > mine.coins + 22) out.push({ kind: "repay", a, b, coins: mine.coins, score: rng.chance(p.temper.order / 500) ? 64 : 0 });
  return out;
}

export function freeAt(town: Town, id: string, at: number): boolean {
  const p = CAST[id]!;
  const m = minuteOf(at);
  const day = Math.floor(at / DAY);
  const asleep = p.sleep < p.wake ? m >= p.sleep - 40 && m < p.wake + 20 : m >= p.sleep - 40 || m < p.wake + 20;
  const working = weekday(day) !== p.off && (p.from <= p.until ? m > p.from - 20 && m < p.until - 20 : m > p.from - 20 || m < p.until);
  return !asleep && !working && !town.live(id).plans.some((plan) => plan.place && Math.abs(plan.at - at) < 110);
}

const asleepAt = (id: string, at: number): boolean => { const p = CAST[id]!; const m = minuteOf(at); return p.sleep < p.wake ? m >= p.sleep - 60 && m < p.wake : m >= p.sleep - 60 || m < p.wake; };

/** Some people write things down, and some are sorry afterwards. */
const forgets = (town: Town, id: string): boolean => town.rng.chance((100 - CAST[id]!.temper.order) / 420);

const FROM_ERRAND: Partial<Record<string, MatterKind>> = { apologise: "apologise", confront: "confront", confess: "confess", propose: "propose", dun: "dun", repay: "repay", give: "give", tell: "truth", ask: "favour" };

function begin(town: Town, x: string, y: string, plan: Plan | undefined): void {
  let matter: Matter;
  if (plan) {
    const a = town.live(x).plans.includes(plan) ? x : y;
    town.drop(a, plan);
    matter = { kind: FROM_ERRAND[plan.do] ?? "small", a, b: a === x ? y : x, score: 90, ...(plan.fact !== undefined ? { fact: plan.fact } : {}), ...(plan.thing ? { thing: plan.thing } : {}), ...(plan.coins ? { coins: plan.coins } : {}) };
    if (matter.kind === "favour" && !matter.thing) matter.thing = town.rng.pick(FAVOURS[a]!);
    if (matter.kind === "truth") {
      const fact = town.fact(matter.fact);
      matter.kind = !fact || town.s.knows[matter.b]![fact.id] ? "small" : fact.hurts?.includes(matter.b) ? "truth" : "secret";
    }
    if (matter.kind === "confess" && (town.partner(a) || town.partner(matter.b))) matter.kind = "small";
  } else {
    const all = [...matters(town, x, y), ...matters(town, y, x)].filter((mt) => mt.score > 0);
    const top = Math.max(...all.map((mt) => mt.score));
    // Usually the thing that matters most; now and then just the weather.
    matter = top > 50 ? all.find((mt) => mt.score === top)! : town.rng.weigh(all, (mt) => mt.score * mt.score)!;
  }
  const { a, b } = matter;
  stand(town, x, y);
  const la = town.live(a);
  const place = la.at.place;
  const talk: Talk = { id: town.s.next++, a, b, place, t0: town.t, t1: town.t + 60, matter: matter.kind, lines: [], by: "waiting" };
  town.s.talks.push(talk);
  for (const id of [a, b]) {
    const l = town.live(id);
    l.doing = { kind: "talk", label: `talking to ${town.short(id === a ? b : a)}`, pose: l.doing.pose === "sit" ? "sit" : "stand", since: town.t, until: town.t + 200 };
  }
  town.tie(a, b).at = town.t;
  town.tie(b, a).at = town.t;
  if (!wantTalk(town, talk, matter)) finishTalk(town, talk, matter, undefined);
}

/** Brings two people face to face where they've met. */
function stand(town: Town, x: string, y: string): void {
  const lx = town.live(x);
  const ly = town.live(y);
  // Whoever is still stays; the other steps up.
  const [stay, come] = lx.go && !ly.go ? [y, x] : [x, y];
  halt(town, stay);
  halt(town, come);
  const s = town.live(stay).at;
  const c = town.live(come).at;
  let dx = c.x - s.x;
  let dz = c.z - s.z;
  let gap = Math.sqrt(dx * dx + dz * dz);
  if (gap < 0.2) { dx = 1; dz = 0; gap = 1; }
  const want = 1.45;
  if (Math.abs(gap - want) > 0.35) {
    // Face to face, but not on top of anyone else, in the sea or through a wall.
    const away = Math.atan2(dx, dz);
    const others = IDS.filter((id) => id !== x && id !== y).map((id) => town.spot(id));
    let best = { x: s.x + (dx / gap) * want, z: s.z + (dz / gap) * want };
    for (const by of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, Math.PI]) {
      const p = { x: s.x + Math.sin(away + by) * want, z: s.z + Math.cos(away + by) * want };
      if (others.some((o) => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 1.3) || shore(p.x) - p.z < 0.4 || buildingAt(p.x, p.z) !== (s.inside ? s.place : null)) continue;
      best = p;
      break;
    }
    const at = { ...c, ...best };
    town.live(come).at = { ...at, place: s.place, inside: s.inside, spot: 98 };
    // The step across is seen, not simulated: the view eases people to where they stand.
  }
  const now = town.live(come).at;
  const face = Math.atan2(now.x - s.x, now.z - s.z);
  town.live(stay).at = { ...s, face };
  town.live(come).at = { ...now, face: face + Math.PI };
}

/** Stops someone where they are on their way: stopped is not arrived, and a meal they were off to is still to be had. */
export function halt(town: Town, id: string): void {
  const l = town.live(id);
  if (!l.go) return;
  const { x, z } = town.spot(id);
  if (l.go.then.kind === "eat" && l.doing.kind === "walk") { l.food = Math.min(l.food, 50); delete l.last.meal; }
  l.at = { x, z, face: l.at.face, place: nearestPlace(x, z), spot: 98, inside: false };
  l.go = null;
}

export function nearestPlace(x: number, z: number): PlaceId {
  let best: PlaceId = "square";
  let bestGap = 1e9;
  for (const key in PLACE) {
    const p = PLACE[key as PlaceId];
    const gap = (p.x - x) ** 2 + (p.z - z) ** 2 - (p.open ? p.w * p.w : 0);
    if (gap < bestGap) { bestGap = gap; best = p.id; }
  }
  return best;
}

// ---------------------------------------------------------------- what comes of it

/** Settles a talk: the model's answer when there's a good one, else the code's own. */
export function finishTalk(town: Town, talk: Talk, matter: Matter, said: { lines: { who: string; say: string }[]; deeds: Deed[]; feel: { a: number; b: number } } | undefined): void {
  const result = said ?? byHeart(town, talk, matter);
  talk.by = said ? "model" : "code";
  const from = town.t;
  talk.lines = result.lines.map((l, i) => ({ ...l, at: from + 0.4 + i * 0.95 }));
  talk.t1 = Math.ceil(from + 1 + result.lines.length * 0.95);
  for (const id of [talk.a, talk.b]) town.live(id).doing.until = talk.t1;
  for (const deed of result.deeds) act(town, talk, matter, deed);
  // Passing the time does little; it's what comes of a talk that counts.
  const by = matter.kind === "small" || matter.kind === "news" ? 0.8 : 2.4;
  if (result.feel.a) { town.feel(talk.a, talk.b, result.feel.a * by); town.cheer(talk.a, result.feel.a * by * 0.5); }
  if (result.feel.b) { town.feel(talk.b, talk.a, result.feel.b * by); town.cheer(talk.b, result.feel.b * by * 0.5); }
  // The editor asks, and people answer: she leaves most talks with another thing or two.
  const source = talk.a === "dervla" ? talk.b : talk.b === "dervla" ? talk.a : undefined;
  if (source) for (let i = 0; i < 3; i++) { const more = newsFor(town, source, "dervla"); if (more) hear(town, "dervla", more, source); }
  if (result.feel.a > 0 && result.feel.b > 0) kindle(town, talk.a, talk.b);
  town.out.talks.push(talk);
  if ([talk.a, talk.b].sort().join() === "koldo,nekane" && town.s.used.spoke === undefined) {
    town.s.used.spoke = town.day;
    const [first, other] = talk.lines[0]?.who === "koldo" ? ["koldo", "nekane"] : ["nekane", "koldo"];
    const fact = town.happen("spoke", [first!, other!], { place: talk.place, about: "the light", weight: 84, said: `${town.short(first!)} spoke to ${town.short(other!)}, for the first time since the enquiry.`, lines: talk.lines });
    for (const id of ["nekane", "koldo"]) { town.s.since[id] = fact.said; town.cheer(id, 25); }
  }
}

/** Liking turning to more, now and then, between two people free for it. */
function kindle(town: Town, a: string, b: string): void {
  const x = town.tie(a, b);
  const y = town.tie(b, a);
  const pair = town.loves(a) === b;
  if (pair) { x.spark = clamp(x.spark + 0.4, 0, 100); y.spark = clamp(y.spark + 0.4, 0, 100); return; }
  if (town.partner(a) || town.partner(b)) return;
  if (x.spark > 8) x.spark = clamp(x.spark + 0.6, 0, 100);
  if (y.spark > 8) y.spark = clamp(y.spark + 0.6, 0, 100);
  const [p, q] = [CAST[a]!, CAST[b]!];
  if (a === "ratna" || b === "ratna" || (a === "koldo" && b === "nekane") || (a === "nekane" && b === "koldo")) return;
  if (Math.abs(p.age - q.age) > 16 || x.warm < 40 || x.spark > 8 || !town.rng.chance(0.004)) return;
  x.spark = 22;
}

const hurtful = (fact: Fact): boolean => (fact.sting ?? 0) > 0 || ["quarrel", "letdown", "kept", "refused"].includes(fact.kind);

/** b hears of a fact, and minds it if it's theirs to mind. */
export function hear(town: Town, b: string, fact: Fact, from: string): void {
  if (!town.learn(b, fact, "heard", from)) return;
  const doer = fact.who[0];
  if (fact.hurts?.includes(b) && doer && doer !== b) {
    mind(town, b, doer, fact, fact.sting ?? 20);
  } else if (doer && doer !== b && hurtful(fact)) {
    town.feel(b, doer, -(fact.weight / 14));
  } else if (doer && doer !== b && ["helped", "returned", "visited", "won"].includes(fact.kind)) {
    town.feel(b, doer, fact.weight / 14);
  }
}

/** Someone holds something against someone. */
export function mind(town: Town, id: string, doer: string, fact: Fact, sting: number): void {
  if (id === doer) return;
  const p = CAST[id]!;
  town.feel(id, doer, -sting * (1.15 - p.temper.warmth / 200));
  town.cheer(id, -sting * 0.5);
  const tie = town.tie(id, doer);
  tie.sore = fact.id;
  tie.soreAt = town.t;
  wantChoice(town, id, "sore", { fact: fact.id, who: doer });
}

export function act(town: Town, talk: Talk, matter: Matter, deed: Deed): void {
  const { a, b, place } = talk;
  const { t, rng } = town;
  const lines = (): Line[] => talk.lines;
  const other = (id: string) => (id === a ? b : a);
  const hidden = town.live(a).at.inside && place !== "tavern";
  switch (deed.do) {
    case "tell": {
      const fact = town.fact(deed.fact);
      const to = other(deed.from);
      if (!fact || !town.s.knows[deed.from]![fact.id]) return;
      if (fact.secret && fact.hurts?.includes(to) && !fact.who.includes(to) && !town.s.knows[to]![fact.id] && fact.who[0] !== deed.from) {
        town.happen("turned", [deed.from, to], { about: fact.about, weight: 34, hidden: true, lines: lines(), ...(PRIVATE.has(fact.kind) ? { secret: true } : {}) });
        town.feel(to, deed.from, CAST[to]!.temper.warmth > 45 ? 6 : -8);
        // The one it was kept from has it now, and nobody need break it to them again.
        delete fact.secret;
      }
      return hear(town, to, fact, deed.from);
    }
    case "quarrel": {
      const heat = (CAST[a]!.temper.fire + CAST[b]!.temper.fire) / 200;
      const fact = town.happen("quarrel", [a, b], { about: deed.about, weight: Math.round(30 + heat * 26 + (matter.kind === "confront" ? 12 : 0)), hidden, lines: lines() });
      for (const id of [a, b]) {
        town.feel(id, other(id), -(9 + heat * 16) * (1.2 - CAST[id]!.temper.warmth / 180));
        town.cheer(id, -9);
        const tie = town.tie(id, other(id));
        if (tie.sore === undefined) { tie.sore = fact.id; tie.soreAt = t; }
      }
      wantChoice(town, rng.chance(0.5) ? a : b, "quarrelled", { fact: fact.id });
      return;
    }
    case "makeup": {
      const old = town.tie(a, b).sore ?? town.tie(b, a).sore;
      for (const id of [a, b]) {
        const tie = town.tie(id, other(id));
        delete tie.sore;
        delete tie.soreAt;
        town.feel(id, other(id), tie.warm < 0 ? 22 : 13);
        town.cheer(id, 9);
        town.live(id).plans = town.live(id).plans.filter((plan) => !(isErrand(plan) && plan.who === other(id) && (plan.do === "apologise" || plan.do === "confront")));
      }
      town.happen("madeup", [deed.from, other(deed.from)], { about: deed.about, weight: 34 + Math.min(20, (town.fact(old)?.weight ?? 0) / 4), hidden, lines: lines() });
      return;
    }
    case "favour": {
      // `from` asks; the other comes.
      const helper = other(deed.from);
      const work = CAST[deed.from]!.work;
      for (const hour of [10, 12, 14, 16, 18, 8]) {
        const at = t - minuteOf(t) + (deed.when === "today" ? 0 : DAY) + hour * 60;
        if (at < t + 45 || !freeAt(town, helper, at)) continue;
        if (asleepAt(deed.from, at)) continue;
        town.live(deed.from).last.favour = t;
        for (const id of [helper, deed.from]) if (!forgets(town, id)) town.plan(id, { do: "help", who: other(id), place: work, at, until: at + 70, thing: deed.thing, ...(id === deed.from ? { mine: true } : {}) });
        return;
      }
      return;
    }
    case "meet": {
      const at = t - minuteOf(t) + (deed.when === "today" ? 0 : DAY) + deed.hour * 60;
      if (at < t + 20 || !freeAt(town, a, at) || !freeAt(town, b, at)) return;
      for (const id of [a, b]) if (!forgets(town, id)) town.plan(id, { do: "meet", who: other(id), place: deed.place, at, until: at + 75, thing: deed.for });
      return;
    }
    case "give": {
      const to = other(deed.from);
      town.happen("gave", [deed.from, to], { thing: deed.thing, weight: 22, hidden, lines: lines() });
      town.feel(to, deed.from, 9);
      town.cheer(to, 7);
      return;
    }
    case "pay": {
      const to = other(deed.from);
      const debt = town.s.debts.find((d) => d.from === deed.from && d.to === to);
      const coins = Math.min(deed.coins, debt ? debt.coins : 25, Math.floor(town.live(deed.from).purse));
      if (coins < 1) return;
      town.pay(deed.from, -coins);
      town.pay(to, coins);
      if (debt) {
        debt.coins -= coins;
        if (debt.coins <= 0) town.s.debts = town.s.debts.filter((d) => d !== debt);
        town.happen("repaid", [deed.from, to], { coins, about: "the money", weight: 24, hidden });
        town.feel(to, deed.from, 9);
      } else {
        town.s.debts.push({ from: to, to: deed.from, coins, since: t });
        town.happen("lent", [deed.from, to], { coins, about: "a loan", weight: 24, hidden });
        town.feel(to, deed.from, 7);
      }
      return;
    }
    case "forget": {
      const debt = town.s.debts.find((d) => d.from === b && d.to === a) ?? town.s.debts.find((d) => d.from === a && d.to === b);
      if (!debt) return;
      town.s.debts = town.s.debts.filter((d) => d !== debt);
      town.happen("letoff", [debt.to, debt.from], { coins: debt.coins, about: "the money", weight: 30, hidden });
      town.feel(debt.from, debt.to, 16);
      return;
    }
    case "court": {
      town.live(a).last.asked = t;
      if (town.partner(a) || town.partner(b)) return;
      if (deed.yes) {
        town.s.couples.push({ a, b, since: t, stage: "courting" });
        town.happen("courting", [a, b], { about: `${town.short(a)} and ${town.short(b)}`, weight: 62, hidden, lines: lines() });
        for (const id of [a, b]) { town.cheer(id, 30); town.feel(id, other(id), 18); const tie = town.tie(id, other(id)); tie.spark = Math.max(tie.spark, 66); }
      } else {
        town.happen("refused", [a, b], { about: `${town.short(a)} asking ${town.short(b)}`, weight: 48, hidden: true, secret: true, lines: lines() });
        town.cheer(a, -26);
        town.feel(a, b, -10);
        town.tie(a, b).spark *= 0.45;
      }
      return;
    }
    case "marry": {
      const couple = town.partner(a);
      if (!couple || town.loves(a) !== b || couple.stage !== "courting") return;
      if (deed.yes) {
        couple.stage = "engaged";
        couple.since = t;
        town.happen("engaged", [a, b], { about: "the wedding", weight: 72, hidden, lines: lines() });
        for (const id of [a, b]) town.cheer(id, 25);
      } else { town.cheer(a, -18); couple.since = t; }
      return;
    }
    case "part": {
      const couple = town.partner(a);
      if (!couple || town.loves(a) !== b || couple.stage === "wed") return;
      town.s.couples = town.s.couples.filter((c) => c !== couple);
      town.happen("parted", [a, b], { about: "the parting", weight: 58, hidden, lines: lines() });
      for (const id of [a, b]) { town.cheer(id, -20); town.tie(id, other(id)).spark *= 0.3; town.live(id).last.asked = t; }
      return;
    }
  }
}

/** The news in one breath, as said by `who`: short enough for a bubble. */
export function gist(town: Town, who: string, fact: Fact): string {
  const part = fact.who.indexOf(who);
  if (part === 0 || part === 1) {
    const mine = MINE[fact.kind]?.[part];
    if (mine) return fill(mine, { a: town.short(fact.who[0]!), b: town.short(fact.who[1] ?? ""), place: fact.place ? PLACE[fact.place].name : "", about: fact.about, thing: fact.kind === "got" ? asMine(who, fact.thing ?? "") : fact.thing ?? "", coins: fact.coins ?? 0 });
    return `I've had a day of it, over ${own(town, who, fact.about)}.`;
  }
  if (fact.brief) return fact.brief;
  if (fact.said.length <= 88) return fact.said;
  // The first thing that happened is the news; the rest can wait to be asked for.
  const first = fact.said.split(/, (?:and|but|which|who) |; /)[0]!;
  if (first.length >= 22 && first.length <= 96) return `${first}.`;
  return fact.kind === "out" ? `It's all come out, about ${fact.about}.` : fact.who[0] ? `It's ${town.short(fact.who[0])}. It's about ${fact.about}.` : `It's about ${fact.about}.`;
}

// ---------------------------------------------------------------- with no model

function skyLine(town: Town, id: string): string {
  const sky = town.s.sky;
  return line(town, id, sky.snow > 0.3 ? "snow" : sky.rain > 0.3 ? "rain" : sky.fog > 0.45 ? "fog" : sky.wind > 0.65 ? "wind" : sky.cloud < 0.5 ? "fine" : "chat");
}

/** How a talk goes by temperament and chance, in lines written for each person. */
export function byHeart(town: Town, talk: Talk, m: Matter): { lines: { who: string; say: string }[]; deeds: Deed[]; feel: { a: number; b: number } } {
  const { a, b } = m;
  const { rng } = town;
  const pa = CAST[a]!.temper;
  const pb = CAST[b]!.temper;
  const ab = town.tie(a, b);
  const ba = town.tie(b, a);
  const lines: { who: string; say: string }[] = [];
  const deeds: Deed[] = [];
  const feel = { a: ab.warm > -20 ? 0.5 : 0, b: ba.warm > -20 ? 0.5 : 0 };
  const say = (who: string, text: string) => lines.push({ who, say: cap(text) });
  const greet = () => {
    say(a, line(town, a, ab.warm > 28 ? "hello" : "cool"));
    if (rng.chance(0.65)) say(b, line(town, b, ba.warm > 28 ? "hello" : "cool"));
  };
  const fact = town.fact(m.fact);
  const slots = { about: m.about ?? fact?.about ?? "it", thing: m.thing ?? "", coins: m.coins ?? 0 };
  const row = (about: string, opened = false) => {
    if (!opened) say(a, fill(line(town, a, "gripe"), { about }));
    say(b, line(town, b, "retort"));
    if (rng.chance(0.6)) say(a, line(town, a, "retort"));
    say(rng.chance(0.5) ? a : b, line(town, lines[lines.length - 1]!.who === a ? b : a, "off"));
    // The last word belongs to whoever didn't have the one before.
    lines[lines.length - 1]!.who = lines[lines.length - 2]!.who === a ? b : a;
    deeds.push({ do: "quarrel", about });
    feel.a = 0;
    feel.b = 0;
  };

  switch (m.kind) {
    case "news": case "secret": case "truth": {
      if (!fact) break;
      if (m.kind === "news") greet(); else say(a, line(town, a, "hello"));
      say(a, fill(line(town, a, m.kind === "news" ? "news" : "secret"), { news: gist(town, a, fact) }));
      say(b, line(town, b, hurtful(fact) || ["ill", "fire", "damage", "letdown", "parted"].includes(fact.kind) || (m.kind === "truth") ? "sorry_to_hear" : "well_well"));
      deeds.push({ do: "tell", from: a, fact: fact.id });
      // One thing for another.
      const back = newsFor(town, b, a);
      if (back && back.id !== fact.id && rng.chance(0.25 + pb.talk / 160)) {
        say(b, fill(line(town, b, "news"), { news: gist(town, b, back) }));
        say(a, line(town, a, hurtful(back) ? "sorry_to_hear" : "well_well"));
        deeds.push({ do: "tell", from: b, fact: back.id });
      }
      if (rng.chance(0.35)) say(b, line(town, b, "bye"));
      feel.a += 0.4;
      break;
    }
    case "quarrel": row(slots.about); break;
    case "confront": {
      say(a, fill(line(town, a, "gripe"), slots));
      const owns = 0.12 + pb.warmth / 260 + ba.warm / 420 + (pb.nerve - pb.fire) / 500;
      if (rng.chance(owns)) {
        say(b, fill(line(town, b, "sorry"), slots));
        if (rng.chance(0.35 + pa.warmth / 190)) { say(a, line(town, a, "forgive")); say(b, line(town, b, "thanks")); deeds.push({ do: "makeup", from: b, about: slots.about }); feel.a = 1.5; feel.b = 1.5; }
        else { say(a, line(town, a, "refuse")); feel.b = -1; }
      } else row(slots.about, true);
      break;
    }
    case "apologise": {
      say(a, fill(line(town, a, "sorry"), slots));
      const days = (town.t - (ba.soreAt ?? town.t)) / DAY;
      if (rng.chance(clamp(0.28 + pb.warmth / 210 + ba.warm / 260 + days * 0.04, 0.08, 0.95))) {
        say(b, line(town, b, "forgive"));
        say(a, line(town, a, "thanks"));
        if (rng.chance(0.5)) say(b, line(town, b, "chat"));
        deeds.push({ do: "makeup", from: a, about: slots.about });
        feel.a = 1.5; feel.b = 1.5;
      } else { say(b, line(town, b, "refuse")); say(a, line(town, a, "bye")); feel.a = -1.5; feel.b = -0.5; }
      break;
    }
    case "favour": {
      greet();
      say(a, fill(line(town, a, "ask"), slots));
      if (rng.chance(clamp(0.4 + ba.warm / 130 + pb.warmth / 320, 0.05, 0.95))) {
        say(b, line(town, b, "yes")); say(a, line(town, a, "thanks"));
        deeds.push({ do: "favour", from: a, thing: slots.thing, when: rng.chance(0.4) ? "today" : "tomorrow" });
        feel.a = 1;
      } else { say(b, line(town, b, "no")); feel.a = -1; feel.b = 0; }
      break;
    }
    case "invite": {
      greet();
      const m2 = minuteOf(m.at!);
      const today = Math.floor(m.at! / DAY) === town.day;
      say(a, fill(line(town, a, "invite"), { plan: `${m.thing} at ${PLACE[m.place!].name} ${today ? "later" : "tomorrow"}` }));
      if (rng.chance(clamp(0.5 + ba.warm / 150 + ba.spark / 200, 0.05, 0.97))) {
        say(b, line(town, b, "yes"));
        deeds.push({ do: "meet", for: m.thing!, place: m.place!, when: today ? "today" : "tomorrow", hour: m2 / 60 });
        feel.a = 1.2; feel.b = 1;
      } else { say(b, line(town, b, "no")); feel.a = -0.8; }
      if (rng.chance(0.4)) say(a, line(town, a, "bye"));
      break;
    }
    case "give": {
      say(a, line(town, a, ab.warm > 28 ? "hello" : "cool"));
      say(a, fill(line(town, a, "give"), slots));
      say(b, line(town, b, "thanks"));
      deeds.push({ do: "give", from: a, thing: slots.thing });
      if (ba.sore !== undefined && rng.chance(0.2 + pb.warmth / 200)) { say(b, line(town, b, "forgive")); deeds.push({ do: "makeup", from: a, about: town.fact(ba.sore)?.about ?? "all that" }); }
      feel.a = 1; feel.b = 1.2;
      break;
    }
    case "confess": case "propose": {
      say(a, line(town, a, "hello"));
      say(a, line(town, a, "love"));
      const yes = m.kind === "propose" ? rng.chance(clamp(ba.warm / 90 + ba.spark / 200, 0.05, 0.95)) : rng.chance(ba.spark > 45 ? 0.88 : ba.spark > 24 ? 0.45 : clamp(ba.warm / 900, 0.02, 0.1));
      say(b, line(town, b, yes ? "love_yes" : "love_no"));
      deeds.push(m.kind === "propose" ? { do: "marry", yes } : { do: "court", yes });
      feel.a = yes ? 2 : -0.5; feel.b = yes ? 2 : 0;
      break;
    }
    case "part": {
      say(a, line(town, a, "cool")); say(a, line(town, a, "off")); say(b, line(town, b, "love_no"));
      deeds.push({ do: "part" });
      feel.a = -1; feel.b = -1.5;
      break;
    }
    case "dun": {
      say(a, line(town, a, "cool"));
      say(a, fill(line(town, a, "dun"), slots));
      if (town.live(b).purse > slots.coins + 6) { say(b, line(town, b, "yes")); deeds.push({ do: "pay", from: b, coins: slots.coins }); }
      else if (rng.chance(pa.warmth / 700)) { say(b, fill(line(town, b, "sorry"), { about: "the money" })); say(a, line(town, a, "forgive")); deeds.push({ do: "forget", coins: slots.coins }); }
      else {
        say(b, fill(line(town, b, "sorry"), { about: "the money" }));
        say(a, line(town, a, "bye"));
        town.happen("dunned", [a, b], { coins: slots.coins, about: "the money", weight: 22, hidden: true });
        town.s.debts.filter((d) => d.from === b && d.to === a).forEach((d) => { d.since = town.t - DAY * 2; });
        feel.a = -0.6; feel.b = -1.2;
      }
      break;
    }
    case "repay": {
      greet();
      say(a, fill(line(town, a, "give"), { thing: "the money I owe you" }));
      say(b, line(town, b, "thanks"));
      deeds.push({ do: "pay", from: a, coins: slots.coins });
      feel.b = 1.5;
      break;
    }
  }
  if (!lines.length) {
    greet();
    say(a, rng.chance(0.4) ? skyLine(town, a) : line(town, a, "chat"));
    say(b, rng.chance(0.3) ? skyLine(town, b) : line(town, b, "chat"));
    if (rng.chance(0.45)) say(a, line(town, a, "chat"));
    if (rng.chance(0.45)) say(b, line(town, b, "bye"));
    // Two people who can't stand each other don't enjoy it.
    const spark = rng.next() * 1.4 - 0.25;
    feel.a = ab.warm < -20 ? -0.3 : spark;
    feel.b = ba.warm < -20 ? -0.3 : spark;
  }
  return { lines: lines.slice(0, 8), deeds, feel };
}

export function endTalks(town: Town): void {
  if (!town.s.talks.length) return;
  for (const talk of town.s.talks) {
    if (talk.by === "waiting" || town.t < talk.t1) continue;
    for (const id of [talk.a, talk.b]) {
      const l = town.live(id);
      if (l.doing.kind === "talk") l.doing.until = town.t;
    }
  }
  town.s.talks = town.s.talks.filter((talk) => talk.by === "waiting" || town.t < talk.t1);
}
