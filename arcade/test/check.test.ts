// The check a game passes before a browser sees it (src/server/inspect.ts), and the page it becomes (kit.ts).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { inspect, unwrap, words } from "../src/server/inspect.ts";
import { kit, KIT, WORDS } from "../src/server/kit.ts";
import { house } from "../src/server/prompt.ts";
import { page } from "../src/server/wall.ts";

const game = (body = "", top = "") =>
  `game({ title: 'Test Goat', how: 'Tap to jump.', view: 'wide', controls: 'steer', colors: 'candy' })\nlet x = 0\n${top}\nfunction update(dt) {\n  x += dt\n  ${body}\n  if (x > 9) { addScore(1); gameOver() }\n}\nfunction draw() { circle(x, 10, 5, 'hero') }\n`;
const said = (code: string) => inspect(code).problems.map((p) => `${p.line ?? "-"} ${p.message}`);

describe("taking a game out of an answer", () => {
  const code = game();
  for (const [how, text] of Object.entries({
    "as it is": code,
    "in a fence": "Here you go!\n```js\n" + code + "```\nHave fun.",
    "in a fence with no end": "```javascript\n" + code,
    "in a web page": "```html\n<!doctype html><canvas></canvas><script>\n" + code + "</script>\n```",
    "after some thinking": "<think>```js\nnot this\n```</think>\n```js\n" + code + "```",
    "with imports and exports": "```js\nimport { game } from 'kit'\n" + code.replace("function draw", "export function draw") + "```",
    "with Mac and PC line ends": "```js\r\n" + code.replaceAll("\n", "\r\n") + "```",
    "beside a smaller block": "```js\nlet a = 1\n```\nand the whole:\n```js\n" + code + "```",
  }))
    test(how, () => {
      const seen = inspect(text);
      expect(seen.problems).toEqual([]);
      expect(seen.settings).toMatchObject({ title: "Test Goat", view: "wide", controls: "steer", colors: kit.palettes.candy });
    });
});

describe("what a browser would have tripped over", () => {
  test("a word that is defined nowhere, with the nearest one that is", () =>
    expect(said(game("spriet('goat', 1, 2)"))).toEqual([
      '6 "spriet" is not defined anywhere: not in this file, and not in the kit. Did you mean sprite?',
    ]));
  test("a word on a path nobody may take for minutes", () =>
    expect(said(game("if (time > 500) boss.arrive()"))[0]).toContain('"boss" is not defined'));
  test("the web page, which isn't there", () => {
    expect(said(game("document.title = 'x'"))[0]).toContain("There is no web page");
    expect(said(game("requestAnimationFrame(update)"))[0]).toContain("The kit calls update() and draw()");
  });
  test("a slip in the writing, with its line", () => expect(said(game("if (x > ) {}"))[0]).toStartWith("6 SyntaxError"));
  test("a file that stops half-way", () => expect(inspect(game().slice(0, -20)).problems[0].kind).toBe("cut"));
  test("no game at all", () => expect(inspect("Sorry, I can't do that.").problems[0].kind).toBe("empty"));
  test("no end, and nothing to score", () => {
    expect(inspect(game().replace("gameOver()", "")).problems[0].kind).toBe("endless");
    expect(inspect(game().replace("addScore(1);", "")).problems[0].kind).toBe("scoreless");
  });
  test("no draw", () => expect(said(game().replace("function draw", "function drawn"))[0]).toContain("no draw()"));
});

describe("what is fine is left alone", () => {
  // Each of these uses names in a way that a careless check would call undefined.
  for (const [what, top, body] of [
    ["names from destructuring", "const [a, { b: c = 2, ...rest }] = [1, { b: 3 }]", "x += a + c + (rest.z ?? 0)"],
    ["a function used above where it's written", "const go = () => later()\nfunction later() { return 1 }", "x += go()"],
    [
      "classes, fields and methods",
      "class Fox { legs = 4; static of(n) { return new Fox(n) } constructor(n) { this.n = n } get size() { return this.n } }",
      "x += Fox.of(2).size",
    ],
    [
      "labels, and names of properties",
      "const o = { sprite: 1, foo: 2 }",
      "outer: for (const k in o) { for (;;) { if (o.foo) break outer } }",
    ],
    ["a caught error, and one that isn't named", "", "try { x.y.z } catch (e) { x = String(e).length } try { x() } catch { x = 0 }"],
    ["var inside a block", "", "if (x) { var v = 1 } x += v || 0"],
    [
      "its own word for something the kit has",
      "let score = 0, time = 0\nconst rect = (a) => a\nfunction burst() { score += rect(1) }",
      "burst(); time += dt",
    ],
    ["words from other kits", "", "x += randInt(1, 3) + random(2); playSound('coin'); drawText('hi', 1, 2)"],
    ["default values that use other parameters", "const f = (a, b = a * 2) => a + b", "x += f(1)"],
  ])
    test(what, () => expect(said(game(body, top))).toEqual([]));
  test("every shipped game", () => {
    expect(house.map((h) => h.id)).toEqual(["frog-choir", "moth-season", "mouse-overboard", "night-post", "rattlepan", "scenic-route"]);
    for (const h of house) expect(h.teaches).toStartWith("It shows ");
  });
});

describe("loops are guarded", () => {
  const run = (body: string) => {
    let turns = 0;
    const guarded = inspect(game(body)).guarded;
    const update = new Function("$loop", "game", "addScore", "gameOver", "circle", "rnd", `${guarded}; return update`)(
      () => {
        if (++turns > 1000) throw new Error("never ends");
      },
      () => {},
      () => {},
      () => {},
      () => {},
      Math.random,
    );
    update(1);
    return turns;
  };
  test("each kind counts its turns, nested and without braces too", () => {
    expect(run("for (let i = 0; i < 3; i++) for (const a of [1, 2]) x += a")).toBe(9);
    expect(run("let i = 0; while (i < 5) i++; do { i-- } while (i > 0); for (const k in { a: 1 }) { x++ }")).toBe(11);
    expect(run("a: for (let i = 0; i < 3; i++) { if (i === 1) continue a; for (;;) break a }")).toBe(2);
  });
  test("one that never ends is stopped", () => {
    expect(() => run("while (true) {}")).toThrow("never ends");
    expect(() => run("for (;;);")).toThrow("never ends");
  });
  test("lines keep their numbers", () =>
    expect(inspect(game("while (x < 1) x++")).guarded.split("\n").length).toBe(inspect(game("while (x < 1) x++")).code.split("\n").length));
});

describe("the page a game becomes", () => {
  const made = (code: string, title = "T") => page({ title, view: "tall", code, kit: KIT });
  test("its one script is the only one its policy lets run", async () => {
    const r = made(game()),
      html = await r.text(),
      policy = r.headers.get("content-security-policy")!;
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts.length).toBe(1);
    expect(policy).toContain(`script-src 'sha256-${new Bun.CryptoHasher("sha256").update(scripts[0]).digest("base64")}';`);
    for (const rule of [
      "default-src 'none'",
      "connect-src 'none'",
      "frame-src 'none'",
      "form-action 'none'",
      "sandbox allow-scripts",
      "require-trusted-types-for 'script'",
    ])
      expect(policy).toContain(rule);
    expect(policy).not.toContain("unsafe");
    expect(policy).not.toContain("allow-same-origin");
  });
  test("a game's text can't end the script or start another", async () => {
    const html = await made(game("text('</script><script>alert(1)</script><!--', 1, 2)"), "</title><script>1</script>").text();
    expect(html.match(/<script/gi)!.length).toBe(1);
    expect(html.match(/<\/script/gi)!.length).toBe(1);
    expect(html).not.toContain("<!--");
  });
  test("the line numbers it reports are the game's own", async () => {
    const html = await made("// first\n" + game()).text(),
      line = Number(html.match(/"line":(\d+)/)![1]);
    expect(html.split("\n")[line]).toBe("// first");
  });
  test("every word in the guide is one the kit has", () => {
    const guide = readFileSync(new URL("../src/kit/kit.md", import.meta.url), "utf8");
    const used = [...guide.matchAll(/(?:^|[^.\w'])([a-zA-Z]+)\(/g)]
      .map((m) => m[1])
      .filter((w) => !["update", "draw", "game", "braces"].includes(w));
    expect(used.length).toBeGreaterThan(30);
    for (const w of new Set(used)) expect(WORDS).toContain(w);
  });
});

test("names and titles lose what could hide or turn text round, and nothing else", () => {
  expect(words("  Mia\n\u202eevil\u200b  ", 16)).toBe("Mia evil");
  expect(words("Zoë 👩‍🚀 東京", 16)).toBe("Zoë 👩‍🚀 東京");
  expect(words("👾".repeat(20), 16)).toBe("👾".repeat(16));
  expect(unwrap("```js\nlet a\n```")).toBe("let a\n");
});
