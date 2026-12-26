// How people carry themselves. Each frame a body's pose becomes a set of joint angles, eased from the
// last, and the angles become bone matrices. Nothing here is allocated once a person exists.

import { Matrix4, Vector3 } from "three";
import type { Pose } from "../../../town/map.ts";
import type { Body } from "../contract.ts";
import { BONE, BONES, HAND, JOINT, type Guise } from "./figure.ts";

/** Texels in one person's row: three to a bone, and one for where they stand. */
export const ROW = BONES * 3 + 1;

const enum A {
  y, z, tilt, roll, hipYaw, chest, twist, side, nod, look, cock,
  armL, outL, elbowL, inL, armR, outR, elbowR, inR,
  legL, kneeL, wideL, legR, kneeR, wideR,
  count,
}

const TWO_HANDED = new Set<Pose>(["sweep", "carry", "read", "dig", "play", "fish", "swim", "sleep", "hammer", "work"]);

export interface Walker {
  id: string;
  look: Guise;
  index: number;
  seed: number;
  now: Float32Array;
  goal: Float32Array;
  phase: number;
  walk: number;
  fresh: boolean;
  x: number; y: number; z: number; face: number;
  /** The top of their head above the ground, for speech and picking. */
  tall: number;
  shown: boolean;
  goose: { x: number; z: number; face: number };
  /** How they feel, eased, so that a face changes rather than switches. */
  mood: number;
  /** Her goose has got out, so she hasn't got it. */
  robbed: boolean;
}

export const newWalker = (id: string, look: Guise, index: number): Walker => ({
  id, look, index, seed: (index * 0.618034) % 1, now: new Float32Array(A.count), goal: new Float32Array(A.count), phase: index, walk: 0, fresh: true,
  x: 0, y: 0, z: 0, face: 0, tall: 1.8 * look.height, shown: false, goose: { x: 0, z: 0, face: 0 }, mood: 0, robbed: false,
});

const root = new Matrix4();
const world = Array.from({ length: BONES }, () => new Matrix4());
const t1 = new Matrix4();
const t2 = new Matrix4();
const handL = new Vector3();
const handR = new Vector3();
const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();
const v4 = new Vector3();
const v5 = new Vector3();
const v6 = new Vector3();

/** bone = parent, moved to its joint, turned about z then x then y. */
function joint(bone: number, parent: Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number): void {
  const m = world[bone]!.copy(parent);
  m.multiply(t1.makeTranslation(x, y, z));
  if (rz) m.multiply(t1.makeRotationZ(rz));
  if (rx) m.multiply(t1.makeRotationX(rx));
  if (ry) m.multiply(t1.makeRotationY(ry));
}

function write(out: Float32Array, row: number, bone: number, m: Matrix4 | null, px = 0, py = 0, pz = 0): void {
  let o = (row * ROW + bone * 3) * 4;
  if (!m) { for (let i = 0; i < 12; i++) out[o + i] = 0; return; }
  const e = m.elements;
  for (let r = 0; r < 3; r++) {
    const a = e[r]!;
    const b = e[r + 4]!;
    const c = e[r + 8]!;
    out[o++] = a; out[o++] = b; out[o++] = c;
    out[o++] = e[r + 12]! - a * px - b * py - c * pz;
  }
}

const swing = (t: number) => Math.sin(t);
const pulse = (t: number) => { const s = Math.sin(t); return s > 0 ? s * s : 0; };

function aim(w: Walker, b: Body, t: number, calm: number): void {
  const g = w.goal;
  g.fill(0);
  const s = w.seed * 40;
  const low = b.mood < 0 ? -b.mood : 0;
  const glad = b.mood > 0 ? b.mood : 0;
  const breathe = 0.012 * swing(t * 1.6 + s);
  // Standing: nobody stands quite straight, or quite still.
  g[A.outL] = 0.11 + 0.05 * (w.look.girth - 1); g[A.outR] = 0.11 + 0.05 * (w.look.girth - 1);
  g[A.elbowL] = 0.18; g[A.elbowR] = 0.18;
  g[A.armL] = 0.02; g[A.armR] = 0.02;
  g[A.side] = 0.025 * swing(t * 0.55 + s) * calm;
  g[A.roll] = -g[A.side]! * 0.7;
  g[A.look] = (0.34 * swing(t * 0.31 + s * 1.7) * pulse(t * 0.23 + s)) * calm;
  g[A.nod] = 0.26 * low - 0.07 * glad + breathe;
  g[A.chest] = 0.13 * low - 0.03 * glad + breathe;
  g[A.wideL] = 0.05; g[A.wideR] = 0.05;

  // How each stands when nothing's asked of them: a habit for life, dropped while they talk or carry.
  const free = w.look.prop !== "cane" && w.look.prop !== "basket" && w.look.prop !== "bag" && w.look.prop !== "book" && !b.umbrella && !b.lantern;
  const habit = b.talking ? 0 : Math.floor(w.seed * 5);
  if (habit === 1 && free) { g[A.outR] = 0.72; g[A.armR] = -0.12; g[A.elbowR] = 1.5; g[A.inR] = 1.25; g[A.side] = 0.05; g[A.legL] = 0.1; g[A.wideL] = 0.12; }
  else if (habit === 2) { g[A.armL] = -0.42; g[A.armR] = -0.42; g[A.elbowL] = 0.7; g[A.elbowR] = 0.7; g[A.inL] = 1.7; g[A.inR] = 1.7; g[A.chest] = g[A.chest]! - 0.05; }
  else if (habit === 3 && free) { g[A.armL] = 0.02; g[A.armR] = 0.02; g[A.outL] = 0.42; g[A.outR] = 0.42; g[A.elbowL] = 1.75; g[A.elbowR] = 1.75; g[A.inL] = 1.05; g[A.inR] = 1.05; g[A.chest] = g[A.chest]! - 0.06; g[A.wideL] = 0.1; g[A.wideR] = 0.1; }
  else if (habit === 4 && free) { g[A.armL] = 0.5; g[A.armR] = 0.42; g[A.elbowL] = 1.7; g[A.elbowR] = 1.78; g[A.inL] = 1.05; g[A.inR] = 1.05; g[A.legR] = 0.14; g[A.wideR] = 0.12; }

  const moving = w.walk;
  const pose = b.speed > 0.05 && b.pose !== "carry" && b.pose !== "swim" ? "stand" : b.pose;
  switch (pose) {
    case "sit":
      g[A.y] = -0.265; g[A.legL] = 1.42; g[A.legR] = 1.42; g[A.kneeL] = 1.36; g[A.kneeR] = 1.42; g[A.wideL] = 0.1; g[A.wideR] = 0.1;
      g[A.armL] = 0.5; g[A.armR] = 0.5; g[A.elbowL] = 0.85; g[A.elbowR] = 0.85; g[A.inL] = 0.3; g[A.inR] = 0.3;
      g[A.chest] = g[A.chest]! + 0.04;
      break;
    case "work": {
      const k = t * 4.2 + s;
      g[A.chest] = 0.24 + 0.05 * swing(k); g[A.nod] = 0.26;
      g[A.armL] = 0.78 + 0.22 * swing(k); g[A.armR] = 0.78 - 0.22 * swing(k);
      g[A.elbowL] = 0.78 - 0.24 * swing(k); g[A.elbowR] = 0.78 + 0.24 * swing(k);
      g[A.inL] = 0.36; g[A.inR] = 0.36; g[A.look] = 0;
      break;
    }
    case "lean":
      g[A.tilt] = -0.13; g[A.z] = -0.1; g[A.y] = -0.015;
      g[A.armL] = 0.52; g[A.armR] = 0.44; g[A.elbowL] = 1.72; g[A.elbowR] = 1.78; g[A.inL] = 1.05; g[A.inR] = 1.05;
      g[A.legL] = 0.22; g[A.legR] = 0.34; g[A.kneeR] = 0.16; g[A.wideR] = -0.26; g[A.wideL] = 0.02;
      g[A.nod] = g[A.nod]! + 0.1;
      break;
    case "sleep":
      g[A.tilt] = -Math.PI / 2; g[A.y] = -0.17; g[A.z] = 0.3; g[A.chest] = 0.02 + 0.02 * swing(t * 1.1 + s);
      g[A.armL] = 0.04; g[A.elbowL] = 0.1; g[A.armR] = 0.04; g[A.elbowR] = 0.1; g[A.outL] = 0.04; g[A.outR] = 0.04; g[A.look] = 0.3; g[A.nod] = 0.12; g[A.side] = 0; g[A.roll] = 0;
      break;
    case "kneel": {
      const k = t * 2.6 + s;
      g[A.y] = -0.37; g[A.kneeL] = 1.52; g[A.legL] = -0.03; g[A.legR] = 1.5; g[A.kneeR] = 1.45; g[A.wideR] = 0.16;
      g[A.chest] = 0.42; g[A.nod] = 0.24; g[A.look] = 0;
      g[A.armL] = 0.62 + 0.14 * swing(k); g[A.armR] = 0.62 - 0.14 * swing(k); g[A.elbowL] = 0.5; g[A.elbowR] = 0.5; g[A.inL] = 0.3; g[A.inR] = 0.3;
      break;
    }
    case "sweep": {
      const k = t * 2.5 + s;
      g[A.twist] = 0.36 * swing(k); g[A.hipYaw] = 0.1 * swing(k); g[A.chest] = 0.2; g[A.nod] = 0.3; g[A.look] = -0.1;
      g[A.armL] = 0.98; g[A.elbowL] = 1.25; g[A.inL] = 0.6; g[A.armR] = 0.52; g[A.elbowR] = 0.42; g[A.inR] = 0.5;
      g[A.legL] = 0.18; g[A.legR] = -0.12; g[A.kneeL] = 0.14; g[A.y] = -0.015;
      break;
    }
    case "carry":
      g[A.armL] = 0.56; g[A.armR] = 0.56; g[A.elbowL] = 1.05; g[A.elbowR] = 1.05; g[A.inL] = 0.12; g[A.inR] = 0.12; g[A.chest] = -0.07;
      break;
    case "read":
      g[A.armL] = 0.56; g[A.armR] = 0.56; g[A.elbowL] = 1.42; g[A.elbowR] = 1.42; g[A.inL] = 0.42; g[A.inR] = 0.42; g[A.nod] = 0.36; g[A.look] = 0.08 * swing(t * 0.9 + s);
      break;
    case "fish":
      g[A.armR] = 0.55 + 0.05 * swing(t * 0.8 + s); g[A.elbowR] = 0.95; g[A.inR] = 0.35; g[A.armL] = 0.7; g[A.elbowL] = 0.95; g[A.inL] = 0.75; g[A.nod] = 0.14; g[A.chest] = 0.05;
      break;
    case "dig": {
      const k = Math.sin(t * 2 + s);
      g[A.chest] = 0.42 + 0.22 * k; g[A.nod] = 0.2; g[A.look] = 0; g[A.y] = -0.05; g[A.legL] = 0.42; g[A.kneeL] = 0.45; g[A.legR] = -0.18; g[A.kneeR] = 0.16;
      g[A.armL] = 0.95 - 0.12 * k; g[A.elbowL] = 1.15; g[A.inL] = 0.55; g[A.armR] = 0.55; g[A.elbowR] = 0.3; g[A.inR] = 0.45;
      break;
    }
    case "hammer": {
      const u = (t * 0.95 + w.seed) % 1;
      const up = u < 0.62 ? Math.sin((u / 0.62) * Math.PI * 0.5) : Math.max(0, 1 - (u - 0.62) / 0.13);
      g[A.armR] = 0.75 + 1.35 * up; g[A.elbowR] = 0.55 + 1.15 * up; g[A.inR] = 0.28;
      g[A.armL] = 0.62; g[A.elbowL] = 0.7; g[A.inL] = 0.5; g[A.chest] = 0.28 - 0.14 * up; g[A.nod] = 0.24; g[A.look] = 0; g[A.twist] = -0.14 * up; g[A.legL] = 0.16; g[A.legR] = -0.1;
      break;
    }
    case "drink": {
      const r = Math.min(1, pulse(t * 0.75 + s) * 1.6);
      g[A.armR] = 0.55 + 0.5 * r; g[A.elbowR] = 1.2 + 0.85 * r; g[A.inR] = 0.3 + 0.2 * r; g[A.nod] = g[A.nod]! - 0.24 * r;
      break;
    }
    case "play": {
      if (w.look.fiddle) {
        // Fiddle under the chin, the bow going, one foot keeping time.
        const k = swing(t * 5.2) * (0.6 + 0.4 * swing(t * 0.7));
        g[A.armL] = 1.22; g[A.elbowL] = 0.62; g[A.outL] = 0.28; g[A.inL] = 0.1;
        g[A.armR] = 0.92 + 0.12 * k; g[A.outR] = 0.42; g[A.elbowR] = 1.45 - 0.42 * k; g[A.inR] = 0.95;
        g[A.cock] = 0.2; g[A.look] = 0.34; g[A.nod] = 0.14; g[A.side] = 0.07 * swing(t * 1.3); g[A.twist] = 0.12 * swing(t * 1.3);
        g[A.legR] = 0.2; g[A.kneeR] = 0.16 + 0.16 * pulse(t * 5.2); g[A.y] = -0.012 * pulse(t * 5.2);
        break;
      }
      const k = swing(t * 2.7 + s);
      g[A.armL] = 0.5; g[A.armR] = 0.5; g[A.elbowL] = 1.2; g[A.elbowR] = 1.2; g[A.inL] = 0.16 - 0.22 * k; g[A.inR] = 0.16 - 0.22 * k;
      g[A.side] = 0.08 * swing(t * 1.35 + s); g[A.cock] = 0.12 * k; g[A.legR] = 0.16; g[A.kneeR] = 0.12 + 0.12 * pulse(t * 5.4); g[A.nod] = 0.12;
      break;
    }
    case "wave":
      g[A.armR] = 2.75; g[A.outR] = 0.36; g[A.elbowR] = 0.45 + 0.4 * swing(t * 7 + s); g[A.inR] = -1.4; g[A.nod] = -0.08; g[A.look] = -0.05;
      break;
    case "hold":
      g[A.armL] = 0.34; g[A.armR] = 0.34; g[A.elbowL] = 0.98; g[A.elbowR] = 0.98; g[A.inL] = 0.72; g[A.inR] = 0.72; g[A.nod] = g[A.nod]! + 0.08;
      break;
    case "swim": {
      const k = t * 2.4 + s;
      g[A.tilt] = 1.32; g[A.y] = -0.74; g[A.nod] = -0.8; g[A.armL] = 2.5 + 0.35 * swing(k); g[A.armR] = 2.5 + 0.35 * swing(k); g[A.outL] = 0.45 - 0.4 * swing(k); g[A.outR] = 0.45 - 0.4 * swing(k);
      g[A.legL] = 0.25 * swing(k * 2); g[A.legR] = -0.25 * swing(k * 2); g[A.kneeL] = 0.3; g[A.kneeR] = 0.3;
      break;
    }
    default:
  }

  // Talking is done with the hands, whatever else they're doing.
  if (b.talking && pose !== "sleep" && pose !== "swim") {
    g[A.nod] = g[A.nod]! + 0.07 * swing(t * 5.3 + s) * calm;
    g[A.look] = 0.1 * swing(t * 1.3 + s);
    g[A.cock] = 0.09 * swing(t * 1.9 + s);
    if (!TWO_HANDED.has(pose) && pose !== "hold" && pose !== "lean" && pose !== "drink") {
      const a = Math.min(1, pulse(t * 1.15 + s) * 1.9 + 0.25);
      const c = Math.min(1, pulse(t * 0.8 + s + 2) * 1.8);
      g[A.armR] = (g[A.armR]! + 0.62 * a) ; g[A.elbowR] = Math.max(g[A.elbowR]!, 1.3 * a + 0.24 * swing(t * 6.1 + s) * a); g[A.inR] = -0.25 * a; g[A.outR] = 0.12 + 0.2 * a;
      g[A.armL] = (g[A.armL]! + 0.5 * c); g[A.elbowL] = Math.max(g[A.elbowL]!, 1.2 * c); g[A.inL] = -0.2 * c;
    }
  }

  // Walking, blended over whatever the arms are up to.
  if (moving > 0.01) {
    const p = w.phase;
    const stride = 0.52 * moving;
    const sL = Math.sin(p);
    g[A.legL] = g[A.legL]! * (1 - moving) + stride * sL; g[A.legR] = g[A.legR]! * (1 - moving) - stride * sL;
    g[A.kneeL] = (0.1 + 0.85 * Math.max(0, Math.cos(p))) * moving; g[A.kneeR] = (0.1 + 0.85 * Math.max(0, -Math.cos(p))) * moving;
    g[A.y] = g[A.y]! + (0.03 * Math.abs(Math.cos(p)) - 0.03) * moving * (1 + glad * 0.5);
    g[A.hipYaw] = -0.1 * sL * moving; g[A.twist] = 0.18 * sL * moving; g[A.side] = 0.035 * Math.cos(p) * moving; g[A.roll] = 0;
    g[A.chest] = g[A.chest]! + 0.06 * moving; g[A.look] = g[A.look]! * 0.4;
    if (pose !== "carry") {
      const arm = (0.5 - 0.2 * low + 0.12 * glad) * moving;
      g[A.armL] = 0.02 - arm * sL; g[A.armR] = 0.02 + arm * sL;
      g[A.elbowL] = 0.3 + 0.25 * Math.max(0, -sL); g[A.elbowR] = 0.3 + 0.25 * Math.max(0, sL);
    }
  }

  // Hands that are already full.
  const busy = TWO_HANDED.has(pose);
  if (!busy) {
    const prop = w.look.prop;
    if (prop === "basket") { g[A.armL] = 0.16; g[A.elbowL] = 1.35; g[A.inL] = 0.2; g[A.outL] = 0.2; }
    if (prop === "bag" || prop === "book") { g[A.armL] = g[A.armL]! * 0.4; g[A.elbowL] = prop === "book" ? 0.35 : 0.08; g[A.outL] = 0.15; }
    if (prop === "goose" && !w.robbed && pose !== "sit" && pose !== "kneel") { g[A.armL] = 0.3; g[A.elbowL] = 1.62; g[A.outL] = 0.34; g[A.inL] = 0.75; }
    if (prop === "watch" && !b.talking && !moving && !b.umbrella && !b.lantern && pose === "stand") { g[A.armL] = 0.62; g[A.elbowL] = 1.5; g[A.inL] = 0.62; g[A.outL] = 0.08; g[A.nod] = g[A.nod]! + 0.2; g[A.look] = 0.12; }
    if (prop === "cane" && pose !== "wave" && pose !== "drink") { g[A.armR] = 0.3 + 0.3 * moving * Math.sin(w.phase); g[A.elbowR] = 0.46; g[A.outR] = 0.2; g[A.inR] = 0; }
    if (b.lantern && pose === "wave") { g[A.elbowR] = 0.3; g[A.inR] = 0; } else if (b.lantern) { g[A.armR] = 0.55; g[A.elbowR] = 0.62; g[A.outR] = 0.2; g[A.inR] = 0; }
    if (b.umbrella && pose !== "sleep") { g[A.armR] = 0.6; g[A.elbowR] = 1.78; g[A.outR] = 0.1; g[A.inR] = 0.2; }
  }
}

/** Sets an upright tool at a point, turned the way its holder faces. */
function upright(bone: number, at: Vector3, face: number, scale: number, lean = 0): Matrix4 {
  const m = world[bone]!.makeRotationY(face);
  if (lean) m.multiply(t1.makeRotationX(lean));
  m.scale(v3.set(scale, scale, scale));
  return m.setPosition(at);
}

/** Sets something modelled along +z so that it runs from one point towards another. */
function along(bone: number, from: Vector3, to: Vector3, scale: number): Matrix4 {
  const z = v4.copy(to).sub(from).normalize();
  const x = v5.set(z.z, 0, -z.x).normalize();
  const m = world[bone]!.makeBasis(x, v6.crossVectors(z, x), z);
  m.scale(v6.set(scale, scale, scale));
  return m.setPosition(from);
}

/** Sets a long tool along the line between two hands. */
function between(bone: number, high: Vector3, low: Vector3, face: number, scale: number): Matrix4 {
  const y = v1.copy(high).sub(low).normalize();
  const x = v2.set(Math.cos(face), 0, -Math.sin(face));
  const z = v3.crossVectors(x, y).normalize();
  x.crossVectors(y, z);
  const m = world[bone]!.makeBasis(x, y, z);
  m.scale(z.set(scale, scale, scale));
  return m.setPosition(z.copy(high).add(low).multiplyScalar(0.5));
}

const near = { x: 0, y: 0, z: 0, sin: 0, cos: 1, scale: 1 };
/** A point beside whoever is being posed, in their own terms. */
const beside = (x: number, y: number, z: number): Vector3 => v2.set(near.x + (x * near.cos + z * near.sin) * near.scale, near.y + y * near.scale, near.z + (-x * near.sin + z * near.cos) * near.scale);

/** Works one person's bones out and writes them into the row. */
export function move(w: Walker, b: Body, ground: number, t: number, dt: number, big: number, calm: boolean, out: Float32Array, row = w.index): void {
  const still = calm ? 0.25 : 1;
  const going = b.speed > 0.05 ? 1 : 0;
  w.walk += (going - w.walk) * Math.min(1, dt * 7);
  if (w.walk < 0.005 && !going) w.walk = 0;
  const scale = w.look.height * big * 0.97;
  w.phase += dt * Math.min(14, (b.speed * Math.PI * 2) / (1.5 * scale));
  aim(w, b, t, still);
  const n = w.now;
  const snap = w.fresh;
  const ease = snap ? 1 : 1 - Math.exp(-dt * 13);
  w.fresh = false;
  for (let i = 0; i < A.count; i++) n[i] = n[i]! + (w.goal[i]! - n[i]!) * ease;
  w.x = b.x; w.y = ground; w.z = b.z; w.face = b.face;

  const J = JOINT;
  const g = w.look.girth;
  const ax = J.armX * (0.72 + 0.28 * g) + 0.02;
  const lx = J.legX * (0.8 + 0.2 * g);
  root.makeRotationY(b.face).scale(v1.set(scale, scale, scale)).setPosition(b.x, ground, b.z);

  joint(BONE.hips, root, 0, J.hip + n[A.y]!, n[A.z]!, n[A.tilt]!, n[A.hipYaw]!, n[A.roll]!);
  joint(BONE.chest, world[BONE.hips]!, 0, 0.12, 0, n[A.chest]!, n[A.twist]!, n[A.side]!);
  joint(BONE.head, world[BONE.chest]!, 0, J.neck - J.hip - 0.12, 0, n[A.nod]! - n[A.chest]! * 0.5, n[A.look]!, n[A.cock]!);
  // Heads a little larger than life: it's by the head that people are known.
  world[BONE.head]!.multiply(t1.makeScale(1.17, 1.17, 1.17));
  const shoulder = J.shoulder - 0.015 - J.hip - 0.12;
  joint(BONE.armL, world[BONE.chest]!, ax, shoulder, 0, -n[A.armL]!, -n[A.inL]!, n[A.outL]!);
  joint(BONE.foreL, world[BONE.armL]!, 0, -J.elbow, 0, -n[A.elbowL]!, 0, 0);
  joint(BONE.armR, world[BONE.chest]!, -ax, shoulder, 0, -n[A.armR]!, n[A.inR]!, -n[A.outR]!);
  joint(BONE.foreR, world[BONE.armR]!, 0, -J.elbow, 0, -n[A.elbowR]!, 0, 0);
  joint(BONE.legL, world[BONE.hips]!, lx, 0, 0, -n[A.legL]!, 0, n[A.wideL]!);
  joint(BONE.shinL, world[BONE.legL]!, 0, J.knee - J.hip, 0, n[A.kneeL]!, 0, 0);
  joint(BONE.legR, world[BONE.hips]!, -lx, 0, 0, -n[A.legR]!, 0, -n[A.wideR]!);
  joint(BONE.shinR, world[BONE.legR]!, 0, J.knee - J.hip, 0, n[A.kneeR]!, 0, 0);

  const sh = J.shoulder - 0.015;
  write(out, row, BONE.hips, world[BONE.hips]!, 0, J.hip, 0);
  write(out, row, BONE.chest, world[BONE.chest]!, 0, J.hip + 0.12, 0);
  write(out, row, BONE.head, world[BONE.head]!, 0, J.neck, 0);
  write(out, row, BONE.armL, world[BONE.armL]!, ax, sh, 0);
  write(out, row, BONE.foreL, world[BONE.foreL]!, ax, sh - J.elbow, 0);
  write(out, row, BONE.armR, world[BONE.armR]!, -ax, sh, 0);
  write(out, row, BONE.foreR, world[BONE.foreR]!, -ax, sh - J.elbow, 0);
  write(out, row, BONE.legL, world[BONE.legL]!, lx, J.hip, 0);
  write(out, row, BONE.shinL, world[BONE.shinL]!, lx, J.knee, 0);
  write(out, row, BONE.legR, world[BONE.legR]!, -lx, J.hip, 0);
  write(out, row, BONE.shinR, world[BONE.shinR]!, -lx, J.knee, 0);

  // Eyes blink, and shut to sleep; the mouth works when they talk and turns with their mood.
  const blink = b.pose === "sleep" ? 0.16 : (t * 0.27 + w.seed * 7) % 1 < 0.035 ? 0.12 : 1;
  t2.copy(world[BONE.head]!).multiply(t1.makeTranslation(0, J.eyes - J.neck, 0)).multiply(t1.makeScale(1, blink, 1));
  write(out, row, BONE.eyes, t2, 0, J.eyes, 0);
  w.mood += (b.mood - w.mood) * (snap ? 1 : Math.min(1, dt * 2.2));
  const mood = b.pose === "sleep" ? 0.15 : w.mood;
  const say = b.talking ? 0.25 + 1.15 * Math.abs(Math.sin(t * 8.3 + w.seed * 9)) * (0.35 + 0.65 * Math.abs(Math.sin(t * 2.1 + w.seed))) : 0;
  if (say > 0) {
    t2.copy(world[BONE.head]!).multiply(t1.makeTranslation(0, J.mouth - J.neck, 0)).multiply(t1.makeScale(1.05 - 0.25 * say, say, 1));
    write(out, row, BONE.mouth, t2, 0, J.mouth, 0);
  } else write(out, row, BONE.mouth, null);
  // The line of the mouth bends with the mood, and goes when the mouth is open.
  const bend = mood > 0 ? 0.35 + mood * 1.15 : 0.35 + mood * 1.5;
  if (say < 0.5) {
    t2.copy(world[BONE.head]!).multiply(t1.makeTranslation(0, J.mouth - J.neck - 0.006 * mood, 0)).multiply(t1.makeScale(0.9 + 0.22 * Math.max(0, mood), Math.abs(bend) < 0.12 ? 0.12 : bend, 1));
    write(out, row, BONE.smile, t2, 0, J.mouth, 0);
  } else write(out, row, BONE.smile, null);
  // Glad brows go up; low ones draw together and slope to the outside.
  for (let s = 1; s >= -1; s -= 2) {
    const lift = 0.02 * Math.max(0, mood) + 0.006 * Math.min(0, mood) + (b.talking ? 0.009 * Math.sin(t * 2.7 + w.seed * 7) : 0);
    t2.copy(world[BONE.head]!).multiply(t1.makeTranslation(s * 0.068, J.head + 0.06 - J.neck + lift, 0)).multiply(t1.makeRotationZ(-s * (mood < 0 ? -0.42 * mood : -0.1 * mood) ));
    write(out, row, s > 0 ? BONE.browL : BONE.browR, t2, s * 0.068, J.head + 0.06, 0);
  }

  // ------------------------------------------------------------ what's in their hands
  handL.set(HAND[0], HAND[1], HAND[2]).applyMatrix4(world[BONE.foreL]!);
  handR.set(HAND[0], HAND[1], HAND[2]).applyMatrix4(world[BONE.foreR]!);
  const pose = going && b.pose !== "carry" && b.pose !== "swim" ? "stand" : b.pose;
  const busy = TWO_HANDED.has(pose);
  const seat = pose === "sit" || pose === "kneel";
  near.x = b.x; near.y = ground; near.z = b.z; near.sin = Math.sin(b.face); near.cos = Math.cos(b.face); near.scale = scale;

  write(out, row, BONE.umbrella, b.umbrella && !busy ? upright(BONE.umbrella, handR, b.face, scale, -0.08) : null);
  const lit = b.lantern || w.look.prop === "lantern";
  write(out, row, BONE.lantern, !lit || pose === "sleep" || pose === "swim" ? null
    : busy || seat ? upright(BONE.lantern, beside(-0.42, 0.31, 0.16), b.face, scale)
    : b.umbrella ? upright(BONE.lantern, handL, b.face, scale) : upright(BONE.lantern, handR, b.face, scale, 0.1 * w.walk * Math.sin(w.phase * 2)));
  write(out, row, BONE.broom, pose === "sweep" ? between(BONE.broom, handL, handR, b.face, scale) : null);
  write(out, row, BONE.spade, pose === "dig" ? between(BONE.spade, handL, handR, b.face, scale) : null);
  write(out, row, BONE.hammer, pose === "hammer" ? world[BONE.hammer]!.copy(world[BONE.foreR]!).multiply(t1.makeTranslation(HAND[0], HAND[1], HAND[2])).multiply(t1.makeRotationX(1.45)) : null);
  write(out, row, BONE.mug, pose === "drink" ? upright(BONE.mug, handR, b.face, scale, -0.9 * Math.max(0, n[A.elbowR]! - 1.5)) : null);
  write(out, row, BONE.rod, pose === "fish" ? upright(BONE.rod, handR, b.face, scale) : null);
  v1.copy(handL).add(handR).multiplyScalar(0.5);
  if (pose === "read") { v1.y += 0.03 * scale; write(out, row, BONE.book, upright(BONE.book, v1, b.face, scale, 0.62)); } else write(out, row, BONE.book, null);
  v1.copy(handL).add(handR).multiplyScalar(0.5);
  write(out, row, BONE.crate, pose === "carry" ? upright(BONE.crate, v1, b.face, scale) : null);
  if (pose === "play" && w.look.fiddle) {
    // From under the jaw to the left hand, and the bow across it from the right.
    v1.set(0.075, J.neck + 0.05, 0.1).applyMatrix4(t2.copy(world[BONE.chest]!).multiply(t1.makeTranslation(0, -J.hip - 0.12, 0)));
    write(out, row, BONE.box, along(BONE.box, v1, v2.copy(handL).setY(handL.y + 0.05 * scale), scale));
    v1.lerp(handL, 0.42).setY(v1.y + 0.055 * scale);
    write(out, row, BONE.bow, along(BONE.bow, v2.copy(handR), v3.copy(v1).sub(handR).normalize().multiplyScalar(0.6).add(handR), scale));
  } else if (pose === "play") {
    const wide = Math.max(0.6, handL.distanceTo(handR) / (0.26 * scale));
    const m = upright(BONE.box, v1, b.face, scale);
    write(out, row, BONE.box, m.multiply(t1.makeScale(wide, 1, 1)));
  } else write(out, row, BONE.box, null);

  const prop = w.look.prop;
  let held: Matrix4 | null = null;
  if (prop === "goose" && !w.robbed) {
    const q = w.goose;
    const down = seat || busy;
    if (pose === "sleep" || pose === "swim") held = null;
    else if (!down) {
      // Under the arm, looking where she's looking, with opinions.
      v1.set(0.235 + 0.05 * g, 0.86, 0.02).applyMatrix4(t2.copy(world[BONE.chest]!).multiply(t1.makeTranslation(0, -J.hip - 0.12, 0)));
      v1.y -= 0.02 * scale;
      held = world[BONE.prop]!.makeRotationY(b.face + 0.22 + 0.16 * Math.sin(t * 0.7 + w.seed * 9)).multiply(t1.makeRotationX(-0.12 + 0.1 * pulse(t * 0.9)));
      held.scale(v3.set(scale, scale, scale)).setPosition(v1);
      q.x = v1.x; q.z = v1.z; q.face = b.face;
    } else {
      beside(0.7, 0, 0.1);
      const k = Math.min(1, dt * 1.6);
      const dx = v2.x - q.x;
      const dz = v2.z - q.z;
      if (Math.abs(dx) + Math.abs(dz) > 6) { q.x = v2.x; q.z = v2.z; }
      const want = Math.abs(dx) + Math.abs(dz) > 0.15 ? Math.atan2(dx, dz) : b.face + 0.5 + 0.8 * Math.sin(t * 0.3);
      q.x += dx * k; q.z += dz * k;
      q.face += Math.atan2(Math.sin(want - q.face), Math.cos(want - q.face)) * Math.min(1, dt * 4);
      held = world[BONE.prop]!.makeRotationY(q.face).multiply(t1.makeRotationX(0.16 * pulse(t * 0.6 + w.seed * 5)));
      held.scale(v3.set(scale, scale, scale)).setPosition(q.x, ground, q.z);
    }
  } else if (prop === "watch") {
    if (!busy && !seat && !b.talking && !going && pose === "stand" && !b.umbrella && !b.lantern) held = upright(BONE.prop, v1.copy(handL).setY(handL.y + 0.05 * scale), b.face - 0.3, scale);
    else if (pose !== "sleep" && pose !== "swim") {
      v1.set(-0.1 * g, 0.97, 0.158 * g * 0.84 + 0.05).applyMatrix4(t2.copy(world[BONE.chest]!).multiply(t1.makeTranslation(0, -J.hip - 0.12, 0)));
      held = upright(BONE.prop, v1, b.face, scale, 0.45);
    }
  } else if (prop === "basket" || prop === "bag" || prop === "book" || prop === "cane") {
    if (pose === "sleep" || pose === "swim" || (prop === "cane" && busy) || (prop === "book" && pose === "read")) held = null;
    else if (busy || seat) held = prop === "cane" ? upright(BONE.prop, beside(-0.4, 0.62, 0.2), b.face, scale) : upright(BONE.prop, beside(0.44, prop === "book" ? 0.14 : 0.3, 0.12), b.face + 0.4, scale);
    else if (prop === "cane") held = b.umbrella || b.lantern ? null : upright(BONE.prop, handR, b.face, scale, 0.25 * w.walk * Math.sin(w.phase));
    else if (prop === "basket") { v1.set(0, -0.17, 0.02).applyMatrix4(world[BONE.foreL]!); held = upright(BONE.prop, v1, b.face, scale, 0.08 * w.walk * Math.sin(w.phase * 2)); } else held = upright(BONE.prop, handL, b.face, scale, -0.2 * w.walk * Math.sin(w.phase));
  }
  write(out, row, BONE.prop, held);
  // Under the covers: the quilt lies level over them and breathes.
  if (pose === "sleep") {
    v1.set(b.x, ground + 0.45, b.z);
    const m = world[BONE.blanket]!.makeRotationY(b.face).scale(v3.set(1, 1.3 + 0.05 * Math.sin(t * 1.1 + w.seed * 40), 1)).setPosition(v1);
    write(out, row, BONE.blanket, m);
  } else write(out, row, BONE.blanket, null);
  if (pose !== "play" || !w.look.fiddle) write(out, row, BONE.bow, null);

  const o = (row * ROW + BONES * 3) * 4;
  out[o] = b.x; out[o + 1] = ground; out[o + 2] = b.z; out[o + 3] = b.inside ? 3 : 1;
  w.tall = (pose === "sleep" ? 0.95 : 1.94 + n[A.y]!) * scale;
}

/** Leaves a row empty: they're indoors, or gone. */
export function hide(w: Walker, out: Float32Array): void {
  w.shown = false;
  out.fill(0, w.index * ROW * 4, (w.index + 1) * ROW * 4);
}
