// The joiner's bench: walls, windows, doors, roofs and furniture, in metres, for one building at a time.
// A building's front faces +z here; the kit turns it to face the way the map says.

import { Matrix4, Vector3 } from "three";
import { height, type Place, type PlaceId } from "../../../town/map.ts";
import { I, type Ink } from "./inks.ts";
import { type Mesher, PART, PAT, type V3 } from "./mesher.ts";
import { seeded } from "./noise.ts";
import type { SignName, Signs } from "./signs.ts";

export type Side = "front" | "back" | "left" | "right";
const TURN: Record<Side, number> = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 };

/** The height of a ground-floor room: what stays put when the roof comes off. */
export const ROOM = 2.55;

export interface Glow { build: number; x: number; y: number; z: number; r: number; strength: number; inside: boolean }
export interface Flue { build: number; x: number; y: number; z: number; size: number }

/** What the builders leave behind for the rest of the scene. */
export interface Yard { glows: Glow[]; flues: Flue[]; signs: Signs; nets: Mesher }

export interface WindowStyle { frame?: Ink; shutters?: Ink; arch?: boolean; bars?: number; rails?: number; sill?: boolean; flowers?: Ink; glow?: number }

export class House {
  readonly hw: number;
  readonly hd: number;
  readonly base: number;
  readonly rnd: () => number;
  private part = 0;

  constructor(readonly m: Mesher, readonly place: Place, readonly index: number, readonly yard: Yard) {
    this.hw = place.w / 2;
    this.hd = place.d / 2;
    this.base = height(place.x, place.z);
    this.rnd = seeded(index * 977 + 5);
    m.thing();
    m.line = 0.8;
    m.crease = true;
    m.at(place.x, this.base, place.z, place.face);
    // Nothing here was built with a level: a small lean each way.
    const lean = new Matrix4().set(1, (this.rnd() - 0.5) * 0.035, 0, 0, 0, 1, 0, 0, 0, (this.rnd() - 0.5) * 0.03, 1, 0, 0, 0, 0, 1);
    if (place.storeys < 3) m.push(lean); else m.push();
    this.fixed();
  }

  done(): void {
    this.m.pop().pop();
    if (this.m.depth) throw new Error(`${this.place.id} left ${this.m.depth} transforms behind`);
  }

  private mark(part: number, w = 0): this { this.part = part; this.m.tag = [0, this.index, part, w]; return this; }
  /** Stays when the roof comes off. */
  fixed(): this { return this.mark(PART.fixed); }
  /** Goes up with the roof. */
  upper(): this { return this.mark(PART.upper); }
  /** A ground-floor wall: cut down towards the eye when the building is open. */
  wall(side: Side): this {
    const bearing = (((this.place.face + TURN[side]) / (Math.PI * 2)) % 1 + 1) % 1;
    return this.mark(PART.wall, Math.floor(bearing * 256) % 256);
  }
  /** Seen only when the building is open. */
  inside(): this { return this.mark(PART.inside); }

  /** World position of a point in the current frame. */
  where(x: number, y: number, z: number): Vector3 { return new Vector3(x, y, z).applyMatrix4(this.m.m); }

  /** Works on one wall: x runs along it, z comes out of it, and the part follows the height. */
  on(side: Side, y: number, fn: (width: number) => void, w = this.place.w, d = this.place.d): this {
    const across = side === "front" || side === "back";
    const out = (across ? d : w) / 2;
    if (y < ROOM) this.wall(side); else this.upper();
    this.m.at(Math.sin(TURN[side]) * out, 0, Math.cos(TURN[side]) * out, TURN[side]);
    fn(across ? w : d);
    this.m.pop();
    return this;
  }

  footing(ink: Ink = I.stoneDark, over = 0.12): this {
    this.fixed();
    this.m.use(ink, PAT.stone).box(0, -1.2, 0, this.place.w + over * 2, 1.32, this.place.d + over * 2);
    return this;
  }

  footingRound(r: number, ink: Ink): this {
    this.fixed();
    this.m.use(ink, PAT.stone).lathe([[r + 0.15, -1.4], [r + 0.1, 0.12], [0, 0.12]], 14);
    return this;
  }

  /** A piece of round wall facing `angle` from the front. */
  bearing(angle: number): this {
    const b = (((this.place.face + angle) / (Math.PI * 2)) % 1 + 1) % 1;
    return this.mark(PART.wall, Math.floor(b * 256) % 256);
  }

  /** Four walls from y0 to y1. */
  walls(y0: number, y1: number, ink: Ink, pat: number, w = this.place.w, d = this.place.d, skip: Side[] = []): this {
    const t = 0.17;
    this.m.use(ink, pat);
    const fine = this.m.fine;
    for (const side of ["front", "right", "back", "left"] as const) {
      if (skip.includes(side)) continue;
      this.on(side, y0, (width) => {
        this.m.ink = ink; this.m.pat = pat; this.m.fine = fine;
        const long = side === "front" || side === "back" ? width : width - 0.001;
        const h = y1 - y0;
        this.m.face([[-long / 2, y0, 0], [long / 2, y0, 0], [long / 2, y1, 0], [-long / 2, y1, 0]]);
        if (y0 < ROOM) {
          const inner = long / 2 - t;
          this.m.use(I.cream, PAT.plain);
          this.m.face([[inner, y0, -t], [-inner, y0, -t], [-inner, y1, -t], [inner, y1, -t]]);
          this.m.use(I.oak, PAT.flat);
          this.m.face([[-long / 2, y1, 0], [long / 2, y1, 0], [inner, y1, -t], [-inner, y1, -t]]);
        } else if (h > 0) this.m.fine = fine;
      }, w, d);
    }
    return this;
  }

  /** The three-cornered bits of wall under a gable whose ridge runs along x. */
  gableEnds(y: number, rise: number, ink: Ink, pat: number, w = this.place.w, d = this.place.d): this {
    this.upper();
    this.m.use(ink, pat);
    for (const s of [1, -1]) {
      const p: V3[] = [[(s * w) / 2, y, (s * d) / 2], [(s * w) / 2, y, (-s * d) / 2], [(s * w) / 2, y + rise, 0]];
      this.m.face(p);
    }
    return this;
  }

  /** On a wall: a window centred at u, its sill at y. */
  window(u: number, y: number, w: number, h: number, s: WindowStyle = {}): this {
    const m = this.m;
    m.flush = true;
    const frame = s.frame ?? I.paper;
    const g = 0.09;
    m.use(frame, PAT.plain);
    if (s.arch) {
      const arc = (r: number, base: number): [number, number][] => {
        const o: [number, number][] = [[u - r, base], [u + r, base]];
        for (let i = 0; i <= 6; i++) o.push([u + Math.cos((i / 6) * Math.PI) * r, y + h - w / 2 + Math.sin((i / 6) * Math.PI) * r]);
        return o;
      };
      m.slab(arc(w / 2 + g, y - g), 0, 0.06);
      m.use([0.6, 0, 0, 0.3], PAT.glass).slab(arc(w / 2, y), 0, 0.085);
    } else {
      m.box(u, y - g, 0.03, w + g * 2, h + g * 2, 0.07);
      m.use([0.6, 0, 0, 0.3], PAT.glass).box(u, y, 0.045, w, h, 0.09, 1, 1);
    }
    m.use(frame, PAT.flat);
    const line = m.line;
    m.line = 0.45;
    for (let i = 1; i <= (s.bars ?? 1); i++) m.box(u - w / 2 + (w * i) / ((s.bars ?? 1) + 1), y, 0.06, 0.045, s.arch ? h * 0.92 : h, 0.09);
    for (let i = 1; i <= (s.rails ?? 1); i++) m.box(u, y + (h * i) / ((s.rails ?? 1) + 1) - 0.02, 0.06, w, 0.045, 0.09);
    m.line = line;
    if (s.sill !== false) m.use(I.stone).box(u, y - g - 0.07, 0.08, w + 0.3, 0.07, 0.2);
    if (s.shutters) {
      m.use(s.shutters, PAT.boards);
      for (const k of [-1, 1]) m.box(u + k * (w / 2 + g + w * 0.26), y - 0.05, 0.03, w * 0.46, h + 0.1, 0.07);
    }
    if (s.flowers) {
      m.use(I.wood, PAT.plain).box(u, y - 0.26, 0.18, w + 0.1, 0.2, 0.24);
      m.use(s.flowers, PAT.bloom);
      for (let i = 0; i < 5; i++) m.ball(u - w / 2 + (w * (i + 0.5)) / 5, y - 0.02 + this.rnd() * 0.05, 0.19, 0.09, 0.09, 0.09, 5, 3);
    }
    m.flush = false;
    if (s.glow !== 0 && y < ROOM + 2.6) {
      const at = this.where(u, y + h / 2, 1.1);
      this.yard.glows.push({ build: this.index, x: at.x, y: at.y, z: at.z, r: 2.1 + w * 0.5, strength: (s.glow ?? 1) * (y < ROOM ? 0.75 : 0.3), inside: false });
    }
    return this;
  }

  /** On a wall: a door, its frame and its step. */
  door(u: number, w: number, h: number, ink: Ink, s: { frame?: Ink; light?: boolean; double?: boolean; hood?: Ink; step?: boolean; lamp?: boolean; pat?: number } = {}): this {
    const m = this.m;
    m.use(s.frame ?? I.paper).box(u, 0.1, 0.03, w + 0.22, h + (s.light ? 0.46 : 0.12), 0.08);
    m.use(ink, s.pat ?? PAT.planks).box(u, 0.1, 0.05, w, h, 0.1);
    if (s.light) m.use([0.6, 0, 0, 0.3], PAT.glass).box(u, h + 0.16, 0.05, w, 0.26, 0.1);
    m.use(I.key, PAT.flat);
    if (s.double) { m.box(u, 0.12, 0.06, 0.03, h - 0.04, 0.1); m.ball(u - 0.1, h * 0.48, 0.13, 0.04, 0.04, 0.04, 5, 3); }
    m.ball(u + (s.double ? 0.1 : w * 0.36), h * 0.48, 0.13, 0.045, 0.045, 0.045, 5, 3);
    if (s.hood) {
      m.use(s.hood, PAT.slates).solid([[u - w * 0.8, h + 0.5, 0], [u + w * 0.8, h + 0.5, 0], [u - w * 0.8, h + 0.24, 0.75], [u + w * 0.8, h + 0.24, 0.75], [u - w * 0.8, h + 0.58, 0], [u + w * 0.8, h + 0.58, 0], [u - w * 0.8, h + 0.32, 0.75], [u + w * 0.8, h + 0.32, 0.75]], [[0, 1, 3, 2], [4, 5, 7, 6], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]);
      m.use(I.oak).rod([u - w * 0.68, h - 0.2, 0], [u - w * 0.68, h + 0.26, 0.62], 0.035);
      m.rod([u + w * 0.68, h - 0.2, 0], [u + w * 0.68, h + 0.26, 0.62], 0.035);
    }
    if (s.lamp !== false) this.lamp(u + w / 2 + 0.36, h - 0.1);
    if (s.step !== false) {
      const part = this.part;
      const tag = m.tag;
      this.fixed();
      m.use(I.stone, PAT.plain).box(u, -0.7, 0.34, w + 0.5, 0.79, 0.6);
      this.part = part;
      m.tag = tag;
    }
    const at = this.where(u, 1, 1.2);
    this.yard.glows.push({ build: this.index, x: at.x, y: at.y, z: at.z, r: 2.8, strength: 0.6, inside: false });
    return this;
  }

  /** On a wall: an oil lamp on a bracket. */
  lamp(u: number, y: number): this {
    const m = this.m;
    m.use(I.iron, PAT.flat).box(u, y + 0.28, 0.13, 0.04, 0.04, 0.3).box(u, y + 0.2, 0.26, 0.16, 0.07, 0.16, 0.3);
    m.use(I.straw, PAT.lamp).box(u, y, 0.26, 0.13, 0.2, 0.13, 1.25);
    const at = this.where(u, y, 0.5);
    this.yard.glows.push({ build: this.index, x: at.x, y: at.y, z: at.z, r: 3, strength: 0.5, inside: false });
    return this;
  }

  /** On a wall: a flat painted board with a name on it. */
  board(name: SignName, u: number, y: number, w: number, ink: Ink, dark: boolean): this {
    const s = this.yard.signs.rect[name];
    const h = (w * s.h) / s.w;
    const m = this.m;
    m.use(ink).box(u, y - 0.06, 0.05, w + 0.24, h + 0.12, 0.1);
    m.pat = dark ? PAT.signDark : PAT.signLight;
    m.crease = false;
    m.face([[u - w / 2, y, 0.11], [u + w / 2, y, 0.11], [u + w / 2, y + h, 0.11], [u - w / 2, y + h, 0.11]], [[s.u0, s.v0], [s.u1, s.v0], [s.u1, s.v1], [s.u0, s.v1]]);
    m.crease = true;
    return this;
  }

  /** On a wall: a sign hung out over the street, with a shape on it. */
  hanging(u: number, y: number, ink: Ink, draw: (m: Mesher) => void, size = 0.8): this {
    const m = this.m;
    m.use(I.iron, PAT.flat).box(u, y + size + 0.1, 0.55, 0.05, 0.05, 1.1);
    m.rod([u, y + size - 0.35, 0.02], [u, y + size + 0.1, 0.45], 0.02, 0.02, 4);
    m.use(ink).box(u, y, 0.62, 0.07, size, size);
    m.at(u, y + size / 2, 0.62, Math.PI / 2);
    for (const s of [0, Math.PI]) { m.at(0, 0, 0, s).move(0, 0, 0.045); draw(m); m.pop().pop(); }
    m.pop();
    return this;
  }

  /** A folding board by the door, out while the place is open. */
  easel(x: number, z: number, ink: Ink, dark: boolean): this {
    const m = this.m;
    this.mark(PART.open);
    const s = this.yard.signs.rect.open;
    m.at(x, 0, z, 0.25);
    m.use(ink).solid([[-0.27, 0, 0.2], [0.27, 0, 0.2], [0.25, 0.86, 0.03], [-0.25, 0.86, 0.03], [-0.27, 0, 0.16], [0.27, 0, 0.16], [0.25, 0.86, -0.01], [-0.25, 0.86, -0.01]], [[0, 1, 2, 3], [4, 5, 6, 7], [1, 2, 6, 5], [0, 3, 7, 4], [2, 3, 7, 6]]);
    m.solid([[-0.27, 0, -0.2], [0.27, 0, -0.2], [0.25, 0.84, -0.03], [-0.25, 0.84, -0.03], [-0.27, 0, -0.16], [0.27, 0, -0.16], [0.25, 0.84, 0.01], [-0.25, 0.84, 0.01]], [[0, 1, 2, 3], [4, 5, 6, 7], [1, 2, 6, 5], [0, 3, 7, 4]]);
    m.pat = dark ? PAT.signDark : PAT.signLight;
    m.crease = false;
    m.face([[-0.22, 0.44, 0.122], [0.22, 0.44, 0.122], [0.22, 0.62, 0.087], [-0.22, 0.62, 0.087]], [[s.u0, s.v0], [s.u1, s.v0], [s.u1, s.v1], [s.u0, s.v1]]);
    m.crease = true;
    m.pop();
    return this;
  }

  chimney(x: number, z: number, y: number, h: number, w = 0.7, ink: Ink = I.brick, pots = 1, smokes = true, d = w): this {
    this.upper();
    const m = this.m;
    m.use(ink, PAT.brick).box(x, y, z, w, h, d);
    m.use(I.stone).box(x, y + h, z, w + 0.16, 0.12, d + 0.16);
    for (let i = 0; i < pots; i++) {
      const px = x + (pots > 1 ? (i / (pots - 1) - 0.5) * (w - 0.3) : 0);
      m.at(px, y + h + 0.12, z).use(I.tile).lathe([[0.13, 0], [0.1, 0.34], [0.13, 0.36], [0.13, 0.42], [0, 0.42]], 7).pop();
    }
    if (smokes) {
      const at = this.where(x, y + h + 0.6, z);
      this.yard.flues.push({ build: this.index, x: at.x, y: at.y, z: at.z, size: w });
    }
    return this;
  }

  // -------------------------------------------------------------- furniture

  floor(ink: Ink, pat: number = PAT.planks): this {
    const { hw, hd, m } = this;
    this.inside();
    if (this.place.id === "mill" || this.place.id === "light") m.use(ink, pat).face(Array.from({ length: 14 }, (_, i): V3 => [Math.sin((i / 14) * Math.PI * 2) * (hw - 0.3), 0.13, Math.cos((i / 14) * Math.PI * 2) * (hd - 0.3)]));
    else m.use(ink, pat).face([[-hw + 0.1, 0.13, hd - 0.1], [hw - 0.1, 0.13, hd - 0.1], [hw - 0.1, 0.13, -hd + 0.1], [-hw + 0.1, 0.13, -hd + 0.1]]);
    const at = this.where(0, 1, 0);
    for (const [x, z] of [[-0.45, 0], [0.45, 0]] as const) {
      const q = this.where(x * hw, 1, z * hd);
      this.yard.glows.push({ build: this.index, x: q.x, y: at.y, z: q.z, r: Math.max(hw, hd) * 1.25, strength: 1, inside: true });
    }
    return this;
  }

  rug(x: number, z: number, w: number, d: number, ink: Ink, pat: number = PAT.check): this {
    this.m.use(ink, pat).box(x, 0.13, z, w, 0.03, d);
    return this;
  }

  table(x: number, z: number, w: number, d: number, ink: Ink = I.wood, h = 0.78): this {
    const m = this.m;
    m.use(ink).box(x, 0.13 + h - 0.08, z, w, 0.08, d, 1, 1, true);
    m.bit();
    for (const i of [-1, 1]) for (const j of [-1, 1]) m.box(x + i * (w / 2 - 0.08), 0.13, z + j * (d / 2 - 0.08), 0.07, h - 0.08, 0.07);
    return this;
  }

  chair(x: number, z: number, turn: number, ink: Ink = I.wood, arms = false): this {
    const m = this.m;
    m.at(x, 0.13, z, turn);
    m.use(ink).box(0, 0.38, 0, 0.44, 0.06, 0.42, 1, 1, true).box(0, 0.44, -0.2, 0.42, 0.5, 0.05);
    for (const i of [-1, 1]) for (const j of [-1, 1]) m.box(i * 0.18, 0, j * 0.17, 0.05, 0.38, 0.05);
    if (arms) for (const i of [-1, 1]) m.box(i * 0.24, 0.44, 0, 0.07, 0.22, 0.4);
    m.pop();
    return this;
  }

  bed(x: number, z: number, turn: number, cover: Ink, pat: number = PAT.plain): this {
    const m = this.m;
    m.at(x, 0.13, z, turn).move(0, 0, 0.18);
    m.use(I.oak).box(0, 0, 0, 0.98, 0.3, 1.8).box(0, 0, -0.9, 1, 0.8, 0.07).box(0, 0, 0.9, 1, 0.5, 0.07);
    m.use(I.paper).box(0, 0.3, 0, 0.9, 0.12, 1.74);
    m.use(I.lime).box(0, 0.4, -0.66, 0.62, 0.12, 0.34, 0.85);
    m.use(cover, pat).box(0, 0.36, 0.3, 0.96, 0.09, 1.15);
    m.pop().pop();
    return this;
  }

  /** Shelves against a wall: `turn` faces the room. */
  shelves(x: number, z: number, turn: number, w: number, h: number, goods: readonly Ink[], kind: "books" | "jars" | "loaves" | "bolts" = "jars"): this {
    const m = this.m;
    m.at(x, 0.13, z, turn);
    m.use(I.oak).box(0, 0, -0.16, w, h, 0.05).box(-w / 2, 0, 0, 0.05, h, 0.34).box(w / 2, 0, 0, 0.05, h, 0.34);
    const rows = Math.max(2, Math.round(h / 0.48));
    for (let r = 0; r <= rows; r++) {
      const y = (r / rows) * (h - 0.04);
      m.use(I.wood).box(0, y, 0, w, 0.04, 0.34);
      if (r === rows) break;
      const step = kind === "books" ? 0.12 : kind === "loaves" ? 0.34 : 0.24;
      const line = m.line;
      m.line = 0.5;
      for (let u = -w / 2 + step * 0.7; u < w / 2 - step * 0.4; u += step) {
        const g = goods[Math.floor(this.rnd() * goods.length)]!;
        if (this.rnd() < 0.12) continue;
        if (kind === "books") m.use(g).box(u, y + 0.04, 0.02, 0.1, 0.24 + this.rnd() * 0.12, 0.2);
        else if (kind === "loaves") m.use(g, PAT.flat).ball(u, y + 0.12, 0.03, 0.14, 0.09, 0.11, 6, 4);
        else if (kind === "bolts") m.use(g).box(u, y + 0.04, 0.02, 0.2, 0.2, 0.26);
        else m.use(g).box(u, y + 0.04, 0.03, 0.14, 0.16 + this.rnd() * 0.12, 0.14);
      }
      m.line = line;
    }
    m.pop();
    return this;
  }

  /** A hearth against the back wall, lit when the building is. */
  hearth(x: number, z: number, turn: number, ink: Ink = I.brick, w = 1.3): this {
    const m = this.m;
    m.at(x, 0.13, z, turn);
    m.use(ink, PAT.brick).box(-w * 0.38, 0, 0, w * 0.24, 1.1, 0.5).box(w * 0.38, 0, 0, w * 0.24, 1.1, 0.5).box(0, 1.1, 0, w, 0.9, 0.5, 0.7, 0.8);
    m.use(I.oak).box(0, 1.08, 0.08, w + 0.2, 0.09, 0.6);
    m.use(I.key, PAT.flat).box(0, 0, -0.12, w * 0.54, 1.08, 0.2);
    m.use(I.orange, PAT.fire).ball(0, 0.2, 0.06, 0.2, 0.24, 0.14, 6, 4);
    m.use(I.oak, PAT.flat).box(0, 0, 0.08, 0.5, 0.1, 0.14);
    m.pop();
    return this;
  }

  barrel(x: number, y: number, z: number, ink: Ink = I.wood, s = 1): this {
    this.m.at(x, y, z, 0, s).use(ink, PAT.planks).lathe([[0.24, 0], [0.3, 0.2], [0.31, 0.38], [0.3, 0.55], [0.24, 0.76], [0, 0.76]], 9);
    this.m.use(I.iron, PAT.flat).lathe([[0.305, 0.2], [0.312, 0.26]], 9).lathe([[0.312, 0.5], [0.305, 0.56]], 9).pop();
    return this;
  }

  crate(x: number, y: number, z: number, w: number, h: number, d: number, turn = 0, fill?: Ink): this {
    const m = this.m;
    m.at(x, y, z, turn).use(I.pale, PAT.boards).box(0, 0, 0, w, h, d);
    if (fill) {
      m.use(fill, PAT.flat);
      m.crease = false;
      for (let i = 0; i < 7; i++) m.ball((this.rnd() - 0.5) * (w - 0.16), h + 0.01, (this.rnd() - 0.5) * (d - 0.16), 0.085, 0.085, 0.085, 5, 3);
      m.crease = true;
    }
    m.pop();
    return this;
  }

  sack(x: number, y: number, z: number, s = 1, ink: Ink = I.sand): this {
    this.m.at(x, y, z, this.rnd() * 6, s).use(ink).lathe([[0.2, 0], [0.27, 0.12], [0.26, 0.36], [0.17, 0.52], [0.07, 0.58], [0.12, 0.68], [0, 0.66]], 8, 1, 0.8).pop();
    return this;
  }
}

export type Builder = (h: House) => void;
export type Builders = Record<Exclude<PlaceId, "square" | "quay" | "green" | "beach" | "orchard" | "field" | "lookout">, Builder>;
