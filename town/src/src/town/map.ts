// The lie of the land: where everything stands, how the lanes run, and the way from one door to
// another. Units are about a metre. x runs east, z runs south (the sea is to the south).
// The simulation and the view both read it, so nobody can walk where the view shows a wall.

export type Pt = readonly [number, number];

export type PlaceId =
  | "square" | "quay" | "green" | "beach" | "orchard" | "field" | "lookout"
  | "hall" | "bakery" | "store" | "press" | "clinic" | "library" | "smithy" | "tavern"
  | "netloft" | "boatyard" | "weavers" | "mill" | "farm" | "light"
  | "cot1" | "cot2" | "cot3" | "cot4" | "cot5" | "cot6";

export interface Place {
  id: PlaceId;
  /** As people say it, after "at" or "to". */
  name: string;
  x: number;
  z: number;
  /** Which way the front faces, in radians: 0 is south (+z), a quarter turn is east (+x). */
  face: number;
  /** Footprint: across the front, and front to back. Open ground has a radius in `w` and d = 0. */
  w: number;
  d: number;
  storeys: number;
  /** The lane node outside its door. */
  node: string;
  open: boolean;
}

const HALF = Math.PI / 2;
const S = 0;
const E = HALF;
const W = -HALF;

const built = (id: PlaceId, name: string, x: number, z: number, face: number, w: number, d: number, storeys: number, node: string): Place =>
  ({ id, name, x, z, face, w, d, storeys, node, open: false });
const ground = (id: PlaceId, name: string, x: number, z: number, r: number, node: string): Place =>
  ({ id, name, x, z, face: S, w: r, d: 0, storeys: 0, node, open: true });

export const PLACES: readonly Place[] = [
  ground("square", "the square", 0, 3, 6, "sq"),
  ground("quay", "the quay", 2, 21.5, 9, "q0"),
  ground("green", "the green", -31, -10, 7, "green"),
  ground("beach", "the beach", -43, 16, 6, "beach"),
  ground("orchard", "the orchard", 11, -35, 6, "orchard"),
  ground("field", "the top field", 32, -39, 8, "field"),
  ground("lookout", "the lookout", -3, -36, 4, "lookout"),
  built("hall", "the town hall", 0, -11, S, 9, 6, 2, "hall"),
  built("bakery", "the bakery", -13, 1, E, 7, 6, 2, "bakery"),
  built("store", "the shop", 13, 1, W, 7, 6, 2, "store"),
  built("press", "the paper's office", 13.5, -10, W, 6, 5.5, 2, "press"),
  built("clinic", "the surgery", -14, -10, E, 6, 5.5, 2, "clinic"),
  built("library", "the reading room", 25, -10, S, 7.5, 5.5, 1, "library"),
  built("smithy", "the forge", 25, 11.5, Math.PI, 7, 6, 1, "smithy"),
  built("tavern", "the Slack Rope", 13, 14.5, S, 9, 6, 2, "tavern"),
  built("netloft", "the net loft", -8, 16.5, S, 6.5, 4.5, 1, "netloft"),
  built("boatyard", "the boatyard", -24, 17, S, 9, 6.5, 1, "boatyard"),
  built("weavers", "the weaver's", -23, 2, S, 6.5, 5.5, 2, "weavers"),
  built("mill", "the mill", -18, -36, S, 6, 6, 3, "mill"),
  built("farm", "the farm", 24, -30, S, 7.5, 5.5, 2, "farm"),
  built("light", "the lighthouse", 46, 19, W, 5, 5, 4, "light"),
  built("cot1", "Capstan Cottage", -34, 3, S, 5.5, 5, 1, "cot1"),
  built("cot2", "Number Two, Upper Row", -9, -23, S, 5.5, 5, 2, "cot2"),
  built("cot3", "Number Three, Upper Row", 0, -24, S, 5.5, 5, 2, "cot3"),
  built("cot4", "Number Four, Upper Row", 9, -23, S, 5.5, 5, 2, "cot4"),
  built("cot5", "Gull Cottage", 36, -8, S, 5.5, 5, 1, "cot5"),
  built("cot6", "the Long House", -24, -16, S, 7, 5, 1, "cot6"),
];

export const PLACE: Readonly<Record<PlaceId, Place>> = Object.fromEntries(PLACES.map((p) => [p.id, p])) as Record<PlaceId, Place>;

/** Lane nodes. The ones named for a place sit just outside its door. */
export const NODES: Readonly<Record<string, Pt>> = {
  sq: [0, 3], sqn: [0, -3], sqw: [-6.5, 2.5], sqe: [6.5, 2.5], sqs: [0, 9.5],
  hall: [0, -6.6], bakery: [-8.6, 1], store: [8.6, 1], press: [9.4, -10], clinic: [-9.6, -10],
  nw: [-7, -5.5], ne: [7, -5.5], nnw: [-8, -16.5], nne: [8, -16.5],
  cot2: [-9, -19], cot3: [0, -20], cot4: [9, -19],
  mid: [-0.5, 15.5], q0: [0, 21], qw: [-8, 20.5], qe: [13, 20.5], qee: [22, 20.5],
  netloft: [-8, 19.6], tavern: [13, 18.8],
  boatyard: [-22, 21.6], bw: [-30, 21], beach: [-40, 16.5],
  sww: [-9.4, 6.4], see: [9.4, 6.4], nl: [-14.5, 19.6], w1: [-16, 7], weavers: [-23, 6.2], w2: [-29, 8], cot1: [-34, 7], w3: [-38, 11],
  g1: [-17.5, -5.2], g2: [-24, -8], green: [-29, -9], g3: [-31, -1], cot6: [-24, -12.4], cr: [-18.7, -13.6],
  h1: [-14.6, -18.6], h2: [-14, -28], mill: [-17, -31.6], lookout: [-4, -34],
  e1: [18.2, -5], library: [25, -5.8], e2: [30, -4], cot5: [36, -4.4], e3: [38, 2], e5: [31.5, -14],
  se1: [18.6, 7.2], smithy: [25, 7.2], e4: [36, 9], light: [42.4, 18.4], shore: [31, 18.5],
  f1: [15, -20], f2: [19, -25], farm: [24, -26.2], f3: [30.5, -27], orchard: [13, -31.5], field: [31, -33.5],
};

const LANES: readonly (readonly [string, string])[] = [
  ["sq", "sqn"], ["sq", "sqw"], ["sq", "sqe"], ["sq", "sqs"], ["sqn", "sqw"], ["sqn", "sqe"], ["sqs", "sqw"], ["sqs", "sqe"],
  ["sqn", "hall"], ["sqw", "bakery"], ["sqe", "store"],
  ["sqn", "nw"], ["sqn", "ne"], ["nw", "clinic"], ["ne", "press"], ["clinic", "nnw"], ["press", "nne"],
  ["nnw", "cot2"], ["cot2", "cot3"], ["cot3", "cot4"], ["cot4", "nne"],
  ["sqs", "mid"], ["mid", "q0"], ["q0", "qw"], ["qw", "netloft"], ["q0", "qe"], ["qe", "tavern"], ["qe", "qee"],
  ["qw", "boatyard"], ["boatyard", "bw"], ["bw", "beach"],
  ["sqw", "sww"], ["sqs", "sww"], ["sww", "w1"], ["w1", "weavers"], ["weavers", "w2"], ["w2", "cot1"], ["cot1", "w3"], ["w3", "beach"], ["w1", "nl"], ["nl", "netloft"], ["nl", "boatyard"],
  ["nw", "g1"], ["g1", "g2"], ["g2", "green"], ["green", "g3"], ["g3", "w2"], ["g2", "cot6"], ["cot6", "cr"], ["cr", "h1"],
  ["cot2", "h1"], ["h1", "h2"], ["h2", "mill"], ["h2", "lookout"], ["lookout", "orchard"],
  ["ne", "e1"], ["e1", "library"], ["library", "e2"], ["e2", "cot5"], ["cot5", "e3"], ["e3", "e4"], ["e4", "light"],
  ["sqe", "see"], ["sqs", "see"], ["see", "se1"], ["se1", "smithy"], ["smithy", "e4"], ["qee", "shore"], ["shore", "light"], ["e1", "se1"],
  ["cot4", "f1"], ["nne", "f1"], ["f1", "f2"], ["f2", "farm"], ["f1", "orchard"], ["f2", "orchard"], ["farm", "f3"], ["f3", "field"], ["e2", "e5"], ["e5", "f3"],
];

const dist = (a: Pt, b: Pt) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);

const near: Record<string, { to: string; len: number }[]> = {};
for (const [a, b] of LANES) {
  const len = dist(NODES[a]!, NODES[b]!);
  (near[a] ??= []).push({ to: b, len });
  (near[b] ??= []).push({ to: a, len });
}

export const lanes = (): readonly (readonly [string, string])[] => LANES;

export interface Route { nodes: readonly string[]; len: number }

const routes = new Map<string, Route>();

/** The shortest way between two lane nodes. */
export function route(from: string, to: string): Route {
  const key = `${from}>${to}`;
  const known = routes.get(key);
  if (known) return known;
  const best: Record<string, number> = { [from]: 0 };
  const back: Record<string, string> = {};
  const open = new Set([from]);
  while (open.size) {
    let here = "";
    for (const n of open) if (!here || best[n]! < best[here]!) here = n;
    if (here === to) break;
    open.delete(here);
    for (const { to: next, len } of near[here] ?? []) {
      const total = best[here]! + len;
      if (best[next] === undefined || total < best[next]!) {
        best[next] = total;
        back[next] = here;
        open.add(next);
      }
    }
  }
  if (best[to] === undefined) throw new Error(`no way from ${from} to ${to}`);
  const nodes = [to];
  while (nodes[0] !== from) nodes.unshift(back[nodes[0]!]!);
  const found = { nodes, len: best[to]! };
  routes.set(key, found);
  return found;
}

/** Units a person covers in a town minute: a stroll across town takes about ten. */
export const PACE = 9;

// ---------------------------------------------------------------- the land's height

const smooth = (t: number) => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c); };
const step = (a: number, b: number, v: number) => smooth((v - a) / (b - a));

/** Where the shore runs: the z at which land meets water, for each x. */
export function shore(x: number): number {
  const base = 24.2 + 0.6 * Math.sin(x * 0.31) * step(14, 30, Math.abs(x));
  const west = -3.2 * step(-33, -47, x);
  const point = 5.5 * step(28, 40, x) - 13 * step(49, 57, x);
  return base + west + point;
}

const rawHeight = (x: number, z: number): number => {
  const inland = shore(x) - z;
  if (inland < 0) return Math.max(-2.2, inland * 0.45);
  const quay = 1.1 * step(-0.2, 0.5, inland) * (1 - step(-31, -36, x)) + 0.9 * step(0, 9, inland) * step(-31, -36, x);
  const town = 1.6 * step(4, 13, inland);
  const row = 3.4 * step(33, 42, inland);
  const hill = 3.6 * step(46, 58, inland);
  const mill = 4 * Math.exp(-(((x + 18) ** 2 + (z + 37) ** 2) / 190));
  const point = 3.2 * Math.exp(-(((x - 47) ** 2 + (z - 18) ** 2) / 60));
  return quay + town + row + hill + mill + point;
};

const pads = PLACES.filter((p) => !p.open).map((p) => ({ x: p.x, z: p.z, r: Math.max(p.w, p.d) * 0.72, y: rawHeight(p.x, p.z) }));

/** The ground's height, level under every building. */
export function height(x: number, z: number): number {
  let y = rawHeight(x, z);
  for (const p of pads) {
    const away = Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2);
    if (away < p.r + 3) y += (p.y - y) * (1 - step(p.r, p.r + 3, away));
  }
  return y;
}

/** The building whose walls a point is within, if any. */
export function buildingAt(x: number, z: number): PlaceId | null {
  for (const p of PLACES) {
    if (p.open) continue;
    const c = Math.cos(p.face);
    const s = Math.sin(p.face);
    const dx = x - p.x;
    const dz = z - p.z;
    if (Math.abs(dx * c - dz * s) < p.w / 2 + 0.15 && Math.abs(dx * s + dz * c) < p.d / 2 + 0.15) return p.id;
  }
  return null;
}

// ---------------------------------------------------------------- where people stand

export type Pose = "stand" | "sit" | "work" | "lean" | "sleep" | "kneel" | "sweep" | "carry" | "read" | "fish" | "dig" | "hammer" | "drink" | "play" | "wave" | "swim" | "hold";

export interface Spot {
  /** Offset from the place's centre, before its turn: x across the front, z out of the front. */
  dx: number;
  dz: number;
  /** Which way they face, relative to the place's front. */
  turn: number;
  pose: Pose;
  inside: boolean;
}

const out = (dx: number, dz: number, turn = 0, pose: Pose = "stand"): Spot => ({ dx, dz, turn, pose, inside: false });
const indoors = (dx: number, dz: number, turn = 0, pose: Pose = "stand"): Spot => ({ dx, dz, turn, pose, inside: true });

/** Spots out of doors at open ground, in a loose ring so that a crowd never stands in one point. */
const ring = (n: number, r: number, pose: Pose = "stand"): Spot[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const rr = r * (0.72 + 0.28 * ((i * 7) % 5) / 4);
    return out(Math.sin(a) * rr, Math.cos(a) * rr, a + Math.PI, pose);
  });

export const SPOTS: Readonly<Record<PlaceId, readonly Spot[]>> = Object.fromEntries(PLACES.map((p) => {
  if (p.open) {
    const sits: Spot[] = p.id === "green" ? [out(-1.2, 2.2, 0, "sit"), out(0.2, 2.2, 0, "sit"), out(3.4, -1, E, "sit")]
      : p.id === "square" ? [out(-4.4, -2.2, E, "sit"), out(-4.4, -1, E, "sit"), out(4.4, -2.2, W, "sit"), out(4.4, -1, W, "sit")]
      : p.id === "lookout" ? [out(-0.7, 0.4, S, "sit"), out(0.7, 0.4, S, "sit")]
      : p.id === "beach" ? [out(1, -1.5, S, "sit"), out(2.4, -1.2, S, "sit")]
      // The edge of the quay, where a line reaches the water.
      : p.id === "quay" ? [-14, -8, -0.5, 7, 14, 18].map((dx) => out(dx, 1.9, S, "fish"))
      : [];
    return [p.id, [...ring(p.id === "square" ? 12 : 8, p.id === "square" ? 4.6 : p.id === "quay" ? 2.2 : Math.min(4, p.w * 0.6)), ...sits]];
  }
  const hw = p.w / 2;
  const hd = p.d / 2;
  const round = p.id === "mill" || p.id === "light";
  const k = round ? 0.55 : 0.68;
  return [p.id, [
    // Inside: counter, table and hearth, then beds.
    indoors(-hw * 0.35, -hd * 0.2, 0, "stand"), indoors(hw * 0.3, -hd * 0.1, W, "stand"), indoors(0, hd * 0.35, Math.PI, "stand"),
    indoors(hw * k, hd * 0.2, W, "sit"), indoors(hw * k, -hd * 0.35, W, "sit"), indoors(-hw * k, hd * 0.25, E, "sit"),
    indoors(-hw * k, -hd * 0.4, E, "sleep"), indoors(0, -hd * k, 0, "sleep"),
    // Outside: by the door, along the front.
    out(-hw * 0.62, hd + 1.1), out(hw * 0.62, hd + 1.1), out(hw * 0.95, hd + 0.8, -0.5, "lean"), out(-hw * 0.95, hd + 0.8, 0.5, "lean"),
  ]];
})) as unknown as Record<PlaceId, readonly Spot[]>;

export const INSIDE_FIRST = 0;
export const BED = 6;
export const BED_TWO = 7;
export const DOORSTEP = 8;

const loop = (id: PlaceId, pts: Pt[]): Pt[] => pts.map(([dx, dz]) => [PLACE[id].x + dx, PLACE[id].z + dz]);
/** The way round, where people stroll: a loop of points on open ground, clear of trees and benches. */
export const STROLLS: Partial<Record<PlaceId, readonly Pt[]>> = {
  green: loop("green", [[0, 4.3], [3, 3.3], [4.9, 0.3], [2.9, -3.2], [0, -4.6], [-3.2, -3.4], [-4.3, 0], [-3.1, 3.2]]),
  square: loop("square", [[0, 3.4], [2.4, 2.4], [3.3, 0], [2.4, -2.4], [0, -3.3], [-2.4, -2.4], [-3.3, 0], [-2.4, 2.4]]),
  // Between the rows.
  orchard: [[6.3, -34.5], [15.65, -34.5], [15.65, -37.5], [9.45, -37.5], [9.45, -34.6], [6.3, -34.6]],
  // Along the tideline and back, a little drier.
  beach: [...[-37.5, -40, -42.5, -45, -48.5].map((x) => [x, shore(x) - 1.1] as const), ...[-48, -45, -42.5, -40].map((x) => [x, shore(x) - 1.9] as const)],
};

/** A spot's position and facing in the world. */
export function spotAt(place: Place, spot: Spot): { x: number; z: number; face: number } {
  const c = Math.cos(place.face);
  const s = Math.sin(place.face);
  return { x: place.x + spot.dx * c + spot.dz * s, z: place.z - spot.dx * s + spot.dz * c, face: place.face + spot.turn };
}

/** Where each thing the town may build for itself would stand, clear of the lanes. */
export const WORK_AT = {
  bandstand: [-37.5, -9.6],
  fountain: [5.9, 10.4],
  lamps: [5, 22.8],
  flowerbeds: [-5.9, -1.9],
  greenhouse: [21.9, -20.6],
  swing: [6.6, -38.4],
  mast: [-6, -37.4],
  statue: [5.9, -1.9],
} as const satisfies Record<string, Pt>;
