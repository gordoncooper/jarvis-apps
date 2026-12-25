// Builds one big mesh out of simple solids. Every vertex carries its inks, who it belongs to (for the
// key lines), how it is patterned, and what moves it, so that the whole town is a draw call or two.

import { BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3 } from "three";
import { PAPER, type Ink } from "./inks.ts";

export type V3 = readonly [number, number, number];

/** What a vertex does when its building is opened up. */
export const PART = { fixed: 0, upper: 1, wall: 2, inside: 3, sway: 4, cloth: 5, leaf: 6, open: 7, afloat: 8 } as const;

/** Surfaces the town's shader knows how to cut. */
export const PAT = {
  plain: 0, brick: 1, planks: 2, slates: 3, thatch: 4, glass: 5, stone: 6, leaves: 7, boards: 8, stripes: 9,
  signDark: 10, signLight: 11, bloom: 12, crop: 13, lamp: 14, fire: 15, flat: 16, conifer: 17, tiles: 18, fur: 19, net: 20, clock: 21, water: 22, check: 23, paper: 24, bronze: 25, hide: 26,
} as const;

const UP = new Vector3(0, 1, 0);

/** A typed array that grows. */
class Pile<T extends Float32Array | Uint8ClampedArray | Int8Array | Uint32Array> {
  n = 0;
  constructor(public a: T) {}
  room(more: number): void {
    if (this.n + more <= this.a.length) return;
    const b = new (this.a.constructor as new (n: number) => T)(Math.max(this.a.length * 2, this.n + more));
    b.set(this.a as never);
    this.a = b;
  }
}

export class Mesher {
  private pos = new Pile(new Float32Array(3072));
  private nor = new Pile(new Int8Array(4096));
  private tex = new Pile(new Float32Array(2048));
  private inks = new Pile(new Uint8ClampedArray(4096));
  private ids = new Pile(new Uint8ClampedArray(4096));
  private tags = new Pile(new Uint8ClampedArray(4096));
  private index = new Pile(new Uint32Array(4096));
  private stack: Matrix4[] = [];
  private things = 0;
  private parts = 0;
  private turned = true;

  m = new Matrix4();
  /** How finely round things are cut: 1 as written, less for people far off, more for a face up close. */
  detail = 1;
  ink: Ink = PAPER;
  /** Line weight against its neighbours: 0 has no lines, 1 is kept for people. */
  line = 0.8;
  pat: number = PAT.plain;
  /** Tag bytes: for the town a mover, a building, a part and a wall's bearing; for people two bones, their mix, and who. */
  tag: [number, number, number, number] = [0, 0, 0, 0];
  coarse = 1;
  fine = 1;
  /** Creases between flat faces get a line of their own. */
  crease = true;
  /** Set while fixing things to a wall: the face against it is left off. */
  flush = false;
  /** Called with each vertex before its transform, to set `tag` from where it is. */
  skin: ((x: number, y: number, z: number) => void) | null = null;

  /** A new thing, with an outline of its own. */
  thing(): this {
    this.things++;
    this.coarse = 4 + ((this.things * 97) % 147);
    this.parts = 0;
    return this.bit();
  }

  /** A new piece of the same thing: a finer line round it. */
  bit(): this {
    this.parts++;
    this.fine = 1 + ((this.parts * 53 + this.things * 11) % 251);
    return this;
  }

  use(ink: Ink, pat: number = PAT.plain): this { this.ink = ink; this.pat = pat; return this.bit(); }

  push(...by: Matrix4[]): this {
    this.stack.push(this.m.clone());
    for (const b of by) this.m.multiply(b);
    this.turned = true;
    return this;
  }
  pop(): this { this.m = this.stack.pop()!; this.turned = true; return this; }
  move(x: number, y: number, z: number): this { return this.push(new Matrix4().makeTranslation(x, y, z)); }
  /** Moves, then turns about the upright. */
  at(x: number, y: number, z: number, turn = 0, scale = 1): this {
    return this.push(new Matrix4().makeTranslation(x, y, z), new Matrix4().makeRotationY(turn), new Matrix4().makeScale(scale, scale, scale));
  }
  tilt(x: number, y: number, z: number, rx: number, ry: number, rz: number): this {
    return this.push(new Matrix4().makeTranslation(x, y, z), new Matrix4().makeRotationY(ry), new Matrix4().makeRotationX(rx), new Matrix4().makeRotationZ(rz));
  }

  get depth(): number { return this.stack.length; }
  get triangles(): number { return this.index.n / 3; }

  private nm = new Matrix3();
  private normals(): void { if (this.turned) { this.nm.getNormalMatrix(this.m); this.turned = false; } }

  private vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, fine: number): number {
    this.skin?.(x, y, z);
    const { pos, nor, tex, inks, ids, tags, ink, tag } = this;
    const e = this.m.elements;
    const k = this.nm.elements;
    pos.room(3); nor.room(4); tex.room(2); inks.room(4); ids.room(4); tags.room(4);
    const at = pos.n / 3;
    pos.a[pos.n++] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
    pos.a[pos.n++] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
    pos.a[pos.n++] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    const a = k[0]! * nx + k[3]! * ny + k[6]! * nz;
    const b = k[1]! * nx + k[4]! * ny + k[7]! * nz;
    const c = k[2]! * nx + k[5]! * ny + k[8]! * nz;
    const l = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
    nor.a[nor.n++] = Math.round(a * l); nor.a[nor.n++] = Math.round(b * l); nor.a[nor.n++] = Math.round(c * l); nor.a[nor.n++] = 0;
    tex.a[tex.n++] = u; tex.a[tex.n++] = w;
    inks.a[inks.n++] = ink[0] * 255; inks.a[inks.n++] = ink[1] * 255; inks.a[inks.n++] = ink[2] * 255; inks.a[inks.n++] = ink[3] * 255;
    ids.a[ids.n++] = this.coarse; ids.a[ids.n++] = fine; ids.a[ids.n++] = this.line * 255; ids.a[ids.n++] = this.pat;
    tags.a[tags.n++] = tag[0]; tags.a[tags.n++] = tag[1]; tags.a[tags.n++] = tag[2]; tags.a[tags.n++] = tag[3];
    return at;
  }

  private tri(a: number, b: number, c: number): void {
    const i = this.index;
    i.room(3);
    i.a[i.n++] = a; i.a[i.n++] = b; i.a[i.n++] = c;
  }

  /** A flat face, its corners anticlockwise from outside. `uv` defaults to metres along the face. */
  face(pts: readonly V3[], uv?: readonly (readonly [number, number])[]): this {
    this.normals();
    const a = pts[0]!;
    // The first corner that isn't in a line with two others.
    let [nx, ny, nz, l] = [0, 0, 0, 0];
    for (let i = 1; i < pts.length - 1 && l < 1e-6; i++) {
      const [b, c] = [pts[i]!, pts[i + 1]!];
      const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    }
    if (l > 0) { nx /= l; ny /= l; nz /= l; }
    const q = (Math.round(nx * 3) + 3) * 49 + (Math.round(ny * 3) + 3) * 7 + Math.round(nz * 3) + 3;
    const fine = this.crease ? 1 + ((this.fine * 5 + q * 29) % 251) : this.fine;
    // Along the face level with the ground, then up it.
    let [ax, az] = [1, 0];
    if (Math.abs(ny) <= 0.98) { const h = Math.sqrt(nx * nx + nz * nz); ax = nz / h; az = -nx / h; }
    const [bx, by, bz] = [ny * az, nz * ax - nx * az, -ny * ax];
    let first = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const t = uv?.[i];
      const k = this.vertex(p[0], p[1], p[2], nx, ny, nz, t ? t[0] : p[0] * ax + p[2] * az, t ? t[1] : p[0] * bx + p[1] * by + p[2] * bz, fine);
      if (i === 0) first = k;
      else if (i > 1) this.tri(first, k - 1, k);
    }
    return this;
  }

  /** The faces of a convex solid, each turned to look outwards. */
  solid(pts: readonly V3[], faces: readonly (readonly number[])[]): this {
    const mid = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k as 0]!, 0) / pts.length);
    for (const f of faces) {
      const c = f.map((i) => pts[i]!);
      const [a, b, d] = [c[0]!, c[1]!, c[c.length - 1]!];
      const nx = (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]);
      const ny = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]);
      const nz = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      const face = [0, 1, 2].map((k) => c.reduce((s, p) => s + p[k as 0]!, 0) / c.length);
      const out = nx * (face[0]! - mid[0]!) + ny * (face[1]! - mid[1]!) + nz * (face[2]! - mid[2]!);
      this.face(out < 0 ? c.reverse() : c);
    }
    return this;
  }

  /** A box standing on y, centred on x and z. `tx`, `tz` scale the top. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, tx = 1, tz = tx, bottom = false): this {
    const [a, b, e, f] = [w / 2, d / 2, (w / 2) * tx, (d / 2) * tz];
    const p: V3[] = [
      [x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b],
      [x - e, y + h, z - f], [x + e, y + h, z - f], [x + e, y + h, z + f], [x - e, y + h, z + f],
    ];
    const faces = this.flush ? [[4, 5, 6, 7], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]] : [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    if (bottom) faces.push([0, 1, 2, 3]);
    return this.solid(p, faces);
  }

  /** A gabled block: the ridge runs along x, the slopes face z. Drawn as slabs `thick` deep. */
  gable(w: number, d: number, y: number, rise: number, thick: number, over = 0.35, ridge = 0): this {
    const [a, b] = [w / 2 + over, d / 2 + over];
    const drop = (rise / (d / 2)) * over;
    for (const s of [1, -1]) {
      this.solid([
        [-a, y - drop, s * b], [a, y - drop, s * b], [a, y + rise, s * ridge], [-a, y + rise, s * ridge],
        [-a, y - drop + thick, s * b], [a, y - drop + thick, s * b], [a, y + rise + thick, s * ridge], [-a, y + rise + thick, s * ridge],
      ], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [3, 0, 4, 7], [0, 1, 2, 3]]);
    }
    return this;
  }

  /** A hipped roof. `top` is how long the ridge is. */
  hip(w: number, d: number, y: number, rise: number, over = 0.35, top = Math.max(0, w - d), topD = 0): this {
    const [a, b] = [w / 2 + over, d / 2 + over];
    const [t, u] = [top / 2, topD / 2];
    const e = 0.14;
    this.solid([
      [-a, y, -b], [a, y, -b], [a, y, b], [-a, y, b],
      [-a, y + e, -b], [a, y + e, -b], [a, y + e, b], [-a, y + e, b],
      [-t, y + rise, -u], [t, y + rise, -u], [t, y + rise, u], [-t, y + rise, u],
    ], [
      [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 1, 2, 3],
      [6, 7, 11, 10], [4, 5, 9, 8], ...(top + topD > 0 ? [] : []),
      [5, 6, 10, 9], [7, 4, 8, 11], ...(topD > 0 ? [[8, 9, 10, 11]] : []),
    ].filter((f) => f.length > 2));
    return this;
  }

  /** A shape turned on a lathe about y: [radius, height] from the bottom up. */
  lathe(profile: readonly (readonly [number, number])[], seg = 10, sx = 1, sz = 1, from = 0, to = Math.PI * 2): this {
    this.normals();
    const whole = to - from > 6.2;
    if (this.detail !== 1) seg = Math.max(whole ? (seg < 6 ? 3 : 5) : 2, Math.round(seg * this.detail));
    let run = 0;
    let base = 0;
    for (let i = 0; i < profile.length; i++) {
      const [r, y] = profile[i]!;
      const before = profile[i - 1] ?? profile[i]!;
      const after = profile[i + 1] ?? profile[i]!;
      const dr = after[0] - before[0];
      const dy = after[1] - before[1];
      const len = Math.sqrt(dr * dr + dy * dy) || 1;
      if (i > 0) run += Math.sqrt((r - before[0]) ** 2 + (y - before[1]) ** 2);
      for (let s = 0; s <= seg; s++) {
        const a = from + ((to - from) * s) / seg;
        const sn = Math.sin(a);
        const cs = Math.cos(a);
        const k = this.vertex(sn * r * sx, y, cs * r * sz, (sn * dy) / len / sx, -dr / len, (cs * dy) / len / sz, a * Math.max(0.1, r), run, this.fine);
        if (i === 0 && s === 0) base = k;
      }
    }
    const n = seg + 1;
    for (let i = 0; i < profile.length - 1; i++) for (let s = 0; s < seg; s++) {
      const a = base + i * n + s;
      if (profile[i]![0] > 1e-4) this.tri(a, a + 1, a + n + 1);
      if (profile[i + 1]![0] > 1e-4) this.tri(a, a + n + 1, a + n);
    }
    return this;
  }

  /** A many-sided tower with flat faces. */
  drum(profile: readonly (readonly [number, number])[], seg: number, turn = 0): this {
    for (let i = 0; i < profile.length - 1; i++) for (let s = 0; s < seg; s++) {
      const [a0, a1] = [turn + (s / seg) * Math.PI * 2, turn + ((s + 1) / seg) * Math.PI * 2];
      const at = (a: number, [r, y]: readonly [number, number]): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
      const [p, q] = [profile[i]!, profile[i + 1]!];
      const pts = [at(a0, p), at(a1, p), at(a1, q), at(a0, q)];
      if (q[0] < 1e-4) pts.pop();
      if (p[0] < 1e-4) pts.splice(1, 1);
      this.face(pts);
    }
    return this;
  }

  ball(x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 8, rings = 5): this {
    this.move(x, y, z);
    if (this.detail !== 1) rings = Math.max(3, Math.round(rings * Math.min(1.4, this.detail)));
    const p: [number, number][] = [];
    for (let i = 0; i <= rings; i++) {
      const a = -Math.PI / 2 + (i / rings) * Math.PI;
      p.push([Math.max(0, Math.cos(a)) * rx, Math.sin(a) * ry]);
    }
    p[0] = [0, -ry];
    p[rings] = [0, ry];
    this.lathe(p, seg, 1, rz / rx);
    return this.pop();
  }

  /** A round bar between two points. */
  rod(a: V3, b: V3, r0: number, r1 = r0, seg = 5, cap = true): this {
    const from = new Vector3(...a);
    const dir = new Vector3(...b).sub(from);
    const len = dir.length();
    const turn = new Matrix4();
    const y = dir.normalize();
    const x = Math.abs(y.y) > 0.99 ? new Vector3(1, 0, 0) : new Vector3().crossVectors(UP, y).normalize();
    const z = new Vector3().crossVectors(x, y);
    turn.makeBasis(x, y, z).setPosition(from);
    // Skinning reads where a vertex is before the transform, so bake the bar straight into place.
    const skin = this.skin;
    if (skin) {
      const v = new Vector3();
      this.skin = (px, py, pz) => { v.set(px, py, pz).applyMatrix4(turn); skin(v.x, v.y, v.z); };
    }
    this.push(turn);
    this.lathe(cap ? [[0, 0], [r0, 0], [r1, len], [0, len]] : [[r0, 0], [r1, len]], seg);
    this.pop();
    this.skin = skin;
    return this;
  }

  /** A sheet between corners a,b,c,d, seen from both sides. */
  sheet(a: V3, b: V3, c: V3, d: V3): this {
    this.face([a, b, c, d]);
    return this.face([d, c, b, a]);
  }

  /** An extruded outline in x and y, from z0 to z1. The outline runs anticlockwise and is convex. */
  slab(outline: readonly (readonly [number, number])[], z0: number, z1: number): this {
    this.face(outline.map(([x, y]) => [x, y, z1] as V3));
    this.face(outline.map(([x, y]) => [x, y, z0] as V3).reverse());
    outline.forEach(([x, y], i) => {
      const [nx, ny] = outline[(i + 1) % outline.length]!;
      this.face([[x, y, z0], [nx, ny, z0], [nx, ny, z1], [x, y, z1]]);
    });
    return this;
  }

  /** Adds ready triangles with their own normals (blobs and the like). */
  raw(pts: readonly V3[], normals: readonly V3[], tris: readonly number[]): this {
    this.normals();
    let base = 0;
    pts.forEach((p, i) => { const k = this.vertex(p[0], p[1], p[2], normals[i]![0], normals[i]![1], normals[i]![2], p[0] + p[2] * 0.7, p[1] - p[2] * 0.4, this.fine); if (i === 0) base = k; });
    for (let i = 0; i < tris.length; i += 3) this.tri(base + tris[i]!, base + tris[i + 1]!, base + tris[i + 2]!);
    return this;
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const { pos, nor, tex, inks, ids, tags, index } = this;
    // Uploads take the exact stretch; the piles themselves are let go with the mesher.
    const bytes = (p: Pile<Uint8ClampedArray>) => new Uint8Array(p.a.buffer.slice(0, p.n) as ArrayBuffer);
    g.setAttribute("position", new BufferAttribute(pos.a.slice(0, pos.n), 3));
    g.setAttribute("normal", new BufferAttribute(nor.a.slice(0, nor.n), 4, true));
    g.setAttribute("uv", new BufferAttribute(tex.a.slice(0, tex.n), 2));
    g.setAttribute("aInk", new BufferAttribute(bytes(inks), 4, true));
    g.setAttribute("aId", new BufferAttribute(bytes(ids), 4, false));
    g.setAttribute("aTag", new BufferAttribute(bytes(tags), 4, false));
    const n = pos.n / 3;
    g.setIndex(new BufferAttribute(n > 65535 ? index.a.slice(0, index.n) : Uint16Array.from(index.a.subarray(0, index.n)), 1));
    return g;
  }

  /** How many vertices so far. */
  get count(): number { return this.pos.n / 3; }

  /** The box round what's been built since vertex `from` with a given part byte: x, y, z least then most. */
  reach(from: number, part: number): [number, number, number, number, number, number] {
    const b: [number, number, number, number, number, number] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = from; i < this.count; i++) {
      if (this.tags.a[i * 4 + 2] !== part) continue;
      for (let k = 0; k < 3; k++) { const p = this.pos.a[i * 3 + k]!; if (p < b[k]!) b[k] = p; if (p > b[k + 3]!) b[k + 3] = p; }
    }
    return b;
  }

  /** The same geometry with only the faces worth a shadow, less anything on mover `but` or later: the map isn't redrawn for it. */
  shades(of: BufferGeometry, but = 99): BufferGeometry {
    const keep = new Uint32Array(this.index.n);
    let n = 0;
    const plain = new Set<number>([PAT.flat, PAT.glass, PAT.bloom, PAT.signDark, PAT.signLight, PAT.lamp, PAT.fire, PAT.water]);
    for (let i = 0; i < this.index.n; i += 3) {
      const a = this.index.a[i]!;
      if (this.ids.a[a * 4 + 2]! < 120 || plain.has(this.ids.a[a * 4 + 3]!) || (this.tags.a[a * 4 + 2]! !== PART.wall && this.tags.a[a * 4]! >= but)) continue;
      keep[n++] = a; keep[n++] = this.index.a[i + 1]!; keep[n++] = this.index.a[i + 2]!;
    }
    const g = new BufferGeometry();
    for (const name of Object.keys(of.attributes)) g.setAttribute(name, of.getAttribute(name));
    g.setIndex(new BufferAttribute(keep.slice(0, n), 1));
    return g;
  }

  /** The bones, inks and corners of what's been built so far, for casting a posed figure in bronze. */
  each(fn: (x: number, y: number, z: number, nx: number, ny: number, nz: number, tag: readonly number[]) => void): void {
    for (let i = 0; i < this.pos.n / 3; i++) fn(this.pos.a[i * 3]!, this.pos.a[i * 3 + 1]!, this.pos.a[i * 3 + 2]!, this.nor.a[i * 4]! / 127, this.nor.a[i * 4 + 1]! / 127, this.nor.a[i * 4 + 2]! / 127, [this.tags.a[i * 4]!, this.tags.a[i * 4 + 1]!, this.tags.a[i * 4 + 2]!, this.tags.a[i * 4 + 3]!]);
  }
  get corners(): Uint32Array { return this.index.a.subarray(0, this.index.n); }
  /** A vertex's line id and pattern, as built. */
  look(i: number): readonly [number, number] { return [this.ids.a[i * 4 + 1]!, this.ids.a[i * 4 + 3]!]; }
}
