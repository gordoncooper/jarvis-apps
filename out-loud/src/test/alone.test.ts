// One person in a quiet room: whatever they say is heard whole, however long it takes them (room.ts).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chance, madeUpTime, pass, realTime, room, THINGS } from "./room.ts";

const { error } = console;
beforeAll(() => { madeUpTime(); console.error = () => {}; });
afterAll(() => { realTime(); console.error = error; });
const at = () => performance.now(), first = (it: any) => it.audio.sounds.find(({ at: from, until }: any) => until > from + 0.001)?.at * 1000;
const words = (text: string) => text.toLowerCase().match(/[a-z']+/g) ?? [];
// Every word they said, in order, reached the model, in one request or with the rest of it in the history.
const all = (it: any, said: string) => { const got = words(it.asked.at(-1)!.join(" ")); let n = 0; for (const word of got) if (word === words(said)[n]) n++; return words(said).slice(n).join(" "); };

describe("someone who explains what they need", () => {
  const TOMATOES = ["Do you know anything about tomatoes?", "Mine are in pots on the balcony, and they get the sun from about noon.", "The lower leaves have gone yellow, and a few have brown spots.", "I water them every evening, and I gave them some feed last week.", "Should I take those leaves off?"];
  test("is answered when they're done, and not before, about all of it", async () => {
    for (const gap of [220, 300, 380]) for (const extra of [0, 1, 3]) {
      const said = [TOMATOES[0], ...Array.from({ length: extra }, () => "I've never grown anything before, so tell me if this is silly."), ...TOMATOES.slice(1)];
      const it = await room({ reply: (text) => (/leaves off\?/.test(text) ? "Yes, take them off." : "They like sun.") }); await it.say(...said.flatMap((each) => [each, gap]).slice(0, -1)); const done = at(); await it.quiet(60_000);
      expect([gap, extra, all(it, said.join(" ")), it.log.at(-1)?.[1], first(it) > done]).toEqual([gap, extra, "", "Yes, take them off.", true]);
    }
  });
  test("thinking aloud, with pauses, is one request", async () => {
    const said = ["What can I make for dinner?", "I've got some chicken.", "And it has to be quick.", "There'll be four of us.", "Oh, and no nuts."];
    for (const gap of [450, 600, 700]) { const it = await room({ reply: (text) => (/nuts/.test(text) ? "A stir fry." : "Roast it.") }); await it.say(...said.flatMap((each) => [each, gap])); await it.quiet(); expect([gap, it.log]).toEqual([gap, [[said.join(" "), "A stir fry."]]]); }
  });
  test("whoever thinks while they talk can have it wait longer, from one sentence to the next", async () => {
    const said = ["What can I make for dinner?", "I've got some chicken.", "And it has to be quick."], reply = (text: string) => (/quick/.test(text) ? "A stir fry." : "Roast it.");
    for (const gap of [1300, 1900]) for (const pause of [0, 1500]) { const it = await room({ reply, chosen: { pause } }), from = at(); await it.say(said[0], gap, said[1]); const spoke = it.audio.sounds.some(({ at: start, until }) => until > start + 0.001 && start * 1000 > from); await it.say(gap, said[2]); await it.quiet(); expect([gap, pause, spoke, it.log]).toEqual([gap, pause, !pause, pause ? [[said.join(" "), "A stir fry."]] : expect.any(Array)]); }
    const it = await room({ reply }); await it.say(said[0], 700); it.chosen.pause = 1500; await it.quiet(); await it.say(said[0], 1900, said[2]); await it.quiet(); expect(it.log.at(-1)).toEqual([`${said[0]} ${said[2]}`, "A stir fry."]);
  });
  test("isn't answered early because the model takes their opening words for somebody else's", async () => {
    const OPENING = "My sister said it's too hot to cook.", said = [OPENING, "So we've got friends coming over on Saturday,", "there'll be six of us,", "one of them doesn't eat meat,", "and I was thinking of doing something in the oven,", "but the oven is small,", "and I'd like to have it ready before they come.", "What would you make?"];
    for (const gap of [200, 300, 400, 600]) for (const first of [150, 400, 900, 2000]) {
      const it = await room({ reply: (text) => { const words = text.replace(/^\[.*?\] /, "").trim(); return words === OPENING ? "[pass]" : /What would you make\?/.test(words) ? "A tray of roast vegetables." : "That sounds nice."; }, pace: { first } }), from = at();
      await it.say(...said.flatMap((each) => [each, gap]).slice(0, -1)); const done = at(); await it.quiet(60_000);
      expect([gap, first, it.audio.sounds.some(({ at: start, until }: any) => until > start + 0.001 && start * 1000 > from && start * 1000 < done), it.log.at(-1)?.[1]]).toEqual([gap, first, false, "A tray of roast vegetables."]);
    }
  });
  test("a minute of it isn't lost either", async () => {
    const said = Array.from({ length: 22 }, (_, n) => `And then number ${["one", "two", "three", "four", "five"][n % 5]} said something else about it.`); said[0] = "Can you make sense of this?"; said.push("So who was right?");
    const it = await room({ reply: (text) => (/who was right\?/.test(text) ? "The last one." : "Go on.") }); await it.say(...said.flatMap((each) => [each, 300]).slice(0, -1)); const done = at(); await it.quiet(60_000); expect([it.log.at(-1)?.[1], first(it) > done]).toEqual(["The last one.", true]);
    expect(it.asked.at(-1)!.join(" ")).toContain("make sense of this");
  });
});

test("a model that says nothing to someone who went on and on doesn't leave them waiting", async () => {
  for (let count = 11; count < 20; count += 2) {
    const it = await room({ reply: (said) => (/eggs/.test(said) ? "First you warm the pan, then you melt the butter in it, and then the eggs go in, all of them at once." : /oven/.test(said) ? "Yes, turn it on." : " "), pace: { first: 9000 } });
    await it.say("How do I make eggs?"); await it.speaks(); await it.say(1500, ...Array.from({ length: count }, () => ["My sister is coming over tonight.", 700]).flat(), "Should I turn the oven on?"); expect([count, await it.quiet(60_000)]).toEqual([count, true]); expect(it.log.at(-1)?.[1]).toEndWith("Yes, turn it on.");
  }
});
test("a correction right after a typed or a held question is heard", async () => {
  for (const how of ["typed", "held"]) for (const gap of [100, 300, 700, 1200, 1700]) {
    const it = await room({ reply: (text) => (/fish/.test(text) ? "Twelve minutes, for fish." : "An hour and a half, and then let it rest for ten minutes.") });
    if (how === "typed") it.talk.type("How long do I roast a chicken?"); else { it.talk.press(); await it.say("How long do I roast a chicken?"); it.talk.release(); }
    await it.say(gap, "No, I meant fish."); await it.quiet(); expect([how, gap, it.log.at(-1)?.[1]]).toEqual([how, gap, "Twelve minutes, for fish."]);
  }
});
test("a question right after a remark to someone else keeps its first word", async () => {
  for (const delay of [5, 40, 90]) for (const model of [150, 300, 600]) for (const gap of [220, 250, 300, 350, 400, 500, 700]) {
    const it = await room({ reply: (text) => (/butter/.test(text) ? "Fifteen grams." : /eggs/.test(text) ? "First you warm the pan, then you melt the butter in it, and then the eggs go in, all of them at once. Keep stirring." : "[pass]"), pace: { delay, first: model } });
    await it.say("How do I make eggs?"); await it.speaks(); await it.say(1200, "Shoes on, please, we're leaving.", gap, "How much butter is that in grams?"); await it.quiet(60_000);
    expect([delay, model, gap, it.log.at(-1)]).toEqual([delay, model, gap, [expect.stringMatching(/How much butter is that in grams\?$/), "Fifteen grams."]]);
  }
});
test("\"go on\" to \"shall I go on?\" is a yes, not an echo", async () => {
  for (let after = 100; after < 1500; after += 100) { const it = await room({ reply: (text) => (/Go on/.test(text) ? "Well, then." : "It was a long time ago. Shall I go on?") }); await it.say("Tell me a story."); await it.until(() => it.talk.said?.parts.at(-1)?.text.endsWith("on?") && it.talk.said.parts.at(-1).done > 0); await it.say(after, "Go on."); await it.quiet(); expect([after, it.log.at(-1)?.[1], it.talk.now.mode]).toEqual([after, "Well, then.", "open"]); }
});

// Someone alone, at random, for hours: every sentence of theirs is in Read back and was sent to the model, and Jarvis is
// never heard over them for longer than it takes to notice. What they typed or held replaces what they hadn't been
// answered yet.
test("nothing they say is lost, and they're never talked over", async () => {
  const { random, pick } = chance(29);
  for (let round = 0; round < Number(process.env.ROUNDS ?? 80); round++) {
    const reply = (text: string) => (text.startsWith("[Go on") ? "And that's all." : pick(["Yes.", "That sounds fine to me, and there's no hurry about it.", "First you do the one, then you do the other, and after that it's only a matter of waiting. Do you want the rest?"]));
    const it = await room({ reply, chosen: { doze: 600_000 }, pace: { hear: pick([80, 200, 400, 1400]), first: pick([150, 400, 900, 2500]), words: pick([20, 45]), speak: pick([0.15, 0.45, 0.8]), delay: pick([3, 30, 100]) } });
    const said: string[] = [], replaced = new Set<string>(); let k = 0, waiting = 0, talking = false, over = 0, worst = 0;
    setInterval(() => { const t = at() / 1000; over = talking && it.audio.sounds.some((sound) => sound.at <= t && t < sound.until) ? over + 32 : 0; worst = Math.max(worst, over); }, 32);
    const thing = () => { said.push(THINGS[k++ % THINGS.length]); return said.at(-1)!; }, speak = async (text: string) => { talking = true; await it.say(text); talking = false; };
    for (let turn = 0; turn < 4; turn++) {
      for (let count = pick([1, 1, 2, 3, 6, 10]); count; count--) { await speak(pick([(it: string) => `Tell me about the ${it} now.`, (it: string) => `I was given a ${it} by my mother last year.`, (it: string) => `What's the best ${it} there is?`, (it: string) => `My ${it} isn't working and I need it tomorrow.`])(thing())); await pass(pick([200, 260, 330, 420, 520, 700, 1000, 1500])); }
      if (random() < 0.25) {
        await pass(pick([0, 300, 900, 2500])); for (const each of said.slice(waiting)) replaced.add(each);
        const text = `And how big is a ${thing()} usually?`; if (random() < 0.5) it.talk.type(text); else { it.talk.press(); await pass(pick([0, 200])); await speak(text); it.talk.release(); } await pass(pick([200, 700, 1500]));
      }
      if (random() < 0.5) { await it.quiet(60_000); waiting = said.length; } else await pass(pick([600, 1500, 3000]));
    }
    await it.quiet(120_000); const heard = it.log.map(([asked]) => asked).join(" "), sent = it.asked.flat().join(" ");
    expect({ round, lost: said.filter((each) => !replaced.has(each) && !(heard.includes(each) && sent.includes(each))), twice: said.filter((each) => heard.split(each).length > 2), over: worst > 1100 }).toEqual({ round, lost: [], twice: [], over: false });
  }
}, 60_000);
