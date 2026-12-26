// The inks. Everything in the town is printed from three colour plates (blue, red, yellow) and a key,
// on paper. An Ink is how much of each plate a surface takes, 0 to 1. The plates never change; what is
// poured into them does, so dawn, noon, dusk and night are four editions of one print.

import { Vector3 } from "three";

/** Coverage of the blue, red, yellow and key plates. */
export type Ink = readonly [number, number, number, number];

export const PAPER: Ink = [0, 0, 0, 0];

/** Named mixes, so that a wall and a hull can share one. */
export const I = {
  paper: PAPER,
  lime: [0, 0.02, 0.1, 0] as Ink,
  cream: [0, 0.06, 0.3, 0] as Ink,
  straw: [0, 0.1, 0.72, 0] as Ink,
  ochre: [0.04, 0.24, 0.85, 0] as Ink,
  sand: [0.04, 0.12, 0.38, 0] as Ink,
  pink: [0, 0.34, 0.16, 0] as Ink,
  rose: [0, 0.6, 0.2, 0] as Ink,
  tile: [0.06, 0.86, 0.5, 0] as Ink,
  brick: [0.12, 0.7, 0.55, 0.04] as Ink,
  red: [0, 0.98, 0.35, 0] as Ink,
  orange: [0, 0.6, 0.95, 0] as Ink,
  rust: [0.2, 0.75, 0.8, 0.1] as Ink,
  slate: [0.72, 0.14, 0.05, 0.22] as Ink,
  slateLight: [0.5, 0.1, 0.06, 0.08] as Ink,
  sky: [0.36, 0, 0.02, 0] as Ink,
  blue: [0.85, 0.02, 0, 0] as Ink,
  navy: [1, 0.28, 0, 0.4] as Ink,
  teal: [0.72, 0, 0.3, 0] as Ink,
  sage: [0.34, 0.02, 0.45, 0] as Ink,
  green: [0.62, 0, 0.8, 0.02] as Ink,
  deep: [0.85, 0.1, 0.8, 0.18] as Ink,
  wood: [0.2, 0.42, 0.68, 0.06] as Ink,
  oak: [0.32, 0.5, 0.7, 0.2] as Ink,
  pale: [0.05, 0.16, 0.42, 0] as Ink,
  tar: [0.6, 0.4, 0.25, 0.68] as Ink,
  iron: [0.5, 0.2, 0.1, 0.62] as Ink,
  stone: [0.14, 0.08, 0.2, 0.03] as Ink,
  stoneDark: [0.3, 0.14, 0.24, 0.12] as Ink,
  flour: [0, 0, 0.04, 0] as Ink,
  bread: [0.04, 0.42, 0.85, 0.02] as Ink,
  key: [0.3, 0.2, 0.1, 0.95] as Ink,
} as const;

// ---------------------------------------------------------------- the editions

export interface Edition {
  paper: string;
  blue: string;
  /** What the blue plate runs into further down the sheet: the two inks meet on the roller. */
  blueFoot: string;
  red: string;
  yellow: string;
  key: string;
}

export const EDITIONS: Record<"dawn" | "noon" | "dusk" | "night" | "grey", Edition> = {
  noon: { paper: "#f8eed6", blue: "#1f7c97", blueFoot: "#1a6f93", red: "#e5512f", yellow: "#f5bc3c", key: "#1b2536" },
  dawn: { paper: "#f8e8d9", blue: "#6c8cb4", blueFoot: "#ee9f8c", red: "#e8706a", yellow: "#f7c766", key: "#3a3054" },
  dusk: { paper: "#fadfb9", blue: "#4652a0", blueFoot: "#e0694e", red: "#dc3f2e", yellow: "#f8a83c", key: "#281b40" },
  night: { paper: "#ece3cc", blue: "#2f6690", blueFoot: "#2a5a86", red: "#d1503c", yellow: "#f3b645", key: "#0c1226" },
  grey: { paper: "#ebe5d6", blue: "#4b7583", blueFoot: "#456c7c", red: "#c9604a", yellow: "#dfb458", key: "#222a36" },
};

/** Night's two flat inks and the lamp's: the ground everything is cut out of. */
export const FLOOD = { moonlit: "#4a68a0", deep: "#10173a", cut: "#a9c0dd", lamp: "#ffd571" };

const rgb = (hex: string): Vector3 => {
  // The press works in the numbers as written: no linear light, so read the hex straight.
  const n = Number.parseInt(hex.slice(1), 16);
  return new Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export interface EditionInks { paper: Vector3; blue: Vector3; blueFoot: Vector3; red: Vector3; yellow: Vector3; key: Vector3 }

const poured = Object.fromEntries(Object.entries(EDITIONS).map(([k, e]) => [k, {
  paper: rgb(e.paper), blue: rgb(e.blue), blueFoot: rgb(e.blueFoot), red: rgb(e.red), yellow: rgb(e.yellow), key: rgb(e.key),
}])) as Record<keyof typeof EDITIONS, EditionInks>;

export const newInks = (): EditionInks => ({
  paper: new Vector3(), blue: new Vector3(), blueFoot: new Vector3(), red: new Vector3(), yellow: new Vector3(), key: new Vector3(),
});

const PLATES = ["paper", "blue", "blueFoot", "red", "yellow", "key"] as const;

/** Mixes the editions by weight into `into`. */
export function mixEditions(into: EditionInks, dawn: number, noon: number, dusk: number, night: number, grey: number): void {
  for (const plate of PLATES) {
    const v = into[plate].set(0, 0, 0);
    v.addScaledVector(poured.dawn[plate], dawn);
    v.addScaledVector(poured.noon[plate], noon * (1 - grey));
    v.addScaledVector(poured.grey[plate], noon * grey);
    v.addScaledVector(poured.dusk[plate], dusk);
    v.addScaledVector(poured.night[plate], night);
  }
}

export const inkColor = rgb;

// ---------------------------------------------------------------- colour separation

const cache = new Map<string, Ink>();

/** Finds the mix of plates that prints nearest to a colour, as a block cutter would choose it. */
export function separate(hex: string): Ink {
  const known = cache.get(hex);
  if (known) return known;
  const want = rgb(hex);
  // A press can't be subtle: push the colour a little away from grey first.
  const mid = (want.x + want.y + want.z) / 3;
  const push = (v: number) => Math.min(1, Math.max(0.02, mid + (v - mid) * 1.18 + 0.02));
  const [r, g, b] = [push(want.x), push(want.y), push(want.z)];
  const { paper, blue, red, yellow, key } = poured.noon;
  const over = (ink: number, cover: number) => 1 + (ink - 1) * cover;
  let best: Ink = PAPER;
  let least = Infinity;
  for (let ib = 0; ib <= 10; ib++) for (let ir = 0; ir <= 10; ir++) for (let iy = 0; iy <= 10; iy++) for (let ik = 0; ik <= 9; ik++) {
    const [cb, cr, cy, ck] = [ib / 10, ir / 10, iy / 10, ik / 10];
    const pr = paper.x * over(blue.x, cb) * over(red.x, cr) * over(yellow.x, cy) * over(key.x, ck);
    const pg = paper.y * over(blue.y, cb) * over(red.y, cr) * over(yellow.y, cy) * over(key.y, ck);
    const pb = paper.z * over(blue.z, cb) * over(red.z, cr) * over(yellow.z, cy) * over(key.z, ck);
    // Hue counts for more than lightness: a plum coat may print paler, but never grey.
    const light = 0.3 * (pr - r) + 0.5 * (pg - g) + 0.2 * (pb - b);
    const warm = pr - pg - (r - g);
    const cool = (pr + pg) / 2 - pb - ((r + g) / 2 - b);
    const miss = light * light + 0.75 * warm * warm + 0.5 * cool * cool + 0.0005 * (cb + cr + cy) + 0.002 * ck;
    if (miss < least) { least = miss; best = [cb, cr, cy, ck]; }
  }
  cache.set(hex, best);
  return best;
}

export const shade = (ink: Ink, by: number): Ink => [Math.min(1, ink[0] + by * 0.5), Math.min(1, ink[1] + by * 0.25), Math.min(1, ink[2] + by * 0.2), Math.min(1, ink[3] + by * 0.5)];
export const tint = (ink: Ink, by: number): Ink => [ink[0] * by, ink[1] * by, ink[2] * by, ink[3] * by];

