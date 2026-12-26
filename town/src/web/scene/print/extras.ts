// Things that come and go: what the town builds for itself, and what turns up. Drawn with the town's own
// shader and cut afresh whenever the list changes. What moves among them has a mover, set by `act`.

import { Matrix4, Vector3 } from "three";
import { height, shore } from "../../../town/map.ts";
import type { Body, Happening, Sky, Work, WorkKind } from "../contract.ts";
import { figure, goose, type Guise } from "./figure.ts";
import { hull } from "./houses.ts";
import { I, type Ink } from "./inks.ts";
import { Mesher, PART, PAT, type V3 } from "./mesher.ts";
import { seeded } from "./noise.ts";
import { move, newWalker, ROW } from "./pose.ts";
import type { Signs } from "./signs.ts";

const Q = Math.PI / 2;
const TAU = Math.PI * 2;
const MOVER = { whale: 14, fluke: 15, spout: 16, goose: 17, balloon: 18, swing: 19 } as const;

/** Movers from here on travel, and cast no lasting shadow. */
export const MOVES = MOVER.whale;

export interface Fire { x: number; z: number; r: number }

/** What's on today, for whatever has to move, smoke, shine or play. */
export interface Acts {
  fires: Fire[];
  whale: Happening | null;
  goose: Happening | null;
  balloon: Happening | null;
  fiddler: Happening | null;
  lights: boolean;
  /** Where thick smoke comes from. */
  burning: { x: number; y: number; z: number; much: number }[];
  swing: { x: number; y: number; z: number } | null;
}

const ringed = (n: number, fn: (a: number, i: number) => void, from = 0) => { for (let i = 0; i < n; i++) fn(from + (i / n) * TAU, i); };
const fixed = (m: Mesher, w = 0) => { m.tag = [0, 0, PART.fixed, w]; };

/** Something hung on a slack line from a to b: calls back with each place along it. */
function strung(m: Mesher, a: V3, b: V3, sag: number, n: number, hang: ((p: V3, t: number, i: number) => void) | null, ink: Ink = I.key): void {
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t];
  const line = m.line;
  m.line = 0.25;
  m.use(ink, PAT.flat);
  for (let i = 0; i < 8; i++) m.rod(at(i / 8), at((i + 1) / 8), 0.016, 0.016, 3, false);
  m.line = line;
  if (hang) for (let i = 0; i < n; i++) hang(at((i + 0.5) / n), (i + 0.5) / n, i);
}

/** Bunting: little flags that lift in the wind. */
function bunting(m: Mesher, a: V3, b: V3, sag: number, n: number, inks: readonly Ink[]): void {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const [ux, uz] = [((b[0] - a[0]) / len) * 0.15, ((b[2] - a[2]) / len) * 0.15];
  strung(m, a, b, sag, n, (p, _t, i) => {
    m.use(inks[i % inks.length]!, PAT.flat);
    m.line = 0.45;
    m.skin = (_x, y) => { m.tag = [0, 0, PART.cloth, Math.max(0, Math.min(160, (p[1] - y) * 420))]; };
    const tri: V3[] = [[p[0] - ux, p[1], p[2] - uz], [p[0], p[1] - 0.36, p[2]], [p[0] + ux, p[1], p[2] + uz]];
    m.face(tri).face(tri.slice().reverse());
    m.skin = null;
    fixed(m);
    m.line = 0.8;
  });
}

function sign(m: Mesher, signs: Signs, name: keyof Signs["rect"], x: number, y: number, z: number, w: number, dark: boolean): void {
  const s = signs.rect[name];
  const h = (w * s.h) / s.w;
  m.pat = dark ? PAT.signDark : PAT.signLight;
  const crease = m.crease;
  m.crease = false;
  m.face([[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], [[s.u0, s.v0], [s.u1, s.v0], [s.u1, s.v1], [s.u0, s.v1]]);
  m.crease = crease;
}

// ---------------------------------------------------------------- works

/** How far each reaches from its middle: the stakes go here, and the scaffold just inside. */
const REACH: Record<WorkKind, number> = { bandstand: 2.7, fountain: 1.75, lamps: 1, flowerbeds: 2.1, greenhouse: 2.1, swing: 1.7, mast: 1.3, statue: 1.3 };

function stakes(m: Mesher, r: number): void {
  const corner = (i: number): V3 => { const a = i * Q + Q / 2; return [Math.sin(a) * r * 1.2, 0, Math.cos(a) * r * 1.2]; };
  for (let i = 0; i < 4; i++) {
    const [p, q] = [corner(i), corner(i + 1)];
    m.use(I.pale).rod([p[0], -0.4, p[2]], [p[0], 0.62, p[2]], 0.045, 0.035, 4);
    m.use(I.red, PAT.flat).box(p[0], 0.5, p[2], 0.1, 0.09, 0.1);
    const line = m.line;
    m.line = 0.2;
    m.use(I.paper, PAT.flat).rod([p[0], 0.46, p[2]], [q[0], 0.46, q[2]], 0.02, 0.02, 3, false);
    m.line = line;
  }
}

/** Poles, planks and a ladder up to `h`. */
function scaffold(m: Mesher, r: number, h: number): void {
  m.bit();
  m.line = 0.55;
  const corner = (i: number): V3 => { const a = i * Q + Q / 2; return [Math.sin(a) * r * 1.22, 0, Math.cos(a) * r * 1.22]; };
  const lifts = Math.max(1, Math.round(h / 1.55));
  for (let i = 0; i < 4; i++) {
    const [p, q] = [corner(i), corner(i + 1)];
    m.use(I.pale).rod([p[0], -0.4, p[2]], [p[0], h + 0.7, p[2]], 0.05, 0.05, 5);
    for (let k = 1; k <= lifts; k++) {
      const y = (k / lifts) * h;
      m.use(I.pale).rod([p[0], y, p[2]], [q[0], y, q[2]], 0.038, 0.038, 4, false);
      if (i % 2 === k % 2) m.use(I.wood, PAT.boards).box((p[0] + q[0]) / 2, y + 0.02, (p[2] + q[2]) / 2, Math.abs(q[0] - p[0]) + 0.5, 0.05, Math.abs(q[2] - p[2]) + 0.5);
    }
    if (i === 1) m.use(I.pale).rod([p[0], 0.15, p[2]], [q[0], h * 0.85, q[2]], 0.03, 0.03, 4, false);
  }
  // The ladder is always at the front.
  const [x, z, top] = [r * 0.35, r * 0.9, h + 0.3];
  m.use(I.wood, PAT.flat);
  for (const s of [-0.19, 0.19]) m.rod([x + s, 0, z + 0.7], [x + s, top, z], 0.03, 0.03, 4);
  for (let i = 1; i < top / 0.32; i++) { const t = (i * 0.32) / top; m.rod([x - 0.19, t * top, z + 0.7 * (1 - t)], [x + 0.19, t * top, z + 0.7 * (1 - t)], 0.02, 0.02, 3, false); }
  m.line = 0.8;
}

function barrow(m: Mesher, x: number, z: number, turn: number, load: Ink): void {
  m.at(x, 0, z, turn).use(I.green).box(0, 0.3, 0, 0.56, 0.26, 0.8, 1.25, 1.15).use(load, PAT.thatch).ball(0, 0.56, 0, 0.3, 0.16, 0.42, 8, 4);
  m.use(I.wood, PAT.flat);
  for (const s of [-0.24, 0.24]) m.rod([s, 0.3, 0.3], [s * 1.15, 0.5, -0.95], 0.025, 0.025, 4).rod([s, 0, -0.3], [s, 0.32, -0.3], 0.025, 0.025, 4);
  m.push(new Matrix4().makeTranslation(0, 0.19, 0.58), new Matrix4().makeRotationZ(Q)).use(I.iron).lathe([[0, -0.03], [0.19, -0.03], [0.19, 0.03], [0, 0.03]], 10).pop().pop();
}

function timber(m: Mesher, x: number, z: number, turn: number, n: number): void {
  m.at(x, 0, z, turn);
  for (let i = 0; i < n; i++) m.use(i % 2 ? I.pale : I.wood).box((i % 3) * 0.2 - 0.2, Math.floor(i / 3) * 0.13, 0, 0.18, 0.12, 1.7);
  m.pop();
}

/** Someone from the town, posed once and cast in metal. */
function cast(m: Mesher, look: Guise, how: Pick<Body, "pose" | "lantern" | "face">, scale: number): void {
  const t = new Mesher();
  t.detail = 0.8;
  figure(t, look, 0);
  const bones = new Float32Array(ROW * 4);
  const w = newWalker("cast", look, 0);
  move(w, { id: "cast", x: 0, z: 0, face: how.face, pose: how.pose, speed: 0, inside: null, talking: false, company: false, mood: 0.2, umbrella: false, lantern: how.lantern }, 0, 0.35, 0.016, scale, true, bones, 0);
  const pts: V3[] = [];
  const nor: V3[] = [];
  const here: boolean[] = [];
  const by = (b: number, x: number, y: number, z: number, o: number): V3 => {
    const k = b * 12;
    return [bones[k]! * x + bones[k + 1]! * y + bones[k + 2]! * z + bones[k + 3]! * o, bones[k + 4]! * x + bones[k + 5]! * y + bones[k + 6]! * z + bones[k + 7]! * o, bones[k + 8]! * x + bones[k + 9]! * y + bones[k + 10]! * z + bones[k + 11]! * o];
  };
  t.each((x, y, z, nx, ny, nz, tag) => {
    const mix = tag[2]! / 255;
    const [a, b] = [by(tag[0]!, x, y, z, 1), by(tag[1]!, x, y, z, 1)];
    const [c, d] = [by(tag[0]!, nx, ny, nz, 0), by(tag[1]!, nx, ny, nz, 0)];
    pts.push([a[0] + (b[0] - a[0]) * mix, a[1] + (b[1] - a[1]) * mix, a[2] + (b[2] - a[2]) * mix]);
    const n: V3 = [c[0] + (d[0] - c[0]) * mix, c[1] + (d[1] - c[1]) * mix, c[2] + (d[2] - c[2]) * mix];
    nor.push(n);
    here.push(Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) > 0.01);
  });
  // One piece at a time, so that the lines between them are kept.
  const pieces = new Map<number, number[]>();
  const c = t.corners;
  for (let i = 0; i < c.length; i += 3) {
    if (!here[c[i]!]) continue;
    const [fine, pat] = t.look(c[i]!);
    const key = fine * 100 + (pat === PAT.fire ? 1 : 0);
    let list = pieces.get(key);
    if (!list) pieces.set(key, (list = []));
    list.push(c[i]!, c[i + 1]!, c[i + 2]!);
  }
  for (const [key, list] of pieces) {
    const map = new Map<number, number>();
    const [p, n, tris]: [V3[], V3[], number[]] = [[], [], []];
    for (const i of list) { let k = map.get(i); if (k === undefined) { k = p.length; map.set(i, k); p.push(pts[i]!); n.push(nor[i]!); } tris.push(k); }
    if (key % 100) m.use(I.straw, PAT.fire); else m.use(I.teal, PAT.bronze);
    m.raw(p, n, tris);
  }
}

function lampPost(m: Mesher, x: number, z: number, up: number, lit: boolean): void {
  m.at(x, 0, z).use(I.iron).lathe([[0.19, 0], [0.17, 0.12], [0.1, 0.2], [0.085, 0.6], [0.06, 0.68], [0.045, 2.35 * up], [0.07, 2.42 * up], [0, 2.44 * up]], 9);
  if (up >= 1) {
    m.rod([-0.26, 2.12, 0], [0.26, 2.12, 0], 0.022, 0.022, 4);
    m.use(I.straw, lit ? PAT.fire : PAT.glass).drum([[0.1, 2.46], [0.17, 2.84]], 6).use(I.iron).drum([[0.23, 2.82], [0.12, 3.02], [0.05, 3.08], [0, 3.2]], 6);
    m.use(I.iron, PAT.flat);
    ringed(6, (a) => m.rod([Math.sin(a) * 0.1, 2.46, Math.cos(a) * 0.1], [Math.sin(a) * 0.17, 2.84, Math.cos(a) * 0.17], 0.014, 0.014, 3, false));
  }
  m.pop();
}

const BLOOMS: readonly Ink[] = [I.red, I.straw, I.rose, I.sky, I.orange, I.paper];

function works(m: Mesher, w: Work, acts: Acts): void {
  const d = w.done;
  const over = d >= 1;
  const r = REACH[w.kind];
  const part = (a: number, b: number) => Math.max(0, Math.min(1, (d - a) / (b - a)));
  if (d < 0.1) { stakes(m, r); m.use(I.pale, PAT.boards).box(r * 0.9, 0.7, r * 0.95, 0.72, 0.46, 0.05).use(I.wood).rod([r * 0.9, 0, r * 0.93], [r * 0.9, 0.75, r * 0.93], 0.035, 0.035, 4).use(I.paper, PAT.flat).box(r * 0.9, 0.76, r * 0.98, 0.58, 0.34, 0.02); return; }
  const small = w.kind === "lamps" || w.kind === "flowerbeds";
  if (!over && !small) {
    barrow(m, -r * 1.15, r * 1.25, 0.7, I.sand);
    timber(m, r * 1.4, r * 0.3, 0.12, 9);
  }

  switch (w.kind) {
    case "bandstand": {
      const base = part(0.1, 0.25);
      m.use(I.stone, PAT.stone).drum([[2.3, -0.8], [2.3, 0.62 * base], [0, 0.62 * base]], 8, Q / 4);
      if (base < 1) break;
      m.use(I.pale, PAT.planks).drum([[2.38, 0.62], [2.38, 0.7], [0, 0.7]], 8, Q / 4);
      m.use(I.stone).box(0, -0.4, 2.45, 1.3, 0.62, 0.55).box(0, -0.4, 2.8, 1.5, 0.42, 0.5);
      const post = part(0.25, 0.5);
      m.use(I.paper);
      ringed(8, (a) => { m.rod([Math.sin(a) * 2.02, 0.7, Math.cos(a) * 2.02], [Math.sin(a) * 2.02, 0.7 + 2.35 * post, Math.cos(a) * 2.02], 0.065, 0.055, 7); }, Q / 4);
      if (post >= 1) {
        // Ironwork between the posts, all but where you go in.
        ringed(8, (a, i) => {
          if (i === 0 || d < 0.62) return;
          const p = (t: number, y: number): V3 => { const [s0, c0, s1, c1] = [Math.sin(a - Q / 4), Math.cos(a - Q / 4), Math.sin(a + Q / 4), Math.cos(a + Q / 4)]; return [(s0 + (s1 - s0) * t) * 2.02, y, (c0 + (c1 - c0) * t) * 2.02]; };
          m.line = 0.5;
          m.use(I.teal).rod(p(0, 1.45), p(1, 1.45), 0.035, 0.035, 4, false).rod(p(0, 0.86), p(1, 0.86), 0.025, 0.025, 4, false);
          for (let k = 1; k < 6; k++) m.rod(p(k / 6, 0.86), p(k / 6, 1.45), 0.018, 0.018, 3, false);
          m.line = 0.8;
        }, 0);
        const roof = part(0.5, 0.9);
        if (roof > 0) {
          m.use(I.paper).drum([[2.3, 3.0], [2.3, 3.2], [2.0, 3.2]], 8, Q / 4);
          // Boards go on a slope at a time, red and cream by turns.
          for (let i = 0; i < Math.ceil(roof * 8); i++) {
            const [a0, a1] = [Q / 4 + (i / 8) * TAU, Q / 4 + ((i + 1) / 8) * TAU];
            const at = (a: number, q: number, y: number): V3 => [Math.sin(a) * q, y, Math.cos(a) * q];
            m.use(i % 2 ? I.red : I.cream, PAT.plain);
            for (const [q0, y0, q1, y1] of [[2.62, 3.12, 1.45, 3.72], [1.45, 3.72, 0.4, 4.72]] as const) m.face([at(a0, q0, y0), at(a1, q0, y0), at(a1, q1, y1), at(a0, q1, y1)]);
          }
          if (roof >= 1) m.use(I.teal).drum([[0.52, 4.62], [0.42, 4.95], [0.5, 5.0], [0.12, 5.4], [0.05, 5.9], [0, 5.9]], 8, Q / 4).use(I.ochre, PAT.flat).ball(0, 5.98, 0, 0.12, 0.12, 0.12, 8, 5);
        }
      }
      if (over) {
        // Four chairs, four stands, a tuba left on its bell, and flags all round.
        ringed(4, (a) => {
          const [x, z] = [Math.sin(a) * 1.15, Math.cos(a) * 1.15];
          m.at(x, 0.7, z, a + Math.PI).use(I.wood).box(0, 0.4, 0, 0.36, 0.05, 0.36, 1, 1, true).box(0, 0.45, -0.17, 0.36, 0.4, 0.04);
          for (const s of [-0.15, 0.15]) for (const t of [-0.15, 0.15]) m.rod([s, 0, t], [s, 0.4, t], 0.02, 0.02, 3, false);
          m.use(I.iron, PAT.flat).rod([0, 0, 0.55], [0, 0.95, 0.55], 0.018, 0.018, 4).use(I.paper, PAT.flat).face([[0.2, 0.92, 0.5], [-0.2, 0.92, 0.5], [-0.2, 1.2, 0.62], [0.2, 1.2, 0.62]]);
          m.pop();
        }, 0.5);
        m.use(I.ochre).at(-0.15, 0.7, 0.05).lathe([[0.32, 0], [0.18, 0.12], [0.09, 0.32], [0.08, 0.75], [0, 0.8]], 10).ball(0.12, 0.45, 0, 0.13, 0.24, 0.09, 9, 5).pop();
        ringed(8, (a) => { const p = (b: number): V3 => [Math.sin(b) * 2.32, 2.98, Math.cos(b) * 2.32]; bunting(m, p(a), p(a + TAU / 8), 0.16, 5, [I.red, I.straw, I.blue, I.paper]); }, Q / 4);
        acts.fires.push({ x: w.x, z: w.z, r: 4.6 });
        m.use(I.iron, PAT.flat).rod([0, 3.6, 0], [0, 2.7, 0], 0.015, 0.015, 3, false).use(I.straw, PAT.fire).ball(0, 2.62, 0, 0.15, 0.17, 0.15, 8, 5);
      } else scaffold(m, 2.5, 0.9 + 2.6 * part(0.15, 0.6));
      break;
    }
    case "fountain": {
      const base = part(0.1, 0.35);
      m.use(I.stone).lathe([[1.72, -0.5], [1.72, 0.12], [1.55, 0.14], [1.5, 0.14 + 0.36 * base], [1.62, 0.2 + 0.4 * base], [1.36, 0.2 + 0.4 * base], [1.32, 0.24]], 16);
      const wet = d > 0.92;
      m.use(wet ? I.blue : I.stoneDark, wet ? PAT.water : PAT.plain).lathe([[1.36, wet ? 0.45 : 0.25], [0, wet ? 0.45 : 0.25]], 16);
      const stem = part(0.35, 0.6);
      if (stem > 0) m.use(I.stone).lathe([[0.42, 0.2], [0.34, 0.5], [0.16, 0.7], [0.15, 0.7 + 0.5 * stem], [0, 0.7 + 0.5 * stem]], 11);
      const bowl = part(0.6, 0.8);
      if (bowl > 0) m.use(I.stone).lathe([[0.15, 1.18], [0.5, 1.26], [0.88, 1.46], [0.93, 1.54], [0.84, 1.54], [0.4, 1.4], [0, 1.38]], 14);
      if (bowl >= 1) {
        if (wet) m.use(I.blue, PAT.water).lathe([[0.85, 1.51], [0, 1.51]], 14);
        // Three fish standing on their chins hold the top bowl up.
        ringed(3, (a) => {
          m.at(Math.sin(a) * 0.17, 1.42, Math.cos(a) * 0.17, a).use(I.teal, PAT.bronze).ball(0, 0.13, 0.05, 0.09, 0.13, 0.12, 8, 5).rod([0, 0.18, 0.03], [0, 0.5, -0.05], 0.075, 0.035, 7, false).solid([[-0.13, 0.62, -0.04], [0.13, 0.62, -0.04], [0, 0.46, -0.05], [-0.13, 0.62, 0], [0.13, 0.62, 0], [0, 0.46, -0.02]], [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [0, 2, 5, 3]]).pop();
        });
        m.use(I.stone).lathe([[0.05, 2.0], [0.3, 2.08], [0.42, 2.2], [0.36, 2.2], [0, 2.14]], 11);
      }
      if (wet) {
        // Water: thin arcs from the top, and a curtain from the middle bowl.
        m.line = 0.35;
        const jet = (a: number, r0: number, y0: number, r1: number, y1: number, up: number, thick: number) => {
          let p: V3 = [Math.sin(a) * r0, y0, Math.cos(a) * r0];
          for (let k = 1; k <= 5; k++) { const t = k / 5; const q = r0 + (r1 - r0) * t; const n: V3 = [Math.sin(a) * q, y0 + (y1 - y0) * t * t + up * 4 * t * (1 - t), Math.cos(a) * q]; m.rod(p, n, thick, thick, 3, false); p = n; }
        };
        m.use(I.paper, PAT.flat);
        ringed(6, (a) => jet(a, 0.05, 2.24, 0.72, 1.5, 0.42, 0.022));
        m.use(I.sky, PAT.flat);
        ringed(14, (a) => jet(a, 0.92, 1.52, 1.2, 0.46, 0.06, 0.02), 0.1);
        m.line = 0.8;
      }
      if (!over) scaffold(m, 1.75, 0.8 + 1.7 * part(0.3, 0.7));
      break;
    }
    case "lamps": {
      // Five along the quay, put up one after another.
      [0, -9.5, 7.5, -17.5, 15].forEach((dx, i) => {
        const up = part(0.1 + i * 0.17, 0.26 + i * 0.17);
        const x = w.x + dx;
        const z = i === 0 ? w.z : shore(x) - 0.95;
        m.push(new Matrix4().makeTranslation(dx, height(x, z) - height(w.x, w.z), z - w.z));
        if (up > 0) lampPost(m, 0, 0, up >= 1 ? 1 : 0.3 + 0.6 * up, over);
        if (up > 0 && up < 1) { m.use(I.pale).rod([0.75, 0, 0.1], [0, 1.4, 0], 0.03, 0.03, 4).rod([-0.7, 0, 0.35], [0, 1.4, 0], 0.03, 0.03, 4).rod([-0.1, 0, -0.75], [0, 1.4, 0], 0.03, 0.03, 4); m.use(I.stoneDark).ball(0.45, 0, 0.35, 0.3, 0.16, 0.24, 7, 4); }
        else if (up === 0) m.use(I.pale).rod([0, 0, 0], [0, 0.5, 0], 0.04, 0.03, 4).use(I.red, PAT.flat).box(0, 0.4, 0, 0.09, 0.09, 0.09);
        m.pop();
        if (over) acts.fires.push({ x, z, r: 4.6 });
      });
      break;
    }
    case "flowerbeds": {
      const [dug, edged, grown] = [part(0.1, 0.3), part(0.3, 0.55), part(0.5, 1)];
      // Four quarters round a sundial, with a path you can only just get down.
      ringed(4, (a, q) => {
        m.at(Math.sin(a) * 1.28, 0, Math.cos(a) * 1.28, a);
        if (dug > q * 0.25) {
          m.use([0.14, 0.34, 0.5, 0.06], PAT.fur).box(0, -0.3, 0, 1.35, 0.42, 1.0, 0.92);
          if (edged > q * 0.25) { m.use(I.brick, PAT.brick); for (const s of [-1, 1]) m.box(0, -0.2, s * 0.56, 1.5, 0.36, 0.11).box(s * 0.7, -0.2, 0, 0.11, 0.36, 1.05); }
          if (grown > 0) {
            const tall = 0.35 + 0.65 * grown;
            for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
              const [x, z] = [-0.5 + i * 0.25, -0.36 + j * 0.24];
              const middle = i === 2 && j > 0 && j < 3;
              fixed(m, (i * 53 + j * 31 + q * 17) % 160);
              m.line = 0.35;
              const h = (middle ? 0.42 : 0.2 + 0.06 * ((i + j) % 2)) * tall;
              m.at(x, 0.12 + h, z).use(I.green, PAT.flat).rod([0, -h, 0], [0, 0, 0], 0.03, 0.02, 3, false);
              if (grown > 0.6) m.use(BLOOMS[(q + (middle ? 3 : (i + j) % 2)) % BLOOMS.length]!, PAT.bloom).ball(0, 0.03, 0, 0.115, 0.085, 0.115, 6, 3);
              m.pop();
            }
            fixed(m);
            m.line = 0.8;
          }
        }
        m.pop();
      }, Q / 2);
      if (d > 0.6) {
        m.use(I.stone).lathe([[0.34, -0.2], [0.34, 0.08], [0.2, 0.14], [0.13, 0.3], [0.13, 0.72], [0.27, 0.8], [0.3, 0.88], [0, 0.88]], 9);
        m.use(I.ochre, PAT.flat).lathe([[0.22, 0.89], [0, 0.892]], 12).solid([[-0.012, 0.89, 0.1], [0.012, 0.89, 0.1], [-0.012, 0.89, -0.1], [0.012, 0.89, -0.1], [-0.012, 1.05, -0.1], [0.012, 1.05, -0.1]], [[0, 1, 5, 4], [2, 3, 5, 4], [0, 2, 4], [1, 3, 5], [0, 1, 3, 2]]);
      }
      if (!over) { barrow(m, 2.3, 1.6, -0.6, [0.14, 0.34, 0.5, 0.06]); m.use(I.wood, PAT.flat).rod([0.35, 0, 2.3], [0.1, 1.15, 2.05], 0.02, 0.02, 4).use(I.iron).box(0.38, 0, 2.33, 0.18, 0.3, 0.05); }
      break;
    }
    case "greenhouse": {
      const [W, D] = [3.5, 2.3];
      const base = part(0.1, 0.25);
      m.use(I.brick, PAT.brick).box(0, -0.7, 0, W, 0.7 + 0.5 * base, D);
      const frame = part(0.25, 0.6);
      const glazed = part(0.6, 1);
      const [y0, y1, y2] = [0.5, 1.75, 2.75];
      if (frame > 0) {
        const bays = 5;
        m.use(I.paper, PAT.flat);
        for (let i = 0; i <= bays; i++) {
          if (i / bays > frame) break;
          const x = -W / 2 + (i / bays) * W;
          for (const s of [-1, 1]) m.rod([x, y0, (s * D) / 2], [x, y1, (s * D) / 2], 0.035, 0.035, 4).rod([x, y1, (s * D) / 2], [x, y2, 0], 0.035, 0.035, 4);
        }
        if (frame >= 1) {
          for (const s of [-1, 1]) m.rod([-W / 2, y1, (s * D) / 2], [W / 2, y1, (s * D) / 2], 0.04, 0.04, 4);
          m.rod([-W / 2, y2, 0], [W / 2, y2, 0], 0.05, 0.05, 5).ball(-W / 2, y2 + 0.1, 0, 0.08, 0.12, 0.08, 6, 4).ball(W / 2, y2 + 0.1, 0, 0.08, 0.12, 0.08, 6, 4);
          const pane: Ink = [0.42, 0, 0.06, 0.12];
          const n = Math.ceil(glazed * bays * 2);
          let k = 0;
          for (const s of [1, -1]) for (let i = 0; i < bays; i++) {
            if (k++ >= n) break;
            const [a, b] = [-W / 2 + (i / bays) * W + 0.04, -W / 2 + ((i + 1) / bays) * W - 0.04];
            const z = (s * D) / 2;
            m.use(pane, PAT.glass);
            const wall: V3[] = [[a, y0, z], [b, y0, z], [b, y1 - 0.04, z], [a, y1 - 0.04, z]];
            const roof: V3[] = [[a, y1 + 0.03, z], [b, y1 + 0.03, z], [b, y2 - 0.04, s * 0.05], [a, y2 - 0.04, s * 0.05]];
            m.face(s > 0 ? wall : wall.reverse()).face(s > 0 ? roof : roof.reverse());
          }
          if (glazed >= 1) for (const s of [1, -1]) {
            const x = (s * W) / 2;
            const end: V3[] = [[x, y0, (s * D) / 2], [x, y0, (-s * D) / 2], [x, y1, (-s * D) / 2], [x, y2, 0], [x, y1, (s * D) / 2]];
            m.use(pane, PAT.glass).face(end);
          }
        }
        if (over) {
          // The door's open, and what's inside has noticed.
          m.at(W / 2 + 0.02, 0, 0, Q).use(I.key, PAT.flat).box(0, 0.05, 0.01, 0.8, 1.75, 0.03).use(I.paper).box(-0.62, 0.05, 0.3, 0.05, 1.75, 0.72).pop();
          m.line = 0.5;
          m.use(I.green, PAT.leaves);
          for (const [x, y, z, s] of [[W / 2 + 0.12, 0.7, 0.15, 0.3], [W / 2 + 0.28, 0.42, -0.1, 0.24], [1.1, y2 - 0.02, 0.05, 0.3], [0.75, y2 + 0.1, 0, 0.2]] as const) m.ball(x, y, z, s, s * 0.7, s, 7, 4);
          for (let i = 0; i < 6; i++) {
            const [x, z] = [-1.45 + i * 0.46, D / 2 + 0.32];
            m.at(x, 0, z).use(I.tile).lathe([[0.09, 0], [0.14, 0.22], [0.155, 0.22], [0.15, 0.27], [0, 0.25]], 8).use(i % 2 ? I.red : I.orange, i % 2 ? PAT.flat : PAT.bloom).ball(0, 0.42, 0, 0.12, 0.12, 0.12, 6, 4).use(I.green, PAT.flat).ball(0, 0.31, 0, 0.13, 0.07, 0.13, 6, 3).pop();
          }
          m.line = 0.8;
        }
      }
      if (!over) scaffold(m, 2.0, 0.9 + 1.9 * part(0.2, 0.6));
      break;
    }
    case "swing": {
      // Tall enough that a person has to mean it.
      const up = part(0.1, 0.5);
      const top = 4.1;
      m.use(I.wood);
      for (const s of [-1, 1]) for (const t of [-1, 1]) m.rod([s * 1.5, -0.3, t * 0.95], [s * 1.28, -0.3 + (top + 0.3) * up, t * (0.95 - 0.87 * up)], 0.085, 0.07, 6);
      if (up >= 1) {
        m.rod([-1.62, top, 0], [1.62, top, 0], 0.1, 0.1, 7);
        for (const s of [-1, 1]) m.rod([s * 1.42, 1.5, -0.6], [s * 1.42, 1.5, 0.6], 0.05, 0.05, 5);
        if (d > 0.7) {
          acts.swing = { x: w.x, y: height(w.x, w.z) + top, z: w.z };
          m.tag = [MOVER.swing, 0, PART.fixed, 0];
          m.use(I.straw, PAT.flat);
          for (const s of [-1, 1]) m.rod([s * 0.36, top, 0], [s * 0.36, 0.72, 0], 0.024, 0.024, 4);
          m.use(over ? I.red : I.pale).box(0, 0.68, 0, 0.95, 0.06, 0.34, 1, 1, true);
          fixed(m);
        }
      }
      if (over) {
        // Worn earth under it already, and daisies where nobody's feet go.
        m.use([0.1, 0.22, 0.42, 0], PAT.flat).ball(0, -0.02, 0, 0.8, 0.045, 0.5, 10, 3);
        m.line = 0.3;
        ringed(14, (a, i) => { fixed(m, (i * 37) % 200); m.use(i % 3 ? I.paper : I.straw, PAT.bloom).ball(Math.sin(a) * (1.7 + 0.35 * (i % 3)), 0.1, Math.cos(a) * (1.5 + 0.3 * (i % 2)), 0.07, 0.05, 0.07, 5, 3); });
        fixed(m);
        m.line = 0.8;
      } else if (d > 0.5) scaffold(m, 1.75, 2.6);
      break;
    }
    case "mast": {
      // A signal mast, rigged like a ship's: storm cones, a yard for flags, a top to stand in.
      const base = part(0.1, 0.25);
      m.use(I.stone, PAT.stone).drum([[1.15, -0.7], [1.05, 0.55 * base], [0, 0.55 * base]], 8);
      const up = part(0.25, 0.6);
      if (up > 0) m.use(I.paper).rod([0, 0.5, 0], [0, 0.5 + 6.2 * up, 0], 0.17, 0.13, 8).use(I.iron, PAT.flat).lathe([[0.2, 0.9], [0.2, 1.0]], 8);
      if (up >= 1) {
        const high = part(0.6, 0.85);
        m.use(I.wood, PAT.planks).drum([[0.2, 6.2], [0.62, 6.42], [0.62, 6.5], [0, 6.5]], 8);
        if (high > 0) m.use(I.wood).rod([0.16, 5.7, 0], [0.16, 6.3 + 4.6 * high, 0], 0.09, 0.05, 6);
        if (d > 0.7) m.use(I.wood).rod([-2.1, 8.1, 0], [2.1, 8.1, 0], 0.045, 0.045, 5);
        if (d > 0.8) {
          m.line = 0.4;
          m.use(I.key, PAT.flat);
          for (const s of [-1, 1]) {
            const foot = (k: number): V3 => [s * 1.35, 0.35, -0.75 + k * 0.5];
            for (let k = 0; k < 4; k++) m.rod(foot(k), [s * 0.42, 6.42, -0.12 + k * 0.08], 0.016, 0.016, 3, false);
            for (let i = 1; i < 11; i++) { const t = i / 11.5; const p = (k: number): V3 => { const f = foot(k); return [f[0] + (s * 0.42 - f[0]) * t, 0.35 + 6.07 * t, f[2] + (-0.12 + k * 0.08 - f[2]) * t]; }; m.rod(p(0), p(3), 0.012, 0.012, 3, false); }
            m.rod([s * 2.05, 8.1, 0], [0.16, 9.6, 0], 0.012, 0.012, 3, false);
          }
          m.line = 0.8;
        }
      }
      if (over) {
        // It says, for those who can read it: GO HOME, TEA.
        const flag = (x: number, y: number, a: Ink, b: Ink, how: number) => {
          m.line = 0.5;
          m.skin = (vx) => { m.tag = [0, 0, PART.cloth, Math.max(0, Math.min(70, (vx - x) * 60))]; };
          const quad = (x0: number, yy0: number, x1: number, yy1: number, ink: Ink) => m.use(ink, PAT.flat).sheet([x + x0, y + yy0, 0], [x + x1, y + yy0, 0], [x + x1, y + yy1, 0], [x + x0, y + yy1, 0]);
          if (how === 0) { quad(0, 0, 0.35, 0.5, a); quad(0.35, 0, 0.7, 0.5, b); } else if (how === 1) { quad(0, 0.25, 0.7, 0.5, a); quad(0, 0, 0.7, 0.25, b); } else { quad(0, 0, 0.23, 0.5, a); quad(0.23, 0, 0.46, 0.5, b); quad(0.46, 0, 0.7, 0.5, a); }
          m.skin = null;
          fixed(m);
          m.line = 0.8;
        };
        m.use(I.key, PAT.flat).rod([-1.75, 8.1, 0], [-1.75, 5.6, 0], 0.01, 0.01, 3, false).rod([1.3, 8.1, 0], [1.3, 5.6, 0], 0.01, 0.01, 3, false);
        [[I.red, I.straw, 0], [I.blue, I.paper, 1], [I.paper, I.red, 2], [I.straw, I.blue, 1]].forEach(([a, b, how], i) => flag(-1.75, 7.45 - i * 0.58, a as Ink, b as Ink, how as number));
        [[I.blue, I.straw, 2], [I.paper, I.navy, 0], [I.red, I.paper, 1]].forEach(([a, b, how], i) => flag(1.3, 7.45 - i * 0.58, a as Ink, b as Ink, how as number));
        m.use(I.key).at(0.16, 9.2, 0.35).lathe([[0, -0.4], [0.28, 0.2], [0, 0.22]], 9).pop();
        flag(0.2, 10.2, I.red, I.paper, 0);
        m.use(I.ochre, PAT.flat).ball(0.16, 10.95, 0, 0.11, 0.11, 0.11, 7, 4);
      } else scaffold(m, 1.25, 1 + 5 * up);
      break;
    }
    case "statue": {
      const base = part(0.1, 0.4);
      m.use(I.stone).box(0, -0.5, 0, 2.3, 0.72, 2.3).box(0, 0.22, 0, 1.75, 0.2, 1.75);
      m.use(I.stone, PAT.stone).box(0, 0.42, 0, 1.2, 0.05 + 1.15 * base, 1.2, 0.92);
      if (base < 1) { scaffold(m, 1.2, 1.4); break; }
      m.use(I.stone).box(0, 1.6, 0, 1.34, 0.16, 1.34);
      if (d > 0.45 && !over) {
        // Under a dust sheet until the day, which fools nobody.
        m.use(I.lime).lathe([[0.7, 1.76], [0.6, 1.9], [0.46, 2.6], [0.42, 3.2], [0.36, 3.5], [0.3, 3.75], [0.17, 3.95], [0, 4.0]], 11, 1, 0.92).rod([-0.36, 3.2, 0.1], [-0.55, 4.25, 0.2], 0.22, 0.12, 7);
        m.use(I.oak, PAT.flat).lathe([[0.455, 2.72], [0.47, 2.76], [0.45, 2.8]], 11, 1, 0.92);
      }
      if (over) {
        m.push(new Matrix4().makeTranslation(0, 1.76, 0));
        cast(m, KEEPER, { pose: "wave", lantern: true, face: 0.12 }, 1.34);
        m.pop();
        m.use(I.ochre).box(0, 0.8, 0.585, 0.62, 0.42, 0.05);
        m.use(I.key, PAT.flat);
        m.line = 0.2;
        for (let i = 0; i < 3; i++) m.box(0, 0.9 + i * 0.1, 0.612, 0.44 - (i === 0 ? 0.16 : 0), 0.03, 0.01);
        m.line = 0.8;
        // Somebody leaves flowers. Nobody says who.
        m.line = 0.4;
        m.use(I.red, PAT.flat).ball(0.35, 0.5, 0.78, 0.07, 0.07, 0.07, 6, 4).ball(0.46, 0.5, 0.74, 0.06, 0.06, 0.06, 6, 4).use(I.paper, PAT.flat).rod([0.4, 0.44, 0.78], [0.62, 0.44, 0.95], 0.07, 0.02, 5);
        m.line = 0.8;
        acts.fires.push({ x: w.x, z: w.z + 0.6, r: 3 });
      } else if (d <= 0.92) scaffold(m, 1.3, 3.2);
      break;
    }
  }
}

/** Nobody in particular: whoever kept the light before there was a tower to keep it in. */
const KEEPER: Guise = { height: 1.05, girth: 1, skin: "#80a090", hair: "bun", hairColor: "#80a090", hat: "headscarf", hatColor: "#80a090", top: "#80a090", bottom: "#80a090", skirt: true, over: "shawl", overColor: "#80a090" };

// ---------------------------------------------------------------- happenings

/** The whale is bent round the rim of a wheel whose hub is under the sea: turn the wheel and she goes by. */
const WHEEL = 9.6;
const HUB = -9.35;
const LONG = 1.42;
const HIDE: Ink = [0.95, 0.2, 0, 0.24];

function whale(m: Mesher): void {
  // Blunt at the front, deepest a third of the way back, a wrist at the tail.
  const girth = (u: number) => 2.05 * (u < 0.32 ? 0.66 + 0.34 * Math.sin((u / 0.32) * Q) : Math.cos(((u - 0.32) / 0.68) * Q * 0.94) ** 0.95) + 0.12;
  const spine = (u: number) => -u * LONG;
  /** A point on her skin: u from nose to tail, s round her from the top. */
  const at = (u: number, s: number, out = 1): V3 => {
    const a = spine(u);
    const r = girth(u) * out;
    const [side, up] = [Math.sin(s) * r * 0.98, Math.cos(s) * r * (Math.cos(s) > 0 ? 0.86 : 0.8)];
    const q = WHEEL + up;
    return [side, Math.cos(a) * q, Math.sin(a) * q];
  };
  const skin = (s0: number, s1: number, n: number, ink: Ink, pat: number, out = 1) => {
    const rows = 14;
    const [pts, nor, tris]: [V3[], V3[], number[]] = [[], [], []];
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= n; k++) {
      const u = i / rows;
      const s = s0 + ((s1 - s0) * k) / n;
      const p = at(u, s, out);
      const a = spine(u);
      const c: V3 = [0, Math.cos(a) * WHEEL, Math.sin(a) * WHEEL];
      pts.push(p);
      nor.push([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
      if (i < rows && k < n) { const b = i * (n + 1) + k; tris.push(b, b + 1, b + n + 1, b + 1, b + n + 2, b + n + 1); }
    }
    m.use(ink, pat).raw(pts, nor, tris);
  };
  m.thing();
  m.crease = false;
  m.line = 0.9;
  m.tag = [MOVER.whale, 0, PART.fixed, 0];
  skin(-1.95, 1.95, 12, HIDE, PAT.hide);
  const whole = m.fine;
  skin(1.95, TAU - 1.95, 7, I.lime, PAT.boards);
  // Her forehead closes it off.
  const brow = girth(0);
  m.use(HIDE, PAT.hide).fine = whole;
  {
    // Half an egg, cut in the same direction as the rest of her.
    const [pts, nor, tris]: [V3[], V3[], number[]] = [[], [], []];
    const [n, rows] = [16, 5];
    for (let i = 0; i <= rows; i++) for (let k = 0; k <= n; k++) {
      const b = (i / rows) * Q;
      const s = (k / n) * TAU;
      const d: V3 = [Math.sin(s) * Math.cos(b), Math.cos(s) * Math.cos(b), Math.sin(b)];
      pts.push([d[0] * brow * 0.98, WHEEL + d[1] * brow * (d[1] > 0 ? 0.86 : 0.8), d[2] * brow * 1.05]);
      nor.push(d);
      if (i < rows && k < n) { const c = i * (n + 1) + k; tris.push(c, c + n + 1, c + 1, c + 1, c + n + 1, c + n + 2); }
    }
    m.raw(pts, nor, tris);
  }
  // The long line of the mouth, an eye that has seen worse, knuckles down the back.
  m.use(I.key, PAT.flat);
  m.line = 0.3;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) m.use(I.key, PAT.flat).rod(at(0.004 + i * 0.034, s * (1.62 - 0.04 * i + (i > 5 ? 0.12 : 0)), 1.005), at(0.004 + (i + 1) * 0.034, s * (1.62 - 0.04 * (i + 1) + (i > 4 ? 0.12 : 0)), 1.005), 0.035, 0.035, 4, false);
    const e = at(0.235, s * 1.27, 1.0);
    m.use(I.paper, PAT.flat).ball(e[0], e[1], e[2], 0.06, 0.15, 0.18, 9, 5).use(I.key, PAT.flat).ball(e[0] + s * 0.04, e[1], e[2], 0.05, 0.1, 0.11, 8, 5);
  }
  m.line = 0.6;
  const rnd = seeded(31);
  for (let i = 0; i < 16; i++) { const p = at(0.02 + rnd() * 0.17, (rnd() - 0.5) * 2.2, 1.01); m.use(I.stone, PAT.flat).ball(p[0], p[1], p[2], 0.06 + rnd() * 0.05, 0.06, 0.06 + rnd() * 0.05, 6, 3); }
  for (let i = 0; i < 6; i++) { const p = at(0.6 + i * 0.055, 0, 1.0); m.use(HIDE, PAT.hide).ball(p[0], p[1], p[2], 0.09, 0.13 - i * 0.012, 0.2, 7, 4); }
  const back = at(0.6, 0, 1);
  m.use(HIDE, PAT.hide).raw([[back[0] - 0.07, back[1] - 0.1, back[2] + 0.45], [back[0] + 0.07, back[1] - 0.1, back[2] + 0.45], [back[0], back[1] + 0.42, back[2] - 0.35], [back[0], back[1] - 0.2, back[2] - 0.5]], [[-1, 0.2, 0], [1, 0.2, 0], [0, 1, 0], [0, 0, -1]], [0, 1, 2, 1, 3, 2, 3, 0, 2]);
  // Flippers, long and white underneath.
  for (const s of [-1, 1]) {
    const p = at(0.3, s * 1.85, 0.96);
    const tip: V3 = [p[0] + s * 2.4, p[1] - 0.5, p[2] - 1.9];
    const mid: V3 = [p[0] + s * 1.45, p[1] + 0.05, p[2] - 0.45];
    m.use(I.lime);
    const pts: V3[] = [[p[0], p[1], p[2] + 0.4], [p[0], p[1], p[2] - 0.45], tip, mid];
    m.sheet(pts[0]!, pts[3]!, pts[2]!, pts[1]!);
  }
  // The flukes have a joint of their own, for the last wave.
  m.tag = [MOVER.fluke, 0, PART.fixed, 0];
  m.line = 0.9;
  for (const s of [-1, 1]) {
    const f: V3[] = [[0, 0.08, 0.35], [s * 0.9, 0.13, 0.05], [s * 1.95, 0.08, -0.45], [s * 2.7, 0, -1.4], [s * 1.5, 0.05, -1.1], [0, 0.06, -0.75]];
    m.use(HIDE, PAT.hide).face(s > 0 ? f : f.slice().reverse());
    m.use(I.lime, PAT.flat).face((s > 0 ? f.slice().reverse() : f).map(([x, y, z]) => [x, y - 0.07, z] as V3));
  }
  // The spout: a tree of white water, let up and down by its mover.
  m.thing();
  m.tag = [MOVER.spout, 0, PART.fixed, 0];
  m.line = 0.55;
  m.use(I.paper, PAT.flat);
  for (const [a, b, r] of [[0, 0, 0.2], [0.5, 0.12, 0.13], [2.6, 0.12, 0.13], [4.6, 0.1, 0.12]] as const) m.rod([0, -0.1, 0], [Math.sin(a) * b, 2.1, Math.cos(a) * b], 0.08, r, 7);
  ringed(9, (a, i) => { const r = 0.5 + 0.28 * (i % 2); m.ball(Math.sin(a) * r, 2.35 + 0.34 * (i % 3), Math.cos(a) * r, 0.24 + 0.05 * (i % 2), 0.22, 0.24, 7, 4); });
  m.ball(0, 2.75, 0, 0.4, 0.32, 0.4, 9, 5);
  ringed(8, (a, i) => m.ball(Math.sin(a) * (0.95 + 0.2 * (i % 2)), 1.7 + 0.25 * (i % 3), Math.cos(a) * (0.95 + 0.2 * (i % 2)), 0.06, 0.1, 0.06, 5, 3));
  m.crease = true;
  fixed(m);
}

function happens(m: Mesher, h: Happening, acts: Acts, signs: Signs, flues: readonly { x: number; y: number; z: number }[]): void {
  const rnd = seeded(Math.round(h.x * 7 + h.z * 13) + 99);
  switch (h.kind) {
    case "whale": acts.whale = h; whale(m); break;
    case "lights": acts.lights = true; break;
    case "goose":
      acts.goose = h;
      m.tag = [MOVER.goose, 0, PART.fixed, 0];
      m.line = 0.9;
      m.crease = false;
      m.at(0, 0, 0, 0, 1.35);
      goose(m);
      // Somebody's washing, taken in passing.
      m.use(I.red).ball(0, 0.62, 0.42, 0.1, 0.05, 0.05, 6, 4).solid([[-0.09, 0.6, 0.42], [0.09, 0.6, 0.42], [0.03, 0.2, 0.47], [-0.06, 0.24, 0.47], [-0.09, 0.6, 0.45], [0.09, 0.6, 0.45], [0.03, 0.2, 0.49], [-0.06, 0.24, 0.49]], [[4, 5, 6, 7], [0, 1, 2, 3], [0, 3, 7, 4], [1, 2, 6, 5]]);
      m.pop();
      m.crease = true;
      break;
    case "balloon": {
      acts.balloon = h;
      m.at(0, 0, 0, 0.35).use(I.pale, PAT.check).box(0, 0.05, 0, 1.25, 0.95, 1.25, 1.08).use(I.oak, PAT.flat);
      m.rod([-0.66, 1.02, 0.66], [0.66, 1.02, 0.66], 0.07, 0.07, 6).rod([0.66, 1.02, 0.66], [0.66, 1.02, -0.66], 0.07, 0.07, 6).rod([0.66, 1.02, -0.66], [-0.66, 1.02, -0.66], 0.07, 0.07, 6).rod([-0.66, 1.02, -0.66], [-0.66, 1.02, 0.66], 0.07, 0.07, 6);
      m.use(I.key, PAT.flat).face([[-0.6, 0.96, 0.6], [0.6, 0.96, 0.6], [0.6, 0.96, -0.6], [-0.6, 0.96, -0.6]]);
      for (const [x, z] of [[-0.4, 0.72], [0.15, 0.74], [0.74, 0.3], [0.74, -0.3]] as const) m.use(I.sand).at(x, 0.42, z, 0, 0.62).lathe([[0.16, 0], [0.24, 0.1], [0.22, 0.4], [0.08, 0.52], [0, 0.52]], 7).pop();
      // Nobody in it. A bowler hung on the corner, a cup on the ground, still upright.
      m.use(I.navy).at(0.66, 1.08, 0.66, 0.4).lathe([[0.24, 0], [0.25, 0.02], [0.155, 0.03], [0.15, 0.12], [0.08, 0.17], [0, 0.18]], 11).pop();
      m.use(I.paper).at(1.25, 0, 0.95).lathe([[0.13, 0], [0.14, 0.02], [0.05, 0.02], [0.075, 0.12], [0, 0.11]], 9).pop();
      m.pop();
      // An anchor in the turf and a rope that isn't doing much.
      m.use(I.iron).rod([2.7, 0.05, 1.7], [2.3, 0.5, 1.45], 0.04, 0.04, 5).rod([2.5, 0.0, 2.0], [2.85, 0.12, 1.45], 0.05, 0.03, 5);
      strung(m, [0.7, 1.0, 0.5], [2.3, 0.5, 1.45], 0.35, 0, null, I.straw);
      m.tag = [MOVER.balloon, 0, PART.fixed, 0];
      m.crease = false;
      const gores = 12;
      const tall: [number, number][] = [[0.55, 3.0], [1.15, 3.7], [2.05, 4.8], [2.7, 6.0], [2.95, 7.2], [2.75, 8.3], [2.1, 9.3], [1.1, 10.0], [0, 10.25]];
      // Not as full as it was: it leans, and one side has gone soft.
      m.push(new Matrix4().set(1, 0.16, 0, -0.5, 0, 1, 0, 0, 0, 0.05, 1, -0.15, 0, 0, 0, 1));
      for (let i = 0; i < gores; i++) {
        const soft = i === 3 || i === 4 ? 0.86 : 1;
        m.use(i % 3 === 0 ? I.red : i % 3 === 1 ? I.straw : I.paper);
        m.lathe(tall.map(([r, y]) => [r * soft, y] as const), 2, 1, 1, (i / gores) * TAU, ((i + 1) / gores) * TAU);
      }
      m.use(I.blue).lathe([[2.93, 6.75], [2.99, 6.8], [2.99, 7.55], [2.9, 7.6]], 24);
      m.use(I.ochre, PAT.flat);
      ringed(12, (a) => m.ball(Math.sin(a) * 2.99, 7.17, Math.cos(a) * 2.99, 0.17, 0.2, 0.06, 6, 4), TAU / 24);
      m.use(I.oak, PAT.flat).lathe([[0.6, 2.96], [0.62, 3.04], [0.56, 3.06]], 12);
      m.pop();
      m.use(I.key, PAT.flat);
      m.line = 0.3;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.35; const c = Math.floor(i / 2) * Q + Q / 2 + 0.35; m.rod([Math.sin(c) * 0.93, 1.05, Math.cos(c) * 0.93], [Math.sin(a) * 0.58, 3.0, Math.cos(a) * 0.58], 0.014, 0.014, 3, false); }
      m.line = 0.8;
      m.crease = true;
      fixed(m);
      break;
    }
    case "fire": {
      // On whichever chimney is nearest, if one's near enough to be meant.
      let y = 0.3;
      let near = 4.5;
      let [fx, fz] = [0, 0];
      for (const f of flues) { const d = Math.hypot(f.x - h.x, f.z - h.z); if (d < near) { near = d; y = f.y - 0.15 - height(h.x, h.z); fx = f.x - h.x; fz = f.z - h.z; } }
      m.move(fx, y, fz);
      m.line = 0.6;
      m.tag = [0, 0, PART.sway, 40];
      ringed(3, (a, i) => m.at(Math.sin(a) * 0.17, 0, Math.cos(a) * 0.17).use([I.straw, I.orange, I.red][i]!, PAT.fire).lathe([[0.1, -0.1], [0.3, 0.25], [0.22, 0.75 + 0.2 * i], [0, 1.35 + 0.35 * i]], 7).pop());
      ringed(5, (a, i) => m.use(I.straw, PAT.fire).ball(Math.sin(a) * (0.5 + 0.12 * i), 1.0 + 0.45 * i, Math.cos(a) * 0.5, 0.06, 0.08, 0.06, 5, 3));
      m.line = 0.8;
      fixed(m);
      m.pop();
      acts.fires.push({ x: h.x + fx, z: h.z + fz, r: 6 });
      const top = height(h.x, h.z) + y;
      for (const k of [0, 1]) acts.burning.push({ x: h.x + fx + k * 0.25, y: top + 0.9 + k * 0.5, z: h.z + fz, much: 1.95 });
      break;
    }
    case "marrow": {
      // On a farm cart, because it was that or knock a wall down.
      m.use(I.blue, PAT.boards).box(0, 0.62, 0, 3.4, 0.14, 1.25).use(I.red);
      for (const s of [-1, 1]) for (const x of [-1.05, 1.05]) {
        m.push(new Matrix4().makeTranslation(x, 0.46, s * 0.74));
        ringed(10, (a, i) => { const p = (b: number): V3 => [Math.cos(b) * 0.44, Math.sin(b) * 0.44, 0]; m.rod(p(a), p(a + TAU / 10), 0.045, 0.045, 4, false); if (i % 2) m.rod([0, 0, 0], p(a), 0.024, 0.024, 3, false); });
        m.pop();
      }
      m.use(I.straw, PAT.thatch).box(0, 0.76, 0, 3.0, 0.16, 1.1, 0.9);
      m.push(new Matrix4().makeTranslation(0, 1.52, 0), new Matrix4().makeRotationZ(Q + 0.04));
      const gores = 14;
      m.crease = false;
      for (let i = 0; i < gores; i++) m.use(i % 2 ? [0.78, 0, 0.8, 0.06] : [0.3, 0, 0.78, 0], PAT.plain).lathe([[0, -1.85], [0.38, -1.78], [0.68, -1.4], [0.79, -0.6], [0.8, 0.3], [0.72, 1.1], [0.46, 1.62], [0.16, 1.8]], 2, 1, 1, (i / gores) * TAU, ((i + 1) / gores) * TAU);
      m.use(I.green).rod([0, 1.75, 0], [0.1, 2.12, 0.05], 0.13, 0.09, 6);
      m.crease = true;
      m.pop();
      // First prize, awarded by the only judge who could see over it. And a ladder, for looking.
      m.at(0.35, 1.72, 0.79).use(I.red, PAT.flat).ball(0, 0, 0.02, 0.24, 0.24, 0.05, 12, 4).use(I.straw, PAT.flat).ball(0, 0, 0.05, 0.12, 0.12, 0.04, 9, 4);
      for (const s of [-1, 1]) m.use(I.red, PAT.flat).solid([[s * 0.04 - 0.06, -0.15, 0], [s * 0.04 + 0.06, -0.15, 0], [s * 0.16 + 0.07, -0.62, 0.02], [s * 0.16 - 0.07, -0.62, 0.02], [s * 0.04 - 0.06, -0.15, 0.02], [s * 0.04 + 0.06, -0.15, 0.02], [s * 0.16 + 0.07, -0.62, 0.04], [s * 0.16 - 0.07, -0.62, 0.04]], [[4, 5, 6, 7], [0, 1, 2, 3]]);
      m.pop();
      m.use(I.pale);
      for (const s of [-0.2, 0.2]) m.rod([-1.1 + s, 0, 1.7], [-1.1 + s, 1.9, 0.82], 0.03, 0.03, 4);
      for (let i = 1; i < 6; i++) m.rod([-1.3, i * 0.32, 1.7 - i * 0.148], [-0.9, i * 0.32, 1.7 - i * 0.148], 0.022, 0.022, 3, false);
      m.use(I.pale, PAT.boards).box(1.45, 0.55, 1.35, 0.95, 0.5, 0.05).use(I.wood).rod([1.45, 0, 1.33], [1.45, 0.6, 1.33], 0.035, 0.035, 4).use(I.pale);
      sign(m, signs, "marrow", 1.45, 0.7, 1.377, 0.8, true);
      break;
    }
    case "fiddler":
      acts.fiddler = h;
      // The case, open for business.
      m.at(-0.15, 0, 0.95, 0.25).use(I.key).box(0, 0, 0, 0.86, 0.13, 0.34).use(I.red, PAT.flat).box(0, 0.09, 0, 0.76, 0.05, 0.25).use(I.key).box(0, 0.12, -0.18, 0.86, 0.32, 0.05).use(I.red, PAT.flat).box(0, 0.15, -0.15, 0.74, 0.24, 0.02);
      m.use(I.ochre, PAT.flat);
      for (let i = 0; i < 9; i++) m.at((rnd() - 0.5) * 0.6, 0.145, (rnd() - 0.5) * 0.18).lathe([[0.034, 0], [0.034, 0.012], [0, 0.012]], 7).pop();
      m.pop();
      m.use(I.rust).at(0.95, 0, -0.2, 0.3).box(0, 0, 0, 0.5, 0.34, 0.3).use(I.straw, PAT.flat).box(0, 0.02, 0.155, 0.06, 0.32, 0.01).pop();
      acts.fires.push({ x: h.x, z: h.z + 0.8, r: 3 });
      m.use(I.iron).at(0.85, 0, 0.5).lathe([[0.1, 0], [0.1, 0.03], [0.07, 0.03]], 7).use(I.straw, PAT.fire).lathe([[0.07, 0.03], [0.085, 0.14], [0.05, 0.24], [0, 0.24]], 7).use(I.iron).lathe([[0.09, 0.22], [0, 0.32]], 7).pop();
      break;
    case "purse": {
      // Dropped, and burst at the neck: bigger than life, as coins are to whoever finds them.
      m.tilt(0, 0.02, 0, 0.35, 0.4, 0.2);
      m.use(I.red, PAT.flat).ball(0, 0.16, 0, 0.27, 0.19, 0.23, 9, 5).use(I.oak).lathe([[0.1, 0.3], [0.075, 0.36], [0.15, 0.46], [0.1, 0.45]], 9);
      m.pop();
      m.line = 0.5;
      m.use(I.straw, PAT.flat);
      for (const [x, z, t] of [[0.42, 0.22, 0.05], [0.58, 0.02, 0.1], [0.36, 0.44, -0.1], [0.72, 0.3, 0.02], [0.16, 0.42, 0.12], [-0.34, 0.3, -0.05]] as const) m.tilt(x, 0.03, z, t, 0, t).lathe([[0.085, 0], [0.085, 0.03], [0, 0.03]], 9).pop();
      m.line = 0.8;
      break;
    }
    case "crate": {
      // Half in the sand, half open, wholly unexplained.
      m.tilt(0, 0.1, 0, 0.16, 0.5, -0.22);
      m.use(I.pale, PAT.boards).box(0, -0.35, 0, 1.75, 1.25, 1.2).use(I.wood);
      for (const s of [-1, 1]) m.box(s * 0.8, -0.35, 0.61, 0.16, 1.25, 0.05).box(s * 0.8, -0.35, -0.61, 0.16, 1.25, 0.05);
      m.box(0, 0.72, 0.61, 1.45, 0.16, 0.05).box(0, -0.2, 0.61, 1.45, 0.14, 0.05);
      m.use(I.pale, PAT.flat);
      // It is the other way up.
      m.push(new Matrix4().makeTranslation(0, 0.42, 0.615), new Matrix4().makeRotationZ(Math.PI));
      sign(m, signs, "up", 0, -0.1, 0, 1.15, true);
      m.pop();
      m.tilt(0.62, 0.92, -0.1, 0, 0, -0.85).use(I.pale, PAT.boards).box(0.55, 0, 0, 1.75, 0.07, 1.24).pop();
      m.use(I.straw, PAT.thatch).ball(-0.15, 0.9, 0, 0.62, 0.17, 0.46, 9, 4);
      for (const [x, z, t, ink] of [[-0.45, 0.12, -0.3, I.green], [-0.18, 0.2, 0.1, I.green], [0.12, 0.05, 0.3, I.green]] as const) m.tilt(x, 0.9, z, 0.1, 0, t).use(ink).lathe([[0.09, -0.1], [0.09, 0.22], [0.035, 0.32], [0.035, 0.46], [0, 0.46]], 8).use(I.red, PAT.flat).lathe([[0.04, 0.43], [0.04, 0.5], [0, 0.5]], 6).pop();
      // One boot. Left.
      m.tilt(-0.3, 0.95, -0.25, 0, 0.6, 0.35).use(I.oak).ball(0, 0.05, 0.12, 0.085, 0.07, 0.17, 8, 4).rod([0, 0.04, 0], [0, 0.4, -0.03], 0.085, 0.1, 8).pop();
      m.pop();
      m.use(I.teal, PAT.flat);
      m.line = 0.4;
      for (let i = 0; i < 6; i++) { let p: V3 = [-0.9 + rnd() * 0.5, 0.55 - i * 0.06, 0.62 + rnd() * 0.2]; for (let k = 0; k < 4; k++) { const q: V3 = [p[0] - 0.1 + rnd() * 0.24, Math.max(0.03, p[1] - 0.2), p[2] + 0.12 + rnd() * 0.12]; m.rod(p, q, 0.035, 0.025, 4, false); p = q; } }
      m.line = 0.8;
      strung(m, [0.7, 0.35, 0.7], [2.3, 0.05, 1.4], 0.2, 0, null, I.straw);
      break;
    }
    case "stall": {
      m.use(I.wood, PAT.planks).box(0, 0, 0, 2.5, 0.8, 0.95).use(I.pale).box(0, 0.8, 0, 2.75, 0.07, 1.2);
      m.use(I.wood);
      for (const x of [-1.28, 1.28]) for (const z of [-0.6, 0.6]) m.rod([x, 0, z], [x, z > 0 ? 2.1 : 2.5, z], 0.045, 0.045, 5);
      m.use(I.red, PAT.stripes);
      m.sheet([-1.55, 2.0, 0.98], [1.55, 2.0, 0.98], [1.55, 2.56, -0.8], [-1.55, 2.56, -0.8]);
      m.sheet([-1.55, 1.74, 0.99], [1.55, 1.74, 0.99], [1.55, 2.01, 0.99], [-1.55, 2.01, 0.99]);
      m.crease = false;
      m.line = 0.6;
      const heaps: readonly Ink[] = [I.red, I.orange, I.green, I.straw];
      heaps.forEach((ink, k) => { for (let i = 0; i < 6; i++) m.use(ink, PAT.flat).ball(-1.0 + k * 0.52 + (i % 3) * 0.15 - (i > 4 ? 0.02 : 0), 0.96 + (i > 4 ? 0.12 : 0), 0.24 + Math.floor(i / 3) * 0.17 - (i > 4 ? 0.1 : 0), 0.085, 0.08, 0.085, 6, 4); });
      // Cheeses, scales, and a cat who is not for sale.
      for (let i = 0; i < 3; i++) m.at(-0.95 + i * 0.06, 0.87 + i * 0.15, -0.28).use(i % 2 ? I.ochre : I.red).lathe([[0.24, 0], [0.26, 0.07], [0.24, 0.14], [0, 0.14]], 11).pop();
      m.use(I.iron, PAT.flat).box(0.05, 0.87, -0.28, 0.3, 0.05, 0.2).rod([0.05, 0.9, -0.28], [0.05, 1.3, -0.28], 0.02, 0.02, 4).rod([-0.25, 1.28, -0.28], [0.35, 1.28, -0.28], 0.015, 0.015, 4);
      for (const s of [-0.25, 0.35]) m.at(s, 1.0, -0.28).use(I.ochre).lathe([[0, 0], [0.13, 0.05], [0.13, 0.065], [0, 0.03]], 9).pop();
      m.use(I.stoneDark).ball(0.88, 1.0, -0.25, 0.2, 0.13, 0.14, 9, 5).ball(1.06, 1.1, -0.2, 0.09, 0.085, 0.085, 8, 5);
      m.crease = true;
      m.box(1.02, 1.17, -0.18, 0.04, 0.07, 0.03, 0.2).box(1.11, 1.17, -0.18, 0.04, 0.07, 0.03, 0.2);
      m.line = 0.8;
      m.use(I.iron, PAT.flat).rod([0, 2.3, 0.1], [0, 2.0, 0.1], 0.01, 0.01, 3, false).use(I.straw, PAT.lamp).box(0, 1.78, 0.1, 0.13, 0.2, 0.13, 1.2);
      m.at(1.75, 0, 0.45, 0.2).use(I.pale, PAT.boards).box(0, 0, 0, 0.6, 0.35, 0.45).use(I.green, PAT.flat).ball(-0.12, 0.42, 0, 0.17, 0.13, 0.17, 8, 5).ball(0.16, 0.4, 0.04, 0.15, 0.12, 0.15, 8, 5).pop();
      m.at(-1.8, 0, 0.35).use(I.pale, PAT.check).lathe([[0.2, 0], [0.28, 0.32], [0.24, 0.32], [0, 0.26]], 10).use(I.bread, PAT.flat).ball(0, 0.34, 0, 0.2, 0.1, 0.2, 8, 4).pop();
      acts.fires.push({ x: h.x, z: h.z + 0.7, r: 3.6 });
      break;
    }
    case "bonfire": {
      m.use(I.oak);
      ringed(13, (a, i) => m.rod([Math.sin(a) * 1.25, -0.1, Math.cos(a) * 1.25], [Math.sin(a + 0.5) * 0.12, 1.9 + 0.2 * (i % 3), Math.cos(a + 0.5) * 0.12], 0.085, 0.06, 5));
      // A chair somebody was glad to see the back of.
      m.tilt(0.3, 1.35, 0.55, 0.5, 0.6, 0.35).use(I.wood).box(0, 0, 0, 0.42, 0.05, 0.42).box(0, 0.05, -0.19, 0.42, 0.5, 0.05).rod([0.17, 0, 0.17], [0.17, -0.4, 0.17], 0.025, 0.025, 4).rod([-0.17, 0, 0.17], [-0.17, -0.4, 0.17], 0.025, 0.025, 4).pop();
      m.line = 0.6;
      m.tag = [0, 0, PART.sway, 90];
      for (const [x, z, r, y, t, ink] of [[0, -0.1, 0.95, 0.5, 3.6, I.red], [0.55, 0.05, 0.5, 0.6, 2.5, I.orange], [-0.55, 0, 0.55, 0.5, 2.8, I.orange], [0.05, 0.5, 0.55, 0.4, 2.3, I.straw], [-0.35, 0.65, 0.35, 0.4, 1.4, I.straw]] as const) m.use(ink, PAT.fire).at(x, 0, z, x).lathe([[r * 0.5, y - 0.4], [r, y + 0.2], [r * 0.7, y + t * 0.4], [r * 0.2, y + t * 0.75], [0, y + t]], 7).pop();
      for (let i = 0; i < 12; i++) m.use(I.straw, PAT.fire).ball((rnd() - 0.5) * 2, 2.6 + rnd() * 2.6, (rnd() - 0.5) * 1.6, 0.05, 0.08, 0.05, 4, 3);
      m.line = 0.8;
      fixed(m);
      // Logs to sit on, and potatoes in the ash.
      for (const a of [0.9, 2.5, 4.1, 5.4]) m.at(Math.sin(a) * 2.7, 0, Math.cos(a) * 2.7, a).use(I.oak).rod([-0.8, 0.2, 0], [0.8, 0.2, 0], 0.21, 0.19, 8).pop();
      ringed(5, (a) => m.use(I.wood, PAT.flat).ball(Math.sin(a) * 1.5, 0.05, Math.cos(a) * 1.5, 0.1, 0.07, 0.08, 6, 4), 0.4);
      acts.fires.push({ x: h.x, z: h.z, r: 9.5 }, { x: h.x, z: h.z, r: 5 });
      acts.burning.push({ x: h.x, y: height(h.x, h.z) + 3.6, z: h.z, much: 1.35 });
      break;
    }
    case "lanterns": {
      // Six poles round the square, strings crossing over the middle, a different paper on every hook.
      const inks: readonly Ink[] = [I.red, I.straw, I.orange, I.rose, I.sage, I.sky, I.paper];
      const pole = (i: number): V3 => { const a = (i / 6) * TAU + 0.52; return [Math.sin(a) * 6.9, 4.6, Math.cos(a) * 6.4]; };
      for (let i = 0; i < 6; i++) { const p = pole(i); const g = height(h.x + p[0], h.z + p[2]) - height(h.x, h.z); m.use(I.paper).rod([p[0], g - 0.3, p[2]], p, 0.07, 0.05, 6).use(I.red, PAT.flat).ball(p[0], p[1] + 0.06, p[2], 0.1, 0.1, 0.1, 7, 4); }
      let k = 0;
      const lamp = (p: V3) => {
        const ink = inks[k++ % inks.length]!;
        const long = k % 3 === 0;
        const [r, t] = long ? [0.17, 0.27] : [0.23, 0.2];
        m.tag = [0, 0, PART.sway, (k * 47) % 255];
        m.line = 0.7;
        m.use(ink, PAT.paper).at(p[0], p[1] - t - 0.12, p[2]).lathe([[r * 0.42, -t], [r * 0.9, -t * 0.6], [r, 0], [r * 0.9, t * 0.6], [r * 0.42, t]], 9).use(I.key, PAT.flat).lathe([[r * 0.45, t], [0, t + 0.03]], 7).rod([0, -t, 0], [0, -t - 0.16, 0], 0.02, 0.03, 3).pop();
        fixed(m);
        m.line = 0.8;
      };
      for (const [a, b, n, sag] of [[0, 3, 9, 0.95], [1, 4, 9, 0.75], [2, 5, 9, 1.1], [0, 1, 4, 0.5], [1, 2, 4, 0.5], [2, 3, 4, 0.5], [3, 4, 4, 0.5], [4, 5, 4, 0.5], [5, 0, 4, 0.5]] as const) strung(m, pole(a), pole(b), sag, n, lamp);
      ringed(6, (a) => acts.fires.push({ x: h.x + Math.sin(a) * 4.6, z: h.z + Math.cos(a) * 4.3, r: 3.1 }));
      acts.fires.push({ x: h.x, z: h.z, r: 3.6 });
      break;
    }
    case "race": {
      // Two buoys to start between, five boats that won't keep still, and flags from one end to the other.
      const buoy = (x: number, ink: Ink, n: number) => {
        m.thing();
        m.tag = [0, 0, PART.afloat, n];
        m.at(x, 0, 0).use(ink).lathe([[0, -0.6], [0.7, -0.4], [0.85, 0.05], [0.7, 0.42], [0.32, 0.9], [0.16, 1.9], [0, 1.95]], 12).use(I.paper).lathe([[0.86, 0.02], [0.79, 0.28]], 12).use(I.oak).rod([0, 1.9, 0], [0, 3.5, 0], 0.04, 0.03, 5);
        m.use(I.straw, PAT.check).sheet([0.04, 2.75, 0], [0.95, 2.8, 0], [0.95, 3.4, 0], [0.04, 3.45, 0]).pop();
      };
      buoy(-7.2, I.red, 20);
      buoy(7.2, I.blue, 90);
      fixed(m);
      m.thing();
      bunting(m, [-7.2, 3.35, 0], [7.2, 3.35, 0], 0.95, 26, [I.red, I.paper, I.blue, I.straw, I.green]);
      const boats: readonly (readonly [number, number, Ink, Ink])[] = [[-4.9, 2.7, I.red, I.paper], [-2.2, 3.5, I.sky, I.straw], [0.5, 2.6, I.green, I.paper], [3.1, 3.6, I.ochre, I.rose], [5.6, 2.8, I.navy, I.sky]];
      boats.forEach(([x, z, ink, cloth], i) => {
        m.thing();
        m.tag = [0, 0, PART.afloat, 30 + i * 44];
        m.at(x, -0.16, z, 2.75 + 0.16 * Math.sin(i * 2.3));
        hull({ m }, 2.7, 0.98, 0.52, ink, I.paper, false);
        m.tag = [0, 0, PART.afloat, 30 + i * 44];
        m.use(I.oak).rod([0, 0.2, 0.35], [0, 3.35, 0.35], 0.045, 0.03, 5).rod([0, 0.72, 0.33], [0.42, 0.7, -1.2], 0.032, 0.032, 4);
        m.use(cloth, PAT.plain).sheet([0.03, 0.82, 0.3], [0.4, 0.8, -1.12], [0.26, 1.7, -0.75], [0.03, 3.25, 0.3]);
        m.use(I.key, PAT.flat);
        // Sail numbers, as pips: nobody trusted Ewart to paint sevens.
        for (let k = 0; k <= i; k++) { const [u, y] = [0.22 + (k % 3) * 0.16, 1.18 + Math.floor(k / 3) * 0.22]; for (const s of [-1, 1]) m.ball(0.06 + u * 0.23 + s * 0.02, y, 0.18 - u * 0.95, 0.035, 0.05, 0.05, 6, 4); }
        m.pop();
      });
      // The committee's rowing boat, with the gun they use, which is a gong.
      m.thing();
      m.tag = [0, 0, PART.afloat, 150];
      m.at(-9.6, -0.2, 1.6, 0.9);
      hull({ m }, 3.2, 1.2, 0.62, I.paper, I.red, false);
      m.tag = [0, 0, PART.afloat, 150];
      m.use(I.oak).rod([-0.35, 0.4, 0.3], [-0.35, 1.7, 0.3], 0.04, 0.04, 5).rod([0.35, 0.4, 0.3], [0.35, 1.7, 0.3], 0.04, 0.04, 5).rod([-0.45, 1.68, 0.3], [0.45, 1.68, 0.3], 0.04, 0.04, 5);
      m.push(new Matrix4().makeTranslation(0, 1.18, 0.3), new Matrix4().makeRotationX(Q)).use(I.ochre).lathe([[0, -0.03], [0.33, -0.03], [0.33, 0.03], [0.12, 0.045], [0, 0.05]], 14).pop();
      m.pop();
      fixed(m);
      // And bunting ashore, so that nobody could say they hadn't noticed.
      m.thing();
      const base = Math.max(0, height(h.x, h.z));
      const post = (x: number): V3 => { const z = shore(h.x + x) - 0.55 - h.z; return [x, height(h.x + x, h.z + z) - base + 2.9, z]; };
      const xs = [-11, -5.5, 0, 5.5, 11].filter((x) => h.x + x > -31 && h.x + x < 33);
      for (const x of xs) { const p = post(x); m.use(I.paper).rod([p[0], p[1] - 3.2, p[2]], [p[0], p[1] + 0.1, p[2]], 0.05, 0.04, 5).use(I.red, PAT.flat).ball(p[0], p[1] + 0.12, p[2], 0.08, 0.08, 0.08, 6, 4); }
      for (let i = 0; i < xs.length - 1; i++) bunting(m, post(xs[i]!), post(xs[i + 1]!), 0.5, 11, [I.blue, I.straw, I.red, I.paper]);
      break;
    }
    case "note": {
      m.use(I.oak);
      for (const s of [-0.82, 0.82]) m.box(s, -0.3, 0, 0.11, 2.45, 0.11);
      m.use(I.pale, PAT.boards).box(0, 0.75, 0, 1.55, 1.12, 0.08).use(I.wood);
      m.box(0, 1.85, 0.02, 1.7, 0.09, 0.14).box(0, 0.69, 0.02, 1.7, 0.08, 0.14);
      m.at(0, 0, 0).use(I.tile, PAT.tiles).gable(1.75, 0.42, 2.08, 0.26, 0.07, 0.16).pop();
      m.line = 0.5;
      const pin = (x: number, y: number, w: number, t: number, ink: Ink, lines: number) => {
        m.use(ink, PAT.flat).box(x, y, 0.045, w, t, 0.012).use(I.key, PAT.flat);
        const line = m.line;
        m.line = 0;
        for (let i = 0; i < lines; i++) m.box(x - (i % 3) * 0.015, y + t - 0.1 - i * 0.065, 0.053, w * (0.72 - (i % 3) * 0.08), 0.016, 0.004);
        m.line = line;
      };
      pin(-0.52, 1.18, 0.34, 0.5, I.lime, 5); pin(-0.55, 0.82, 0.3, 0.28, I.sky, 2); pin(0.56, 0.84, 0.32, 0.42, I.cream, 4); pin(0.58, 1.38, 0.28, 0.32, I.rose, 2);
      // The new one, bigger than it need be, and not signed.
      m.skin = (_x, y) => { m.tag = [0, 0, PART.cloth, Math.max(0, (1.62 - y) * 45)]; };
      m.line = 0.9;
      m.use(I.paper, PAT.flat).box(0.02, 0.92, 0.07, 0.56, 0.74, 0.012);
      m.line = 0;
      m.use(I.key, PAT.flat);
      for (let i = 0; i < 5; i++) m.box(0.02 - (i % 2) * 0.03, 1.46 - i * 0.105, 0.078, 0.4 - (i === 4 ? 0.2 : (i % 2) * 0.06), 0.028, 0.006);
      m.skin = null;
      fixed(m);
      m.line = 0.6;
      m.use(I.red, PAT.flat).ball(0.02, 1.6, 0.1, 0.045, 0.045, 0.035, 8, 4);
      m.line = 0.8;
      break;
    }
  }
}

export function cutExtras(m: Mesher, list: readonly Happening[], done: readonly Work[], signs: Signs, flues: readonly { x: number; y: number; z: number }[]): Acts {
  const acts: Acts = { fires: [], whale: null, goose: null, balloon: null, fiddler: null, lights: false, burning: [], swing: null };
  const put = (x: number, y: number, z: number, fn: () => void) => {
    m.thing();
    fixed(m);
    m.line = 0.8;
    m.crease = true;
    m.push(new Matrix4().makeTranslation(x, y, z));
    fn();
    m.pop();
    if (m.depth) throw new Error("a transform was left behind");
  };
  for (const w of done) put(w.x, height(w.x, w.z), w.z, () => works(m, w, acts));
  for (const h of list) {
    // What moves is modelled about its own middle and set down by `act`; what floats sits on the sea.
    if (h.kind === "whale" || h.kind === "goose") put(0, 0, 0, () => happens(m, h, acts, signs, flues));
    else put(h.x, h.kind === "race" ? 0 : Math.max(h.kind === "crate" ? -0.25 : 0, height(h.x, h.z)), h.z, () => happens(m, h, acts, signs, flues));
  }
  return acts;
}

// ---------------------------------------------------------------- movement

const t1 = new Matrix4();
const v = new Vector3();
/** One pass of the whale, in seconds, and how long she's gone for. */
const PASS = 17;
const AWAY = 9;

/** Sets the movers for whatever's on. Returns nothing and makes nothing. */
export function act(acts: Acts, mover: readonly Matrix4[], whaleAt: { set(x: number, y: number, z: number, w: number): unknown }, t: number, sky: Sky): void {
  if (acts.whale) {
    const h = acts.whale;
    const u = (t + 6) % (PASS + AWAY);
    const going = Math.min(1, u / PASS);
    // From just under the surface to just under it again. She heads south-east, so that the quay sees her side going and her tail at the last.
    const turn = -0.52 + going * (LONG + 1.45);
    const m = mover[MOVER.whale]!.makeRotationY(0.95).setPosition(h.x, HUB, h.z).multiply(t1.makeRotationX(turn));
    // The tail's joint is at the end of the spine; it lifts as it comes over the top.
    const a = -LONG;
    const over = turn + a;
    const lift = Math.max(0, Math.min(1, (over + 0.42) / 0.5)) * Math.max(0, Math.min(1, (0.8 - over) / 0.25));
    mover[MOVER.fluke]!.copy(m).multiply(t1.makeTranslation(0, Math.cos(a) * (WHEEL + 0.02), Math.sin(a) * (WHEEL + 0.02))).multiply(t1.makeRotationX(a + 1.3 * lift));
    const hole = turn - 0.17 * LONG;
    const blow = Math.max(0, Math.min(1, (hole + 0.3) / 0.08)) * Math.max(0, Math.min(1, (0.26 - hole) / 0.3));
    v.set(0, Math.cos(-0.17 * LONG) * (WHEEL + 1.5), Math.sin(-0.17 * LONG) * (WHEEL + 1.5)).applyMatrix4(m);
    mover[MOVER.spout]!.makeScale(0.55 + 0.5 * blow, Math.max(0.001, blow) * (1 + 0.05 * Math.sin(t * 17)), 0.55 + 0.5 * blow).setPosition(v.x, blow > 0.01 ? v.y : -40, v.z);
    const there = Math.min(1, Math.max(0, (turn + 0.6) * 3)) * Math.min(1, Math.max(0, (LONG + 0.85 - turn) * 2.2));
    whaleAt.set(h.x, h.z, turn, there);
  } else whaleAt.set(0, 0, 0, 0);
  if (acts.goose) {
    const h = acts.goose;
    // A walk with no plan to it, and stops for thought.
    const k = t * 0.32 + 0.55 * Math.sin(t * 0.32);
    const x = h.x + 1.9 * Math.sin(k) + 0.6 * Math.sin(k * 2.3);
    const z = h.z + 1.4 * Math.cos(k * 1.3);
    const pace = 1 + Math.cos(t * 0.32);
    const face = Math.atan2(1.9 * Math.cos(k) + 1.38 * Math.cos(k * 2.3), -1.82 * Math.sin(k * 1.3));
    mover[MOVER.goose]!.makeRotationY(face).setPosition(x, height(x, z), z).multiply(t1.makeRotationZ(0.09 * Math.sin(t * 9) * pace)).multiply(t1.makeRotationX(0.3 * Math.max(0, 0.35 - pace)));
  }
  if (acts.balloon) {
    const h = acts.balloon;
    const y = height(h.x, h.z);
    const m = mover[MOVER.balloon]!.makeTranslation(h.x, y + 1, h.z).multiply(t1.makeRotationZ((0.03 + 0.05 * sky.wind) * Math.sin(t * 0.6) - 0.05 * sky.wind)).multiply(t1.makeRotationX(0.03 * Math.sin(t * 0.43)));
    m.multiply(t1.makeTranslation(-h.x, -y - 1, -h.z));
  }
  if (acts.swing) {
    const p = acts.swing;
    mover[MOVER.swing]!.makeTranslation(p.x, p.y, p.z).multiply(t1.makeRotationX((0.05 + 0.2 * sky.wind) * Math.sin(t * 1.55))).multiply(t1.makeTranslation(-p.x, -p.y, -p.z));
  }
}
