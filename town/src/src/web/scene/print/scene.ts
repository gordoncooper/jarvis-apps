// The town as a print that moves. MakeScene, from ../contract.ts: the page says what's happening, this
// draws it. The scene is cut onto plates (ink coverage and who's where) and then printed in one pass.
// Everything is cut a slice a frame at the start, while the shaders compile, so the page never hangs.

import { DepthTexture, Group, LessEqualCompare, LinearFilter, Mesh, OrthographicCamera, PerspectiveCamera, RGBAFormat, Scene as Stage, UnsignedByteType, UnsignedIntType, Vector3, WebGLRenderer, WebGLRenderTarget, type BufferGeometry, type DataTexture, type RawShaderMaterial } from "three";
import { height, PLACES, type PlaceId } from "../../../town/map.ts";
import type { Body, Happening, MakeScene, Picked, Scene, Sky, Stats, Work } from "../contract.ts";
import { makeAurora, makeBeam, makeFalling, makeGulls, makeSmoke, SPARE } from "./air.ts";
import { makeEye } from "./camera.ts";
import { act, cutExtras, MOVES, type Acts } from "./extras.ts";
import { sharedUniforms } from "./glsl.ts";
import { buildGround } from "./ground.ts";
import { beacon, builders, clock, sails, weathercock } from "./houses.ts";
import { FLOOD, inkColor, mixEditions, separate, tint } from "./inks.ts";
import { type Flue, type Glow, House, ROOM, type Yard } from "./kit.ts";
import { makeLamps, newHour, readSky, settle } from "./light.ts";
import { Mesher } from "./mesher.ts";
import { boats, FIRST_BOAT, plant } from "./nature.ts";
import { noiseTexture } from "./noise.ts";
import { FIDDLER, makePeople, NEAR, SITTER } from "./people.ts";
import { hide, move, newWalker, ROW, type Walker } from "./pose.ts";
import { makePress, newPlates } from "./press.ts";
import { rooms } from "./rooms.ts";
import { drawSigns } from "./signs.ts";
import { netMaterial, townMaterial, townShadowMaterial } from "./town-shader.ts";

const SHADOW = 2048;
const FLOOR = 0.13;
/** Milliseconds a frame may spend cutting while the town is being built. */
const SLICE = 9;
const BUILT = PLACES.filter((p) => !p.open);
/** A building's slot in the shader's arrays; 0 is for things that belong to none. */
const SLOT = Object.fromEntries(BUILT.map((p, i) => [p.id, i + 1])) as Partial<Record<PlaceId, number>>;

/** A building's lid: the middle of everything that lifts, and how far it reaches each way. */
interface Lid { x: number; y: number; z: number; hx: number; hy: number; hz: number }

/** `pin` fixes the pixel ratio and which printing is used, for taking pictures; left out, both follow the frame rate. */
export function makePrintScene(options: Parameters<MakeScene>[0], pin?: { ratio: number; lite?: boolean }): Scene {
  const ratio = pin?.ratio;
  const { canvas, calm, onMoved } = options;
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance" });
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.setClearColor(0x000000, 0);

  const u = sharedUniforms();
  const signs = drawSigns();
  u.uSigns.value = signs.texture;
  let noise: DataTexture | null = null;

  // ---------------------------------------------------------------- the stage, empty at first
  const stage = new Stage();
  stage.matrixWorldAutoUpdate = false;
  const rest = new Group();
  stage.add(rest);
  const none = new Mesher().build();
  const townSkin = townMaterial(u);
  const netSkin = netMaterial(u);
  const stand = (skin: RawShaderMaterial, order: number, g: BufferGeometry = none) => {
    const mesh = new Mesh<BufferGeometry, RawShaderMaterial>(g, skin);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  };
  const ground = buildGround(u);
  const town = stand(townSkin, 0);
  const room = stand(townSkin, 0);
  const extras = stand(townSkin, 0.5);
  const nets = stand(netSkin, 0.8);
  const land = stand(ground.landMaterial, 2, ground.land);
  const sea = stand(ground.seaMaterial, 3, ground.sea);
  room.visible = extras.visible = false;
  const falling = makeFalling(u, calm ? 350 : 900);
  const gulls = makeGulls(u);
  const beam = makeBeam(u, beacon);
  const aurora = makeAurora(u);
  const people = makePeople(u);
  rest.add(town, room, extras, nets, land, sea, falling.mesh, gulls, beam.mesh, aurora, people.falls);
  stage.add(people.group);

  // ---------------------------------------------------------------- the one shadow map
  const depth = new DepthTexture(SHADOW, SHADOW, UnsignedIntType);
  depth.compareFunction = LessEqualCompare;
  depth.minFilter = depth.magFilter = LinearFilter;
  const shade = new WebGLRenderTarget(SHADOW, SHADOW, { depthTexture: depth, depthBuffer: true, generateMipmaps: false });
  u.uShadow.value = depth;
  const shadeStage = new Stage();
  shadeStage.matrixWorldAutoUpdate = false;
  const shadeSkin = townShadowMaterial(u);
  const shadeTown = stand(shadeSkin, 0);
  const shadeExtras = stand(shadeSkin, 0);
  shadeExtras.visible = false;
  shadeStage.add(shadeTown, shadeExtras);
  const lamp = new OrthographicCamera(-1, 1, 1, -1, 1, 220);
  const lastSun = new Vector3(0, -1, 0);
  let stale = true;

  // ---------------------------------------------------------------- state
  const v = new Vector3();
  const v2 = new Vector3();
  const press = makePress(u);
  const glows: Glow[] = [];
  const flues: Flue[] = [];
  const lids: Lid[] = [];
  const lamps = makeLamps(glows);
  u.uLight.value = lamps.texture;
  const eye = makeEye(canvas, onMoved);
  const hour = newHour();
  const build = u.uBuild.value;
  const want = Array.from({ length: build.length }, () => ({ lit: 0, smoke: 0, open: 0, trading: false }));
  const smoking = new Float32Array(build.length);
  const hands = Array.from({ length: SITTER }, () => ({ x: 0, z: 0, on: false }));
  const beside: Walker[] = [];
  let acts: Acts = { fires: [], whale: null, goose: null, balloon: null, fiddler: null, lights: false, burning: [], swing: null };
  const smoke = makeSmoke(u, flues);
  rest.add(smoke.mesh);
  let followed: string | null = null;
  let asked: PlaceId | null = null;
  let opened: PlaceId | null = null;
  let roomOf: PlaceId | null = null;
  let [width, tall] = [1, 1];
  let pixel = ratio ?? Math.min(Math.max(1.5, window.devicePixelRatio || 1), 2);
  let last = 0;
  let clockTime = 0;
  let sailTurn = 0.3;
  let beamTurn = 0;
  let first = true;
  let compiled = false;
  let done = false;
  let gone = false;
  const stats: Stats = { calls: 0, triangles: 0, frameMs: 16, pixelRatio: pixel, lite: pin?.lite ?? false };
  u.uLite.value = stats.lite ? 1 : 0;
  let slowFor = 0;
  let quickFor = 0;
  let patience = 9000;
  let climbed = false;
  const start = pixel;
  /** Rungs that wouldn't change anything on this screen are left out. */
  const LADDER = ([[2, false], [1.68, false], [1.41, false], [1.25, false], [1.25, true], [1.05, true], [0.9, true], [0.8, true]] as const).filter(([most], i, all) => i === 0 || most < start || all[i - 1]![0] === most);
  let rung = 0;
  let happening: readonly Happening[] = [];
  let working: readonly Work[] = [];
  let uncut = false;
  const pictures = new Map<string, string>();
  const queue: { id: string; size: number; got: (id: string, url: string) => void }[] = [];
  const moonlit = inkColor(FLOOD.moonlit);
  const northern = inkColor("#4f9a92");
  const flooded = inkColor(FLOOD.deep);

  // ---------------------------------------------------------------- cutting the town, a slice at a time
  function* raise(): Generator<void> {
    yield* noiseTexture((t) => { noise = t; u.uNoise.value = t; });
    yield* ground.map;
    yield* lamps.survey;
    const m = new Mesher();
    const net = new Mesher();
    const yard: Yard = { glows, flues, signs, nets: net };
    boats.length = 0;
    lids.length = 1;
    for (const p of BUILT) {
      const from = m.count;
      const h = new House(m, p, SLOT[p.id]!, yard);
      builders[p.id as keyof typeof builders](h);
      h.done();
      build[SLOT[p.id]!]!.z = h.base;
      const b = m.reach(from, 1);
      lids.push({ x: (b[0] + b[3]) / 2, y: (b[1] + b[4]) / 2, z: (b[2] + b[5]) / 2, hx: (b[3] - b[0]) / 2, hy: (b[4] - b[1]) / 2, hz: (b[5] - b[2]) / 2 });
      yield;
    }
    m.tag = [0, 0, 0, 0];
    net.tag = [0, 0, 0, 0];
    yield* plant(m, net);
    yield;
    town.geometry = m.build();
    nets.geometry = net.build();
    yield;
    // Shutters, flowerpots and glazing bars cast nothing anyone would miss.
    shadeTown.geometry = m.shades(town.geometry);
    smoke.lay();
  }
  const raising = raise();

  // The shaders are asked for now, off the main thread where the browser can, while the shapes are cut.
  renderer.setRenderTarget(press.target);
  const every = [renderer.compileAsync(stage, eye.camera)];
  renderer.setRenderTarget(shade);
  every.push(renderer.compileAsync(shadeStage, lamp));
  renderer.setRenderTarget(null);
  every.push(renderer.compileAsync(press.stage, eye.camera));
  Promise.allSettled(every).then(() => { compiled = true; });

  /** Works on whatever is waiting to be cut for about `ms`. True when nothing is. */
  function cutting(ms: number): boolean {
    const until = performance.now() + ms;
    do {
      if (people.cut()) continue;
      if (raising.next().done) return true;
    } while (performance.now() < until);
    return false;
  }

  function castShadows(): void {
    // Fit the light's view to the town's box.
    lamp.position.set(1, 0, -6).addScaledVector(u.uSun.value, 110);
    lamp.lookAt(1, 0, -6);
    lamp.updateMatrixWorld();
    let [x0, x1, y0, y1] = [1e9, -1e9, 1e9, -1e9];
    for (const x of [-55, 57]) for (const y of [0, 17]) for (const z of [-47, 34]) {
      v.set(x, y, z).applyMatrix4(lamp.matrixWorldInverse);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    lamp.left = x0; lamp.right = x1; lamp.bottom = y0; lamp.top = y1;
    lamp.updateProjectionMatrix();
    u.uShadowMat.value.multiplyMatrices(lamp.projectionMatrix, lamp.matrixWorldInverse);
    u.uShadow.value = null;
    renderer.setRenderTarget(shade);
    renderer.clear();
    renderer.render(shadeStage, lamp);
    u.uShadow.value = depth;
    lastSun.copy(u.uSun.value);
    stale = false;
  }

  const lit = (i: number) => build[i]!.x * Math.max(u.uNight.value, 0.15);
  const isOpen = (i: number) => build[i]!.y;

  function fit(): void {
    renderer.setPixelRatio(pixel);
    renderer.setSize(width, tall, false);
    press.size(width, tall, pixel);
    people.page.value.x = width; people.page.value.y = tall;
    stats.pixelRatio = pixel;
  }

  /** When frames run long: fewer pixels, down to 1.25; then the cheaper printing; only then fewer still. When
   *  they've been quick for a while it climbs back a step, waiting twice as long after each climb that didn't hold. */
  function adapt(ms: number): void {
    stats.frameMs += (ms - stats.frameMs) * 0.05;
    if (ratio !== undefined || document.hidden || ms > 250) return;
    slowFor = stats.frameMs > 21 ? slowFor + ms : 0;
    quickFor = stats.frameMs < 17.6 ? quickFor + ms : 0;
    const by = slowFor > 900 && rung < LADDER.length - 1 ? 1 : quickFor > patience && rung > 0 ? -1 : 0;
    if (!by) return;
    if (by > 0 && climbed) patience = Math.min(240000, patience * 2);
    climbed = by < 0;
    slowFor = quickFor = 0;
    stats.frameMs = 17;
    rung += by;
    const [most, lite] = LADDER[rung]!;
    pixel = Math.min(start, most);
    stats.lite = lite;
    u.uLite.value = lite ? 1 : 0;
    fit();
  }

  function recut(): void {
    uncut = false;
    const x = new Mesher();
    acts = cutExtras(x, happening, working, signs, flues);
    if (extras.geometry !== none) extras.geometry.dispose();
    extras.geometry = x.build();
    if (shadeExtras.geometry !== none) shadeExtras.geometry.dispose();
    shadeExtras.geometry = x.shades(extras.geometry, MOVES);
    extras.visible = shadeExtras.visible = x.triangles > 0;
    for (let i = 0; i < SPARE; i++) { const b = acts.burning[i]; if (b) smoke.put(i, b.x, b.y, b.z); }
    for (const w of people.list) w.robbed = w.look.prop === "goose" && acts.goose !== null;
    stale = true;
  }

  /** Opens this building's roof and shuts any other. Its furniture is made the first time anyone looks. */
  function setOpen(place: PlaceId | null): void {
    if (place === opened) return;
    opened = place;
    const slot = place ? SLOT[place] : undefined;
    for (let i = 1; i < want.length; i++) want[i]!.open = i === slot ? 1 : 0;
    eye.open = slot ? place : null;
    stale = true;
    if (!slot || roomOf === place) return;
    const p = BUILT[slot - 1]!;
    const m = new Mesher();
    // Its lamps are only news once.
    const again = glows.some((g) => g.inside && g.build === slot);
    const h = new House(m, p, slot, { glows: again ? [] : glows, flues: [], signs, nets: m });
    rooms[p.id as keyof typeof rooms](h);
    h.done();
    if (room.geometry !== none) room.geometry.dispose();
    room.geometry = m.build();
    roomOf = place;
    const flat = Math.abs(Math.sin(p.face)) > 0.5;
    u.uRoom.value.set(p.x, p.z, (flat ? p.d : p.w) / 2, (flat ? p.w : p.d) / 2);
  }

  /** Finds a place in the frame for the lid: above the room, as large as there's space for, never off the page. */
  function hangLid(slot: number): void {
    const l = lids[slot]!;
    const p = BUILT[slot - 1]!;
    const r = u.uRoom.value;
    const base = build[slot]!.z;
    let top = -1;
    let mid = 0;
    for (let i = 0; i < 4; i++) {
      v.set(r.x + (i & 1 ? r.z : -r.z), base + ROOM - 0.1, r.y + (i & 2 ? r.w : -r.w)).project(eye.camera);
      if (v.y > top) top = v.y;
      mid += v.x / 4;
    }
    const e = u.uEyeDir.value;
    const flat = Math.hypot(e.x, e.z) || 1;
    const [ex, ez] = [Math.abs(e.x) / flat, Math.abs(e.z) / flat];
    const far = eye.camera.position.distanceTo(v.set(p.x, base, p.z)) * 0.74;
    const half = far * Math.tan((eye.camera.fov * Math.PI) / 360);
    // How tall and wide the lid would look at that distance, in halves of the frame.
    const high = (l.hy * flat + (ex * l.hx + ez * l.hz) * e.y) / half;
    const wide = (ez * l.hx + ex * l.hz) / (half * eye.camera.aspect);
    const s = Math.max(0.12, Math.min(0.6, (0.95 - top) / (2 * high), 0.42 / wide));
    const y = Math.min(0.96 - high * s, Math.max(top + 0.02 + high * s, -0.2));
    const x = Math.max(-0.96 + wide * s, Math.min(0.96 - wide * s, mid));
    v.set(x, y, 0.5).unproject(eye.camera).sub(eye.camera.position).normalize();
    // Along the ray to where it's `far` deep, not merely `far` away.
    const deep = far / Math.max(0.2, -(v.x * e.x + v.y * e.y + v.z * e.z));
    u.uLid.value.set(eye.camera.position.x + v.x * deep, eye.camera.position.y + v.y * deep, eye.camera.position.z + v.z * deep, s);
    u.uLidFrom.value.set(l.x, l.y, l.z);
  }

  function moving(sky: Sky, t: number, dt: number): void {
    const mv = u.uMover.value;
    const turn = calm ? 0.25 : 1;
    sailTurn += dt * (0.08 + sky.wind * 1.1) * turn;
    mv[1]!.makeRotationZ(-sailTurn);
    about(1, sails);
    mv[2]!.makeRotationZ((-sky.minute / 720) * Math.PI * 2);
    about(2, clock);
    mv[3]!.makeRotationZ((-(sky.minute % 60) / 60) * Math.PI * 2);
    about(3, clock);
    mv[4]!.makeRotationY(1.9 + 0.25 * Math.sin(t * 0.4) * (0.3 + sky.wind));
    about(4, weathercock);
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i]!;
      const sway = (0.5 + sky.wind) * turn;
      const k = mv[FIRST_BOAT + i]!;
      k.makeRotationY(b.turn + 0.03 * Math.sin(t * 0.21 + i));
      roll.makeRotationZ(b.roll * Math.sin(t * 0.95 + i * 1.7) * sway);
      k.multiply(roll);
      k.setPosition(b.x + 0.12 * Math.sin(t * 0.17 + i * 2), 0.05 * Math.sin(t * 0.8 + i) * (0.6 + sky.wind), b.z + 0.1 * Math.cos(t * 0.19 + i));
    }
    act(acts, mv, u.uWhale.value, t, sky);
  }
  /** Makes a mover turn about a point rather than about the town's middle. */
  function about(i: number, p: { x: number; y: number; z: number }): void {
    const k = u.uMover.value[i]!;
    v.set(p.x, p.y, p.z).applyMatrix4(k);
    k.setPosition(p.x - v.x, p.y - v.y, p.z - v.z);
  }
  const roll = u.uMover.value[0]!.clone();

  const visitor: Body = { id: FIDDLER, x: 0, z: 0, face: 0.15, pose: "play", speed: 0, inside: null, talking: false, company: false, mood: 0.8, umbrella: false, lantern: false };

  function seat(b: Body, t: number, dt: number, big: number): void {
    const w = people.walkers.get(b.id);
    if (!w) return;
    const slot = b.inside ? SLOT[b.inside] ?? 0 : 0;
    if (slot && build[slot]!.y < 0.35) return;
    w.shown = true;
    const swim = b.pose === "swim";
    move(w, b, swim ? 0 : Math.max(height(b.x, b.z), -0.2) + (slot ? FLOOR : 0), t, dt, slot ? 1 : big, calm, people.bones);
    const h = hands[w.index]!;
    h.on = (b.lantern || w.look.prop === "lantern") && u.uNight.value > 0.05;
    h.x = b.x + Math.sin(b.face) * 0.4; h.z = b.z + Math.cos(b.face) * 0.4;
  }

  function crowd(bodies: readonly Body[], t: number, dt: number): void {
    // From far off people are drawn a little larger than life, as on any town map.
    const big = 1.06 + 0.42 * (1 - Math.min(1, eye.close * 1.7)) ** 1.5;
    for (const w of people.list) w.shown = false;
    for (let i = 0; i < hands.length; i++) hands[i]!.on = false;
    for (const b of bodies) seat(b, t, dt, big);
    if (acts.fiddler) { visitor.x = acts.fiddler.x; visitor.z = acts.fiddler.z; seat(visitor, t, dt, big); }
    for (const w of people.list) if (!w.shown) hide(w, people.bones);
    // The few nearest what's being looked at are drawn finely, once near enough for it to tell.
    let n = 0;
    if (eye.span < 22) {
      const reach = Math.max(4, eye.span * Math.max(0.9, (0.75 * width) / tall));
      for (let k = 0; k < NEAR; k++) {
        let best: Walker | null = null;
        let least = reach * reach;
        for (const w of people.list) {
          if (!w.shown) continue;
          let had = false;
          for (let i = 0; i < n; i++) if (beside[i] === w) had = true;
          const d = (w.x - eye.target.x) ** 2 + (w.z - eye.target.z) ** 2;
          if (!had && d < least) { least = d; best = w; }
        }
        if (!best) break;
        beside[n++] = best;
      }
    }
    people.closeUp(beside, n);
    for (const w of people.list) if (w.shown && people.isClose(w)) { const o = (w.index * ROW + ROW - 1) * 4 + 3; people.bones[o] = people.bones[o]! + 4; }
    people.texture.needsUpdate = true;
  }

  const project = (x: number, y: number, z: number): { x: number; y: number; depth: number } | null => {
    v2.set(x, y, z).project(eye.camera);
    if (v2.z > 1 || v2.z < -1 || Math.abs(v2.x) > 1.15 || Math.abs(v2.y) > 1.15) return null;
    const depth_ = v.set(x, y, z).distanceTo(eye.camera.position);
    return { x: (v2.x * 0.5 + 0.5) * width, y: (0.5 - v2.y * 0.5) * tall, depth: depth_ };
  };

  // ---------------------------------------------------------------- portraits
  const sitter = new PerspectiveCamera(20, 1, 0.2, 40);
  let easel: { size: number; plates: WebGLRenderTarget; out: WebGLRenderTarget; data: Uint8Array; canvas: HTMLCanvasElement } | null = null;

  function paint(id: string, size: number): string {
    const w = people.walkers.get(id);
    if (!w || !noise) return "";
    const key = `${id}@${size}`;
    const known = pictures.get(key);
    if (known) return known;
    // Drawn at twice the size where it's small, and let down, for a clean line.
    const big = Math.round(Math.min(size * 2, Math.max(size, 420)));
    if (easel?.size !== big) {
      easel?.plates.dispose();
      easel?.plates.depthTexture?.dispose();
      easel?.out.dispose();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = big;
      easel = { size: big, plates: newPlates(big, big), out: new WebGLRenderTarget(big, big, { depthBuffer: false, type: UnsignedByteType, format: RGBAFormat, generateMipmaps: false }), data: new Uint8Array(big * big * 4), canvas };
    }
    // Everything the pass reads is put back afterwards; the next frame never knows.
    const kept = { sun: u.uSun.value.clone(), direct: u.uDirect.value, night: u.uNight.value, px: u.uPx.value, close: u.uClose.value, lite: u.uLite.value };
    const pu = press.uniforms;
    const page = pu.uSize!.value as { x: number; y: number };
    const [pw, ph] = [page.x, page.y];
    u.uSun.value.set(0.55, 0.5, 0.67).normalize(); u.uDirect.value = 1; u.uNight.value = 0; u.uClose.value = 1; u.uLite.value = 0;
    const css = Math.min(size, 160);
    u.uPx.value = (2 * Math.tan((10 * Math.PI) / 180)) / css;
    page.x = page.y = css;
    mixEditions(press.inks, 0, 1, 0, 0, 0);
    const still: Body = { id, x: 0, z: 0, face: 0.42, pose: "stand", speed: 0, inside: null, talking: true, company: false, mood: 0.35, umbrella: false, lantern: false };
    const pose = newWalker(id, w.look, w.index);
    pose.robbed = w.robbed;
    still.talking = false;
    move(pose, still, 0, 1.2, 0.016, 1, true, people.bones, SITTER);
    people.texture.needsUpdate = true;
    people.only.value = 0;
    people.alone(w);
    rest.visible = false;
    const h = 1.5 * w.look.height * 0.97;
    sitter.position.set(0.1, h + 0.12, 3.15);
    sitter.lookAt(0, h - 0.05, 0);
    sitter.updateMatrixWorld();
    pu.uCard!.value = 1;
    pu.cCard!.value = [...tint(separate(w.look.overColor ?? w.look.top), 0.38).slice(0, 3), 0];
    (pu.uInv!.value as { multiplyMatrices(a: unknown, b: unknown): void }).multiplyMatrices(sitter.matrixWorld, sitter.projectionMatrixInverse);
    renderer.setRenderTarget(easel.plates);
    renderer.clear();
    renderer.render(stage, sitter);
    press.print(renderer, easel.plates, easel.out);
    renderer.readRenderTargetPixels(easel.out, 0, 0, big, big, easel.data);
    renderer.setRenderTarget(null);
    pu.uCard!.value = 0;
    people.only.value = -1;
    people.alone(null);
    rest.visible = true;
    page.x = pw; page.y = ph;
    u.uSun.value.copy(kept.sun); u.uDirect.value = kept.direct; u.uNight.value = kept.night; u.uPx.value = kept.px; u.uClose.value = kept.close; u.uLite.value = kept.lite;
    people.bones.fill(0, SITTER * ROW * 4, (SITTER + 1) * ROW * 4);
    const g = easel.canvas.getContext("2d")!;
    const image = g.createImageData(big, big);
    for (let y = 0; y < big; y++) image.data.set(easel.data.subarray((big - 1 - y) * big * 4, (big - y) * big * 4), y * big * 4);
    g.putImageData(image, 0, 0);
    let from = easel.canvas;
    if (big !== size) {
      from = document.createElement("canvas");
      from.width = from.height = size;
      const c = from.getContext("2d")!;
      c.imageSmoothingQuality = "high";
      c.drawImage(easel.canvas, 0, 0, size, size);
    }
    const url = from.toDataURL("image/png");
    pictures.set(key, url);
    return url;
  }

  return {
    ready: () => done && !first,
    resize(w, h) { width = Math.max(1, w); tall = Math.max(1, h); eye.resize(width, tall); fit(); },
    setPeople(list) {
      people.set(list);
      pictures.clear();
      uncut = true;
      // Once the town's up, new faces are cut on the spot: better a hitch than a blank page.
      if (done) while (people.cut());
    },
    setBuilding(place, state) {
      const slot = SLOT[place];
      if (!slot) return;
      const w = want[slot]!;
      w.lit = state.lit; w.smoke = state.smoke; w.trading = state.open;
    },
    setHappenings(list) { happening = list; uncut = true; },
    setWorks(list) { working = list; uncut = true; },
    follow(id) {
      followed = id;
      const w = id ? people.walkers.get(id) : null;
      if (w) eye.go(w.x, w.z, Math.max(eye.close, 0.86));
    },
    lookAt(x, z, close) { eye.go(x, z, close); if (first) eye.snap(); },
    openRoof(place) { asked = place; },
    pick(clientX, clientY): Picked | null {
      const r = canvas.getBoundingClientRect();
      const [px, py] = [clientX - r.left, clientY - r.top];
      let best: string | undefined;
      let nearest = Infinity;
      for (const w of people.list) {
        if (!w.shown || w.id === FIDDLER) continue;
        const top = project(w.x, w.y + w.tall, w.z);
        const foot = project(w.x, w.y, w.z);
        if (!top || !foot) continue;
        // A fingertip's reach round the line from head to foot.
        const reach = Math.max(16, Math.abs(foot.y - top.y) * 0.32);
        const t = Math.max(0, Math.min(1, (py - top.y) / Math.max(1, foot.y - top.y)));
        const d = Math.hypot(px - (top.x + (foot.x - top.x) * t), py - (top.y + (foot.y - top.y) * t));
        if (d < reach && d + top.depth * 0.02 < nearest) { nearest = d + top.depth * 0.02; best = w.id; }
      }
      if (best !== undefined) { const w = people.walkers.get(best)!; return { person: best, x: w.x, z: w.z }; }
      const found = eye.ground(px, py, v);
      const [gx, gz] = [v.x, v.z];
      const reach = found ? v.distanceTo(eye.camera.position) : Infinity;
      // Walk the ray and see whose walls it meets before the ground.
      v.set((px / width) * 2 - 1, 1 - (py / tall) * 2, 0.5).unproject(eye.camera).sub(eye.camera.position).normalize();
      for (let t = eye.camera.near; t < Math.min(reach, eye.camera.far); t += 0.35) {
        const [x, y, z] = [eye.camera.position.x + v.x * t, eye.camera.position.y + v.y * t, eye.camera.position.z + v.z * t];
        if (y > 24) continue;
        for (const p of BUILT) {
          const flat = Math.abs(Math.sin(p.face)) > 0.5;
          if (Math.abs(x - p.x) < (flat ? p.d : p.w) / 2 + 0.3 && Math.abs(z - p.z) < (flat ? p.w : p.d) / 2 + 0.3 && y < build[SLOT[p.id]!]!.z + (build[SLOT[p.id]!]!.y > 0.5 ? 1.2 : p.storeys >= 3 ? 11 : p.storeys * 2.6 + 1.7)) return { place: p.id, x, z };
        }
      }
      if (!found) return null;
      let place: PlaceId | undefined;
      for (const p of PLACES) if (p.open && Math.hypot(gx - p.x, gz - p.z) < p.w) place = p.id;
      return place ? { place, x: gx, z: gz } : { x: gx, z: gz };
    },
    headOf(id) {
      const w = people.walkers.get(id);
      return w?.shown ? project(w.x, w.y + w.tall + 0.12, w.z) : null;
    },
    whereIs(x, z, up) { const p = project(x, Math.max(0, height(x, z)) + up, z); return p && { x: p.x, y: p.y }; },
    portrait: paint,
    portraits(size, got) { for (const w of people.list) if (w.id !== FIDDLER) queue.push({ id: w.id, size, got }); },
    frame(now, sky, bodies) {
      if (gone) return;
      const ms = last ? now - last : 16;
      last = now;
      const dt = Math.min(0.1, Math.max(0, ms / 1000));
      if (!done) done = cutting(SLICE);
      if (!done || !compiled) {
        // Bare paper, by day or night, until there's something to print on it.
        readSky(sky, u, hour);
        mixEditions(press.inks, hour.dawn, hour.noon, hour.dusk, hour.night, hour.grey);
        const p = press.inks.paper.lerp(flooded, hour.night);
        renderer.setRenderTarget(null);
        // Straight to the context, and put back: three keeps its own idea of the clear colour, and an
        // empty pixel must stay empty, or the press reads bare sky as lamplight.
        const gl = renderer.getContext();
        gl.clearColor(p.x, p.y, p.z, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.clearColor(0, 0, 0, 0);
        return;
      }
      adapt(ms);
      clockTime = (clockTime + dt) % 7200;
      u.uTime.value = calm ? clockTime * 0.45 : clockTime;
      renderer.info.reset();
      if (uncut) recut();

      let who: Body | null = null;
      if (followed) for (const b of bodies) if (b.id === followed) who = b;
      setOpen(who?.inside && SLOT[who.inside] ? who.inside : asked);

      readSky(sky, u, hour);
      settle(sky, u, dt, first);
      mixEditions(press.inks, hour.dawn, hour.noon, hour.dusk, hour.night, hour.grey);
      for (let i = 1; i < want.length; i++) {
        const b = build[i]!;
        const w = want[i]!;
        b.x += (w.lit - b.x) * (first ? 1 : Math.min(1, dt * 2.5));
        smoking[i] = smoking[i]! + (w.smoke - smoking[i]!) * (first ? 1 : Math.min(1, dt * 0.8));
        b.w = w.trading ? 1 : 0;
        if (b.y !== w.open) {
          const by = first ? 1 : dt * 1.5;
          b.y = w.open > b.y ? Math.min(1, b.y + by) : Math.max(0, b.y - by);
          stale = true;
        }
      }
      const slot = roomOf ? SLOT[roomOf]! : 0;
      room.visible = slot > 0 && build[slot]!.y > 0.01;
      for (let i = 0; i < flues.length; i++) smoke.amount[i] = smoking[flues[i]!.build]! * (build[flues[i]!.build]!.y > 0.05 ? 0 : 1);
      for (let i = 0; i < SPARE; i++) smoke.amount[flues.length + i] = acts.burning[i]?.much ?? 0;
      smoke.update();
      moving(sky, clockTime, dt);

      if (who) eye.chase(who.x, who.z);
      eye.still = who !== null && !who.inside && who.speed === 0;
      if (who) { eye.facing = who.face; eye.company = who.company; }
      const up = (acts.lights ? 1 : 0) * u.uNight.value * (1 - 0.75 * sky.cloud);
      u.uAurora.value += (up - u.uAurora.value) * (first ? 1 : Math.min(1, dt * 0.5));
      eye.tip = u.uAurora.value;
      if (first) eye.snap(); else eye.update(dt);
      aurora.visible = u.uAurora.value > 0.02;
      (press.uniforms.cMoonlit!.value as Vector3).copy(moonlit).lerp(northern, u.uAurora.value * (0.34 + 0.1 * Math.sin(clockTime * 0.5)));
      u.uPx.value = eye.px;
      u.uClose.value = eye.close;
      u.uEyeDir.value.copy(eye.camera.position).sub(eye.target).normalize();
      if (room.visible) hangLid(slot);
      crowd(bodies, clockTime, dt);
      if (u.uNight.value > 0.01) lamps.draw(lit, isOpen, hands, acts.fires);
      falling.set(sky.rain, sky.snow, eye.target.x, Math.max(0, eye.target.y - 1), eye.target.z, Math.max(9, eye.span * 1.9));
      beam.power.value = Math.max(0, u.uNight.value * 1.4 - 0.4) * (build[SLOT.light!]!.y > 0.05 ? 0 : 1);
      beam.mesh.visible = beam.power.value > 0.01;
      beamTurn += dt * (calm ? 0.12 : 0.42);
      beam.angle.value = beamTurn;
      people.falls.visible = people.ready() && u.uDirect.value > 0.05;

      if (stale || lastSun.dot(u.uSun.value) < 0.99997) castShadows();

      const pu = press.uniforms;
      pu.uFog!.value = Math.max(sky.fog, sky.rain * 0.16, sky.snow * 0.22);
      pu.uFocus!.value = eye.camera.position.distanceTo(eye.target);
      (pu.uEye!.value as Vector3).copy(eye.camera.position);
      (pu.uInv!.value as { multiplyMatrices(a: unknown, b: unknown): void }).multiplyMatrices(eye.camera.matrixWorld, eye.camera.projectionMatrixInverse);
      // The paper goes with the town when you push it about.
      v.set(0, 0, 0).project(eye.camera);
      (pu.uPaperAt!.value as { set(x: number, y: number): void }).set(-v.x * 0.5 * width, -v.y * 0.5 * tall);

      renderer.setRenderTarget(press.target);
      renderer.clear();
      renderer.render(stage, eye.camera);
      press.print(renderer, press.target, null);
      stats.calls = renderer.info.render.calls;
      stats.triangles = renderer.info.render.triangles;
      first = false;
      const next = queue.shift();
      if (next) next.got(next.id, paint(next.id, next.size));
    },
    stats: () => stats,
    dispose() {
      gone = true;
      eye.dispose();
      people.dispose();
      press.dispose();
      shade.dispose();
      depth.dispose();
      noise?.dispose();
      signs.texture.dispose();
      lamps.texture.dispose();
      easel?.plates.dispose();
      easel?.out.dispose();
      (u.uGround.value as DataTexture | null)?.dispose();
      stage.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as RawShaderMaterial).dispose(); } });
      shadeTown.geometry.dispose();
      shadeSkin.dispose();
      renderer.dispose();
    },
  };
}

export const makeScene: MakeScene = (options) => makePrintScene(options);
