// Every building in Little Neap, one function each. None is a variant of another: you should know the
// bakery from the forge by its outline alone.

import { Matrix4 } from "three";
import { I, tint, type Ink } from "./inks.ts";
import { type Builders, type House, ROOM } from "./kit.ts";
import { PAT, type V3 } from "./mesher.ts";

const Q = Math.PI / 2;

/** A gabled roof with its ends filled in; `ridge` says which way it runs. */
function gabled(h: House, ridge: "x" | "z", y: number, rise: number, roof: Ink, pat: number, wall: Ink, wallPat: number, over = 0.35, w = h.place.w, d = h.place.d): void {
  h.upper();
  const m = h.m;
  m.at(0, 0, 0, ridge === "x" ? 0 : Q);
  const [a, b] = ridge === "x" ? [w, d] : [d, w];
  h.gableEnds(y, rise, wall, wallPat, a, b);
  m.use(roof, pat).gable(a, b, y, rise, 0.14, over);
  m.use(tint(roof, 1.1), PAT.plain).box(0, y + rise + 0.08, 0, a + over * 2, 0.12, 0.24);
  m.pop();
}

/** Two pitches a side, steep then shallow. */
function gambrel(h: House, y: number, roof: Ink, pat: number, wall: Ink, wallPat: number, w = h.place.w, d = h.place.d, low = 1.5, high = 0.95): void {
  const m = h.m;
  h.upper();
  const [a, b, k] = [w / 2 + 0.3, d / 2 + 0.3, d / 2 - 0.85];
  m.use(wall, wallPat);
  for (const s of [1, -1]) {
    m.face((s > 0 ? [[w / 2, y, d / 2], [w / 2, y, -d / 2], [w / 2, y + low, -k], [w / 2, y + low + high, 0], [w / 2, y + low, k]]
      : [[-w / 2, y, -d / 2], [-w / 2, y, d / 2], [-w / 2, y + low, k], [-w / 2, y + low + high, 0], [-w / 2, y + low, -k]]) as V3[]);
  }
  m.use(roof, pat);
  for (const s of [1, -1]) {
    m.solid([[-a, y - 0.1, s * b], [a, y - 0.1, s * b], [a, y + low, s * k], [-a, y + low, s * k], [-a, y, s * (b + 0.1)], [a, y, s * (b + 0.1)], [a, y + low + 0.12, s * (k + 0.1)], [-a, y + low + 0.12, s * (k + 0.1)]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [3, 0, 4, 7]]);
    m.solid([[-a, y + low, s * k], [a, y + low, s * k], [a, y + low + high, 0], [-a, y + low + high, 0], [-a, y + low + 0.12, s * (k + 0.1)], [a, y + low + 0.12, s * (k + 0.1)], [a, y + low + high + 0.14, 0], [-a, y + low + high + 0.14, 0]], [[4, 5, 6, 7], [1, 2, 6, 5], [3, 0, 4, 7]]);
  }
}

function dormer(h: House, x: number, y: number, z: number, wall: Ink, roof: Ink, w = 1.1, turn = 0): void {
  const m = h.m;
  h.upper();
  m.at(x, y, z, turn);
  m.use(wall).box(0, 0, -0.6, w, 1.05, 1.2);
  m.face([[-w / 2, 1.05, 0], [w / 2, 1.05, 0], [0, 1.5, 0]]);
  m.move(0, 0, 0);
  h.window(0, 0.25, w * 0.55, 0.65, { rails: 0, sill: false, glow: 0 });
  m.pop();
  m.at(0, 0, -0.6, Q).use(roof, PAT.slates).gable(1.2, w, 1.05, 0.45, 0.08, 0.14).pop();
  m.pop();
}

function awning(h: House, u: number, y: number, w: number, ink: Ink, out = 1.15): void {
  const m = h.m;
  m.use(ink, PAT.stripes);
  const [a, b] = [u - w / 2, u + w / 2];
  m.face([[a, y - 0.55, out], [b, y - 0.55, out], [b, y, 0.05], [a, y, 0.05]]);
  m.face([[b, y - 0.58, out], [a, y - 0.58, out], [a, y - 0.03, 0.05], [b, y - 0.03, 0.05]]);
  m.face([[a, y - 0.82, out], [b, y - 0.82, out], [b, y - 0.55, out], [a, y - 0.55, out]]);
  m.face([[b, y - 0.82, out - 0.01], [a, y - 0.82, out - 0.01], [a, y - 0.55, out - 0.01], [b, y - 0.55, out - 0.01]]);
}

function shopfront(h: House, u: number, w: number, ink: Ink, goods: readonly Ink[], kind: "loaves" | "jars"): void {
  const m = h.m;
  m.use(ink, PAT.plain).box(u, 0.1, 0.1, w + 0.3, 0.62, 0.24);
  h.window(u, 0.78, w, 1.35, { frame: ink, bars: 3, rails: 0, sill: false, glow: 1.3 });
  const line = m.line;
  m.line = 0.5;
  for (let i = 0; i < Math.floor(w / 0.32); i++) {
    const x = u - w / 2 + 0.2 + i * 0.32;
    m.use(goods[i % goods.length]!, PAT.flat);
    if (kind === "loaves") m.ball(x, 0.9, 0.12, 0.13, 0.09, 0.08, 6, 4);
    else m.box(x, 0.8, 0.11, 0.17, 0.22 + 0.1 * (i % 3), 0.06);
  }
  m.line = line;
}

function columns(h: House, xs: readonly number[], z: number, y0: number, y1: number, r: number, ink: Ink): void {
  for (const x of xs) {
    h.m.at(x, 0, z).use(ink).lathe([[r * 1.35, y0], [r * 1.35, y0 + 0.14], [r, y0 + 0.2], [r * 0.86, y1 - 0.2], [r * 1.3, y1 - 0.1], [r * 1.3, y1], [0, y1]], 9).pop();
  }
}

function rail(h: House, pts: readonly V3[], ink: Ink, every = 0.4, high = 0.85): void {
  const m = h.m;
  m.use(ink, PAT.plain);
  const line = m.line;
  m.line = 0.55;
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i]!, pts[i + 1]!];
    m.rod([a[0], a[1] + high, a[2]], [b[0], b[1] + high, b[2]], 0.045, 0.045, 4);
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / every));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      m.rod(p, [p[0], p[1] + high, p[2]], 0.028, 0.028, 4, false);
    }
  }
  m.line = line;
}

export const builders: Builders = {
  hall(h) {
    const { m, hw, hd } = h;
    h.footing(I.stone, 0.25).walls(0, ROOM, I.stone, PAT.stone).walls(ROOM, 5.3, I.lime, PAT.plain);
    h.upper();
    m.use(I.stone).box(0, ROOM, 0, 9.3, 0.18, 6.3).box(0, 5.2, 0, 9.5, 0.24, 6.5);
    for (const x of [-hw, hw]) for (const z of [-hd, hd]) m.box(x * 0.985, ROOM + 0.18, z * 0.98, 0.42, 2.5, 0.42);
    m.use(I.slate, PAT.slates).hip(9, 6, 5.42, 1.9, 0.4, 4.4);
    h.on("front", 0, () => {
      h.door(0, 1.7, 2.1, I.blue, { double: true, light: false, frame: I.stone, lamp: false }).lamp(-1.25, 1.8).lamp(1.25, 1.8);
      for (const u of [-3.3, -2.15, 2.15, 3.3]) h.window(u, 0.75, 0.75, 1.65, { arch: false, rails: 2, frame: I.stone });
    });
    h.on("front", 3, () => {
      for (const u of [-3.4, -1.95, 1.95, 3.4]) h.window(u, 3.25, 0.8, 1.45, { rails: 2 });
      h.window(0, 3.0, 1.1, 1.9, { arch: true, bars: 1, rails: 1, sill: false });
    });
    for (const s of ["left", "right"] as const) {
      h.on(s, 0, () => { for (const u of [-1.6, 1.6]) h.window(u, 0.75, 0.8, 1.6, { rails: 2, frame: I.stone }); });
      h.on(s, 3, () => { for (const u of [-1.6, 0, 1.6]) h.window(u, 3.25, 0.75, 1.4, { rails: 2 }); });
    }
    // The balcony, for speeches.
    h.upper();
    m.use(I.stone).box(0, 2.62, hd + 0.5, 2.9, 0.16, 1);
    for (const x of [-1.2, 1.2]) m.box(x, 2.3, hd + 0.3, 0.2, 0.34, 0.5);
    rail(h, [[-1.4, 2.78, hd + 0.05], [-1.4, 2.78, hd + 0.94], [1.4, 2.78, hd + 0.94], [1.4, 2.78, hd + 0.05]], I.iron, 0.28, 0.7);
    // The clock tower.
    h.upper();
    m.use(I.lime).box(0, 5.3, 1.55, 2.3, 3.5, 2.3);
    m.use(I.stone).box(0, 6.05, 1.55, 2.5, 0.16, 2.5).box(0, 8.75, 1.55, 2.7, 0.2, 2.7);
    m.use(I.slate, PAT.slates).at(0, 0, 1.55).hip(2.3, 2.3, 8.95, 0.7, 0.3, 1.1, 1.1).pop();
    m.at(0, 9.6, 1.55, Math.PI / 8);
    m.use(I.paper);
    for (let i = 0; i < 8; i++) m.rod([Math.sin(i * Q / 2) * 0.48, 0, Math.cos(i * Q / 2) * 0.48], [Math.sin(i * Q / 2) * 0.48, 0.85, Math.cos(i * Q / 2) * 0.48], 0.05, 0.05, 4, false);
    m.use(I.ochre).lathe([[0.3, 0.12], [0.26, 0.3], [0.12, 0.52], [0, 0.55]], 8);
    m.use(I.teal).lathe([[0.72, 0.82], [0.66, 0.95], [0.44, 1.4], [0.1, 1.72], [0.05, 2.1], [0, 2.1]], 8);
    m.pop();
    m.at(0, 0, 1.55).use(I.iron, PAT.flat).rod([0, 11.6, 0], [0, 12.7, 0], 0.03).pop();
    h.upper();
    m.at(0, 7.45, 1.55 + 1.15);
    m.use(I.stone).at(0, 0, 0).push(new Matrix4().makeRotationX(Q)).lathe([[0.98, 0], [0.98, 0.09], [0.86, 0.1]], 24).pop().pop();
    m.use(I.paper, PAT.flat).push(new Matrix4().makeRotationX(Q)).lathe([[0.88, 0.07], [0, 0.07]], 24).pop();
    m.use(I.key, PAT.flat);
    m.line = 0.3;
    for (let i = 0; i < 12; i++) m.push(new Matrix4().makeRotationZ((i * Math.PI) / 6)).box(0, 0.64, 0.085, i % 3 ? 0.045 : 0.08, 0.16, 0.02).pop();
    const pivot = h.where(0, 0, 0.1);
    m.tag = [2, h.index, 1, 0];
    m.solid([[-0.055, -0.1, 0.1], [0.055, -0.1, 0.1], [0.03, 0.46, 0.1], [-0.03, 0.46, 0.1], [-0.055, -0.1, 0.12], [0.055, -0.1, 0.12], [0.03, 0.46, 0.12], [-0.03, 0.46, 0.12]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    m.tag = [3, h.index, 1, 0];
    m.solid([[-0.035, -0.14, 0.13], [0.035, -0.14, 0.13], [0.02, 0.7, 0.13], [-0.02, 0.7, 0.13], [-0.035, -0.14, 0.15], [0.035, -0.14, 0.15], [0.02, 0.7, 0.15], [-0.02, 0.7, 0.15]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
    m.pop();
    m.line = 0.8;
    clock.x = pivot.x; clock.y = pivot.y; clock.z = pivot.z;
    const vane = h.where(0, 12.5, 1.55);
    weathercock.x = vane.x; weathercock.y = vane.y; weathercock.z = vane.z;
    h.upper();
    m.tag = [4, h.index, 1, 0];
    m.at(0, 12.45, 1.55).use(I.ochre, PAT.flat).box(0, 0, 0, 0.05, 0.05, 1.1).box(0, -0.06, 0.55, 0.05, 0.18, 0.2, 1, 0.1).box(0, 0.02, -0.35, 0.05, 0.34, 0.4, 1, 0.5).pop();
    h.upper();
    h.chimney(-3.4, -1.6, 6, 1.9, 0.7, I.stone, 2).chimney(3.4, -1.6, 6, 1.9, 0.7, I.stone, 2, false);
    // Steps up from the square.
    h.fixed();
    m.use(I.stone).box(0, -0.9, hd + 0.35, 3, 0.95, 0.7).box(0, -0.9, hd + 0.65, 3.6, 0.8, 0.7);
  },

  bakery(h) {
    const { m, hw, hd } = h;
    h.footing(I.brick).walls(0, ROOM, I.lime, PAT.plain).walls(ROOM, 4.7, I.lime, PAT.plain);
    gabled(h, "x", 4.6, 2.5, I.tile, PAT.tiles, I.lime, PAT.plain, 0.4);
    h.on("front", 0, () => {
      shopfront(h, 1.45, 2.7, I.red, [I.bread, I.straw, I.bread], "loaves");
      h.door(-1.35, 1, 2.05, I.red, { light: true });
      awning(h, 0.55, 2.72, 5.4, I.red);
      h.hanging(-2.9, 2.75, I.paper, (g) => {
        // A cottage loaf.
        g.use(I.bread, PAT.flat).ball(0, -0.1, 0, 0.26, 0.16, 0.06, 8, 4).ball(0, 0.1, 0, 0.16, 0.13, 0.06, 8, 4);
      }, 0.85);
    });
    h.on("front", 3, () => { for (const u of [-2, 0, 2]) h.window(u, 3.15, 0.85, 1.1, { shutters: I.green, flowers: u ? I.red : undefined }); });
    h.on("left", 0, () => {
      h.window(-1.6, 0.95, 0.9, 1.2, { shutters: I.green });
      h.window(1.5, 0.95, 0.9, 1.2, { shutters: I.green });
    });
    h.on("left", 3, () => {
      h.board("bakery", 0, 2.75, 3.6, I.red, false);
      h.window(-1.2, 3.75, 0.8, 1.05, { shutters: I.green, sill: false }).window(1.2, 3.75, 0.8, 1.05, { shutters: I.green, sill: false });
      h.window(0, 5.35, 0.62, 0.8, { arch: true, rails: 0 });
    });
    h.on("back", 3, () => { for (const u of [-1.8, 1.8]) h.window(u, 3.1, 0.8, 1.1); });
    // The oven has its own round house at the back, and the biggest chimney on the square.
    h.fixed();
    m.at(1.1, 0, -hd).use(I.brick, PAT.brick).lathe([[1.55, -1], [1.55, 1.3], [1.4, 1.9], [0.95, 2.45], [0.3, 2.7], [0, 2.7]], 10, 1, 0.8, Q, Q * 3).pop();
    h.chimney(1.1, -hd - 0.25, 0, 7.6, 1.15, I.brick, 2);
    h.easel(hw - 0.95, hd + 0.62, I.paper, true);
    h.fixed();
    h.sack(-hw - 0.45, 0, 1.3).sack(-hw - 0.42, 0, 0.7, 0.9).barrel(-hw - 0.5, 0, -1.6);
    m.use(I.wood).box(-hw - 0.45, 0, -0.35, 0.5, 0.9, 1, 1, 1);
  },

  store(h) {
    const { m, hw, hd } = h;
    h.footing().walls(0, ROOM, I.cream, PAT.boards).walls(ROOM, 4.3, I.cream, PAT.boards);
    // A mansard, slated blue, with the attic full of stock.
    h.upper();
    m.use(I.paper).box(0, 4.22, 0, 7.5, 0.18, 6.5);
    m.use(I.slate, PAT.slates).hip(7, 6, 4.4, 1.9, 0.18, 5.4, 4.4);
    m.use(I.slate, PAT.slates).hip(5.4, 4.4, 6.24, 0.55, 0.1, 2, 0);
    h.on("front", 0, () => {
      h.window(-1.75, 0.8, 2.2, 1.35, { frame: I.green, bars: 3, rails: 0, sill: false });
      h.window(1.75, 0.8, 2.2, 1.35, { frame: I.green, bars: 3, rails: 0, sill: false });
      m.use(I.green).box(-1.75, 0.1, 0.1, 2.5, 0.6, 0.24).box(1.75, 0.1, 0.1, 2.5, 0.6, 0.24);
      h.door(0, 0.95, 2.1, I.green, { light: true, lamp: false });
      awning(h, 0, 2.75, 6.4, I.green, 1.25);
    });
    h.on("front", 3, () => {
      h.board("store", 0, 2.78, 4.6, I.green, false);
      for (const u of [-2.3, 0, 2.3]) h.window(u, 3.35, 0.85, 0.75, { rails: 0 });
    });
    h.on("right", 0, () => {
      h.window(1.3, 0.85, 1.7, 1.25, { frame: I.green, bars: 2 });
      h.board("tea", -1.25, 1.35, 1.9, I.ochre, true);
    });
    h.on("right", 3, () => {
      h.board("store", 0, 2.7, 4.4, I.green, false);
      for (const u of [-1.7, 0, 1.7]) h.window(u, 3.35, 0.8, 0.75, { rails: 0 });
    });
    h.on("left", 0, () => h.window(0, 0.9, 1.1, 1.1));
    for (const u of [-1.6, 1.6]) dormer(h, u, 4.6, hd + 0.02, I.paper, I.slate);
    dormer(h, hw - 0.02, 4.6, 0.8, I.paper, I.slate, 1.1, Q);
    dormer(h, hw - 0.02, 4.6, -1.2, I.paper, I.slate, 1.1, Q);
    h.chimney(-1.5, -1, 6.2, 1.4, 0.65, I.brick, 2);
    h.easel(1.05, hd + 0.62, I.green, false);
    h.fixed();
    // Stock out on the pavement along the south wall.
    h.crate(hw + 0.5, 0, 1.9, 0.6, 0.42, 0.8, 0, I.red).crate(hw + 0.5, 0, 1.0, 0.6, 0.42, 0.8, 0, I.green).crate(hw + 0.52, 0, 0.1, 0.6, 0.42, 0.7, 0.1, I.orange);
    h.barrel(hw + 0.5, 0, -0.8).barrel(hw + 0.55, 0, -1.6, I.oak, 0.9);
    m.use(I.pale).rod([hw + 0.35, 0, -2.2], [hw + 0.12, 1.5, -2.3], 0.03).rod([hw + 0.42, 0, -2.4], [hw + 0.12, 1.55, -2.5], 0.03);
    m.use(I.straw).box(hw + 0.36, 0, -2.2, 0.16, 0.34, 0.3, 0.4).box(hw + 0.42, 0, -2.42, 0.16, 0.34, 0.3, 0.4);
  },

  press(h) {
    const { m, hw, hd } = h;
    h.footing().walls(0, ROOM, I.brick, PAT.brick).walls(ROOM, 4.9, I.brick, PAT.brick);
    // Saw-tooth north lights: the outline says works, not home.
    h.upper();
    const teeth = 3;
    const deep = 5.5 / teeth;
    for (let i = 0; i < teeth; i++) {
      const z0 = -hd + i * deep;
      const z1 = z0 + deep;
      m.use(I.slate, PAT.slates).face([[-hw - 0.15, 4.9, z0], [-hw - 0.15, 6.35, z1], [hw + 0.15, 6.35, z1], [hw + 0.15, 4.9, z0]]);
      m.use(I.brick, PAT.brick).face([[hw, 4.9, z1], [hw, 4.9, z0], [hw, 6.32, z1]]).face([[-hw, 4.9, z0], [-hw, 4.9, z1], [-hw, 6.32, z1]]);
      m.use(I.paper).box(0, 4.85, z1 - 0.04, 6.3, 1.55, 0.1);
      m.at(0, 0, z1 + 0.01);
      for (const u of [-2, -0.7, 0.7, 2]) h.window(u, 5.05, 1.05, 1.05, { bars: 1, rails: 1, sill: false, glow: 0 });
      m.pop();
    }
    h.on("front", 0, () => {
      h.window(-1.6, 0.7, 1.9, 1.75, { bars: 3, rails: 2, frame: I.stone });
      h.window(1.75, 0.7, 1.5, 1.75, { bars: 2, rails: 2, frame: I.stone });
      h.door(0.35, 0.95, 2.05, I.navy, { light: true });
    });
    h.on("front", 3, () => {
      h.board("press", 0, 2.72, 5.4, I.navy, false);
      for (const u of [-1.9, 0, 1.9]) h.window(u, 3.55, 1.1, 1, { frame: I.stone });
    });
    h.on("right", 0, () => {
      h.window(-1.35, 0.7, 1.9, 1.75, { bars: 3, rails: 2, frame: I.stone });
      h.window(1.35, 0.7, 1.9, 1.75, { bars: 3, rails: 2, frame: I.stone });
    });
    h.on("right", 3, () => {
      h.board("press", 0, 2.72, 5, I.navy, false);
      for (const u of [-1.5, 0, 1.5]) h.window(u, 3.55, 1, 1, { frame: I.stone });
    });
    h.on("left", 0, () => h.window(0, 0.8, 1.6, 1.5, { bars: 2, rails: 2 }));
    h.chimney(-hw + 0.5, -hd + 0.5, 4.9, 2.9, 0.6, I.brick, 1);
    // Paper on the pavement: two rolls and yesterday's bundles.
    h.easel(1.15, hd + 0.62, I.red, false);
    h.fixed();
    for (const [z, y] of [[-1.75, 0.38], [-0.95, 0.38], [-1.35, 1.03]] as const) {
      m.push(new Matrix4().makeTranslation(hw + 0.55, y, z), new Matrix4().makeRotationZ(Q));
      m.use(I.paper).lathe([[0.02, -0.42], [0.37, -0.42], [0.37, 0.42], [0.02, 0.42]], 12);
      m.use(I.wood, PAT.flat).lathe([[0, -0.44], [0.07, -0.44], [0.07, 0.44], [0, 0.44]], 6).pop();
    }
    for (let i = 0; i < 4; i++) m.use(i % 2 ? I.lime : I.paper, PAT.boards).box(hw + 0.45, i * 0.19, 1.6, 0.44, 0.18, 0.6);
    m.use(I.red, PAT.flat).box(hw + 0.45, 0, 1.6, 0.46, 0.77, 0.05);
  },

  clinic(h) {
    const { m, hw, hd } = h;
    h.footing(I.stone).walls(0, ROOM, I.paper, PAT.plain).walls(ROOM, 4.6, I.sky, PAT.boards);
    h.upper();
    m.use(I.paper).box(0, 4.55, 0, 6.5, 0.16, 6);
    m.use(I.slateLight, PAT.slates).hip(6, 5.5, 4.7, 2, 0.4, 1.4);
    m.use(I.paper).box(0, ROOM - 0.05, 0, 6.12, 0.14, 5.62);
    h.on("front", 0, () => {
      // A glass porch to wait in, and the lamp that means ask at any hour.
      h.door(0, 1, 2.05, I.blue, { light: false, lamp: false, hood: I.slateLight });
      m.use(I.iron, PAT.flat).box(0.95, 2.3, 0.3, 0.05, 0.05, 0.6);
      m.use(I.red, PAT.lamp).ball(0.95, 2.05, 0.55, 0.17, 0.2, 0.17, 8, 5);
      for (const u of [-1.9, 1.9]) h.window(u, 0.9, 1, 1.25, { shutters: I.sky });
    });
    h.on("front", 3, () => { for (const u of [-1.7, 0, 1.7]) h.window(u, 3.1, 0.85, 1.05, { frame: I.paper }); });
    h.on("left", 0, () => {
      h.window(-1.45, 0.9, 1.05, 1.25, { shutters: I.blue, flowers: I.rose });
      h.window(1.45, 0.9, 1.05, 1.25, { shutters: I.blue, flowers: I.rose });
    });
    h.on("left", 3, () => {
      h.board("clinic", 0, 2.68, 2.6, I.paper, true);
      for (const u of [-1.6, 0, 1.6]) h.window(u, 3.3, 0.8, 0.95);
    });
    h.on("right", 3, () => h.window(0, 3.1, 1, 1));
    h.chimney(1.6, -1.4, 5.4, 1.7, 0.6, I.lime, 1);
    h.easel(0.95, hd + 0.62, I.paper, true);
    h.fixed();
    // Herbs in a frame under the south windows.
    m.use(I.oak).box(-hw - 0.55, 0, 0, 0.7, 0.26, 3.6);
    m.use(I.sage, PAT.bloom);
    for (let i = 0; i < 9; i++) m.ball(-hw - 0.55 + ((i % 3) - 1) * 0.15, 0.32, -1.5 + i * 0.38, 0.17, 0.16 + 0.05 * (i % 2), 0.17, 5, 3);
  },

  library(h) {
    const { m, hd } = h;
    h.footing(I.stone, 0.2).walls(0, ROOM, I.lime, PAT.plain).walls(ROOM, 3.5, I.lime, PAT.plain);
    h.upper();
    m.use(I.stone).box(0, 3.4, 0, 7.9, 0.2, 5.9);
    m.use(I.teal, PAT.slates).hip(7.5, 5.5, 3.58, 1.25, 0.3, 3.4, 1.4);
    // A glass lantern to read under.
    m.at(0, 4.75, 0, Math.PI / 8).use(I.paper).drum([[1.05, 0], [1.05, 0.9]], 8).use([0.5, 0, 0, 0.2], PAT.glass);
    for (let i = 0; i < 8; i++) m.at(0, 0, 0, (i + 0.5) * Q / 2).box(0, 0.12, 0.985, 0.6, 0.66, 0.06).pop();
    m.use(I.teal, PAT.slates).lathe([[1.22, 0.86], [1.2, 0.98], [0.85, 1.4], [0.3, 1.66], [0.06, 1.72], [0.05, 2.05], [0, 2.05]], 10).pop();
    h.on("front", 0, () => {
      h.door(0, 1.25, 2.2, I.green, { double: true, lamp: false });
      for (const u of [-2.75, 2.75]) h.window(u, 0.7, 1.05, 1.75, { rails: 3, bars: 1, frame: I.stone });
    });
    for (const s of ["left", "right"] as const) h.on(s, 0, () => { for (const u of [-1.4, 1.4]) h.window(u, 0.7, 1, 1.75, { rails: 3, frame: I.stone }); });
    // Four columns and a pediment: the town once had ideas about itself.
    h.fixed();
    m.use(I.stone).box(0, -1, hd + 0.62, 4.5, 1.12, 1.25).box(0, -1, hd + 0.9, 5, 0.98, 1.4);
    columns(h, [-1.85, 1.85], hd + 0.95, 0.12, 2.6, 0.17, I.paper);
    columns(h, [-0.95, 0.95], hd + 0.95, 0.12, 2.6, 0.17, I.paper);
    h.upper();
    m.use(I.stone).box(0, 2.6, hd + 0.6, 4.4, 0.62, 1.2);
    m.at(0, 0, hd + 0.6, 0).use(I.lime);
    m.solid([[-2.3, 3.22, 0.62], [2.3, 3.22, 0.62], [0, 4.3, 0.62], [-2.3, 3.22, -1.6], [2.3, 3.22, -1.6], [0, 4.3, -1.6]], [[0, 1, 2], [0, 3, 5, 2], [1, 4, 5, 2]]);
    m.use(I.teal, PAT.slates).at(0, 0, -0.4, Q).gable(2.2, 4.4, 3.3, 1.08, 0.12, 0.16).pop().pop();
    m.at(0, 0, hd + 1.2);
    h.board("library", 0, 2.68, 3.2, I.stone, true);
    m.pop();
    h.chimney(-2.9, -1.7, 3.6, 1.9, 0.6, I.stone, 1);
    h.easel(2.9, hd + 1.0, I.teal, false);
    h.fixed();
    h.barrel(3.2, 0, hd + 0.5, I.teal, 0.7);
  },

  smithy(h) {
    const { m, hw, hd } = h;
    h.footing(I.stoneDark).walls(0, ROOM, I.stoneDark, PAT.stone);
    gabled(h, "x", ROOM, 2.3, I.rust, PAT.boards, I.tar, PAT.planks, 0.5);
    // A louvred vent along the ridge, and two panes let into the slope.
    h.upper();
    m.use(I.tar, PAT.boards).box(0.9, ROOM + 1.95, 0, 2.3, 0.85, 0.9);
    m.at(0.9, 0, 0).use(I.rust, PAT.boards).gable(2.3, 0.9, ROOM + 2.75, 0.4, 0.09, 0.2).pop();
    for (const x of [-1.0, 2.6]) {
      const [y, z] = [ROOM + 2.3 * 0.48 + 0.16, -hd * 0.52];
      const [dy, dz] = [2.3 * 0.17, hd * 0.17];
      for (const [w, up, ink, pat] of [[0.62, 0, I.iron, PAT.flat], [0.52, 0.03, [0.6, 0, 0, 0.3], PAT.glass]] as const) {
        const k = w / 0.62;
        m.use(ink as Ink, pat).face([[x + w, y - dy * k + up, z - dz * k], [x - w, y - dy * k + up, z - dz * k], [x - w, y + dy * k + up, z + dz * k], [x + w, y + dy * k + up, z + dz * k]]);
      }
    }
    // Doors wide enough for a cart, on the lane side.
    h.on("front", 0, () => {
      m.use(I.key, PAT.flat).box(-0.6, 0.1, 0.02, 3.2, 2.35, 0.06);
      m.use(I.orange, PAT.lamp).box(-1.2, 0.5, 0.03, 0.9, 0.7, 0.08);
      m.use(I.tar, PAT.planks);
      m.at(-2.2, 0.1, 0.1, -0.9).box(-0.75, 0, 0, 1.5, 2.3, 0.08).pop();
      m.at(1, 0.1, 0.1, 0.9).box(0.75, 0, 0, 1.5, 2.3, 0.08).pop();
      h.lamp(2.7, 1.8);
    });
    h.on("back", 0, () => {
      h.window(-1.75, 0.95, 1.5, 1.1, { bars: 3, rails: 1, frame: I.iron });
      h.window(0.35, 0.95, 1.5, 1.1, { bars: 3, rails: 1, frame: I.iron });
      // Horseshoes, for want of anywhere else to hang them.
      m.use(I.iron, PAT.flat);
      m.line = 0.45;
      for (let i = 0; i < 4; i++) {
        const [cx, cy] = [-0.7 - (i % 2) * 0.02, 0.9 + i * 0.36];
        for (let k = 0; k < 6; k++) {
          const [a, b] = [0.6 + k * 0.32 * 1.25, 0.6 + (k + 1) * 0.32 * 1.25].map((t) => t + Math.PI * 1.02);
          m.rod([cx + Math.cos(a!) * 0.13, cy - Math.sin(a!) * 0.13, 0.06], [cx + Math.cos(b!) * 0.13, cy - Math.sin(b!) * 0.13, 0.06], 0.028, 0.028, 4);
        }
      }
      m.line = 0.8;
    });
    h.on("back", 3, () => h.board("smithy", -0.7, 2.62, 1.9, I.tar, false));
    // The great tapered stack at the end.
    h.upper();
    m.use(I.brick, PAT.brick).box(-hw + 0.3, 0, 0.2, 2.2, 3.4, 2.2, 0.62).box(-hw + 0.3, 3.4, 0.2, 1.36, 3.6, 1.36, 0.8);
    m.use(I.stone).box(-hw + 0.3, 6.95, 0.2, 1.35, 0.18, 1.35);
    const top = h.where(-hw + 0.3, 7.4, 0.2);
    h.yard.flues.push({ build: h.index, x: top.x, y: top.y, z: top.z, size: 1.2 });
    h.easel(1.7, hd + 0.62, I.tar, false);
    h.fixed();
    // Anvil on a stump, a wheel waiting for its rim, the coal.
    m.use(I.oak).at(hw + 1.2, 0, -1.7).lathe([[0.34, 0], [0.3, 0.5], [0, 0.5]], 8).pop();
    m.use(I.iron).box(hw + 1.2, 0.5, -1.7, 0.2, 0.18, 0.3).box(hw + 1.2, 0.68, -1.7, 0.24, 0.16, 0.72, 1, 0.9);
    for (const [x, z, t] of [[-0.9, -hd - 0.32, 0.12], [2.6, -hd - 0.28, -0.1]] as const) {
      m.push(new Matrix4().makeTranslation(x, 0.62, z), new Matrix4().makeRotationY(Math.PI), new Matrix4().makeRotationX(-0.18), new Matrix4().makeRotationZ(t));
      m.use(I.wood);
      for (let i = 0; i < 12; i++) {
        const [a, b] = [(i * Math.PI) / 6, ((i + 1) * Math.PI) / 6];
        m.rod([Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0], [Math.cos(b) * 0.58, Math.sin(b) * 0.58, 0], 0.05, 0.05, 4, false);
        if (i % 2) m.rod([0, 0, 0], [Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0], 0.026, 0.026, 4, false);
      }
      m.ball(0, 0, 0, 0.11, 0.11, 0.11, 6, 3).pop();
    }
    m.use(I.key).ball(hw + 0.9, 0, 0.9, 0.85, 0.5, 0.7, 7, 4);
    h.barrel(hw + 0.5, 0, -hd + 0.4, I.iron);
  },

  tavern(h) {
    const { m, hw, hd } = h;
    h.footing(I.stoneDark).walls(0, ROOM, I.cream, PAT.plain).walls(ROOM, 4.6, I.brick, PAT.boards);
    gambrel(h, 4.55, I.slate, PAT.slates, I.brick, PAT.boards);
    h.upper();
    m.use(I.paper).box(0, 4.46, 0, 9.3, 0.14, 6.3);
    for (const x of [-2.9, 0, 2.9]) dormer(h, x, 4.75, hd + 0.05, I.paper, I.slate, 1.2);
    h.on("front", 0, () => {
      h.door(0, 1.1, 2.05, I.navy, { light: true, lamp: false }).lamp(-0.95, 1.95).lamp(0.95, 1.95);
      for (const s of [-1, 1]) {
        // Bays, so that anyone can see who's in.
        m.at(s * 2.75, 0, 0);
        m.use(I.navy).drum([[1.15, 0.1], [1.15, 0.8]], 8, Q / 4);
        h.upper();
        m.use(I.navy).drum([[1.22, 2.2], [0.9, 2.42], [0, 2.44]], 8, Q / 4);
        h.wall("front");
        for (const t of [-Q / 2, 0, Q / 2]) { m.at(0, 0, 0, t).move(0, 0, 1.0); h.window(0, 0.82, 0.68, 1.36, { frame: I.paper, sill: false, glow: t ? 0 : 1.5 }); m.pop().pop(); }
        m.pop();
      }
    });
    h.on("front", 3, () => {
      h.board("tavern", 0, 2.62, 3.5, I.navy, false);
      for (const u of [-3.4, -1.7, 0, 1.7, 3.4]) h.window(u, 3.3, 0.75, 0.95, { shutters: u ? I.cream : undefined, rails: 0 });
      h.hanging(4.15, 2.6, I.cream, (g) => {
        // A rope with no one on it.
        g.use(I.oak, PAT.flat);
        for (let i = 0; i < 9; i++) {
          const [a, b] = [i / 9, (i + 1) / 9].map((t) => [(t - 0.5) * 0.7, 0.18 - Math.sin(t * Math.PI) * 0.36, 0] as V3);
          g.rod(a!, b!, 0.035, 0.035, 4);
        }
      }, 0.9);
    });
    for (const s of ["left", "right"] as const) {
      h.on(s, 0, () => h.window(-1, 0.9, 0.9, 1.15, { shutters: I.navy }).window(1.3, 0.9, 0.9, 1.15, { shutters: I.navy }));
      h.on(s, 3, () => { for (const u of [-1.5, 1.5]) h.window(u, 3.15, 0.8, 1.05); h.window(0, 5.2, 0.8, 0.85, { arch: true, rails: 0, glow: 0 }); });
    }
    h.chimney(-3.7, -0.4, 5.6, 2.3, 0.8, I.brick, 3).chimney(3.7, -0.4, 5.6, 2.3, 0.8, I.brick, 2, true);
    h.easel(0.98, hd + 0.98, I.navy, false);
    h.fixed();
    h.barrel(-1.25, 0, hd + 0.42).barrel(1.32, 0, hd + 0.4, I.oak, 0.92);
    for (const s of [-1, 1]) m.use(I.wood).box(s * (hw + 0.55), 0.42, 0.6, 0.4, 0.07, 1.8).box(s * (hw + 0.55), 0, -0.1, 0.34, 0.42, 0.08).box(s * (hw + 0.55), 0, 1.3, 0.34, 0.42, 0.08);
  },

  netloft(h) {
    const { m, hw, hd } = h;
    h.footing(I.stoneDark).walls(0, ROOM, I.tar, PAT.planks).walls(ROOM, 3.7, I.tar, PAT.planks);
    gabled(h, "z", 3.65, 2.9, I.slateLight, PAT.slates, I.tar, PAT.planks, 0.3);
    h.on("front", 0, () => {
      h.door(-0.2, 1.9, 2.1, I.teal, { double: true, frame: I.stone });
      h.window(2.15, 0.95, 0.75, 0.9, { frame: I.paper });
      h.window(-2.3, 0.95, 0.75, 0.9, { frame: I.paper });
    });
    h.on("front", 3, () => {
      m.use(I.paper).box(0, 3.62, 0.03, 1.36, 1.72, 0.07);
      m.use(I.teal, PAT.planks).box(0, 3.7, 0.06, 1.15, 1.56, 0.09);
      m.use(I.oak).box(0, 5.75, 0.8, 0.16, 0.16, 1.7);
      m.use(I.straw, PAT.flat).rod([0, 5.75, 1.5], [0, 3.3, 1.5], 0.025, 0.025, 4);
      m.use(I.iron, PAT.flat).ball(0, 5.65, 1.5, 0.12, 0.12, 0.06, 6, 4);
      m.use(I.sand).at(0, 2.75, 1.5).lathe([[0.2, 0], [0.26, 0.2], [0.2, 0.44], [0.05, 0.56], [0, 0.56]], 7).pop();
    });
    h.on("left", 0, () => h.window(0, 1, 0.9, 0.9));
    // Nets over the rails, corks and pots by the wall.
    h.fixed();
    m.line = 0.5;
    for (const s of [-1, 1]) {
      const x = s * (hw + 0.75);
      m.use(I.oak).rod([x, 0, -hd + 0.3], [x, 1.9, -hd + 0.3], 0.05).rod([x, 0, hd - 0.4], [x, 1.9, hd - 0.4], 0.05).rod([x, 1.86, -hd + 0.2], [x, 1.86, hd - 0.3], 0.045);
      const n = h.yard.nets;
      n.thing();
      n.line = 0.5;
      n.push(m.m).use(s < 0 ? I.rust : I.teal, PAT.net).sheet([x + 0.28, 0.35, hd - 0.7], [x + 0.28, 0.35, -hd + 0.5], [x, 1.88, -hd + 0.5], [x, 1.88, hd - 0.7]);
      n.sheet([x - 0.25, 0.7, hd - 0.7], [x - 0.25, 0.7, -hd + 0.5], [x, 1.88, -hd + 0.5], [x, 1.88, hd - 0.7]).pop();
      m.use(I.red, PAT.flat);
      for (let i = 0; i < 6; i++) m.use(i % 2 ? I.red : I.straw, PAT.flat).ball(x + 0.28, 0.36, -hd + 0.6 + i * 0.6, 0.09, 0.09, 0.09, 6, 4);
    }
    m.line = 0.8;
    for (let i = 0; i < 3; i++) h.crate(-hw + 0.7 + i * 0.75 + (i > 0 ? 3.0 : 0), 0, hd + 0.42, 0.66, 0.36, 0.5);
  },

  boatyard(h) {
    const { m, hw, hd } = h;
    h.footing(I.stoneDark).walls(0, ROOM, I.sage, PAT.boards, 9, 6.5, ["front"]);
    // A barrel roof on ribs, the front left open for hulls.
    h.upper();
    const seg = 8;
    const arc = (i: number, r = 0): V3 => {
      const a = Math.PI - (i / seg) * Math.PI;
      return [Math.cos(a) * (hw + 0.25 + r), ROOM - 0.1 + Math.sin(a) * (2.35 + r), 0];
    };
    m.use(I.blue, PAT.boards);
    for (let i = 0; i < seg; i++) {
      const [a, b] = [arc(i, 0.1), arc(i + 1, 0.1)];
      const [c, d] = [arc(i, 0), arc(i + 1, 0)];
      const f = hd + 0.35;
      m.solid([[a[0], a[1], -f], [b[0], b[1], -f], [b[0], b[1], f], [a[0], a[1], f], [c[0], c[1], -f], [d[0], d[1], -f], [d[0], d[1], f], [c[0], c[1], f]], [[0, 1, 2, 3], [4, 5, 6, 7], [2, 3, 7, 6], [0, 1, 5, 4]]);
    }
    for (const z of [hd - 0.02, -hd + 0.02]) {
      m.use(I.sage, PAT.planks);
      const pts: V3[] = [];
      for (let i = 0; i <= seg; i++) { const p = arc(i, -0.05); pts.push([p[0] * 0.965, p[1], z]); }
      m.crease = false;
      m.face(z > 0 ? pts.slice().reverse() : pts);
      m.crease = true;
    }
    h.on("front", 0, () => {
      m.use(I.sage, PAT.planks);
      for (const s of [-1, 1]) m.box(s * 3.9, 0, -0.06, 1.2, ROOM, 0.12);
      m.use(I.teal, PAT.planks);
      for (const s of [-1, 1]) m.box(s * 3.55, 0.1, 0.12, 1.7, 2.25, 0.08);
      m.use(I.iron, PAT.flat).box(0, 2.4, 0.16, 8.8, 0.07, 0.07);
      h.lamp(-2.45, 1.9);
      const at = h.where(0, 1, 1);
      h.yard.glows.push({ build: h.index, x: at.x, y: at.y, z: at.z, r: 3.4, strength: 0.9, inside: false });
    });
    h.on("front", 3, () => {
      h.board("boatyard", 0, 2.72, 4.9, I.paper, true);
      h.window(-1.2, 3.55, 0.8, 0.75, { sill: false, rails: 0 }).window(0, 3.55, 0.8, 0.95, { sill: false, rails: 0 }).window(1.2, 3.55, 0.8, 0.75, { sill: false, rails: 0 });
    });
    for (const s of ["left", "right"] as const) h.on(s, 0, () => { for (const u of [-1.8, 0.2, 2.1]) h.window(u, 1.1, 1.1, 0.9, { bars: 2 }); });
    // The hull that's always nearly finished.
    h.fixed();
    m.at(0, 0.55, 0.3, 0);
    hull(h, 5.2, 1.7, 0.95, I.pale, I.pale, true);
    m.pop();
    m.use(I.oak);
    for (const z of [-1.4, 0.3, 1.9]) m.box(0, 0.1, z, 1.7, 0.4, 0.16);
    m.use(I.stone, PAT.flat).box(0, -0.6, 0, 8.7, 0.7, 6.3);
    // Timber stacked in the dry by the wall.
    for (let i = 0; i < 9; i++) m.use(i % 2 ? I.pale : I.wood).box(hw + 0.6 + (i % 3) * 0.26, Math.floor(i / 3) * 0.2, -0.4, 0.22, 0.17, 4.4);
    m.use(I.key).at(-hw - 0.75, 0, -1.8).lathe([[0.3, 0], [0.34, 0.45], [0, 0.45]], 8).pop();
  },

  weavers(h) {
    const { m, hw, hd } = h;
    h.footing().walls(0, ROOM, I.sage, PAT.plain).walls(ROOM, 4.8, I.lime, PAT.plain);
    // A saltbox: short in front, long behind.
    h.upper();
    const top = 6.7;
    m.use(I.lime);
    for (const s of [1, -1]) m.face((s > 0 ? [[hw, 4.75, hd], [hw, 4.75, -hd], [hw, top, 0.75]] : [[-hw, 4.75, -hd], [-hw, 4.75, hd], [-hw, top, 0.75]]) as V3[]);
    m.use(I.tile, PAT.tiles);
    const a = hw + 0.35;
    m.solid([[-a, 4.45, hd + 0.35], [a, 4.45, hd + 0.35], [a, top, 0.75], [-a, top, 0.75], [-a, 4.6, hd + 0.4], [a, 4.6, hd + 0.4], [a, top + 0.16, 0.75], [-a, top + 0.16, 0.75]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [3, 0, 4, 7]]);
    m.solid([[-a, 3.5, -hd - 0.9], [a, 3.5, -hd - 0.9], [a, top, 0.75], [-a, top, 0.75], [-a, 3.65, -hd - 0.95], [a, 3.65, -hd - 0.95], [a, top + 0.16, 0.75], [-a, top + 0.16, 0.75]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [3, 0, 4, 7]]);
    m.use([0.6, 0, 0, 0.3], PAT.glass).solid([[-1.6, 5.05, 2.62], [1.6, 5.05, 2.62], [1.6, 6.05, 1.6], [-1.6, 6.05, 1.6], [-1.6, 5.15, 2.68], [1.6, 5.15, 2.68], [1.6, 6.15, 1.66], [-1.6, 6.15, 1.66]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [3, 0, 4, 7]]);
    h.on("front", 0, () => {
      h.door(-0.2, 0.95, 2.05, I.blue, { hood: I.tile });
      h.window(-2.1, 0.9, 1, 1.2, { shutters: I.blue });
      h.window(1.95, 0.9, 1.3, 1.2, { bars: 2, frame: I.paper, flowers: I.orange });
    });
    // The long window she weaves by.
    h.on("front", 3, () => h.window(0, 3.05, 5, 1.15, { bars: 7, rails: 1, frame: I.oak }));
    for (const s of ["left", "right"] as const) {
      h.on(s, 0, () => h.window(0.4, 0.95, 0.9, 1.1, { shutters: I.blue }));
      h.on(s, 3, () => h.window(0.6, 3.2, 1.5, 0.95, { bars: 2, frame: I.oak }));
    }
    h.chimney(-2.3, -0.9, 4.6, 2.6, 0.65, I.brick, 1);
    // Vats, and the week's colours hung out to dry.
    h.easel(0.75, hd + 0.62, I.straw, true);
    h.fixed();
    [I.blue, I.red, I.ochre].forEach((dye, i) => {
      m.at(-hw - 0.75, 0, -1.7 + i * 1.05).use(I.oak, PAT.planks).lathe([[0.4, 0], [0.44, 0.66], [0.38, 0.66], [0.38, 0.56]], 9).use(dye, PAT.water).lathe([[0.39, 0.57], [0, 0.57]], 9).pop();
    });
  },

  mill(h) {
    const { m } = h;
    h.footingRound(3.2, I.stoneDark);
    const seg = 10;
    const wall = (r: number, y0: number, y1: number, r1: number, ink: Ink) => {
      m.use(ink);
      for (let s = 0; s < seg; s++) {
        const [a0, a1] = [((s - 0.5) / seg) * Math.PI * 2, ((s + 0.5) / seg) * Math.PI * 2];
        const mid = (a0 + a1) / 2;
        if (y0 < ROOM) h.bearing(mid); else h.upper();
        m.crease = false;
        const at = (a: number, q: number, y: number): V3 => [Math.sin(a) * q, y, Math.cos(a) * q];
        m.face([at(a0, r, y0), at(a1, r, y0), at(a1, r1, y1), at(a0, r1, y1)]);
        if (y0 < ROOM) { const f = m.fine; m.bit(); m.face([at(a1, r - 0.2, y0), at(a0, r - 0.2, y0), at(a0, r1 - 0.2, y1), at(a1, r1 - 0.2, y1)]); m.fine = f; }
        m.crease = true;
      }
    };
    wall(2.95, 0, ROOM, 2.68, I.lime);
    wall(2.68, ROOM, 8.2, 2.05, I.lime);
    h.on("front", 0, () => { m.move(0, 0, -0.06); h.door(0, 1, 2, I.red, { hood: I.slate }); m.pop(); }, 6, 5.62);
    for (const [t, y, r] of [[0, 3.4, 2.62], [0, 5.9, 2.36], [Q, 3.6, 2.6], [-Q, 4.6, 2.5], [Q * 0.6, 6.2, 2.32]] as const) {
      h.upper();
      m.at(0, 0, 0, t).tilt(0, y, r * 0.985, -0.11, 0, 0);
      h.window(0, 0, 0.62, 0.9, { arch: true, rails: 0, glow: 0.5 });
      m.pop().pop();
    }
    // The gallery the miller sets the sails from.
    h.upper();
    m.use(I.wood, PAT.plain).lathe([[2.5, 2.92], [3.55, 2.92], [3.55, 3.05], [2.6, 3.05]], 14);
    const ring: V3[] = [];
    for (let i = 0; i <= 14; i++) ring.push([Math.sin((i / 14) * Math.PI * 2) * 3.45, 3.05, Math.cos((i / 14) * Math.PI * 2) * 3.45]);
    rail(h, ring, I.paper, 0.75, 0.8);
    // The cap, shaped like a boat turned over.
    h.upper();
    m.at(0, 8.15, 0).use(I.navy, PAT.boards).lathe([[2.3, 0], [2.32, 0.3], [2.05, 1.1], [1.35, 1.85], [0.5, 2.25], [0, 2.3]], 12, 0.96, 1.1);
    m.use(I.ochre, PAT.flat).ball(0, 2.35, 0, 0.16, 0.16, 0.16, 6, 4).pop();
    m.use(I.oak).rod([0, 8.95, 1.6], [0, 9.05, 3.35], 0.2, 0.16, 7);
    const hub = h.where(0, 9.05, 3.2);
    sails.x = hub.x; sails.y = hub.y; sails.z = hub.z;
    m.tag = [1, h.index, 1, 0];
    m.use(I.red).at(0, 9.05, 3.2).ball(0, 0, 0, 0.3, 0.3, 0.26, 8, 5);
    for (let i = 0; i < 4; i++) {
      m.push(new Matrix4().makeRotationZ(i * Q + 0.35));
      m.use(I.oak).box(0, 0, 0.02, 0.14, 5.3, 0.14, 0.6);
      m.line = 0.5;
      m.use(I.paper, PAT.plain);
      m.push(new Matrix4().makeRotationY(0.16));
      m.sheet([0.1, 1.1, 0], [1.15, 1.1, 0], [1.15, 5.15, 0], [0.1, 5.15, 0]);
      m.use(I.oak, PAT.flat);
      for (let k = 0; k <= 6; k++) m.box(0.52, 1.08 + k * 0.67, 0.02, 1.32, 0.05, 0.05);
      m.box(1.17, 1.08, 0.02, 0.05, 4.08, 0.05).box(0.62, 1.08, 0.02, 0.04, 4.08, 0.04);
      m.pop().pop();
      m.line = 0.8;
    }
    m.pop();
    h.fixed();
    h.sack(1.5, 0, 3.15).sack(2, 0, 2.85, 0.9).sack(1.8, 0.45, 3.0, 0.8);
    m.at(-2.1, 0.62, 2.75, -0.5).push(new Matrix4().makeRotationX(Q - 0.25)).use(I.stoneDark).lathe([[0.14, -0.1], [0.62, -0.1], [0.62, 0.1], [0.14, 0.1]], 14).pop().pop();
    const flue = h.where(-0.9, 10.4, -1);
    h.yard.flues.push({ build: h.index, x: flue.x, y: flue.y, z: flue.z, size: 0.4 });
  },

  farm(h) {
    const { m, hw, hd } = h;
    h.footing(I.stoneDark).walls(0, ROOM, I.pink, PAT.plain).walls(ROOM, 4.3, I.pink, PAT.plain);
    gabled(h, "x", 4.2, 2.35, I.ochre, PAT.thatch, I.pink, PAT.plain, 0.55);
    h.on("front", 0, () => {
      h.door(0, 1, 2, I.green, { hood: I.ochre });
      for (const u of [-2.4, 2.3]) h.window(u, 0.9, 1.05, 1.15, { shutters: I.green });
    });
    h.on("front", 3, () => { for (const u of [-2.4, 0, 2.4]) h.window(u, 2.95, 0.85, 0.9, { sill: true }); });
    h.on("right", 3, () => h.window(0, 3, 0.85, 0.95));
    h.chimney(-3.1, 0, 5.4, 1.9, 0.75, I.stoneDark, 1).chimney(3.1, 0, 5.4, 1.9, 0.75, I.stoneDark, 2, false);
    // The barn leans on the house, or the other way about.
    h.fixed();
    m.at(-hw - 2, 0, -0.4);
    m.use(I.red, PAT.planks).box(0, -1, 0, 3.9, 3.5, 4.2);
    m.face([[-1.95, 2.5, 2.1], [1.95, 2.5, 2.1], [0, 4.2, 2.1]]).face([[1.95, 2.5, -2.1], [-1.95, 2.5, -2.1], [0, 4.2, -2.1]]);
    m.at(0, 0, 0, Q).use(I.slate, PAT.boards).gable(4.2, 3.9, 2.5, 1.7, 0.12, 0.3).pop();
    m.use(I.paper).box(0, 0, 2.12, 2.1, 2.2, 0.06);
    m.use(I.red, PAT.planks).box(-0.5, 0.06, 2.15, 0.92, 2.05, 0.06).box(0.5, 0.06, 2.15, 0.92, 2.05, 0.06);
    m.use(I.paper, PAT.flat);
    for (const s of [-0.5, 0.5]) m.rod([s - 0.42, 0.1, 2.2], [s + 0.42, 2.05, 2.2], 0.045, 0.045, 4);
    m.use(I.key, PAT.flat).box(0, 2.6, 2.1, 0.8, 0.8, 0.05);
    m.pop();
    // Hay, a trough, and a cart with one good wheel.
    m.at(hw + 1.9, 0, -0.8).use(I.straw, PAT.thatch).lathe([[1.25, -0.4], [1.4, 0.6], [1.25, 1.4], [0.7, 2.2], [0.1, 2.7], [0, 2.7]], 10).use(I.oak).rod([0, 2.6, 0], [0, 3.1, 0], 0.05).pop();
    m.use(I.stone).box(-2.6, 0, hd + 0.45, 1.5, 0.45, 0.55);
    m.use(I.blue, PAT.water).face([[-3.27, 0.452, hd + 0.66], [-1.93, 0.452, hd + 0.66], [-1.93, 0.452, hd + 0.24], [-3.27, 0.452, hd + 0.24]]);
  },

  light(h) {
    const { m } = h;
    h.footingRound(2.75, I.stone);
    const seg = 14;
    const bands: readonly (readonly [number, number, Ink])[] = [[0, ROOM, I.paper], [ROOM, 4.6, I.red], [4.6, 6.6, I.paper], [6.6, 8.6, I.red], [8.6, 10.2, I.paper]];
    const r = (y: number) => 2.4 - 0.95 * (y / 10.2) ** 0.8;
    for (const [y0, y1, ink] of bands) {
      m.use(ink);
      if (y0 >= ROOM) { h.upper(); m.lathe([[r(y0), y0], [r((y0 + y1) / 2), (y0 + y1) / 2], [r(y1), y1]], seg, 1, 1, -Math.PI / seg, Math.PI * 2 - Math.PI / seg); continue; }
      for (let s = 0; s < seg; s++) {
        const [a0, a1] = [((s - 0.5) / seg) * Math.PI * 2, ((s + 0.5) / seg) * Math.PI * 2];
        h.bearing((a0 + a1) / 2);
        m.crease = false;
        const at = (a: number, q: number, y: number): V3 => [Math.sin(a) * q, y, Math.cos(a) * q];
        m.face([at(a0, r(0), 0), at(a1, r(0), 0), at(a1, r(y1), y1), at(a0, r(y1), y1)]);
        const f = m.fine; m.bit();
        m.face([at(a1, r(0) - 0.22, 0), at(a0, r(0) - 0.22, 0), at(a0, r(y1) - 0.22, y1), at(a1, r(y1) - 0.22, y1)]);
        m.fine = f;
        m.crease = true;
      }
    }
    h.on("front", 0, () => { m.move(0, 0, -0.08); h.door(0, 0.95, 2, I.green, {}); m.pop(); }, 5, 4.7);
    for (const [t, y] of [[Q, 3.6], [0, 5.4], [Q, 7.4], [Q * 0.4, 9]] as const) {
      h.upper();
      m.at(0, 0, 0, t).tilt(0, y, r(y) - 0.03, -0.09, 0, 0);
      h.window(0, 0, 0.5, 0.75, { arch: true, rails: 0, glow: 0 });
      m.pop().pop();
    }
    h.upper();
    m.use(I.iron, PAT.plain).lathe([[1.4, 10.0], [2.05, 10.25], [2.05, 10.4], [1, 10.4]], seg);
    const ring: V3[] = [];
    for (let i = 0; i <= 12; i++) ring.push([Math.sin((i / 12) * Math.PI * 2) * 1.95, 10.4, Math.cos((i / 12) * Math.PI * 2) * 1.95]);
    rail(h, ring, I.iron, 0.5, 0.75);
    h.upper();
    m.use(I.red).lathe([[1.15, 10.4], [1.15, 10.85], [1.05, 10.85]], 10);
    m.use(I.straw, PAT.lamp).lathe([[1.02, 10.85], [1.02, 12.1]], 10);
    m.use(I.iron, PAT.flat);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; m.rod([Math.sin(a) * 1.05, 10.85, Math.cos(a) * 1.05], [Math.sin(a) * 1.05, 12.1, Math.cos(a) * 1.05], 0.04, 0.04, 4, false); }
    m.use(I.red).lathe([[1.35, 12.05], [1.25, 12.25], [0.8, 12.8], [0.2, 13.15], [0.16, 13.35], [0, 13.4]], 12);
    m.use(I.iron, PAT.flat).rod([0, 13.3, 0], [0, 14.2, 0], 0.03);
    const lamp = h.where(0, 11.45, 0);
    beacon.x = lamp.x; beacon.y = lamp.y; beacon.z = lamp.z;
    // The keeper's store, tucked behind.
    h.fixed();
    m.at(0, 0, -3).use(I.lime).box(0, -1.4, 0, 3, 3.5, 2.2);
    m.use(I.lime).face([[1.5, 2.1, 1.1], [1.5, 2.1, -1.1], [1.5, 3.1, 0]]).face([[-1.5, 2.1, -1.1], [-1.5, 2.1, 1.1], [-1.5, 3.1, 0]]);
    m.use(I.slate, PAT.slates).gable(3, 2.2, 2.1, 1, 0.1, 0.25);
    m.at(1.5, 0, 0, Q).use(I.green, PAT.planks).box(0, 0, 0.02, 0.8, 1.8, 0.08).pop().pop();
    const flue = h.where(0, 3.6, -3);
    h.yard.flues.push({ build: h.index, x: flue.x, y: flue.y, z: flue.z, size: 0.4 });
  },

  cot1(h) {
    const { m, hw, hd } = h;
    h.footing().walls(0, ROOM, I.lime, PAT.plain);
    // Capstan Cottage: when the Prudence broke her back they turned her over and moved in.
    h.upper();
    m.use(I.oak).box(0, ROOM - 0.08, 0, 6.1, 0.16, 5.5);
    m.push(new Matrix4().makeTranslation(0, ROOM + 2.2, 0), new Matrix4().makeRotationY(Q), new Matrix4().makeRotationZ(Math.PI));
    hull(h, 7.6, 5.7, 2.2, I.navy, I.red, false);
    m.pop();
    h.on("front", 0, () => {
      h.door(0.2, 0.95, 2, I.ochre, {});
      h.window(-1.65, 0.95, 0.85, 1, { shutters: I.navy, flowers: I.red });
      h.window(1.85, 1, 0.7, 0.9, { shutters: undefined, arch: false });
    });
    for (const s of ["left", "right"] as const) h.on(s, 0, () => h.window(0, 1, 0.9, 0.95, { shutters: I.navy }));
    h.chimney(-1.5, -0.6, 3.6, 2.1, 0.55, I.brick, 1);
    h.fixed();
    m.at(hw + 1.35, 0, hd - 0.4).use(I.oak, PAT.planks).lathe([[0.42, 0], [0.42, 0.12], [0.24, 0.24], [0.22, 0.75], [0.38, 0.86], [0.38, 1.08], [0, 1.1]], 9);
    for (let i = 0; i < 4; i++) m.rod([Math.sin(i * Q + 0.4) * 0.3, 0.97, Math.cos(i * Q + 0.4) * 0.3], [Math.sin(i * Q + 0.4) * 1.05, 0.97, Math.cos(i * Q + 0.4) * 1.05], 0.045, 0.035, 5);
    m.pop();
  },

  cot2(h) {
    const { m } = h;
    h.footing().walls(0, ROOM, I.ochre, PAT.plain).walls(ROOM, 4.5, I.ochre, PAT.plain);
    gabled(h, "z", 4.4, 2.6, I.slate, PAT.slates, I.ochre, PAT.plain, 0.35);
    h.on("front", 0, () => {
      h.door(-1.2, 0.95, 2, I.blue, { light: true });
      h.window(1.05, 0.9, 1.5, 1.2, { bars: 2, frame: I.paper });
    });
    h.on("front", 3, () => {
      for (const u of [-1.2, 1.2]) h.window(u, 3, 0.85, 1.05, { flowers: I.blue });
      h.window(0, 5.05, 0.65, 0.85, { arch: true, rails: 0 });
      m.use(I.paper).solid([[-2.95, 4.3, 0.36], [-2.7, 4.3, 0.36], [0, 7.15, 0.36], [0, 6.9, 0.36], [-2.95, 4.3, 0.4], [-2.7, 4.3, 0.4], [0, 7.15, 0.4], [0, 6.9, 0.4]], [[4, 5, 7, 6]]);
      m.solid([[2.95, 4.3, 0.36], [2.7, 4.3, 0.36], [0, 7.15, 0.36], [0, 6.9, 0.36], [2.95, 4.3, 0.4], [2.7, 4.3, 0.4], [0, 7.15, 0.4], [0, 6.9, 0.4]], [[5, 4, 6, 7]]);
    });
    for (const s of ["left", "right"] as const) h.on(s, 3, () => h.window(0, 3, 0.8, 0.95));
    h.chimney(1.6, -1.2, 4.6, 2.6, 0.6, I.brick, 2);
  },

  cot3(h) {
    const { m, hd } = h;
    h.footing().walls(0, ROOM, I.sky, PAT.plain).walls(ROOM, 4.7, I.sky, PAT.plain);
    h.upper();
    m.use(I.paper).box(0, 4.62, 0, 5.9, 0.14, 5.4);
    m.use(I.tile, PAT.tiles).hip(5.5, 5, 4.74, 1.95, 0.4, 1.2);
    h.on("front", 0, () => {
      h.door(0, 0.95, 2, I.red, { light: true });
      for (const u of [-1.75, 1.75]) h.window(u, 0.9, 0.9, 1.2, { shutters: I.paper });
    });
    h.on("front", 3, () => { for (const u of [-1.7, 0, 1.7]) h.window(u, 3.1, 0.75, 1.05, { shutters: u ? I.paper : undefined }); });
    for (const s of ["left", "right"] as const) h.on(s, 3, () => h.window(0, 3, 0.8, 0.95));
    h.chimney(0, 0, 6.1, 1.6, 0.8, I.brick, 3);
    // A porch on two posts, and something climbing it.
    h.fixed();
    m.use(I.paper).rod([-0.95, 0, hd + 0.85], [-0.95, 2.3, hd + 0.85], 0.06).rod([0.95, 0, hd + 0.85], [0.95, 2.3, hd + 0.85], 0.06);
    h.wall("front");
    m.use(I.tile, PAT.tiles).solid([[-1.2, 2.55, hd], [1.2, 2.55, hd], [-1.2, 2.3, hd + 1.05], [1.2, 2.3, hd + 1.05], [-1.2, 2.65, hd], [1.2, 2.65, hd], [-1.2, 2.4, hd + 1.05], [1.2, 2.4, hd + 1.05]], [[4, 5, 7, 6], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]);
  },

  cot4(h) {
    const { m, hw } = h;
    h.footing().walls(0, ROOM, I.rose, PAT.plain).walls(ROOM, 4.3, I.rose, PAT.plain);
    gabled(h, "x", 4.2, 2.3, I.slateLight, PAT.slates, I.rose, PAT.plain, 0.35);
    for (const x of [-1.3, 1.3]) dormer(h, x, 4.35, 1.95, I.paper, I.slateLight, 1.15);
    h.on("front", 0, () => {
      h.door(1.35, 0.95, 2, I.green, { hood: I.slateLight });
      h.window(-1.1, 0.9, 1.05, 1.2, { bars: 1, flowers: I.straw }).window(0.33, 0.9, 0.5, 1.2, { bars: 0 });
    });
    h.on("front", 3, () => { for (const u of [-1.4, 1.4]) h.window(u, 2.95, 0.8, 0.95); });
    for (const s of ["left", "right"] as const) h.on(s, 3, () => h.window(0, 3, 0.8, 0.95));
    h.chimney(hw - 0.35, 0, 4.4, 3.2, 0.62, I.brick, 1);
    // Ivy up the corner; it has been spoken to.
    h.on("front", 0, () => {
      m.use([0.6, 0, 0.8, 0.03], PAT.leaves);
      for (let i = 0; i < 6; i++) m.ball(-2.35 + (i % 2) * 0.35, 0.5 + i * 0.36, 0.05, 0.42 - i * 0.03, 0.4, 0.14, 7, 4);
    });
  },

  cot5(h) {
    const { m, hw, hd } = h;
    h.footing(I.stone).walls(0, ROOM, I.paper, PAT.boards);
    gambrel(h, ROOM, I.sage, PAT.slates, I.paper, PAT.boards, 5.5, 5, 1.25, 0.7);
    // A walk on the ridge, for looking out to sea from.
    h.upper();
    m.use(I.paper).box(0.4, 4.45, 0, 2.6, 0.12, 1.9);
    rail(h, [[-0.85, 4.57, 0.9], [1.65, 4.57, 0.9], [1.65, 4.57, -0.9], [-0.85, 4.57, -0.9], [-0.85, 4.57, 0.9]], I.paper, 0.4, 0.75);
    m.use(I.oak).rod([1.2, 4.57, 0.4], [1.2, 5.7, 0.4], 0.04);
    m.use(I.ochre).rod([0.95, 5.55, 0.65], [1.5, 5.85, 0.1], 0.07, 0.1, 6);
    for (const x of [-1.5]) dormer(h, x, 2.85, hd - 0.05, I.paper, I.sage, 1.15);
    dormer(h, 1.5, 2.85, hd - 0.05, I.paper, I.sage, 1.15);
    h.on("front", 0, () => {
      h.door(0, 0.95, 2, I.teal, { hood: I.sage });
      for (const u of [-1.75, 1.75]) h.window(u, 0.9, 0.9, 1.1, { shutters: I.teal });
    });
    for (const s of ["left", "right"] as const) h.on(s, 0, () => h.window(0, 0.95, 0.95, 1.05, { shutters: I.teal }));
    h.chimney(-hw + 0.3, 0, 0.5, 5.2, 0.8, I.stone, 1);
  },

  cot6(h) {
    const { m, hw } = h;
    h.footing(I.stoneDark).walls(0, ROOM - 0.2, I.stone, PAT.stone);
    // Turf on the roof. In a dry June someone has to go up and water it.
    gabled(h, "x", ROOM - 0.25, 1.75, [0.38, 0, 0.7, 0], PAT.thatch, I.stone, PAT.stone, 0.45);
    h.upper();
    m.use(I.rose, PAT.bloom);
    m.line = 0.3;
    for (let i = 0; i < 14; i++) {
      const [x, t] = [(h.rnd() - 0.5) * 6.6, h.rnd()];
      m.use(i % 3 ? I.straw : I.rose, PAT.bloom).ball(x, ROOM - 0.02 + (1 - t) * 1.7, t * 2.4 + 0.1, 0.09, 0.09, 0.09, 5, 3);
    }
    m.line = 0.8;
    h.on("front", 0, () => {
      h.door(-0.3, 1, 1.9, I.orange, {});
      h.window(-2.35, 0.85, 0.8, 0.9, { shutters: I.orange });
      h.window(1.35, 0.85, 0.8, 0.9, { shutters: I.orange }).window(2.7, 0.85, 0.65, 0.9);
    });
    for (const s of ["left", "right"] as const) h.on(s, 0, () => h.window(0, 0.9, 0.8, 0.9));
    h.chimney(-hw + 0.45, 0, 2.6, 2.3, 0.75, I.stone, 1).chimney(hw - 0.45, 0, 2.6, 2.3, 0.75, I.stone, 1, false);
    h.fixed();
    for (let i = 0; i < 12; i++) m.use(i % 2 ? I.pale : I.wood).push(new Matrix4().makeTranslation(-hw - 0.5, 0.12 + Math.floor(i / 4) * 0.22, -1.2 + (i % 4) * 0.24 + (Math.floor(i / 4) % 2) * 0.12), new Matrix4().makeRotationZ(Q)).lathe([[0, -0.3], [0.12, -0.3], [0.12, 0.3], [0, 0.3]], 6).pop();
  },
};

/** An open boat, bow towards +z, sitting on y = 0. Ribs only when she's unfinished. */
export function hull(h: { m: House["m"] }, long: number, beam: number, deep: number, ink: Ink, strake: Ink, bare: boolean): void {
  const m = h.m;
  const n = 10;
  const at = (i: number): { z: number; w: number; y0: number; y1: number } => {
    const t = i / n;
    const fine = Math.sin((0.24 + t * 0.76) * Math.PI) ** 0.6;
    return { z: (t - 0.5) * long, w: (beam / 2) * (t > 0.985 ? 0.02 : fine), y0: 0.16 * deep * (Math.abs(t - 0.45) * 2) ** 2.2, y1: deep * (1 + 0.24 * (Math.abs(t - 0.4) * 1.8) ** 2) };
  };
  const line = m.line;
  const crease = m.crease;
  m.crease = false;
  const ring = (i: number): V3[] => {
    const s = at(i);
    const mid = s.y0 + (s.y1 - s.y0) * 0.45;
    const lip = s.y0 + (s.y1 - s.y0) * 0.8;
    return [[-s.w, s.y1, s.z], [-s.w * 0.98, lip, s.z], [-s.w * 0.8, mid, s.z], [0, s.y0, s.z], [s.w * 0.8, mid, s.z], [s.w * 0.98, lip, s.z], [s.w, s.y1, s.z]];
  };
  const skin = (from: number, to: number, cover: Ink, inner: boolean) => {
    m.use(cover, PAT.boards);
    for (let i = 0; i < n; i++) {
      if (bare && i > 5 && !inner) continue;
      const [a, b] = [ring(i), ring(i + 1)];
      for (let k = from; k < to; k++) {
        const quad: V3[] = [a[k]!, a[k + 1]!, b[k + 1]!, b[k]!];
        if (inner) m.face(quad.map(([x, y, z]) => [x * 0.93, y + (k > 1 && k < 4 ? 0.05 : 0), z * 0.98] as V3).reverse()); else m.face(quad);
      }
    }
  };
  skin(1, 5, ink, false);
  skin(0, 1, strake, false);
  skin(5, 6, strake, false);
  if (!bare) skin(0, 6, I.pale, true);
  // Transom.
  const s = at(0);
  m.crease = true;
  m.use(ink).face([[-s.w, s.y1, s.z], [-s.w * 0.8, s.y0 + (s.y1 - s.y0) * 0.45, s.z], [0, s.y0, s.z], [s.w * 0.8, s.y0 + (s.y1 - s.y0) * 0.45, s.z], [s.w, s.y1, s.z]].reverse() as unknown as V3[]);
  m.use(I.oak, PAT.flat);
  m.line = 0.6;
  for (let i = 0; i < n; i++) for (const k of [0, 6]) m.rod(ring(i)[k]!, ring(i + 1)[k]!, 0.04, 0.04, 4, false);
  if (bare) for (let i = 1; i < n; i++) { const r = ring(i); for (let k = 0; k < 6; k++) m.rod(r[k]!, r[k + 1]!, 0.04, 0.04, 4, false); }
  m.rod(ring(n)[3]!, [0, at(n).y1 + 0.08, at(n).z], 0.05, 0.05, 4);
  m.line = line;
  m.crease = crease;
}

/** Things the scene turns, where they turn about, in the world. Filled in as they're built. */
export const clock = { x: 0, y: 0, z: 0 };
export const weathercock = { x: 0, y: 0, z: 0 };
export const sails = { x: 0, y: 0, z: 0 };
export const beacon = { x: 0, y: 0, z: 0 };
