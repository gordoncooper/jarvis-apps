// Whole conversations, the page's side and the server's together (room.ts).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { madeUpTime, pass, realTime, room } from "./room.ts";

const { error } = console;
beforeAll(() => { madeUpTime(); console.error = () => {}; });
afterAll(() => { realTime(); console.error = error; });
const LONG = "First you warm the pan, then you melt the butter in it, and then the eggs go in, all of them at once. Keep stirring.";

test("a turn is answered, once, and nothing is left behind", async () => {
  const it = await room(); await it.say("What time is it?"); expect(await it.speaks()).toBe(true); expect(await it.quiet()).toBe(true);
  expect(it.log).toEqual([["What time is it?", expect.stringMatching(/^Right you are\..*I'll try\.$/)]]); expect(it.asked).toHaveLength(1);
});
test("an answer plays without gaps or overlaps, with a voice of any speed it can keep up with", async () => {
  for (const speak of [0.1, 0.35, 0.6]) {
    const it = await room({ reply: () => LONG, pace: { speak } }); await it.say("How do I make eggs?"); await it.quiet();
    const { sounds } = it.audio; expect(sounds.length).toBeGreaterThan(2);
    for (let i = 1; i < sounds.length; i++) { const gap = sounds[i].at - sounds[i - 1].until; expect(gap).toBeGreaterThan(0); expect([speak, gap < 0.45]).toEqual([speak, true]); }
  }
});

describe("whoever cuts in, whenever", () => {
  test("is heard whole, and both sides remember the same", async () => {
    for (let after = 0; after < 6000; after += 170) {
      const it = await room({ reply: (said) => (said.includes("toast") ? "Off it goes." : LONG) });
      await it.say("How do I make eggs?", 200 + after, "No, tell me about toast."); expect(await it.quiet()).toBe(true);
      const last = it.log.at(-1)!; expect([after, last[0].endsWith("No, tell me about toast.")]).toEqual([after, true]); expect(last[1]).toBe("Off it goes.");
      if (it.log.length === 2 && it.asked.at(-1)!.length === 4) expect(it.asked.at(-1)!.at(-2)).toBe(it.log[0][1]);
    }
  });
  test("a nod or a cough changes nothing", async () => {
    for (const noise of ["Mm-hmm.", "Okay, cool.", "Ah, I see.", -180, -420]) for (const after of [100, 900, 2300]) {
      const it = await room({ reply: () => LONG }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(after, noise); expect(await it.quiet()).toBe(true);
      expect([noise, after, it.log]).toEqual([noise, after, [["How do I make eggs?", LONG]]]); expect(it.asked).toHaveLength(1);
    }
  });
  test("a nod counts as one even when the answer will end in a question", async () => {
    const it = await room({ reply: () => "You could roast some carrots with a little honey on them. Do you want the recipe?" }); await it.say("What goes with chicken?"); await it.speaks(); await it.say(400, "Mm-hmm."); await it.quiet();
    expect(it.log).toHaveLength(1); await it.say("Yeah."); await it.quiet(); expect(it.log.at(-1)![0]).toBe("Yeah.");
  });
  test("asking its words back is a question, not an echo", async () => {
    const it = await room({ reply: () => "About six minutes, from when the water boils." }); await it.say("How long do I boil an egg?"); await it.speaks(); await it.say(1200, "Six minutes?"); await it.quiet();
    expect(it.talk.now.mode).toBe("open"); expect(it.log.at(-1)![0]).toBe("Six minutes?");
  });
});

describe("slow or missing", () => {
  test("words that come late are waited for, whatever happens meanwhile", async () => {
    const it = await room({ pace: { hear: 5000 } }); await it.say("What time is it?", 3000, -200, 400); expect(await it.quiet()).toBe(true); expect(it.log).toHaveLength(1); expect(it.log[0][1]).toEndWith("I'll try.");
  });
  test("what they no longer want isn't answered later", async () => {
    const it = await room({ pace: { hear: 1500 }, reply: (said) => (said.includes("toast") ? "Toast it is." : "Eggs it is.") }); await it.say("How about eggs?", 1200); it.talk.type("Make that toast."); await it.quiet(); await pass(5000);
    expect(it.log.at(-1)).toEqual(["Make that toast.", "Toast it is."]); expect(it.talk.now.floor).toBe("free");
  });
  test("a small sound after a second and a half, a word after six, and an end after a while", async () => {
    const it = await room({ pace: { first: 1e9 } }); await it.say("What time is it?"); await pass(1700); expect(it.audio.taps.length).toBe(2);
    await pass(6000); expect(it.audio.sounds.map(({ name }) => name)).toEqual(["still"]); await pass(45_000); expect(it.audio.sounds.at(-1)!.name).toBe("late"); expect(it.talk.now.floor).toBe("free");
  });
  test("the voice server breaks: it says so, over an answer it doesn't", async () => {
    const it = await room({ reply: () => LONG }); it.voice.off = true; await it.say("What time is it?"); await it.quiet(); expect(it.audio.sounds.map(({ name }) => name)).toEqual(["noears"]);
    it.voice.off = false; await it.say("How do I make eggs?"); await it.speaks(); it.voice.off = true; await it.say(300, -400); await it.quiet(); expect(it.log.at(-1)![1]).toBe(LONG);
  });
});

describe("the line", () => {
  test("drops while it's thinking: the question is asked again when it's back", async () => {
    const it = await room({ pace: { first: 2000 } }); await it.say("What time is it?"); await pass(900); it.line.drop(); await pass(3000); it.line.back(); await it.speaks(); await it.quiet(); expect(it.log).toEqual([["What time is it?", expect.stringContaining("Right you are.")]]);
  });
  test("is down when they type: it's sent once there's a line", async () => {
    const it = await room(); it.line.drop(); await pass(500); it.talk.type("What time is it?"); expect(it.talk.waiting).toBe("What time is it?"); it.line.back(); await it.speaks(); await it.quiet(); expect(it.log).toHaveLength(1);
  });
  test("goes silent without closing: noticed, and mended", async () => {
    const it = await room(); it.line.freeze(); await it.say("What time is it?"); await pass(30_000); expect(it.talk.now.online).toBe(false); expect(it.talk.now.floor).toBe("free");
  });
  test("brings back what was said", async () => {
    const it = await room(); await it.say("My name's Ada."); await it.quiet(); it.line.drop(); it.line.back(); await it.until(() => it.talk.now.online); await it.say("What's my name?"); await it.quiet(); expect(it.asked.at(-1)!.at(-3)).toBe("My name's Ada.");
  });
});

describe("asleep", () => {
  test("it hears its name, and nothing else; nothing makes it speak up", async () => {
    const it = await room({ doze: 3000 }); await pass(3500); expect(it.talk.now.state).toBe("asleep");
    await it.say("I told him it would rain.", 900, "Did you?", 900); it.talk.say("lost"); it.line.drop(); await pass(4000); expect(it.audio.sounds).toEqual([]); expect(it.asked).toEqual([]);
    it.line.back(); await it.until(() => it.talk.now.online); await it.say("Jarvis, what time is it?"); expect(await it.speaks()).toBe(true); await it.quiet(); expect(it.log).toHaveLength(1);
  });
  test("goodbye sends it there, unless they think of something else", async () => {
    const bye = await room(); await bye.say("Thanks, that's all."); await bye.quiet(); await pass(200); expect(bye.talk.now.state).toBe("asleep");
    const more = await room({ reply: () => "Ten past nine." }); await more.say("Thanks, that's it.", 700, "Oh, what time is it?"); await more.quiet(); await pass(300); expect(more.talk.now.state).toBe("ready");
  });
});

// People, at random, for hours: it always comes to rest, and every question has an answer or was cut off.
test("no conversation hangs or leaves a question hanging", async () => {
  let seed = 11; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  for (let round = 0; round < 25; round++) {
    const it = await room({ reply: () => pick([LONG, "Yes.", "It's ten past nine, and it looks like rain. Shall I go on?"]), pace: { hear: pick([80, 300, 1400, 4000]), first: pick([150, 900, 4000]), speak: pick([0.15, 0.5, 1.2]), delay: pick([3, 60, 200]) } });
    for (let i = 0; i < 14; i++) {
      await it.say(pick([60, 300, 800, 2000, 5000]), pick(["What time is it?", "And tomorrow?", "Mm-hmm.", "Stop.", "Tell me about the", "No, the other one.", "Okay, thanks.", "Never mind.", -200, -600]));
      const event = random();
      if (event < 0.06) { it.talk.press(); await pass(pick([80, 900])); it.talk.release(); } else if (event < 0.1) it.talk.type("What's for dinner?"); else if (event < 0.13) it.talk.hush(); else if (event < 0.16) { it.line.drop(); await pass(pick([100, 3000])); it.line.back(); }
    }
    expect([round, await it.quiet(120_000)]).toEqual([round, true]); await pass(6500); await it.quiet(120_000);
    expect(it.talk.now.floor).toBe("free"); for (const [asked, answer] of it.log) expect([round, asked, answer !== ""]).toEqual([round, asked, true]);
  }
}, 60_000);
