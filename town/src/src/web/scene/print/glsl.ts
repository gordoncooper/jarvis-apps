// The cutting tools every shader shares. Hatching is measured in the world, not on the screen, so it
// stays on the wall it was cut into; as you come closer new cuts open between the old ones, so the
// lines keep about the same width on the page and never swarm.

import { GLSL3, Matrix4, NormalBlending, NoBlending, RawShaderMaterial, Vector3, Vector4, type IUniform, type ShaderMaterialParameters } from "three";

export const MOVERS = 24;
export const BUILDS = 32;

export type Uniforms = Record<string, IUniform>;

/** One set of uniforms, shared by reference: write once a frame, every material sees it. */
export function sharedUniforms() {
  return {
    uTime: { value: 0 },
    /** World units under one CSS pixel, for each unit of distance from the eye. */
    uPx: { value: 0.001 },
    uSun: { value: new Vector3(0.4, 0.8, 0.4) },
    /** How hard the light is: 1 in sun, 0 under cloud. */
    uDirect: { value: 1 },
    uShade: { value: 1 },
    uShadowMat: { value: new Matrix4() },
    uShadow: { value: null as unknown },
    uNoise: { value: null as unknown },
    uGround: { value: null as unknown },
    uSigns: { value: null as unknown },
    uLight: { value: null as unknown },
    /** Blossom, autumn, leaves on the trees, lying snow. */
    uSeason: { value: new Vector4(0, 0, 1, 0) },
    uWind: { value: 0 },
    uWet: { value: 0 },
    uNight: { value: 0 },
    /** From what the camera looks at, towards the camera. */
    uEyeDir: { value: new Vector3(0, 0.6, 0.8) },
    uBuild: { value: Array.from({ length: BUILDS }, () => new Vector4()) },
    uMover: { value: Array.from({ length: MOVERS }, () => new Matrix4()) },
    /** 0 the whole town, 1 among the people. */
    uClose: { value: 0 },
    uCloud: { value: 0 },
    /** 1 when frames run long: fewer looks at the shadow map and at the plates. */
    uLite: { value: 0 },
    /** How strong the lights in the northern sky are. */
    uAurora: { value: 0 },
    /** Where the lifted roof hangs and how large, then the middle it was lifted from. */
    uLid: { value: new Vector4(0, 0, 0, 1) },
    uLidFrom: { value: new Vector3() },
    /** The opened room: its middle, and its half sizes. */
    uRoom: { value: new Vector4(0, 0, 1, 1) },
    /** The whale's place on the water, how far round it is, and whether it's there. */
    uWhale: { value: new Vector4(0, 0, 0, 0) },
  };
}
export type Shared = ReturnType<typeof sharedUniforms>;

const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

export const VERT = HEAD + /* glsl */ `
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
uniform float uTime;
uniform float uWind;
uniform vec4 uSeason;
`;

export const FRAG = HEAD + /* glsl */ `
layout(location = 0) out vec4 oPlate;
layout(location = 1) out vec4 oId;
uniform sampler2D uNoise;
uniform float uPx;
uniform float uTime;
uniform vec3 uSun;
uniform float uDirect;
uniform float uShade;
uniform float uNight;
uniform vec4 uSeason;
uniform float uClose;
uniform float uLite;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

// Parallel cuts across c (world units). tone is how much of the area they cover, gap the least
// distance between two on the page. Every other cut closes as you draw back.
float cuts(float c, float px, float tone, float gap) {
  float want = -log2(gap * px);
  float l = floor(want);
  float g = smoothstep(0.5, 1.0, want - l);
  float s = exp2(l) * 2.0;
  float u = c * s;
  float i = floor(u + 0.5);
  float d = abs(u - i);
  float odd = mod(i, 2.0);
  float hw = tone * mix(1.0 - 0.5 * g, 0.5 * g, odd);
  float aa = max(fwidth(c) * s, 0.02) * 0.75;
  float ink = clamp((hw - d) / aa + 0.5, 0.0, 1.0) * step(0.004, hw);
  return mix(ink, tone, smoothstep(0.55, 1.1, aa));
}

// The tone to cut for a surface turned towards or away from the light.
float turned(float ndl, float lit) {
  float sunny = mix(0.62, 0.0, smoothstep(-0.12, 0.42, ndl));
  sunny = max(sunny, (1.0 - lit) * 0.56);
  return sunny;
}

float marksAt(vec2 q, float len, float wid, float seed) {
  q.x += 0.5 * mod(floor(q.y), 2.0);
  vec2 i = floor(q);
  vec2 f = fract(q) - 0.5;
  float h = hash(i + seed);
  f.x += (h - 0.5) * 0.35;
  f.y += (fract(h * 7.31) - 0.5) * 0.5;
  float l = len * (0.55 + 0.45 * fract(h * 13.7));
  float x = f.x / l;
  float w = wid * (1.0 - x * x) * (0.6 + 0.4 * fract(h * 29.1));
  float aa = max(fwidth(q.y), 0.02) * 0.8;
  // Neighbouring cells jump, so keep the blur from blowing up at the seams.
  aa = min(aa, 0.5);
  return clamp((w - abs(f.y)) / aa + 0.5, 0.0, 1.0) * step(0.0, w);
}

// Single gouge marks, one to a cell, that keep their size on the page.
float marks(vec2 p, float px, vec2 cell, float len, float wid, float seed) {
  float want = -log2(cell.y * px);
  float l = floor(want);
  float g = smoothstep(0.35, 1.0, want - l);
  float s = exp2(l);
  vec2 k = vec2(cell.y / cell.x, 1.0);
  float a = marksAt(p * s * k, len, wid * (1.0 - g), seed);
  float b = marksAt(p * s * 2.0 * k, len, wid * g, seed + 7.0);
  return max(a, b) * smoothstep(0.0, 0.03, wid);
}

// The shade side: a flat tint on the blue plate under cuts on the key.
void shadeInto(inout vec4 ink, vec2 uv, float px, float tone, float bend) {
  float n = texture(uNoise, uv * 0.11).r;
  float t = clamp(tone * (0.5 + 0.62 * n), 0.0, 0.94);
  float c = uv.x * 0.62 + uv.y * 0.78 + (n - 0.5) * bend * 0.55;
  float k = tone > 0.02 ? cuts(c, px, t, 2.7) : 0.0;
  float flat_ = smoothstep(0.02, 0.2, tone) * 0.35 + smoothstep(0.24, 0.32, tone) * 0.65;
  ink.x = min(1.0, ink.x + 0.3 * flat_);
  ink.y = min(1.0, ink.y + 0.07 * flat_);
  ink.a = max(ink.a, k * 0.82);
}
`;

export const SHADOWS = /* glsl */ `
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMat;
float sunlight(vec3 w, vec3 n) {
  vec4 s = uShadowMat * vec4(w + n * 0.09, 1.0);
  vec3 q = s.xyz * 0.5 + 0.5;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 1.0;
  // Four looks, then a clean edge: a cut shadow has no penumbra.
  float z = q.z - 0.0012;
  if (uLite > 0.5) return mix(1.0, smoothstep(0.3, 0.7, texture(uShadow, vec3(q.xy, z))), uDirect);
  float e = 0.00036;
  float s4 = texture(uShadow, vec3(q.xy + vec2(e, e * 0.4), z)) + texture(uShadow, vec3(q.xy + vec2(-e * 0.4, e), z)) + texture(uShadow, vec3(q.xy + vec2(-e, -e * 0.4), z)) + texture(uShadow, vec3(q.xy + vec2(e * 0.4, -e), z));
  return mix(1.0, smoothstep(0.38, 0.62, s4 * 0.25), uDirect);
}
`;

export function material(name: string, uniforms: Uniforms, vertexShader: string, fragmentShader: string, more: ShaderMaterialParameters = {}): RawShaderMaterial {
  return new RawShaderMaterial({ name, glslVersion: GLSL3, uniforms, vertexShader, fragmentShader, blending: more.blending ?? (more.transparent ? NormalBlending : NoBlending), ...more });
}
