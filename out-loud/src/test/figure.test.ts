import { expect, test } from "bun:test";
import { createFigure } from "../src/page/figure.js";

// A graphics chip that draws nothing, and remembers any number it's given that isn't one. The light of one frame feeds the
// next, so a single one of those turned the whole sheet black for good.
function chip() {
  const bad: string[] = [], kept: number[] = [], numbers = (value: unknown): number[] => typeof value === "number" ? [value] : ArrayBuffer.isView(value) || Array.isArray(value) ? Array.from(value as ArrayLike<number>) : [];
  const answers: Record<string, (...a: any[]) => unknown> = {
    getExtension: name => name.includes("timer") ? null : {}, getParameter: () => 4096, checkFramebufferStatus: () => "FRAMEBUFFER_COMPLETE",
    getProgramParameter: (_, what) => what === "ACTIVE_UNIFORMS" ? 1 : true,
    getActiveUniform: () => ({ name: "keep" }), getUniformLocation: (_, name) => name, uniform1f: (at, value) => { if (at === "keep") kept.push(value); },
  };
  const gl: any = new Proxy({}, {
    get: (_, name: string) => /^[A-Z]/.test(name) ? name : (...given: unknown[]) => {
      if (/^uniform|^texSubImage2D|^blendColor|^viewport/.test(name) && given.flatMap(numbers).some(x => !Number.isFinite(x))) bad.push(name);
      return answers[name]?.(...given) ?? {};
    },
  });
  return { bad, kept, canvas: { getContext: () => gl } as unknown as HTMLCanvasElement };
}

const STATES = ["asleep", "ready", "hearing", "thinking", "speaking", "trouble"];
for (const [name, rate, reducedMotion] of [["60 frames a second", 60, false], ["30", 30, false], ["7, and less motion", 7, true]] as const) test(`from every state to every other, no number breaks: ${name}`, () => {
  const { bad, canvas } = chip(), figure = createFigure(canvas, { reducedMotion });
  figure.resize(800, 1000);
  let t = 0;
  for (const from of STATES) for (const to of STATES) for (const [state, seconds] of [[from, 0.7], [to, 2.2]] as const) for (let i = 0; i < seconds * rate; i++) {
    t += 1 / rate; const loud = Math.max(0, Math.sin(t * 27) * Math.sin(t * 3));
    const moved = figure.frame(t, 1 / rate, { state, user: loud, voice: loud, pointer: from === to ? { x: 0.5 + 0.3 * Math.sin(t), y: 0.4 } : null });
    if (bad.length || !Number.isFinite(moved)) throw new Error(`${from} to ${to}, ${i} frames into ${state}: ${bad[0] ?? "how far it moved"}`);
  }
  expect(bad).toEqual([]);
});
test("from one light to the other, what the first one left fades over about a second", () => {
  const { kept, canvas } = chip(), figure = createFigure(canvas); figure.resize(800, 1000);
  let t = 0; const draw = (lean: boolean, frames: number) => Array.from({ length: frames }, () => { kept.length = 0; figure.frame(t += 1 / 60, 1 / 60, { state: "ready", lean }); return Math.max(...kept); });
  expect(Math.max(...draw(true, 30))).toBe(0);
  for (const lean of [false, true]) { const left = draw(lean, 90), steps = left.slice(1).map((each, i) => left[i]! - each); expect(left[0]).toBeGreaterThan(0.99); expect(Math.min(...steps)).toBeGreaterThanOrEqual(0); expect(Math.max(...steps)).toBeLessThan(0.03); expect(left.indexOf(0)).toBeWithin(50, 70); }
});
