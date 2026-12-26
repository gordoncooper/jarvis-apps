// The shader for everything built, planted or moored. One program: the pattern byte says which way a
// surface is cut, the part byte what it does when its building is opened.

import { FrontSide, NoBlending, type RawShaderMaterial } from "three";
import { BUILDS, FRAG, material, MOVERS, SHADOWS, VERT, type Shared } from "./glsl.ts";

const PLACED = /* glsl */ `
in vec3 position;
in vec4 normal;
in vec2 uv;
in vec4 aInk;
in vec4 aId;
in vec4 aTag;
uniform mat4 uMover[${MOVERS}];
uniform vec4 uBuild[${BUILDS}];
uniform vec3 uEyeDir;
uniform vec4 uLid;
uniform vec3 uLidFrom;
uniform vec4 uRoom;

// Puts a vertex where it is now: moving parts, open buildings, wind, bare trees.
void place(out vec3 p, out vec3 n) {
  p = position;
  n = normal.xyz;
  int part = int(aTag.z + 0.5);
  if (part == 2) {
    vec4 b = uBuild[int(aTag.y + 0.5)];
    float a = aTag.w / 256.0 * 6.2831853;
    float near = smoothstep(-0.3, 0.15, dot(vec2(sin(a), cos(a)), normalize(uEyeDir.xz)));
    p.y = min(p.y, b.z + mix(9.0, mix(2.35, 0.55, near), smoothstep(0.0, 1.0, b.y)));
    return;
  }
  if (part == 3) {
    // Whatever stands against a wall that's been cut down is cut down with it.
    vec4 b = uBuild[int(aTag.y + 0.5)];
    if (b.y < 0.01) { p = vec3(0.0, -50.0, 0.0); return; }
    vec2 e = normalize(uEyeDir.xz);
    float reach = abs(e.x) * uRoom.z + abs(e.y) * uRoom.w;
    float front = dot(p.xz - uRoom.xy, e) - reach + 0.95;
    p.y = min(p.y, b.z + mix(2.3, 0.72, smoothstep(0.0, 0.1, front)));
    return;
  }
  // Boards on the pavement, taken in when the door's shut.
  if (part == 7 && uBuild[int(aTag.y + 0.5)].w < 0.5) { p = vec3(0.0, -50.0, 0.0); return; }
  int mv = int(aTag.x + 0.5);
  if (mv > 0) {
    mat4 m = uMover[mv];
    p = (m * vec4(p, 1.0)).xyz;
    n = mat3(m) * n;
  }
  if (part == 1) {
    // The lid goes where the scene has found room for it, shrinking as it goes.
    float o = uBuild[int(aTag.y + 0.5)].y;
    if (o > 0.0) {
#ifdef SHADOW
      p = vec3(0.0, -50.0, 0.0);
#else
      float e = o * o * (3.0 - 2.0 * o);
      p = mix(p, uLid.xyz + (p - uLidFrom) * uLid.w, e) + vec3(0.0, sin(e * 3.1416) * 2.0, 0.0);
#endif
    }
  }
  if (part == 8) {
    // Afloat: aTag.w is where it is in the swell.
    float r = aTag.w / 255.0 * 40.0;
    p.y += 0.07 * sin(uTime * 0.9 + r) * (0.7 + uWind);
    p.x += 0.05 * (p.y + 0.5) * sin(uTime * 0.75 + r) * (0.6 + uWind);
  }
  if (part == 4 || part == 6) {
    // Leaves: aTag.w is the tree's own chance, uv.y the height above the ground it hangs from.
    float r = aTag.w / 255.0;
    float gust = sin(uTime * (0.9 + r) + p.x * 0.35 + r * 6.0) * 0.6 + sin(uTime * 2.3 + p.z * 0.5 + r * 9.0) * 0.4;
    p.x += gust * uWind * 0.16;
    p.z += gust * uWind * 0.05;
    if (part == 6) {
      float gone = 1.0 - smoothstep(r * 0.6, r * 0.6 + 0.4, uSeason.z);
      p -= n * gone * 1.15;
      if (gone > 0.985) p = vec3(0.0, -50.0, 0.0);
    }
  }
  if (part == 5) {
    float hang = aTag.w / 255.0;
    float s = sin(uTime * 2.1 + p.x * 1.7 + p.z * 1.3) + 0.5 * sin(uTime * 3.7 + p.x * 2.9);
    p.x += hang * uWind * (0.35 + 0.16 * s);
    p.z += hang * (0.05 * s * (0.3 + uWind) + uWind * 0.1);
    p.y += hang * uWind * 0.14;
  }
}
`;

const VS = VERT + PLACED + /* glsl */ `
out vec3 vW;
out vec3 vN;
out vec2 vUv;
flat out vec4 vInk;
flat out vec4 vId;
flat out vec3 vLit;
out float vZ;
void main() {
  vec3 p; vec3 n;
  place(p, n);
  vW = p; vN = n; vUv = uv; vInk = aInk; vId = aId;
  vec4 b = uBuild[int(aTag.y + 0.5)];
  vLit = vec3(b.x, aTag.w / 255.0, aTag.z);
  vec4 v = viewMatrix * vec4(p, 1.0);
  vZ = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

const FS = FRAG + SHADOWS + /* glsl */ `
in vec3 vW;
in vec3 vN;
in vec2 vUv;
flat in vec4 vInk;
flat in vec4 vId;
flat in vec3 vLit;
in float vZ;
uniform sampler2D uSigns;

float rule(float c, float every, float px, float wide) {
  // One thin line every so often, gone before it would clog.
  float d = abs(fract(c / every + 0.5) - 0.5) * every;
  float w = max(wide, px * 0.42);
  float show = smoothstep(3.0, 7.5, every / px);
  return clamp((w - d) / max(fwidth(c), 1e-4) + 0.5, 0.0, 1.0) * show;
}

void main() {
  float px = max(vZ * uPx, 1e-4);
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  int pat = int(vId.w + 0.5);
  int part = int(vLit.z + 0.5);
  vec4 ink = vInk;
  float glow = 0.0;
  float line = vId.z / 255.0;
  float noShade = 0.0;
  vec4 nz = texture(uNoise, vUv * 0.17 + vId.x * 0.013);
  float bend = 0.5;

  if (pat == 1 || pat == 6) {
    // Brick and stone: courses, with the uprights only where the cutter bothered.
    vec2 size = pat == 1 ? vec2(0.42, 0.17) : vec2(0.78, 0.36);
    float row = floor(vUv.y / size.y);
    float jog = pat == 1 ? mod(row, 2.0) * 0.5 : hash(vec2(row, 3.0));
    float some = smoothstep(0.42, 0.56, nz.r + 0.1 * uClose);
    float k = rule(vUv.y, size.y, px, 0.008);
    float up = rule(vUv.x + jog * size.x, size.x, px, 0.008);
    ink.a = max(ink.a, max(k, up) * some * 0.75);
    float b = hash(vec2(floor(vUv.x / size.x + jog), row));
    ink.xyz *= 1.0 + (b - 0.5) * 0.3 * smoothstep(3.0, 7.0, size.y / px);
  } else if (pat == 2) {
    ink.a = max(ink.a, rule(vUv.x, 0.24, px, 0.009) * (0.55 + 0.45 * step(0.4, nz.g)));
    ink.xyz *= 1.0 + (hash(vec2(floor(vUv.x / 0.24 + 0.5), 1.0)) - 0.5) * 0.22;
  } else if (pat == 8) {
    ink.a = max(ink.a, rule(vUv.y, 0.22, px, 0.01) * 0.8);
  } else if (pat == 3 || pat == 18) {
    // Slates and tiles: a cut along each course, thicker in patches.
    float every = pat == 3 ? 0.3 : 0.36;
    float row = floor(vUv.y / every + 0.5);
    float wob = pat == 18 ? 0.035 * abs(sin(vUv.x * 11.0)) : 0.0;
    float k = rule(vUv.y + wob, every, px, 0.012 + 0.02 * nz.r);
    float up = rule(vUv.x + mod(row, 2.0) * 0.14, 0.28, px, 0.006) * step(0.5, nz.g);
    ink.a = max(ink.a, max(k * 0.85, up * 0.6));
    float b = hash(vec2(floor(vUv.x / 0.28 + mod(row, 2.0) * 0.5), row));
    ink.xyz *= 1.0 - 0.28 * step(0.82, b) * smoothstep(3.0, 6.0, every / px);
  } else if (pat == 4 || pat == 19) {
    float m = marks(vec2(vUv.y, vUv.x), px, vec2(12.0, 3.6), 0.42, 0.17, 3.0);
    ink.a = max(ink.a, m * 0.62);
  } else if (pat == 5) {
    // Glass: blue with a slash cut out of it; at night the lamp behind it.
    float slash = step(0.72, fract((vUv.x + vUv.y) * 1.1 + vId.x * 0.37));
    ink = vec4(mix(0.62, 0.06, slash), 0.0, 0.05, mix(0.34, 0.0, slash));
    float own = fract(vId.y * 0.617 + vId.x * 0.271);
    float on = smoothstep(own * 0.7, own * 0.7 + 0.25, vLit.x);
    ink = mix(ink, vec4(0.0, 0.1, 0.72, 0.0), on * max(uNight, 0.25));
    glow = on;
    noShade = 0.55 + on;
  } else if (pat == 7 || pat == 17) {
    // Leaves: the season's inks, then the crown cut into on its shady side.
    float turn = clamp(uSeason.y * 1.5 - vLit.y * 0.5 + (nz.r - 0.5) * 0.5, 0.0, 1.0);
    if (pat == 7) {
      vec4 gold = vLit.y < 0.35 ? vec4(0.02, 0.5, 0.95, 0.0) : vLit.y < 0.7 ? vec4(0.03, 0.2, 0.95, 0.0) : vec4(0.08, 0.85, 0.75, 0.0);
      ink = mix(ink, gold, turn);
      ink.xyz = mix(ink.xyz, vec3(0.02, 0.36, 0.06), uSeason.x * vInk.w * 8.0);
    }
    // Hedges and scrub keep their twigs when the leaves are gone.
    if (part == 4 && pat == 7) ink = mix(ink, vec4(0.25, 0.4, 0.55, 0.0), 1.0 - uSeason.z);
    if (part == 0 && pat == 7) ink = mix(ink, vec4(0.3, 0.3, 0.5, 0.0), 0.8 * (1.0 - uSeason.z));
    ink.a = 0.0;
    float ndl = dot(n, uSun);
    float dark = mix(0.55, 0.12, smoothstep(-0.35, 0.55, ndl));
    float m = marks(vUv + n.xz * 0.6, px, pat == 17 ? vec2(6.0, 6.0) : vec2(9.0, 6.0), 0.44, dark, vId.x);
    float light = marks(vUv * 1.07 + 3.3, px, vec2(9.0, 7.0), 0.36, 0.2 * smoothstep(0.35, 0.85, ndl), vId.x + 3.0);
    ink.xyz = min(vec3(1.0), ink.xyz + vec3(0.3, 0.1, 0.05) * smoothstep(0.35, -0.25, ndl));
    ink.a = max(ink.a, m * 0.85 * smoothstep(0.75, -0.1, ndl));
    ink *= 1.0 - light * 0.85;
    noShade = 0.75;
  } else if (pat == 9) {
    float s = step(0.5, fract(vUv.x / 0.62));
    ink = mix(vec4(0.0, 0.02, 0.08, 0.0), ink, s);
  } else if (pat == 10 || pat == 11) {
    float t = texture(uSigns, vUv).r;
    t = clamp((t - 0.5) / max(fwidth(t), 0.02) * 0.6 + 0.5, 0.0, 1.0);
    ink = pat == 10 ? mix(ink, vec4(0.2, 0.2, 0.1, 0.92), t) : ink * (1.0 - t);
    noShade = 0.6;
  } else if (pat == 12) {
    // Flowers: there from spring to autumn.
    float out_ = clamp(uSeason.z * 1.4 - uSeason.w - uSeason.y * 0.35, 0.0, 1.0);
    ink = mix(vec4(0.25, 0.1, 0.5, 0.05), ink, step(vLit.y * 0.8, out_));
  } else if (pat == 13) {
    vec4 ripe = vec4(0.02, 0.22, 0.9, 0.0);
    ink = mix(ink, ripe, clamp(uSeason.y * 1.4, 0.0, 1.0));
    ink = mix(vec4(0.12, 0.25, 0.45, 0.05), ink, uSeason.z);
    ink.a = max(ink.a, marks(vec2(vUv.y, vUv.x), px, vec2(9.0, 4.0), 0.45, 0.22, 1.0) * 0.7);
  } else if (pat == 14) {
    ink = vec4(0.0, 0.05, 0.6, 0.0);
    glow = vLit.x;
    noShade = 1.0;
  } else if (pat == 15) {
    // Flame: tongues of its own colour licked with the next one hotter. All but the hottest keep their hue.
    float f = sin(uTime * 7.0 - vW.y * 5.0 + 2.2 * sin(vW.x * 5.0 + vW.z * 3.0 + uTime * 3.0));
    float hot = step(0.35, f);
    ink = mix(vInk, vec4(0.0, vInk.y * 0.35, 0.95, 0.0), hot);
    glow = vInk.y < 0.2 ? 1.0 : 0.87;
    noShade = 1.0;
  } else if (pat == 16) {
    noShade = 1.0;
  } else if (pat == 20) {
    // Netting: mostly holes.
    float a = rule(vUv.x + vUv.y, 0.16, px, 0.012);
    float b = rule(vUv.x - vUv.y, 0.16, px, 0.012);
    float show = smoothstep(2.5, 6.0, 0.16 / px);
#ifdef NETS
    if (max(a, b) < 0.4 && show > 0.5) discard;
#else
    ink = mix(ink, vec4(ink.xyz * 0.45, 0.0), show * (1.0 - max(a, b)));
#endif
  } else if (pat == 22) {
    ink.xyz *= 1.0 - marks(vUv, px, vec2(14.0, 5.0), 0.4, 0.2, floor(uTime * 1.5)) * 0.8;
    noShade = 0.7;
  } else if (pat == 24) {
    // A paper lantern: ribs, and a light inside that keeps the paper's colour.
    ink.a = max(ink.a, rule(vUv.y, 0.09, px, 0.006) * 0.5);
    glow = 0.86 * uNight;
    noShade = uNight;
  } else if (pat == 26) {
    // Wet hide: long bright cuts down the lit side, close ones where it turns away.
    float up = dot(n, normalize(uSun + vec3(0.0, 0.9, 0.0)));
    float far_ = smoothstep(0.42, 0.98, up);
    float shine = marks(vec2(vUv.y * 0.9, vUv.x * 1.25), px, vec2(74.0, 9.0), 0.5, 0.06 + 0.24 * far_, 61.0) * step(0.3, up + 0.25 * nz.r);
    ink *= 1.0 - 0.92 * shine;
    ink.a = max(ink.a, cuts(vUv.x, px, 0.5 * smoothstep(0.35, -0.3, up), 3.4) * 0.8);
    noShade = 0.8;
  } else if (pat == 25) {
    // Bronze gone green, streaked where the rain runs down it.
    float run = smoothstep(0.35, 0.6, texture(uNoise, vec2(vUv.x * 0.9, vUv.y * 0.12)).g);
    ink = mix(vec4(0.62, 0.0, 0.34, 0.0), vec4(0.5, 0.3, 0.5, 0.2), run * (1.0 - 0.6 * n.y));
  } else if (pat == 23) {
    vec2 q = step(0.5, fract(vUv / 0.5));
    ink = mix(ink, vec4(0.0, 0.02, 0.08, 0.0), 0.45 * (q.x + q.y));
  }

  float ndl = dot(n, uSun);
  float lit = part == 3 ? 1.0 : sunlight(vW, n);
  float tone = turned(ndl, lit);
  float soft = clamp(0.3 - 0.34 * n.y - 0.12 * n.z, 0.0, 0.46);
  tone = mix(soft, tone, uDirect);
  if (part == 3) tone = clamp(0.24 - 0.3 * n.y, 0.0, 0.3);
  tone *= uShade * (1.0 - clamp(noShade, 0.0, 1.0));

  // Snow lies on whatever faces up: it is only the paper, left alone.
  if (part != 3) {
    float lie = smoothstep(0.28, 0.42, n.y - 0.1 + (nz.g - 0.5) * 0.45) * smoothstep(0.02, 0.5, uSeason.w);
    vec4 drift = texture(uNoise, vUv * vec2(0.055, 0.09) + vId.x * 0.031);
    float full = step(1.0 - uSeason.w * 1.02, drift.r * 0.62 + nz.g * 0.16 + n.y * 0.24);
    ink = mix(ink, vec4(0.04, 0.0, 0.0, 0.0), lie * full);
  }
  shadeInto(ink, vUv, px, tone, bend);
  oPlate = ink;
  oId = vec4(vId.xy / 255.0, line, glow);
}
`;

export const townMaterial = (u: Shared): RawShaderMaterial => material("town", u, VS, FS, { side: FrontSide, blending: NoBlending });
/** Netting has holes, and a shader that makes holes costs a phone its hidden-surface test: so it draws alone. */
export const netMaterial = (u: Shared): RawShaderMaterial => material("nets", u, VS, FS, { side: FrontSide, blending: NoBlending, defines: { NETS: 1 } });

/** The same shapes, seen from the sun, for the shadow map. */
export const townShadowMaterial = (u: Shared): RawShaderMaterial => material("town-shadow", u, VERT + PLACED + /* glsl */ `
uniform mat4 uShadowMat;
void main() {
  vec3 p; vec3 n;
  place(p, n);
  gl_Position = uShadowMat * vec4(p, 1.0);
}
`, /* glsl */ `precision highp float;
layout(location = 0) out vec4 o;
void main() { o = vec4(1.0); }`, { side: FrontSide, blending: NoBlending, defines: { SHADOW: 1 } });
