// A person's body, cut from their Look. Big head, big hands, a coat you'd know across the square. All
// the people are one mesh: each vertex says which two bones move it and whose they are.

import { Matrix4 } from "three";
import type { Look } from "../../../town/people.ts";
import { I, separate, shade, type Ink } from "./inks.ts";
import { type Mesher, PAT, type V3 } from "./mesher.ts";

export const BONE = {
  hips: 0, chest: 1, head: 2, armL: 3, foreL: 4, armR: 5, foreR: 6, legL: 7, shinL: 8, legR: 9, shinR: 10, eyes: 11, mouth: 12,
  prop: 13, umbrella: 14, lantern: 15, broom: 16, hammer: 17, spade: 18, book: 19, mug: 20, rod: 21, crate: 22, box: 23,
  smile: 24, browL: 25, browR: 26, blanket: 27, bow: 28,
} as const;
export const BONES = 29;

/** Joints, standing still, in metres for someone of height 1. Left is +x: they face +z. */
export const JOINT = { hip: 0.78, knee: 0.42, shoulder: 1.2, neck: 1.27, head: 1.5, armX: 0.178, legX: 0.095, elbow: 0.27, wrist: 0.24, eyes: 1.505, mouth: 1.4 } as const;
/** Where the hand is from the elbow, arm hanging. */
export const HAND: V3 = [0, -JOINT.wrist - 0.05, 0];

const HR: V3 = [0.178, 0.212, 0.184];
/** Ids from here up are people; the press gives them a bolder line and a margin of bare paper. */
export const FIGURE = 160;

/** A visitor may bring a fiddle; nobody in the cast has one. */
export type Guise = Look & { fiddle?: boolean };

/** Cuts one person into the mesher. `m.detail` says how finely: under 1 the small things are left off too. */
export function figure(m: Mesher, look: Guise, who: number): void {
  const near = m.detail >= 1;
  const g = look.girth;
  const J = JOINT;
  const ax = J.armX * (0.72 + 0.28 * g) + 0.02;
  const lx = J.legX * (0.8 + 0.2 * g);
  const skin = separate(look.skin);
  const hair = separate(look.hairColor);
  const top = separate(look.top);
  const bottom = separate(look.bottom);
  const over = separate(look.overColor ?? "#e8dcc0");
  const hatInk = separate(look.hatColor ?? look.overColor ?? "#5a4632");
  const shoe: Ink = [0.35, 0.4, 0.4, 0.7];

  m.thing();
  m.coarse = FIGURE + ((who * 37) % 95);
  m.crease = false;
  m.line = 1;
  m.pat = PAT.plain;

  const on = (a: number, b = a, w = 0) => { m.skin = null; m.tag = [a, b, w * 255, who]; };
  const flat = (ink: Ink) => m.use(ink, PAT.flat);

  const coat = look.over === "coat" || look.over === "oilskin";
  const sleeve = coat || look.over === "cardigan" ? over : top;
  const legs = look.over === "overalls" ? over : bottom;
  const wide = 0.158 * g;
  const deep = 0.8;
  const belly = Math.max(0, g - 1) * 0.16;

  // ------------------------------------------------------------ legs
  for (const s of [1, -1]) {
    const [thigh, shin] = s > 0 ? [BONE.legL, BONE.shinL] : [BONE.legR, BONE.shinR];
    const x = s * lx;
    m.move(x, 0, 0);
    const bend = (_x: number, y: number) => {
      const t = Math.max(0, Math.min(1, (J.knee + 0.05 - y) / 0.1));
      m.tag = [thigh, shin, t * 255, who];
    };
    m.use(look.skirt ? shade(skin, 0.05) : legs);
    m.skin = bend;
    const r = look.skirt ? 0.055 : 0.078 * (0.7 + 0.3 * g);
    // Slimmer under a coat, so that a stride never comes through it.
    const hip = coat || look.over === "cardigan" || look.over === "apron" ? 0.82 : 1;
    m.lathe([[r * 0.8, 0.09], [r * 0.92, 0.2], [r * 0.95, 0.37], [r, 0.42], [r * 1.06 * hip, 0.47], [r * 1.2 * hip, 0.62], [r * 1.25 * hip, 0.8], [0, 0.84]], 8);
    m.skin = null;
    on(shin);
    m.use(shoe).ball(0, 0.055, 0.045, 0.074, 0.066, 0.135, 8, 5);
    if (near && (look.over === "oilskin" || look.over === "overalls")) m.lathe([[0.075, 0.05], [0.085, 0.26], [0.09, 0.28], [0.07, 0.28]], 8);
    m.pop();
  }

  // ------------------------------------------------------------ skirts and coat-tails: hung from the
  // hips, their hems carried by whichever thigh is under them, so that they sit and stride.
  const drape = (profile: readonly (readonly [number, number])[], ink: Ink, sz = deep, from = 0, to = Math.PI * 2, seg = 12) => {
    m.use(ink);
    m.skin = (x, y) => {
      const t = Math.max(0, Math.min(1, (J.hip + 0.03 - y) / 0.22));
      const side = x > 0 ? BONE.legL : BONE.legR;
      const near = Math.min(1, Math.abs(x) / 0.1);
      m.tag = [BONE.hips, side, t * (0.45 + 0.5 * near) * 255, who];
    };
    m.lathe(profile, seg, 1, sz, from, to);
    m.skin = null;
  };
  if (look.skirt) drape([[0.0, 0.26], [0.3 * g ** 0.5, 0.25], [0.285 * g ** 0.5, 0.34], [0.23 * g ** 0.6, 0.58], [wide * 1.04, 0.84], [wide, 0.9]], bottom);

  // ------------------------------------------------------------ the trunk
  const trunk = (_x: number, y: number) => { m.tag = [BONE.hips, BONE.chest, Math.max(0, Math.min(1, (y - 0.82) / 0.2)) * 255, who]; };
  const body: [number, number][] = [[wide * 0.9, 0.7], [wide * 1.02, 0.78], [wide * 1.02 + belly, 0.92], [wide * 1.04 + belly * 0.7, 1.04], [wide * 1.1, 1.14], [wide * 0.98, 1.215], [wide * 0.6, 1.265], [0.062, 1.29], [0.06, 1.36]];
  m.skin = trunk;
  if (look.over === "waistcoat" || look.over === "cardigan") {
    m.use(over).lathe(body.map(([r, y]) => [r * 1.03, y] as const), 12, 1, deep);
    // The shirt shows in a wedge at the throat.
    m.use(top).lathe([[wide * 1.02, 1.0], [wide * 1.14, 1.14], [wide * 1.03, 1.215], [wide * 0.63, 1.268], [0.07, 1.3]], 5, 1, deep * 1.04, -0.42, 0.42);
    flat(I.key);
    m.line = 0.3;
    if (near) for (let i = 0; i < 3; i++) m.ball(0, 0.96 - i * 0.075, (wide * 1.04 + belly * 0.9) * deep + 0.012, 0.014, 0.014, 0.012, 5, 3);
    m.line = 1;
  } else if (look.over === "overalls") {
    m.use(top).lathe(body, 12, 1, deep);
    m.use(over).lathe([[wide * 0.95, 0.7], [wide * 1.07, 0.78], [wide * 1.07 + belly, 0.92], [wide * 1.06 + belly, 0.96]], 12, 1, deep);
    m.lathe([[wide * 1.07 + belly, 0.94], [wide * 1.09 + belly * 0.7, 1.04], [wide * 1.16, 1.13]], 6, 1, deep * 1.03, -0.72, 0.72);
    for (const s of [-1, 1]) m.rod([s * wide * 0.62, 1.1, wide * 0.78], [s * wide * 0.66, 1.235, 0], 0.024, 0.024, 4).rod([s * wide * 0.66, 1.235, 0], [s * wide * 0.3, 1.0, -wide * 0.9], 0.024, 0.024, 4);
    flat(I.ochre);
    m.line = 0.3;
    if (near) for (const s of [-1, 1]) m.ball(s * wide * 0.6, 1.1, wide * 0.9, 0.02, 0.02, 0.014, 5, 3);
    m.line = 1;
  } else m.use(top).lathe(body, 12, 1, deep);
  m.skin = null;

  if (coat) {
    const oil = look.over === "oilskin";
    m.skin = trunk;
    m.use(over).lathe([[wide * 1.1, 0.8], [wide * 1.12 + belly, 0.92], [wide * 1.16 + belly * 0.7, 1.05], [wide * 1.22, 1.15], [wide * 1.1, 1.225], [wide * 0.72, 1.28]], 12, 1, deep);
    m.skin = null;
    drape(oil ? [[0.255 * g ** 0.6, 0.38], [0.225 * g ** 0.7, 0.6], [wide * 1.14, 0.83], [wide * 1.1, 0.86]] : [[0.235 * g ** 0.7, 0.46], [0.218 * g ** 0.8, 0.64], [wide * 1.2, 0.8], [wide * 1.1, 0.88]], over);
    on(BONE.chest);
    m.use(oil ? over : shade(over, 0.18)).lathe([[wide * 0.86, 1.215], [wide * 0.82, 1.27], [0.115, 1.345], [0.085, 1.33]], 10, 1, 0.9);
    // Buttons, or the shine down an oilskin's front.
    flat(oil ? shade(over, 0.5) : I.key);
    m.line = 0.35;
    if (near) for (let i = 0; i < 4; i++) { const y = 1.12 - i * 0.12; m.ball(oil ? 0.05 : 0.045, y, (wide * 1.17 + belly * (y < 1.05 ? 0.9 : 0.4)) * deep + 0.012, 0.018, 0.018, 0.014, 5, 3); }
    m.line = 1;
  }
  if (look.over === "cardigan") drape([[wide * 1.14 + belly * 0.6, 0.62], [wide * 1.1 + belly * 0.7, 0.72], [wide * 1.06 + belly, 0.86]], over, deep, 0.24, Math.PI * 2 - 0.24, 12);
  if (look.over === "apron") {
    m.skin = trunk;
    m.use(over).lathe([[wide * 1.1 + belly, 0.86], [wide * 1.12 + belly, 0.94], [wide * 1.12 + belly * 0.6, 1.05], [wide * 1.12, 1.14]], 6, 1, deep * 1.02, -0.85, 0.85);
    m.use(over).lathe([[wide * 1.07 + belly, 0.875], [wide * 1.08 + belly, 0.92]], 12, 1, deep);
    for (const s of [-1, 1]) m.rod([s * wide * 0.62, 1.13, wide * 0.72], [s * wide * 0.4, 1.27, 0], 0.018, 0.018, 4);
    m.skin = null;
    const full = look.skirt ? 0.3 * g ** 0.5 : 0.2 * g ** 0.6;
    drape([[full * 1.06, 0.36], [full * 0.95, 0.52], [wide * 1.14 + belly * 0.8, 0.8], [wide * 1.11 + belly, 0.88]], over, deep * 1.04, -0.95, 0.95, 7);
    // Tied behind.
    on(BONE.hips);
    if (near) m.ball(-0.05, 0.89, -wide * 0.95, 0.05, 0.035, 0.02, 6, 3).ball(0.05, 0.89, -wide * 0.95, 0.05, 0.035, 0.02, 6, 3);
  }
  if (look.over === "cape") {
    m.skin = (_x, y) => { m.tag = [BONE.chest, BONE.hips, Math.max(0, Math.min(1, (1.0 - y) / 0.4)) * 255, who]; };
    m.use(over).lathe([[0.31 * g ** 0.5, 0.56], [0.305 * g ** 0.5, 0.6], [0.275 * g ** 0.5, 0.88], [0.24 * g ** 0.5, 1.08], [0.19 * g ** 0.4, 1.21], [0.1, 1.29]], 13, 1.02, 0.86, 0.32, Math.PI * 2 - 0.32);
    m.use(shade(over, 0.2)).lathe([[0.13, 1.24], [0.135, 1.33], [0.1, 1.35]], 10);
    flat(I.ochre);
    m.ball(0, 1.265, 0.12, 0.025, 0.025, 0.018, 6, 3);
    m.skin = null;
  }
  if (look.over === "shawl") {
    m.skin = trunk;
    m.use(over).lathe([[0.292 * g ** 0.5, 0.98], [0.288 * g ** 0.5, 1.04], [0.25 * g ** 0.5, 1.15], [0.165 * g ** 0.5, 1.245], [0.09, 1.3]], 12, 1.04, 0.84);
    m.solid([[-0.17, 1.02, -0.17], [0.17, 1.02, -0.17], [0, 0.74, -0.19], [-0.17, 1.02, -0.21], [0.17, 1.02, -0.21], [0, 0.74, -0.215]], [[0, 1, 2], [3, 4, 5], [0, 2, 5, 3], [1, 2, 5, 4]]);
    m.use(shade(over, 0.15)).ball(0, 1.13, 0.19 * g ** 0.5, 0.05, 0.045, 0.03, 6, 4);
    m.solid([[-0.05, 1.12, 0.17], [0.02, 1.12, 0.17], [-0.06, 0.92, 0.2], [-0.05, 1.12, 0.2], [0.02, 1.12, 0.2], [-0.06, 0.92, 0.21]], [[3, 4, 5], [0, 1, 2], [0, 2, 5, 3], [1, 2, 5, 4]]);
    m.skin = null;
  }

  // ------------------------------------------------------------ arms
  for (const s of [1, -1]) {
    const [arm, fore] = s > 0 ? [BONE.armL, BONE.foreL] : [BONE.armR, BONE.foreR];
    const y0 = J.shoulder - 0.015;
    const elbow = y0 - J.elbow;
    m.move(s * ax, 0, 0);
    m.skin = (_x, y) => { m.tag = [arm, fore, Math.max(0, Math.min(1, (elbow + 0.045 - y) / 0.09)) * 255, who]; };
    const r = (coat ? 0.066 : 0.056) * (0.78 + 0.22 * g);
    m.use(sleeve).lathe([[r * 0.7, elbow - J.wrist], [r * 0.94, elbow - J.wrist + 0.03], [r * 0.95, elbow - 0.04], [r, elbow + 0.04], [r * 1.16, y0 - 0.06], [r * 1.05, y0 + 0.012], [0, y0 + 0.05]], 8);
    m.skin = null;
    on(fore);
    m.use(skin).ball(0, elbow + HAND[1], 0.008, 0.062, 0.07, 0.062, 8, 5);
    if (near) m.ball(-s * 0.045, elbow + HAND[1] + 0.02, 0.04, 0.022, 0.036, 0.024, 5, 3);
    if (sleeve === top && !look.skirt && look.over === "apron") m.use(shade(top, 0.12)).lathe([[r * 1.12, elbow - 0.02], [r * 1.16, elbow + 0.04]], 8);
    m.pop();
  }

  head(m, look, who, skin, hair, hatInk);

  // A quilt for the night, in their own two colours: the bed end of the pose hangs it over them.
  on(BONE.blanket);
  m.use(look.over ? over : top, PAT.check);
  m.at(0, 0, 0.43).lathe(near ? [[0.72, 0.0], [0.74, 0.05], [0.66, 0.2], [0.46, 0.27], [0, 0.29]] : [[0.74, 0], [0.62, 0.22], [0, 0.29]], 14, 0.66, 1.05).pop();
  if (near) m.use(I.paper, PAT.flat).at(0, 0.15, -0.31, Math.PI / 2).rod([0, 0, -0.37], [0, 0, 0.37], 0.065, 0.065, 7).pop();

  tools(m, look, who, over, hatInk);
  m.skin = null;
  m.crease = true;
}

function head(m: Mesher, look: Look, who: number, skin: Ink, hair: Ink, hatInk: Ink): void {
  const c = JOINT.head;
  const [rx, ry, rz] = HR;
  const on = (b: number) => { m.tag = [b, b, 0, who]; };
  on(BONE.head);
  m.line = 1;
  m.move(0, c, 0);
  // A jaw, not a ball: wider at the cheek, narrow at the chin.
  m.use(skin).lathe([[0, -ry], [rx * 0.42, -ry * 0.94], [rx * 0.74, -ry * 0.68], [rx * 0.96, -ry * 0.25], [rx, ry * 0.12], [rx * 0.93, ry * 0.5], [rx * 0.66, ry * 0.82], [0, ry]], 12, 1, rz / rx);
  const ruddy: Ink = [skin[0], Math.min(1, skin[1] + 0.16), skin[2], skin[3]];
  if (m.detail >= 1) for (const s of [-1, 1]) m.use(skin).ball(s * rx * 0.99, -0.012, -0.01, 0.03, 0.045, 0.034, 6, 4);
  m.line = 0.75;
  m.use(ruddy).ball(0, -0.028, rz * 0.98, 0.033, 0.035, 0.04, 7, 4);
  m.line = 0;
  if (m.detail >= 1) for (const s of [-1, 1]) m.use(ruddy, PAT.flat).ball(s * 0.095, -0.062, rz * 0.8, 0.034, 0.026, 0.02, 6, 3);
  m.pop();

  // Eyes and mouth have bones of their own, to blink and to talk with.
  on(BONE.eyes);
  m.line = 0.2;
  m.use(I.key, PAT.flat);
  for (const s of [-1, 1]) if (m.detail < 1) m.box(s * 0.066, JOINT.eyes - 0.03, rz * 0.925, 0.044, 0.06, 0.024); else m.ball(s * 0.066, JOINT.eyes, rz * 0.925, 0.021, 0.03, 0.014, 7, 4);
  if (m.detail >= 1) {
    // The open mouth, shut unless they're talking; and the line of it, which the pose bends up or down.
    on(BONE.mouth);
    m.use([0.3, 0.85, 0.5, 0.55], PAT.flat).ball(0, JOINT.mouth, rz * 0.87, 0.036, 0.024, 0.014, 9, 5);
    on(BONE.smile);
    m.use([0.3, 0.75, 0.5, 0.5], PAT.flat);
    const lip = (t: number): V3 => [Math.sin(t) * 0.062, JOINT.mouth + 0.024 - Math.cos(t) * 0.03, rz * (0.915 - 0.09 * t * t)];
    // Seen from both sides, because bending it down turns it inside out.
    for (let i = 0; i < 6; i++) {
      const [a, b] = [lip(-1.05 + i * 0.35), lip(-1.05 + (i + 1) * 0.35)];
      const thick = 0.011;
      m.sheet([a[0], a[1] - thick, a[2]], [b[0], b[1] - thick, b[2]], [b[0], b[1] + thick * 0.6, b[2]], [a[0], a[1] + thick * 0.6, a[2]]);
    }
  }
  m.use(look.hair === "bald" ? shade(hair, 0.1) : hair, PAT.flat);
  for (const s of [1, -1]) {
    if (m.detail < 1) break;
    on(s > 0 ? BONE.browL : BONE.browR);
    const up = c + 0.056;
    m.rod([s * 0.03, up, rz * 0.975], [s * 0.07, up + 0.008, rz * 0.93], 0.0125, 0.0135, 4, false).rod([s * 0.07, up + 0.008, rz * 0.93], [s * 0.108, up, rz * 0.815], 0.0135, 0.008, 4);
  }
  on(BONE.head);
  m.move(0, c, 0);

  // ------------------------------------------------------------ hair
  m.line = 0.9;
  const covered = look.hat !== undefined;
  const cap = (low: number, puff: number, front: number) => {
    if (covered) {
      // Under a hat only the fringe and the back of the neck show.
      m.use(hair).lathe([[rx * 1.0, -ry * 0.1], [rx * 1.05, ry * 0.12], [rx * 1.03, ry * 0.46]], 10, 1, rz / rx, Math.PI * 0.36, Math.PI * 1.64);
      m.lathe([[rx * 1.03, ry * 0.3], [rx * 1.0, ry * 0.5]], 10, 1, rz / rx);
      return;
    }
    // Hair as a second skull, its front edge pulled up off the brow.
    m.use(hair).push(new Matrix4().makeRotationX(-front));
    m.lathe([[rx * (1 + puff * 0.7), low], [rx * (1.03 + puff), ry * 0.12], [rx * (0.97 + puff), ry * 0.55], [rx * (0.68 + puff * 0.8), ry * (0.88 + puff * 0.9)], [0, ry * (1.05 + puff)]], 11, 1, rz / rx);
    m.pop();
  };
  /** More of the same hair: no line where one piece meets the next. */
  const same = (): Mesher => { const f = m.fine; m.use(hair).fine = f; return m; };
  const style = look.hair;
  if (style === "bald") {
    m.use(hair).lathe([[rx * 1.0, -ry * 0.32], [rx * 1.07, -ry * 0.05], [rx * 1.02, ry * 0.2]], 9, 1, rz / rx, Math.PI * 0.42, Math.PI * 1.58);
  } else if (style === "crop") cap(ry * 0.16, 0.05, 0.42);
  else if (style === "sidepart") {
    cap(ry * 0.1, 0.07, 0.4);
    if (!covered) m.use(hair).ball(0.06, ry * 0.82, rz * 0.5, 0.12, 0.05, 0.1, 8, 4);
  } else if (style === "tuft") {
    m.use(hair);
    m.lathe([[rx * 1.0, -ry * 0.25], [rx * 1.12, 0], [rx * 1.03, ry * 0.3]], 9, 1, rz / rx, Math.PI * 0.4, Math.PI * 1.6);
    if (!covered) for (const [x, z, a] of [[0, 0, 0.1], [0.05, -0.03, 0.5], [-0.05, 0.02, -0.4]] as const) m.rod([x, ry * 0.92, z], [x + a * 0.1, ry * 1.42, z - 0.05], 0.04, 0.006, 5);
  } else if (style === "bob") {
    cap(ry * 0.12, 0.1, 0.36);
    same().lathe([[rx * 1.12, -ry * 0.92], [rx * 1.24, -ry * 0.72], [rx * 1.17, -ry * 0.1], [rx * 1.08, ry * 0.3]], 10, 1, rz / rx, Math.PI * 0.32, Math.PI * 1.68);
  } else if (style === "bun") {
    cap(ry * 0.1, 0.07, 0.42);
    same().ball(0, covered ? -ry * 0.28 : ry * 0.5, -rz * 1.28, 0.088, 0.085, 0.08, 8, 5);
    m.lathe([[rx * 0.94, -ry * 0.4], [rx * 1.06, -ry * 0.05], [rx * 1.05, ry * 0.3]], 9, 1, rz / rx, Math.PI * 0.5, Math.PI * 1.5);
  } else if (style === "topknot") {
    cap(ry * 0.12, 0.05, 0.4);
    if (!covered) same().lathe([[0.05, ry * 0.98], [0.035, ry * 1.1]], 7).ball(0, ry * 1.33, -0.01, 0.075, 0.07, 0.075, 8, 5);
    else m.use(hair).ball(0, -ry * 0.1, -rz * 1.2, 0.07, 0.07, 0.07, 7, 4);
  } else if (style === "curls") {
    cap(ry * 0.1, 0.06, 0.36);
    m.use(hair);
    const n = m.detail < 1 ? 7 : 11;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * 0.28 + (i / (n - 1)) * Math.PI * 1.44;
      m.ball(Math.sin(a) * rx * 1.12, -ry * 0.12 + 0.05 * (i % 2), Math.cos(a) * rz * 1.12, 0.066, 0.07, 0.066, 6, 4);
    }
    if (!covered && m.detail < 1) m.ball(0, ry * 0.86, 0, rx * 0.98, 0.1, rz * 0.98, 9, 4);
    else if (!covered) for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i === 8 ? 0 : 0.62;
      m.ball(Math.sin(a) * rx * r, ry * (i === 8 ? 1.14 : 0.86), Math.cos(a) * rz * r, 0.074, 0.07, 0.074, 6, 4);
    }
  } else if (style === "long") {
    cap(ry * 0.12, 0.08, 0.36);
    same().lathe([[rx * 0.86, -ry * 1.75], [rx * 1.18, -ry * 1.5], [rx * 1.15, -ry * 0.6], [rx * 1.09, ry * 0.3]], 9, 1, 0.92, Math.PI * 0.4, Math.PI * 1.6);
  } else if (style === "braid") {
    cap(ry * 0.1, 0.07, 0.4);
    same().lathe([[rx * 0.94, -ry * 0.4], [rx * 1.06, -ry * 0.05], [rx * 1.05, ry * 0.3]], 9, 1, rz / rx, Math.PI * 0.5, Math.PI * 1.5);
    for (let i = 0; i < 5; i++) m.ball(0.05 + i * 0.022, -ry * 0.55 - i * 0.085, -rz * 1.05 + Math.max(0, i - 1) * 0.018, 0.056 - i * 0.004, 0.058, 0.05, 6, 4);
    m.use(I.red, PAT.flat).ball(0.15, -ry * 0.55 - 0.41, -rz * 0.75, 0.04, 0.022, 0.035, 6, 3);
  }

  // ------------------------------------------------------------ beards
  if (look.beard) {
    m.use(hair);
    m.line = 0.9;
    if (look.beard === "full") {
      m.lathe([[0, -ry * 1.5], [rx * 0.5, -ry * 1.4], [rx * 0.96, -ry * 0.92], [rx * 1.07, -ry * 0.42], [rx * 1.02, -ry * 0.12]], 9, 1, 1.12, -Math.PI * 0.55, Math.PI * 0.55);
      m.ball(0, -0.082, rz * 0.97, 0.082, 0.026, 0.034, 8, 4);
    } else if (look.beard === "moustache") {
      for (const s of [-1, 1]) m.rod([0, -0.072, rz * 1.02], [s * 0.115, -0.098, rz * 0.84], 0.034, 0.012, 6);
    } else if (look.beard === "goatee") {
      m.lathe([[0, -ry * 1.36], [rx * 0.26, -ry * 1.16], [rx * 0.42, -ry * 0.88], [rx * 0.34, -ry * 0.68]], 7, 1, 1, -Math.PI, Math.PI);
      m.ball(0, -ry * 0.94, rz * 0.62, 0.06, 0.07, 0.05, 7, 4).ball(0, -0.078, rz * 0.96, 0.055, 0.015, 0.024, 7, 3);
    } else for (const s of [-1, 1]) m.ball(s * rx * 0.93, -0.07, rz * 0.32, 0.038, 0.1, 0.06, 7, 4);
  }

  if (look.glasses) {
    m.use(I.key, PAT.flat);
    m.line = 0;
    const rim = m.detail < 1 ? 5 : 12;
    for (const s of [-1, 1]) for (let i = 0; i < rim; i++) {
      const [a, b] = [(i / rim) * Math.PI * 2, ((i + 1) / rim) * Math.PI * 2];
      const p = (t: number): V3 => [s * 0.069 + Math.cos(t) * 0.05, 0.005 + Math.sin(t) * 0.048, rz * 1.0 - Math.abs(s * 0.069 + Math.cos(t) * 0.05) * 0.18];
      m.rod(p(a), p(b), 0.0072, 0.0072, 4, false);
    }
    if (m.detail >= 1) m.rod([-0.02, 0.01, rz * 1.0], [0.02, 0.01, rz * 1.0], 0.009, 0.009, 4);
    if (m.detail >= 1) for (const s of [-1, 1]) m.rod([s * 0.118, 0.012, rz * 0.9], [s * rx, 0.015, 0], 0.006, 0.006, 4);
  }

  if (look.hat) hat(m, look.hat, hatInk);
  m.pop();
}

function hat(m: Mesher, kind: NonNullable<Look["hat"]>, ink: Ink): void {
  const [rx, ry, rz] = HR;
  const band = shade(ink, 0.45);
  const brim = (r: number, y: number, thick: number, sz = 1.05) => m.lathe([[rx * 0.9, y], [r, y - 0.012], [r, y - 0.012 + thick], [rx * 0.9, y + thick]], 14, 1, sz);
  m.line = 1;
  m.use(ink);
  const y = ry * 0.4;
  if (kind === "bowler") {
    brim(rx * 1.5, y, 0.022);
    m.use(ink).lathe([[rx * 1.09, y], [rx * 1.13, y + 0.06], [rx * 1.06, y + 0.14], [rx * 0.72, y + 0.215], [0, y + 0.235]], 12, 1, 1.05);
    m.use(band).lathe([[rx * 1.13, y + 0.012], [rx * 1.155, y + 0.055]], 12, 1, 1.05);
  } else if (kind === "tophat") {
    brim(rx * 1.55, y, 0.022);
    m.use(ink).lathe([[rx * 1.05, y], [rx * 0.98, y + 0.2], [rx * 1.1, y + 0.38], [0, y + 0.385]], 12, 1, 1.05);
    m.use(I.red).lathe([[rx * 1.075, y + 0.012], [rx * 1.05, y + 0.07]], 12, 1, 1.05);
  } else if (kind === "straw") {
    brim(rx * 1.95, y, 0.024);
    m.use(ink, PAT.boards).lathe([[rx * 1.06, y], [rx * 1.04, y + 0.13], [rx * 0.9, y + 0.15], [0, y + 0.15]], 12, 1, 1.05);
    m.use(I.red).lathe([[rx * 1.09, y + 0.014], [rx * 1.085, y + 0.065]], 12, 1, 1.05);
  } else if (kind === "widebrim") {
    m.lathe([[rx * 0.9, y], [rx * 1.6, y - 0.01], [rx * 2.15, y + 0.03], [rx * 2.15, y + 0.05], [rx * 1.5, y + 0.015], [rx * 0.9, y + 0.022]], 14, 1, 1.02);
    m.use(ink).lathe([[rx * 1.08, y], [rx * 0.98, y + 0.13], [rx * 0.78, y + 0.215], [rx * 0.3, y + 0.19], [0, y + 0.17]], 12, 0.96, 1.1);
    m.use(band).lathe([[rx * 1.1, y + 0.014], [rx * 1.065, y + 0.06]], 12, 0.98, 1.1);
  } else if (kind === "flatcap") {
    m.push(new Matrix4().makeRotationX(0.1));
    m.lathe([[rx * 1.05, y - 0.012], [rx * 1.28, y + 0.03], [rx * 1.24, y + 0.075], [rx * 0.8, y + 0.125], [0, y + 0.135]], 12, 1, 1.16);
    m.use(band).ball(0, y - 0.002, rz * 1.16, 0.135, 0.018, 0.085, 9, 4);
    m.use(ink).ball(0, y + 0.135, 0, 0.022, 0.018, 0.022, 6, 3).pop();
  } else if (kind === "beret") {
    m.push(new Matrix4().makeRotationZ(-0.24));
    m.lathe([[rx * 0.98, y], [rx * 1.36, y + 0.05], [rx * 1.34, y + 0.09], [rx * 0.8, y + 0.14], [0, y + 0.145]], 12, 1, 1.05);
    m.rod([0, y + 0.14, 0], [0.01, y + 0.2, 0], 0.014, 0.008, 5).pop();
  } else if (kind === "beanie") {
    m.use(ink, PAT.planks).lathe([[rx * 1.1, y], [rx * 1.06, y + 0.08], [rx * 0.82, y + 0.17], [rx * 0.35, y + 0.225], [0, y + 0.235]], 12, 1, 1.05);
    m.use(band).lathe([[rx * 1.1, y - 0.035], [rx * 1.19, y - 0.015], [rx * 1.18, y + 0.035], [rx * 1.08, y + 0.05]], 12, 1, 1.05);
    m.use(I.paper).ball(0, y + 0.255, 0, 0.055, 0.055, 0.055, 8, 5);
  } else if (kind === "peaked") {
    m.use(ink).lathe([[rx * 1.04, y - 0.01], [rx * 1.05, y + 0.06], [rx * 1.36, y + 0.12], [rx * 1.3, y + 0.155], [0, y + 0.17]], 12, 1, 1.05);
    m.use(I.paper, PAT.flat).lathe([[rx * 1.065, y - 0.004], [rx * 1.075, y + 0.04]], 12, 1, 1.05);
    m.use(I.key, PAT.flat).push(new Matrix4().makeTranslation(0, y - 0.01, rz * 1.02), new Matrix4().makeRotationX(0.45)).lathe([[0, 0], [rx * 0.92, 0], [rx * 0.92, 0.016], [0, 0.016]], 8, 1, 0.62, -Q, Q).pop();
    m.use(I.ochre, PAT.flat).ball(0, y + 0.075, rz * 1.17, 0.032, 0.032, 0.016, 7, 4);
  } else if (kind === "souwester") {
    m.lathe([[rx * 1.12, y - 0.01], [rx * 1.06, y + 0.09], [rx * 0.76, y + 0.18], [0, y + 0.215]], 12, 1, 1.05);
    // Short at the front, long down the neck.
    m.push(new Matrix4().makeRotationX(-0.42)).move(0, 0.0, -0.06);
    m.lathe([[rx * 1.0, y + 0.0], [rx * 1.72, y - 0.05], [rx * 1.72, y - 0.034], [rx * 1.0, y + 0.024]], 14, 0.95, 1.22);
    m.pop().pop();
  } else {
    // A headscarf: over the crown, knotted under the chin.
    m.use(ink, PAT.flat);
    m.lathe([[rx * 1.1, -ry * 0.86], [rx * 1.19, -ry * 0.3], [rx * 1.16, ry * 0.3], [rx * 1.02, ry * 0.72], [rx * 0.62, ry * 1.06], [0, ry * 1.2]], 12, 1, 1.05, Math.PI * 0.27, Math.PI * 1.73);
    m.push(new Matrix4().makeRotationX(-0.3)).lathe([[rx * 1.12, ry * 0.42], [rx * 0.98, ry * 0.86], [0, ry * 1.17]], 10, 1, 1.05).pop();
    m.solid([[-0.15, -0.1, -rz * 1.1], [0.15, -0.1, -rz * 1.1], [0, -0.3, -rz * 1.35], [-0.15, -0.1, -rz * 1.2], [0.15, -0.1, -rz * 1.2], [0, -0.3, -rz * 1.42]], [[3, 4, 5], [0, 1, 2], [0, 2, 5, 3], [1, 2, 5, 4]]);
    m.use(shade(ink, 0.2), PAT.flat).ball(0, -ry * 1.04, rz * 0.62, 0.04, 0.035, 0.035, 6, 4);
    for (const s of [-1, 1]) m.rod([0, -ry * 1.04, rz * 0.66], [s * 0.075, -ry * 1.4, rz * 0.82], 0.03, 0.012, 5);
  }
}

const Q = Math.PI / 2;

/** The goose, standing on y = 0 and facing +z. She is also met with on her own. */
export function goose(m: Mesher): void {
  m.use(I.paper).ball(0, 0.3, 0, 0.145, 0.14, 0.24, 10, 6).ball(0, 0.37, -0.23, 0.055, 0.05, 0.1, 6, 4);
  m.rod([0, 0.34, 0.16], [0, 0.5, 0.24], 0.062, 0.042, 8, false).rod([0, 0.5, 0.24], [0, 0.66, 0.23], 0.042, 0.038, 8).ball(0, 0.68, 0.245, 0.055, 0.053, 0.07, 8, 5);
  m.use(I.orange, PAT.flat).rod([0, 0.675, 0.29], [0, 0.655, 0.4], 0.034, 0.013, 6);
  for (const s of [-1, 1]) m.use(I.orange, PAT.flat).rod([s * 0.055, 0.02, 0.02], [s * 0.05, 0.22, 0], 0.015, 0.015, 4).ball(s * 0.055, 0.015, 0.06, 0.042, 0.012, 0.06, 6, 3);
  for (const s of [-1, 1]) m.use(I.lime).ball(s * 0.125, 0.33, -0.03, 0.035, 0.095, 0.19, 7, 4);
  const line = m.line;
  m.line = 0.2;
  m.use(I.key, PAT.flat);
  for (const s of [-1, 1]) m.ball(s * 0.046, 0.695, 0.262, 0.011, 0.013, 0.011, 5, 3);
  m.line = line;
}

/** Things held or worn. Hand tools are modelled about the grip; the pose puts them in the hand. */
function tools(m: Mesher, look: Guise, who: number, over: Ink, hatInk: Ink): void {
  const on = (b: number) => { m.tag = [b, b, 0, who]; m.line = 0.95; };
  const g = look.girth;

  on(BONE.umbrella);
  const cloth = hatInk[3] > 0.6 ? over : hatInk;
  m.use(I.oak, PAT.flat).rod([0, -0.12, 0], [0, 1.28, 0], 0.014, 0.012, 5).rod([0, -0.12, 0], [0.05, -0.17, 0], 0.016, 0.016, 5);
  m.crease = true;
  m.use(cloth[0] + cloth[1] + cloth[2] < 0.4 ? I.red : cloth).drum([[0.64, 0.94], [0.62, 1.0], [0.38, 1.17], [0, 1.26]], 8);
  if (m.detail >= 1) m.use(shade(cloth, 0.4)).drum([[0, 1.23], [0.38, 1.14], [0.62, 0.98]], 8);
  m.crease = false;

  on(BONE.lantern);
  m.use(I.iron, PAT.flat).lathe([[0, -0.3], [0.075, -0.3], [0.075, -0.27], [0.05, -0.27]], 6).lathe([[0.075, -0.12], [0.06, -0.09], [0.02, -0.05]], 6);
  m.use(I.straw, PAT.fire).lathe([[0.052, -0.27], [0.066, -0.2], [0.058, -0.12]], 6);
  if (m.detail >= 1) m.use(I.iron, PAT.flat).rod([-0.06, -0.08, 0], [0, 0.01, 0], 0.008, 0.008, 4).rod([0.06, -0.08, 0], [0, 0.01, 0], 0.008, 0.008, 4);

  on(BONE.broom);
  m.use(I.pale, PAT.flat).rod([0, 0.62, 0], [0, -0.72, 0], 0.018, 0.018, 5);
  m.use(I.straw, PAT.planks).box(0, -1.02, 0, 0.3, 0.34, 0.1, 0.34, 0.6).use(I.red, PAT.flat).box(0, -0.75, 0, 0.12, 0.06, 0.07);

  on(BONE.hammer);
  m.use(I.wood, PAT.flat).rod([0, -0.09, 0], [0, 0.34, 0], 0.019, 0.016, 5);
  m.use(I.iron).box(0, 0.32, 0.02, 0.09, 0.09, 0.22);

  on(BONE.spade);
  m.use(I.wood, PAT.flat).rod([0, 0.4, 0], [0, -0.55, 0], 0.018, 0.018, 5).rod([-0.07, 0.42, 0], [0.07, 0.42, 0], 0.02, 0.02, 5);
  m.use(I.iron).box(0, -0.88, 0, 0.17, 0.33, 0.035, 1.15, 1);

  on(BONE.book);
  m.use(look.prop === "book" ? I.red : I.lime);
  m.solid([[-0.16, 0, -0.1], [0, 0.02, -0.1], [0, 0.02, 0.12], [-0.16, 0, 0.12], [-0.16, 0.03, -0.1], [0, 0.0, -0.1], [0, 0.0, 0.12], [-0.16, 0.03, 0.12]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 3, 7, 4]]);
  m.solid([[0.16, 0, -0.1], [0, 0.02, -0.1], [0, 0.02, 0.12], [0.16, 0, 0.12], [0.16, 0.03, -0.1], [0, 0.0, -0.1], [0, 0.0, 0.12], [0.16, 0.03, 0.12]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 3, 7, 4]]);
  if (m.detail >= 1) m.use(I.paper, PAT.flat).box(-0.08, 0.03, 0.01, 0.145, 0.012, 0.2).box(0.08, 0.03, 0.01, 0.145, 0.012, 0.2);

  on(BONE.mug);
  m.use(I.sky).lathe([[0, -0.03], [0.046, -0.03], [0.05, 0.08], [0.04, 0.08]], 8);
  if (m.detail >= 1) m.rod([0.045, 0.06, 0], [0.085, 0.03, 0], 0.012, 0.012, 4).rod([0.085, 0.03, 0], [0.045, -0.01, 0], 0.012, 0.012, 4);

  on(BONE.rod);
  m.use(I.wood, PAT.flat).rod([0, -0.2, -0.1], [0, 1.25, 1.35], 0.02, 0.007, 5);
  m.use(I.key, PAT.flat);
  m.line = 0.3;
  if (m.detail >= 1) m.rod([0, 1.25, 1.35], [0, -1.6, 1.75], 0.005, 0.005, 3).ball(0, 0.02, 0.03, 0.04, 0.04, 0.03, 6, 4);
  m.use(I.red, PAT.flat).ball(0, -1.55, 1.75, 0.05, 0.05, 0.05, 6, 4);

  on(BONE.crate);
  m.crease = true;
  m.use(I.pale, PAT.boards).box(0, -0.13, 0, 0.46, 0.26, 0.32);
  m.crease = false;
  if (m.detail < 1) m.use(I.orange, PAT.flat).box(0, 0.13, 0, 0.4, 0.05, 0.26);
  else for (let i = 0; i < 5; i++) m.use(i % 2 ? I.orange : I.green, PAT.flat).ball(-0.15 + i * 0.075, 0.14, (i % 2) * 0.1 - 0.05, 0.062, 0.055, 0.062, 5, 3);

  on(BONE.box);
  if (look.fiddle) {
    // Laid along +z from the chin, strings up; the bow has a bone of its own.
    m.use(I.rust).ball(0, 0, 0.12, 0.085, 0.032, 0.085, 10, 4).ball(0, 0, 0.26, 0.068, 0.03, 0.07, 10, 4);
    m.use(I.key, PAT.flat).box(0, 0.02, 0.4, 0.028, 0.022, 0.34).ball(0, 0.03, 0.58, 0.022, 0.03, 0.03, 6, 4).box(0, 0.032, 0.18, 0.05, 0.02, 0.016);
    on(BONE.bow);
    m.use(I.oak, PAT.flat).rod([0, 0, -0.08], [0, 0.02, 0.58], 0.009, 0.007, 4).use(I.paper, PAT.flat).box(0, -0.024, 0.25, 0.012, 0.008, 0.62);
    m.use(I.key, PAT.flat).box(0, -0.02, -0.03, 0.02, 0.035, 0.05);
    return;
  }
  // A squeezebox: two ends and the bellows between, stretched by the pose.
  m.crease = true;
  m.use(I.red).box(-0.13, -0.09, 0, 0.06, 0.2, 0.17).box(0.13, -0.09, 0, 0.06, 0.2, 0.17);
  if (m.detail < 1) m.use(I.paper, PAT.flat).box(0, -0.075, 0, 0.2, 0.17, 0.14);
  else for (let i = 0; i < 5; i++) m.use(i % 2 ? I.key : I.paper, PAT.flat).box(-0.08 + i * 0.04, -0.075, 0, 0.04, 0.17 - (i % 2) * 0.03, 0.145 - (i % 2) * 0.03);
  m.crease = false;

  // ------------------------------------------------------------ what's always about them
  const wide = 0.158 * g + Math.max(0, g - 1) * 0.1;
  switch (look.prop) {
    case "basket":
      on(BONE.prop);
      m.use(I.pale, PAT.check).lathe([[0, -0.3], [0.13, -0.3], [0.18, -0.14], [0.16, -0.14], [0, -0.17]], 10, 1.1, 0.8);
      m.use(I.wood, PAT.flat);
      for (let i = 0; i < 6; i++) { const [a, b] = [(i / 6) * Math.PI, ((i + 1) / 6) * Math.PI]; m.rod([Math.cos(a) * 0.18, -0.15 + Math.sin(a) * 0.17, 0], [Math.cos(b) * 0.18, -0.15 + Math.sin(b) * 0.17, 0], 0.014, 0.014, 4, false); }
      m.use(I.bread, PAT.flat).ball(-0.05, -0.13, 0, 0.09, 0.055, 0.06, 7, 4).use(I.green, PAT.flat).ball(0.08, -0.12, 0.02, 0.055, 0.06, 0.055, 6, 4);
      break;
    case "satchel":
      on(BONE.hips);
      m.crease = true;
      m.use(I.rust).at(-wide - 0.09, 0.62, 0.02, Q).box(0, 0, 0, 0.27, 0.2, 0.09).use(I.oak).box(0, 0.09, 0.03, 0.28, 0.12, 0.05).pop();
      m.crease = false;
      m.tag = [BONE.chest, BONE.chest, 0, who];
      m.use(I.rust, PAT.flat).rod([-wide - 0.03, 0.8, wide * 0.55], [wide * 0.4, 1.235, wide * 0.55], 0.022, 0.022, 4).rod([-wide - 0.03, 0.8, -wide * 0.6], [wide * 0.4, 1.235, -wide * 0.5], 0.022, 0.022, 4);
      break;
    case "cane":
      on(BONE.prop);
      m.use(I.oak, PAT.flat).rod([0, 0.03, 0], [0, -0.63, 0.03], 0.018, 0.014, 5).rod([0, 0.03, 0.02], [0, 0.03, -0.09], 0.022, 0.022, 5);
      break;
    case "hammer":
      on(BONE.hips);
      m.use(I.wood, PAT.flat).rod([-wide - 0.05, 0.62, 0.02], [-wide - 0.05, 0.9, 0.02], 0.018, 0.018, 5);
      m.use(I.iron).box(-wide - 0.05, 0.88, 0.02, 0.09, 0.09, 0.2);
      break;
    case "book":
      on(BONE.prop);
      m.crease = true;
      m.use(I.red).box(0, -0.12, 0.03, 0.05, 0.25, 0.19).use(I.paper, PAT.flat).box(0.004, -0.112, 0.045, 0.034, 0.234, 0.18);
      m.crease = false;
      break;
    case "pipe":
      on(BONE.head);
      m.use(I.oak, PAT.flat).rod([-0.045, JOINT.mouth + 0.005, 0.15], [-0.09, JOINT.mouth - 0.045, 0.29], 0.011, 0.014, 5);
      m.at(-0.095, JOINT.mouth - 0.06, 0.3).lathe([[0, -0.012], [0.03, 0], [0.036, 0.07], [0.022, 0.07]], 7).pop();
      break;
    case "net":
      on(BONE.chest);
      m.use(I.teal, PAT.thatch).push(new Matrix4().makeTranslation(-0.1, 1.2, -0.02), new Matrix4().makeRotationZ(0.35)).ball(0, 0.03, 0, 0.17, 0.09, 0.2, 9, 5).ball(-0.06, -0.22, -0.16, 0.1, 0.24, 0.075, 8, 5).ball(-0.05, -0.12, 0.17, 0.085, 0.18, 0.055, 8, 5);
      m.use(I.red, PAT.flat).ball(-0.08, -0.36, -0.22, 0.05, 0.05, 0.05, 6, 4).ball(0.02, -0.26, 0.21, 0.045, 0.045, 0.045, 6, 4).use(I.straw, PAT.flat).ball(-0.14, -0.2, 0.2, 0.045, 0.045, 0.045, 6, 4).pop();
      break;
    case "bag":
      on(BONE.prop);
      m.crease = true;
      m.use(I.oak).solid([[-0.07, -0.3, -0.16], [0.07, -0.3, -0.16], [0.07, -0.3, 0.16], [-0.07, -0.3, 0.16], [-0.02, -0.08, -0.13], [0.02, -0.08, -0.13], [0.02, -0.08, 0.13], [-0.02, -0.08, 0.13]], [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 1, 2, 3]]);
      m.crease = false;
      m.use(I.ochre, PAT.flat).box(0, -0.09, 0, 0.055, 0.03, 0.2).use(I.oak, PAT.flat).rod([0, -0.07, -0.07], [0, 0.0, -0.05], 0.012, 0.012, 4).rod([0, -0.07, 0.07], [0, 0.0, 0.05], 0.012, 0.012, 4).rod([0, 0.0, -0.05], [0, 0.0, 0.05], 0.014, 0.014, 4);
      break;
    case "watch":
      // The watch lives in the hand; its chain is always there to say where it goes back to.
      on(BONE.chest);
      m.use(I.ochre, PAT.flat);
      for (let i = 0; i < 5; i++) { const p = (t: number): V3 => [0.1 * g - t * 0.2 * g, 0.99 - Math.sin(t * Math.PI) * 0.075, wide * 0.84 + 0.035]; m.rod(p(i / 5), p((i + 1) / 5), 0.0125, 0.0125, 4, false); }
      on(BONE.prop);
      m.push(new Matrix4().makeRotationX(Q * 0.8)).use(I.ochre).lathe([[0, -0.012], [0.052, -0.01], [0.058, 0], [0.052, 0.014]], 12).use(I.paper, PAT.flat).lathe([[0.046, 0.0145], [0, 0.0145]], 12);
      m.use(I.key, PAT.flat).box(0, 0.016, -0.012, 0.008, 0.004, 0.034).box(0.012, 0.016, 0, 0.026, 0.004, 0.008).use(I.ochre).ball(0, 0.002, -0.07, 0.016, 0.012, 0.016, 6, 4).pop();
      break;
    case "tape":
      on(BONE.chest);
      m.use(I.straw, PAT.flat);
      m.lathe([[0.125, 1.3], [0.155, 1.27], [0.14, 1.25]], 10, 1.05, 1);
      for (const s of [-1, 1]) m.box(s * 0.09, 0.92 + (s > 0 ? 0.08 : 0), (look.over === "shawl" ? 0.225 * g ** 0.5 : wide * 0.86) + 0.02, 0.05, 0.33 - (s > 0 ? 0.08 : 0), 0.014);
      break;
    case "goose": {
      on(BONE.prop);
      goose(m);
      break;
    }
    default:
  }
  m.line = 1;
}
