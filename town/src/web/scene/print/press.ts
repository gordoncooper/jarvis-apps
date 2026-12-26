// The press: one pass over the page. It takes the plates the scene cut (how much blue, red, yellow and
// key at each point, and who is there), lays each down a hair out of register on the paper, draws the
// key line wherever one thing meets another, and at night floods the sheet and cuts the lamps out.

import { DepthTexture, GLSL3, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, RawShaderMaterial, RGBAFormat, Scene as Stage, UnsignedByteType, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget, type WebGLRenderer } from "three";
import { BOUNDS } from "./ground.ts";
import type { Shared } from "./glsl.ts";
import { FLOOD, inkColor, newInks } from "./inks.ts";

/** Ids the press reads as something other than a thing with an outline: the ground, and lights in the sky. */
export const ID = { ground: 1, sky: 2 } as const;

// What it reads, a pixel: by day nine texels (who's here, four next door, three plates, the paper), one
// more for depth when close, foggy or dark, and one for lamplight or fog. In lite, six by day, eight by night.
const FS = /* glsl */ `precision highp float;
layout(location = 0) out vec4 outColor;
in vec2 vUv;
uniform sampler2D tPlate;
uniform sampler2D tId;
uniform sampler2D tDepth;
uniform sampler2D uLight;
uniform sampler2D uNoise;
uniform vec2 uSize;
uniform vec2 uPaperAt;
uniform mat4 uInv;
uniform vec3 uEye;
uniform float uTime;
uniform float uNight;
uniform float uClose;
uniform float uFog;
uniform float uCloud;
uniform float uFocus;
uniform float uCard;
uniform float uLite;
uniform float uAurora;
uniform vec4 cCard;
uniform vec3 cPaper, cBlue, cFoot, cRed, cYellow, cKey, cMoonlit, cDeep, cCut, cLamp;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float ruled(float c, float tone) {
  float d = abs(fract(c + 0.5) - 0.5) * 2.0;
  float aa = fwidth(c) * 2.0;
  return mix(clamp((tone - d) / max(aa, 0.001) + 0.5, 0.0, 1.0), tone, smoothstep(0.6, 1.4, aa));
}

vec4 me;
bool mine;
float coarse = 0.0, fine = 0.0;
/** Is it someone else next door, or another part of the same? */
void look(vec2 at) {
  vec4 a = texture(tId, at);
  float w = (a.r < 0.002 || me.r < 0.002) ? max(a.b, me.b) : min(a.b, me.b);
  // People keep their full line against anything.
  if (mine || a.r > 0.62) w = 1.15;
  float other = step(0.002, abs(a.r - me.r));
  coarse += other * w;
  fine += (1.0 - other) * step(0.002, abs(a.g - me.g)) * w;
}

void main() {
  vec2 css = vUv * uSize;
  vec2 one = 1.0 / uSize;
  me = texture(tId, vUv);
  mine = me.r > 0.62;
  bool sky = me.r < 0.002;
  bool lights = abs(me.r * 255.0 - ${ID.sky}.0) < 0.4;

  // ---- the key line: where who's here differs from who's next door
  float wide = mix(0.62, 1.15, uClose) * 0.8;
  vec2 d = one * wide;
  look(vUv + d);
  look(vUv - vec2(d.x, -d.y));
  if (uLite < 0.5) { look(vUv - d); look(vUv + vec2(d.x, -d.y)); } else { coarse *= 1.8; fine *= 1.8; }
  float outer = clamp(coarse * 0.6, 0.0, 1.0);
  float inner = clamp(fine * 0.42, 0.0, 1.0) * mix(0.42, 0.85, uClose) * (1.0 - outer);

  // ---- the plates, each pulled a hair off true
  float slip = mix(0.65, 1.25, uClose);
  vec4 pk = texture(tPlate, vUv);
  float y = pk.z;
  float k = pk.a;
  float b = texture(tPlate, vUv + vec2(0.9, -0.55) * slip * one).x;
  float r = uLite > 0.5 ? pk.y : texture(tPlate, vUv + vec2(-0.85, -0.6) * slip * one).y;

  vec4 paper = texture(uNoise, (css + uPaperAt) / 256.0);

  // ---- where in the world this is, when anything needs to know
  vec3 w = vec3(0.0);
  float gone = 0.0;
  bool deep_ = uNight > 0.002 || uFog > 0.01 || uClose > 0.7 || (sky && uCard < 0.5);
  if (deep_ && uCard < 0.5) {
    float depth = sky ? 1.0 : texture(tDepth, vUv).r;
    vec4 far = uInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    w = far.xyz / far.w;
    // Weather and distance are both only paper showing through.
    if (!sky && !lights) {
      float away = length(w - uEye);
      gone = smoothstep(40.0, 120.0, away - uFocus - 20.0) * 0.8;
      if (uFog > 0.01) {
        vec4 bank = texture(uNoise, w.xz * vec2(0.009, 0.014) + vec2(uTime * 0.0035, 0.0));
        float low = 1.0 - smoothstep(1.0, 9.0, w.y);
        float thick = uFog * (0.35 + 0.65 * low) * (0.55 + 0.45 * smoothstep(0.0, 26.0, away - uFocus + 14.0));
        float shape = smoothstep(0.0, 0.16, thick * 1.45 - bank.r * 0.72 - bank.g * 0.2);
        gone = max(gone, max(thick * 0.45, shape * 0.86 * smoothstep(0.05, 0.4, uFog)));
      }
    }
  }

  float star = 0.0;
  if (sky && uCard < 0.5) {
    // Low down there's a sky: the blue plate ruled in level cuts, opening towards the horizon.
    vec3 v = normalize(w - uEye);
    if (v.y > -0.03) {
      float up = clamp(v.y, 0.0, 1.0);
      vec2 dome = vec2(atan(v.x, -v.z), up);
      vec4 cl = texture(uNoise, dome * vec2(0.32, 1.1) + vec2(uTime * 0.0012, 0.0));
      float cloud = smoothstep(0.0, 0.02, cl.r * 0.74 + cl.g * 0.26 - mix(0.7, 0.36, uCloud));
      float tone = mix(0.12, 0.92, smoothstep(0.0, 0.5, up));
      b = ruled(up * 62.0 + 0.5 * sin(dome.x * 5.0) + cl.g * 0.6, tone) * (1.0 - cloud) + cloud * 0.14 * step(cl.a, 0.4);
      r = 0.0; y = 0.0; k = 0.0;
      if (uNight > 0.5) {
        vec2 cell = dome * vec2(46.0, 60.0);
        float s = hash(floor(cell));
        star = step(0.9, s) * smoothstep(0.09 * s, 0.03, length(fract(cell) - 0.5 + (fract(s * 57.0) - 0.5) * 0.6)) * (1.0 - cloud) * step(0.05, up);
      }
    }
  }
  float keep = 1.0 - gone;
  b *= keep; r *= keep; y *= keep; k *= keep;
  outer *= 1.0 - gone * 0.8;
  inner *= 1.0 - gone * 0.8;

  // ---- how the ink took: thin where the paper stands proud, starved in patches
  float take = (1.0 - 0.13 * smoothstep(0.45, 0.95, paper.a) - 0.05 * paper.b) * (1.0 - 0.6 * step(0.955, paper.a * 0.8 + paper.g * 0.2));
  float roller = 0.96 + 0.08 * paper.r;

  // The blue roller carries two inks, one at each end of the sheet.
  vec3 blue = mix(cFoot, cBlue, smoothstep(0.0, 0.58, vUv.y + (paper.r - 0.5) * 0.05));
  vec3 stock = cPaper * (0.985 + 0.035 * paper.b);
  vec3 col = stock;
  col *= mix(vec3(1.0), cYellow, y * take * roller);
  col *= mix(vec3(1.0), cRed, r * take * roller);
  col *= mix(vec3(1.0), blue, b * take * roller);

  float lum = dot(col, vec3(0.3, 0.55, 0.15)) * (1.0 - 0.9 * k);
  vec3 day = col * mix(vec3(1.0), cKey, k * (1.0 - 0.12 * smoothstep(0.5, 0.95, paper.a)));

  if (uCard > 0.5) {
    // A portrait: the sitter on one flat ink.
    if (sky) {
      vec3 c = stock;
      c *= mix(vec3(1.0), cYellow, cCard.z * take);
      c *= mix(vec3(1.0), cRed, cCard.y * take);
      day = c * mix(vec3(1.0), cBlue, cCard.x * take);
    }
    outColor = vec4(mix(mix(day, mix(mix(cKey, stock, 0.55), cKey, smoothstep(0.12, 0.22, lum)), inner), cKey, outer), 1.0);
    return;
  }

  // ---- night: the sheet flooded, then cut
  float lit = 0.0;
  vec3 print = day;
  // It isn't faded in: it's inked in, a line at a time, and lifts off the same way at dawn.
  float flood = uNight;
  if (uNight > 0.002 && uNight < 0.998) flood = mix(uNight, ruled((css.y + uPaperAt.y) / 3.4 + (paper.r - 0.5) * 1.6, uNight), 0.4);
  if (uNight > 0.002) {
    float pool = 0.0;
    if (!sky && !mine && !lights) {
      vec2 at = (w.xz - vec2(${BOUNDS.x0}.0, ${BOUNDS.z0}.0)) / vec2(${BOUNDS.w}.0, ${BOUNDS.d}.0);
      vec2 l = texture(uLight, at).rg;
      float floor_ = l.g * 255.0 / 14.0 - 2.0;
      float amount = l.r * (1.0 - smoothstep(1.7, 3.6, w.y - floor_));
      // The pool's edge is cut, not faded: strokes that thin as they leave the lamp.
      float grain = 0.5 + 0.5 * sin(w.x * 1.7 + 1.3 * sin(w.z * 2.3));
      float stroke = ruled((w.x * 0.5 + w.z * 0.86 + w.y * 0.7) * mix(2.6, 7.0, uClose) + grain * 0.3, clamp(amount * 1.9 - 0.08, 0.0, 1.0));
      pool = max(smoothstep(0.4, 0.62, amount), stroke * smoothstep(0.05, 0.16, amount));
    }
    lit = min(mine ? me.a * 1.27 : max(pool, me.a), 1.0);
    // Unlit: two flat blues, the moon's and the dark's, with the colours only just there.
    vec3 thin = mix(vec3(dot(col, vec3(0.33))), col, 0.58);
    vec3 moon = cMoonlit * (0.1 + 1.56 * thin * thin * thin);
    vec3 dark = mix(moon, cDeep, clamp(k * 1.05, 0.0, 1.0));
    // Off the block nothing was cut away, so the flood prints solid to the edge of the sheet.
    if (sky) dark = mix(mix(cDeep * 1.1, dark, smoothstep(0.02, 0.4, b) * 0.6), cLamp, star);
    else if (me.b < 0.002 && !mine) dark = mix(cDeep, dark, smoothstep(0.02, 0.3, b + y));
    vec3 warm = col * cLamp * mix(vec3(1.0), cKey * 1.25, k * 0.8);
    // A bare flame or a lit pane is all lamp; a paper lantern keeps its colour.
    warm = mix(warm, cLamp * (0.86 + 0.2 * thin), smoothstep(0.93, 0.97, me.a));
    vec3 night = mix(dark, warm, lit);
    // Lights in the sky: strokes of green running to rose, on the solid flood.
    if (lights) night = mix(cDeep, mix(vec3(0.42, 0.93, 0.68), vec3(0.93, 0.5, 0.72), me.g), me.a);
    print = mix(day, night, flood);
  }

  // Dark lines on light things, and on dark things a line cut out of them.
  float bright = dot(print, vec3(0.3, 0.55, 0.15));
  float dayLine = smoothstep(0.13, 0.22, max(bright, lum * (1.0 - uNight)));
  vec3 cutInk = mix(mix(stock, print, 0.42), mix(cCut, print, mix(0.5, 0.25, uClose)), flood);
  // At night only what the lamps reach keeps its black.
  float black = mix(dayLine, smoothstep(0.35, 0.6, lit), flood);
  float weight = mix(1.0, mix(0.62, 1.0, lit), flood);
  print = mix(print, mix(cutInk, cKey, black), inner * weight * mix(0.72, 1.0, black));
  // The outline proper is always the key by day; only the night turns it inside out.
  print = mix(print, mix(cutInk, cKey, mix(1.0, black, flood)), outer * weight * (0.9 + 0.1 * paper.a));

  outColor = vec4(print * (0.985 + 0.03 * paper.b), 1.0);
}
`;

const VS = /* glsl */ `precision highp float;
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export interface Press {
  target: WebGLRenderTarget;
  /** The one sheet, for compiling ahead. */
  stage: Stage;
  uniforms: Record<string, { value: unknown }>;
  inks: ReturnType<typeof newInks>;
  size(w: number, h: number, ratio: number): void;
  print(renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget | null): void;
  dispose(): void;
}

/** Two sheets the scene is cut onto: ink coverage, and who is where. */
export function newPlates(w: number, h: number): WebGLRenderTarget {
  const depthTexture = new DepthTexture(w, h, UnsignedIntType);
  depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
  const t = new WebGLRenderTarget(w, h, { count: 2, format: RGBAFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true, depthTexture, generateMipmaps: false });
  t.textures[1]!.minFilter = t.textures[1]!.magFilter = NearestFilter;
  return t;
}

export function makePress(u: Shared): Press {
  const inks = newInks();
  const own = {
    tPlate: { value: null }, tId: { value: null }, tDepth: { value: null }, uLight: u.uLight, uNoise: u.uNoise,
    uSize: { value: new Vector2(1, 1) }, uPaperAt: { value: new Vector2() }, uInv: { value: new Matrix4() }, uEye: { value: new Vector3() },
    uLite: u.uLite, uAurora: u.uAurora, uTime: u.uTime, uNight: u.uNight, uClose: u.uClose, uFog: { value: 0 }, uCloud: u.uCloud, uFocus: { value: 100 }, uCard: { value: 0 }, cCard: { value: [0, 0, 0, 0] },
    cPaper: { value: inks.paper }, cBlue: { value: inks.blue }, cFoot: { value: inks.blueFoot }, cRed: { value: inks.red }, cYellow: { value: inks.yellow }, cKey: { value: inks.key },
    cMoonlit: { value: inkColor(FLOOD.moonlit) }, cDeep: { value: inkColor(FLOOD.deep) }, cCut: { value: inkColor(FLOOD.cut) }, cLamp: { value: inkColor(FLOOD.lamp) },
  };
  const mat = new RawShaderMaterial({ name: "press", glslVersion: GLSL3, uniforms: own, vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false, blending: NoBlending });
  const sheet = new Mesh(new PlaneGeometry(2, 2), mat);
  sheet.frustumCulled = false;
  const stage = new Stage();
  stage.add(sheet);
  const flat = new OrthographicCamera();
  const target = newPlates(4, 4);
  return {
    target, stage, uniforms: own as Press["uniforms"], inks,
    size(w, h, ratio) {
      target.setSize(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)));
      own.uSize.value.set(w, h);
    },
    print(renderer, from, to) {
      own.tPlate.value = from.textures[0] as never;
      own.tId.value = from.textures[1] as never;
      own.tDepth.value = from.depthTexture as never;
      renderer.setRenderTarget(to);
      renderer.render(stage, flat);
    },
    dispose() { target.dispose(); mat.dispose(); sheet.geometry.dispose(); },
  };
}
