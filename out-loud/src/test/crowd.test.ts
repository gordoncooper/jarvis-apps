// A room with a television on, or with other people in it (room.ts).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chance, madeUpTime, pass, realTime, room, THINGS } from "./room.ts";
import { createAloud } from "../src/server/aloud.ts";

const { error } = console;
beforeAll(() => { madeUpTime(); console.error = () => {}; });
afterAll(() => { realTime(); console.error = error; });
const LONG = "First you warm the pan, then you melt the butter in it, and then the eggs go in, all of them at once. Keep stirring.";
// A model that knows what's meant for it, as far as one can.
const sensible = (said: string) => (/time is it/.test(said) ? "It's ten past nine." : /eggs/.test(said) ? LONG : /recipe/.test(said) ? "Gazpacho. It takes ten minutes." : /butter\?/.test(said) ? "A tablespoon is plenty." : /plan dinner/.test(said) ? (/nuts/.test(said) ? "Roast the chicken, without nuts." : "With walnuts, then.") : /story/.test(said) ? STORY.join(" ") : /^\[Go on/.test(said) ? "And so on, to the end." : /soup/.test(said) ? "I can give you the whole recipe, if you like." : /curtains/.test(said) ? "Do you mean the red one or the blue one?" : /Yes, please|blue one/.test(said) ? "Here it is, then." : /Hello/.test(said) ? "Hello to you." : "[pass]");
// The same, and it says when only part of it was. Whether a real one does is the one thing no test here can show.
const TELLY = /minister|gales|letter was|football/, wise = (said: string) => { const answer = sensible(said); return answer !== "[pass]" && TELLY.test(said) ? `[part] ${answer}` : answer; };
const STORY = ["Once upon a time there was a small fox who lived at the edge of a wood.", "Every night he went down to the river to look at the moon in the water.", "One night the moon wasn't there, and he sat down and waited.", "An owl asked him what he was doing, and he told her.", "Then look up, she said, and there it was."];
const at = () => performance.now(), spoken = (it: any) => it.audio.sounds.filter(({ at: from, until }: any) => until > from + 0.001);

describe("with a television on", () => {
  // [the model, the television on before they ask, the longest it may take]
  for (const [how, model, before, most] of [["one that says so", wise, true, 9000], ["one that says so", wise, false, 9000], ["one that only passes", sensible, true, 17_000], ["one that only passes", sensible, false, 28_000]] as const)
    test(`a question is answered all the same, by ${how}, ${before ? "with it on all along" : "when it's just been turned on"}`, async () => {
      for (const gap of [200, 350, 600, 1200]) {
        const it = await room({ reply: model }); if (before) { it.tv(gap); await pass(30_000); }
        await it.say(it.talk.now.asleep ? "Jarvis, what time is it?" : "What time is it?"); it.tv(gap); const asked = at(); expect([gap, await it.until(() => it.log.some(([, answer]) => answer.endsWith("It's ten past nine.")), 40_000)]).toEqual([gap, true]);
        const first = spoken(it).find(({ at: from }: any) => from * 1000 > asked).at * 1000 - asked; expect([gap, first < most, Math.round(first)]).toEqual([gap, true, expect.any(Number)]);
      }
    });
  test("a film that never pauses holds nothing up for long, either", async () => {
    const over = await room({ reply: sensible }); await over.say("How do I make eggs?"); await over.speaks(); over.tv(150); expect(await over.until(() => over.log[0]?.[1] === LONG, 45_000)).toBe(true);
    const typed = await room({ reply: sensible }); typed.tv(150); await pass(3000); typed.talk.type("How do I make eggs?"); expect(await typed.until(() => typed.log[0]?.[1] === LONG, 45_000)).toBe(true);
    for (const before of [500, 2000, 3000, 6000]) { const asked = await room({ reply: sensible }); asked.tv(150); await pass(before); await asked.say("What time is it?"); expect([before, await asked.until(() => asked.log.some(([, answer]) => answer === "It's ten past nine."), 40_000)]).toEqual([before, true]); }
    const wail = await room({ reply: sensible }); await wail.say("How do I make eggs?"); await wail.speaks(); await wail.say(1000, -30_000); await wail.quiet(); expect(wail.log).toEqual([["How do I make eggs?", LONG]]);
  });
  test("an answer it keeps talking into isn't asked for over and over", async () => {
    for (const [model, most] of [[wise, 5], [sensible, 9]] as const) for (const gap of [700, 1000, 1200, 1400]) { const it = await room({ reply: model }); await it.say("How do I make eggs?"); it.tv(gap); await it.until(() => it.log.some(([, answer]) => answer === LONG), 40_000); expect([gap, it.log.length > 0, it.asked.filter((messages) => /eggs/.test(messages.at(-1)!)).length < most]).toEqual([gap, true, true]); }
  });
  test("nor is it lost while a slow model makes up its mind about the talk", async () => {
    for (const first of [2500, 5000, 8000]) for (const gap of [350, 700, 1200]) { const it = await room({ reply: sensible, pace: { first } }); await it.say("How do I make eggs?"); it.tv(gap); expect([first, gap, await it.until(() => it.log.some(([asked, answer]) => /eggs/.test(asked) && /First you warm.*(?:Keep stirring|to the end)\.$/.test(answer)), 90_000)]).toEqual([first, gap, true]); }
  });
  test("a model that takes eight seconds to begin gets to, before there's more for it to read", async () => {
    for (const gap of [700, 1200]) { const it = await room({ reply: sensible, pace: { first: 8000 } }); await it.say("How do I make eggs?"); it.tv(gap); const from = at(); expect([gap, await it.until(() => it.log.some(([asked, answer]) => /eggs/.test(asked) && /First you warm.*Keep stirring\.$/.test(answer)), 45_000), Math.round(at() - from)]).toEqual([gap, true, expect.any(Number)]); }
  });
  test("\"stop\" is heard over it", async () => {
    let missed = 0; for (const gap of [150, 350, 900]) for (let off = 0; off < 3000; off += 500) { const it = await room({ reply: (said) => (/eggs/.test(said) ? `${LONG} ${LONG}` : "[pass]") }); await it.say("How do I make eggs?"); await it.speaks(); it.tv(gap); await pass(14_000 + off); if (it.talk.now.state !== "speaking") continue; await it.say("Stop."); await pass(4500); if (it.talk.now.state === "speaking") missed++; }
    expect(missed).toBe(0);
  });
  test("a held question and a typed one are answered at once, and whole", async () => {
    for (const how of ["held", "typed"]) for (const gap of [200, 350, 700, 1300]) for (const off of [5000, 6300, 7100]) {
      const it = await room({ reply: wise }); it.tv(gap); await pass(off);
      if (how === "held") { it.talk.press(); await it.say("What time is it?"); it.talk.release(); } else it.talk.type("What time is it?");
      const asked = at(); expect(await it.until(() => it.log.some(([, answer]) => answer === "It's ten past nine."), 9000)).toBe(true);
      expect([how, spoken(it).find(({ at: from }: any) => from * 1000 > asked).at * 1000 - asked < 2000]).toEqual([how, true]);
    }
  });
  test("nor does it push out a question whose answer is slow to come", async () => {
    const it = await room({ reply: sensible, pace: { first: 11_000 } }); it.tv(350); await pass(1500); it.talk.type("What time is it?"); await it.until(() => it.log.some(([, answer]) => answer.endsWith("It's ten past nine.")), 30_000);
    expect(it.log).toEqual([["What time is it?", "Still thinking. Give me a moment. It's ten past nine."]]); expect(it.asked.filter((messages) => /time is it/.test(messages.at(-1)!))).toHaveLength(1);
  });
  test("noise with no words in it doesn't keep it awake, nor have it say sorry each time", async () => {
    for (const ms of [500, 1000, 5000]) { const it = await room({ reply: sensible }); for (let i = 0; i < 70; i++) await it.say(-ms, 700); expect([ms, it.talk.now.asleep]).toEqual([ms, true]); expect(it.talk.log.length).toBeLessThan(2); }
  });
  test("a long answer is interrupted once at most, and said to its end", async () => {
    for (const [model, most] of [[wise, 5], [sensible, 11]] as const) { const it = await room({ reply: model }); await it.say("How do I make eggs?"); await it.speaks(); it.tv(500); expect(await it.until(() => it.log[0]?.[1] === LONG, 40_000)).toBe(true);
    expect(it.asked.length).toBeLessThan(most); }
  });
  test("the model isn't asked at every breath of it", async () => {
    const it = await room({ reply: sensible }); it.tv(350); await it.until(() => it.talk.now.asleep, 90_000); expect(it.asked.length).toBeLessThan(12);
  });
  test("it falls asleep, and leaves the model alone", async () => {
    for (const gap of [200, 350, 900]) { const it = await room({ reply: sensible }); it.tv(gap); expect([gap, await it.until(() => it.talk.now.asleep, 90_000)]).toEqual([gap, true]); const before = it.asked.length; await pass(120_000); expect([gap, it.talk.now.asleep, it.asked.length]).toEqual([gap, true, before]); }
  });
});

describe("a remark to someone else", () => {
  test("only holds up the answer", async () => {
    for (const after of [300, 1500, 3000]) { const it = await room({ reply: sensible }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(after, "Shoes on, please, we're leaving."); await it.quiet(); expect([after, it.log, it.talk.now.asleep]).toEqual([after, [["How do I make eggs?", LONG]], false]); }
  });
  test("holds it up even while the model takes its time to see that", async () => {
    const it = await room({ reply: sensible }); await it.say("How do I make eggs?"); await it.speaks(); it.pace.first = 8000; await it.say(1500, "Shoes on, please, we're leaving."); await it.quiet(60_000); expect(it.audio.sounds.map(({ name }) => name)).toContain("still"); expect(it.log).toEqual([["How do I make eggs?", LONG]]);
  });
  test("nor the question they turn to Jarvis with next, or later in the same answer", async () => {
    for (const first of [150, 600, 1500]) for (const gap of [250, 700, 1500, 3000]) { const it = await room({ reply: sensible, pace: { first } }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(1200, "Shoes on, please.", gap, "How much butter?"); await it.quiet(60_000); expect([first, gap, it.log.at(-1)?.[1]]).toEqual([first, gap, "A tablespoon is plenty."]); }
  });
  test("nor what they've said since, when the news that it wasn't for Jarvis crosses it", async () => {
    for (let first = 200; first < 2200; first += 40) { const it = await room({ reply: sensible, pace: { delay: 60, hear: 700, first } }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(1200, "Shoes on, please.", 230, "How much butter?"); expect([first, await it.quiet(60_000), it.log.at(-1)?.[1]]).toEqual([first, true, "A tablespoon is plenty."]); }
  });
  test("in three parts, on a slow line, never leaves it stuck", async () => {
    for (const delay of [5, 20, 60, 100]) for (let gap = 360; gap < 520; gap += 12) { const it = await room({ reply: sensible, pace: { delay, first: 1300, words: 100 } }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(900, "Shoes on, please.", gap, "And your coat too.", 220, "Come on then, quick."); expect([delay, gap, await it.quiet(60_000)]).toEqual([delay, gap, true]); expect([delay, gap, it.log]).toEqual([delay, gap, [["How do I make eggs?", LONG]]]); }
  });
  test("while the model is still writing, the rest is written after all", async () => {
    for (const words of [6, 12, 25]) {
      let given = 0; const it = await room({ pace: { words, first: 300 }, reply: (said) => { if (/story/.test(said)) return STORY.join(" "); if (!said.startsWith("[Go on")) return "[pass]"; given++; return "And so it went on, to the end."; } });
      await it.say("Tell me a story."); await it.speaks(); await it.say(300, "Shoes on, please."); await it.quiet(90_000); const [[, answer]] = it.log; expect(it.log).toHaveLength(1); expect([words, given, answer.endsWith("And so it went on, to the end.")]).toEqual([words, 1, true]);
    }
  });
  test("doesn't cost them the question after it", async () => {
    for (const after of [300, 700, 1100, 1800, 4000]) { const it = await room({ reply: sensible }); await it.say("My sister said it's too hot to cook.", after, "So what's a good cold recipe?"); await it.speaks(); await it.quiet(); expect([after, it.log.at(-1)?.[1]]).toEqual([after, "Gazpacho. It takes ten minutes."]); }
  });
  test("twice in a row, and it leaves them to it", async () => {
    const it = await room({ reply: sensible }); await it.say("Did you feed the cat?", 1500, "Not yet, no."); await pass(3000); expect(it.talk.now.asleep).toBe(true);
  });
});

test("one person explaining at length is heard to the end", async () => {
  const it = await room({ reply: sensible }); await it.say("Can you help me plan dinner?", 300, "I've got some chicken and some rice.", 300, "My daughter won't eat tomatoes.", 300, "And we need to be out of the house by six.", 300, "Oh, and my mother in law's allergic to nuts."); const done = at(); await it.quiet();
  expect(it.log.at(-1)![1]).toBe("Roast the chicken, without nuts."); expect(spoken(it)[0].at * 1000).toBeGreaterThan(done);
});

describe("over an answer", () => {
  test("a nod of any length lets it go on", async () => {
    for (const nod of ["Oh, right, okay.", "Okay, that makes sense.", "Oh, that's good to know."]) { const it = await room({ reply: sensible }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(1500, nod); await it.quiet(); expect([nod, it.log]).toEqual([nod, [["How do I make eggs?", LONG]]]); expect(it.asked).toHaveLength(1); }
  });
  test("yes to an offer that isn't quite finished is a yes", async () => {
    for (const after of [1500, 2000, 2400]) { const it = await room({ reply: sensible }); await it.say("Can you make soup?"); await it.speaks(); await it.say(after, "Yes, please."); await it.quiet(); expect([after, it.log.at(-1)]).toEqual([after, ["Yes, please.", "Here it is, then."]]); }
  });
  test("choosing with its own words is a choice, not an echo", async () => {
    for (const after of [1200, 1400, 1600, 1800, 2100, 2500]) { const it = await room({ reply: sensible }); await it.say("Shut the curtains."); await it.speaks(); await it.say(after, "The blue one."); await it.quiet(); expect([after, it.log.at(-1), it.talk.now.mode]).toEqual([after, ["The blue one.", "Here it is, then."], "open"]); }
  });
  test("words before any of it was heard belong to the question", async () => {
    const it = await room({ reply: sensible, pace: { first: 5000 } }); await it.say("What time is it?", 3000, "Hello?"); await it.quiet(); expect(it.log).toEqual([["What time is it? Hello?", "It's ten past nine."]]);
  });
});

// Two devices with Jarvis open, side by side: both hear the person, and each hears the other.
test("two in one room both answer, and neither answers the other", async () => {
  const REPLIES = ["It's ten past nine.", "That's right, and it's getting late. Anything else?", LONG, "Not really, but I can look at the machines, if you like."];
  for (let round = 0; round < Number(process.env.ROUNDS ?? 48); round++) {
    const { pick } = chance(round * 7919 + 13), pace = () => ({ delay: pick([3, 30, 80]), hear: pick([80, 200, 500]), first: pick([150, 400, 900]), speak: pick([0.15, 0.45]), stream: pick([0, 0.32]) }); let next = round; const reply = () => REPLIES[next++ % 4];
    const one = await room({ reply, pace: pace() }), two = await room({ reply, pace: pace(), beside: one }), rest = () => one.until(() => [one, two].every(({ talk }) => talk.now.floor === "free" && !talk.said), 20_000);
    if (round % 3 === 1) two.talk.sleep(); if (round % 3 === 2) { one.talk.hello(); await pass(5000); expect([round, two.asked.length]).toEqual([round, 0]); }
    for (const ask of ["What time is it?", "Jarvis, is that late for a Tuesday?"]) {
      const before = one.asked.length + two.asked.length; await one.say(ask, 2500); expect([round, ask, await rest()]).toEqual([round, ask, true]); await pass(9000); expect([round, ask, await rest()]).toEqual([round, ask, true]);
      const asked = one.asked.length + two.asked.length - before; expect([round, ask, asked > 0 && asked < 5, [...one.log, ...two.log].some(([said, answer]) => said.includes(ask) && REPLIES.includes(answer))]).toEqual([round, ask, true, true]);
    }
    expect([round, [one, two].some(({ audio }) => audio.sounds.some(({ name }) => name === "again"))]).toEqual([round, false]);
  }
}, 60_000);
test("what another page said is known again, in figures or with a word misheard, but not what a person says", async () => {
  const aloud = createAloud(), one = {}, two = {}; aloud.add(one, "It's ten past nine, and all five machines are up.", 3);
  for (const heard of ["It's 10 past 9, and all 5 machines are up.", "It's ten past nine and all five machines are off.", "all five machines are up"]) expect([heard, aloud.was(heard, two), aloud.was(heard, one)]).toEqual([heard, true, false]);
  for (const heard of ["What time is it?", "Is it past nine?", "How are the machines?", "It's ten past nine. So when do we have to leave for the station?", ""]) expect([heard, aloud.was(heard, two)]).toEqual([heard, false]);
  aloud.add(one, "Yes.", 0.5); expect(aloud.was("Yes.", two)).toBe(true); await pass(10_000); expect([aloud.was("Yes.", two), aloud.was("all five machines are up", two)]).toEqual([false, true]);
  await pass(25_000); expect(aloud.was("all five machines are up", two)).toBe(false);
  // One whose sound still comes is being said until that's through.
  aloud.add(one, "This one comes slowly, bit by bit.", 1); await pass(25_000); expect(aloud.left(one)).toBeCloseTo(-24, 0); aloud.more(one, 1); expect(aloud.left(one)).toBeCloseTo(1, 1); await pass(25_000); expect(aloud.was("comes slowly, bit by bit", two)).toBe(true); await pass(8000); expect(aloud.was("comes slowly, bit by bit", two)).toBe(false);
  // What it never got to say doesn't put off what it says next.
  aloud.add(one, "This one is long.", 60); aloud.stop(one); aloud.add(one, "Yes, it's late.", 1); expect(aloud.was("Yes, it's late.", two)).toBe(true); await pass(35_000); expect(aloud.was("Yes, it's late.", two)).toBe(false);
  aloud.add(one, "It starts at two thirty, and ends at five forty-five.", 2); expect(aloud.was("It starts at 2:30, and ends at 5:45.", two)).toBe(true);
});

// Two or three people at home, at random, for hours: one of them asks Jarvis something, and in between they talk to each
// other. A question may go astray only right after four remarks in a row, which is when it falls asleep.
test("a family that talks between its questions gets them all answered", async () => {
  const ASKS = [(it: string) => `What's the best ${it} there is?`, (it: string) => `Where do I buy a ${it} these days?`, (it: string) => `How do you mend a broken ${it}?`], REMARKS = ["Shoes on, please, we're leaving.", "Did you feed the cat?", "Not yet, mum, I will later.", "Leave your sister alone.", "Where did I put my keys?", "He said he'd be late tonight."];
  const rounds = Number(process.env.ROUNDS ?? 80); let questions = 0, lost = 0;
  for (let round = 1; round <= rounds; round++) {
    const { random, pick } = chance(round * 7919 + 13);
    const reply = (said: string) => { if (said.startsWith("[Go on")) return "And that's all."; const all = said.replace(/^\[.*?\] /, "").split(/(?<=[.?!])\s+/), mine = all.filter((each) => /best \w+ there is|buy a \w+ these|mend a broken/.test(each)); return !mine.length ? "[pass]" : (mine.length < all.length ? "[part] " : "") + pick(["Yes.", "That one's easy, and it won't take long.", "First you do the one, then you do the other, and after that it's only a matter of waiting."]); };
    const it = await room({ reply, chosen: { doze: 600_000 }, pace: { hear: pick([80, 200, 400]), first: pick([150, 400, 900]), speak: pick([0.15, 0.45]), stream: pick([0, 0.32]), delay: pick([3, 30, 100]) } }); const asked: string[] = [];
    for (let turn = 0; turn < 10; turn++) {
      if (random() < 0.55) { asked.push(THINGS[asked.length]); const ask = pick(ASKS)(asked.at(-1)!); await it.say(it.talk.now.asleep ? `Jarvis, ${ask}` : ask); } else await it.say(pick(REMARKS));
      if (random() < 0.5) { await it.quiet(30_000); await pass(pick([300, 1000, 2500])); } else await pass(pick([260, 400, 600, 900, 1500, 2500]));
    }
    await it.quiet(120_000); await pass(4000); await it.quiet(120_000);
    const answered = it.log.filter(([, answer]) => answer).map(([said]) => said).join(" "); questions += asked.length; lost += asked.filter((each) => !answered.includes(each)).length;
  }
  expect(lost).toBeLessThanOrEqual(Math.ceil(questions / 250));
}, 60_000);
