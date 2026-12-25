// What's said and what's heard: written answers into spoken words, answers into pieces, and speech into turns.
import { describe, expect, test } from "bun:test";
import { called, understand } from "../src/server/heard.ts";
import { createPieces } from "../src/server/pieces.ts";
import { plain, say } from "../src/server/say.ts";
import { isEcho } from "../src/page/talk.js";

test.each([
  ["It's 22:08.", "It's ten oh eight."],
  ["It's 10:08 pm.", "It's ten oh eight."],
  ["It's 9:00.", "It's nine o'clock."],
  ["Your train is at 14:30, or 5:45 pm.", "Your train is at half past two, or quarter to six in the afternoon."],
  ["At 9 a.m. The shop opens at 7:50.", "At nine in the morning. The shop opens at ten to eight."],
  ["Node node3 is at 61% and 71.5%.", "Node node three is at sixty-one percent and seventy-one and a half percent."],
  ["That's 11.52, about 11½.", "That's eleven point five two, about eleven and a half."],
  ["1,204 of them, 3.5 GB of 16GB.", "one thousand two hundred and four of them, three and a half gigabytes of sixteen gigabytes."],
  ["On 24 December 2026, or Dec 25th.", "On the twenty-fourth of December twenty twenty-six, or December the twenty-fifth."],
  ["$3.50, £1 or €1,200.", "three dollars fifty, one pound or one thousand two hundred euros."],
  ["-4°C, then 20-25 min at 180°C.", "minus four degrees, then twenty to twenty-five minutes at one hundred and eighty degrees."],
  ["1/2 a cup, 3/5 are up, the 3rd.", "half a cup, three out of five are up, the third."],
  ["5 x 3 = 15", "five times three is fifteen"],
  ["- **First** thing\n- Second `thing`\n", "First thing. Second thing"],
  ["## Lights\nSee [the guide](https://a.b/c).", "Lights. See the guide."],
  ["Go to https://www.example.com/a?b=1 😀", "Go to example dot com"],
  ["e.g. the hall — not the kitchen (upstairs).", "for example the hall, not the kitchen, upstairs."],
  ["Version v0.14.0 on 10.0.0.12.", "Version zero point fourteen point zero on one zero dot zero dot zero dot one two."],
  ["Call 020 7946 0123.", "Call oh two oh, seven nine four six, oh one two three."],
])("%p is said %p", (written, spoken) => { expect(say(written)).toBe(spoken); });

test("nothing a voice would trip on is left of any answer", () => {
  for (const text of ["**All** `5` up: 3/5, #1 & 100%\n\n| a | b |\n|---|---|\n| 1 | 2 |", "```js\nlet x = 1;\n```\nDone.", "~10 µs… or 1e6 {x} <b>y</b> C:\\dir\\file_name.txt", "٣ and 12345678901234567890"]) {
    expect(say(text)).not.toMatch(/[*`#|<>{}[\]\\/_~^=\d]|\s{2}/);
  }
});
test("a reader sees no marks either, but keeps the figures", () => { expect(plain("- **All** up\n- `node3` at 61%")).toBe("All up. node3 at 61%"); });

describe("pieces", () => {
  const cut = (text: string, size = 3) => { const out: string[] = []; const pieces = createPieces((piece) => out.push(piece)); for (let i = 0; i < text.length; i += size) pieces.push(text.slice(i, i + size)); pieces.end(); return out; };
  test.each([
    ["About six minutes, from when it boils. Then cold water.", ["About six minutes,", "from when it boils.", "Then cold water."]],
    ["Yes. It's 3.5 GB, on Dr. Hart's machine.", ["Yes.", "It's 3.5 GB, on Dr. Hart's machine."]],
    ["It's 1,204.", ["It's 1,204."]],
    ["Well, that depends on the size of the egg.", ["Well, that depends", "on the size of the egg."]],
    ["I would start with the biggest pan you have in the house", ["I would start", "with the biggest pan you have in the house"]],
    ["1. Boil it\n2. Cool it", ["1. Boil it", "2. Cool it"]],
    ["", []], ["…", []],
  ])("%p", (text, pieces) => { expect(cut(text)).toEqual(pieces); expect(cut(text, 1)).toEqual(pieces); expect(cut(text, 1000)).toEqual(pieces); });
  test("a long sentence is cut where it breathes, and no word is lost", () => {
    const text = "The north line runs again after two days of storms, the harbour opens in the morning, the school stays shut until the roof is mended and the ferry, which was tied up all week, goes back to its usual times on Monday.";
    const pieces = cut(text);
    expect(pieces.join(" ")).toBe(text);
    for (const piece of pieces) expect(piece.length).toBeLessThan(190);
  });
});

describe("hearing", () => {
  const kind = (text: string, how = {}) => understand(text, how).kind;
  test.each(["Mm-hmm.", "MMHMS.", "Mhm", "Uh-huh.", "Yeah.", "Okay.", "Right, right.", "Oh, nice.", "Really?", "I see."])("%p over Jarvis is a nod", (text) => { expect(kind(text, { over: true })).toBe("nod"); });
  test.each(["No.", "What?", "Yes, but which one?", "Okay, and the other one?", "Not that one."])("%p over Jarvis is a turn", (text) => { expect(kind(text, { over: true })).toBe("words"); });
  test("\"yeah\" is an answer when it was asked something", () => { expect(kind("Yeah.")).toBe("nod"); expect(kind("Yeah.", { asked: true })).toBe("words"); });
  test.each(["Stop.", "Jarvis, stop!", "Okay, that's enough.", "Never mind.", "Wait."])("%p is only a stop", (text) => { expect(kind(text)).toBe("hush"); });
  test.each(["", "Um.", "Uh, um", "..."])("%p is nothing", (text) => { expect(kind(text)).toBe("nothing"); });
  test.each([["How are the machines", 1000], ["What's the capital of", 1400], ["I was thinking, um", 1800], ["Tell me about the", 1400]])("%p isn't finished", (text, least) => {
    const heard = understand(text); expect(heard.finished && heard.wait >= least).toBe(false); expect(heard.wait).toBeGreaterThanOrEqual(Math.min(least, 800));
  });
  test.each(["What time is it?", "Turn it off.", "Who's it for?"])("%p is", (text) => { expect(understand(text)).toMatchObject({ kind: "words", finished: true }); expect(understand(text).wait).toBeLessThan(600); });
  test("it knows when it's called", () => {
    for (const text of ["Jarvis?", "Hey Jarvis, what time is it?", "Okay, Jervis, lights", "What time is it, Jarvis?", "Travis, are you there?"]) expect(called(text)).toBe(true);
    for (const text of ["I told Jarvis about it yesterday", "Travis is coming over", "and then he went home", "Ask Travis"]) expect(called(text)).toBe(false);
    expect(understand("Good evening. Here are the headlines.", { asleep: true }).kind).toBe("nothing");
    expect(understand("Jarvis?", { asleep: true })).toMatchObject({ kind: "words", reply: "yes" });
  });
  test("thanks, goodbye and its name need no model", () => {
    expect(understand("Thanks, Jarvis.")).toMatchObject({ reply: "anytime", bye: false });
    expect(understand("Thanks, that's all.")).toMatchObject({ reply: "anytime", bye: true });
    expect(understand("Good night, Jarvis.")).toMatchObject({ reply: "night", bye: true });
    expect(understand("Thanks, and what about tomorrow?").reply).toBeNull();
  });
  test("it knows its own words when they come back", () => {
    const said = { parts: [{ text: "About six minutes,", done: 1 }, { text: "from when the water's properly boiling.", done: 0.5 }, { text: "Then cold water.", done: 0 }] };
    expect(isEcho("six minutes from when the water is", said)).toBe(true);
    expect(isEcho("no, how many minutes for two", said)).toBe(false); expect(isEcho("minutes", said)).toBe(false); expect(isEcho("then cold water", said)).toBe(false);
  });
});
