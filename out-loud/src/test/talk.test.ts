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
  for (const stream of [0, 0.32]) for (const speak of [0.1, 0.35, 0.6]) {
    const it = await room({ reply: () => LONG, pace: { speak, stream } }); await it.say("How do I make eggs?"); await it.quiet();
    // What comes in stretches is one sound, or there'd be more of them here.
    const { sounds } = it.audio; expect(sounds.length).toBe(it.shared.texts.length - 1);
    for (let i = 1; i < sounds.length; i++) { const gap = sounds[i].at - sounds[i - 1].until; expect(gap).toBeGreaterThan(0); expect([speak, gap < 0.45]).toEqual([speak, true]); }
  }
});

describe("whoever cuts in, whenever", () => {
  test("is heard whole, and both sides remember the same", async () => {
    for (const stream of [0, 0.32]) for (let after = 0; after < 6000; after += 170) {
      const it = await room({ reply: (said) => (said.includes("toast") ? "Off it goes." : LONG), pace: { stream, speak: stream ? 0.6 : 0.35 } });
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
  test("a nod or a remark, while the piece still comes, costs no sound of it, with a voice of any speed", async () => {
    for (const speak of [0.3, 0.9, 1.6]) for (const noise of ["Mm-hmm.", "Shoes on, please."]) for (const after of [100, 700, 1500, 2900]) {
      const it = await room({ reply: (said) => (/eggs/.test(said) ? LONG : "[pass]"), pace: { speak, stream: 0.32 } }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(after, noise); expect(await it.quiet()).toBe(true); expect(it.log).toEqual([["How do I make eggs?", LONG]]);
      // Of each piece that was made, every moment was heard, in order.
      const reached = new Map<number, number>(); for (const { text, from, at, until } of it.audio.sounds) { if (until <= at) continue; const to = reached.get(text) ?? 0; expect([speak, noise, after, from <= to + 0.02]).toEqual([speak, noise, after, true]); reached.set(text, Math.max(to, from + until - at)); }
      for (const [text, to] of reached) expect([speak, noise, after, to]).toEqual([speak, noise, after, expect.closeTo(Math.max(0.4, it.shared.texts[text].length / 15), 1)]);
      expect([...reached.keys()].sort((a, b) => a - b).map((text) => it.shared.texts[text]).join(" ").toLowerCase()).toBe(LONG.toLowerCase());
    }
  });
  test("what follows a nod isn't clipped, however soon it comes", async () => {
    for (let gap = 200; gap < 900; gap += 8) { const it = await room({ reply: () => LONG }); await it.say("How do I make eggs?"); await it.speaks(); await it.say(900, "Mm-hmm.", gap, "I have a question."); await it.quiet(); expect([gap, it.whole.at(-4)! > 0.95]).toEqual([gap, true]); }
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
  test("words that come later still, and are nothing, leave it waiting for you", async () => {
    const it = await room({ pace: { hear: 8000 } }); await it.say("Never mind.", 9000); await pass(2000); expect(it.talk.now.floor).toBe("free"); expect(it.asked).toEqual([]);
  });
  test("a model that calls it talk between others just as they go on still answers the rest", async () => {
    for (let after = 500; after < 1500; after += 40) { const it = await room({ reply: (said) => (said.includes("Tokyo") ? "Ten to six." : "[pass]"), pace: { delay: 100 } }); await it.say("What time is it?", after, "over there in Tokyo?"); await it.quiet(); await pass(3000); expect([after, it.talk.now.floor]).toEqual([after, "free"]); }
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

test("what was said leaves out an answer of which nothing was heard", async () => {
  const { readBack } = await import("../src/page/talk.js"), it = await room({ reply: (said) => (/toast/.test(said) ? "Off it goes." : LONG) });
  await it.say("How do I make eggs?"); await it.until(() => it.talk.said?.parts.length); it.talk.type("Tell me about toast."); await it.speaks(); await it.quiet(); await it.say(500, "How do I make eggs?"); await it.speaks(); await pass(1500); it.talk.hush();
  expect(readBack(it.talk.log)).toEqual([["asked", "How do I make eggs?"], ["asked", "Tell me about toast."], ["answer", "Off it goes."], ["asked", "How do I make eggs?"], ["answer", expect.stringMatching(/^First you .*—$/)]]);
});

describe("the line", () => {
  test("drops while it's thinking: the question is asked again when it's back", async () => {
    const it = await room({ pace: { first: 2000 } }); await it.say("What time is it?"); await pass(900); it.line.drop(); await pass(3000); it.line.back(); await it.speaks(); await it.quiet(); expect(it.log).toEqual([["What time is it?", expect.stringContaining("Right you are.")]]);
  });
  test("drops while they speak, or just after: it says it didn't catch that, or asks what it had heard", async () => {
    const speaking = await room(); await speaking.say("What time"); speaking.line.drop(); await speaking.say("is it?"); speaking.line.back(); await speaking.speaks(); await speaking.quiet(); expect(speaking.audio.sounds.map(({ name }) => name)).toEqual(["again"]);
    const after = await room(); await after.say("What time is it?", 360); expect(after.talk.log).toEqual([]); after.line.drop(); after.line.back(); await after.speaks(); await after.quiet(); expect(after.log).toEqual([["What time is it?", expect.stringContaining("Right you are.")]]);
  });
  test("drops in the middle of an answer: what had come of it is said, and why there's no more", async () => {
    const whole = await room({ reply: () => LONG }); await whole.say("How do I make eggs?"); await whole.speaks(); await pass(3000); whole.line.drop(); await pass(300); whole.line.back(); await whole.quiet(); expect(whole.log).toEqual([["How do I make eggs?", LONG]]);
    const part = await room({ reply: () => LONG, pace: { speak: 0.9 } }); await part.say("How do I make eggs?"); await part.speaks(); await pass(800); part.line.drop(); await pass(300); part.line.back(); await part.quiet(); expect(part.log[0][1]).toEndWith("lost my thread.");
  });
  test("is down when they type: it's sent once there's a line", async () => {
    const it = await room(); it.line.drop(); await pass(500); it.talk.type("What time is it?"); expect(it.talk.waiting).toBe("What time is it?"); it.line.back(); await it.speaks(); await it.quiet(); expect(it.log).toHaveLength(1);
  });
  test("goes silent without closing: noticed, and mended", async () => {
    const it = await room(); it.line.freeze(); await it.say("What time is it?"); await pass(30_000); expect(it.talk.now.online).toBe(false); expect(it.talk.now.floor).toBe("free");
  });
  test("drops after it has said it's still thinking, or before the words came: nothing is lost in silence", async () => {
    const still = await room({ pace: { first: 9000 }, waits: { still: 1500, late: 45_000 } }); await still.say("What time is it?"); await pass(4500); expect(still.audio.sounds.map(({ name }) => name)).toEqual(["still"]);
    still.line.drop(); still.pace.first = 100; still.line.back(); await still.speaks(); await still.quiet(); expect(still.log).toEqual([["What time is it?", expect.stringContaining("Right you are.")]]);
    const early = await room({ pace: { hear: 3000 } }); await early.say("What time is it?", 1200); early.line.drop(); early.line.back(); await early.speaks(); await early.quiet(); expect(early.audio.sounds.map(({ name }) => name)).toEqual(["again"]);
  });
  test("is down for two typed questions: both are asked, unless they give up", async () => {
    const it = await room(); it.line.drop(); it.talk.type("What time is it?"); it.talk.type("And tomorrow?"); it.line.back(); await it.speaks(); await it.quiet(); expect(it.log[0][0]).toBe("What time is it? And tomorrow?");
    it.line.drop(); it.talk.type("Never mind that."); it.talk.sleep(); it.line.back(); await pass(5000); expect(it.log).toHaveLength(1);
  });
  test("brings back what was said", async () => {
    const it = await room(); await it.say("My name's Ada."); await it.quiet(); it.line.drop(); it.line.back(); await it.until(() => it.talk.now.online); await it.say("What's my name?"); await it.quiet(); expect(it.asked.at(-1)!.at(-3)).toBe("My name's Ada.");
  });
});

describe("held", () => {
  test("whatever is said is meant for it, and what was said before isn't sent", async () => {
    const it = await room({ reply: (said) => (said.includes("Yeah") ? "Here it is." : "I can. Do you want the recipe?") }); it.talk.mode("hold");
    await it.say("nine two four"); it.talk.press(); await it.say("Can you make soup?"); it.talk.release(); await it.speaks(); await pass(900); expect(it.log[0][0]).toBe("Can you make soup?");
    it.talk.press(); await it.say("Yeah."); it.talk.release(); await it.speaks(); await it.quiet(); expect(it.log.at(-1)).toEqual(["Yeah.", "Here it is."]);
  });
  test("isn't taken for talk between others", async () => {
    const it = await room({ reply: () => "[pass]" }); it.talk.press(); await it.say("Is it done?"); it.talk.release(); await it.speaks(); await it.quiet(); expect(it.audio.sounds.map(({ name }) => name)).toEqual(["again"]); expect(it.talk.now.asleep).toBe(false);
  });
});

describe("asleep", () => {
  test("after how long is chosen, and holds at once", async () => {
    for (const [doze, later, asleep] of [[60_000, 60_000, [false, false, true]], [60_000, 30_000, [false, true, true]], [30_000, 120_000, [false, false, false]]] as const) { const it = await room({ chosen: { doze } }), slept: boolean[] = []; await pass(25_000); it.chosen.doze = later; slept.push(it.talk.now.asleep); for (const ms of [10_000, 30_000]) { await pass(ms); slept.push(it.talk.now.asleep); } expect([doze, later, slept]).toEqual([doze, later, [...asleep]]); }
  });
  test("what the page offers to choose is what the talk knows, and the usual is among it", async () => {
    const { USUAL } = await import("../src/page/talk.js"), page = await Bun.file(new URL("../src/page/index.html", import.meta.url)).text(), offered: Record<string, number[]> = {}; for (const [, name, value] of page.matchAll(/type="radio" name="(\w+)" value="(\d+)"/g)) (offered[name!] ??= []).push(Number(value));
    expect(Object.keys(offered).sort()).toEqual(Object.keys(USUAL).sort()); for (const [name, usual] of Object.entries(USUAL)) expect(offered[name]).toContain(usual);
  });
  test("it hears its name, and nothing else; nothing makes it speak up", async () => {
    const it = await room({ chosen: { doze: 3000 } }); await pass(3500); expect(it.talk.now.state).toBe("asleep");
    await it.say("I told him it would rain.", 900, "Did you?", 900); it.talk.say("lost"); it.line.drop(); await pass(4000); expect(it.audio.sounds).toEqual([]); expect(it.asked).toEqual([]);
    it.line.back(); await it.until(() => it.talk.now.online); await it.say("Jarvis, what time is it?"); expect(await it.speaks()).toBe(true); await it.quiet(); expect(it.log).toHaveLength(1);
  });
  test("goodbye sends it there, unless they think of something else", async () => {
    const bye = await room(); await bye.say("Thanks, that's all."); await bye.quiet(); await pass(200); expect(bye.talk.now.state).toBe("asleep");
    for (const gap of [500, 700, 800, 900, 1000, 1100]) { const more = await room({ reply: () => "Ten past nine." }); await more.say("Thanks, that's it.", gap, "Oh, what time is it?"); await more.quiet(); await pass(300); expect([gap, more.talk.now.state, more.log.at(-1)![1]]).toEqual([gap, "ready", "Ten past nine."]); }
  });
});

// People, at random, for hours: whatever they do and whenever, it comes to rest, no question is left hanging, no two
// voices sound at once, nothing works on an answer that nobody waits for, and the next question is answered.
test("no conversation hangs, wastes the model or leaves a question hanging", async () => {
  let seed = 11; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  for (let round = 0; round < Number(process.env.ROUNDS ?? 150); round++) {
    const passes = random() < 0.4, telly = random() < 0.3, trail: string[] = [], how = round % 3 ? "open" : "name";
    const it = await room({ chosen: { doze: pick([3000, 60_000]) }, reply: () => pick([LONG, "Yes.", "It's ten past nine, and it looks like rain. Shall I go on?", "  ", ...(passes ? ["[pass]"] : [])]), pace: { hear: pick([80, 300, 1400, 4000, 8000]), first: pick([150, 900, 4000, 9000]), words: pick([10, 45]), speak: pick([0.15, 0.5, 1.2]), stream: pick([0, 0, 0.32]), delay: pick([3, 60, 200]) } });
    it.talk.mode(how); let wasted = 0, longest = 0; setInterval(() => { const { floor, state } = it.talk.now; wasted = floor === "free" && state !== "hearing" && (it.busy.model || it.busy.voice) ? wasted + 50 : 0; longest = Math.max(longest, wasted); }, 50);
    const events: Record<string, () => unknown> = {
      hold: async () => { it.talk.press(); await it.say(pick([0, 300]), pick(["Yeah.", "What time is it?"])); it.talk.release(); }, touch: async () => { it.talk.press(); await pass(80); it.talk.release(); },
      type: () => it.talk.type("What's for dinner?"), hush: () => it.talk.hush(), sleep: () => it.talk.sleep(), wake: () => it.talk.wake(),
      drop: async () => { it.line.drop(); await pass(pick([100, 3000])); it.line.back(); }, mode: async () => { it.talk.mode("hold"); await pass(500); it.talk.mode(how); }, deaf: async () => { it.talk.deafen(true); await pass(700); it.talk.deafen(false); },
      ...(telly ? { tv: async () => { it.tv(pick([150, 300, 600, 1500])); await pass(pick([2000, 12_000])); if (random() < 0.5) it.tv(null); } } : {}),
    };
    for (let i = 0; i < 16; i++) {
      if (random() < 0.6) { const words = pick(["What time is it?", "And tomorrow?", "Mm-hmm.", "Stop.", "Tell me about the", "No, the other one.", "Okay, thanks.", "Never mind.", "Yeah.", "That's it.", "Jarvis, are you there?", -200, -600, -1500]); trail.push(String(words)); await it.say(pick([60, 300, 800, 1400, 3000, 9000]), words); }
      else { const event = pick(Object.keys(events)); trail.push(event); await pass(pick([0, 230, 350, 500, 900, 1600])); await events[event](); }
    }
    it.tv(null);
    const rested = (await it.until(() => it.talk.now.online)) && (await it.quiet(180_000)) && (await pass(9000), await it.quiet(180_000));
    const sounds = it.audio.sounds.filter(({ at, until }) => until > at + 0.001).sort((a, b) => a.at - b.at), both = sounds.some(({ at }, n) => n > 0 && at < sounds[n - 1].until - 0.016), hanging = it.log.filter(([, answer]) => !answer);
    expect({ round, how, trail, rested, both, hanging, wasted: longest > 2 * it.pace.delay + 150 }).toEqual({ round, how, trail, rested: true, both: false, hanging: [], wasted: false });
    it.pace.hear = 120; await it.say(400, "Jarvis, what time is it?"); expect([round, trail, passes || (await it.until(() => it.talk.now.floor !== "free"))]).toEqual([round, trail, true]);
  }
}, 60_000);
