// What each person does next: sleep, eat, work, keep an appointment, look for someone, or please
// themselves. Called whenever they finish something, so nobody is ever without something to do.

import { VOICES } from "./voices/index.ts";
import { DAY, weekday } from "./clock.ts";
import { BED, BED_TWO, NODES, PLACE, SPOTS, STROLLS, route, shore, spotAt, type PlaceId, type Pose, type Pt } from "./map.ts";
import type { Doing, DoingKind, Errand, Plan, Stand } from "./state.ts";
import { WORKS } from "./turns.ts";
import { CAST, IDS, lengthOf, minutesFor, round } from "./folk.ts";
import type { Town } from "./town.ts";

const ERRANDS: ReadonlySet<string> = new Set<Errand>(["apologise", "confront", "confess", "dun", "repay", "give", "tell", "ask", "propose"]);
export const isErrand = (plan: Plan): boolean => ERRANDS.has(plan.do);

type More = Pick<Doing, "with" | "alone" | "roam">;
const doing = (town: Town, kind: DoingKind, label: string, pose: Pose, minutes: number, more: More = {}): Doing =>
  ({ kind, label, pose, since: town.t, until: town.t + Math.max(2, Math.round(minutes)), ...more });

/** Whether a spot is the sort for it: a seat for sitting, the quay's edge for fishing, room to stand for the rest. */
const suits = (spot: Pose, pose: Pose | undefined): boolean => (pose === "sit" || pose === "read" || pose === "drink" ? spot === "sit" : pose === "fish" ? spot === "fish" : spot !== "sit" && spot !== "fish");

/** A free spot of the sort asked for, or the least crowded one. */
export function findSpot(town: Town, id: string, place: PlaceId, inside: boolean, pose?: Pose): Stand {
  const p = PLACE[place];
  const spots = SPOTS[place];
  // Where the others stand or will: some have stopped between spots.
  const others = IDS.filter((x) => x !== id).map((x) => { const l = town.live(x); return l.go ? l.go.to : l.at; }).filter((at) => at.place === place);
  const taken = spots.map((spot) => { const { x, z } = spotAt(p, spot); return others.filter((at) => gap([at.x, at.z], [x, z]) < 0.8).length; });
  let best = -1;
  let bestScore = 1e9;
  spots.forEach((spot, i) => {
    if (!p.open && spot.inside !== inside) return;
    if (i === BED || i === BED_TWO) { if (!p.open) return; }
    const score = taken[i]! * 10 + (suits(spot.pose, pose) ? 0 : spot.pose === "fish" || pose === "fish" ? 30 : 3) + town.rng.next() * 2;
    if (score < bestScore) { bestScore = score; best = i; }
  });
  const spot = spots[best]!;
  const at = spotAt(p, spot);
  const crowd = taken[best]!;
  const nudge = crowd ? 0.7 * crowd : 0;
  return { x: at.x + nudge, z: at.z + (spot.pose === "fish" ? 0 : nudge * 0.6), face: at.face, place, spot: best, inside: spot.inside };
}

function bedOf(town: Town, id: string): Stand {
  const home = town.home(id);
  const other = IDS.some((o) => o !== id && town.home(o) === home && (o < id));
  const bed = other ? BED_TWO : BED;
  return { ...spotAt(PLACE[home], SPOTS[home][bed]!), place: home, spot: bed, inside: true };
}

/** Sets off along the lanes. */
export function walkTo(town: Town, id: string, to: Stand, then: Doing): void {
  const l = town.live(id);
  const here = town.spot(id);
  const from = l.at;
  const pts: [number, number][] = [[here.x, here.z]];
  if (from.place !== to.place || from.inside !== to.inside) {
    let start = PLACE[from.place].node;
    if (l.go) start = nearestNode(here.x, here.z);
    const way = route(start, PLACE[to.place].node);
    let nodes = way.nodes;
    // Don't walk back to the door's node when the next one is nearer.
    if (nodes.length > 1 && PLACE[from.place].open) {
      const [a, b] = [NODES[nodes[0]!]!, NODES[nodes[1]!]!];
      if (gap([here.x, here.z], b) < gap(a, b)) nodes = nodes.slice(1);
    }
    // Everyone keeps a little to one side, each their own.
    const side = ((IDS.indexOf(id) % 5) - 2) * 0.34;
    nodes.forEach((n, i) => {
      const [x, z] = NODES[n]!;
      const next = NODES[nodes[i + 1] ?? nodes[i - 1] ?? n]!;
      const dx = next[0] - x;
      const dz = next[1] - z;
      const len = Math.sqrt(dx * dx + dz * dz) || 1;
      const flip = nodes[i + 1] ? 1 : -1;
      pts.push([x - (dz / len) * side * flip, z + (dx / len) * side * flip]);
    });
  }
  pts.push([to.x, to.z]);
  const minutes = minutesFor(lengthOf(pts));
  l.go = { pts, t0: town.t, t1: town.t + minutes, to, then };
  l.doing = { kind: "walk", label: then.label.startsWith("looking for") ? then.label : `on ${CAST[id]!.they === "she" ? "her" : CAST[id]!.they === "he" ? "his" : "their"} way to ${PLACE[to.place].name}`, pose: "stand", since: town.t, until: town.t + minutes };
}

/** Out of their depth, just off the beach. */
function sea(town: Town): Stand {
  const x = -41 + town.rng.int(0, 5);
  return { x, z: shore(x) + 2.6, face: Math.PI, place: "beach", spot: 99, inside: false };
}

const gap = (a: Pt, b: Pt): number => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
function nearestNode(x: number, z: number): string {
  let best = "sq";
  for (const n in NODES) if (gap(NODES[n]!, [x, z]) < gap(NODES[best]!, [x, z])) best = n;
  return best;
}

/** Arrived. */
export function settle(town: Town, id: string): void {
  const l = town.live(id);
  if (!l.go) return;
  const { to, then } = l.go;
  l.at = to;
  l.go = null;
  // Round once more, or there at last.
  if (l.doing.kind === "walk") l.doing = { ...then, since: town.t, until: town.t + then.until - then.since };
  if (l.ill > town.t && l.doing.kind !== "ill") l.doing.until = town.t;
  if (l.doing.roam) stroll(town, id);
}

/** Half a walking pace: they're not going anywhere. */
const AMBLE = 4.5;

/** Once more round. Two out together set off at the same minute from the same corner, and stay in step. */
export function stroll(town: Town, id: string): void {
  const l = town.live(id);
  const { place } = l.at;
  const way = STROLLS[place];
  const left = l.doing.until - town.t;
  if (!way || left < 3) return;
  const mate = l.doing.with;
  let from = 0;
  if (!mate) way.forEach((p, i) => { if (gap(p, [l.at.x, l.at.z]) < gap(way[from]!, [l.at.x, l.at.z])) from = i; });
  const loop = [...way.slice(from), ...way.slice(0, from), way[from]!];
  const pts: [number, number][] = [];
  const room = left * AMBLE;
  let far = 0;
  for (const [i, [x, z]] of loop.entries()) {
    if (i) far += Math.sqrt(gap(loop[i - 1]!, [x, z]));
    if (far > room) break;
    // The second of two walks a step nearer the middle.
    const inner = mate && id > mate ? 0.18 : 0;
    pts.push([round(x + (PLACE[place].x - x) * inner), round(z + (place === "beach" ? -4 * inner : (PLACE[place].z - z) * inner))]);
  }
  if (pts.length < 2) return;
  const minutes = Math.max(1, Math.round(Math.min(far, room) / AMBLE));
  pts.unshift([l.at.x, l.at.z]);
  const [x, z] = pts.at(-1)!;
  l.go = { pts, t0: town.t, t1: town.t + minutes, to: { x, z, face: l.at.face, place, spot: 97, inside: false }, then: { ...l.doing } };
}

/** Goes and does it, at once if they're already there. */
function go(town: Town, id: string, place: PlaceId, inside: boolean, then: Doing, spot?: Stand): void {
  const l = town.live(id);
  const here = !spot && !l.go && l.at.place === place && l.at.inside === inside && l.at.spot !== BED && l.at.spot !== BED_TWO;
  if (here && then.roam) {
    l.doing = then;
    return stroll(town, id);
  }
  const mark = SPOTS[place][l.at.spot];
  if (here && then.kind !== "work" && suits(mark?.pose ?? "stand", then.pose)) {
    // Turned back from whoever they were talking to.
    if (mark) l.at = { ...l.at, face: spotAt(PLACE[place], mark).face };
    l.doing = then;
    return;
  }
  walkTo(town, id, spot ?? findSpot(town, id, place, inside, then.pose), then);
}

/** Two people who've met, getting on with what they met for: seated, at the water's edge or walking, and until the same minute. */
export function company(town: Town, id: string, other: string, thing: string, place: PlaceId, minutes: number): void {
  const pose: Pose = thing === "shelter" ? "sit" : thing === "an hour's fishing" ? "fish" : thing === "a walk" ? "stand" : "sit";
  const roam = thing === "a walk" && STROLLS[place] !== undefined;
  const label = thing === "shelter" ? `sitting out the rain with ${town.short(other)}` : thing === "a walk" ? `out for a walk with ${town.short(other)}` : `having ${thing} with ${town.short(other)}`;
  const then = doing(town, place === "tavern" ? "drink" : "rest", label, pose, minutes, { with: other, alone: `still at ${PLACE[place].name}, ${town.short(other)} having gone`, ...(roam ? { roam } : {}) });
  const l = town.live(id);
  if (l.go) { const { x, z } = town.spot(id); l.at = { ...l.go.to, x, z, spot: 98 }; l.go = null; }
  if (roam) { l.doing = then; return stroll(town, id); }
  const to = findSpot(town, id, place, l.at.inside, pose);
  l.go = { pts: [[l.at.x, l.at.z], [to.x, to.z]], t0: town.t, t1: town.t + 1, to, then };
  l.doing = { ...then };
}

interface Idle { label: string; pose: Pose; roam?: true; /** Nothing doing without whoever keeps the place. */ alone?: string }
const idly = (label: string, pose: Pose, more: Partial<Idle> = {}): Idle => ({ label, pose, ...more });
const FREE: Record<PlaceId, Idle[]> = {
  square: [idly("sitting in the square", "sit"), idly("reading The Morning Tide in the square", "read"), idly("looking at the board in the square", "stand")],
  quay: [idly("watching the boats", "stand"), idly("leaning on the quay wall", "lean"), idly("fishing off the quay", "fish")],
  green: [idly("sitting on the green", "sit"), idly("walking round the green", "stand", { roam: true })],
  beach: [idly("walking along the tideline", "stand", { roam: true }), idly("sitting on the beach", "sit")],
  orchard: [idly("walking under the apple trees", "stand", { roam: true })],
  field: [idly("leaning on the field wall", "lean")],
  lookout: [idly("looking at the sea from the lookout", "sit"), idly("up at the lookout for the air", "stand")],
  hall: [idly("asking about something at the hall", "stand", { alone: "waiting at the hall to ask about something" })],
  bakery: [idly("having a bun at the bakery", "sit")],
  store: [idly("looking along the shelves in the shop", "stand")],
  press: [idly("putting a notice in the paper", "stand", { alone: "waiting at the paper's office with a notice" })],
  clinic: [idly("waiting to see the doctor about nothing much", "sit")],
  library: [idly("reading in the reading room", "read")],
  smithy: [idly("keeping warm at the forge", "stand")],
  tavern: [idly("having a drink at the Slack Rope", "drink"), idly("playing cards at the Slack Rope", "sit"), idly("sitting by the fire at the Slack Rope", "sit")],
  netloft: [idly("sheltering in the net loft", "lean")],
  boatyard: [idly("looking at the boat on the slip", "stand")],
  weavers: [idly("being measured at the weaver's", "stand", { alone: "waiting at the weaver's to be measured" })],
  mill: [idly("watching the sails go round", "stand")],
  farm: [idly("buying eggs at the farm", "stand", { alone: "waiting at the farm for some eggs" })],
  light: [idly("up at the lighthouse for the view", "stand")],
  cot1: [], cot2: [], cot3: [], cot4: [], cot5: [], cot6: [],
};
const HOME: [string, Pose][] = [
  ["mending something at home", "sit"], ["reading at home", "read"], ["tidying at home", "sweep"], ["writing a letter", "sit"], ["at home with the lamp lit", "sit"], ["cooking something that takes all day", "work"],
];

const cosy = (place: PlaceId): boolean => !PLACE[place].open;

const keeperOf = (place: PlaceId): string | undefined => (place === "quay" ? undefined : IDS.find((id) => CAST[id]!.work === place));

export function openNow(town: Town, place: PlaceId): boolean {
  if (place === "tavern") return weekday(town.day) !== 0 && (town.minute >= 660 || town.minute < 15);
  const keeper = keeperOf(place);
  return PLACE[place].open || !keeper || town.atWorkHour(keeper);
}

export function decide(town: Town, id: string): void {
  const p = CAST[id]!;
  const l = town.live(id);
  const { t, rng } = town;
  const m = town.minute;
  const wet = town.s.sky.rain > 0.35 || town.s.sky.wind > 0.8 || town.s.sky.snow > 0.6;
  l.plans = l.plans.filter((plan) => plan.until > t);

  if (l.ill > t) return go(town, id, town.home(id), true, doing(town, "ill", "in bed, not well", "sleep", Math.min(180, l.ill - t)), bedOf(town, id));

  // Somewhere to be.
  const date = l.plans.find((plan) => !isErrand(plan) && plan.place && plan.at - minutesTo(town, id, plan.place) - 4 <= t);
  if (date) return keep(town, id, date);

  const tired = town.sleepy(id);
  const late = tired && l.doing.kind !== "sleep" && ["drink", "rest", "play"].includes(l.doing.kind) && ((m - p.sleep + DAY) % DAY) < 70 && rng.chance(0.4) && l.mood > -10;
  if (tired && !late) {
    const left = (p.wake - m + DAY) % DAY;
    return go(town, id, town.home(id), true, doing(town, "sleep", "asleep", "sleep", Math.max(5, left + rng.int(-6, 14))), bedOf(town, id));
  }
  if (l.doing.kind === "sleep") {
    return go(town, id, town.home(id), true, doing(town, "wash", rng.pick(["getting up", "putting the kettle on", "looking for the other boot", "opening the shutters"]), "stand", rng.int(6, 14)));
  }

  // Food, before much else.
  const sinceMeal = t - (l.last.meal ?? -DAY);
  const working = town.atWorkHour(id);
  if (l.food < 58 && sinceMeal > 170) {
    l.last.meal = t;
    return eat(town, id, working, wet);
  }

  // An errand, when there's a moment and the other is up.
  const errand = l.plans.find((plan) => isErrand(plan) && plan.at <= t && plan.who && town.awake(plan.who) && t - (l.last[`seek:${plan.who}`] ?? -DAY) > 90);
  if (errand && (!working || rng.chance(0.35))) {
    l.last[`seek:${errand.who}`] = t;
    const them = town.live(errand.who!);
    const place = them.go ? them.go.to.place : them.at.place;
    const inside = them.go ? them.go.to.inside : them.at.inside;
    return go(town, id, place, inside, doing(town, "errand", `looking for ${town.short(errand.who!)}`, "stand", 14));
  }

  if (working) return work(town, id, wet);
  free(town, id, wet);
}

const minutesTo = (town: Town, id: string, place: PlaceId): number => minutesFor(route(PLACE[town.live(id).at.place].node, PLACE[place].node).len) + 1;

function keep(town: Town, id: string, plan: Plan): void {
  const left = Math.max(5, plan.until - town.t);
  const place = plan.place!;
  const them = plan.who ? town.short(plan.who) : "";
  const wet = town.s.sky.rain > 0.35;
  const inside = cosy(place) && (plan.do === "meet" || plan.do === "shelter" || plan.do === "hand in" || plan.do === "council" || plan.do === "sit with" || wet);
  const more: More = plan.do === "help" ? { with: plan.who!, alone: plan.mine ? `waiting for ${them}, and a hand with ${plan.thing}` : `waiting for ${them}, to help with ${plan.thing}` }
    : plan.do === "sit with" ? { with: plan.who!, alone: `finding ${them} up and about` } : {};
  const label = plan.do === "help" && plan.mine ? `getting a hand with ${plan.thing}`
    : plan.do === "help" ? `giving ${them} a hand with ${plan.thing}`
    : plan.do === "shelter" ? `getting out of the rain with ${them}`
    : plan.do === "meet" ? `waiting for ${them} at ${PLACE[place].name}`
    : plan.do === "festival" ? `at ${plan.thing}`
    : plan.do === "council" ? "at the council meeting"
    : plan.do === "look" ? `having a look at ${plan.thing}`
    : plan.do === "hand in" ? "handing in a purse at the hall"
    : plan.do === "sit with" ? `sitting with ${them}, who is ill`
    : `at ${PLACE[place].name}`;
  const pose: Pose = plan.do === "help" ? "work" : plan.do === "sit with" || plan.do === "council" ? "sit" : "stand";
  const kind: DoingKind = plan.do === "help" ? "work" : plan.do === "meet" || plan.do === "shelter" || plan.do === "scene" ? "errand" : "watch";
  // Looking lasts as long as it's interesting; the rest until it's over.
  if (plan.do === "look") town.drop(id, plan);
  go(town, id, place, inside, doing(town, kind, label, pose, Math.min(plan.do === "look" ? town.rng.int(18, 45) : left, 45), more));
}

function eat(town: Town, id: string, working: boolean, wet: boolean): void {
  const { rng, minute: m } = town;
  const l = town.live(id);
  const p = CAST[id]!;
  const eats = (place: PlaceId, inside: boolean, label: string, coins: number, to?: string, pose: Pose = "sit", lasts = rng.int(22, 38)) => {
    l.food = Math.min(100, l.food + 62);
    town.pay(id, -coins);
    if (to) town.pay(to, coins);
    go(town, id, place, inside, doing(town, "eat", label, pose, lasts));
  };
  const outWithIt = m > 660 && m < 1320 && id !== "selim" && openNow(town, "tavern") && l.purse > 6;
  if (outWithIt && !working && rng.chance(0.3 + p.temper.talk / 250)) return eats("tavern", true, "eating supper at the Slack Rope", 3, "selim", "sit", rng.int(35, 60));
  if (working && !wet && rng.chance(0.7)) {
    const place = p.work === "press" || p.work === "store" || p.work === "bakery" || p.work === "hall" ? "square" : PLACE[p.work].open ? p.work : "quay";
    if (minutesTo(town, id, place) < 6) return eats(place, false, m < 720 ? "having bread and tea outdoors" : "eating dinner out of a tin", 1, "ewart");
  }
  if (working) return eats(p.work, !PLACE[p.work].open, "eating at work", 1, "ewart");
  eats(town.home(id), true, m < 660 ? "having breakfast" : "eating at home", 1, "bastjan");
}

function work(town: Town, id: string, wet: boolean): void {
  const p = CAST[id]!;
  const l = town.live(id);
  const { rng } = town;
  const site = town.s.works.find((w) => w.done < 1);
  if (site && (id === "femke" || id === "gunvor") && !wet && rng.chance(0.4)) {
    return go(town, id, WORKS[site.kind].place, false, doing(town, "work", `at work on ${WORKS[site.kind].name}`, id === "gunvor" ? "hammer" : "work", rng.int(40, 90)));
  }
  const lastTask = l.last.task ?? -1;
  const pick = rng.weigh(p.tasks.map((task, i) => ({ task, i })), ({ task, i }) => (i === lastTask ? 0.1 : 1) * (task.outside && wet ? (town.s.sky.rain > 0.6 ? 0 : 0.15) : 1) * (task.outside ? 1.3 : 1) * (task.at === "light" && town.minute > 1080 ? 0.2 : 1));
  if (!pick) {
    const indoors = cosy(p.work);
    return go(town, id, indoors ? p.work : "netloft", true, doing(town, "work", "waiting for the rain to stop", "lean", rng.int(20, 45)));
  }
  l.last.task = pick.i;
  const place = pick.task.at ?? p.work;
  go(town, id, place, !pick.task.outside && cosy(place), doing(town, "work", pick.task.doing, pick.task.pose, rng.int(32, 85), pick.task.roam ? { roam: true } : {}));
}

function free(town: Town, id: string, wet: boolean): void {
  const p = CAST[id]!;
  const l = town.live(id);
  const { t, rng, minute: m } = town;
  interface Option { w: number; run: () => void }
  const options: Option[] = [];
  const wetness = (place: PlaceId) => (wet && PLACE[place].open ? 0.06 : 1);
  const idle = (place: PlaceId, w: number) => {
    if (!FREE[place].length || !openNow(town, place)) return;
    options.push({ w: w * wetness(place), run: () => {
      const { label, pose, roam, alone } = rng.pick(FREE[place]);
      const keeper = alone ? keeperOf(place) : undefined;
      if (place === "tavern") { town.pay(id, -1.5); town.pay("selim", 1.5); }
      go(town, id, place, cosy(place) && place !== "boatyard" && place !== "mill" && place !== "light", doing(town, place === "tavern" ? "drink" : "rest", label, pose, rng.int(25, 70), { ...(roam ? { roam } : {}), ...(keeper && keeper !== id ? { with: keeper, alone: alone! } : {}) }));
    } });
  };
  for (const place of p.haunts) idle(place, 2);
  for (const place of ["square", "green", "quay", "lookout"] as PlaceId[]) idle(place, 0.5);
  idle("library", p.temper.order / 160);
  if (m > 1050 || m < 60) idle("tavern", (id === "selim" ? 0 : 1.5 + p.temper.talk / 40) * (l.purse > 5 ? 1 : 0.2));
  // Bread and groceries.
  if (m < 800 && t - (l.last.bread ?? -DAY) > 900 && id !== "bastjan" && openNow(town, "bakery")) {
    options.push({ w: 7, run: () => { l.last.bread = t; town.pay(id, -1); town.pay("bastjan", 1); go(town, id, "bakery", rng.chance(0.4), doing(town, "errand", "buying bread", "stand", rng.int(6, 14), { with: "bastjan", alone: "waiting at the bakery for somebody to serve" })); } });
  }
  if (t - (l.last.shop ?? -DAY * 2) > 2.6 * DAY && id !== "ewart" && openNow(town, "store")) {
    options.push({ w: 4, run: () => { l.last.shop = t; town.pay(id, -4); town.pay("ewart", 4); go(town, id, "store", rng.chance(0.5), doing(town, "errand", "getting the shopping in", "stand", rng.int(10, 22), { with: "ewart", alone: "waiting in the shop for somebody to serve" })); } });
  }
  // People they like, wherever those are.
  for (const other of IDS) {
    if (other === id || !town.awake(other)) continue;
    const tie = town.tie(id, other);
    const them = town.live(other);
    const dear = tie.warm / 60 + tie.spark / 45 + (town.loves(id) === other ? 1.5 : 0);
    if (dear < 0.8 || them.go || t - tie.at < 240) continue;
    options.push({ w: dear * 0.55 * wetness(them.at.place), run: () => go(town, id, them.at.place, them.at.inside, doing(town, "rest", `calling on ${town.short(other)}`, "stand", rng.int(20, 45), { with: other, alone: `hoping ${town.short(other)} will be back` })) });
  }
  if (!wet && m > 500 && m < 1150 && t - (l.last.swam ?? -DAY * 9) > DAY * 4) {
    const w = (id === "yetunde" ? 1.4 : 0.05) * (town.s.sky.rain > 0.1 ? 0.3 : 1);
    options.push({ w, run: () => { l.last.swam = t; go(town, id, "beach", false, doing(town, "play", "swimming off the beach", "swim", rng.int(18, 32)), sea(town)); } });
  }
  options.push({ w: wet ? 3 : m > 1230 || m < 420 ? 3 : 0.9, run: () => { const [label, pose] = rng.pick(HOME); go(town, id, town.home(id), true, doing(town, "rest", label, pose, rng.int(30, 75))); } });
  const next = rng.weigh(options, (o) => o.w);
  next!.run();
}

/** Something to say in one's own voice, not the same line as last time. */
export function line(town: Town, id: string, slot: Exclude<keyof (typeof VOICES)[string], never>): string {
  const list = VOICES[id]![slot];
  const key = `${id}.${slot}`;
  const last = town.s.used[key] ?? -1;
  const i = list.length < 2 ? 0 : (last + 1 + town.rng.int(0, list.length - 2) + list.length) % list.length;
  town.s.used[key] = i;
  return list[i]!;
}

