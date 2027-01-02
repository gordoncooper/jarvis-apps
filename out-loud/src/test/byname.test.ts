// By name: a wall in a busy room, where Jarvis answers only when it's called, and right after it has answered (room.ts).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chance, madeUpTime, pass, realTime, room, THINGS } from "./room.ts";

const { error } = console;
beforeAll(() => { madeUpTime(); console.error = () => {}; });
afterAll(() => { realTime(); console.error = error; });
const LONG = "First you warm the pan, then you melt the butter in it, and then the eggs go in, all of them at once. Keep stirring.";
const MINE = /time is it|eggs|for hard|Tokyo|chicken|butter/, THEIRS = /Shoes|cat\?|Not yet|salt|late tonight|scissors|minister|gales|letter|football/;
const reply = (said: string) => (/Tokyo/.test(said) ? "Ten to six." : /time is it/.test(said) ? "It's ten past nine." : /for hard/.test(said) ? "Ten minutes." : /eggs/.test(said) ? LONG : /big one/.test(said) ? "Two hours." : /chicken/.test(said) ? "An hour and a half." : "Right you are.");
// One that knows what's meant for it, as far as one can; and one that can't, but does notice that others are talking.
const wise = (said: string) => (!MINE.test(said) ? "[pass]" : THEIRS.test(said) ? `[part] ${reply(said)}` : reply(said)), eager = (said: string) => (THEIRS.test(said) ? `[part] ${reply(said)}` : reply(said));
const FAMILY = ["Shoes on, please, we're leaving.", "Did you feed the cat?", "Not yet, no.", "Can you pass me the salt?", "He said he'd be late tonight.", "Where did you put the scissors?"];

const waiting = async (more = {}) => { const it = await room({ reply: wise, ...more }); it.talk.mode("name"); await pass(7000); expect(it.talk.now.state).toBe("asleep"); return it; };
const answers = (it: any) => it.log.map(([, answer]: string[]) => answer);

test("what people say to each other costs the model nothing, however long they talk", async () => {
  for (const model of [wise, eager]) { const it = await waiting({ reply: model }); for (let n = 0; n < 40; n++) await it.say(FAMILY[n % FAMILY.length], 300 + (n % 5) * 400); it.tv(250); await pass(60_000); expect(it.asked).toEqual([]); expect(it.audio.sounds).toEqual([]); expect(it.talk.now.asleep).toBe(true); }
});
describe("its name", () => {
  test("and the question in one breath, wherever the name is, and whatever was said before it", async () => {
    for (const [before, said] of [["", "Jarvis, what time is it?"], ["", "What time is it, Jarvis?"], ["", "Hey Jarvis, what time is it?"], ["Shoes on, please, we're leaving.", "Jarvis, what time is it?"], ["Did you feed the cat? Not yet, no.", "Jarvis, what time is it?"]]) for (const gap of [100, 250, 500, 900]) {
      const it = await waiting(); await it.say(...(before ? [before, gap] : []), said); await it.speaks(); await it.quiet(); expect([before, said, gap, answers(it)]).toEqual([before, said, gap, ["It's ten past nine."]]); expect(it.log[0][0]).toContain(said);
    }
  });
  test("alone gets a yes, and what comes next needs no name, even with a television on", async () => {
    for (const gap of [150, 400, 800, 1500, 4000]) for (const tv of [false, true]) { const it = await waiting({ reply: eager }); await it.say("Jarvis?", gap); if (tv) it.tv(300); await it.say("What time is it?"); expect([gap, tv, await it.until(() => answers(it).at(-1)?.endsWith("It's ten past nine."), 15_000)]).toEqual([gap, tv, true]); }
  });
  test("and a question with a pause in it is still one question", async () => {
    for (const gap of [250, 500, 700]) { const it = await waiting({ pace: { first: 600 } }); await it.say("Jarvis, how long do I roast a chicken?", gap, "It's a big one."); await it.quiet(); expect([gap, answers(it).at(-1)]).toEqual([gap, "Two hours."]); }
  });
  test("still counts when somebody else speaks before the answer does", async () => {
    for (const gap of [250, 500, 700]) { const it = await waiting({ pace: { first: 900 } }); await it.say("Jarvis, how long do I roast a chicken?", gap, "Shoes on, please, we're leaving."); expect([gap, await it.until(() => answers(it).at(-1)?.endsWith("An hour and a half."), 9000)]).toEqual([gap, true]); }
  });
  test("is heard under a television that never pauses", async () => {
    for (const gap of [150, 400, 1200]) { const it = await waiting(); it.tv(gap); await pass(20_000); expect(it.asked).toEqual([]); await it.say("Jarvis, what time is it?"); expect([gap, await it.until(() => answers(it).at(-1)?.endsWith("It's ten past nine."), 12_000)]).toEqual([gap, true]); await it.until(() => it.talk.now.asleep, 15_000); const count = it.asked.length; await pass(60_000); expect([gap, it.asked.length, it.talk.now.asleep]).toEqual([gap, count, true]); }
  });
});
describe("right after its answer", () => {
  test("a follow-up needs no name, and nor does one to that; later it does", async () => {
    for (const gap of [200, 1500, 4000]) { const it = await waiting(); await it.say("Jarvis, how do I make eggs?"); await it.speaks(); await it.quiet(); await it.say(gap, "And for hard?"); await it.speaks(); await it.quiet(); await it.say(gap, "What time is it?"); await it.speaks(); await it.quiet(); expect([gap, answers(it)]).toEqual([gap, [LONG, "Ten minutes.", "It's ten past nine."]]); }
    const late = await waiting(); await late.say("Jarvis, what time is it?"); await late.speaks(); await late.quiet(); await late.say(7000, "And over there in Tokyo?"); await pass(5000); expect(answers(late)).toEqual(["It's ten past nine."]); expect(late.asked).toHaveLength(1);
  });
  test("it listens for longer when it has just asked something, and then no longer either", async () => {
    const asks = (said: string) => (/eggs/.test(said) ? "For how many?" : reply(said));
    for (const gap of [7000, 10_500]) { const it = await waiting({ reply: asks }); await it.say("Jarvis, how do I make eggs?"); await it.speaks(); await it.quiet(); await it.say(gap, "Tell me the time in Tokyo."); await it.speaks(); await it.quiet(); expect([gap, answers(it)]).toEqual([gap, ["For how many?", "Ten to six."]]); await pass(7000); expect(it.talk.now.asleep).toBe(true); }
    const late = await waiting({ reply: asks }); await late.say("Jarvis, how do I make eggs?"); await late.speaks(); await late.quiet(); await pass(13_000); expect(late.talk.now.asleep).toBe(true); late.talk.wake(); await pass(7000); expect(late.talk.now.asleep).toBe(true);
  });
  test("how long that is, is chosen, and holds at once", async () => {
    for (const [asked, later, listens] of [[6000, 6000, false], [12_000, 30_000, true], [30_000, 30_000, true], [30_000, 6000, false]] as const) {
      const it = await waiting({ reply: (said: string) => (/eggs/.test(said) ? "For how many?" : reply(said)), chosen: { asked } }); await it.say("Jarvis, how do I make eggs?"); await it.speaks(); await it.quiet(); await pass(4000); it.chosen.asked = later; await it.say(listens ? 20_000 : 4000, "Tell me the time in Tokyo."); await pass(4000); expect([asked, later, answers(it).at(-1)]).toEqual([asked, later, listens ? "Ten to six." : "For how many?"]);
    }
  });
  test("other people talking are asked about once, not answered, and don't keep it up", async () => {
    for (const model of [wise, eager]) for (const gap of [100, 600, 2000, 5000]) for (const between of [250, 700, 1500]) {
      const it = await waiting({ reply: model }); await it.say("Jarvis, what time is it?"); await it.speaks(); await it.quiet(); const spoken = it.audio.sounds.length;
      await it.say(gap, ...FAMILY.flatMap((each) => [each, between])); expect([model.name, gap, between, answers(it), it.audio.sounds.length - spoken, it.talk.now.asleep]).toEqual([model.name, gap, between, ["It's ten past nine."], 0, true]);
      expect([gap, between, it.asked.length <= 3]).toEqual([gap, between, true]);
      await it.say("Jarvis, what time is it in Tokyo?"); await it.speaks(); await it.quiet(); expect([gap, between, answers(it).at(-1)]).toEqual([gap, between, "Ten to six."]);
    }
  });
  test("a noise is nothing to be sorry for", async () => {
    const it = await waiting(); await it.say("Jarvis, what time is it?"); await it.speaks(); await it.quiet(); await it.say(500, -1500, 2000); expect(it.audio.sounds.map(({ name }) => name)).not.toContain("again");
  });
  test("a question by name on the heels of their talk isn't lost", async () => {
    for (const model of [wise, eager]) for (const first of [150, 400, 900]) for (const gap of [100, 220, 300, 450, 700, 1000]) {
      const it = await waiting({ reply: model, pace: { first } }); await it.say("Jarvis, what time is it?"); await it.speaks(); await it.quiet(); await it.say(500, "Shoes on, please, we're leaving.", gap, "Jarvis, how long do I roast a chicken?");
      expect([model.name, first, gap, await it.until(() => answers(it).at(-1)?.endsWith("An hour and a half."), 12_000)]).toEqual([model.name, first, gap, true]);
    }
  });
});
describe("while it speaks", () => {
  test("others don't stop it, and cost the model nothing", async () => {
    const it = await waiting(); await it.say("Jarvis, how do I make eggs?"); await it.speaks(); const { length } = it.asked; await it.say(400, "Shoes on, please, we're leaving.", 300, "Did you feed the cat?"); expect(it.talk.now.state).toBe("speaking"); await it.quiet(); expect(answers(it)).toEqual([LONG]); expect(it.asked.length).toBe(length);
  });
  test("the page says what it takes, for a moment, and now and then while it goes on", async () => {
    const it = await waiting({ reply: (said: string) => (/eggs/.test(said) ? Array.from({ length: 6 }, () => LONG).join(" ") : reply(said)) }), shown: string[] = []; await it.say("Jarvis, how do I make eggs?"); await it.speaks(); setInterval(() => shown.push(it.talk.now.hint), 100);
    await it.say(400, "And for hard?", 600, "And for hard?"); await pass(25_000); expect(new Set(shown)).toEqual(new Set(["", "name"])); expect(shown.filter(Boolean).length).toBeWithin(38, 42); await pass(8000); await it.say("And for hard?"); await pass(5000); expect(shown.filter(Boolean).length).toBeWithin(76, 84); expect(it.asked).toHaveLength(1);
  });
  test("\"stop\" does, and so does its name", async () => {
    const stop = await waiting(); await stop.say("Jarvis, how do I make eggs?"); await stop.speaks(); await stop.say(900, "Stop.", 700); expect(stop.talk.now.floor).toBe("free"); expect(answers(stop)[0]).toEndWith("—");
    const called = await waiting(); await called.say("Jarvis, how do I make eggs?"); await called.speaks(); await called.say(900, "Jarvis, what time is it?"); await called.until(() => answers(called).length > 1 && called.talk.now.floor === "free"); expect(answers(called)).toEqual([expect.stringMatching(/—$/), "It's ten past nine."]);
  });
});
test("a touch does as its name does, also if somebody else speaks first", async () => {
  for (const tv of [false, true]) { const it = await waiting(); await it.say("Jarvis, how long do I roast a chicken?"); await it.speaks(); await it.quiet(); await pass(7000); it.talk.wake(); await pass(1000); if (tv) it.tv(300); await it.say("What time is it?"); expect([tv, await it.until(() => answers(it).at(-1)?.endsWith("It's ten past nine."), 12_000)]).toEqual([tv, true]); }
  const other = await waiting(); other.talk.wake(); await other.say(500, "Did you feed the cat?", 1800, "What time is it?"); await other.speaks(); await other.quiet(); expect(answers(other)).toEqual(["It's ten past nine."]);
  const nobody = await waiting(); nobody.talk.wake(); await pass(7000); expect(nobody.talk.now.asleep).toBe(true);
});

// An evening of a family talking and somebody asking now and then: each question that has its name in it is answered, and
// what they say to each other never is.
test("an evening in a busy room", async () => {
  const { random, pick } = chance(5);
  for (let round = 0; round < Number(process.env.ROUNDS ?? 25); round++) {
    const about = (said: string) => { const thing = THINGS.findLast((each) => said.includes(each)); return !thing ? (round % 2 ? "[pass]" : "[part] How nice.") : `${THEIRS.test(said) ? "[part] " : ""}It's about the ${thing}.`; };
    const it = await waiting({ reply: about, pace: { hear: pick([80, 200, 400]), first: pick([150, 400, 900]), speak: pick([0.15, 0.45]), delay: pick([3, 30, 100]) } }); let asked = 0;
    for (let n = 0; n < 30; n++) { if (random() < 0.3) { const thing = THINGS[asked++]; await it.say(pick([`Jarvis, tell me about the ${thing}.`, `Tell me about the ${thing}, Jarvis?`])); expect([round, n, thing, await it.until(() => answers(it).some((each: string) => each.includes(`about the ${thing}`)), 20_000)]).toEqual([round, n, thing, true]); } else await it.say(pick(FAMILY)); await pass(pick([200, 500, 900, 2500, 8000])); }
    await it.quiet(); await pass(8000); expect([round, answers(it).filter((each: string) => /nice/.test(each)), it.talk.now.asleep]).toEqual([round, [], true]); expect(it.asked.length).toBeLessThan(asked * 5 + 1);
  }
}, 120_000);
