// Cutting in with a word or two: whatever becomes of it, it never goes by without a sign (room.ts).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { madeUpTime, pass, realTime, room } from "./room.ts";

const { error } = console;
beforeAll(() => { madeUpTime(); console.error = () => {}; });
afterAll(() => { realTime(); console.error = error; });
const LONG = "First you warm the pan, then you melt the butter in it, and then the eggs go in, all of them at once. Keep stirring.";
const SHORT = ["No.", "Shorter.", "In Celsius.", "The other one.", "Why?", "Louder.", "For six.", "Tomorrow.", "Without salt.", "But…", "Hmm?"];
// As long as anyone needs to notice that nothing comes, and to begin again.
const TIME = 1800, at = () => performance.now();

/** Cuts in, so many ms into an answer. What came next of its voice, and after how long; and what the page showed until then. */
async function cutIn(said: (string | number)[], after: number, { model = (_said: string): string => "Right you are.", mode = "open", ...more } = {}) {
  const it = await room({ reply: (said) => (/eggs\?$/.test(said.split("\n\n(")[0]!) ? LONG : model(said)), least: 320, ...more }), hints = new Set<string>(); let state = ""; it.talk.mode(mode);
  await it.say("Jarvis, how do I make eggs?"); await it.speaks(); await it.say(after, ...said); const end = at(), next = () => it.audio.sounds.find(({ at: from, until }) => until > from + 0.001 && from * 1000 > end - 1);
  await it.until(() => { hints.add(it.talk.now.hint); if (!next()) ({ state } = it.talk.now); return next(); }); const { at: from, text } = next()!; expect(await it.quiet(60_000)).toBe(true);
  return { it, hints, state, quiet: from * 1000 - end, answered: !LONG.toLowerCase().includes(it.shared.texts[text].toLowerCase()) };
}

describe("a short word into an answer never goes by without a sign", () => {
  for (const mode of ["open", "name"]) for (const [what, more] of [["heard whole", {}], ["with its voice over the start of it", { takes: true }]] as const) test(`${mode}, ${what}`, async () => {
    for (const model of [undefined, () => "[pass]"]) for (const word of SHORT) for (let after = 300; after < 4500; after += 173) {
      const { hints, quiet, answered } = await cutIn([word], after, { mode, model, ...more }); expect([word, after, Boolean(model), answered || quiet >= TIME || hints.has("name")]).toEqual([word, after, Boolean(model), true]);
    }
  }, 60_000);
});
test("nor does one that the speech server couldn't make out", async () => {
  const it = await room({ reply: () => LONG, least: 320 }); await it.say("How do I make eggs?"); await it.speaks(); it.voice.off = true; await it.say(900, "Shorter."); const end = at(); await it.quiet();
  expect(it.audio.sounds.find(({ at: from, until }) => until > from + 0.001 && from * 1000 > end)!.at * 1000 - end).toBeGreaterThan(TIME); expect(it.log).toEqual([["How do I make eggs?", LONG]]);
});
test("it's answered, if its words came", async () => {
  for (const word of SHORT.slice(0, -2)) for (const after of [400, 1900, 3300]) { const { it, answered } = await cutIn([word], after); expect([word, after, answered, it.log.at(-1)]).toEqual([word, after, true, [word, "Right you are."]]); }
});
test("said again in that quiet, it's heard, and if nobody says anything the answer goes on", async () => {
  const fox = (said: string) => (/shorter, please/i.test(said) ? "The short of it, then." : "[pass]");
  for (const after of [400, 1900]) for (const gap of [700, 1200, 1600]) {
    const lost = await cutIn(["Shorter.", gap, "Make it shorter, please."], after, { takes: true, model: fox }); expect([after, gap, lost.it.log.at(-1)![1]]).toEqual([after, gap, "The short of it, then."]);
    const passed = await cutIn(["Shorter.", gap, "Make it shorter, please."], after, { model: fox }); expect([after, gap, passed.it.log.at(-1)![1]]).toEqual([after, gap, "The short of it, then."]);
  }
  // All the while it looks as if it listens.
  for (const takes of [true, false]) { const { it, hints, state } = await cutIn(["Shorter."], 900, { takes, model: () => "[pass]" }); expect([takes, it.log, hints.has("again"), state]).toEqual([takes, [["Jarvis, how do I make eggs?", LONG]], takes, "hearing"]); }
});
test("how one begins is waited on, and is one thing with what follows", async () => {
  for (const start of ["But…", "Hmm?"]) for (const gap of [500, 1000, 1600]) { const { it } = await cutIn([start, gap, "isn't that too hot?"], 900); expect([start, gap, it.log.at(-1)]).toEqual([start, gap, [`${start} isn't that too hot?`, "Right you are."]]); }
});
