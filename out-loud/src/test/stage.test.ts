import { afterAll, beforeAll, expect, test } from "bun:test";
import { createStage } from "../src/page/stage.js";

// Made-up devices: how often the screen shows a frame, and what the graphics chip needs for one, by how much it draws.
interface Device { every: number; cost(scale: number, lean: boolean, frame: number): number; tells?: boolean; soft?: boolean }
const kept: Record<string, unknown> = {}, world = globalThis as any;
const NAMES = ["matchMedia", "document", "ResizeObserver", "requestAnimationFrame", "addEventListener", "innerWidth", "innerHeight", "devicePixelRatio"];
beforeAll(() => { for (const name of NAMES) kept[name] = world[name]; });
afterAll(() => { for (const name of NAMES) if (kept[name] === undefined) delete world[name]; else world[name] = kept[name]; });

function run(device: Device, unit = 560) {
  const { cost, tells = false, soft = false } = device;
  let next: ((at: number) => void) | null = null, busy = 0, at = 1000, drawn = 0, chip = 0, moves = 0, resized = () => {};
  const canvas = { style: {}, width: 0, height: 0, clientWidth: 1000, clientHeight: 800, addEventListener() {}, remove() {} }, shown: string[] = [], lights: { lean: boolean; at: number }[] = [], state = { state: "hearing", user: 0, voice: 0 };
  Object.assign(world, { matchMedia: () => ({ matches: false }), ResizeObserver: class { constructor(f: any) { resized = () => f([{}]); } observe() {} disconnect() {} }, requestAnimationFrame: (f: any) => { next = f; }, addEventListener() {}, innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1,
    document: { createElement: () => canvas, addEventListener() {}, documentElement: { addEventListener() {} } } });
  const stage: any = (createStage as any)({ appendChild: () => canvas, getBoundingClientRect: () => ({ left: 0, width: 1000 }) }, () => state, () => ({
    unit, soft, get chip() { return tells ? chip : null; }, resize() {}, drawn: () => 1, destroy() {},
    frame(_: number, dt: number, input: any) { if (input.draw === false) { moves += dt; return 0; } drawn++; shown.push(input.state); if (input.lean !== lights.at(-1)?.lean) lights.push({ lean: input.lean, at: (at - 1000) / 1000 }); chip = cost(input.scale, input.lean, drawn); busy = at + chip; return ["asleep", "ready", "trouble"].includes(input.state) ? 0.1 : 5; },
  }));
  // lights: each change from one light to the other, and how many seconds after the page opened.
  return { stage, state, shown, lights, resize: () => resized(), get moves() { return moves; },
    // Seconds go by. The screen's next frame waits for the chip.
    pass(seconds: number) { const from = drawn, end = at + seconds * 1000; while (at < end) { const { every } = device; at += every; if (at < busy) at += Math.ceil((busy - at) / every) * every; next!(at); } return (drawn - from) / seconds; } };
}
// The full light takes 2.2 times as long as the lean one where the processor draws both. A chip
// draws corners quickly and minds looking things up in textures, and that it does about four times as often.
const LIGHT = (points: number, all: number, times = 4) => (scale: number, lean: boolean) => (lean ? 1 : times) * all + points * scale * scale;

test("a quick chip draws everything within seconds, and at 60 frames a second", () => {
  for (const tells of [false, true]) { const it = run({ every: 1000 / 60, cost: LIGHT(3, 1), tells }); it.pass(8); expect(it.stage.scale).toBe(1); expect(it.stage.lean).toBe(false); expect(it.pass(5)).toBeGreaterThan(58); }
  const fast = run({ every: 1000 / 120, cost: LIGHT(2, 0.5) }); fast.pass(8); expect(fast.stage.scale).toBe(1); expect(fast.pass(5)).toBeLessThan(62);
});
test("a hiccup as the page opens, or later, costs it nothing", () => {
  const it = run({ every: 1000 / 60, cost: (scale, lean, frame) => frame === 2 ? 700 : frame === 9 ? 300 : LIGHT(3, 1)(scale, lean) }); it.pass(9);
  expect(it.stage.still).toBe(false); expect(it.stage.scale).toBe(1);
  const later = run({ every: 1000 / 60, cost: (scale, lean, frame) => frame % 400 === 0 ? 250 : LIGHT(3, 1)(scale, lean) }); later.pass(40); expect(later.stage.scale).toBe(1);
});
test("a chip that can't keep up gets fewer points, not fewer frames", () => {
  for (const tells of [false, true]) { const it = run({ every: 1000 / 60, cost: LIGHT(30, 2), tells }); it.pass(60); const before = it.stage.scale; expect(it.pass(30)).toBeGreaterThan(55); expect(before).toBeGreaterThan(0.4); expect(before).toBeLessThan(0.8); expect(Math.abs(it.stage.scale - before)).toBeLessThan(0.12); }
});
for (const tells of [true, false]) test(`the light settles within seconds and stays, whatever it costs${tells ? ", where the browser tells" : ""}`, () => {
  for (const state of ["hearing", "asleep"]) for (const all of [0.5, 2, 3.5, 5, 7, 12]) for (const times of [2.2, 4, 6]) {
    const it = run({ every: 1000 / 60, cost: LIGHT(2, all, times), tells }), what = `${state}, ${all} ms, times ${times}`; it.state.state = state; it.pass(120);
    // While little moves, 30 frames a second will do.
    const calm = it.pass(20); it.state.state = "hearing"; const rate = it.pass(20); expect([what, it.lights.length < 4, it.lights.at(-1)!.at < 13, calm < 31, rate > 55]).toEqual([what, true, true, state === "asleep", true]);
  }
});
test("a light that was too much is tried again when the window changes, or long after while nobody talks", () => {
  const it = run({ every: 1000 / 60, cost: LIGHT(2, 5) }); it.pass(1800); expect(it.lights.map(({ lean }) => lean)).toEqual([true, false, true]);
  it.state.state = "ready"; it.pass(600); expect(it.lights).toHaveLength(5); expect(it.lights[4]!.at - it.lights[3]!.at).toBeLessThan(1); it.pass(6 * 3600); expect(it.lights.length).toBeLessThan(24);
  it.state.state = "hearing"; it.pass(1); const before = it.lights.length; it.resize(); it.pass(60); expect(it.lights).toHaveLength(before + 2);
});
test("a busy page doesn't cost a quick chip its light, and nor does a screen that shows more or fewer frames", () => {
  const busy = run({ every: 1000 / 60, cost: (scale, lean, frame) => frame % 3600 < 3 ? 100 : LIGHT(3, 1)(scale, lean) }); busy.pass(600); expect(busy.lights).toHaveLength(2); expect(busy.stage.scale).toBe(1);
  const late = run({ every: 1000 / 60, cost: (scale, lean, frame) => frame % 40 ? LIGHT(3, 1)(scale, lean) : 30 }); late.state.state = "asleep"; late.pass(60); expect([late.lights.length, late.pass(30) < 31]).toEqual([2, true]);
  for (const shows of [50, 75, 90, 120, 144]) { const it = run({ every: 1000 / shows, cost: LIGHT(2, 1) }); it.pass(60); expect([shows, it.lights.length]).toEqual([shows, 2]); }
  // More than one of its frames, and less than two: half of them would be missing.
  for (const shows of [60, 90, 144]) { const it = run({ every: 1000 / shows, cost: LIGHT(2, 3, 6) }); it.pass(60); expect([shows, it.stage.lean, it.pass(20) > 55]).toEqual([shows, true, true]); }
  const saves = { every: 1000 / 60, cost: LIGHT(2, 1) }, it = run(saves); it.pass(20); saves.every = 1000 / 30; it.pass(60); expect([it.stage.lean, it.stage.scale]).toEqual([false, 1]);
});
test("while a window is dragged its light stays", () => {
  const it = run({ every: 1000 / 60, cost: LIGHT(2, 5) }); it.pass(30); const before = it.lights.length; for (let i = 0; i < 200; i++) { it.resize(); it.pass(0.1); } expect(it.lights).toHaveLength(before);
});
test("a phone that saves its battery shows 30 a second, and still draws all of them finely", () => {
  const it = run({ every: 1000 / 30, cost: LIGHT(6, 1) }); it.pass(12); expect(it.stage.scale).toBe(1); expect(it.pass(4)).toBeGreaterThan(28);
});
test("with no graphics chip it's a picture for each state, and the page has its time", () => {
  const it = run({ every: 1000 / 60, cost: () => 480 }); it.pass(6); expect(it.stage.still).toBe(true);
  const before = it.shown.length; for (const state of ["thinking", "speaking", "ready"]) { it.state.state = state; it.pass(3); }
  expect(it.shown.slice(before)).toEqual(["thinking", "speaking", "ready"]); expect(it.moves).toBeGreaterThan(6);
  // Now and then it tries again: the page may only have been busy.
  const quiet = it.shown.length; it.pass(200); expect(it.shown.length - quiet).toBeLessThan(14);
  // A browser that says so from the start is never asked for a second one.
  const said = run({ every: 1000 / 60, cost: () => 480, soft: true }); said.pass(300); expect(said.shown).toEqual(["hearing"]);
  const calm = run({ every: 1000 / 60, cost: () => 480 }); calm.state.state = "ready"; calm.pass(6); expect(calm.stage.still).toBe(true);
});
