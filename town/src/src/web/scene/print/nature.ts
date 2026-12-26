// Everything between the buildings: trees and hedges, the quay and its boats, gardens, washing, benches,
// sheep. All placed once, by hand or by a seeded throw that keeps clear of lanes, doors and people.

import { Matrix4 } from "three";
import { height, PLACE, PLACES, shore, SPOTS, spotAt, WORK_AT } from "../../../town/map.ts";
import { laneAt, pavedAt } from "./ground.ts";
import { hull } from "./houses.ts";
import { I, type Ink } from "./inks.ts";
import { type Mesher, PART, PAT, type V3 } from "./mesher.ts";
import { seeded } from "./noise.ts";

const Q = Math.PI / 2;
/** Boats are movers from here up. */
export const FIRST_BOAT = 5;
export interface Moored { x: number; y: number; z: number; turn: number; roll: number }
export const boats: Moored[] = [];

const spots = PLACES.flatMap((p) => SPOTS[p.id].filter((s) => !s.inside).map((s) => ({ ...spotAt(p, s), pose: s.pose, place: p })));

/** Where the town may build, and where it would do better to: nothing is planted on either. */
const SITES: readonly (readonly [number, number])[] = [...Object.values(WORK_AT), [5.9, 10.4], [5.9, -1.9], [-5.9, -1.9], [-37.5, -9.6], [21.9, -20.6], [6.6, -38.4]];

/** Is there room here for something `r` across, clear of ways, walls, people and views of a front door? */
function clear(x: number, z: number, r: number, views = true): boolean {
  if (shore(x) - z < 3 + r || laneAt(x, z) < r + 0.25 || pavedAt(x, z) < r + 0.5) return false;
  for (const [a, b] of SITES) if ((a - x) ** 2 + (b - z) ** 2 < (r + 2.9) ** 2 || (views && z > b && z - b < 9 && Math.abs(x - a) < r + 2.4)) return false;
  for (const s of spots) if ((s.x - x) ** 2 + (s.z - z) ** 2 < (r + 0.9) ** 2) return false;
  for (const p of PLACES) {
    if (p.open) continue;
    const hw = (Math.abs(Math.sin(p.face)) > 0.5 ? p.d : p.w) / 2;
    const hd = (Math.abs(Math.sin(p.face)) > 0.5 ? p.w : p.d) / 2;
    if (Math.abs(x - p.x) < hw + r + 1.1 && Math.abs(z - p.z) < hd + r + 1.1) return false;
    // Nothing tall just south of a house, or the town would be all treetops.
    if (views && z > p.z && z - p.z < hd + 7 && Math.abs(x - p.x) < hw + r + 0.6) return false;
  }
  return true;
}

// ---------------------------------------------------------------- growing things

/** A lump: a coarse ball pushed about, for crowns, rocks and sheep. */
function lump(m: Mesher, x: number, y: number, z: number, rx: number, ry: number, rz: number, rough: number, rnd: () => number, seg = 9, rings = 6): void {
  const pts: V3[] = [];
  const nor: V3[] = [];
  const tris: number[] = [];
  const phase = rnd() * 6;
  for (let i = 0; i <= rings; i++) for (let s = 0; s < seg; s++) {
    const a = -Q + (i / rings) * Math.PI;
    const b = ((s + (i % 2) * 0.5) / seg) * Math.PI * 2;
    const n: V3 = [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
    const k = i === 0 || i === rings ? 1 : 1 + rough * (Math.sin(b * 3 + phase + i) * 0.5 + (rnd() - 0.5));
    pts.push([x + n[0] * rx * k, y + n[1] * ry * k, z + n[2] * rz * k]);
    nor.push(n);
  }
  for (let i = 0; i < rings; i++) for (let s = 0; s < seg; s++) {
    const [a, b] = [i * seg + s, i * seg + ((s + 1) % seg)];
    const [c, d] = [a + seg, b + seg];
    if (i % 2 === 0) tris.push(a, b, c, b, d, c); else tris.push(a, d, c, a, b, d);
  }
  m.raw(pts, nor, tris);
}

function limbs(m: Mesher, high: number, spread: number, n: number, rnd: () => number, thick: number): V3[] {
  const tips: V3[] = [];
  m.tag = [0, 0, PART.fixed, 0];
  m.use(I.oak).rod([0, -0.4, 0], [0, high, 0], thick, thick * 0.7, 6, false);
  const line = m.line;
  m.line = 0.6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd();
    const at = high * (0.72 + 0.3 * rnd());
    const tip: V3 = [Math.sin(a) * spread * (0.6 + 0.5 * rnd()), high + spread * (0.4 + 0.7 * rnd()), Math.cos(a) * spread * (0.6 + 0.5 * rnd())];
    m.rod([0, at, 0], tip, thick * 0.5, thick * 0.16, 4, false);
    for (const k of [-1, 1]) {
      const from: V3 = [tip[0] * 0.55, at + (tip[1] - at) * 0.55, tip[2] * 0.55];
      if (k > 0 || i % 2) m.rod(from, [tip[0] * 0.8 + k * spread * 0.32, tip[1] + spread * 0.18 * (1 + rnd()), tip[2] * 0.8 + k * spread * 0.2], thick * 0.24, thick * 0.08, 3, false);
    }
    tips.push(tip);
  }
  m.line = line;
  return tips;
}

/** Where each tree's leaves are, a rounded lump `r` across and `h` high either side of `y`: what the eye has to see past. */
export const crowns: { x: number; y: number; z: number; r: number; h: number }[] = [];
const CROWN: Record<Kind, readonly [y: number, r: number, h: number]> = { oak: [2.8, 2.15, 1.25], ash: [3.4, 1.75, 1.25], fruit: [1.85, 0.95, 0.75], poplar: [3.3, 0.8, 2.3], pine: [2.3, 0.85, 1.7], thorn: [1.35, 1.15, 0.6] };
type Kind = "oak" | "ash" | "fruit" | "poplar" | "pine" | "thorn";

/** `up` is how much longer than its kind the trunk is. */
function tree(m: Mesher, x: number, z: number, kind: Kind, s: number, rnd: () => number, up = 0): void {
  m.thing();
  m.line = 0.8;
  m.crease = false;
  m.at(x, height(x, z), z, rnd() * 6, s);
  const [cy, cr, ch] = CROWN[kind];
  crowns.push({ x, y: height(x, z) + (cy + up) * s, z, r: cr * s, h: ch * s });
  const chance = Math.floor(rnd() * 255);
  const leaf = (ink: Ink) => { m.tag = [0, 0, PART.leaf, chance]; m.use(ink, PAT.leaves); };
  if (kind === "oak" || kind === "ash") {
    const high = (kind === "oak" ? 1.7 : 2.3) + up;
    const wide = kind === "oak" ? 1.5 : 1.2;
    limbs(m, high, wide, 4, rnd, 0.17);
    leaf(kind === "oak" ? [0.72, 0, 0.78, 0] : [0.56, 0, 0.78, 0]);
    lump(m, 0, high + 1.35, 0, wide * 1.05, 1.25, wide * 1.05, 0.12, rnd, 9, 5);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + rnd();
      lump(m, Math.sin(a) * wide * 0.78, high + 0.75 + rnd() * 0.4, Math.cos(a) * wide * 0.78, wide * 0.7, 0.8, wide * 0.7, 0.12, rnd, 7, 4);
    }
  } else if (kind === "fruit") {
    limbs(m, 0.95, 0.8, 4, rnd, 0.11);
    leaf([0.54, 0, 0.78, 0.13]);
    lump(m, 0, 1.9, 0, 0.95, 0.8, 0.95, 0.14, rnd, 8, 5);
    lump(m, 0.45, 1.55, 0.35, 0.6, 0.55, 0.6, 0.14, rnd, 7, 4);
    m.tag = [0, 0, PART.leaf, chance];
    m.line = 0.3;
    m.use(I.red, PAT.flat);
    for (let i = 0; i < 5; i++) { const a = rnd() * 6.28; m.ball(Math.sin(a) * 0.93, 1.5 + rnd() * 0.6, Math.cos(a) * 0.93, 0.09, 0.09, 0.09, 5, 2); }
  } else if (kind === "poplar") {
    limbs(m, 1.6, 0.4, 3, rnd, 0.13);
    leaf([0.62, 0, 0.72, 0]);
    lump(m, 0, 3.3, 0, 0.78, 2.35, 0.78, 0.1, rnd, 8, 7);
  } else if (kind === "thorn") {
    limbs(m, 0.7, 0.9, 5, rnd, 0.12);
    leaf([0.55, 0.06, 0.7, 0.13]);
    m.push(new Matrix4().set(1, 0.5, 0, -0.4, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1));
    lump(m, 0.3, 1.35, 0, 1.15, 0.55, 0.8, 0.14, rnd, 10, 5);
    m.pop();
  } else {
    m.tag = [0, 0, PART.fixed, 0];
    m.use(I.oak).rod([0, -0.4, 0], [0, 1.2, 0], 0.15, 0.12, 6, false);
    m.tag = [0, 0, PART.sway, Math.floor(rnd() * 255)];
    m.use([0.8, 0.02, 0.62, 0], PAT.conifer);
    for (let i = 0; i < 4; i++) {
      const [r, y] = [1.15 - i * 0.24, 0.75 + i * 0.78];
      m.bit();
      m.lathe([[0.05, y + 0.12], [r, y - 0.05], [r * 0.62, y + 0.45], [0.06, y + 1.3], [0, y + 1.35]], 9);
    }
  }
  m.crease = true;
  m.pop();
}

function bush(m: Mesher, x: number, z: number, s: number, rnd: () => number, ink: Ink = [0.52, 0, 0.74, 0], bloom?: Ink): void {
  m.thing();
  m.line = 0.7;
  m.tag = [0, 0, PART.sway, Math.floor(rnd() * 255)];
  m.at(x, height(x, z), z, rnd() * 6, s).use(ink, PAT.leaves);
  lump(m, 0, 0.3, 0, 0.55, 0.5, 0.5, 0.15, rnd, 7, 4);
  lump(m, 0.4, 0.2, 0.15, 0.36, 0.34, 0.36, 0.15, rnd, 6, 3);
  if (bloom) {
    m.line = 0.3;
    m.use(bloom, PAT.bloom);
    for (let i = 0; i < 7; i++) { const a = rnd() * 6.28; m.ball(Math.sin(a) * 0.45, 0.4 + rnd() * 0.35, Math.cos(a) * 0.42, 0.085, 0.085, 0.085, 5, 2); }
  }
  m.pop();
}

/** A wall or fence that follows the ground from point to point. */
function run(m: Mesher, pts: readonly (readonly [number, number])[], what: "stone" | "hedge" | "picket" | "rail"): void {
  m.thing();
  m.line = 0.7;
  m.tag = [0, 0, PART.fixed, 0];
  if (what === "stone") m.use(I.stone, PAT.stone);
  else if (what === "hedge") { m.tag = [0, 0, PART.fixed, 90]; m.use([0.55, 0, 0.72, 0], PAT.leaves); } else m.use(what === "picket" ? I.paper : I.wood);
  m.crease = what === "stone";
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i]!, pts[i + 1]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / (what === "stone" ? 1.5 : what === "hedge" ? 1.3 : 1.4)));
    const turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
    for (let k = 0; k < n; k++) {
      const [t0, t1] = [k / n, (k + 1) / n];
      const p0: V3 = [a[0] + (b[0] - a[0]) * t0, 0, a[1] + (b[1] - a[1]) * t0];
      const p1: V3 = [a[0] + (b[0] - a[0]) * t1, 0, a[1] + (b[1] - a[1]) * t1];
      const [y0, y1] = [height(p0[0], p0[2]), height(p1[0], p1[2])];
      if (what === "stone" || what === "hedge") {
        const [w, h] = what === "stone" ? [0.2, 0.62] : [0.36, 0.95];
        const [nx, nz] = [Math.cos(turn) * w, -Math.sin(turn) * w];
        const c = what === "stone" ? 0.75 : 0.72;
        m.solid([
          [p0[0] - nx, y0 - 0.5, p0[2] - nz], [p0[0] + nx, y0 - 0.5, p0[2] + nz], [p1[0] + nx, y1 - 0.5, p1[2] + nz], [p1[0] - nx, y1 - 0.5, p1[2] - nz],
          [p0[0] - nx * c, y0 + h, p0[2] - nz * c], [p0[0] + nx * c, y0 + h, p0[2] + nz * c], [p1[0] + nx * c, y1 + h, p1[2] + nz * c], [p1[0] - nx * c, y1 + h, p1[2] - nz * c],
        ], [[4, 5, 6, 7], [1, 2, 6, 5], [3, 0, 4, 7], ...(k === 0 ? [[0, 1, 5, 4]] : []), ...(k === n - 1 ? [[2, 3, 7, 6]] : [])]);
      } else {
        m.line = 0.5;
        const h = what === "picket" ? 0.7 : 0.95;
        m.rod([p0[0], y0 - 0.1, p0[2]], [p0[0], y0 + h + 0.08, p0[2]], 0.05, 0.05, 4, false);
        m.rod([p0[0], y0 + h * 0.9, p0[2]], [p1[0], y1 + h * 0.9, p1[2]], 0.035, 0.035, 3, false);
        m.rod([p0[0], y0 + h * 0.45, p0[2]], [p1[0], y1 + h * 0.45, p1[2]], 0.035, 0.035, 3, false);
        if (what === "picket") for (let j = 1; j < 5; j++) {
          const t = j / 5;
          const [x, z, y] = [p0[0] + (p1[0] - p0[0]) * t, p0[2] + (p1[2] - p0[2]) * t, y0 + (y1 - y0) * t];
          m.rod([x, y, z], [x, y + h, z], 0.035, 0.02, 3, false);
        }
      }
    }
  }
  m.crease = true;
}

function plot(m: Mesher, x: number, z: number, w: number, d: number, rows: number, rnd: () => number, inks: readonly Ink[]): void {
  m.thing();
  m.line = 0.45;
  for (let r = 0; r < rows; r++) {
    const rz = z - d / 2 + ((r + 0.5) / rows) * d;
    const y = height(x, rz);
    m.tag = [0, 0, PART.fixed, 0];
    m.use([0.12, 0.3, 0.5, 0.02]).box(x, y - 0.4, rz, w, 0.5, (d / rows) * 0.72, 0.96, 0.7);
    m.tag = [0, 0, PART.leaf, Math.floor(rnd() * 200)];
    m.use(inks[r % inks.length]!, PAT.bloom);
    const n = Math.floor(w / 0.42);
    const tall = r % 3 === 2;
    for (let i = 0; i < n; i++) {
      const cx = x - w / 2 + (i + 0.5) * (w / n);
      const cy = height(cx, rz) + 0.1;
      if (tall) m.at(cx, cy, rz).lathe([[0.13, 0], [0.16, 0.25], [0, 0.95]], 5).pop();
      else m.ball(cx, cy + 0.08, rz, 0.17, 0.15, 0.17, 6, 2);
    }
  }
}

// ---------------------------------------------------------------- the waterfront

function quay(m: Mesher): void {
  m.thing();
  m.tag = [0, 0, PART.fixed, 0];
  m.line = 0.8;
  const inks: readonly Ink[] = [I.stone, I.stoneDark];
  const step = 1.6;
  const kerb = m.use(I.stone).fine;
  for (let x = -33; x < 34; x += step) {
    const [x1, z0, z1] = [x + step, shore(x), shore(x + step)];
    m.use(I.stone); m.fine = kerb; m.pat = PAT.plain;
    m.face([[x, 1.17, z0 + 0.12], [x1, 1.17, z1 + 0.12], [x1, 1.17, z1 - 0.62], [x, 1.17, z0 - 0.62]]);
    m.use(inks[1]!, PAT.stone); m.fine = kerb + 3;
    m.face([[x, -2, z0 + 0.12], [x1, -2, z1 + 0.12], [x1, 1.0, z1 + 0.12], [x, 1.0, z0 + 0.12]]);
    m.use(I.stone); m.fine = kerb;
    m.face([[x, 0.95, z0 + 0.2], [x1, 0.95, z1 + 0.2], [x1, 1.17, z1 + 0.2], [x, 1.17, z0 + 0.2]]).face([[x, 1.17, z0 + 0.2], [x1, 1.17, z1 + 0.2], [x1, 1.17, z1 + 0.1], [x, 1.17, z0 + 0.1]]);
    m.face([[x, 1.17, z0 - 0.62], [x1, 1.17, z1 - 0.62], [x1, 1.0, z1 - 0.62], [x, 1.0, z0 - 0.62]]);
  }
  for (const s of [-33, 33.9]) {
    const z = shore(s);
    m.use(I.stoneDark, PAT.stone).box(s, -2, z - 1.2, 0.7, 3.2, 2.9);
  }
  // Bollards, ladders, rope.
  for (const x of [-29, -18.5, -11, -1.2, 5.2, 10, 18.5, 26, 31]) {
    m.thing().use(I.iron).at(x, 1.17, shore(x) - 0.25).lathe([[0.2, 0], [0.15, 0.1], [0.13, 0.34], [0.22, 0.42], [0.2, 0.54], [0, 0.58]], 8).pop();
  }
  for (const x of [-14.6, 7.6, 24]) {
    m.thing().use(I.iron, PAT.flat);
    m.line = 0.5;
    const z = shore(x) + 0.26;
    for (const s of [-0.2, 0.2]) m.rod([x + s, -0.8, z], [x + s, 1.5, z], 0.03, 0.03, 4);
    for (let i = 0; i < 7; i++) m.rod([x - 0.2, -0.5 + i * 0.26, z], [x + 0.2, -0.5 + i * 0.26, z], 0.022, 0.022, 4);
    m.line = 0.8;
  }
  // The jetty.
  const jx = -6.2;
  m.thing().use(I.pale, PAT.plain);
  for (let i = 0; i < 17; i++) m.box(jx, 0.86, 24.3 + i * 0.6, 1.9, 0.1, 0.54);
  m.use(I.oak);
  for (let i = 0; i < 5; i++) for (const s of [-0.95, 0.95]) m.rod([jx + s, -2.2, 25 + i * 2.2], [jx + s, i % 2 ? 1 : 1.7, 25 + i * 2.2], 0.12, 0.11, 6);
  m.box(jx - 0.9, 0.7, 29, 0.12, 0.16, 10).box(jx + 0.9, 0.7, 29, 0.12, 0.16, 10);
}

function rocks(m: Mesher, rnd: () => number): void {
  m.crease = false;
  const put = (x: number, z: number, s: number) => {
    m.thing();
    m.tag = [0, 0, PART.fixed, 0];
    m.line = 0.75;
    m.use(rnd() < 0.5 ? I.stoneDark : I.stone, PAT.thatch);
    lump(m, x, Math.max(-0.2, height(x, z) - s * 0.15), z, s * (0.9 + rnd() * 0.5), s * (0.6 + rnd() * 0.35), s * (0.8 + rnd() * 0.4), 0.3, rnd, 7, 4);
  };
  for (let x = 34.5; x < 60; x += 1.15 + rnd() * 0.8) for (let k = 0; k < 2; k++) put(x, shore(x) + 0.6 - k * 1.5 - rnd() * 1.2, 0.55 + rnd() * 0.65);
  for (let x = -36.5; x < -33.5; x += 0.9) put(x, shore(x) - 0.6 - rnd(), 0.5 + rnd() * 0.4);
  for (let i = 0; i < 6; i++) put(-50 - i * 1.6, shore(-50 - i * 1.6) - 0.5 + rnd(), 0.6 + rnd() * 0.6);
  m.crease = true;
}

interface BoatPlan { x: number; z: number; turn: number; long: number; ink: Ink; strake: Ink; mast?: "furled" | "up"; sail?: Ink; cabin?: Ink }

const FLEET: readonly BoatPlan[] = [
  { x: -2.3, z: 27.6, turn: Q + 0.06, long: 6.6, ink: I.navy, strake: I.red, mast: "furled", sail: I.rust, cabin: I.cream },
  { x: 5.6, z: 27.4, turn: -Q + 0.1, long: 7.2, ink: I.green, strake: I.paper, mast: "furled", sail: I.ochre, cabin: I.paper },
  { x: -9.2, z: 26.6, turn: 0.35, long: 3.2, ink: I.red, strake: I.paper },
  { x: -11.6, z: 27.4, turn: -0.3, long: 3, ink: I.sky, strake: I.navy },
  { x: -18.4, z: 26.5, turn: Q - 0.25, long: 3.4, ink: I.ochre, strake: I.teal },
  { x: 21, z: 26.3, turn: Q + 0.2, long: 3.3, ink: I.paper, strake: I.red },
  { x: 27.4, z: 27.5, turn: 1.1, long: 3.1, ink: I.teal, strake: I.straw },
  { x: -23, z: 34.6, turn: 1.95, long: 7, ink: I.tar, strake: I.straw, mast: "up", sail: I.rust, cabin: I.cream },
  { x: 29, z: 36, turn: -1.2, long: 6.4, ink: I.blue, strake: I.paper, mast: "up", sail: I.cream },
];

function boat(m: Mesher, b: BoatPlan, mover: number): void {
  m.thing();
  m.line = 0.8;
  m.tag = [mover, 0, PART.fixed, 0];
  const big = b.long > 5;
  const deep = big ? 1.35 : 0.72;
  // Modelled about its own middle; the scene sets it on the water.
  m.move(0, big ? -0.55 : -0.24, 0);
  hull({ m }, b.long, big ? b.long * 0.34 : 1.25, deep, b.ink, b.strake, false);
  m.use(I.wood);
  if (big) {
    m.box(0, deep * 0.62, 0.1, b.long * 0.25, 0.07, b.long * 0.62);
    if (b.cabin) {
      m.use(b.cabin, PAT.boards).box(0, deep * 0.66, -b.long * 0.2, 1.15, 1, 1.3, 0.94);
      m.use(b.strake).box(0, deep * 0.66 + 1, -b.long * 0.2, 1.35, 0.09, 1.55);
      m.use([0.6, 0, 0, 0.3], PAT.flat);
      for (const s of [-1, 1]) m.box(s * 0.58, deep * 0.66 + 0.45, -b.long * 0.2, 0.05, 0.32, 0.5);
      m.box(0, deep * 0.66 + 0.45, -b.long * 0.2 + 0.64, 0.6, 0.32, 0.05);
    }
    m.use(I.pale).box(0.35, deep * 0.66, 0.6, 0.5, 0.35, 0.6);
    m.use(I.red, PAT.flat).ball(-0.4, deep * 0.66 + 0.18, 0.7, 0.2, 0.2, 0.2, 7, 4);
  } else {
    for (const z of [-0.55, 0.35]) m.box(0, deep * 0.62, z, 1.02, 0.06, 0.26);
    m.use(I.pale);
    for (const s of [-1, 1]) m.rod([s * 0.3, deep * 0.72, -1], [s * 0.42, deep * 0.82, 1.1], 0.03, 0.03, 4);
  }
  if (b.mast) {
    const h = b.long * 0.98;
    const z = b.long * 0.1;
    m.use(I.oak).rod([0, deep * 0.5, z], [0, h, z], 0.085, 0.05, 6);
    m.line = 0.45;
    m.use(I.key, PAT.flat).rod([0, h - 0.1, z], [0, deep * 1.25, b.long * 0.49], 0.016, 0.016, 3, false);
    for (const s of [-1, 1]) m.rod([0, h - 0.2, z], [s * b.long * 0.15, deep, z - 0.4], 0.014, 0.014, 3, false);
    m.line = 0.8;
    if (b.mast === "furled") {
      m.use(I.oak).rod([0, deep + 1.35, z], [0, deep + 1.2, -b.long * 0.46], 0.055, 0.045, 5);
      m.use(b.sail!, PAT.thatch).rod([0, deep + 1.52, z - 0.15], [0, deep + 1.36, -b.long * 0.43], 0.17, 0.1, 7);
      m.use(I.red, PAT.flat);
      m.tag = [mover, 0, PART.fixed, 0];
      m.sheet([0, h - 0.1, z - 0.02], [0, h - 0.4, z - 0.02], [0, h - 0.3, z - 0.62], [0, h - 0.15, z - 0.62]);
    } else {
      m.use(b.sail!, PAT.boards);
      m.sheet([0.05, deep + 0.5, z - 0.1], [0.55, deep + 0.35, -b.long * 0.5], [0.42, h * 0.86, -b.long * 0.3], [0.05, h * 0.74, z - 0.08]);
      m.sheet([0.05, deep + 0.4, z + 0.15], [0.3, deep + 0.5, b.long * 0.46], [0.02, h * 0.9, z + 0.05], [0.02, h * 0.88, z + 0.05]);
      m.use(I.oak).rod([0.05, deep + 0.45, z], [0.55, deep + 0.3, -b.long * 0.52], 0.05, 0.04, 5).rod([0.05, h * 0.74, z], [0.44, h * 0.88, -b.long * 0.32], 0.045, 0.035, 5);
    }
  }
  m.pop();
  boats.push({ x: b.x, y: 0, z: b.z, turn: b.turn, roll: big ? 0.035 : 0.06 });
}

// ---------------------------------------------------------------- the small stuff of a town

function bench(m: Mesher, x: number, z: number, face: number, log = false): void {
  m.thing();
  m.tag = [0, 0, PART.fixed, 0];
  m.line = 0.7;
  m.at(x, height(x, z), z, face);
  if (log) m.use(I.oak).rod([-0.75, 0.24, -0.05], [0.75, 0.24, -0.05], 0.24, 0.21, 8);
  else {
    m.use(I.wood).box(0, 0.4, -0.05, 1.22, 0.07, 0.46, 1, 1, true).box(0, 0.62, -0.3, 1.22, 0.16, 0.05).box(0, 0.84, -0.32, 1.22, 0.14, 0.05);
    m.use(I.iron, PAT.flat);
    for (const s of [-0.5, 0.5]) m.box(s, -0.2, -0.05, 0.07, 0.6, 0.4).box(s, 0.4, -0.31, 0.06, 0.58, 0.06);
  }
  m.pop();
}

function washing(m: Mesher, a: readonly [number, number], b: readonly [number, number], y: number, clothes: readonly (readonly [Ink, "shirt" | "sheet" | "sock" | "trousers"])[]): void {
  m.thing();
  m.line = 0.6;
  m.tag = [0, 0, PART.fixed, 0];
  const at = (t: number): V3 => {
    const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const base = height(a[0], a[1]) + (height(b[0], b[1]) - height(a[0], a[1])) * t;
    return [x, base + y - Math.sin(t * Math.PI) * 0.28, z];
  };
  m.use(I.wood);
  for (const p of [a, b]) m.rod([p[0], height(p[0], p[1]) - 0.3, p[1]], [p[0], height(p[0], p[1]) + y + 0.1, p[1]], 0.05);
  m.use(I.key, PAT.flat);
  m.line = 0.25;
  for (let i = 0; i < 6; i++) m.rod(at(i / 6), at((i + 1) / 6), 0.014, 0.014, 3, false);
  m.line = 0.6;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let t = 0.3 / len;
  for (const [ink, what] of clothes) {
    const wide = what === "sheet" ? 1 : what === "sock" ? 0.16 : what === "trousers" ? 0.42 : 0.52;
    const long = what === "sheet" ? 0.95 : what === "sock" ? 0.3 : what === "trousers" ? 0.85 : 0.6;
    const [p, q] = [at(t), at(t + wide / len)];
    m.use(ink);
    const hang = (u: number, v: number): V3 => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - v * long, p[2] + (q[2] - p[2]) * u];
    m.skin = (_x, vy) => { const top = p[1]; m.tag = [0, 0, PART.cloth, Math.max(0, Math.min(250, ((top - vy) / long) * 230))]; };
    const piece = (us: readonly (readonly [number, number])[]) => {
      const pts = us.map(([u, v]) => hang(u, v));
      m.face(pts).face(pts.slice().reverse());
    };
    if (what === "trousers") { piece([[0, 0], [0.04, 1], [0.42, 1], [0.5, 0.3], [0.5, 0]]); piece([[0.5, 0], [0.5, 0.3], [0.58, 1], [0.96, 1], [1, 0]]); }
    else if (what === "shirt") { piece([[0.12, 0], [0.12, 1], [0.88, 1], [0.88, 0]]); piece([[0.12, 0], [-0.16, 0.5], [0.0, 0.6], [0.12, 0.34]]); piece([[0.88, 0], [0.88, 0.34], [1.0, 0.6], [1.16, 0.5]]); }
    else { piece([[0, 0], [0, 0.5], [1, 0.5], [1, 0]]); piece([[0, 0.5], [0, 1], [1, 1], [1, 0.5]]); }
    m.skin = null;
    t += (wide + 0.16) / len;
    if (t > 0.94) break;
  }
}

function bicycle(m: Mesher, x: number, z: number, turn: number, ink: Ink): void {
  m.thing();
  m.tag = [0, 0, PART.fixed, 0];
  m.line = 0.5;
  m.at(x, height(x, z), z, turn).push(new Matrix4().makeRotationZ(0.16));
  const wheel = (cz: number) => {
    m.use(I.key, PAT.flat);
    for (let i = 0; i < 10; i++) {
      const [a, b] = [(i / 10) * Math.PI * 2, ((i + 1) / 10) * Math.PI * 2];
      m.rod([0, 0.36 + Math.sin(a) * 0.34, cz + Math.cos(a) * 0.34], [0, 0.36 + Math.sin(b) * 0.34, cz + Math.cos(b) * 0.34], 0.028, 0.028, 4, false);
    }
  };
  wheel(-0.52);
  wheel(0.52);
  m.use(ink, PAT.flat);
  const [hub, crank, seat, head, fork]: V3[] = [[0, 0.36, -0.52], [0, 0.32, -0.05], [0, 0.82, -0.2], [0, 0.86, 0.34], [0, 0.36, 0.52]];
  for (const [a, b] of [[hub, crank], [hub, seat], [crank, seat], [crank, head], [seat, head], [head, fork]] as const) m.rod(a!, b!, 0.026, 0.026, 4, false);
  m.use(I.key, PAT.flat).rod(head!, [0, 1.02, 0.3], 0.02).rod([-0.26, 1.02, 0.22], [0.26, 1.02, 0.22], 0.025).box(0, 0.86, -0.22, 0.14, 0.05, 0.26);
  m.use(I.pale, PAT.boards).box(0, 0.84, 0.56, 0.32, 0.24, 0.24, 1.15);
  m.pop().pop();
}

function sheep(m: Mesher, x: number, z: number, turn: number, rnd: () => number): void {
  m.thing();
  m.tag = [0, 0, PART.fixed, 0];
  m.line = 0.7;
  m.crease = false;
  m.at(x, height(x, z), z, turn);
  m.use(I.lime, PAT.fur);
  lump(m, 0, 0.58, 0, 0.34, 0.32, 0.5, 0.12, rnd, 9, 5);
  m.use(I.key, PAT.flat).ball(0, 0.5 + (rnd() < 0.5 ? 0.2 : -0.25), 0.55, 0.12, 0.13, 0.18, 7, 4);
  for (const a of [-0.16, 0.16]) for (const b of [-0.28, 0.28]) m.rod([a, 0, b], [a, 0.4, b], 0.04, 0.045, 4);
  m.crease = true;
  m.pop();
}

function hen(m: Mesher, x: number, z: number, turn: number, ink: Ink): void {
  m.thing();
  m.tag = [0, 0, PART.fixed, 0];
  m.line = 0.5;
  m.crease = false;
  m.at(x, height(x, z), z, turn).use(ink).ball(0, 0.2, 0, 0.12, 0.12, 0.18, 7, 4).ball(0, 0.36, 0.14, 0.06, 0.08, 0.06, 6, 4);
  m.use(I.red, PAT.flat).ball(0, 0.45, 0.14, 0.02, 0.04, 0.05, 5, 3);
  m.use(I.ochre, PAT.flat).rod([0, 0.36, 0.18], [0, 0.35, 0.26], 0.02, 0.005, 4);
  m.crease = true;
  m.pop();
}

function cat(m: Mesher, x: number, y: number, z: number, turn: number, ink: Ink): void {
  m.thing();
  m.tag = [0, 0, PART.fixed, 0];
  m.line = 0.6;
  m.crease = false;
  m.at(x, y, z, turn).use(ink).ball(0, 0.13, 0, 0.17, 0.14, 0.24, 8, 4).ball(0.02, 0.24, 0.2, 0.1, 0.1, 0.09, 7, 4);
  m.crease = true;
  m.box(-0.05, 0.31, 0.2, 0.05, 0.08, 0.04, 0.2).box(0.09, 0.31, 0.2, 0.05, 0.08, 0.04, 0.2);
  m.rod([0.12, 0.05, -0.2], [0.24, 0.05, 0.08], 0.035, 0.025, 5);
  m.pop();
}

/** The printer's own marks, out on the margin: register crosses, and a dab of each ink on the press today. */
function marks(m: Mesher): void {
  const flat = (x: number, z: number, w: number, d: number) => { const y = height(x, z) + 0.12; m.face([[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]]); };
  for (const [x, z] of [[-55, -57], [57, -57]] as const) {
    m.thing().use(I.key, PAT.flat);
    m.line = 0;
    flat(x, z, 3.4, 0.13);
    flat(x, z, 0.13, 3.6);
    for (let i = 0; i < 20; i++) {
      const [a, b] = [(i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2];
      const y = height(x, z) + 0.12;
      const at = (t: number, r: number): V3 => [x + Math.sin(t) * r, y, z + Math.cos(t) * r * 1.08];
      m.face([at(a, 1), at(b, 1), at(b, 0.88), at(a, 0.88)]);
    }
  }
  const dabs: readonly Ink[] = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [1, 1, 0, 0], [0, 1, 1, 0], [1, 0, 1, 0], [0, 0, 0, 1]];
  dabs.forEach((ink, i) => { m.thing().use(ink, PAT.flat); m.line = 0; flat(38 + i * 2.2, -57, 1.7, 1.9); });
  m.line = 0.8;
}

/** Plants it all, handing back between beds so that no one frame has to pay for a whole landscape. `nets` go in a mesh apart. */
export function* plant(m: Mesher, nets: Mesher): Generator<void> {
  const rnd = seeded(7);
  crowns.length = 0;
  m.crease = true;
  m.detail = nets.detail = 0.8;
  quay(m);
  rocks(m, rnd);
  yield;
  for (const [i, b] of FLEET.entries()) { boat(m, b, FIRST_BOAT + i); if (i % 3 === 2) yield; }

  // Two hulls on the shingle, one to paint and one past it.
  for (const [x, z, t, ink, over] of [[-46.5, 14.6, 0.5, I.red, false], [-49, 17, -0.4, I.sage, false], [-31.6, 17.5, 0.1, I.teal, true]] as const) {
    m.thing();
    m.tag = [0, 0, PART.fixed, 0];
    m.line = 0.8;
    m.at(x, height(x, z) + (over ? 1.05 : 0), z, t);
    if (over) m.push(new Matrix4().makeRotationZ(Math.PI));
    hull({ m }, 3.4, 1.3, 0.75, ink, I.paper, false);
    if (over) m.pop();
    m.pop();
    if (over) { m.use(I.oak); for (const k of [-1, 1]) m.box(x + k * 0.1, height(x, z), z + k * 0.9, 1.3, 0.34, 0.14); }
  }

  // Benches wherever the map lets people sit.
  yield;
  for (const s of spots) if (s.pose === "sit") bench(m, s.x, s.z, s.face, s.place.id === "beach");

  // The great tree on the green, high enough to walk under, on the uphill side too.
  tree(m, PLACE.green.x + 0.2, PLACE.green.z - 1.2, "oak", 1.75, rnd, 1);

  // The orchard: rows, less the trees that people would have to stand in.
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 2; j++) {
    const [x, z] = [PLACE.orchard.x + i * 3.1 + (j % 2) * 0.6, PLACE.orchard.z - 1 - j * 3];
    if (clear(x, z, 0.6, false)) tree(m, x, z, "fruit", 0.95 + rnd() * 0.25, rnd);
  }
  for (const [x, z] of [[4.6, -31.5], [18.6, -34.5], [19.4, -38], [6.2, -28.2]] as const) if (clear(x, z, 0.6, false)) tree(m, x, z, "fruit", 1, rnd);

  // The rest, thrown and kept where there was room.
  let standing = 0;
  const taken: (readonly [number, number, number])[] = [];
  for (let i = 0; i < 1400 && standing < 62; i++) {
    const [x, z] = [-53 + rnd() * 108, -49 + rnd() * 62];
    const grove = Math.sin(x * 0.17 + 1.3) * Math.cos(z * 0.21 + 0.4);
    const inTown = Math.abs(x) < 20 && z > -14;
    if (rnd() > (inTown ? 0.25 : 0.35 + grove * 0.6)) continue;
    const kind: Kind = z < -36 && x < -4 ? (rnd() < 0.75 ? "pine" : "thorn") : x > 38 ? "thorn" : rnd() < 0.14 ? "poplar" : rnd() < 0.55 ? "oak" : "ash";
    const s = (inTown ? 0.72 : 0.85) + rnd() * 0.4;
    const r = 1.35 * s;
    if (Math.abs(x) < 11 && z > 3 && z < 17) continue;
    if (Math.hypot(x - PLACE.field.x - 9.5, z - PLACE.field.z - 1) < 9.5 || Math.hypot(x - PLACE.mill.x, z - PLACE.mill.z) < 8 || Math.hypot(x - PLACE.light.x, z - PLACE.light.z) < 7 || (x > 35 && z < -12 && z > -31) || (x > 19 && x < 30 && z > -24.5 && z < -16) || (x > 16.5 && x < 21 && z > -15 && z < -6)) continue;
    if (!clear(x, z, r * 0.8)) continue;
    if (taken.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r)) continue;
    taken.push([x, z, r]);
    tree(m, x, z, kind, s, rnd);
    if (++standing % 6 === 0) yield;
  }
  yield;
  let bushes = 0;
  for (let i = 0; i < 700 && bushes < 46; i++) {
    const [x, z] = [-52 + rnd() * 104, -46 + rnd() * 62];
    if (!clear(x, z, 0.55, false) || taken.some(([a, b, q]) => Math.hypot(a - x, b - z) < q * 0.6 + 0.4)) continue;
    bush(m, x, z, 0.8 + rnd() * 0.6, rnd, undefined, rnd() < 0.4 ? (rnd() < 0.5 ? I.straw : I.rose) : undefined);
    if (++bushes % 12 === 0) yield;
  }

  // Walls, hedges and fences.
  yield;
  const f = PLACE.field;
  run(m, [[f.x + 2.6, f.z - 6.2], [f.x + 16.6, f.z - 6.2], [f.x + 16.6, f.z + 8.2], [f.x + 3.4, f.z + 8.2]], "stone");
  run(m, [[37, -27.5], [49, -28.5], [50, -14.5], [39.5, -13.6]], "stone");
  run(m, [[34.6, -24.8], [34.8, -14.4], [39.5, -13.6]], "rail");
  run(m, [[19.8, -23.4], [29.4, -23.2], [29.2, -16.8], [19.8, -16.8]], "picket");
  run(m, [[-41, 5.6], [-41, 0.6], [-37.6, 0.4]], "hedge");
  run(m, [[-28.6, -18.8], [-28.8, -13.6]], "stone");
  run(m, [[40.4, -5.6], [44.6, -5.8], [44.6, -11.4], [39.6, -11.4]], "picket");
  run(m, [[16.9, -6.5], [16.9, -14.6], [20.9, -14.6], [20.9, -7]], "hedge");
  run(m, [[-19, 11.4], [-19, 15.8]], "stone");
  run(m, [[-12.9, -27.4], [-12.9, -21]], "stone");
  run(m, [[12.6, -26.6], [12.6, -21.6]], "hedge");
  run(m, [[30.8, 14.6], [38.6, 13.6]], "stone");
  run(m, [[-11, -38], [-8.2, -40.5], [2, -41]], "rail");

  // Things to eat, things to look at.
  yield;
  plot(m, 26.7, -20.1, 4, 5, 6, rnd, [I.green, I.sage, [0.5, 0.05, 0.8, 0], I.orange, I.teal]);
  plot(m, 18.9, -10.8, 2.8, 6.4, 7, rnd, [I.green, I.rose, [0.5, 0.05, 0.8, 0], I.straw]);
  plot(m, -39.4, 2.8, 2, 3.6, 4, rnd, [I.sage, I.green, I.red]);
  plot(m, 42.2, -8.6, 3, 3.6, 4, rnd, [I.rose, I.straw, I.sky, I.red]);
  for (const [x, z] of [[43.6, -11], [42.6, -11.05], [41.5, -11]] as const) {
    m.thing().use(I.straw, PAT.thatch).at(x, height(x, z), z).lathe([[0.32, 0.2], [0.36, 0.4], [0.28, 0.72], [0.1, 0.88], [0, 0.9]], 9).use(I.oak).box(0, 0, 0, 0.7, 0.2, 0.6).pop();
  }

  yield;
  // Washing: between the Upper Row, by the weaver's, at Capstan Cottage, behind the forge.
  washing(m, [-6, -21.4], [-3.1, -21.6], 1.95, [[I.paper, "sheet"], [I.sky, "shirt"], [I.red, "sock"], [I.red, "sock"], [I.navy, "trousers"]]);
  washing(m, [3.2, -21.8], [5.9, -21.5], 1.95, [[I.rose, "shirt"], [I.straw, "sheet"], [I.green, "trousers"], [I.paper, "shirt"]]);
  washing(m, [-28.6, 3.6], [-28.2, -0.4], 2.05, [[I.red, "sheet"], [I.ochre, "sheet"], [I.blue, "sheet"], [I.rose, "shirt"]]);
  washing(m, [-31, 1], [-30.6, 4.6], 1.9, [[I.paper, "shirt"], [I.navy, "trousers"], [I.ochre, "sock"], [I.paper, "sheet"]]);
  washing(m, [39.8, -3.2], [43.8, -3.4], 1.9, [[I.paper, "sheet"], [I.teal, "shirt"], [I.paper, "shirt"], [I.brick, "trousers"], [I.straw, "sock"], [I.straw, "sock"]]);

  // Beasts.
  for (const [x, z, t] of [[40, -24, 0.4], [42.4, -21.5, 1.9], [45.8, -24.6, -0.8], [44.2, -18.2, 2.8], [38.6, -19.4, 1], [47, -20, -1.6], [41.2, -17, 0.1]] as const) sheep(m, x, z, t, rnd);
  for (const [x, z, t, k] of [[27.8, -25.2, 0.6, I.paper], [28.6, -24.8, 2.1, I.brick], [27.2, -24.7, -1, I.ochre], [29, -25.8, -2, I.paper], [20.6, -26.6, 1.2, I.brick]] as const) hen(m, x, z, t, k);
  cat(m, -19, height(-19, 13) + 0.62, 13, 1.2, I.orange);
  cat(m, 15.2, height(15.2, 5), 4.95, 2.6, I.key);
  cat(m, -12.9, height(-12.9, -24) + 0.62, -24, -1.3, I.stoneDark);

  // Gulls that have stopped to think: on bollards, a roof or two, the end of the jetty.
  for (const [x, y, z, t] of [[-18.5, 1.75, shore(-18.5) - 0.25, 0.5], [18.5, 1.75, shore(18.5) - 0.25, -0.7], [-7.15, 1.7, 33.8, 0.2], [-24.6, height(-24, 17) + 4.86, 15.2, 1.1], [-22.9, height(-24, 17) + 4.84, 16.4, 0.4], [-8, height(-8, 16.5) + 6.72, 17.4, -0.4], [31, 1.75, shore(31) - 0.25, 0.9]] as const) {
    m.thing();
    m.line = 0.6;
    m.crease = false;
    m.at(x, y, z, t, 1.25).use(I.paper).ball(0, 0.17, 0, 0.075, 0.08, 0.17, 7, 4).ball(0, 0.29, 0.13, 0.048, 0.05, 0.055, 6, 4);
    m.use([0.35, 0.08, 0.05, 0.12]).ball(0, 0.2, -0.05, 0.082, 0.062, 0.18, 7, 3);
    m.use(I.ochre, PAT.flat).rod([0, 0.285, 0.17], [0, 0.27, 0.25], 0.016, 0.006, 3).rod([0, 0, 0], [0, 0.12, 0], 0.012, 0.012, 3);
    m.crease = true;
    m.pop();
  }

  // The pump in the square, a handcart, a signpost where the lanes part.
  m.thing();
  m.tag = [0, 0, PART.fixed, 0];
  m.line = 0.8;
  m.at(1.9, height(1.9, 5.1), 5.1, 0.5);
  m.use(I.stone).box(0, -0.1, 0, 1.5, 0.22, 1.1).box(0.1, 0.12, 0.32, 1.1, 0.34, 0.4);
  m.use(I.blue, PAT.water).face([[-0.38, 0.465, 0.46], [0.58, 0.465, 0.46], [0.58, 0.465, 0.18], [-0.38, 0.465, 0.18]]);
  m.use(I.green).lathe([[0.15, 0.12], [0.12, 0.3], [0.1, 1.15], [0.15, 1.22], [0.12, 1.42], [0, 1.55]], 8);
  m.use(I.iron, PAT.flat).rod([0, 0.95, 0], [0, 0.85, 0.34], 0.05).rod([0, 1.25, 0], [-0.48, 1.05, -0.1], 0.03).rod([-0.48, 1.05, -0.1], [-0.54, 0.72, -0.12], 0.035);
  m.pop();

  const post = (x: number, z: number, arms: readonly number[]) => {
    m.thing().use(I.paper).at(x, height(x, z), z).rod([0, 0, 0], [0, 2.1, 0], 0.06).ball(0, 2.18, 0, 0.1, 0.1, 0.1, 6, 4);
    arms.forEach((a, i) => m.at(0, 1.9 - i * 0.24, 0, a).box(0, 0, 0.45, 0.05, 0.18, 0.8).pop());
    m.pop();
  };
  post(-10.8, 7.9, [-Q, 0.2, 2.4]);
  post(20.2, -5.9, [Q, -2.3]);
  post(-15.8, -17.5, [2.7, -0.8]);

  const cart = (x: number, z: number, t: number, load: Ink) => {
    m.thing().at(x, height(x, z), z, t).use(I.blue, PAT.boards).box(0, 0.55, 0, 0.95, 0.36, 1.5, 1.1, 1.05);
    m.use(I.oak).rod([-0.36, 0.62, 0.7], [-0.36, 0.72, 1.7], 0.035).rod([0.36, 0.62, 0.7], [0.36, 0.72, 1.7], 0.035).rod([0, 0, -0.6], [0, 0.6, -0.6], 0.04);
    for (const s of [-1, 1]) {
      m.push(new Matrix4().makeTranslation(s * 0.6, 0.45, 0.1), new Matrix4().makeRotationY(Q)).use(I.red);
      for (let i = 0; i < 10; i++) { const [a, b] = [(i / 10) * 6.2832, ((i + 1) / 10) * 6.2832]; m.rod([Math.cos(a) * 0.43, Math.sin(a) * 0.43, 0], [Math.cos(b) * 0.43, Math.sin(b) * 0.43, 0], 0.04, 0.04, 4, false); if (i % 2) m.rod([0, 0, 0], [Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0], 0.022, 0.022, 3, false); }
      m.pop();
    }
    m.use(load, PAT.flat);
    m.crease = false;
    for (let i = 0; i < 10; i++) m.ball((rnd() - 0.5) * 0.75, 0.95 + rnd() * 0.12, (rnd() - 0.5) * 1.2, 0.15, 0.13, 0.15, 6, 4);
    m.crease = true;
    m.pop();
  };
  cart(8.2, -4.3, 0.95, I.orange);
  cart(33.5, -30.2, -1.8, I.straw);

  bicycle(m, 8.95, -7.6, 0.15, I.red);
  bicycle(m, -5.4, -7.2, Q - 0.1, I.green);
  bicycle(m, 23.6, 18.7, Q + 0.05, I.blue);

  yield;
  // Pots, crates, coils and floats along the quay, out of the way of feet.
  const pots = (x: number, z: number, n: number) => {
    for (let i = 0; i < n; i++) {
      m.thing().at(x + (i % 3) * 0.72, height(x, z) + Math.floor(i / 3) * 0.44, z + (Math.floor(i / 3) % 2) * 0.1, 0.1 * i).use(I.oak).box(0, 0, 0, 0.62, 0.06, 0.46);
      m.line = 0.5;
      nets.thing().use(I.pale, PAT.net);
      nets.line = 0.5;
      nets.push(m.m, new Matrix4().makeRotationZ(Q)).move(0.04, 0.3, 0).lathe([[0.22, 0], [0.22, -0.6]], 8, 1, 1, 0, Math.PI).pop().pop();
      m.use(I.oak, PAT.flat);
      for (const k of [-0.28, 0, 0.28]) for (let j = 0; j < 4; j++) { const [a, b] = [(j / 4) * Math.PI, ((j + 1) / 4) * Math.PI]; m.rod([k, 0.05 + Math.sin(a) * 0.32, Math.cos(a) * 0.22], [k, 0.05 + Math.sin(b) * 0.32, Math.cos(b) * 0.22], 0.022, 0.022, 3, false); }
      m.line = 0.8;
      m.pop();
    }
  };
  pots(-4.8, 22.6, 5);
  pots(19.4, 22.4, 6);
  pots(-26.6, 22.9, 3);
  const coil = (x: number, z: number) => { m.thing().use(I.straw, PAT.boards).at(x, height(x, z), z).lathe([[0.4, 0], [0.44, 0.06], [0.4, 0.12], [0.42, 0.18], [0.36, 0.24], [0.18, 0.24], [0.16, 0.04]], 10).pop(); };
  coil(5.9, 23); coil(-11.8, 22.9); coil(15.2, 22.8);
  for (const [x, z, t, k] of [[9.2, 22.6, 0.1, I.sky], [9.9, 22.7, -0.1, I.sky], [9.5, 22.65, 0.05, I.sky], [25.6, 22.2, 0.3, I.straw]] as const) {
    m.thing().use(I.pale, PAT.boards).at(x, height(x, z) + (x === 9.5 ? 0.36 : 0), z, t).box(0, 0, 0, 0.62, 0.34, 0.5).use(k, PAT.flat).box(0, 0.33, 0, 0.52, 0.03, 0.4).pop();
  }

  // The lookout: a flagstaff and a brazier that was once important.
  const L = PLACE.lookout;
  m.thing().at(L.x - 0.2, height(L.x, L.z - 3.8), L.z - 3.8).use(I.stone, PAT.stone).lathe([[1.1, -0.6], [0.95, 0.5], [0, 0.5]], 9);
  m.use(I.paper).rod([0, 0.4, 0], [0, 6.2, 0], 0.08, 0.05, 6).use(I.ochre, PAT.flat).ball(0, 6.25, 0, 0.12, 0.12, 0.12, 6, 4);
  m.skin = (x) => { m.tag = [0, 0, PART.cloth, Math.max(0, Math.min(60, x * 40))]; };
  m.use(I.red).sheet([0.05, 5.1, 0], [0.85, 5.15, 0], [0.85, 5.95, 0], [0.05, 6, 0]);
  m.use(I.paper).sheet([0.85, 5.15, 0], [1.6, 5.2, 0], [1.6, 5.9, 0], [0.85, 5.95, 0]);
  m.skin = null;
  m.tag = [0, 0, PART.fixed, 0];
  m.pop();
  marks(m);
  m.detail = 1;
  if (m.depth) throw new Error("a transform was left behind");
}
