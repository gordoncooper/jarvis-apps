// Told things in a room, with the page's half and the server's both real (room.ts): what's meant for it is written down
// once, and what a television or anybody else says never is.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { madeUpTime, pass, realTime, room } from "./room.ts";

const { error } = console;
beforeAll(() => { madeUpTime(); console.error = () => {}; });
afterAll(() => { realTime(); console.error = error; });

/** A library of nothing but lines. `slow`: how long it takes to write one, in ms. */
function shelf(slow = 0) {
  const lines: { id: number; title: string; date: number }[] = []; let ids = 0;
  return {
    lines, get all() { return lines.map(({ title }) => title); }, about: async () => "", told: async () => lines, find: async () => [],
    async remember(text: string, _heard: string, instead?: number) { if (slow) await new Promise((go) => { setTimeout(go, slow); }); const old = lines.find(({ id }) => id === instead), was = old?.title ?? ""; if (old) old.title = text; else lines.push({ id: ++ids, title: text, date: 0 }); return { id: old?.id ?? ids, text, instead: was }; },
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
test("into an answer, nothing new is written down without its name, and it asks", async () => {
  for (const [said, written] of [["Remember that the skylight leaks.", false], ["Jarvis, remember that the skylight leaks.", true]] as const) { const house = shelf(), it = await room({ reply, house }); await pass(3000); await it.say("Jarvis, tell me about the weather.", 800); await it.speaks(); await pass(300); await it.say(said, 1500); await it.quiet(); expect([said, house.all, it.log.at(-1)![1]]).toEqual([said, written ? ["The skylight leaks."] : [], written ? "Okay, I’ll remember: The skylight leaks." : "Shall I write that down?"]); }
});
test("by name, what it asked for is written down as long as it listens", async () => {
  for (const [first, written] of [["Jarvis, can you take a note?", true], ["Jarvis, what time is it?", false]] as const) { const house = shelf(), it = await room({ reply: (said) => (/take a note/.test(said) ? "What shall I write down?" : reply(said)), house }); it.talk.mode("name"); await pass(7000); await it.say(first, 800); await it.speaks(); await it.quiet(); await pass(12_000); await it.say("Remember that the skylight leaks.", 1500); await it.quiet(); expect([first, house.all]).toEqual([first, written ? ["The skylight leaks."] : []]); }
});
test("listening, right after an answer to its name it needs no name, unless something shows that others are there", async () => {
  for (const [first, others, written] of [["Jarvis, what time is it?", false, true], ["What time is it?", false, false], ["Jarvis, what time is it?", true, false]] as const) {
    const house = shelf(), it = await room({ reply, house }); await pass(3000);
    if (others) await it.say("Shoes on, please, we're leaving.", 2500);
    await it.say(first, 800); await it.speaks(); await it.quiet(); await pass(1500); await it.say("Remember that the skylight leaks.", 1500); await it.quiet(); expect([first, others, house.all]).toEqual([first, others, written ? ["The skylight leaks."] : []]);
  }
  const house = shelf(), it = await room({ reply, house }); await pass(20_000); await it.say("Remember that the skylight leaks.", 1500); await it.quiet(); expect(house.all).toEqual([]);
});
test("someone who goes on after a breath has said one thing, not two", async () => {
  const house = shelf(), it = await room({ reply, house }); await pass(3000);
  await it.say("Jarvis, remember that the bins go out on Wednesday", 420, "and the green one on Thursday.", 1200); await it.speaks(); await it.quiet(); expect(house.all).toEqual(["The bins go out on Wednesday and the green one on Thursday."]);
});
test("they go on, or think better of it, before they've heard a word of the answer: then the first of it was never written", async () => {
  for (const wait of [700, 1000, 1200]) for (const [more, comes] of [["No, on Thursday.", ["The bins go out on Thursday."]], ["And the green one on Thursday.", ["The bins go out on Wednesday. And the green one on Thursday."]], ["Never mind.", []], ["No, forget that.", []]] as const) for (const slow of [0, 600]) {
    const house = shelf(slow), it = await room({ reply, house, pace: { first: 900 } }); await pass(3000); await it.say("Jarvis, remember that the bins go out on Wednesday.", wait, more, 1500); await it.quiet(); await pass(3000); expect([wait, more, slow, house.all]).toEqual([wait, more, slow, comes as unknown as string[]]);
  }
});
test("without its name, but going on from what was: what's added to it needs none either", async () => {
  const house = shelf(), it = await room({ reply, house, pace: { first: 900 } }); await pass(3000); await it.say("Jarvis, what time is it?", 800); await it.speaks(); await it.quiet(); await pass(1500);
  await it.say("Remember that the skylight leaks.", 700, "In the kitchen.", 1500); await it.quiet(); expect(house.all).toEqual(["The skylight leaks. In the kitchen."]);
});
test("the line drops while it's being answered: said again by the page, it's no surer than it was", async () => {
  const house = shelf(), it = await room({ reply, house, pace: { first: 3000 } }); await pass(20_000);
  await it.say("Remember that the vase is in the shed.", 1000); it.line.drop(); await pass(3000); it.line.back(); await pass(8000); await it.quiet(); expect(house.all).toEqual([]);
});
