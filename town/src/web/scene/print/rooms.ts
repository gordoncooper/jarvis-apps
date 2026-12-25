// What's under each roof. The furniture stands where the map's indoor spots expect it: a table between
// the three who stand, chairs along the right, a bed in the back left corner.

import { Matrix4 } from "three";
import { I, type Ink } from "./inks.ts";
import type { Builder, Builders, House } from "./kit.ts";
import { PAT } from "./mesher.ts";

const Q = Math.PI / 2;
const BOOKS: readonly Ink[] = [I.red, I.blue, I.ochre, I.green, I.navy, I.brick, I.cream];
const JARS: readonly Ink[] = [I.ochre, I.red, I.teal, I.cream, I.green, I.blue];

interface Plan { floor?: Ink; floorPat?: number; table?: Ink; bed?: Ink; second?: Ink; rug?: Ink; chairs?: Ink; hearth?: Ink | null }

/** The parts most rooms have, set out to match the map's spots. */
function furnish(h: House, p: Plan): { tx: number; tz: number; tw: number; td: number } {
  const { hw, hd } = h;
  const k = h.place.id === "mill" || h.place.id === "light" ? 0.55 : 0.68;
  h.floor(p.floor ?? I.pale, p.floorPat ?? PAT.planks);
  if (p.rug) h.rug(hw * 0.05, hd * 0.12, hw * 1.05, hd * 0.75, p.rug);
  const x0 = -hw * 0.4;
  const x1 = hw * 0.3 - 0.44;
  const z0 = -hd * 0.2 + 0.4;
  const z1 = hd * 0.35 - 0.4;
  const t = { tx: (x0 + x1) / 2, tz: (z0 + z1) / 2, tw: x1 - x0, td: Math.max(0.42, z1 - z0) };
  if (p.table) h.table(t.tx, t.tz, t.tw, t.td, p.table);
  const seat = p.chairs ?? I.wood;
  h.chair(hw * k, hd * 0.2, -Q, seat, true).chair(hw * k, -hd * 0.35, -Q, seat).chair(-hw * k, hd * 0.25, Q, seat);
  if (p.bed) h.bed(-hw * k, -hd * 0.4, Q, p.bed, PAT.check);
  if (p.second) h.bed(0, -hd * k, 0, p.second, PAT.check);
  if (p.hearth !== null) h.hearth(hw * 0.52, -hd + 0.42, 0, p.hearth ?? I.brick, 1.2);
  return t;
}

const top = 0.91;

/** A lamp on the table, so there is something to see by. */
function lamp(h: House, x: number, y: number, z: number): void {
  h.m.at(x, y, z).use(I.ochre).lathe([[0.09, 0], [0.09, 0.05], [0.05, 0.1], [0.06, 0.14]], 7).use(I.straw, PAT.lamp).lathe([[0.06, 0.14], [0.08, 0.22], [0.04, 0.34], [0, 0.34]], 7).pop();
}

const cottage = (p: Plan, extra: Builder): Builder => (h) => {
  const t = furnish(h, p);
  lamp(h, t.tx, top, t.tz);
  h.m.use(I.lime, PAT.flat).at(t.tx - 0.35, top, t.tz).lathe([[0.12, 0], [0.14, 0.02], [0, 0.02]], 8).pop();
  extra(h);
};

export const rooms: Builders = {
  hall(h) {
    const t = furnish(h, { floor: I.stone, floorPat: PAT.check, table: I.oak, rug: I.red, chairs: I.brick, bed: I.blue });
    const { m, hw, hd } = h;
    lamp(h, t.tx, top, t.tz);
    m.use(I.paper, PAT.flat).box(t.tx + 0.5, top, t.tz, 0.5, 0.03, 0.34).box(t.tx - 0.5, top, t.tz + 0.05, 0.36, 0.05, 0.28);
    h.shelves(-hw + 0.5, 1.2, Q, 1.8, 1.9, BOOKS, "books");
    for (const x of [0.4, 1.2]) for (const z of [1.7]) h.chair(x, z, Math.PI, I.oak);
    m.use(I.ochre).box(0, 1.4, -hd + 0.2, 0.9, 0.6, 0.05);
  },
  bakery(h) {
    const t = furnish(h, { floor: I.stone, floorPat: PAT.check, table: I.pale, hearth: null, bed: I.red });
    const { m, hw, hd } = h;
    // Dough, flour and what's come out already.
    m.use(I.flour, PAT.flat);
    for (let i = 0; i < 3; i++) m.ball(t.tx - 0.6 + i * 0.34, top + 0.05, t.tz + 0.08, 0.14, 0.09, 0.12, 7, 4);
    m.use(I.bread, PAT.flat);
    for (let i = 0; i < 4; i++) m.ball(t.tx + 0.5 + (i % 2) * 0.28, top + 0.06, t.tz - 0.1 + Math.floor(i / 2) * 0.24, 0.12, 0.09, 0.1, 7, 4);
    m.use(I.wood).push(new Matrix4().makeTranslation(t.tx + 0.05, top + 0.05, t.tz - 0.14), new Matrix4().makeRotationZ(Q)).lathe([[0, -0.3], [0.03, -0.3], [0.03, -0.2], [0.055, -0.2], [0.055, 0.2], [0.03, 0.2], [0.03, 0.3], [0, 0.3]], 7).pop();
    // The oven's mouth.
    m.at(1.1, 0.13, -hd + 0.34).use(I.brick, PAT.brick).box(0, 0, 0, 2.3, 1.95, 0.5);
    m.use(I.key, PAT.flat).box(0, 0.75, 0.2, 0.95, 0.52, 0.12);
    m.use(I.orange, PAT.fire).box(0, 0.78, 0.23, 0.8, 0.3, 0.1);
    m.use(I.iron, PAT.flat).box(0, 1.32, 0.22, 1.15, 0.07, 0.12).pop();
    m.use(I.pale).rod([2.35, 0.15, -hd + 0.6], [2.2, 2.1, -hd + 0.3], 0.03).box(2.35, 0.13, -hd + 0.62, 0.3, 0.42, 0.04);
    h.shelves(hw - 0.4, 0.2, -Q, 2.0, 1.8, [I.bread, I.straw, I.bread], "loaves");
    h.sack(-hw + 0.5, 0.13, 1.6).sack(-hw + 0.52, 0.13, 2.25, 0.9).sack(-hw + 1.05, 0.13, 2.3, 0.85);
    // The counter, towards the street.
    m.use(I.red).box(1.55, 0.13, hd - 1.05, 2.3, 0.95, 0.5).use(I.pale).box(1.55, 1.08, hd - 1.05, 2.45, 0.06, 0.6);
    m.use(I.bread, PAT.flat);
    for (let i = 0; i < 5; i++) m.ball(0.75 + i * 0.36, 1.22, hd - 1.05, 0.15, 0.1, 0.12, 7, 4);
    lamp(h, 2.55, 1.14, hd - 1.05);
  },
  store(h) {
    const t = furnish(h, { floor: I.pale, table: I.oak, hearth: null, bed: I.green });
    const { m, hw, hd } = h;
    lamp(h, t.tx - 0.4, top, t.tz);
    m.use(I.iron, PAT.flat).box(t.tx + 0.35, top, t.tz, 0.3, 0.06, 0.18).rod([t.tx + 0.35, top, t.tz], [t.tx + 0.35, top + 0.34, t.tz], 0.02).box(t.tx + 0.35, top + 0.32, t.tz, 0.5, 0.03, 0.03);
    h.shelves(0.9, -hd + 0.4, 0, 3.2, 2, JARS, "jars").shelves(hw - 0.4, 1, -Q, 1.6, 2, JARS, "jars").shelves(-hw + 0.4, 1.2, Q, 1.9, 2, JARS, "bolts");
    h.barrel(2.2, 0.13, 2.1).barrel(1.5, 0.13, 2.2, I.oak, 0.85).crate(0.6, 0.13, 2.2, 0.6, 0.4, 0.5, 0.1, I.orange).sack(-1.3, 0.13, 2.2);
  },
  press(h) {
    const t = furnish(h, { floor: I.wood, table: I.oak, hearth: null, bed: I.ochre });
    const { m, hw, hd } = h;
    // The press: a flywheel, a bed, and a great deal of iron.
    m.at(1.15, 0.13, 1.5);
    m.use(I.iron).box(0, 0, 0, 1.7, 0.5, 0.9).box(-0.6, 0.5, 0, 0.18, 1.25, 0.8).box(0.6, 0.5, 0, 0.18, 1.25, 0.8).box(0, 1.6, 0, 1.45, 0.22, 0.7);
    m.use(I.red).rod([-0.5, 1.05, 0], [0.5, 1.05, 0], 0.24, 0.24, 10).rod([-0.5, 0.68, 0.1], [0.5, 0.68, 0.1], 0.14, 0.14, 8);
    m.use(I.paper, PAT.flat).box(0, 0.88, 0.5, 0.95, 0.03, 0.6);
    m.push(new Matrix4().makeTranslation(-0.82, 0.95, 0), new Matrix4().makeRotationY(Q));
    m.use(I.red);
    for (let i = 0; i < 12; i++) { const [a, b] = [(i * Math.PI) / 6, ((i + 1) * Math.PI) / 6]; m.rod([Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0], [Math.cos(b) * 0.62, Math.sin(b) * 0.62, 0], 0.05, 0.05, 4, false); if (i % 3 === 0) m.rod([0, 0, 0], [Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0], 0.03, 0.03, 4, false); }
    m.pop().pop();
    // Type cases, sloped to the light, and sheets drying on a line.
    m.at(t.tx, 0, t.tz).use(I.oak).solid([[-0.8, top, 0.2], [0.8, top, 0.2], [0.8, top, -0.2], [-0.8, top, -0.2], [-0.8, top + 0.08, 0.2], [0.8, top + 0.08, 0.2], [0.8, top + 0.3, -0.2], [-0.8, top + 0.3, -0.2]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]).pop();
    m.use(I.key, PAT.flat).rod([-hw + 0.3, 2.1, -hd + 0.6], [hw - 0.3, 2.1, -hd + 0.6], 0.012, 0.012, 4);
    m.use(I.paper, PAT.signDark);
    const s = h.yard.signs.rect.press;
    for (let i = 0; i < 6; i++) {
      const x = -hw + 0.85 + i * 0.86;
      m.face([[x - 0.3, 1.42, -hd + 0.62], [x + 0.3, 1.42, -hd + 0.62], [x + 0.3, 2.08, -hd + 0.62], [x - 0.3, 2.08, -hd + 0.62]], [[s.u0, s.v0 - 0.9 * (s.v1 - s.v0)], [s.u1, s.v0 - 0.9 * (s.v1 - s.v0)], [s.u1, s.v1], [s.u0, s.v1]]);
    }
    for (let i = 0; i < 3; i++) m.use(I.lime, PAT.boards).box(-hw + 0.55, 0.13 + i * 0.22, 1.9, 0.5, 0.2, 0.7);
    lamp(h, t.tx - 0.6, top + 0.2, t.tz - 0.1);
  },
  clinic(h) {
    const t = furnish(h, { floor: I.sky, floorPat: PAT.check, table: I.paper, chairs: I.paper, bed: I.paper, second: I.sky, hearth: null });
    const { m, hw, hd } = h;
    lamp(h, t.tx, top, t.tz);
    h.shelves(hw - 0.4, 0.9, -Q, 1.2, 1.9, [I.sky, I.teal, I.ochre, I.paper], "jars").shelves(1.6, -hd + 0.4, 0, 1.6, 1.9, [I.sky, I.brick, I.paper], "jars");
    m.use(I.sky, PAT.plain).box(-0.95, 0.13, -1.7, 0.05, 1.5, 1.1);
  },
  library(h) {
    const t = furnish(h, { floor: I.oak, table: I.green, rug: I.red, chairs: I.brick, bed: I.green });
    const { m, hw, hd } = h;
    for (const x of [-1.9, -0.3]) h.shelves(x, -hd + 0.4, 0, 1.5, 2.1, BOOKS, "books");
    h.shelves(-hw + 0.4, 1.6, Q, 1.9, 2.1, BOOKS, "books").shelves(hw - 0.4, 1.75, -Q, 1.4, 2.1, BOOKS, "books").shelves(1.9, hd - 0.5, Math.PI, 1.9, 1.3, BOOKS, "books");
    lamp(h, t.tx, top, t.tz);
    m.use(I.paper, PAT.flat).box(t.tx + 0.4, top, t.tz, 0.36, 0.05, 0.26);
  },
  smithy(h) {
    const t = furnish(h, { floor: I.stoneDark, floorPat: PAT.stone, table: I.oak, hearth: null, bed: I.rust });
    const { m, hw, hd } = h;
    m.at(-hw + 0.9, 0.13, hd - 1.1, Q).use(I.brick, PAT.brick).box(0, 0, 0, 1.6, 0.85, 1.2).use(I.orange, PAT.fire).box(0, 0.85, 0.05, 1, 0.16, 0.7).use(I.brick, PAT.brick).box(0, 1.5, -0.3, 1.5, 0.95, 0.7, 0.6).pop();
    m.use(I.oak).at(0.55, 0.13, -0.1).lathe([[0.3, 0], [0.27, 0.45], [0, 0.45]], 8).pop();
    m.use(I.iron).box(0.55, 0.58, -0.1, 0.18, 0.16, 0.28).box(0.55, 0.74, -0.1, 0.22, 0.15, 0.66);
    m.use(I.iron, PAT.flat);
    for (let i = 0; i < 6; i++) m.rod([0.2 + i * 0.34, 1.3, -hd + 0.24], [0.2 + i * 0.34, 1.95, -hd + 0.24], 0.03);
    h.barrel(1.9, 0.13, 2, I.iron);
    lamp(h, t.tx, top, t.tz);
  },
  tavern(h) {
    const t = furnish(h, { floor: I.wood, table: I.oak, chairs: I.oak, bed: I.navy, second: I.red });
    const { m, hw } = h;
    // The bar along the right, bottles behind.
    m.use(I.brick, PAT.planks).box(1.9, 0.13, 1.6, 2.6, 1, 0.5).use(I.oak).box(1.9, 1.13, 1.6, 2.8, 0.07, 0.62);
    h.shelves(hw - 0.4, 1.9, -Q, 1.4, 2, [I.green, I.ochre, I.red, I.teal], "jars");
    for (const [x, z] of [[-2.3, 1.7], [-3.4, 0.4]] as const) { m.at(x, 0.13, z).use(I.oak).lathe([[0.25, 0], [0.06, 0.05], [0.06, 0.66], [0.46, 0.68], [0.46, 0.74], [0, 0.74]], 10).pop(); lamp(h, x, 0.87, z); }
    h.barrel(3.4, 0.13, -2.2).barrel(2.75, 0.13, -2.35, I.oak);
    m.use(I.ochre, PAT.flat);
    for (let i = 0; i < 4; i++) m.at(1.1 + i * 0.42, 1.2, 1.6).lathe([[0.07, 0], [0.07, 0.15], [0, 0.15]], 6).pop();
    lamp(h, t.tx, top, t.tz);
  },
  netloft(h) {
    const t = furnish(h, { floor: I.wood, table: I.oak, bed: I.teal, hearth: null });
    const { m, hw, hd } = h;
    m.use(I.teal, PAT.net).sheet([0.4, 0.5, -hd + 0.5], [2.6, 0.5, -hd + 0.5], [2.7, 2.2, -hd + 0.25], [0.3, 2.2, -hd + 0.25]);
    m.use(I.red, PAT.flat);
    for (let i = 0; i < 7; i++) m.use(i % 2 ? I.red : I.straw, PAT.flat).ball(0.5 + i * 0.34, 0.5, -hd + 0.52, 0.1, 0.1, 0.1, 6, 4);
    m.use(I.straw).at(hw - 0.8, 0.13, 1.5).lathe([[0.36, 0], [0.42, 0.08], [0.36, 0.16], [0.42, 0.24], [0.36, 0.32], [0.2, 0.32], [0.2, 0.1]], 10).pop();
    h.crate(-1.3, 0.13, 1.6, 0.7, 0.4, 0.5).barrel(-hw + 0.5, 0.13, 1.6, I.teal);
    lamp(h, t.tx, top, t.tz);
  },
  boatyard(h) {
    furnish(h, { floor: I.pale, bed: I.blue, hearth: null });
    const { m, hw } = h;
    h.table(hw - 0.7, -1.6, 0.8, 2.2, I.oak);
    m.use(I.iron, PAT.flat);
    for (let i = 0; i < 6; i++) m.box(hw - 0.25, 1.4 + (i % 2) * 0.3, -2.4 + i * 0.34, 0.04, 0.34, 0.1);
    m.at(-hw + 0.8, 0.13, 2).use(I.key).lathe([[0.3, 0], [0.32, 0.4], [0, 0.4]], 8).pop();
    lamp(h, hw - 0.7, top, -2.3);

  },
  weavers(h) {
    const t = furnish(h, { floor: I.pale, table: I.wood, rug: I.blue, bed: I.rose });
    const { m, hw, hd } = h;
    // The loom, warped in three colours.
    m.at(1.2, 0.13, 1.35);
    m.use(I.oak);
    for (const x of [-0.75, 0.75]) for (const z of [-0.5, 0.5]) m.box(x, 0, z, 0.1, 1.5, 0.1);
    m.box(0, 1.42, -0.5, 1.6, 0.1, 0.1).box(0, 1.42, 0.5, 1.6, 0.1, 0.1).box(0, 0.7, 0.5, 1.6, 0.12, 0.12);
    for (const [i, c] of [I.red, I.straw, I.blue, I.straw, I.red].entries()) m.use(c, PAT.flat).box(-0.56 + i * 0.28, 0.78, 0, 0.27, 0.04, 1);
    m.pop();
    h.shelves(-hw + 0.4, 1.7, Q, 1.6, 1.9, [I.red, I.blue, I.ochre, I.rose, I.green], "bolts");
    for (const [i, c] of [I.red, I.blue, I.straw].entries()) m.use(c).ball(-0.6 + i * 0.3, 0.27, hd - 0.7, 0.16, 0.14, 0.16, 7, 4);
    lamp(h, t.tx, top, t.tz);
  },
  mill(h) {
    const t = furnish(h, { floor: I.pale, table: I.oak, bed: I.straw, hearth: null });
    const { m } = h;
    m.at(1.1, 0.13, 1.1).use(I.stone).lathe([[0.7, 0], [0.7, 0.4], [0.1, 0.42]], 12).use(I.stoneDark).lathe([[0.62, 0.44], [0.62, 0.64], [0.1, 0.66]], 12).use(I.oak).rod([0, 0.6, 0], [0, 2.4, 0], 0.1).pop();
    h.sack(-1, 0.13, 1.7).sack(-0.45, 0.13, 1.95, 0.9).sack(-1.35, 0.13, 1.25, 0.9);
    lamp(h, t.tx, top, t.tz);
  },
  farm: cottage({ floor: I.stone, floorPat: PAT.stone, table: I.wood, bed: I.red, second: I.green, chairs: I.oak }, (h) => {
    const { m, hw } = h;
    m.at(-hw + 0.6, 0.13, 1.9).use(I.pale, PAT.planks).lathe([[0.22, 0], [0.16, 0.7], [0, 0.72]], 8).use(I.oak).rod([0, 0.7, 0], [0, 1.2, 0], 0.025).pop();
    h.shelves(hw - 0.4, 1.7, -Q, 1.3, 1.8, [I.sky, I.paper, I.blue], "jars").sack(1.4, 0.13, 2.1).crate(0.6, 0.13, 2.1, 0.6, 0.35, 0.5, 0, I.red);
  }),
  light: cottage({ floor: I.pale, table: I.oak, bed: I.navy, hearth: null }, (h) => {
    h.shelves(0.6, 1.7, Math.PI, 1.2, 1.6, BOOKS, "books").barrel(-1.1, 0.13, 1.4, I.oak);
  }),
  cot1: cottage({ floor: I.wood, table: I.oak, bed: I.navy, second: I.teal, rug: I.blue }, (h) => {
    h.shelves(h.hw - 0.4, 1.6, -Q, 1.1, 1.7, BOOKS, "books");
    h.m.use(I.pale, PAT.flat).at(-1.4, 0.13, 1.7).lathe([[0.3, 0], [0.34, 0.07], [0.3, 0.14], [0.14, 0.14]], 10).pop();
  }),
  cot2: cottage({ floor: I.pale, table: I.wood, bed: I.blue, second: I.ochre, rug: I.ochre, chairs: I.navy }, (h) => { h.shelves(h.hw - 0.4, 1.5, -Q, 1.2, 1.8, JARS, "jars"); }),
  cot3: cottage({ floor: I.wood, table: I.paper, bed: I.rose, second: I.red, rug: I.red, chairs: I.red }, (h) => { h.shelves(-h.hw + 0.4, 1.7, Q, 1.1, 1.8, BOOKS, "books").sack(1.7, 0.13, 1.8, 0.8); }),
  cot4: cottage({ floor: I.oak, table: I.green, bed: I.green, second: I.straw, rug: I.green, chairs: I.green }, (h) => {
    // A gramophone, wound.
    const m = h.m;
    m.use(I.oak).box(1.6, 0.13, 1.6, 0.6, 0.75, 0.5).use(I.ochre).push(new Matrix4().makeTranslation(1.6, 1.0, 1.55), new Matrix4().makeRotationX(0.9)).lathe([[0.03, 0], [0.05, 0.2], [0.12, 0.36], [0.3, 0.5]], 9).lathe([[0.3, 0.5], [0.12, 0.35], [0, 0.2]], 9).pop();
  }),
  cot5: cottage({ floor: I.pale, table: I.oak, bed: I.sky, second: I.teal, rug: I.teal, chairs: I.teal }, (h) => { h.shelves(h.hw - 0.4, 1.6, -Q, 1.1, 1.8, [I.sky, I.paper, I.ochre], "jars").barrel(-1.8, 0.13, 1.7, I.teal, 0.8); }),
  cot6: cottage({ floor: I.stoneDark, floorPat: PAT.stone, table: I.oak, bed: I.orange, second: I.brick, rug: I.orange }, (h) => { h.shelves(-h.hw + 0.4, 1.6, Q, 1.2, 1.7, BOOKS, "books").sack(1.6, 0.13, 1.8).barrel(2.3, 0.13, 1.8); }),
};
