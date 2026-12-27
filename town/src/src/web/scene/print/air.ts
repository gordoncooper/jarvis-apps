// What's in the air: chimney smoke, rain and snow, gulls, and the lighthouse's beam. One draw call each.

import { BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, MaxEquation, Mesh, NoBlending, OneFactor, Vector3, type RawShaderMaterial } from "three";
import { FRAG, material, VERT, type Shared } from "./glsl.ts";
import type { Flue } from "./kit.ts";
import { seeded } from "./noise.ts";

const PUFFS = 5;

/** A small ball, for puffs. */
function ball(rings: number, seg: number): { pos: number[]; index: number[] } {
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i++) for (let s = 0; s <= seg; s++) {
    const a = -Math.PI / 2 + (i / rings) * Math.PI;
    const b = (s / seg) * Math.PI * 2;
    pos.push(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b));
    if (i < rings && s < seg) { const k = i * (seg + 1) + s; if (i) index.push(k, k + 1, k + seg + 2); if (i < rings - 1) index.push(k, k + seg + 2, k + seg + 1); }
  }
  return { pos, index };
}

export interface Smoke {
  mesh: Mesh;
  /** How much each flue smokes, 0 to 1; the last few are spare, and up to 2 for something that's really on fire. */
  amount: Float32Array;
  /** Reads the flues again, once the chimneys are up. */
  lay(): void;
  /** Moves a spare flue. */
  put(spare: number, x: number, y: number, z: number): void;
  update(): void;
}
export const SPARE = 4;

/** Smoke as a printer cuts it: solid white curls with a line round them, thinning to nothing. */
export function makeSmoke(u: Shared, flues: readonly Flue[]): Smoke {
  const total = 40;
  const shape = ball(4, 7);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(shape.pos), 3));
  g.setIndex(shape.index);
  const from = new Float32Array(total * PUFFS * 4);
  const much = new Float32Array(total * PUFFS);
  const place = new InstancedBufferAttribute(from, 4);
  g.setAttribute("aFrom", place);
  const amount = new InstancedBufferAttribute(much, 1);
  amount.setUsage(DynamicDrawUsage);
  g.setAttribute("aMuch", amount);
  g.instanceCount = 0;
  const mat = material("smoke", u, VERT + /* glsl */ `
in vec3 position;
in vec4 aFrom;
in float aMuch;
out vec3 vN;
out vec3 vW;
out float vZ;
flat out float vWho;
flat out float vThick;
void main() {
  float age = fract(uTime * 0.055 + aFrom.w);
  float r = (0.2 + 0.62 * age) * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.62, 1.0, age)) * (0.35 + 0.65 * min(aMuch, 1.0)) * (1.0 + 1.6 * max(aMuch - 1.0, 0.0));
  if (aMuch < 0.02) r = 0.0;
  vec3 c = aFrom.xyz;
  float w = 0.25 + uWind * 1.5;
  vThick = max(aMuch - 1.0, 0.0);
  c.y += age * (3.6 - uWind * 1.6) * (1.0 + vThick);
  c.x += age * age * 4.6 * w + 0.22 * sin(age * 9.0 + aFrom.w * 20.0);
  c.z -= age * age * 1.2 * w + 0.16 * cos(age * 8.0 + aFrom.w * 11.0);
  vec3 p = c + position * r * vec3(1.12, 0.9, 1.0);
  vN = position; vW = p; vWho = aFrom.x + aFrom.z * 0.37;
  vec4 v = viewMatrix * vec4(p, 1.0);
  vZ = -v.z;
  gl_Position = r <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
}`, FRAG + /* glsl */ `
in vec3 vN;
in vec3 vW;
in float vZ;
flat in float vWho;
flat in float vThick;
void main() {
  float px = max(vZ * uPx, 1e-4);
  float tone = 0.42 * smoothstep(0.35, -0.6, dot(normalize(vN), normalize(uSun + vec3(0.0, 0.6, 0.0))));
  vec4 ink = vec4(0.04, 0.0, 0.03, 0.0);
  float k = cuts(vW.y * 1.4 + vW.x * 0.5, px, tone, 3.4);
  ink.x = max(ink.x, k * 0.6);
  ink = mix(ink, vec4(0.34, 0.24, 0.22, 0.42), vThick);
  ink.a = max(ink.a, k * mix(0.35, 0.85, vThick));
  oPlate = ink;
  oId = vec4(0.6, fract(vWho * 0.13) * 0.9, 0.55, 0.0);
}`, { blending: NoBlending });
  const mesh = new Mesh<BufferGeometry, RawShaderMaterial>(g, mat);
  mesh.frustumCulled = false;
  const flue = new Float32Array(total);
  const at = new Float32Array(total * 3);
  let lit = -1;
  return {
    mesh, amount: flue,
    lay() {
      if (flues.length + SPARE > total) throw new Error("more chimneys than smoke");
      flues.forEach((f, i) => { at[i * 3] = f.x; at[i * 3 + 1] = f.y; at[i * 3 + 2] = f.z; });
      lit = -1;
    },
    put(spare, x, y, z) { const i = (flues.length + spare) * 3; at[i] = x; at[i + 1] = y; at[i + 2] = z; lit = -1; },
    update() {
      // Only the chimneys that are smoking are drawn, packed to the front.
      let key = 0;
      let n = 0;
      let any = false;
      for (let i = 0; i < total; i++) {
        const v = flue[i]!;
        if (v < 0.02) continue;
        key = (key * 41 + i + 1) % 1000003;
        for (let k = 0; k < PUFFS; k++) if (much[n * PUFFS + k] !== v) { much[n * PUFFS + k] = v; any = true; }
        n++;
      }
      if (key !== lit) {
        lit = key;
        let to = 0;
        for (let i = 0; i < total; i++) {
          if (flue[i]! < 0.02) continue;
          for (let k = 0; k < PUFFS; k++) { from[to++] = at[i * 3]!; from[to++] = at[i * 3 + 1]!; from[to++] = at[i * 3 + 2]!; from[to++] = k / PUFFS + (i * 0.37) % 1; }
        }
        place.needsUpdate = any = true;
        g.instanceCount = n * PUFFS;
      }
      if (any) amount.needsUpdate = true;
    },
  };
}

export interface Falling { mesh: Mesh; set(rain: number, snow: number, x: number, y: number, z: number, span: number): void }

/** Rain is short cuts of ink; snow is spots where there's none. */
export function makeFalling(u: Shared, count: number): Falling {
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const rnd = seeded(3);
  const at = new Float32Array(count * 4);
  for (let i = 0; i < at.length; i++) at[i] = rnd();
  g.setAttribute("aAt", new InstancedBufferAttribute(at, 4));
  g.instanceCount = 0;
  const own = { ...u, uMid: { value: new Vector3() }, uSpan: { value: 20 }, uSnowing: { value: 0 } };
  const mat = material("falling", own, VERT + /* glsl */ `
in vec3 position;
in vec4 aAt;
uniform vec3 uMid;
uniform float uSpan;
uniform float uSnowing;
uniform float uPx;
out vec2 vQ;
out float vZ;
void main() {
  float high = uSpan * 0.55;
  float fall = mix(1.5 + aAt.w * 0.5, 0.055 + 0.03 * aAt.w, uSnowing) * uTime;
  vec3 c = vec3(aAt.x, fract(aAt.y - fall), aAt.z);
  c.x += uWind * (1.0 - c.y) * mix(0.18, 0.5, uSnowing);
  // Tiled in the world, so that it doesn't travel with the camera.
  vec2 xz = fract(c.xz - uMid.xz / uSpan) - 0.5;
  vec3 p = vec3(uMid.x + xz.x * uSpan, uMid.y - 1.0 + c.y * high, uMid.z + xz.y * uSpan);
  if (uSnowing > 0.5) { p.x += 0.35 * sin(uTime * 0.9 + aAt.w * 40.0); p.z += 0.3 * cos(uTime * 0.7 + aAt.w * 33.0); }
  vec4 v = viewMatrix * vec4(p, 1.0);
  float px = -v.z * uPx;
  vZ = -v.z;
  vQ = position.xy;
  if (uSnowing > 0.5) v.xy += (position.xy - vec2(0.0, 0.5)) * vec2(1.0, 2.0) * px * (1.5 + 1.8 * aAt.w);
  else {
    vec2 along = normalize(vec2(uWind * 0.32 + 0.1, 1.0));
    v.xy += along * position.y * px * (16.0 + 16.0 * aAt.w) + vec2(along.y, -along.x) * position.x * px * (0.6 + 0.35 * aAt.w);
  }
  gl_Position = projectionMatrix * v;
}`, FRAG + /* glsl */ `
in vec2 vQ;
in float vZ;
uniform float uSnowing;
void main() {
  if (uSnowing > 0.5) {
    vec2 q = vec2(vQ.x, vQ.y * 2.0 - 1.0);
    if (dot(q, q) > 1.0) discard;
    oPlate = vec4(0.0);
    oId = vec4(1.0 / 255.0, 0.0, 0.0, 0.55);
    return;
  }
  oPlate = vec4(0.5, 0.0, 0.0, 0.78 * (1.0 - uNight));
  oId = vec4(1.0 / 255.0, 0.0, 0.0, 0.0);
}`, { blending: NoBlending, depthWrite: false });
  const mesh = new Mesh<BufferGeometry, RawShaderMaterial>(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  mesh.visible = false;
  return {
    mesh,
    set(rain, snow, x, y, z, span) {
      const much = Math.max(rain, snow);
      mesh.visible = much > 0.02;
      g.instanceCount = Math.floor(count * Math.min(1, much));
      own.uSnowing.value = snow > rain ? 1 : 0;
      own.uMid.value.set(x, y, z);
      own.uSpan.value = span;
    },
  };
}

/** Eleven gulls with nothing better to do. */
export function makeGulls(u: Shared): Mesh {
  const g = new InstancedBufferGeometry();
  // Two wings with an elbow, and a body: x out along the wing, z back.
  const p = [0, 0, 0.16, 0, 0, -0.12, 0.42, 0.08, -0.06, 0.42, 0.08, 0.06, 1, 0, 0.12, -0.42, 0.08, -0.06, -0.42, 0.08, 0.06, -1, 0, 0.12, 0, 0.03, -0.3, 0.05, 0, 0, -0.05, 0, 0, 0, 0, 0.34];
  g.setAttribute("position", new BufferAttribute(new Float32Array(p), 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 0, 5, 1, 0, 6, 5, 6, 7, 5, 8, 9, 11, 8, 11, 10]);
  const rnd = seeded(12);
  const n = 11;
  const ring = new Float32Array(n * 4);
  const beat = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    ring.set([-38 + rnd() * 84, 7 + rnd() * 6, 33 + rnd() * 8, 4 + rnd() * 7], i * 4);
    beat.set([rnd() * 6.28, (rnd() < 0.5 ? -1 : 1) * (0.14 + rnd() * 0.12), rnd(), 0.6 + rnd() * 0.25], i * 4);
  }
  g.setAttribute("aRing", new InstancedBufferAttribute(ring, 4));
  g.setAttribute("aBeat", new InstancedBufferAttribute(beat, 4));
  const mat = material("gulls", u, VERT + /* glsl */ `
in vec3 position;
in vec4 aRing;
in vec4 aBeat;
out float vTip;
void main() {
  float a = aBeat.x + uTime * aBeat.y;
  float s = sign(aBeat.y);
  vec3 c = vec3(aRing.x + sin(a) * aRing.w, aRing.y + sin(a * 2.0 + aBeat.z * 6.0) * 0.8, aRing.z + cos(a) * aRing.w * 0.6);
  float glide = smoothstep(0.1, 0.7, sin(uTime * 0.5 + aBeat.z * 20.0));
  float flap = sin(uTime * 7.0 + aBeat.z * 30.0) * glide;
  vec3 q = position * aBeat.w * 1.15;
  q.y += abs(position.x) * (0.18 + 0.5 * flap);
  vec2 f = vec2(cos(a), -sin(a) * 0.6) * s;
  f = normalize(f);
  float bank = 0.35 * s;
  q.y += q.x * bank;
  vec3 p = c + vec3(f.y, 0.0, -f.x) * q.x + vec3(0.0, q.y, 0.0) - vec3(f.x, 0.0, f.y) * q.z;
  vTip = abs(position.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, FRAG + /* glsl */ `
in float vTip;
void main() {
  oPlate = mix(vec4(0.0, 0.0, 0.02, 0.0), vec4(0.3, 0.1, 0.0, 0.75), step(0.8, vTip));
  oId = vec4(0.608, 0.5, 0.6, 0.0);
}`, { side: 2, blending: NoBlending });
  g.instanceCount = n;
  const mesh = new Mesh<BufferGeometry, RawShaderMaterial>(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}

/** The light's two arms: cut out of the night in lines that run from the lamp. */
export function makeBeam(u: Shared, at: { x: number; y: number; z: number }): { mesh: Mesh; angle: { value: number }; power: { value: number } } {
  const pos: number[] = [];
  const index: number[] = [];
  const long = 78;
  for (const s of [1, -1]) for (const up of [0, 1]) {
    // Two crossed fans an arm, so there's always one side on.
    const base = pos.length / 3;
    const n = 6;
    for (let i = 0; i <= n; i++) for (const k of [-1, 1]) {
      const t = i / n;
      const w = 0.25 + t * 4.6;
      pos.push(up ? 0 : k * w, up ? k * w * 0.6 : 0, s * (0.9 + t * long));
    }
    for (let i = 0; i < n; i++) { const a = base + i * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  const own = { ...u, uAngle: { value: 0 }, uPower: { value: 0 }, uAt: { value: new Vector3(at.x, at.y, at.z) } };
  const mat = material("beam", own, VERT + /* glsl */ `
in vec3 position;
uniform float uAngle;
uniform vec3 uAt;
out vec3 vQ;
void main() {
  vQ = position;
  float s = sin(uAngle), c = cos(uAngle);
  vec3 q = position;
  q.y -= abs(position.z) * 0.035;
  vec3 p = uAt + vec3(q.x * c + q.z * s, q.y, -q.x * s + q.z * c);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, FRAG + /* glsl */ `
in vec3 vQ;
uniform float uPower;
void main() {
  float far = (abs(vQ.z) - 0.9) / ${long}.0;
  float w = 0.25 + far * 4.6;
  float across = abs(vQ.x) > 0.0001 ? vQ.x / w : vQ.y / (w * 0.6);
  float edge = 1.0 - smoothstep(0.75, 1.0, abs(across));
  float open_ = (1.0 - far) * 0.95;
  float ray = abs(fract(across * 4.5 + 0.5) - 0.5) * 2.0;
  float cut_ = smoothstep(open_ + 0.12, open_ - 0.12, ray) * step(hash(vec2(floor(across * 4.5 + 0.5), 2.0)) * 0.5 + 0.5, 1.6 - far);
  oPlate = vec4(0.0);
  oId = vec4(0.0, 0.0, 0.0, edge * cut_ * (1.0 - far * 0.8) * 0.8 * uPower);
}`, { side: 2, depthWrite: false, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor });
  const mesh = new Mesh<BufferGeometry, RawShaderMaterial>(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  mesh.visible = false;
  return { mesh, angle: own.uAngle, power: own.uPower };
}

/** Lights in the northern sky: four curtains standing far behind the hill, cut in upright strokes. */
export function makeAurora(u: Shared): Mesh {
  const pos: number[] = [];
  const index: number[] = [];
  const n = 56;
  for (let c = 0; c < 4; c++) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) for (const up of [0, 1]) pos.push(i / n, up, c);
    for (let i = 0; i < n; i++) { const a = base + i * 2; index.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  const mat = material("aurora", u, VERT + /* glsl */ `
in vec3 position;
out vec2 vQ;
flat out float vWho;
out float vAlong;
out float vZ;
void main() {
  float t = uTime * 0.16;
  float c = position.z;
  float a = position.x * 2.0 - 1.0;
  // Each hangs in folds that travel along it.
  float fold = 3.4 * sin(a * 4.6 + t * 1.7 + c * 2.1) + 1.7 * sin(a * 11.0 - t * 2.3 + c);
  vec3 p = vec3(a * (62.0 + 9.0 * c) + 2.6 * sin(a * 7.0 + t + c * 3.0), 0.0, -60.0 - 7.0 * c + fold);
  float foot = 9.0 + 2.6 * c + 1.9 * sin(a * 3.1 + c * 1.9 + t * 0.7);
  float tall = (13.0 + 3.5 * c) * (0.6 + 0.4 * sin(a * 2.4 + c * 2.7 - t));
  p.y = foot + position.y * tall;
  vQ = vec2(a, position.y); vWho = c; vAlong = p.x + fold;
  vec4 v = viewMatrix * vec4(p, 1.0);
  vZ = -v.z;
  gl_Position = projectionMatrix * v;
}`, FRAG + /* glsl */ `
in vec2 vQ;
flat in float vWho;
in float vAlong;
in float vZ;
uniform float uAurora;
void main() {
  float t = uTime * 0.16;
  float ray = texture(uNoise, vec2(vAlong * 0.021 + t * 0.06, vWho * 0.27 + t * 0.03)).r;
  float ends = smoothstep(1.0, 0.72, abs(vQ.x));
  // Hard along the foot, thinning upwards.
  float much = smoothstep(0.0, 0.05, vQ.y) * pow(1.0 - vQ.y, 0.85) * (0.35 + 1.1 * ray) * ends * uAurora;
  // Strokes a fixed width on the page, however far the hill is.
  float px = max(vZ * uPx, 1e-4);
  if (cuts(vAlong + 0.1 * sin(vQ.y * 7.0 + vAlong), px, clamp(much, 0.0, 0.9), 4.0) < 0.5) discard;
  oPlate = vec4(0.0);
  float rose = smoothstep(0.38, 0.9, vQ.y + 0.3 * (ray - 0.5));
  oId = vec4(2.0 / 255.0, rose, 0.0, clamp(0.55 + 0.5 * ray - 0.35 * vQ.y, 0.0, 1.0) * uAurora);
}`, { side: 2, blending: NoBlending });
  const mesh = new Mesh<BufferGeometry, RawShaderMaterial>(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  return mesh;
}
