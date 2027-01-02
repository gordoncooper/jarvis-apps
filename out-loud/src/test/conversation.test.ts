// The server's half of a conversation, against parts that answer when they're told to.
import { describe, expect, test } from "bun:test";
import { createConversation, type Parts } from "../src/server/conversation.ts";
import { type Delta, type Message, ModelError } from "../src/server/model.ts";
import { createTools, type Tool } from "../src/server/tools.ts";

const pcm = new Int16Array(512), tick = (ms = 5) => Bun.sleep(ms);
// A voice that sends all of a piece at once.
const once = (speak: (text: string, signal: AbortSignal) => Promise<{ rate: number; pcm: Int16Array }>) => async function* (text: string, { signal }: { signal: AbortSignal }) { yield await speak(text, signal); };
interface Asked { messages: Message[]; tools: unknown[]; signal: AbortSignal }

function made({ says = ["Right you are."] as (string | Delta[] | Error)[], hears = ["What time is it?"], tools = [] as Tool[], voice = {}, slow = 0, waits = undefined as Parts["waits"] } = {}) {
  const sent: any[] = [], asked: Asked[] = [], heard: Int16Array[] = [], spoken: string[] = [];
  const model: Parts["model"] & object = {
    up: async () => "ok",
    async *think(messages, given, signal) {
      asked.push({ messages: structuredClone(messages), tools: given, signal });
      const next = says.length > 1 ? says.shift()! : says[0];
      if (next instanceof Error) throw next;
      for (const delta of typeof next === "string" ? next.match(/\S+\s*/g)!.map((text) => ({ text })) : next) { if (slow) await tick(slow); if (signal.aborted) throw new Error("gone"); yield delta; }
    },
  };
  const talk = createConversation({
    tools, waits, model,
    voice: {
      pace: () => ({}), takes: () => 1, up: async () => true,
      async listen(sound: Int16Array, signal: AbortSignal) { heard.push(sound); await tick(2); if (signal.aborted) throw new Error("gone"); const text = hears.length > 1 ? hears.shift()! : hears[0]; if (text === "!") throw new Error("broken"); return text; },
      speak: once(async (text) => { spoken.push(text); await tick(1); return { rate: 24000, pcm }; }),
      ...voice,
    } as Parts["voice"],
    send: (message, sound) => sent.push(sound ? { ...message, sound: true } : message),
  });
  const say = (message: Record<string, unknown>) => talk.message(message as { t: string });
  const turn = async (id: number, more = {}) => { say({ t: "open", id, ...more }); talk.sound(pcm); say({ t: "pause", id }); await tick(); };
  const does = (t: string) => sent.filter((message) => message.t === t);
  return { talk, model, say, turn, sent, asked, heard, spoken, does, answer: () => does("piece").map(({ text }) => text).join(" ") };
}

test("a finished turn is answered before it's committed, and remembered only once it is", async () => {
  const it = made();
  await it.turn(1); await tick(10);
  expect(it.does("heard")[0]).toMatchObject({ kind: "words", text: "What time is it?" });
  expect(it.answer()).toBe("Right you are."); expect(it.talk.history).toEqual([]);
  it.say({ t: "commit", id: 1 });
  expect(it.talk.history).toMatchObject([{ user: expect.stringContaining("What time is it?"), assistant: "Right you are." }]);
  expect(it.asked).toHaveLength(1);
});
test("going on drops the answer at once, and the whole turn is heard again", async () => {
  const it = made({ hears: ["What time is it?", "What time is it in Tokyo?"], slow: 5 });
  await it.turn(1); it.say({ t: "commit", id: 1 }); it.say({ t: "resume", id: 1 }); await tick(12);      // a word or two show that it's for Jarvis
  expect(it.asked[0].signal.aborted).toBe(true); expect(it.talk.history).toEqual([]);
  it.talk.sound(pcm); it.say({ t: "pause", id: 1 }); await tick(); it.say({ t: "commit", id: 1 }); await tick(40);
  expect(it.heard.map((sound) => sound.length)).toEqual([512, 1024]);
  expect(it.asked).toHaveLength(2); expect(it.asked[1].messages.at(-1)!.content).toEndWith("in Tokyo?"); expect(it.talk.history).toHaveLength(1);
});
test("an unfinished turn waits for its end before the model is asked", async () => {
  const it = made({ hears: ["Tell me about the"] });
  await it.turn(1); expect(it.asked).toHaveLength(0);
  it.say({ t: "commit", id: 1 }); await tick(); expect(it.asked).toHaveLength(1);
});
test("cut off, it remembers what was heard, and says so to the model", async () => {
  const it = made({ says: ["First this, then that, and then the other thing."], hears: ["What do I do?", "No, the other way."] });
  await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(30);
  await it.turn(2, { over: true });
  expect(it.asked).toHaveLength(1);                         // nobody has said yet that the first was cut off
  it.say({ t: "cut", id: 1, by: 2, text: "First this, then" }); await tick();
  expect(it.asked).toHaveLength(2); expect(it.asked[1].messages.at(-2)).toEqual({ role: "assistant", content: "First this, then —" });
  it.say({ t: "commit", id: 2 }); await tick(30);
  expect(it.talk.history.map(({ assistant }) => assistant)[0]).toBe("First this, then —");
});
test("a nod leaves the answer alone; a turn that comes to nothing leaves no trace", async () => {
  const it = made({ hears: ["What do I do?", "Mm-hmm."], slow: 3, says: ["One. Two. Three. Four. Five. Six."] });
  await it.turn(1); it.say({ t: "commit", id: 1 });
  await it.turn(2, { over: true }); expect(it.does("heard")[1].kind).toBe("nod"); it.say({ t: "drop", id: 2 }); await tick(60);
  expect(it.asked[0].signal.aborted).toBe(false); expect(it.answer()).toEndWith("Six."); expect(it.talk.history).toHaveLength(1);
});
test("asleep, words that aren't for it go nowhere, not even to the page", async () => {
  const it = made({ hears: ["I'm off to the shops."] });
  await it.turn(1, { asleep: true });
  expect(it.does("heard")).toEqual([expect.objectContaining({ kind: "nothing", text: "" })]); expect(it.asked).toHaveLength(0);
});

describe("tools", () => {
  const tools = createTools({ cluster: async (about) => `5 machines, all up. ${about}` });
  const call = (name: string, args: string): Delta[] => [{ call: { id: "", name, args } }];
  test("are asked for, run, and answered from, and the wait is filled", async () => {
    const it = made({ tools, says: [call("look_at_machines", '{"about":"node3"}'), "All five are up."] });
    await it.turn(1); await tick(20);
    expect(it.does("line")).toEqual([{ t: "line", id: 1, name: "look" }]);
    expect(it.asked[1].messages.at(-1)).toEqual({ role: "tool", tool_call_id: "call00", content: "5 machines, all up. node3" }); expect(it.answer()).toBe("All five are up.");
  });
  test("with bad arguments, no such name or an error in them still end in an answer", async () => {
    for (const [name, args, says] of [["look_at_machines", "{nonsense", "can't be read"], ["reboot", "{}", "no such tool"], ["time_elsewhere", '{"zone":"Mars/Base"}', "no time zone"]]) {
      const it = made({ tools, says: [call(name, args), "I can't tell."] }); await it.turn(1); await tick(20);
      expect(it.asked[1].messages.at(-1)!.content).toContain(says); expect(it.answer()).toBe("I can't tell.");
    }
  });
  test("asked for without end, it stops offering them", async () => {
    const it = made({ tools, says: [call("time_elsewhere", '{"zone":"Asia/Tokyo"}')] }); await it.turn(1); await tick(30);
    expect(it.asked).toHaveLength(6); expect(it.asked[5].tools).toEqual([]); expect(it.does("line").at(-1).name).toBe("again"); expect(it.does("end")).toHaveLength(1);
  });
  test("the cluster is offered only where there is one", () => { expect(createTools({ cluster: null }).map(({ name }) => name)).toEqual(["time_elsewhere"]); });
  test("the time somewhere else", async () => { expect(await tools[0].run({ zone: "Asia/Tokyo" }, { now: new Date("2026-06-01T12:00:00Z"), english: "en-GB", signal: AbortSignal.timeout(100) })).toBe("Monday, nine at night"); });
  test("where the page is decides how a time is told to the model, and how it's said", async () => {
    const where: Tool = { name: "where", description: "", parameters: {}, run: async (_, { english }) => english };
    for (const [locale, said] of [["en-US", "It's two thirty, and twenty degrees Celsius."], ["en-GB", "It's half past two, and twenty degrees."]]) {
      const it = made({ tools: [where], says: [call("where", "{}"), "It's 2:30, and 20°C."] }); it.say({ t: "hello", tz: "UTC", locale }); await it.turn(1); await tick(20);
      expect([it.asked[1].messages.at(-1)!.content, it.spoken.join(" ")]).toEqual([locale, said]);
    }
    expect(await tools[0].run({ zone: "Asia/Tokyo" }, { now: new Date("2026-06-01T05:30:00Z"), english: "en-US", signal: AbortSignal.timeout(100) })).toBe("Monday, two thirty in the afternoon");
  });
  test("recent read-tool calls stay in conversation history for follow-up turns", async () => {
    const it = made({ tools, says: [call("look_at_machines", '{"about":"node3"}'), "Node three is fine.", "All good."] });
    it.say({ t: "say", id: 1, text: "How is node 3?" }); await tick(20);
    it.say({ t: "say", id: 2, text: "And node 4?" }); await tick(20);
    expect(it.asked[2].messages.some((m) => m.role === "tool" && m.content === "5 machines, all up. node3")).toBe(true);
  });
});

describe("when something's missing", () => {
  const spoken = async (parts: Parameters<typeof made>[0]) => { const it = made(parts); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(30); return it; };
  test("the model is down or still waking", async () => {
    expect((await spoken({ says: [new ModelError("waking", "")] })).does("line")).toMatchObject([{ name: "waking" }]);
    expect((await spoken({ says: [new ModelError("nomodel", "")] })).does("line")).toMatchObject([{ name: "nomodel" }]);
  });
  test("the voice is out: it says so once, and writes", async () => {
    const it = await spoken({ says: ["One thing. Another thing."], voice: { speak: once(async () => { throw new Error("no"); }) } });
    expect(it.does("line")).toMatchObject([{ name: "novoice" }]); expect(it.answer()).toBe("One thing. Another thing."); expect(it.does("piece").some(({ sound }) => sound)).toBe(false);
  });
  test("it can't make out words", async () => { const it = await spoken({ hears: ["!"] }); expect(it.does("heard")).toMatchObject([{ kind: "nothing", sorry: "noears" }]); expect(it.asked).toHaveLength(0); });
  test("the model is slow: it says so, then gives up and lets go of the model", async () => {
    const it = made({ slow: 200, waits: { still: 20, late: 60 } }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(250);
    expect(it.does("line").map(({ name }) => name)).toEqual(["still", "late"]); expect(it.asked[0].signal.aborted).toBe(true); expect(it.does("end")).toHaveLength(1);
  });
  test("the model stalls or breaks halfway: what it said is said, and then that there's no more", async () => {
    const breaks: any = (async function* () { yield { text: "About six minutes, from when " }; throw new ModelError("nomodel", "gone"); });
    const it = made(); it.model.think = breaks; await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(20);
    expect(it.answer()).toBe("About six minutes, from when"); expect(it.does("line")).toMatchObject([{ name: "broke" }]); expect(it.sent.at(-1).t).toBe("end");
    const stalls = made({ waits: { still: 20, late: 60 } }); stalls.model.think = async function* (_messages: unknown, _tools: unknown, signal: AbortSignal) { yield { text: "About six minutes, and " }; await new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("gone")))); } as any;
    await stalls.turn(1); stalls.say({ t: "commit", id: 1 }); await tick(120);
    expect(stalls.does("line").map(({ name }) => name)).toEqual(["still", "late"]); expect(stalls.does("end")).toHaveLength(1);
  });
  test("the voice is out: the rest of the answer isn't held up by trying again", async () => {
    let tries = 0; const it = await spoken({ says: ["One thing. Another thing. A third thing."], voice: { speak: once(async () => { tries++; throw new Error("no"); }) } });
    expect(tries).toBe(2); expect(it.does("piece")).toHaveLength(3);          // the second is only to know when it's back
  });
  test("the voice stalls: it says it's still at it, then writes, and doesn't make the next question wait", async () => {
    let stalled = true; const speak = (_: string, signal: AbortSignal) => stalled ? new Promise<never>((_, no) => { const timer = setTimeout(() => no(new Error("timed out")), 60); signal.addEventListener("abort", () => { clearTimeout(timer); no(new Error("gone")); }); }) : Promise.resolve({ rate: 24000, pcm });
    const it = made({ says: ["One thing. Another thing."], voice: { speak: once(speak) }, waits: { still: 25, late: 1000 } }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(90);
    expect(it.sent.filter(({ t }) => t === "line" || t === "piece").map(({ name, text }) => name ?? text)).toEqual(["still", "novoice", "One thing.", "Another thing."]);
    it.say({ t: "say", id: 2, text: "And then?" }); await tick(10); expect(it.does("piece")).toHaveLength(4); expect(it.does("line")).toHaveLength(2);
    stalled = false; await tick(70); it.say({ t: "say", id: 3, text: "And then?" }); await tick(70); it.say({ t: "say", id: 4, text: "And then?" }); await tick(10); expect(it.does("piece").at(-1).sound).toBe(true);
  });
  test("one hiccup of the voice costs one answer its sound, and not the next", async () => {
    let n = 0; const it = made({ says: ["One thing. Another thing."], voice: { speak: once(async () => { if (++n === 2) throw new Error("no"); return { rate: 24000, pcm }; }) } });
    await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(20); it.say({ t: "say", id: 2, text: "And then?" }); await tick(20); expect(it.does("piece").map(({ sound }) => Boolean(sound))).toEqual([true, false, true, true]);
  });
  test("a message that makes no sense, or an answer nobody could say, harms nothing", async () => {
    const it = made({ says: [`It's ${"9".repeat(400)}, minus 1e999, or ${"9".repeat(16)}.`] });
    for (const t of ["open", "pause", "resume", "commit", "drop", "stop", "cut", "say", "hello", "quiet", "nonsense", "toString"]) { it.say({ t }); it.say({ t, id: "x" }); it.say({ t, id: 99 }); }
    await it.turn(100); it.say({ t: "commit", id: 100 }); await tick(20); expect(it.answer()).toContain("999");
  });
  test("two looks at the machines are announced once", async () => {
    const tools = createTools({ cluster: async () => "All up." }), look = (about: string) => ({ call: { id: about, name: "look_at_machines", args: JSON.stringify({ about }) } });
    const it = made({ tools, says: [[look("node1"), look("node2")], "Both are fine."] }); await it.turn(1); await tick(20); expect(it.does("line")).toHaveLength(1);
  });
  test("a recogniser that breaks isn't asked over and over by someone who won't stop talking", async () => {
    let tries = 0; const it = made({ voice: { listen: async () => { tries++; throw new Error("no"); } } }); it.say({ t: "open", id: 1 }); for (let i = 0; i < 1600; i++) { it.talk.sound(pcm); if (i % 100 === 0) await tick(1); } expect(tries).toBe(1);
  });
  test("an empty answer isn't silence", async () => { expect((await spoken({ says: [[]] })).does("line")).toMatchObject([{ name: "again" }]); });
  test("the page goes: nothing is begun after that, not even for someone who was still being listened to", async () => {
    let ears = 0; const it = made({ voice: { listen: async (_: Int16Array, signal: AbortSignal) => { if (!ears++) return "What time is it?"; await tick(20); if (signal.aborted) throw new Error("gone"); return "What time is it, then?"; } } });
    it.say({ t: "open", id: 1 }); it.talk.sound(pcm); it.say({ t: "peek", id: 1 }); await tick(); it.say({ t: "pause", id: 1 }); it.say({ t: "commit", id: 1, sofar: true }); await tick(); const before = it.asked.length; it.talk.close(); await tick(40); expect(it.asked).toHaveLength(before);
  });
  test("the page goes: everything stops", async () => { const it = made({ slow: 20 }); await it.turn(1); it.talk.close(); expect(it.asked[0].signal.aborted).toBe(true); });
});

test("it speaks in the voice they chose, from the next piece on, and lets them hear one", async () => {
  const asked: any[] = [], voice = { async *speak(text: string, { voice, strictly = false }: any) { asked.push([text, voice, strictly]); await tick(2); if (voice === "mute") throw new Error("no"); yield { rate: 24000, pcm }; } };
  const it = made({ says: ["One thing.", "Another thing."], voice }); it.say({ t: "hello", tz: "UTC", voice: "one ann" }); await it.turn(1); await tick(10); it.say({ t: "voice", who: "one zoe" }); it.say({ t: "say", id: 2, text: "And then?" }); await tick(10);
  expect(asked).toEqual([["One thing.", "one ann", false], ["Another thing.", "one zoe", false]]);
  it.say({ t: "hear", id: 3, who: "one ann" }); await tick(10); expect(asked.at(-1)).toEqual([expect.stringMatching(/^Hello/), "one ann", true]); expect(it.sent.slice(-3).map(({ t, id }) => [t, id])).toEqual([["piece", 3], ["sound", 3], ["end", 3]]);
  // One without a sound says nothing, and is no reason to write from now on. None of it was talk.
  it.say({ t: "hear", id: 4, who: "mute" }); await tick(10); expect(it.sent.at(-1)).toEqual({ t: "end", id: 4 }); expect(it.does("line")).toEqual([]); expect(it.talk.history.map(({ id }) => id)).toEqual([2]);
});

test("a page that was open before the update gets each piece whole, which is all it knows", async () => {
  const voice = { async *speak() { for (let n = 0; n < 3; n++) { await tick(1); yield { rate: 24000, pcm }; } } }, sizes = async (hello: object) => { const it = made({ says: ["One thing."], voice }); it.say({ t: "hello", tz: "UTC", ...hello }); await it.turn(1); await tick(20); return [it.does("piece").length, it.does("sound").filter(({ sound }) => sound).length]; };
  expect(await sizes({})).toEqual([1, 0]); expect(await sizes({ voice: "" })).toEqual([1, 2]);
});

describe("whoever cut in was talking to someone else", () => {
  const ANSWER = "First this, then that, and then the other thing. And that's all there is to it.";
  test("the answer goes on, with what was still to be said, and is remembered whole", async () => {
    const voice = { speak: once(async (_, signal) => { await tick(8); if (signal.aborted) throw new Error("gone"); return { rate: 24000, pcm }; }) };
    const it = made({ says: [ANSWER, "[pass]"], hears: ["What do I do?", "Shoes on, please."], voice }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(6);
    await it.turn(2, { over: true }); it.say({ t: "cut", id: 1, by: 2, text: "First" }); expect(it.talk.history[0].assistant).toBe("First —"); await tick(20);
    expect(it.does("pass")).toEqual([{ t: "pass", id: 2 }]); it.say({ t: "goOn", id: 1 }); await tick(60); expect(it.answer()).toBe(ANSWER); expect(it.does("end")).toEqual([{ t: "end", id: 1 }]); expect(it.talk.history).toMatchObject([{ id: 1, assistant: ANSWER }]);
  });
  // A voice that sends a stretch every 10 ms, five to a piece, and what became of each piece.
  const streams = () => { const pieces: string[] = [], how = { asked: [] as any[], async *speak(text: string, more: any) { how.asked.push({ text, ...more }); for (let n = 0; n < 5; n++) { await tick(10); if (more.signal.aborted) { pieces.push(`dropped ${text}`); throw new Error("gone"); } yield { rate: 24000, pcm }; } pieces.push(text); } }; return { pieces, how }; };
  test("in the middle of a piece: the voice finishes that, and nothing is asked for twice, or lost", async () => {
    const { pieces, how } = streams(), it = made({ says: [ANSWER, "[pass]"], hears: ["What do I do?", "Shoes on, please."], voice: how }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(20); expect(it.does("piece")).toHaveLength(1);
    await it.turn(2, { over: true }); it.say({ t: "cut", id: 1, by: 2, text: "First" }); await tick(60); const first = it.does("piece")[0].text; expect(pieces).toEqual([first]); expect(it.does("sound").filter(({ sound }) => sound)).toHaveLength(4);
    it.say({ t: "goOn", id: 1 }); await tick(250); expect(it.answer()).toBe(ANSWER); expect(pieces.join(" ")).toBe(ANSWER); expect(it.does("end")).toEqual([{ t: "end", id: 1 }]);
    // Each piece is told to be over once, after all of its sound.
    expect(it.does("sound").filter(({ sound }) => !sound)).toHaveLength(pieces.length); expect(it.sent.at(-2)).toEqual({ t: "sound", id: 1 });
  });
  test("before the voice has made a sound of it: it isn't asked for that again either", async () => {
    const asked: string[] = [], voice = { async *speak(text: string, { signal }: any) { asked.push(text); await tick(40); if (signal.aborted) throw new Error("gone"); yield { rate: 24000, pcm }; } }, it = made({ says: [ANSWER, "[pass]"], hears: ["What do I do?", "Shoes on, please."], voice });
    await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(5); await it.turn(2, { over: true }); it.say({ t: "cut", id: 1, by: 2, text: "" }); await tick(8); it.say({ t: "goOn", id: 1 }); await tick(250); expect(it.answer()).toBe(ANSWER); expect(asked.join(" ")).toBe(ANSWER);
  });
  test("or it was for Jarvis: then the voice is let go of", async () => {
    for (const end of [{ t: "stop", id: 1, text: "First" }, { t: "say", id: 3, text: "What time is it?" }]) {
      const { pieces, how } = streams(), it = made({ says: [ANSWER, "Ten past nine."], hears: ["What do I do?", "Shoes on, please."], voice: how }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(20);
      if (end.t === "say") { await it.turn(2, { over: true }); it.say({ t: "cut", id: 1, by: 2, text: "First" }); } it.say(end); await tick(30); expect(pieces[0]).toStartWith("dropped First");
    }
  });
  test("one that had only got to looking is asked for again", async () => {
    const tools = createTools({ cluster: async () => { await tick(20); return "All up."; } }), look: Delta[] = [{ call: { id: "", name: "look_at_machines", args: "{}" } }];
    const it = made({ tools, says: [look, "[pass]", look, "All five are up."], hears: ["How are the machines?", "Shoes on, please."] }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick();
    await it.turn(2, { over: true }); it.say({ t: "cut", id: 1, by: 2, text: "Let me look." }); await tick(20); it.say({ t: "goOn", id: 1 }); await tick(60); expect(it.answer()).toBe("All five are up.");
  });
  test("one the model was still writing is written to its end, from where it was", async () => {
    const it = made({ says: ["First this, then that, and then the other thing.", "[pass]", "And that's all there is to it."], hears: ["What do I do?", "Shoes on, please."], slow: 4 }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(22);
    await it.turn(2, { over: true }); const had = it.answer(); it.say({ t: "cut", id: 1, by: 2, text: "First" }); await tick(20); it.say({ t: "goOn", id: 1 }); await tick(80);
    expect(it.asked[2].messages.slice(-2)).toMatchObject([{ role: "assistant", content: had }, { role: "user", content: expect.stringContaining("Go on") }]); expect(it.answer()).toBe(`${had} And that's all there is to it.`); expect(it.does("end")).toHaveLength(1); expect(it.talk.history[0].assistant).toBe(it.answer());
  });
  test("that's worth knowing even while they talk on, but no more than that", async () => {
    for (const [verdict, passes] of [["[pass]", 1], ["Turn it the other way, and then a little more, and stop there.", 0]] as const) {
      const it = made({ says: [ANSWER, verdict], hears: ["What do I do?", "Shoes on, please."], slow: 4 }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(60);
      await it.turn(2, { over: true }); it.say({ t: "cut", id: 1, by: 2, text: "First" }); it.say({ t: "resume", id: 2 }); await tick(30);
      expect([verdict, it.does("pass").length, it.does("piece").some(({ id }) => id === 2)]).toEqual([verdict, passes, false]); expect(it.asked[1].signal.aborted).toBe(true);
    }
  });
  test("before any of the answer was heard, what they say belongs to the question", async () => {
    const it = made({ hears: ["What should I cook?", "Something with eggs."], slow: 20 }); await it.turn(1); it.say({ t: "commit", id: 1 });
    await it.turn(2, { over: true }); it.say({ t: "cut", id: 1, by: 2, text: "", join: true }); it.say({ t: "commit", id: 2 }); await tick(); expect(it.asked[0].signal.aborted).toBe(true);
    expect(it.asked[1].messages.at(-1)!.content).toEndWith("What should I cook? Something with eggs."); expect(it.talk.history).toHaveLength(1);
  });
});

test("what was only partly meant for Jarvis is answered, and the page is told", async () => {
  for (const says of ["[part] It's ten past nine.", "[Part]: It's ten past nine.", "(part) It's ten past nine."]) { const it = made({ says: [says] }); await it.turn(1); await tick(20); expect([says, it.answer(), it.does("part")]).toEqual([says, "It's ten past nine.", [{ t: "part", id: 1 }]]); }
});
test("one that takes a clear question for somebody else's is asked once more, and other talk isn't", async () => {
  for (const [hears, says, asked, answer] of [["Is it true you shouldn't wake a sleepwalker?", ["[pass]", "No, it's safe."], 2, "No, it's safe."], ["Jarvis, it's cold in here.", ["[pass]", "It is."], 2, "It is."], ["How was school today?", ["[pass]", "[pass]"], 2, ""], ["Shoes on, please. Are you coming?", ["[pass]", "I am."], 1, ""], ["I'll be back around six.", ["[part]", "Understood."], 1, ""], ["I'll be back around six.", ["[part] ", "Understood."], 1, ""]] as const) {
    const it = made({ says: [...says], hears: [hears] }); await it.turn(1); await tick(20); expect([hears, it.asked.length, it.answer(), it.does("pass").length, it.does("part").length]).toEqual([hears, asked, answer, answer ? 0 : 1, 0]);
  }
});
test("others' talk is news while they're still at it, and no more than that", async () => {
  const it = made({ says: ["[pass]"], hears: ["Rain is moving in from the west."] }); it.say({ t: "open", id: 1 }); it.talk.sound(pcm); it.say({ t: "peek", id: 1 }); await tick(20); expect([it.does("others").length, it.does("pass").length]).toEqual([1, 0]);
});
describe("sound that one turn leaves to the next", () => {
  const length = (sound: Int16Array) => sound.length / pcm.length;
  test("a turn that ends while they speak leaves the rest of it to the next, and none of it twice", async () => {
    const it = made(); it.say({ t: "open", id: 1 }); for (let i = 0; i < 5; i++) it.talk.sound(pcm); it.say({ t: "peek", id: 1 }); await tick(); for (let i = 0; i < 3; i++) it.talk.sound(pcm);
    it.say({ t: "commit", id: 1, sofar: true }); it.say({ t: "open", id: 2, on: true, over: true }); it.talk.sound(pcm); it.say({ t: "pause", id: 2 }); await tick(); expect(it.heard.map(length)).toEqual([5, 4]);
  });
  test("what they go on to say after something that wasn't for Jarvis is heard without it", async () => {
    const it = made({ says: ["[pass]", "It's ten past nine."], hears: ["Shoes on, please.", "What time is it?"] }); await it.turn(1); await tick(20); expect(it.does("pass")).toHaveLength(1);
    it.say({ t: "pause", id: 1 }); await tick(20); expect(it.heard).toHaveLength(1);
    it.say({ t: "resume", id: 1 }); it.talk.sound(pcm); it.talk.sound(pcm); it.say({ t: "pause", id: 1 }); await tick(20); expect(it.heard.map(length)).toEqual([1, 2]); expect(it.asked[1].messages.at(-1)!.content).toEndWith("] What time is it?");
  });
  test("nor is it waited for, if that's all there was before the turn ended", async () => {
    const it = made({ says: ["[pass]", "It's ten past nine."], hears: ["Shoes on, please.", "What time is it?"] }); await it.turn(1); await tick(20); it.say({ t: "resume", id: 1 }); it.talk.sound(pcm); it.say({ t: "commit", id: 1, sofar: true }); expect(it.does("pass")).toHaveLength(2);
    it.say({ t: "open", id: 2, on: true }); it.talk.sound(pcm); it.say({ t: "pause", id: 2 }); await tick(20); expect(it.heard.map(length)).toEqual([1, 2]); expect(it.answer()).toBe("It's ten past nine.");
  });
  test("if the end of it can't be made out, it's answered as far as it was", async () => {
    const it = made({ hears: ["What time is it?", "!"] }); it.say({ t: "open", id: 1 }); it.talk.sound(pcm); it.say({ t: "peek", id: 1 }); await tick(1); await tick(4); it.talk.sound(pcm); it.say({ t: "pause", id: 1 }); it.say({ t: "commit", id: 1, sofar: true }); await tick(20); expect(it.answer()).toBe("Right you are.");
  });
});

test("words meant for someone else get no answer and no place in what's remembered", async () => {
  for (const says of ["[pass]", "[PASS] They're talking to each other.", "**[pass]**", "Pass.", "(pass)"]) {
    const it = made({ says: [says] }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(20);
    expect(it.does("pass")).toHaveLength(1); expect(it.does("piece")).toEqual([]); expect(it.talk.history).toEqual([]);
  }
  for (const says of ["Pass me the other one.", "Pa. It's short for father."]) { const other = made({ says: [says] }); await other.turn(1); await tick(20); expect([says, other.answer()]).toEqual([says, says]); }
  const it = made({ says: ["[Laughs] Not a chance."] }); await it.turn(1); await tick(20); expect(it.does("pass")).toEqual([]); expect(it.answer()).toContain("Not a chance.");
});
test("if it only says that it wasn't meant, that's a pass, and nobody hears it", async () => {
  const says = "This is people talking to each other about lunch on the counter — not directed at me. I'll stay quiet.";
  for (const each of [says, "This isn't directed at me", "I should pass."]) { const it = made({ says: [each], hears: ["Have you got your lunch? It's on the counter."] }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(20); expect([it.does("pass").length, it.does("piece"), it.talk.history]).toEqual([1, [], []]); }
  // Whoever said its name is asked about again, and then hears whatever it says. Typed, nobody else can have been meant.
  for (const [again, hears] of [["It is.", "It is."], ["This isn't directed at me.", "This isn't directed at me."]] as const) { const named = made({ says: [says, again], hears: ["Jarvis, it's on the counter."] }); await named.turn(1); named.say({ t: "commit", id: 1 }); await tick(20); expect([named.asked.length, named.answer(), named.does("pass").length]).toEqual([2, hears, 0]); }
  const typed = made({ says: ["This isn't directed at me."] }); typed.say({ t: "say", id: 1, text: "It's on the counter." }); await tick(20); expect(typed.answer()).toBe("This isn't directed at me.");
});
test("an answer that opens like that is said as soon as it can't be one", async () => {
  const it = made({ says: ["That's a question people have asked for a very long time, and nobody has found an answer that everyone likes."], slow: 8 }); await it.turn(1); it.say({ t: "commit", id: 1 }); await tick(110); expect(it.does("piece").length).toBe(0);
  const other = made({ says: ["That's a lovely thing to do on a day as long and as warm as this one, and it costs nothing."], slow: 8 }); await other.turn(1); other.say({ t: "commit", id: 1 }); await tick(90); expect(other.does("piece").length).toBeGreaterThan(0);
});
test("the prompt stays small however long they talk, and starts the same each time", async () => {
  const it = made({ says: ["This is a sentence of about the usual length, and here is one more to go with it, for good measure."] });
  for (let id = 1; id <= 30; id++) { it.say({ t: "say", id, text: "Tell me something else about that, would you?" }); await tick(4); }
  const sizes = it.asked.map(({ messages }) => JSON.stringify(messages).length);
  expect(Math.max(...sizes)).toBeLessThan(19000); expect(new Set(it.asked.map(({ messages }) => messages[0].content)).size).toBe(1);
  const roles = it.asked.at(-1)!.messages.map(({ role }) => role); expect(roles.slice(1)).toEqual(roles.slice(1).map((_, n) => (n % 2 ? "assistant" : "user")));
});
test("a page that comes back brings what was said, and it's used", async () => {
  const it = made(); it.say({ t: "hello", tz: "Asia/Tokyo", history: [{ user: "What's a good name for a cat?", assistant: "Biscuit." }] }); it.say({ t: "say", id: 1, text: "Another one?" }); await tick();
  expect(it.asked[0].messages.slice(1, 3).map(({ content }) => content)).toEqual(["What's a good name for a cat?", "Biscuit."]);
});
test("a question isn't lost to a cough while its words are slow to come, but is to a stop", async () => {
  for (const stopped of [false, true]) {
    const it = made({ voice: { listen: async (_: unknown, signal: AbortSignal) => { await tick(20); if (signal.aborted) throw new Error("gone"); return "What time is it?"; } } });
    it.say({ t: "open", id: 1 }); it.talk.sound(pcm); it.say({ t: "pause", id: 1 }); it.say({ t: "commit", id: 1 });
    if (stopped) it.say({ t: "stop", id: 1, text: "" });
    it.say({ t: "open", id: 2, over: true }); it.say({ t: "drop", id: 2 }); await tick(60);
    expect([stopped, it.asked.length]).toEqual([stopped, stopped ? 0 : 1]);
  }
});
test("talking without a pause for minutes loses nothing", async () => {
  let heard = 0; const it = made({ voice: { listen: async (sound: Int16Array) => { heard += sound.length; await tick(3); return "and so on"; } } });
  it.say({ t: "open", id: 1 }); let said = 0;
  for (let i = 0; i < 4200; i++) { it.talk.sound(pcm); said += 512; if (i % 100 === 99) { it.say({ t: "pause", id: 1 }); if (i % 300 !== 299) it.say({ t: "resume", id: 1 }); await tick(1); } }
  it.say({ t: "pause", id: 1 }); await tick(60); expect(heard).toBeGreaterThanOrEqual(said); expect(it.does("heard").at(-1).kind).toBe("words");
});
test("a long time talking is written down once, not over and over", async () => {
  const it = made({ hears: ["So the first part is this,", "and the second is that."] });
  it.say({ t: "open", id: 1 }); for (let i = 0; i < 700; i++) it.talk.sound(pcm); it.say({ t: "pause", id: 1 }); await tick(); it.say({ t: "resume", id: 1 }); it.talk.sound(pcm); it.say({ t: "pause", id: 1 }); await tick();
  expect(it.heard.at(-1)!.length).toBe(512); expect(it.does("heard").at(-1).text).toBe("So the first part is this, and the second is that.");
  expect(it.heard.length).toBeLessThan(5);
});

test("with the model away, it still says what's wrong with itself, if that was the question and the cluster knows", async () => {
  const knows = Object.assign(async () => "All up.", { why: async (question: string) => (/voice/.test(question) ? "I hear and speak with larynx, on node2, and it keeps crashing." : "") }), fails = Object.assign(async () => "", { why: async () => { throw new Error("gone"); } });
  for (const [cluster, text, says] of [[knows, "Why is your voice out?", "I hear and speak with larynx, on node2, and it keeps crashing."], [knows, "What time is it?", ""], [fails, "Why is your voice out?", ""], [null, "Why is your voice out?", ""]] as const) {
    const it = made({ tools: createTools({ cluster }), says: [new ModelError("nomodel", "")] }); it.say({ t: "say", id: 1, text }); await tick(20); expect([text, it.answer(), it.does("line").map(({ name }) => name)]).toEqual([text, says, says ? [] : ["nomodel"]]); expect(it.does("end")).toHaveLength(1);
  }
});
test("what a cluster holds is in the tool's answer, and the prompt is the same with one and without", async () => {
  const prompts = await Promise.all([createTools({ cluster: async () => "quill, carousel" }), createTools({ cluster: null })].map(async (tools) => { const it = made({ tools }); await tick(20); it.say({ t: "say", id: 1, text: "Tell me a story." }); await tick(10); return it.asked[0].messages[0].content; })); expect(prompts[0]).toBe(prompts[1]!);
});

test("everyday questions always receive the full tool list, and raw text tool calls never reach speech", async () => {
  let looked = "";
  const tools = createTools({ cluster: async (about) => { looked = about; return "All five machines are up."; } });
  // 1. Everyday question gets both tools, and a known raw call from model.ts is run instead of spoken
  const known = made({
    tools,
    says: [
      [{ call: { id: "", name: "look_at_machines", args: '{"about":"overview"}', raw: true } }],
      "Everything is up and running smoothly.",
    ],
  });
  known.say({ t: "say", id: 1, text: "Is everything okay?" }); await tick(20);
  expect(known.asked[0].tools.map((t: any) => t.function.name)).toEqual(["time_elsewhere", "look_at_machines"]);
  expect(looked).toBe("overview");
  expect(known.answer()).toBe("Everything is up and running smoothly.");
  expect(known.spoken.join(" ")).not.toContain("tool call");
  expect(known.spoken.join(" ")).not.toContain("function");
  known.talk.close();

  // 2. Unknown raw call (and malformed badCall) from model.ts asks once more with no tools
  for (const rawDelta of [[{ call: { id: "", name: "search_web", args: '{"q":"cats"}', raw: true } }], [{ badCall: true }]] as Delta[][]) {
    const unknown = made({ tools, says: [rawDelta, "Cats purr when they are content."] });
    unknown.say({ t: "say", id: 1, text: "Why do cats purr?" }); await tick(20);
    expect(unknown.asked).toHaveLength(2);
    expect(unknown.asked[1].tools).toEqual([]);
    expect(unknown.answer()).toBe("Cats purr when they are content.");
    expect(unknown.spoken.join(" ")).not.toContain("tool call");
    unknown.talk.close();
  }

  // 3. Raw call on the last round (round 5, after 5 tool calls) asks once more with no tools
  const rawLook: Delta[] = [{ call: { id: "", name: "look_at_machines", args: '{"about":"apps"}', raw: true } }];
  const lastRound = made({
    tools,
    says: [
      [{ call: { id: "1", name: "look_at_machines", args: "{}" } }],
      [{ call: { id: "2", name: "look_at_machines", args: "{}" } }],
      [{ call: { id: "3", name: "look_at_machines", args: "{}" } }],
      [{ call: { id: "4", name: "look_at_machines", args: "{}" } }],
      [{ call: { id: "5", name: "look_at_machines", args: "{}" } }],
      rawLook,
      "All five machines are healthy.",
    ],
  });
  lastRound.say({ t: "say", id: 1, text: "Check everything." }); await tick(30);
  expect(lastRound.asked).toHaveLength(7);
  expect(lastRound.asked[5].tools).toEqual([]);
  expect(lastRound.asked[6].tools).toEqual([]);
  expect(lastRound.answer()).toBe("All five machines are healthy.");
  expect(lastRound.spoken.join(" ")).not.toContain("tool call");
  lastRound.talk.close();
});
test("cutting a sentence never drops a number after node", async () => {
  const it = made({ says: ["Pantry is running smoothly on node 1. It has been up for two days."] });
  it.say({ t: "say", id: 1, text: "How is Pantry?" }); await tick(20);
  expect(it.answer()).toBe("Pantry is running smoothly on node 1. It has been up for two days.");
});
