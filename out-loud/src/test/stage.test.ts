import { afterAll, beforeAll, expect, test } from "bun:test";
import { createStage } from "../src/page/stage.js";

// Made-up devices: how often the screen shows a frame, and what the graphics chip needs for one, by how much it draws.
interface Device { every: number; cost(scale: number, lean: boolean, frame: number): number; tells?: boolean; soft?: boolean }
const kept: Record<string, unknown> = {}, world = globalThis as any;
const NAMES = ["matchMedia", "document", "ResizeObserver", "requestAnimationFrame", "addEventListener", "innerWidth", "innerHeight", "devicePixelRatio"];
beforeAll(() => { for (const name of NAMES) kept[name] = world[name]; });
afterAll(() => { for (const name of NAMES) if (kept[name] === undefined) delete world[name]; else world[name] = kept[name]; });

function run({ every, cost, tells = false, soft = false }: Device, unit = 560) {
  let next: ((at: number) => void) | null = null, busy = 0, at = 1000, drawn = 0, chip = 0, moves = 0;
  const canvas = { style: {}, width: 0, height: 0, clientWidth: 1000, clientHeight: 800, addEventListener() {}, remove() {} }, shown: string[] = [], state = { state: "hearing", user: 0, voice: 0 };
  Object.assign(world, { matchMedia: () => ({ matches: false }), ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: (f: any) => { next = f; }, addEventListener() {}, innerWidth: 1000, innerHeight: 800, devicePixelRatio: 1,
    document: { createElement: () => canvas, addEventListener() {}, documentElement: { addEventListener() {} } } });
  const stage: any = (createStage as any)({ appendChild: () => canvas, getBoundingClientRect: () => ({ left: 0, width: 1000 }) }, () => state, () => ({
    unit, soft, get chip() { return tells ? chip : null; }, resize() {}, drawn: () => 1, destroy() {},
    frame(_: number, dt: number, input: any) { if (input.draw === false) { moves += dt; return 0; } drawn++; shown.push(input.state); chip = cost(input.scale, input.lean, drawn); busy = at + chip; return 5; },
  }));
  return { stage, state, shown, get moves() { return moves; },
    // Seconds go by. The screen's next frame waits for the chip.
    pass(seconds: number) { const from = drawn, end = at + seconds * 1000; while (at < end) { at += every; if (at < busy) at += Math.ceil((busy - at) / every) * every; next!(at); } return (drawn - from) / seconds; } };
}
const LIGHT = (points: number, all: number) => (scale: number, lean: boolean) => (lean ? 1 : 2) * all + points * scale * scale;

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
