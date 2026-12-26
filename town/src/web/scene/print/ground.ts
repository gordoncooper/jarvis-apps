// The land and the sea. The land is a height grid whose surface is read from one small map of
// distances (lanes, paving, sand, field), so every edge stays crisp at any zoom. The sea is the blue
// plate with the waves cut out of it. Both stop raggedly, as a print does where the block ends.

import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, NoBlending, RGBAFormat, UnsignedByteType, type RawShaderMaterial } from "three";
import { height, lanes, NODES, PLACE, shore } from "../../../town/map.ts";
import { FRAG, material, SHADOWS, VERT, type Shared } from "./glsl.ts";

/** The part of the world the ground map covers. */
export const BOUNDS = { x0: -64, z0: -56, w: 128, d: 96 } as const;
const REACH = 3;

/** Lanes people cart things along, laid in stone. */
const PAVED = new Set(["sq>sqn", "sq>sqw", "sq>sqe", "sq>sqs", "sqn>sqw", "sqn>sqe", "sqs>sqw", "sqs>sqe", "sqn>hall", "sqw>bakery", "sqe>store", "sqs>mid", "mid>q0", "q0>qw", "q0>qe", "qe>qee", "qe>tavern", "qw>netloft"]);

const boxDist = (x: number, z: number, cx: number, cz: number, hx: number, hz: number, r: number) => {
  const dx = Math.abs(x - cx) - hx + r;
  const dz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r;
};

/** Distance to the paving's edge: below zero is on it. */
export function pavedAt(x: number, z: number): number {
  const square = boxDist(x, z, 0, 2.6, 8.9, 7.7, 3.2);
  const quay = Math.max(boxDist(x, z, -2.5, 23.4, 27.5, 4.6, 1), 0 - (shore(x) + 2 - z));
  const steps = boxDist(x, z, 0, -7, 2.6, 2.4, 0.4);
  const down = boxDist(x, z, -0.2, 14.5, 1.9, 6, 0.6);
  return Math.min(square, quay, steps, down);
}

const segments = lanes().map(([a, b]) => ({ a: NODES[a]!, b: NODES[b]!, half: PAVED.has(`${a}>${b}`) ? 1.5 : 0.95 }));

/** Distance to the nearest lane's edge: below zero is on it. */
export function laneAt(x: number, z: number): number {
  let best = 1e9;
  for (const { a, b, half } of segments) {
    const [ux, uz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / (ux * ux + uz * uz)));
    const d = Math.hypot(x - a[0] - ux * t, z - a[1] - uz * t) - half;
    if (d < best) best = d;
  }
  return best;
}

/** Cuts the ground map a few rows at a time. */
function* groundMap(into: (t: DataTexture) => void): Generator<void> {
  const [w, h] = [512, 384];
  const data = new Uint8Array(w * h * 4);
  const lane = new Float32Array(w * h).fill(9);
  const [sx, sz] = [BOUNDS.w / w, BOUNDS.d / h];
  // Each lane only touches the ground near it.
  for (const [n, { a, b, half }] of segments.entries()) {
    if (n % 16 === 15) yield;
    const out = half + REACH + 0.5;
    const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - out - BOUNDS.x0) / sx));
    const i1 = Math.min(w - 1, Math.ceil((Math.max(a[0], b[0]) + out - BOUNDS.x0) / sx));
    const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - out - BOUNDS.z0) / sz));
    const j1 = Math.min(h - 1, Math.ceil((Math.max(a[1], b[1]) + out - BOUNDS.z0) / sz));
    const [ux, uz] = [b[0] - a[0], b[1] - a[1]];
    const l2 = ux * ux + uz * uz;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = BOUNDS.x0 + (i + 0.5) * sx - a[0];
      const z = BOUNDS.z0 + (j + 0.5) * sz - a[1];
      const t = Math.max(0, Math.min(1, (x * ux + z * uz) / l2));
      const d = Math.sqrt((x - ux * t) ** 2 + (z - uz * t) ** 2) - half;
      if (d < lane[j * w + i]!) lane[j * w + i] = d;
    }
  }
  yield;
  const field = PLACE.field;
  const beach = PLACE.beach;
  const code = (d: number) => Math.max(0, Math.min(255, (0.5 - d / (2 * REACH)) * 255));
  const shores = Float32Array.from({ length: w }, (_, i) => shore(BOUNDS.x0 + (i + 0.5) * sx));
  for (let j = 0; j < h; j++) {
    const z = BOUNDS.z0 + (j + 0.5) * sz;
    for (let i = 0; i < w; i++) {
      const x = BOUNDS.x0 + (i + 0.5) * sx;
      const k = (j * w + i) * 4;
      const inland = shores[i]! - z;
      data[k] = code(lane[j * w + i]!);
      data[k + 1] = z > -13 && Math.abs(x) < 34 ? code(pavedAt(x, z)) : 0;
      const sand = x < -31 && inland < 14 ? Math.min(inland - 7 - 2 * Math.sin(x * 0.4), Math.sqrt((x - beach.x) ** 2 + (z - beach.z) ** 2) - 7) : 9;
      data[k + 2] = code(x < -31 ? sand : x > 36 ? inland - 3.6 : 9);
      data[k + 3] = z < -30 && x > 30 ? code(boxDist(x, z, field.x + 9.5, field.z + 1, 6.2, 6.4, 0.5)) : 0;
    }
    if (j % 64 === 63) yield;
  }
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  into(t);
}

function landGeometry(): BufferGeometry {
  // Finer rows where the ground has something to do: the shore and the steps up the hill.
  const xs: number[] = [];
  for (let x = -82; x <= 82.01; x += Math.abs(x) > 62 ? 4 : 1.6) xs.push(x);
  const rows = 44;
  const pos: number[] = [];
  const index: number[] = [];
  for (const x of xs) {
    const s = shore(x);
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      // z runs from just past the water's edge back over the hill.
      const z = t < 0.12 ? s + 1.4 - (t / 0.12) * 2.4 : s - 1 - ((t - 0.12) / 0.88) ** 1.12 * 100;
      pos.push(x, height(x, z), z);
    }
  }
  const n = rows + 1;
  for (let i = 0; i < xs.length - 1; i++) for (let r = 0; r < rows; r++) {
    const a = i * n + r;
    index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function seaGeometry(): BufferGeometry {
  const pos: number[] = [];
  const off: number[] = [];
  const index: number[] = [];
  const xs: number[] = [];
  for (let x = -96; x <= 96; x += Math.abs(x) > 60 ? 4 : 2) xs.push(x);
  const steps = [-3.2, -1.6, -0.4, 0.8, 2.4, 4.5, 8, 14, 26, 46, 74];
  for (const x of xs) for (const s of steps) { pos.push(x, 0, shore(x) + s); off.push(s); }
  const n = steps.length;
  for (let i = 0; i < xs.length - 1; i++) for (let r = 0; r < n - 1; r++) {
    const a = i * n + r;
    index.push(a, a + 1, a + n, a + n, a + 1, a + n + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("aOff", new BufferAttribute(new Float32Array(off), 1));
  g.setIndex(index);
  return g;
}

/** Where the block ends. 1 inside, 0 on bare paper, ragged between. */
const EDGE = /* glsl */ `
float block(vec2 p, vec2 mid, vec2 half_, float r) {
  vec2 q = abs(p - mid) - half_ + r;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  return d;
}
`;

const VS = VERT + /* glsl */ `
in vec3 position;
in vec3 normal;
out vec3 vW;
out vec3 vN;
out float vZ;
void main() {
  vW = position; vN = normal;
  vec4 v = viewMatrix * vec4(position, 1.0);
  vZ = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

const LAND = FRAG + SHADOWS + EDGE + /* glsl */ `
in vec3 vW;
in vec3 vN;
in float vZ;
uniform sampler2D uGround;
uniform float uWet;

void main() {
  float px = max(vZ * uPx, 1e-4);
  vec3 n = normalize(vN);
  vec2 p = vW.xz;
  vec4 far = texture(uNoise, p * 0.011);
  vec4 nz = texture(uNoise, p * 0.09);
  vec2 at = (p + (nz.rg - 0.5) * vec2(0.5, 0.5) - vec2(${BOUNDS.x0}.0, ${BOUNDS.z0}.0)) / vec2(${BOUNDS.w}.0, ${BOUNDS.d}.0);
  vec4 g = (0.5 - texture(uGround, at)) * ${(REACH * 2).toFixed(1)};
  float aa = px * 0.7;
  float lane = 1.0 - smoothstep(-aa, aa, g.r);
  float paved = 1.0 - smoothstep(-aa, aa, g.g);
  float sand = 1.0 - smoothstep(-aa, aa, g.b);
  float field = 1.0 - smoothstep(-aa, aa, g.a);
  float road = max(lane, paved);

  // Grass, greener in summer, straw by autumn.
  float dry = uSeason.y;
  float winter = 1.0 - uSeason.z;
  vec4 grass = vec4(0.17, 0.0, 0.44, 0.0);
  grass = mix(grass, vec4(0.14, 0.1, 0.55, 0.0), dry);
  grass = mix(grass, vec4(0.16, 0.05, 0.3, 0.0), winter * 0.8);
  float patch_ = smoothstep(0.52, 0.56, far.r + 0.06 * (nz.g - 0.5));
  grass.x += 0.1 * patch_;
  grass.z += 0.1 * patch_;
  vec4 ink = grass;
  float blades = marks(vec2(p.x, p.y), px, vec2(13.0, 9.0), 0.2, 0.16, 2.0);
  float some = smoothstep(0.42, 0.7, nz.r + 0.12 * patch_);
  ink.xz = min(vec2(1.0), ink.xz + vec2(0.3, 0.2) * blades * some * (1.0 - 0.6 * winter));

  // The top field: rows that turn with the year.
  float rows = cuts(p.x + 0.12 * sin(p.y * 0.8), px, 0.42, 3.0);
  vec4 crop = mix(vec4(0.3, 0.0, 0.6, 0.0), vec4(0.0, 0.2, 0.85, 0.0), clamp(dry * 1.5, 0.0, 1.0));
  crop = mix(crop, vec4(0.1, 0.25, 0.4, 0.0), winter);
  crop.xz += vec2(0.28, 0.12) * rows;
  ink = mix(ink, crop, field);

  vec4 beach = vec4(0.0, 0.08, 0.32, 0.0);
  beach.a = marks(p, px, vec2(18.0, 8.0), 0.1, 0.12, 5.0) * 0.5 * step(0.5, nz.g);
  ink = mix(ink, beach, sand);

  // Lanes are mostly the paper itself, with a rut or two.
  vec4 dirt = vec4(0.0, 0.05, 0.16, 0.0);
  dirt.a = marks(p.yx, px, vec2(20.0, 7.0), 0.16, 0.12, 8.0) * 0.55 * step(0.52, nz.g);
  ink = mix(ink, dirt, lane * (1.0 - paved));

  // Setts, laid in rings about the middle of the square and in rows along the quay.
  if (paved > 0.0) {
    vec2 c = p - vec2(0.0, 3.0);
    float ring = length(c);
    float inSquare = step(ring, 7.4);
    // A whole number of stones to each ring, and no two rings starting in line.
    float rr = floor(ring / 0.55);
    float round_ = max(3.0, floor((rr + 0.5) * 0.55 * 6.2832 / 0.6875 + 0.5));
    vec2 s = mix(vec2(p.x + 0.9 * hash(vec2(floor(p.y / 0.72), 7.0)), p.y), vec2((atan(c.x, c.y) / 6.2832 + 0.5) * round_ * 0.6875 + 5.0 * hash(vec2(rr, 1.0)), ring), inSquare);
    float every = mix(0.72, 0.55, inSquare);
    float row = floor(s.y / every);
    float dr = abs(fract(s.y / every + 0.5) - 0.5) * every;
    float du = abs(fract(s.x / (every * 1.25)) - 0.5) * every * 1.25;
    // Worn joints thin to nothing: a cut tapers, it doesn't fade.
    float worn = smoothstep(0.36, 0.7, nz.g * 0.45 + nz.r * 0.55);
    float w = max(0.02, px * 0.55) * worn;
    float show = smoothstep(4.0, 10.0, every / px);
    float k = max(clamp((w - dr) / px + 0.5, 0.0, 1.0), clamp((w - du) / px + 0.5, 0.0, 1.0)) * smoothstep(0.02, 0.2, worn);
    vec4 sett = vec4(0.015, 0.035, 0.1, 0.0);
    float stoneHash = hash(vec2(floor(s.x / (every * 1.25) + 0.5), row));
    sett.xyz += vec3(0.1, 0.05, 0.05) * step(0.8, stoneHash) * show;
    // From far off only the rings show, as broken strokes.
    float ringFar = cuts(s.y, px, 0.12, 9.0) * (1.0 - show) * step(0.62, nz.r);
    sett.a = max(k * show * 0.6, ringFar * 0.45);
    ink = mix(ink, sett, paved);
  }
  // A broken line where the verge meets the way.
  float verge = min(max(g.r, -9.0), g.g);
  float lineAt = clamp((max(0.02, px * 0.55) - abs(verge)) / px + 0.5, 0.0, 1.0);
  ink.a = max(ink.a, lineAt * step(0.36, nz.g) * 0.8 * (1.0 - sand));

  // Rain: the stones shine, so the ink is cut away in short level strokes.
  vec4 dip = texture(uNoise, p * vec2(0.031, 0.047) + 0.3);
  float pool = smoothstep(0.0, 0.012, dip.r * 0.5 + dip.g * 0.34 + nz.g * 0.16 - mix(1.0, 0.585, uWet)) * road * step(0.05, uWet);
  float shine = marks(vec2(p.x, p.y * 1.6), px, vec2(40.0, 9.0), 0.46, 0.24, 11.0);
  ink.xy = min(vec2(1.0), ink.xy + vec2(0.12, 0.03) * uWet * road);
  ink = mix(ink, vec4(0.52 * (1.0 - shine), 0.0, 0.0, 0.0), pool);

  float ndl = dot(n, uSun);
  float tone = turned(ndl + 0.12, sunlight(vW, n));
  tone = mix(clamp(0.5 - 0.5 * n.y - 0.1 * n.z, 0.0, 0.4), tone, uDirect) * uShade;

  // Snow is the paper left alone: the ways are trodden, tufts stand through, hollows go blue.
  float lie = smoothstep(0.03, 0.4, uSeason.w);
  ink.xyz += vec3(0.1, 0.05, 0.08) * lie * road;
  float cover = lie * step(1.0 - uSeason.w * 1.12, nz.r * 0.45 + nz.g * 0.2 + 0.35 - road * 0.33);
  if (cover > 0.0) {
    vec4 snow = vec4(0.03 + 0.1 * smoothstep(0.55, 0.57, far.r * 0.4 + nz.r * 0.42 + nz.g * 0.18), 0.0, 0.0, 0.0);
    float tuft = marks(vec2(p.y, p.x), px, vec2(15.0, 13.0), 0.2, 0.13, 14.0) * step(0.6, nz.g);
    snow.a = max(tuft * 0.6 * (1.0 - road), field * rows * 0.28);
    snow.a = max(snow.a, lineAt * step(0.5, nz.g) * 0.6 * (1.0 - sand));
    ink = mix(ink, snow, cover);
  }
  shadeInto(ink, vec2(p.x, p.y * 1.2), px, tone, 0.7);

  // The end of the block: the ink breaks into strokes, then there is only paper.
  float d = block(p, vec2(1.5, -4.0), vec2(59.5, 48.0), 16.0) + (far.g - 0.5) * 7.0 + (nz.r - 0.5) * 4.0;
  float keep = 1.0 - smoothstep(-5.0, 2.0, d);
  float torn = marks(vec2(p.x, p.y * 1.1), px, vec2(46.0, 7.0), 0.5, keep * 0.6 + 0.045 * (1.0 - smoothstep(2.0, 12.0, d)), 21.0);
  float solid = smoothstep(0.8, 0.97, keep);
  float on = max(solid, torn);
  ink *= on;
  oPlate = ink;
  oId = vec4(1.0 / 255.0, 1.0 / 255.0, 0.94 * step(0.75, keep), 0.0);
}
`;

const SEA_VS = VERT + /* glsl */ `
in vec3 position;
in float aOff;
out vec3 vW;
out float vOff;
out float vZ;
void main() {
  vW = position; vOff = aOff;
  vW.y = 0.05 * sin(uTime * 0.7 + position.x * 0.3) * step(1.0, aOff);
  vec4 v = viewMatrix * vec4(vW, 1.0);
  vZ = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

const SEA = FRAG + SHADOWS + EDGE + /* glsl */ `
in vec3 vW;
in float vOff;
in float vZ;
uniform sampler2D uLight;
uniform float uWind;
uniform float uCloud;
uniform vec4 uWhale;

void main() {
  float px = max(vZ * uPx, 1e-4);
  vec2 p = vW.xz;
  vec4 far = texture(uNoise, p * 0.013 + uTime * vec2(0.0007, 0.0011));
  vec4 nz = texture(uNoise, p * vec2(0.05, 0.11));
  float s = vOff;

  float deep = smoothstep(3.0, 30.0, s + (far.r - 0.5) * 14.0);
  vec4 ink = vec4(mix(0.62, 1.0, deep), 0.0, mix(0.16, 0.0, smoothstep(0.0, 7.0, s)), 0.0);
  ink.x += 0.1 * uCloud;

  // Swell coming in: the cuts swell and close as it passes under them.
  float swell = 0.5 + 0.5 * sin(p.y * 0.62 + p.x * 0.09 + uTime * 0.55 + (far.r - 0.5) * 7.0);
  float chop = 0.5 + 0.5 * uWind;
  float open_ = marks(vec2(p.x + 0.5 * sin(p.y * 0.4), p.y + 0.12 * sin(p.x * 0.7 + uTime * 0.6)), px, vec2(40.0, 8.5), 0.5, (0.05 + 0.24 * swell * swell) * (0.7 + 0.6 * chop), 31.0);
  float some = smoothstep(0.3, 0.55, nz.r * 0.6 + swell * 0.4);
  ink.x *= 1.0 - open_ * some * mix(0.7, 0.92, chop);
  // And darker strokes in the troughs.
  float trough = marks(vec2(p.x + 9.0, p.y + 0.35), px, vec2(30.0, 8.5), 0.48, 0.2 * (1.0 - swell), 37.0);
  ink.a = max(ink.a, trough * 0.55 * smoothstep(2.0, 18.0, s));

  // Lines that follow the shore, then the wash itself.
  float wob = 0.5 * sin(p.x * 0.55 + uTime * 0.25) + (nz.g - 0.5) * 1.6;
  float ring = (s + wob * 0.55) / 1.5 + uTime * 0.05;
  float d = abs(fract(ring) - 0.5) * 1.5;
  float w = max(0.075 * (1.0 - s / 8.0), 0.0);
  float shoreLine = clamp((w - d) / px + 0.5, 0.0, 1.0) * step(0.34, nz.r) * step(0.001, w);
  ink.xz *= 1.0 - shoreLine * 0.95;
  float wash = 0.3 + 0.22 * sin(uTime * 0.8 + p.x * 0.35) + (nz.g - 0.5) * 0.7;
  float foam = 1.0 - smoothstep(-px, px, s - wash);
  ink *= 1.0 - foam;
  float lip = clamp((max(0.03, px * 0.6) - abs(s - wash)) / px + 0.5, 0.0, 1.0);
  ink.a = max(ink.a, lip * 0.7 * step(0.4, nz.r));

  // The sun's shade from the quay and the boats.
  float lit = sunlight(vW, vec3(0.0, 1.0, 0.0));
  shadeInto(ink, vec2(p.x, p.y * 1.4), px, (1.0 - lit) * 0.5 * uDirect * uShade, 0.9);

  // Something very large has been here: rings going out from it, and white water where it breaks through.
  if (uWhale.w > 0.01) {
    vec2 q = p - uWhale.xy;
    q = vec2(q.x * 0.813 + q.y * 0.582, q.y * 0.813 - q.x * 0.582) * vec2(0.42, 1.0);
    float r = length(q) + (nz.g - 0.5) * 0.7;
    float ring = abs(fract(r * 0.62 - uTime * 0.32) - 0.5) / 0.62;
    float wide = 0.2 * (1.0 - smoothstep(1.6, 7.5, r)) * uWhale.w;
    float cut_ = clamp((wide - ring) / px + 0.5, 0.0, 1.0) * step(0.004, wide) * step(0.3, nz.r + 0.2 * uWhale.w);
    float churn = step(r, 1.2 + 1.3 * (nz.g - 0.4) + 0.25 * sin(p.x * 2.1 + p.y * 3.1 + uTime * 1.6)) * step(0.35, uWhale.w);
    ink *= 1.0 - max(cut_, churn);
  }

  // Lamps along the quay, laid down on the water in broken strokes.
  float glow = 0.0;
  if (uNight > 0.01) {
    float jog = (hash(vec2(floor(p.y * 2.2 + 0.2 * sin(uTime + p.x)), 4.0)) - 0.5) * 1.5;
    vec2 from = vec2(p.x + jog, p.y - s * 1.0 - 1.6);
    vec2 at = (from - vec2(${BOUNDS.x0}.0, ${BOUNDS.z0}.0)) / vec2(${BOUNDS.w}.0, ${BOUNDS.d}.0);
    float l = texture(uLight, at).r;
    float stroke = marks(vec2(p.x, p.y + 0.1 * sin(uTime * 0.9 + p.x)), px, vec2(26.0, 7.0), 0.5, 0.5 * l * (1.0 - smoothstep(3.0, 13.0, s)), 51.0);
    glow = stroke * uNight * step(0.4, s);
    ink = mix(ink, vec4(0.0, 0.1, 0.75, 0.0), glow);
  }

  float e = block(p, vec2(1.5, 6.0), vec2(62.0, 47.0), 22.0) + (far.g - 0.5) * 10.0;
  float keep = 1.0 - smoothstep(-13.0, 1.0, e);
  float torn = marks(vec2(p.x + 0.4 * sin(p.y), p.y), px, vec2(58.0, 7.0), 0.5, keep * 0.6 + 0.04 * (1.0 - smoothstep(2.0, 14.0, e)), 41.0);
  ink *= max(smoothstep(0.82, 0.98, keep), torn);
  oPlate = ink;
  oId = vec4(1.0 / 255.0, 0.0, keep < 0.75 ? 0.0 : 0.3, glow);
}
`;

export interface Ground {
  land: BufferGeometry;
  sea: BufferGeometry;
  landMaterial: RawShaderMaterial;
  seaMaterial: RawShaderMaterial;
}

/** The map arrives a slice at a time from `map`; nothing should be drawn before it's done. */
export function buildGround(u: Shared): Ground & { map: Generator<void> } {
  return {
    map: groundMap((t) => { u.uGround.value = t; }),
    land: landGeometry(),
    sea: seaGeometry(),
    landMaterial: material("land", u, VS, LAND, { blending: NoBlending }),
    seaMaterial: material("sea", u, SEA_VS, SEA, { blending: NoBlending }),
  };
}
