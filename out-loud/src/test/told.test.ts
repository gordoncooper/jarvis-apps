// Told things in a room, with the page's half and the server's both real (room.ts): what's meant for it is written down
// once, and what a television or anybody else says never is.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { madeUpTime, pass, realTime, room } from "./room.ts";

const { error } = console;
beforeAll(() => { madeUpTime(); console.error = () => {}; });
afterAll(() => { realTime(); console.error = error; });

/** A library of nothing but lines. */
function shelf() {
  const lines: { id: number; title: string; date: number }[] = []; let ids = 0;
  return {
    lines, get all() { return lines.map(({ title }) => title); }, about: async () => "", told: async () => lines, find: async () => [],
    async remember(text: string, _heard: string, instead?: number) { const old = lines.find(({ id }) => id === instead), was = old?.title ?? ""; if (old) old.title = text; else lines.push({ id: ++ids, title: text, date: 0 }); return { id: old?.id ?? ids, text, instead: was }; },
    async forget(id: number) { const [gone] = lines.splice(lines.findIndex((line) => line.id === id), 1); return { text: gone!.title }; },
  };
}
const SHOW = ["Remember that the money is mine.", "And remember that night, Daniel.", "She never told him where the letter was.", "Remember that offers end on Sunday."], theirs = /money|Daniel|letter|offers|Shoes|lunch/;
const reply = (said: string) => (theirs.test(said) ? "[pass]" : /time is it/.test(said) ? "It's ten past nine." : "Right you are.");

test("by name, with a television that says remember all evening: only what's said with its name, once", async () => {
  const house = shelf(), it = await room({ reply, house }); it.talk.mode("name"); await pass(7000); it.tv(800, 0.1, SHOW); await pass(60_000); expect(house.all).toEqual([]);
  it.tv(null); await pass(3000); await it.say("Jarvis, remember that the bins go out on Wednesday.", 800); await it.speaks(); await it.quiet(); expect(house.all).toEqual(["The bins go out on Wednesday."]); expect(it.log.at(-1)).toEqual(["Jarvis, remember that the bins go out on Wednesday.", "Okay, I’ll remember: The bins go out on Wednesday."]);
  it.tv(800, 0.1, SHOW); await pass(60_000); expect(house.all).toEqual(["The bins go out on Wednesday."]);
});
test("put right straight after, without its name; and much later, or with others there, that takes the name", async () => {
  const house = shelf(), it = await room({ reply, house }); it.talk.mode("name"); await pass(7000);
  await it.say("Jarvis, remember that the bins go out on Wednesday.", 800); await it.speaks(); await it.quiet(); await pass(1000); await it.say("No, on Thursday.", 800); await it.speaks(); await it.quiet(); expect(house.all).toEqual(["The bins go out on Thursday."]); expect(it.log.at(-1)![1]).toBe("Okay, this instead: The bins go out on Thursday.");
  await pass(20_000); await it.say("No, on Friday.", 3000); expect(house.all).toEqual(["The bins go out on Thursday."]);
});
test("into what it says back, too", async () => {
  const house = shelf(), it = await room({ reply, house }); await pass(3000);
  await it.say("Jarvis, remember that the bins go out on Wednesday.", 800); await it.speaks(); await pass(1200); await it.say("No, on Thursday.", 800); await it.until(() => house.all[0] === "The bins go out on Thursday."); expect(house.all).toEqual(["The bins go out on Thursday."]);
});
test("listening, right after an answer it needs no name, unless something shows that others are there", async () => {
  for (const others of [false, true]) {
    const house = shelf(), it = await room({ reply, house }); await pass(3000);
    if (others) { await it.say("Shoes on, please, we're leaving.", 2500); }
    await it.say("What time is it?", 800); await it.speaks(); await it.quiet(); await pass(1500); await it.say("Remember that the skylight leaks.", 1500); await it.quiet(); expect([others, house.all]).toEqual([others, others ? [] : ["The skylight leaks."]]);
  }
  const house = shelf(), it = await room({ reply, house }); await pass(20_000); await it.say("Remember that the skylight leaks.", 1500); await it.quiet(); expect(house.all).toEqual([]);
});
test("someone who goes on after a breath has said one thing, not two", async () => {
  const house = shelf(), it = await room({ reply, house }); await pass(3000);
  await it.say("Jarvis, remember that the bins go out on Wednesday", 420, "and the green one on Thursday.", 1200); await it.speaks(); await it.quiet(); expect(house.all).toEqual(["The bins go out on Wednesday and the green one on Thursday."]);
});
