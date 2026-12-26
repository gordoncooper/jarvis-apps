// The kit's own words (src/kit/kit.js), in a window made of nothing: does each do what kit.md tells the model?
// What needs a real canvas, such as the robot telling an empty screen from a full one, is in browser.mjs.
import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { KIT } from "../src/server/kit.ts";

/** Answers anything asked of it with more of itself, as a canvas context may be used. */
const anything: any = new Proxy(() => anything, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : anything),
  set: () => true,
  apply: () => anything,
});

class Doc {
  createElement() {
    return { width: 1, height: 1, getContext: () => anything };
  }
}
type Kit = Record<string, any>;
/** A window with the kit in it and `game` running, one 60th of a second at a time. */
function boot(
  game: (k: Kit) => { update?: (dt: number) => void } = () => ({}),
  settings: object = {},
  [innerWidth, innerHeight] = [360, 640],
) {
  let frame: ((now: number) => void) | null = null,
    now = 0,
    words: Kit = {},
    score = 0;
  const said: any[] = [],
    ears: Record<string, ((e: any) => void)[]> = {},
    page = { postMessage() {} },
    hear = (type: string, fn: any) => (ears[type] ??= []).push(fn);
  const doc = Object.assign(new Doc(), { body: { append() {} }, hidden: false, addEventListener: hear, fonts: { add() {} } });
  const win: any = {
    parent: page,
    requestAnimationFrame: (f: any) => (frame = f),
    performance: { now: () => now },
    navigator: {},
    MessageChannel,
    crypto,
    innerWidth,
    innerHeight,
    focus() {},
    devicePixelRatio: 1,
    addEventListener: hear,
  };
  const K = new Function(
    "window",
    "document",
    "Document",
    "CanvasRenderingContext2D",
    "Path2D",
    "AudioContext",
    `const K = {};\n${KIT}\nreturn K`,
  )(win, doc, Doc, class {}, class {}, undefined);
  const port = { postMessage: (m: any) => said.push(m), onmessage: null as any };
  const random = Math.random;
  K.main(
    { title: "Test", view: (settings as any).view ?? "tall", line: 0, lines: 1 },
    (k: Kit) => {
      words = k;
      k.wire({ getScore: () => score, setScore: (v: number) => (score = v), setTime() {}, setBeat() {} });
      k.game({ title: "Test", ...settings });
      return { update: null, draw: null, score: () => score, ...game(k) };
    },
    () => {},
  );
  ears.message[0]({ source: page, ports: [port], data: { arcade: 1, mode: "play", muted: true }, stopImmediatePropagation() {} });
  const run = (secs: number) => {
    for (let i = 0; i < Math.round(secs * 60); i++) {
      now += 1000 / 60;
      frame!(now);
    }
  };
  const fire = (type: string, e: object = {}) => ears[type].forEach((f) => f({ preventDefault() {}, ...e }));
  run(0.3);
  fire("keydown", { code: "Space" });
  fire("keyup", { code: "Space" });
  Math.random = random; // the kit makes it play the same game for the same seed
  return { k: words, said, run, fire, score: () => score };
}

describe("hit", () => {
  const { hit } = boot().k;
  test("two circles, by their middles", () => {
    expect(hit({ x: 0, y: 0, r: 10 }, { x: 19, y: 0, r: 10 })).toBe(true);
    expect(hit({ x: 0, y: 0, r: 10 }, { x: 21, y: 0, r: 10 })).toBe(false);
  });
  test("two boxes, by their corners; side by side isn't touching", () => {
    expect(hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 10, h: 10 })).toBe(true);
    expect(hit({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(false);
  });
  test("a circle and a box, either way round", () => {
    const box = { x: 0, y: 0, w: 100, h: 20 };
    for (const [ball, yes] of [
      [{ x: 50, y: -9, r: 10 }, true],
      [{ x: 50, y: -11, r: 10 }, false],
      [{ x: 108, y: 28, r: 10 }, false], // near the corner, but round
      [{ x: 105, y: 25, r: 10 }, true],
      [{ x: 50, y: 10, r: 1 }, true],
    ] as const) {
      expect(hit(ball, box)).toBe(yes);
      expect(hit(box, ball)).toBe(yes);
    }
  });
});

describe("walk", () => {
  const solids = [
    { x: 0, y: 500, w: 360, h: 40 },
    { x: 200, y: 400, w: 40, h: 100 },
    { x: 0, y: 300, w: 100, h: 20 },
  ];
  const go = (body: any, secs: number) => {
    const { walk } = boot().k;
    for (let i = 0; i < secs * 60; i++) walk(body, solids, 1 / 60);
    return body;
  };
  test("falls, lands on the floor and stands there", () => {
    const b = go({ x: 120, y: 200, w: 30, h: 50, vx: 0, vy: 0 }, 2);
    expect(b).toMatchObject({ y: 450, vy: 0, ground: true, wall: 0, roof: false });
  });
  test("is stopped by a wall, and says on which side", () => {
    expect(go({ x: 120, y: 450, w: 30, h: 50, vx: 200, vy: 0 }, 0.6)).toMatchObject({ x: 170 });
    const b = { x: 168, y: 450, w: 30, h: 50, vx: 200, vy: 0 };
    expect(go(b, 1 / 60)).toMatchObject({ x: 170, wall: 1, vx: 0 });
  });
  test("bumps its head", () => expect(go({ x: 20, y: 325, w: 30, h: 50, vx: 0, vy: -600 }, 1 / 60)).toMatchObject({ y: 320, roof: true }));
  test("doesn't fall through a floor at full speed", () => expect(go({ x: 120, y: -4000, w: 10, h: 10, vx: 0, vy: 900 }, 6).y).toBe(490));
  test("the jump in the guide clears about a hundred pixels", () => {
    const b = go({ x: 120, y: 450, w: 30, h: 50, vx: 0, vy: 0 }, 0.1),
      { walk } = boot().k;
    b.vy = -560;
    let top = 450;
    for (let i = 0; i < 60; i++) {
      walk(b, solids, 1 / 60);
      top = Math.min(top, b.y);
    }
    expect(450 - top).toBeGreaterThan(90);
    expect(b.ground).toBe(true);
  });
});

describe("lists, numbers and the board", () => {
  const { k } = boot();
  test("each() drops only what is gone, whatever its function gives back", () => {
    const l: any[] = [{ n: 1 }, { n: 2 }, { n: 3 }],
      seen: number[] = [];
    k.each(l, (it: any) => {
      seen.push(it.n);
      if (it.n === 2) it.gone = true;
      if (it.n === 1) l.push({ n: 4 });
      return false;
    });
    expect(seen).toEqual([1, 2, 3]);
    expect(l.map((it) => it.n)).toEqual([1, 3, 4]);
  });
  test("random numbers stay between their ends", () => {
    const ints = Array.from({ length: 500 }, () => k.rint(2, 5));
    expect([...new Set(ints)].sort()).toEqual([2, 3, 4, 5]);
    for (let i = 0; i < 200; i++) expect(k.rnd(-3, 7)).toBeWithin(-3, 7);
    expect(k.shuffle([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
    expect([1, 2]).toContain(k.pick([1, 2]));
  });
  test("a board stays on the screen and knows its cells", () => {
    const g = k.grid(7, 8);
    expect(g.x).toBeGreaterThanOrEqual(0);
    expect(k.grid(4, 9).y).toBeGreaterThanOrEqual(130); // a tall one, still clear of the score
    expect(g.y + g.h).toBeLessThan(k.H);
    expect(g.at(g.cx(3), g.cy(5))).toEqual({ c: 3, r: 5 });
    expect(g.at(g.x - 1, g.cy(0))).toBeNull();
    g.set(3, 5, "corn");
    expect(g.get(3, 5)).toBe("corn");
    expect(g.get(99, 5)).toBeUndefined();
    expect(g.around(0, 0)).toEqual([
      { c: 1, r: 0 },
      { c: 0, r: 1 },
    ]);
  });
});

test("the picture is as wide and as high as the guide says", () => {
  const guide = readFileSync(new URL("../src/kit/kit.md", import.meta.url), "utf8");
  expect(guide).toContain("tall is 360 by 580 to 800, wide is 580 to 800 by 360, square is 480 by 480");
  expect(boot().k).toMatchObject({ W: 360, H: 640 });
  expect(boot(undefined, { view: "wide" }).k).toMatchObject({ W: 640, H: 360 });
  expect(boot(undefined, { view: "square" }).k).toMatchObject({ W: 480, H: 480 });
});

describe("time", () => {
  test("every, after and tween keep it, and ramp follows the play", () => {
    let ticks = 0,
      late = 0,
      k: Kit = {};
    const goat = { x: 0 },
      a = boot((words) => {
        k = words;
        k.every(0.5, () => ticks++);
        k.after(1, () => late++);
        k.tween(goat, { x: 100 }, 1, "linear");
        return {};
      });
    a.run(0.75);
    expect(ticks).toBe(1);
    expect(goat.x).toBeWithin(70, 80);
    a.run(1.5);
    expect([ticks, late, goat.x]).toEqual([4, 1, 100]);
    expect(k.ramp(0, 60, 60)).toBeWithin(2, 2.5);
  });
  test("a press is read once, however short", () => {
    const taps: boolean[] = [],
      a = boot((k) => ({ update: () => void taps.push(k.input.tap) }));
    a.run(0.1);
    taps.length = 0;
    a.fire("keydown", { code: "Space" });
    a.fire("keyup", { code: "Space" });
    a.run(0.2);
    expect(taps.filter(Boolean).length).toBe(1);
  });
  test("a hold from the title card goes on into a game of one button, and is neither a tap nor a release", () => {
    const seen: string[] = [],
      a = boot((k) => ({ update: () => void seen.push(["tap", "hold", "release"].filter((w) => k.input[w]).join()) }), { controls: "tap" });
    a.fire("keydown", { code: "KeyP" }); // pause, and carry on with a press that stays down
    a.fire("keydown", { code: "Space" });
    seen.length = 0;
    a.run(0.1);
    expect([...new Set(seen)]).toEqual(["hold"]);
    a.fire("keyup", { code: "Space" });
    seen.length = 0;
    a.run(0.1);
    expect([...new Set(seen)]).toEqual([""]);
    a.fire("keydown", { code: "Space" });
    a.run(0.05);
    a.fire("keyup", { code: "Space" });
    a.run(0.05);
    expect([...new Set(seen)]).toEqual(["", "tap,hold", "hold", "release"]);
  });
  test("points are counted, and the end is told once, with the score", () => {
    const a = boot((k) => ({
      update: () => {
        k.addScore(3);
        k.gameOver("The sea got you");
        k.win();
      },
    }));
    a.run(2);
    expect(a.said.filter((m) => m.t === "over")).toEqual([{ t: "over", score: 3, won: false, text: "The sea got you", secs: 0 }]);
  });
  test("a mistake in the game is told, and stops only the game", () => {
    const a = boot(() => ({
      update: () => {
        throw new TypeError("goat is not a goat");
      },
    }));
    a.run(1);
    expect(a.said.filter((m) => m.t === "broke")).toMatchObject([{ message: "TypeError: goat is not a goat" }]);
  });
});

test("a pull is the finger's own, on the board, beside it or across its edge", () => {
  // A wide game on an upright phone: a strip of 390 by 219 with empty space above and below.
  const pull = (from: number[], to: number[], camera = 0) => {
    let got = [0, 0],
      released = 0;
    const a = boot(
      (k) => ({
        update: () => {
          if (k.input.hold) k.camera.x += camera;
          got = [k.input.fromX - k.input.x, k.input.fromY - k.input.y].map(Math.round);
          if (k.input.release) released++;
        },
      }),
      { controls: "drag", view: "wide" },
      [390, 844],
    );
    const at = ([clientX, clientY]: number[]) => ({ pointerId: 1, pointerType: "touch", clientX, clientY });
    a.fire("pointerdown", at(from));
    a.run(0.05);
    a.fire("pointermove", at(to));
    a.run(0.05);
    a.fire("pointerup", at(to));
    a.run(1 / 60);
    expect(released).toBe(1);
    return got;
  };
  const scale = 640 / 390,
    real = (x: number, y: number) => [Math.round(x * scale), Math.round(y * scale)];
  expect(pull([260, 340], [170, 400])).toEqual(real(90, -60));
  expect(pull([260, 600], [170, 660])).toEqual(real(90, -60)); // all of it below the strip, where a thumb rests
  expect(pull([260, 600], [170, 540])).toEqual(real(90, 60));
  expect(pull([20, 340], [-40, 700])).toEqual(real(60, -360));
  expect(pull([260, 340], [170, 400], 5)).toEqual(real(90, -60)); // and a world that slides on under it changes nothing
});
