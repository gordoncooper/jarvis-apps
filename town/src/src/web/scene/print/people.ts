// Everyone in the town. From a distance they are one plain mesh and one draw call; the few you're standing
// near are drawn finely, a call or two each. Their bones live in a small float texture, one row each.

import { BackSide, BufferGeometry, CustomBlending, DataTexture, FloatType, FrontSide, Group, MaxEquation, Mesh, NearestFilter, NoBlending, OneFactor, RGBAFormat, type RawShaderMaterial } from "three";
import { BONE, figure, type Guise } from "./figure.ts";
import { FRAG, material, VERT, type Shared } from "./glsl.ts";
import { BOUNDS } from "./ground.ts";
import { Mesher } from "./mesher.ts";
import { newWalker, ROW, type Walker } from "./pose.ts";

/** Rows in the bone texture; the last is kept for portraits. */
export const CROWD = 32;
export const SITTER = CROWD - 1;

const SKIN = /* glsl */ `
in vec3 position;
in vec4 normal;
in vec2 uv;
in vec4 aInk;
in vec4 aId;
in vec4 aTag;
uniform sampler2D uBones;
/** Set while someone sits for a portrait, from the sitter's row. */
uniform float uOnly;
/** The plain mesh leaves out whoever is being drawn finely; the shadows leave out whoever is indoors. */
uniform float uFar;
uniform float uFalls;
float indoors = 0.0;

mat4x3 bone(float b, int row) {
  int c = int(b + 0.5) * 3;
  vec4 r0 = texelFetch(uBones, ivec2(c, row), 0);
  vec4 r1 = texelFetch(uBones, ivec2(c + 1, row), 0);
  vec4 r2 = texelFetch(uBones, ivec2(c + 2, row), 0);
  return mat4x3(r0.x, r1.x, r2.x, r0.y, r1.y, r2.y, r0.z, r1.z, r2.z, r0.w, r1.w, r2.w);
}

bool pose(out vec3 p, out vec3 n, out vec3 root) {
  int row = int(aTag.w + 0.5);
  if (uOnly > -0.5) row = ${SITTER};
  vec4 at = texelFetch(uBones, ivec2(${ROW - 1}, row), 0);
  root = at.xyz;
  // 1 there at all, 2 more indoors, 4 more drawn finely by someone else.
  if (at.w < 0.5 || (uFar > 0.5 && at.w > 3.5) || (uFalls > 0.5 && mod(at.w, 4.0) > 1.5)) return false;
  indoors = mod(at.w, 4.0) > 1.5 ? 1.0 : 0.0;
  mat4x3 a = bone(aTag.x, row);
  float w = aTag.z / 255.0;
  if (w > 0.002) a = a * (1.0 - w) + bone(aTag.y, row) * w;
  p = a * vec4(position, 1.0);
  n = mat3(a) * normal.xyz;
  return true;
}
`;

const VS = VERT + SKIN + /* glsl */ `
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowMat;
uniform float uDirect;
uniform sampler2D uLight;
out float vLamp;
out vec3 vN;
out vec3 vRest;
flat out vec4 vInk;
flat out vec4 vId;
out float vZ;
out float vLit;
out float vHard;
void main() {
  vec3 p = vec3(0.0); vec3 n = vec3(0.0, 1.0, 0.0); vec3 root = vec3(0.0);
  if (!pose(p, n, root)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vN = n; vRest = position; vInk = aInk; vId = aId;
  vec4 s = uShadowMat * vec4(root + vec3(0.0, 1.0, 0.0), 1.0);
  vec3 q = s.xyz * 0.5 + 0.5;
  // Indoors there's no sun, only the room.
  vHard = uOnly > -0.5 ? 1.0 : uDirect * (1.0 - indoors);
  vLit = uOnly > -0.5 ? 1.0 : mix(1.0, textureLod(uShadow, vec3(q.xy, q.z - 0.002), 0.0), vHard);
  // Lamplight falls on the whole of a person or not at all: half a face is no use to anyone.
  vec2 l = (root.xz - vec2(${BOUNDS.x0}.0, ${BOUNDS.z0}.0)) / vec2(${BOUNDS.w}.0, ${BOUNDS.d}.0);
  vLamp = uOnly > -0.5 ? 0.0 : textureLod(uLight, l, 0.0).r;
  vec4 v = viewMatrix * vec4(p, 1.0);
  vZ = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

const FS = FRAG + /* glsl */ `
in vec3 vN;
in vec3 vRest;
flat in vec4 vInk;
flat in vec4 vId;
in float vZ;
in float vLit;
in float vLamp;
in float vHard;
void main() {
  float px = max(vZ * uPx, 1e-4);
  vec3 n = normalize(vN);
  int pat = int(vId.w + 0.5);
  vec4 ink = vInk;
  float glow = min(0.79, smoothstep(0.1, 0.4, vLamp));
  float tone = turned(dot(n, uSun), vLit);
  // Faces and hats keep some light whatever the sun is doing: they are who people are.
  tone = min(tone, 0.5);
  tone = mix(clamp(0.26 - 0.3 * n.y - 0.08 * n.z, 0.0, 0.36), tone, vHard) * uShade;
  if (pat == 16) tone *= 0.35;
  if (pat == 15) { glow = 1.0; tone = 0.0; }
  if (pat == 2) ink.a = max(ink.a, 0.5 * step(0.72, fract(atan(vRest.x, vRest.z) * 5.0)) * smoothstep(0.02, 0.008, px));
  if (pat == 8) ink.a = max(ink.a, 0.45 * step(0.75, fract(vRest.y * 34.0)) * smoothstep(0.02, 0.008, px));
  if (pat == 23) ink *= 1.0 - 0.45 * step(0.5, fract(vRest.z * 3.4)) - 0.35 * step(0.5, fract(vRest.x * 4.2 + 0.25));
  if (pat == 20 || pat == 4) ink.a = max(ink.a, 0.5 * step(0.6, fract((vRest.x + vRest.y) * 22.0)) * smoothstep(0.02, 0.008, px));
  // Cut finer than the walls, in the cloth itself.
  float c = vRest.x * 0.55 + vRest.y * 0.8 + vRest.z * 0.4;
  float k = tone > 0.03 ? cuts(c, px, tone * 0.92, 2.6) : 0.0;
  ink.x = min(1.0, ink.x + 0.14 * smoothstep(0.1, 0.5, tone));
  ink.a = max(ink.a, k * 0.85);
  oPlate = ink;
  oId = vec4(vId.xy / 255.0, vId.z / 255.0, glow);
}
`;

// A margin of bare paper round everyone, as a cutter leaves so that a figure reads: the back of the same
// body, let out a couple of pixels and stood a little behind, so it never shows between an arm and a chest.
const MARGIN_VS = VERT + SKIN + /* glsl */ `
uniform vec2 uPage;
uniform float uClose;
uniform float uNight;
void main() {
  vec3 p = vec3(0.0); vec3 n = vec3(0.0, 1.0, 0.0); vec3 root = vec3(0.0);
  if (!pose(p, n, root)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 v = viewMatrix * vec4(p, 1.0);
  v.xyz *= 1.0 + 0.32 / max(-v.z, 1.0);
  vec4 c = projectionMatrix * v;
  vec2 out_ = (mat3(viewMatrix) * n).xy;
  out_ /= max(length(out_), 0.001);
  c.xy += out_ * mix(mix(2.0, 3.2, uClose), 1.3, uNight) * 2.0 / uPage * c.w;
  gl_Position = c;
}
`;
const MARGIN_FS = FRAG + /* glsl */ `
void main() {
  oPlate = vec4(0.42, 0.0, 0.0, 0.3) * uNight;
  oId = vec4(1.0 / 255.0, 1.0 / 255.0, 0.0, 0.0);
}
`;

const FALL_VS = VERT + SKIN + /* glsl */ `
uniform vec3 uSun;
out vec3 vW;
out float vZ;
void main() {
  vec3 p = vec3(0.0); vec3 n; vec3 root = vec3(0.0);
  if (!pose(p, n, root)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // Laid flat on the ground along the sun's way, never longer than twice the person.
  float up = max(p.y - root.y, 0.0);
  p.xz -= uSun.xz / max(uSun.y, 0.42) * up;
  p.y = root.y + 0.035;
  vW = p;
  vec4 v = viewMatrix * vec4(p, 1.0);
  vZ = -v.z;
  gl_Position = projectionMatrix * v;
}
`;

const FALL_FS = FRAG + /* glsl */ `
in vec3 vW;
in float vZ;
void main() {
  float px = max(vZ * uPx, 1e-4);
  vec4 ink = vec4(0.0);
  shadeInto(ink, vec2(vW.x, vW.z * 1.2), px, 0.56 * uDirect * uShade, 0.7);
  oPlate = ink;
  oId = vec4(0.0);
}
`;

/** The same bodies without buttons, eyes, tools and buckles, which no outline or shadow shows. */
function coarseOf(g: BufferGeometry): BufferGeometry {
  const id = g.getAttribute("aId");
  const tag = g.getAttribute("aTag");
  const from = g.getIndex()!;
  const keep: number[] = [];
  for (let i = 0; i < from.count; i += 3) {
    const a = from.getX(i);
    const bone = tag.getX(a);
    if (id.getZ(a) > 190 && id.getW(a) !== 16 && bone !== BONE.eyes && bone !== BONE.lantern) keep.push(a, from.getX(i + 1), from.getX(i + 2));
  }
  const out = new BufferGeometry();
  for (const name of Object.keys(g.attributes)) out.setAttribute(name, g.getAttribute(name));
  out.setIndex(keep);
  return out;
}

/** How many people are ever drawn finely at once. */
export const NEAR = 6;
/** The fiddler who comes and goes: not one of the sixteen, and nobody can pick them. */
export const FIDDLER = "*fiddler";
const VISITOR: Guise = { height: 1.06, girth: 0.88, skin: "#c08a62", hair: "long", hairColor: "#5a2f1c", beard: "goatee", hat: "widebrim", hatColor: "#a8402c", top: "#e8d9b4", bottom: "#46566a", over: "waistcoat", overColor: "#2e6b62", fiddle: true };

interface Close { skin: Mesh; margin: Mesh }

export interface People {
  /** Everything to put on the stage. */
  group: Group;
  falls: Mesh;
  bones: Float32Array;
  texture: DataTexture;
  walkers: Map<string, Walker>;
  list: Walker[];
  /** Pages the margin is measured against, in CSS pixels. */
  page: { value: { x: number; y: number } };
  only: { value: number };
  set(people: readonly { id: string; look: Guise }[]): void;
  /** Cuts one more person if there's one waiting; false when everyone's done. */
  cut(): boolean;
  ready(): boolean;
  /** Shows these few finely. Cuts at most one new body a call. */
  closeUp(list: readonly Walker[], count: number): void;
  /** Only this person, finely, for a portrait. */
  alone(w: Walker | null): void;
  isClose(w: Walker): boolean;
  dispose(): void;
}

export function makePeople(u: Shared): People {
  const bones = new Float32Array(ROW * CROWD * 4);
  const texture = new DataTexture(bones, ROW, CROWD, RGBAFormat, FloatType);
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  const page = { value: { x: 1, y: 1 } };
  const only = { value: -1 };
  const own = { ...u, uBones: { value: texture }, uOnly: only, uPage: page, uFar: { value: 0 }, uFalls: { value: 0 } };
  const far = { ...own, uFar: { value: 1 } };
  const skin = material("people", own, VS, FS, { side: FrontSide, blending: NoBlending });
  const skinFar = material("people", far, VS, FS, { side: FrontSide, blending: NoBlending });
  const margin = material("people-margin", own, MARGIN_VS, MARGIN_FS, { side: BackSide, blending: NoBlending });
  const marginFar = material("people-margin", far, MARGIN_VS, MARGIN_FS, { side: BackSide, blending: NoBlending });
  const fall = material("people-shadows", { ...own, uFalls: { value: 1 } }, FALL_VS, FALL_FS, {
    blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, side: 2,
  });
  const empty = new Mesher().build();
  const make = (g: BufferGeometry, mat: RawShaderMaterial, order: number) => {
    const mesh = new Mesh<BufferGeometry, RawShaderMaterial>(g, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = order;
    return mesh;
  };
  const group = new Group();
  const crowdSkin = make(empty, skinFar, 1);
  const crowdMargin = make(empty, marginFar, 1.5);
  const falls = make(empty, fall, 5);
  group.add(crowdSkin, crowdMargin);
  const walkers = new Map<string, Walker>();
  const list: Walker[] = [];
  let geometry = empty;
  let outline = empty;
  let close: (Close | null)[] = [];
  let mesher: Mesher | null = null;
  let waiting = 0;

  const finely = (w: Walker): Close => {
    const known = close[w.index];
    if (known) return known;
    const m = new Mesher();
    m.detail = 1.4;
    figure(m, w.look, w.index);
    const g = m.build();
    const c = { skin: make(g, skin, 1), margin: make(coarseOf(g), margin, 1.5) };
    group.add(c.skin, c.margin);
    close[w.index] = c;
    return c;
  };
  const drop = () => {
    for (const c of close) if (c) { group.remove(c.skin, c.margin); c.skin.geometry.dispose(); c.margin.geometry.dispose(); }
    close = [];
  };

  return {
    group, falls, bones, texture, walkers, list, page, only,
    set(people) {
      const before = new Map(walkers);
      walkers.clear();
      list.length = 0;
      bones.fill(0);
      drop();
      [...people.slice(0, SITTER - 1), { id: FIDDLER, look: VISITOR }].forEach((p, i) => {
        const w = newWalker(p.id, p.look, i);
        const old = before.get(p.id);
        if (old) { w.now = old.now; w.phase = old.phase; w.fresh = old.fresh; w.goose = old.goose; w.mood = old.mood; }
        walkers.set(p.id, w);
        list.push(w);
      });
      mesher = new Mesher();
      mesher.detail = 0.52;
      waiting = 0;
    },
    cut() {
      if (!mesher) return false;
      const w = list[waiting++];
      if (w) { figure(mesher, w.look, w.index); return true; }
      geometry.dispose();
      outline.dispose();
      geometry = mesher.build();
      outline = coarseOf(geometry);
      crowdSkin.geometry = geometry;
      crowdMargin.geometry = falls.geometry = outline;
      crowdSkin.visible = crowdMargin.visible = falls.visible = list.length > 1;
      mesher = null;
      return false;
    },
    ready: () => mesher === null && list.length > 0,
    closeUp(who, count) {
      let cutOne = false;
      for (const c of close) if (c) c.skin.visible = c.margin.visible = false;
      for (let i = 0; i < count; i++) {
        const w = who[i]!;
        if (!close[w.index]) { if (cutOne) continue; cutOne = true; }
        const c = finely(w);
        c.skin.visible = c.margin.visible = true;
      }
    },
    isClose: (w) => close[w.index]?.skin.visible ?? false,
    alone(w) {
      for (const c of close) if (c) c.skin.visible = c.margin.visible = false;
      crowdSkin.visible = crowdMargin.visible = !w && mesher === null;
      if (w) finely(w).skin.visible = true;
    },
    dispose() { drop(); geometry.dispose(); outline.dispose(); texture.dispose(); skin.dispose(); skinFar.dispose(); margin.dispose(); marginFar.dispose(); fall.dispose(); },
  };
}
