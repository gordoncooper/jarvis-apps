// What time brings round: weather, appointments kept and missed, things that befall people, old
// secrets, festivals, the council and what it builds, money, illness, forgetting.

import { DAY, YEAR_DAYS, dayOf, ofYear, seasonOf, weekday } from "./clock.ts";
import { WANTS } from "./cast.ts";
import { INCIDENTS } from "./incidents.ts";
import { PLACE, route, type PlaceId } from "./map.ts";
import { diaries, issue, dayRow } from "./press.ts";
import { REVEALS } from "./reveals.ts";
import { company, openNow } from "./days.ts";
import type { Going, Plan, Sky } from "./state.ts";
import { mind } from "./talks.ts";
import { wantChoice } from "./think.ts";
import { CAST, IDS, clamp, round } from "./folk.ts";
import type { Town } from "./town.ts";
import type { HappeningKind, WorkKind } from "../web/scene/contract.ts";
import type { Incident } from "./words.ts";

/** Each name takes "is". */
export const WORKS: Record<WorkKind, { name: string; place: PlaceId }> = {
  bandstand: { name: "the bandstand on the green", place: "green" },
  fountain: { name: "the fountain", place: "square" },
  lamps: { name: "the string of quay lamps", place: "quay" },
  flowerbeds: { name: "the flower garden by the square", place: "square" },
  greenhouse: { name: "the town greenhouse", place: "farm" },
  swing: { name: "the orchard swing", place: "orchard" },
  mast: { name: "the signal mast", place: "lookout" },
  statue: { name: "a statue of the goose", place: "square" },
};

/** Where each happening stands. */
export const STANDS: Record<HappeningKind, { x: number; z: number; place: PlaceId }> = {
  whale: { x: 4, z: 33, place: "quay" }, balloon: { x: -39, z: -19, place: "green" }, fire: { x: -13, z: 1, place: "bakery" },
  goose: { x: -3, z: 8.4, place: "square" }, marrow: { x: 3.9, z: -1.6, place: "square" }, fiddler: { x: 2.8, z: 1.2, place: "square" },
  crate: { x: -39.5, z: 19.6, place: "beach" }, lights: { x: 0, z: 0, place: "lookout" }, stall: { x: 4.4, z: 7.4, place: "square" },
  bonfire: { x: -43, z: 14.5, place: "beach" }, lanterns: { x: 0, z: 3, place: "square" }, race: { x: 15, z: 29, place: "quay" }, note: { x: -3.4, z: -4.3, place: "square" }, purse: { x: 1.7, z: 6.6, place: "square" },
};

interface Feast { day: number; name: string; place: PlaceId; from: number; until: number; scene: HappeningKind; prizes?: { thing: string; who: string[] }[] }
const FEASTS: readonly Feast[] = [
  { day: 8, name: "the blossom supper", place: "orchard", from: 17 * 60, until: 21 * 60, scene: "lanterns" },
  { day: 20, name: "the harbour race", place: "quay", from: 14 * 60, until: 17 * 60, scene: "race", prizes: [{ thing: "the harbour race", who: ["nekane", "koldo", "ousmane", "femke", "wilmot", "gunvor"] }] },
  { day: 27, name: "the midsummer bonfire", place: "beach", from: 20 * 60, until: 23 * 60, scene: "bonfire" },
  { day: 34, name: "the autumn fair", place: "square", from: 11 * 60, until: 16 * 60, scene: "stall", prizes: [{ thing: "the loaf prize", who: ["bastjan", "yetunde", "thirza", "ewart"] }, { thing: "the cider prize", who: ["thirza", "selim", "idwal"] }] },
  { day: 48, name: "lantern night", place: "square", from: 17 * 60, until: 21 * 60, scene: "lanterns" },
  { day: 55, name: "the year's-end bonfire", place: "beach", from: 18 * 60, until: 22 * 60, scene: "bonfire" },
];
export const feastOn = (day: number): Feast | undefined => FEASTS.find((f) => f.day === ofYear(day));

// ---------------------------------------------------------------- weather

const AIR: Record<string, Sky> = {
  fine: { cloud: 0.15, rain: 0, snow: 0, fog: 0, wind: 0.25 }, cloud: { cloud: 0.75, rain: 0, snow: 0, fog: 0.05, wind: 0.35 },
  rain: { cloud: 0.95, rain: 0.75, snow: 0, fog: 0.1, wind: 0.45 }, shower: { cloud: 0.7, rain: 0.45, snow: 0, fog: 0, wind: 0.4 },
  wind: { cloud: 0.55, rain: 0, snow: 0, fog: 0, wind: 0.85 }, fog: { cloud: 0.6, rain: 0, snow: 0, fog: 0.85, wind: 0.05 },
  snow: { cloud: 0.9, rain: 0, snow: 0.8, fog: 0.1, wind: 0.25 }, gale: { cloud: 1, rain: 0.8, snow: 0, fog: 0, wind: 1 },
};
const ODDS: Record<string, number>[] = [
  { fine: 5, cloud: 4, rain: 1.6, shower: 2.2, wind: 1.6, fog: 0.8 },
  { fine: 8, cloud: 2.6, rain: 0.8, shower: 1.2, wind: 1, fog: 0.5 },
  { fine: 3.6, cloud: 4, rain: 2.6, shower: 1.6, wind: 2.4, fog: 1.6 },
  { fine: 3, cloud: 4, rain: 1.4, shower: 0.6, wind: 1.8, fog: 1.2, snow: 3.6 },
];

function weather(town: Town): void {
  const { s, rng, t } = town;
  if (t >= s.aim.until) {
    const names = Object.keys(ODDS[seasonOf(town.day)]!);
    const name = rng.weigh(names, (n) => ODDS[seasonOf(town.day)]![n]! * (n === s.aim.name ? 0.5 : 1))!;
    setAir(town, name, rng.int(4, name === "rain" ? 7 : 11) * 60);
  }
  for (const key of ["cloud", "rain", "snow", "fog", "wind"] as const) {
    const to = s.aim[key];
    const from = s.sky[key];
    s.sky[key] = Math.abs(to - from) < 0.03 ? to : round(from + (to - from) * 0.55);
  }
}

export function setAir(town: Town, name: string, minutes: number): void { town.s.aim = { ...AIR[name]!, until: town.t + minutes, name }; }

// ---------------------------------------------------------------- every hour

export function hourly(town: Town): void {
  const { s, rng, minute: m } = town;
  weather(town);
  if (s.sky.snow > 0.25 && seasonOf(town.day) === 3 && town.day - (s.used.snowed ?? -99) > YEAR_DAYS / 2) {
    s.used.snowed = town.day;
    town.happen("snow", [], { place: null, about: "the snow", weight: 34, by: IDS.filter((id) => town.awake(id)) });
  }
  if (s.aim.name === "gale" && s.sky.wind > 0.9 && town.day - (s.used.gale ?? -99) > 2) gale(town);
  if (s.aim.name === "wind" && seasonOf(town.day) >= 2 && rng.chance(0.03)) setAir(town, "gale", rng.int(6, 9) * 60);
  if (m >= 360 && m <= 1320 && rng.chance(0.23)) befall(town);
  if (m === 480) morning(town);
  s.going = s.going.filter((g) => g.until > town.t);
}

/** Every minute: appointments, the scene of an old secret, and those who come upon something. */
export function minutely(town: Town): void {
  for (const id of IDS) for (const plan of town.live(id).plans) if (!appointment(town, id, plan)) break;
  if (town.s.scene) scene(town);
  if (town.t % 5 === 0) comeUpon(town);
  const m = town.minute;
  if (m === 1410) diaries(town);
  if (m === 45) issue(town);
}

// ---------------------------------------------------------------- appointments

const isAt = (town: Town, id: string, place: PlaceId): boolean => town.whereabouts(id) === place;

/** Late, and on the way: worth another minute. */
const coming = (town: Town, id: string, place: PlaceId): boolean => town.live(id).go?.to.place === place;

/** False when the plans changed and the caller must stop reading them. */
function appointment(town: Town, id: string, plan: Plan): boolean {
  const { t } = town;
  const well = (who: string) => town.awake(who) && town.live(who).ill <= t;
  if (plan.place && t >= plan.at - 15) {
    const here = isAt(town, id, plan.place);
    if (here) plan.came ??= t;
    if (plan.who && isAt(town, plan.who, plan.place)) { plan.seen = (plan.seen ?? 0) + 1; if (here) plan.both = (plan.both ?? 0) + 1; }
  }
  if (plan.do === "hand in" && plan.came !== undefined) {
    town.drop(id, plan);
    town.happen("returned", [id], { place: "hall", coins: plan.coins ?? 40, about: "the purse", weight: 40 });
    town.cheer(id, 8);
    return false;
  }
  if (plan.do === "meet" && plan.who && plan.place) {
    const other = plan.who;
    const theirs = town.live(other).plans.find((p) => p.do === "meet" && p.who === id && p.at === plan.at);
    const here = isAt(town, id, plan.place);
    if (here && isAt(town, other, plan.place) && t >= plan.at - 12 && well(id) && well(other)) {
      clear();
      // Rain sends them in under the nearest roof, and that's what's told of it.
      const roof = PLACE[plan.place].open && town.s.sky.rain > 0.35 ? shelter(town, plan.place) : undefined;
      if (roof) {
        for (const [x, y] of [[id, other], [other, id]] as const) {
          town.plan(x, { do: "shelter", who: y, place: roof, at: t, until: t + 75, thing: plan.thing! });
          if (town.live(x).doing.kind !== "talk") town.live(x).doing.until = t;
        }
        return false;
      }
      town.happen("met", [id, other], { place: plan.place, thing: plan.thing!, about: plan.thing!, weight: 16 });
      settleIn(town, id, other, plan);
      return false;
    }
    if (here && t > plan.at + 42 && t - (plan.came ?? t) >= 25 && !coming(town, other, plan.place)) {
      clear();
      // "Didn't come" is only ever said of someone who didn't, however briefly.
      if (town.live(other).ill > t || plan.seen || theirs?.came !== undefined) return false;
      const fact = town.happen("stoodup", [id, other], { place: plan.place, about: "being left waiting", weight: 30 });
      town.learn(other, fact, "heard", id);
      mind(town, id, other, fact, 14);
      return false;
    }
    if (t > plan.at + 70) { clear(); return false; }
    return true;
    function clear() { town.drop(id, plan); if (theirs) town.drop(other, theirs); }
  }
  if (plan.do === "shelter" && plan.who && plan.place && isAt(town, id, plan.place) && isAt(town, plan.who, plan.place) && well(id) && well(plan.who)) {
    const other = plan.who;
    for (const x of [id, other]) town.live(x).plans = town.live(x).plans.filter((p) => p.do !== "shelter");
    town.happen("sheltered", [id, other], { place: plan.place, thing: plan.thing!, about: `${plan.thing} in the rain`, weight: 18 });
    settleIn(town, id, other, plan);
    return false;
  }
  if (plan.do === "sit with" && plan.who && plan.place && isAt(town, id, plan.place)) {
    town.drop(id, plan);
    if (town.live(plan.who).ill < t || !isAt(town, plan.who, plan.place)) return false;
    town.happen("visited", [id, plan.who], { place: plan.place, thing: plan.thing ?? "some soup", about: `calling on ${town.short(plan.who)}`, weight: 26 });
    town.feel(plan.who, id, 11);
    town.cheer(plan.who, 10);
    return false;
  }
  if (plan.do === "help" && !plan.mine && plan.who && plan.place) {
    const other = plan.who;
    const theirs = town.live(other).plans.find((p) => p.do === "help" && p.mine && p.who === id && p.at === plan.at);
    const here = isAt(town, id, plan.place);
    if (here && isAt(town, other, plan.place) && (plan.both ?? 0) >= 12 && well(id) && well(other)) {
      town.drop(id, plan);
      if (theirs) town.drop(other, theirs);
      helped(town, id, other, plan);
      return false;
    }
    return true;
  }
  if (plan.do === "help" && plan.mine && plan.who && plan.place && t > plan.at + 45 && t - (plan.came ?? t) >= 25 && isAt(town, id, plan.place) && !coming(town, plan.who, plan.place)) {
    const other = plan.who;
    const theirs = town.live(other).plans.find((p) => p.do === "help" && !p.mine && p.who === id && p.at === plan.at);
    // Late, but at it now.
    if (theirs && isAt(town, other, plan.place) && well(other)) return true;
    town.drop(id, plan);
    if (theirs) town.drop(other, theirs);
    // Whoever looked in and left again neither helped nor stayed away.
    if (town.live(other).ill > t || plan.seen || theirs?.came !== undefined) return false;
    const fact = town.happen("letdown", [other, id], { place: plan.place, thing: plan.thing!, about: `the promised hand with ${plan.thing}`, weight: 30 });
    mind(town, id, other, fact, 15);
    return false;
  }
  return true;
}

/** Two who came for each other's company get it, till the same minute. */
function settleIn(town: Town, id: string, other: string, plan: Plan): void {
  const lasts = town.rng.int(35, 60);
  const talking = [id, other].some((x) => town.live(x).doing.kind === "talk");
  for (const [x, y] of [[id, other], [other, id]] as const) {
    const l = town.live(x);
    if (!talking) company(town, x, y, plan.do === "shelter" ? "shelter" : plan.thing!, plan.place!, lasts);
    if (plan.thing === "supper") { l.food = Math.min(100, l.food + 60); l.last.meal = town.t; town.pay(x, -3); town.pay("selim", 3); }
    town.feel(x, y, 5);
    town.cheer(x, 9);
    town.tie(x, y).at = Math.min(town.tie(x, y).at, town.t - 80);
  }
}

/** Where people go in out of the rain: the nearest roof that's nobody's front room. */
function shelter(town: Town, from: PlaceId): PlaceId {
  const roofs = (["netloft", "boatyard", "mill", "farm", "hall", "library", "tavern"] as PlaceId[]).filter((id) => id !== "tavern" || openNow(town, id));
  return roofs.reduce((best, id) => (route(PLACE[from].node, PLACE[id].node).len < route(PLACE[from].node, PLACE[best].node).len ? id : best));
}

function helped(town: Town, id: string, other: string, plan: Plan): void {
  town.happen("helped", [id, other], { place: plan.place!, thing: plan.thing!, about: plan.thing!, weight: 24 });
  town.feel(other, id, 11);
  town.feel(id, other, 4);
  for (const x of [id, other]) town.cheer(x, 6);
  town.tie(id, other).at = Math.min(town.tie(id, other).at, town.t - 80);
  if (town.tie(other, id).sore !== undefined && town.rng.chance(0.4)) { delete town.tie(other, id).sore; delete town.tie(other, id).soreAt; }
}

// ---------------------------------------------------------------- things that befall people

/** Whether someone is where a thing could befall them. */
function fits(town: Town, inc: Incident, id: string): boolean {
  const { place, inside } = town.live(id).at;
  switch (inc.at) {
    case undefined: case "away": return true;
    case "home": return place === town.home(id);
    case "in": return inside;
    case "out": return !inside;
    default: return place === inc.at;
  }
}

const airNow = (sky: Sky): string[] => [sky.rain > 0.3 ? "rain" : "", sky.wind > 0.65 ? "wind" : "", sky.snow > 0.3 ? "snow" : "", sky.fog > 0.4 ? "fog" : "", sky.cloud < 0.5 && sky.rain < 0.1 ? "fine" : ""];

function befall(town: Town): void {
  const { rng, s } = town;
  const air = airNow(s.sky);
  const could = (id: string) => town.awake(id) && town.live(id).doing.kind !== "talk" && !town.live(id).go;
  const list: { inc: Incident; as: string[] }[] = [];
  for (const inc of INCIDENTS) {
    if (town.day - (s.used[`i.${inc.id}`] ?? -999) < (inc.a === "*" ? 28 : inc.secret ? 112 : 64)) continue;
    if ((inc.season !== undefined && inc.season !== seasonOf(town.day)) || (inc.weather && !air.includes(inc.weather))) continue;
    const as = (inc.a === "*" ? IDS : [inc.a]).filter((id) => could(id) && fits(town, inc, id) && (!inc.b || others(inc, id).length > 0));
    if (as.length) list.push({ inc, as });
  }
  // What needs two particular people in one particular place has few chances, so it goes first when it has one.
  const one = rng.weigh(list, ({ inc }) => (inc.b && inc.b !== "*" ? 6 : inc.a !== "*" ? 2 : 1));
  if (!one) return;
  const a = rng.pick(one.as);
  strike(town, one.inc, a, one.inc.b ? rng.pick(others(one.inc, a)) : undefined);

  /** A thing between two people happens where they both are; a thing kept from someone, where they aren't. */
  function others(inc: Incident, a: string): string[] {
    return (inc.b === "*" ? IDS : [inc.b!]).filter((id) => id !== a && town.awake(id) && !(coldPair(town, a, id) && inc.b === "*") && (inc.secret && !inc.facing ? !together(town, a, id) : together(town, a, id) && could(id)));
  }
}

const coldPair = (town: Town, a: string, b: string) => town.hushed(a, b) || town.tie(a, b).warm < -35 || town.tie(b, a).warm < -35;
function together(town: Town, a: string, b: string): boolean {
  const [x, y] = [town.live(a), town.live(b)];
  return !x.go && !y.go && x.at.place === y.at.place && x.at.inside === y.at.inside;
}

/** "their" is right for anyone, and odd once it's someone. */
const theirs = (text: string, they: "she" | "he" | "they"): string => (they === "they" ? text
  : text.replace(/\btheir\b/g, they === "she" ? "her" : "his").replace(/\bthey were\b/g, `${they} was`).replace(/\bthey\b/g, they).replace(/\bthem\b/g, they === "she" ? "her" : "him").replace(/\btheirs\b/g, they === "she" ? "hers" : "his"));

function strike(town: Town, inc: Incident, a: string, b: string | undefined): void {
  town.s.used[`i.${inc.id}`] = town.day;
  const text = (v: string) => (inc.a === "*" && !b ? theirs(v, CAST[a]!.they) : v).replaceAll("{a}", town.short(a)).replaceAll("{b}", b ? town.short(b) : "someone");
  const secret = inc.secret === true && b !== undefined;
  const hidden = !inc.seen || secret;
  const { place } = town.live(a).at;
  const fact = town.happen("incident", secret ? [a] : b ? [a, b] : [a], {
    said: text(inc.said), about: text(inc.about), weight: inc.weight, place: inc.at === "away" ? null : place, by: hidden ? [] : town.at(place).filter((id) => town.awake(id)),
    ...(secret ? { secret: true, hurts: [b!], sting: Math.max(12, Math.abs(inc.tie ?? 10) * 1.4) } : {}),
  });
  town.cheer(a, inc.mood);
  if (inc.coins) town.pay(a, inc.coins);
  if (b && !secret) {
    town.cheer(b, inc.moodB ?? 0);
    const by = inc.tie ?? 0;
    if (by <= -12) mind(town, b, a, fact, -by); else if (by) { town.feel(b, a, by); town.feel(a, b, by / 3); }
  }
}

// ---------------------------------------------------------------- secrets coming out

function morning(town: Town): void {
  const { s, rng, t, day } = town;
  // A new secret found out by the one who'd mind.
  for (const key in s.facts) {
    const fact = s.facts[key]!;
    if (!fact.secret || fact.past || !fact.hurts?.length || t - fact.t < DAY) continue;
    const hurt = fact.hurts[0]!;
    if (s.knows[hurt]![key] || !rng.chance(0.055)) continue;
    delete fact.secret;
    const out = town.happen("out", [fact.who[0]!, hurt], { place: town.live(hurt).at.place, said: `It came out that ${fact.said}`, about: fact.about, weight: Math.min(75, fact.weight + 14), hidden: true });
    town.learn(hurt, fact, "heard");
    mind(town, hurt, fact.who[0]!, out, fact.sting ?? 15);
    break;
  }
  // An old one, one at a time, some days apart: the first few come quicker.
  const gone = Object.keys(s.out).length;
  if (!s.scene && day >= 1 && day - (s.used.reveal ?? -9) >= 2 && !feastOn(day) && rng.chance(gone < 4 ? 0.5 : 0.3)) {
    const ready = REVEALS.map((r, i) => ({ r, i })).filter(({ r }) => s.out[r.secret] === undefined && (r.after ?? []).every((x) => s.out[x] !== undefined)
      && r.there.every((id) => town.live(id).ill < t));
    const pick = rng.weigh(ready, ({ r }) => 110 - r.weight);
    if (pick) stage(town, pick.i, 0);
  }
  // Somebody not well.
  for (const id of IDS) {
    if (town.live(id).ill > t || !rng.chance(seasonOf(day) === 3 ? 0.016 : 0.007)) continue;
    if (s.scene && REVEALS[s.scene.reveal]!.there.includes(id)) continue;
    fallIll(town, id, rng.int(20, 58) * 60);
    break;
  }
  if (feastOn(day)) feast(town, feastOn(day)!);
  if (weekday(day) === 5 && !feastOn(day)) put(town, "stall", t, t + 5 * 60);
  if (weekday(day) === 2) council(town);
  weddings(town);
  works(town);
}

export function fallIll(town: Town, id: string, minutes: number): void {
  const l = town.live(id);
  l.ill = town.t + minutes;
  if (l.doing.kind !== "sleep") l.doing.until = town.t;
  const fact = town.happen("ill", [id], { about: `${town.short(id)} being ill`, weight: 28, place: town.home(id) });
  town.cheer(id, -12);
  const friends = IDS.filter((x) => x !== id && town.tie(x, id).warm > 38 && town.awake(x)).sort((x, y) => town.tie(y, id).warm - town.tie(x, id).warm).slice(0, 4);
  for (const x of friends) { town.learn(x, fact, "heard"); if (x !== friends[3]) wantChoice(town, x, "ill", { who: id, fact: fact.id }); }
  if (id !== "yetunde") { town.learn("yetunde", fact, "heard"); town.plan("yetunde", { do: "sit with", who: id, place: town.home(id), at: town.t + 60, until: town.t + 500, thing: "something in a brown bottle" }); }
}

function stage(town: Town, reveal: number, tries: number): void {
  const r = REVEALS[reveal]!;
  const { there: cast, place } = r;
  // An hour when everyone in it is up.
  const today = town.t - town.minute;
  const hours = Array.from({ length: 33 }, (_, i) => 540 + i * 30).filter((m) => today + m > town.t + 70 && cast.every((id) => {
    const p = CAST[id]!;
    const up = p.wake < p.sleep ? m > p.wake + 20 && m < p.sleep - 70 : m > p.wake + 20 || m < p.sleep - 70;
    return up && !town.live(id).plans.some((q) => q.place && Math.abs(q.at - today - m) < 100);
  }));
  if (!hours.length) return;
  const at = today + town.rng.pick(hours);
  town.s.scene = { reveal, at, tries };
  for (const id of cast) town.plan(id, { do: "scene", place, at: at - 6, until: at + 45 });
}

/** Whose own trouble each secret is: once it's out, their card tells what came of it. */
const HOOKS: Record<string, string[]> = {
  bastjan: ["fever", "perfect", "sacking"], selim: ["brewery"], femke: ["price"], gunvor: ["thursday"], idwal: ["price", "roof"], thirza: ["dresser", "lost"], ewart: ["oil"], dervla: ["type", "oil"],
  wilmot: ["lost", "dresser"], yetunde: ["fever", "perfect"], zdenka: ["typed"], ratna: ["page", "asleep"], ousmane: ["cup"], joaquim: ["typed"],
};

function scene(town: Town): void {
  const sc = town.s.scene!;
  if (town.t < sc.at) return;
  const r = REVEALS[sc.reveal]!;
  const { there: cast, place } = r;
  const all = cast.every((id) => isAt(town, id, place));
  if (!all && town.t < sc.at + 32) return;
  for (const id of cast) town.live(id).plans = town.live(id).plans.filter((p) => p.do !== "scene");
  town.s.scene = null;
  if (!all) return;
  town.s.used.reveal = town.day;
  town.s.out[r.secret] = town.day;
  const old = Object.values(town.s.facts).find((f) => f.past === r.secret);
  const fact = town.happen("out", [...cast], { place, said: r.said, brief: r.brief, about: r.about, weight: r.weight, past: r.secret });
  if (old) {
    delete old.secret;
    for (const id of new Set([...cast, ...town.at(place)])) town.learn(id, old, "saw");
    if (old.hurts) { fact.hurts = old.hurts.filter((id) => !cast.includes(id)); fact.sting = old.sting ?? 15; if (!fact.hurts.length) delete fact.hurts; }
    // Whoever did it is the one it's held against.
    if (old.who[0] && fact.who[0] !== old.who[0]) fact.who = [old.who[0], ...fact.who.filter((x) => x !== old.who[0])];
  }
  for (const { from, to, by } of r.ties) {
    town.feel(from, to, by);
    if (by <= -18) { const tie = town.tie(from, to); tie.sore = fact.id; tie.soreAt = town.t; wantChoice(town, from, "sore", { fact: fact.id, who: to }); }
    if (by >= 18) { const tie = town.tie(from, to); delete tie.sore; delete tie.soreAt; }
  }
  for (const id in HOOKS) if (HOOKS[id]!.includes(r.secret)) town.s.since[id] = r.said;
  for (const id in r.moods ?? {}) town.cheer(id, r.moods![id]!);
  if (r.secret === "thursday" && town.tie("gunvor", "ousmane").warm > 40 && town.tie("ousmane", "gunvor").warm > 40) town.s.homes.gunvor = "weavers";
}

// ---------------------------------------------------------------- high days, council, building

export function put(town: Town, kind: HappeningKind, from: number, until: number, more: Partial<Going> = {}): Going {
  const at = STANDS[kind];
  const going: Going = { id: `${kind}${town.s.next++}`, kind, place: at.place, x: at.x, z: at.z, from, until, ...more };
  town.s.going.push(going);
  return going;
}

function feast(town: Town, f: Feast): void {
  const midnight = town.t - town.minute;
  const from = midnight + f.from;
  const until = midnight + f.until;
  put(town, f.scene, from - 60, until + 40, f.place !== STANDS[f.scene].place ? { x: PLACE[f.place].x - 4, z: PLACE[f.place].z + 3, place: f.place } : {});
  for (const id of IDS) {
    if (town.live(id).ill > from || !town.rng.chance(0.93)) continue;
    town.plan(id, { do: "festival", place: f.place, at: from + town.rng.int(-10, 25), until: until - town.rng.int(0, 40), thing: f.name });
  }
  town.s.used[`feast`] = town.day;
}

/** The middle of a feast, a council or a wedding, when it can be said to have happened. */
function gatherings(town: Town): void {
  const { s, rng, day, minute: m } = town;
  const f = feastOn(day);
  if (f && s.used.feast === day && s.used.feasted !== day && m >= (f.from + f.until) / 2) {
    const here = town.at(f.place);
    if (here.length < 4) return;
    s.used.feasted = day;
    town.happen("festival", [], { place: f.place, thing: f.name, about: f.name, weight: 58, by: here });
    for (const id of here) town.cheer(id, 12);
    for (const prize of f.prizes ?? []) {
      const field = prize.who.filter((id) => here.includes(id));
      const winner = rng.weigh(field, (id) => (prize.thing.includes("race") ? CAST[id]!.temper.nerve + (id === "nekane" ? 40 : 0) - (id === "ousmane" ? 25 : 0) : CAST[id]!.temper.order + (id === "bastjan" && s.out.fever === undefined ? -40 : 0)));
      if (!winner) continue;
      const won = town.happen("won", [winner], { place: f.place, thing: `${prize.thing}${prize.thing.includes("race") ? "" : ` at ${f.name}`}`, about: prize.thing, weight: 52, by: here });
      town.cheer(winner, 22);
      const want = town.live(winner).want;
      if (want.kind === "win" && ["loaf", "cider", "race"].some((word) => prize.thing.includes(word) && want.what.includes(word))) got(town, winner);
      for (const id of field) if (id !== winner) { town.cheer(id, -6); if (CAST[id]!.temper.fire > 55 && rng.chance(0.5)) mind(town, id, winner, won, 9); }
    }
  }
  const meeting = weekday(day) === 2 && s.used.council === day && s.used.voted !== day && m >= 1170;
  if (meeting) {
    s.used.voted = day;
    const here = town.at("hall");
    const building = s.works.find((w) => w.done < 1);
    if (here.length >= 3 && !building && s.fund >= 60) {
      const left = (Object.keys(WORKS) as WorkKind[]).filter((k) => !s.works.some((w) => w.kind === k));
      if (left.length) {
        const kind = rng.pick(left);
        s.works.push({ kind, done: 0, since: day });
        town.happen("council", here.includes("joaquim") ? ["joaquim"] : [], { place: "hall", thing: WORKS[kind].name, about: WORKS[kind].name, weight: 48, by: here });
      }
    }
  }
  const pair = s.couples.find((c) => c.stage === "engaged" && s.used[`wedding`] === day);
  if (pair && m >= 885 && isAt(town, pair.a, "green") && isAt(town, pair.b, "green")) {
    pair.stage = "wed";
    pair.since = town.t;
    const here = town.at("green");
    town.happen("wed", [pair.a, pair.b], { place: "green", about: "the wedding", weight: 90, by: here });
    for (const id of here) town.cheer(id, 14);
    const [ha, hb] = [CAST[pair.a]!, CAST[pair.b]!];
    // Whoever lives over their work stays; the other brings a trunk.
    if (ha.home === ha.work || hb.home !== hb.work) s.homes[pair.b] = town.home(pair.a); else s.homes[pair.a] = town.home(pair.b);
  }
}

function council(town: Town): void {
  const at = town.t - town.minute + 19 * 60;
  town.s.used.council = town.day;
  for (const id of IDS) if (id === "joaquim" || id === "dervla" || (town.rng.chance(0.42) && id !== "ratna" && id !== "selim")) town.plan(id, { do: "council", place: "hall", at, until: at + 65 });
}

function weddings(town: Town): void {
  const pair = town.s.couples.find((c) => c.stage === "engaged" && town.t - c.since > DAY * 3);
  if (!pair || weekday(town.day) !== 6 || feastOn(town.day)) return;
  if (town.live(pair.a).ill > town.t || town.live(pair.b).ill > town.t) return;
  town.s.used.wedding = town.day;
  const at = town.t - town.minute + 14 * 60;
  put(town, "lanterns", at - 60, at + 240, { x: PLACE.green.x, z: PLACE.green.z, place: "green" });
  for (const id of IDS) town.plan(id, { do: "festival", place: "green", at: at + town.rng.int(-20, 10), until: at + 170, thing: "the wedding" });
}

function works(town: Town): void {
  const { s, day } = town;
  const site = s.works.find((w) => w.done < 1);
  if (!site || day <= site.since) return;
  const name = WORKS[site.kind].name;
  if (site.done === 0) {
    s.used.begun = day;
    town.happen("begun", ["femke"], { place: WORKS[site.kind].place, thing: name, about: name, weight: 34, by: ["gunvor", "joaquim"] });
  }
  const hands = ["femke", "gunvor"].filter((id) => town.live(id).ill < town.t).length;
  const step = Math.min(0.026 * hands, s.fund / 90);
  site.done = round(clamp(site.done + step, 0.01, 1));
  s.fund = round(s.fund - step * 90);
  for (const id of ["femke", "gunvor"]) town.pay(id, step * 40);
  if (site.done >= 1) {
    town.happen("built", ["femke", "gunvor"], { place: WORKS[site.kind].place, thing: name, about: name, weight: 66, by: IDS.filter((id) => town.awake(id)) });
    for (const id of IDS) town.cheer(id, 8);
  }
}

function gale(town: Town): void {
  const { s, rng } = town;
  s.used.gale = town.day;
  town.happen("gale", [], { place: null, about: "the gale", weight: 44, by: [...IDS] });
  const standing = s.works.filter((w) => w.done >= 1);
  if (standing.length && rng.chance(0.5)) {
    const hit = rng.pick(standing);
    const site = WORKS[hit.kind];
    if (!s.works.some((w) => w.done < 1)) {
      hit.done = 0.7;
      hit.since = town.day;
      town.happen("damage", [], { place: site.place, thing: site.name, about: site.name, said: `The gale damaged ${site.name}, and it will have to be mended.`, weight: 46, by: IDS.filter((id) => town.awake(id)) });
    }
  }
}

// ---------------------------------------------------------------- what's lying about

function comeUpon(town: Town): void {
  gatherings(town);
  const { s, t } = town;
  for (const g of s.going) {
    if (g.from > t || !g.visitor) continue;
    if (g.kind === "purse") {
      const finder = town.at(g.place).find((id) => town.awake(id) && town.live(id).doing.kind !== "talk" && !town.live(id).at.inside);
      if (finder) { s.going = s.going.filter((x) => x !== g); wantChoice(town, finder, "purse", { coins: 40 }); }
      continue;
    }
    if (g.kind === "lights" && g.fact === undefined) nightfall(town, g);
    const seen = `seen.${g.id}`;
    for (const id of town.about(g.place, g.kind === "lights" ? 200 : g.kind === "whale" || g.kind === "balloon" ? 26 : 13)) {
      const l = town.live(id);
      if (l.last[seen]) continue;
      l.last[seen] = t;
      const fact = town.fact(g.fact);
      if (fact) town.learn(id, fact, "saw");
      town.cheer(id, g.kind === "fire" || g.kind === "goose" ? -4 : 5);
      if (g.kind === "crate" && g.thing && !s.used[`${g.id}.found`]) {
        s.used[`${g.id}.found`] = town.day;
        const friend = town.rng.weigh(IDS.filter((x) => x !== id), (x) => Math.max(0, town.tie(id, x).warm) ** 2);
        if (friend) town.plan(id, { do: "give", who: friend, at: t + 30, until: t + DAY * 3, thing: `something out of the crate: ${g.thing}` });
      }
      // They stop and look, if they may.
      if (!l.go && l.doing.kind !== "talk" && l.doing.kind !== "sleep" && l.doing.kind !== "visitor") { l.doing = { ...l.doing, kind: "watch", label: `looking at ${LOOK[g.kind] ?? "it"}`, pose: "stand", since: t, until: t + town.rng.int(10, 26) }; }
    }
  }
}

/** The lights come: only now has it happened. */
function nightfall(town: Town, g: Going): void {
  g.fact = town.happen("lights", [], { place: g.place, about: "the lights in the sky", weight: 52, by: [] }).id;
  setAir(town, "fine", g.until - town.t);
  callOut(town, g, "the lights");
}

/** Word gets round, and people come and look. */
export function callOut(town: Town, g: Going, thing: string): void {
  for (const id of IDS) {
    if (!town.awake(id) || town.live(id).ill > town.t || !town.rng.chance(0.42)) continue;
    const at = town.t + town.rng.int(6, 70);
    if (at < g.until - 15) town.plan(id, { do: "look", place: g.place, at, until: at + 60, thing });
  }
}

export const LOOK: Partial<Record<HappeningKind, string>> = {
  whale: "the whale", balloon: "the balloon", fire: "the smoke", goose: "the goose", marrow: "the marrow", fiddler: "the fiddler", crate: "the crate", lights: "the lights in the sky", note: "the note on the board",
};

// ---------------------------------------------------------------- the small hours

const NEW_WANTS: { kind: "save" | "finish" | "win"; coins?: number; what: string }[] = [
  { kind: "save", coins: 60, what: "buy a stove that draws" }, { kind: "save", coins: 85, what: "have a proper winter coat made" }, { kind: "save", coins: 110, what: "buy a second-hand piano" },
  { kind: "save", coins: 70, what: "replace every window that rattles" }, { kind: "save", coins: 130, what: "own a small boat with nobody else's name on it" },
  { kind: "finish", what: "paint the front door the right green" }, { kind: "finish", what: "dig a vegetable bed that drains" }, { kind: "finish", what: "read the encyclopaedia as far as M" },
  { kind: "finish", what: "build a bench worth sitting on" }, { kind: "finish", what: "knit something with two equal sleeves" },
];

export function got(town: Town, id: string): void {
  const l = town.live(id);
  const old = l.want;
  // The wants they were born with are nobody else's business; saving up or winning is there to see.
  const quiet = old.what === WANTS[id]?.what && !["save", "win"].includes(old.kind);
  town.happen("got", [id], { thing: old.what, about: `what ${town.short(id)} was after`, weight: 46, ...(quiet ? { secret: true, hidden: true } : {}) });
  town.cheer(id, 24);
  another(town, id);
}

/** Something new to want, once the old thing is had or has gone stale. */
function another(town: Town, id: string): void {
  const l = town.live(id);
  const old = l.want;
  const sore = IDS.find((x) => x !== id && town.tie(id, x).warm < -25);
  const sweet = town.partner(id) || id === "ratna" ? undefined : IDS.find((x) => x !== id && town.tie(id, x).spark > 30 && !town.partner(x));
  const pick = town.rng.pick(NEW_WANTS.filter((w) => w.what !== old.what));
  l.want = sweet && town.rng.chance(0.5) ? { kind: "court", who: sweet, what: `find something to say to ${town.short(sweet)}`, since: town.t, far: 0 }
    : sore && town.rng.chance(0.4) ? { kind: "mend", who: sore, what: `put things right with ${town.short(sore)}`, since: town.t, far: 0 }
    : { ...pick, since: town.t, far: 0 };
}

function wants(town: Town): void {
  const { s, t } = town;
  for (const id of IDS) {
    const l = town.live(id);
    const w = l.want;
    if (w.kind === "save" && l.purse >= (w.coins ?? 50) + 8) { town.pay(id, -(w.coins ?? 50)); got(town, id); }
    else if (id === "ewart" && w.who === "ratna" && s.out.oil !== undefined && w.kind === "mend" && w.what === WANTS.ewart!.what) l.want = { ...w, what: "be forgiven by Ratna", since: town.t };
    else if (w.kind === "mend" && w.who && (id !== "koldo" || w.who !== "nekane" || s.used.spoke !== undefined) && Math.min(town.tie(id, w.who).warm, town.tie(w.who, id).warm) > (id === "ewart" ? 64 : 22) && town.tie(w.who, id).at > town.t - DAY) got(town, id);
    else if (w.kind === "court" && w.who && (town.loves(id) === w.who ? id !== "gunvor" || town.home("gunvor") === town.home("ousmane") : id === "joaquim" && s.out.typed !== undefined)) got(town, id);
    else if (w.kind === "learn" && w.who && town.tie(id, w.who).at > town.t - DAY) { w.far += 5; if (w.far >= 100) got(town, id); }
    else if (w.kind === "finish" && (id !== "dervla" || s.out.oil !== undefined) && town.live(id).ill < town.t) { w.far += town.rng.int(1, 4) * (0.6 + CAST[id]!.temper.order / 120); if (w.far >= 100) got(town, id); }
    else if (w.kind === "find" && ((id === "wilmot" && (s.out.dresser !== undefined || s.out.lost !== undefined)) || (id === "zdenka" && s.out.typed !== undefined) || (id === "ratna" && s.out.page !== undefined))) got(town, id);
    else if (w.kind === "leave" && s.out.brewery !== undefined) l.want = { ...town.rng.pick(NEW_WANTS), since: town.t, far: 0 };
    // What they were born wanting they go on wanting; a later fancy lapses, and sooner when one of them marries.
    else if (w.what !== WANTS[id]?.what && (t - w.since > DAY * 56 || (w.kind === "court" && (town.partner(id) || town.partner(w.who!))))) another(town, id);
    w.far = round(w.far);
  }
}

export function nightly(town: Town): void {
  const { s, t, rng, day } = town;
  for (const id of IDS) {
    const l = town.live(id);
    const p = CAST[id]!;
    // Feelings settle.
    l.mood = round(l.mood * 0.68 + (p.temper.warmth - 45) * 0.06);
    // A day's work, paid for from outside: the mail boat takes fish, cloth, flour and boats away.
    if (weekday(day - 1) !== p.off && l.ill < t) town.pay(id, 9 + p.temper.order / 60);
    // Money put by for something is left alone; the rest finds its way out of the town.
    const keep = l.want.kind === "save" ? Math.max(120, (l.want.coins ?? 0) + 25) : 120;
    if (l.purse > keep) town.pay(id, -(l.purse - keep) * 0.3);
    if (weekday(day) === 0) { const levy = Math.max(0, l.purse - 20) * 0.09; town.pay(id, -levy); s.fund = round(Math.min(260, s.fund + levy)); }
    // Forgetting: a trifle in days, the talk of the week in months.
    const mine = s.knows[id]!;
    for (const key in mine) {
      const fact = s.facts[key];
      const k = mine[key]!;
      if (!fact) { delete mine[key]; continue; }
      const own = k.how === "did" ? 0.5 : 1;
      const held = town.tie(id, fact.who[0] ?? "")?.sore === fact.id;
      if (!held && !(fact.past && fact.secret)) k.s = round(k.s * (1 - own * (fact.weight >= 60 ? 0.018 : fact.weight >= 38 ? 0.06 : fact.weight >= 20 ? 0.16 : 0.34)));
      if (k.s < 14) delete mine[key];
    }
    const keys = Object.keys(mine);
    if (keys.length > 90) keys.sort((a, b) => mine[a]!.s * (s.facts[a]!.weight + 10) - mine[b]!.s * (s.facts[b]!.weight + 10)).slice(0, keys.length - 90).forEach((key) => { if (!(s.facts[key]!.past && s.facts[key]!.secret)) delete mine[key]; });
    // Ties drift back towards what they've long been, and an old hurt wears out in a kind person first.
    for (const b in s.ties[id]!) {
      const tie = s.ties[id]![b]!;
      const base = town.loves(id) === b ? 72 : homely(id, b);
      tie.warm = round(tie.warm + (base - tie.warm) * 0.014);
      if (tie.spark && town.loves(id) !== b) tie.spark = round(tie.spark * 0.9985);
      if (tie.sore !== undefined && (t - (tie.soreAt ?? t)) / DAY > 3 + (110 - p.temper.warmth) / 6 && !(s.facts[tie.sore]?.past) && rng.chance(0.3)) { delete tie.sore; delete tie.soreAt; }
      if (tie.sore !== undefined && (t - (tie.soreAt ?? t)) / DAY > 45) { delete tie.sore; delete tie.soreAt; }
    }
    for (const key in l.last) if (key.startsWith("seen.") || (key.startsWith("seek:") && t - l.last[key]! > DAY)) delete l.last[key];
  }
  wants(town);
  s.debts = s.debts.filter((d) => d.coins > 0);
  // Only what someone remembers or holds against someone stays in mind; the archive keeps the rest.
  const live = new Set<string>();
  for (const id of IDS) { for (const key in s.knows[id]!) live.add(key); for (const b in s.ties[id]!) { const sore = s.ties[id]![b]!.sore; if (sore !== undefined) live.add(String(sore)); } for (const plan of town.live(id).plans) if (plan.fact !== undefined) live.add(String(plan.fact)); }
  for (const key in s.facts) if (!live.has(key) && t - s.facts[key]!.t > DAY * 3 && !s.facts[key]!.past) delete s.facts[key];
  for (const key in s.used) if (/\d\.found$/.test(key)) delete s.used[key];
  for (const id in s.chats) s.chats[id] = s.chats[id]!.filter((c) => t - c.t < DAY * 20).slice(-8);
  town.out.days.push(dayRow(town, dayOf(t) - 1));
}

const BASE: Record<string, number> = {};
const homely = (a: string, b: string): number => BASE[`${a}.${b}`] ?? 10;
/** What two people have long been to each other, for the slow drift home; opened feuds may heal. */
export function setBase(ties: readonly { a: string; b: string; ab: number; ba: number }[]): void {
  for (const tie of ties) { BASE[`${tie.a}.${tie.b}`] = tie.ab < 0 ? tie.ab * 0.35 : tie.ab * 0.85; BASE[`${tie.b}.${tie.a}`] = tie.ba < 0 ? tie.ba * 0.35 : tie.ba * 0.85; }
}

