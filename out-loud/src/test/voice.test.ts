// The voice server as the app hears it: speech that's still being made, engines that break off, and voices to choose from.
import { afterAll, describe, expect, test } from "bun:test";
import { createUnwav, createWords, gather, type Sound, unwav, wav } from "../src/server/sound.ts";
import { called, createVoice, rest } from "../src/server/voice.ts";
import { PACES, type Paces, standin } from "./standin.ts";

const { server: behind, paces, log } = standin(structuredClone(PACES)), at = `http://127.0.0.1:${behind.port}`, never = new AbortController().signal;
afterAll(() => behind.stop(true));
const set = (more: Partial<Paces> = {}) => { Object.assign(paces, structuredClone(PACES), { speak: 0.1 }, more); log.length = 0; };
const asked = () => log.filter(({ what }) => what === "speak");
// What it makes of a text, and what comes of it: each stretch, when it came, and how it ended.
const whole = async (text: string) => { const { pcm } = unwav(new Uint8Array(await (await fetch(`${at}/whole`, { method: "POST", body: JSON.stringify({ input: text }) })).arrayBuffer())); return pcm; };
async function hear(voice: ReturnType<typeof createVoice>, text: string, how: object = {}) {
  const began = performance.now(), got: (Sound & { ms: number })[] = []; let wrong = "", until = began;
  // The page plays it at once, and has this much left.
  try { for await (const sound of voice.speak(text, { signal: never, lead: () => (until - performance.now()) / 1000, ...how })) { got.push({ ...sound, ms: performance.now() - began }); until = Math.max(until, performance.now()) + sound.pcm.length / sound.rate * 1000; } } catch (error) { wrong = (error as Error).message; }
  const { pcm } = await gather((async function* () { yield* got; })());
  return { got, pcm, wrong, ms: performance.now() - began };
}
const loud = (pcm: Int16Array) => pcm.reduce((most, x) => Math.max(most, Math.abs(x)), 0), tone = (ms: number, rate = 24000) => Int16Array.from({ length: (ms * rate) / 1000 }, (_, i) => 9000 * Math.sin(i / 9));
// Where a stretch of speech is in the whole of it, by its samples; -1 if they aren't all there, one behind the other.
const inside = (all: Int16Array, part: Int16Array) => { for (let from = 0; from + part.length <= all.length; from++) { let n = 0; while (n < part.length && all[from + n] === part[n]) n++; if (n === part.length) return from; } return -1; };
const TEXT = "Everything goes in at once, so you're free until it's done.";

describe("a WAV", () => {
  test("that was streamed, with no length in its header, is read to its end, however it's cut", () => {
    for (const length of [0, 0xffffffff, 4800]) for (const size of [1, 7, 44, 50, 1000, 9999]) {
      const bytes = wav(tone(100), 24000), read = createUnwav(), got: number[] = []; new DataView(bytes.buffer).setUint32(40, length, true);
      for (let from = 0; from < bytes.length; from += size) got.push(...read.push(bytes.subarray(from, from + size), from + size >= bytes.length));
      expect([length, size, read.rate, read.broken, got.length]).toEqual([length, size, 24000, false, 2400]); expect(got).toEqual([...tone(100)]);
    }
    expect(() => unwav(new Uint8Array(100))).toThrow("not a WAV file");
  });
  test("whose engine broke off says so behind the sound, and none of that is played", () => {
    const bytes = Buffer.concat([wav(tone(100), 24000), Buffer.from('{"error":{"message":"rpc error"}}\n')]); bytes.fill(255, 40, 44);
    for (const size of [3, 1000, 4840, 9999]) { const read = createUnwav(), got: number[] = []; for (let from = 0; from < bytes.length; from += size) got.push(...read.push(bytes.subarray(from, from + size), from + size >= bytes.length)); expect([size, read.broken, got.length]).toEqual([size, true, 2400]); }
  });
});

describe("where the words are", () => {
  // Milliseconds of sound and of quiet, in turn.
  const spoken = (...ms: number[]) => new Int16Array(ms.flatMap((each, n) => [...(n % 2 ? new Int16Array(each * 24) : tone(each))])), ms = ({ pcm }: Sound) => pcm.length / 24;
  const words = (...ms: number[]) => { const it = createWords(24000); it.push(spoken(...ms)); return it; };
  test("a stretch ends in the quiet between two words, not in the one inside a word, and is more than a word", () => {
    const it = words(900, 80, 300, 150, 200, 90, 100); expect(ms(it.take(false))).toBeWithin(1400, 1430); expect(it.open).toBe(false); expect(ms(it.take(false))).toBe(0); expect(ms(it.end(true))).toBeWithin(390, 420);
    const one = words(300, 200, 400); expect(ms(one.take(false))).toBe(0); one.push(spoken(400, 200, 50)); expect(ms(one.take(false))).toBeWithin(1450, 1500); expect(words(900, 80, 300).take(false).pcm.length).toBe(0);
  });
  test("a word that's begun is gone on with, to its end if that's there", () => {
    const it = words(500); it.take(true); it.push(spoken(300)); expect(it.take(false)).toMatchObject({ open: true }); it.push(spoken(200, 200, 100)); const { pcm, open } = it.take(false); expect(open).toBe(false); expect(pcm.length / 24).toBeWithin(390, 420);
  });
  test("the quiet in front goes, and a faint sound that stands alone in it", () => {
    const it = createWords(24000), faint = tone(50).map((x) => x / 20); it.push(new Int16Array(3000)); it.push(faint); it.push(new Int16Array(6000)); expect(it.there).toBe(0); it.push(spoken(500)); expect(ms(it.take(true))).toBeWithin(490, 520);
    expect(ms(words(0, 100, 500).take(true))).toBeWithin(490, 520);
  });
  test("a pause it has waited through isn't made again", () => {
    const go = (waited: number) => { const it = words(900, 120); it.take(false); it.push(spoken(0, 300, 900)); return ms(it.take(true, waited)); }; expect(go(0)).toBeGreaterThan(1200); expect(go(2)).toBeWithin(980, 1020); expect(go(0.1)).toBeWithin(1130, 1190);
  });
  test("a word that's begun and never finished fades out, and one that isn't begun isn't said", () => {
    const it = words(500); expect(it.take(true)).toMatchObject({ open: true }); const { pcm, open } = it.end(false); expect([open, pcm.at(-1)]).toEqual([false, 0]); expect(loud(pcm.subarray(-48))).toBeLessThan(1500); expect(loud(pcm)).toBeGreaterThan(5000);
    expect(ms(words(500).end(false))).toBe(0); expect(ms(words(300, 200, 400).end(false))).toBeWithin(480, 500);
  });
});

describe("speech", () => {
  test("is asked for by name, and loses the quiet around it, whether it comes at once or bit by bit", async () => {
    for (const stream of [0, 0.02]) {
      set({ stream }); const { pcm, wrong } = await hear(createVoice(at), TEXT), all = await whole(TEXT);
      expect(wrong).toBe(""); expect(asked()).toMatchObject([{ text: TEXT, model: "speak", voice: undefined }]);
      expect(inside(all, pcm) / 16).toBeWithin(225, 251); expect((all.length - pcm.length) / 16).toBeWithin(200, 300); expect(loud(all.subarray(inside(all, pcm) + pcm.length))).toBeLessThan(400);
    }
  });
  test("is heard from its first sound on, while the rest is still being made", async () => {
    set({ stream: 0.05 }); const voice = createVoice(at), { got, ms } = await hear(voice, TEXT);
    expect(got[0].ms).toBeLessThan(ms * 0.55); expect(got.length).toBeGreaterThan(2); expect(voice.pace()).toMatchObject({ flows: true });
    // Nor does it ever run dry on the way, though this voice sends twice as much each time, and takes twice as long.
    set({ stream: 0.05, speak: 0.6 }); for (const each of [got, (await hear(createVoice(at), TEXT)).got]) { let until = each[0].ms; for (const { ms, pcm } of each) { expect(ms).toBeLessThanOrEqual(until + 30); until += pcm.length / 16; } }
    set(); const all = createVoice(at); await hear(all, TEXT); expect(all.pace().flows).toBe(false);
  });
  test("that comes slower than it plays stops only between words, and leaves out no word", async () => {
    for (const [speak, text] of [[1.3, "It's the one on the left, at the back of the shed."], [2.5, "It's on the left, at the back of the shed."]] as const) {
      set({ stream: 0.05, speak }); const { got } = await hear(createVoice(at), text), all = await whole(text); let from = 0, until = Infinity;
      for (const [n, { pcm, ms, open }] of got.entries()) {
        const here = inside(all.subarray(from), pcm); expect([speak, n, here >= 0]).toEqual([speak, n, true]);
        // What's left out between two is quiet it has waited through already.
        if (n) expect(loud(all.subarray(from, from + here))).toBeLessThan(400);
        if (n && got[n - 1].open) expect(ms).toBeLessThan(until); if (!open) expect(loud(pcm.subarray(-160))).toBeLessThan(700);
        from += here + pcm.length; until = Math.max(n ? until : 0, ms) + pcm.length / 16;
      }
      expect(loud(all.subarray(from))).toBeLessThan(700);
    }
  }, 20_000);
  test("without a pause, in two halves each time, a little slower than it plays, waits until it will last to the end", async () => {
    const steady = Bun.serve({ port: 0, fetch: () => new Response(new ReadableStream({ async start(out) { const head = wav(tone(100, 16000), 16000); head.fill(255, 40, 44); out.enqueue(head.slice(0, 44)); for (let n = 0; n < 20; n++) { const bytes = new Uint8Array(tone(100, 16000).buffer); await Bun.sleep(150); out.enqueue(bytes.slice(0, 1600)); await Bun.sleep(3); out.enqueue(bytes.slice(1600)); } out.close(); } })) });
    const { got } = await hear(createVoice(`http://127.0.0.1:${steady.port}`), "It's a word that never ends, they say."); void steady.stop(true); let until = got[0].ms; expect(got.length).toBeGreaterThan(2); expect(got[0].ms).toBeLessThan(2500);
    for (const { ms, pcm } of got) { expect(ms).toBeLessThan(until + 30); until += pcm.length / 16; }
  });
  test("is asked for with a limit, that leaves each sentence room enough, and everything it's asked for has one", async () => {
    set(); const voice = createVoice(at); for (const text of ["Yes.", TEXT, `${TEXT} ${TEXT} ${TEXT}`]) { const { pcm } = await hear(voice, text), { limit } = asked().at(-1) as any, seconds = pcm.length / 16000; expect([text, limit > seconds + 2, limit < 3.3 * seconds + 4]).toEqual([text, true, true]); }
    set({ stream: 0.02, speak: 0.3, breaks: 1 }); await hear(voice, TEXT); expect(asked()).toHaveLength(2); for (const { limit } of asked() as any[]) expect(limit).toBeWithin(3, 17);
  });
  test("that goes on for minutes, past the end of its sentence, is cut, and so is one that stops at its limit", async () => {
    for (const obeys of [false, true]) {
      const forever = Bun.serve({ port: 0, fetch: async (request) => { const { signal } = request, { max_new_tokens: steps } = ((await request.json()) as any).params, most = obeys ? steps / 12.5 : Infinity; return new Response(new ReadableStream({ async start(out) { const head = wav(tone(100, 16000), 16000); head.fill(255, 40, 44); out.enqueue(head); for (let so = 0.1; !signal.aborted && so < most; so += 0.5) { out.enqueue(new Uint8Array(tone(Math.min(500, (most - so) * 1000), 16000).buffer)); await Bun.sleep(5); } out.close(); } })); } });
      // Nor does that tell how fast this voice speaks.
      const voice = createVoice(`http://127.0.0.1:${forever.port}`), before = voice.takes(TEXT), { pcm, wrong } = await hear(voice, TEXT); expect(wrong).toBe(""); expect(pcm.length / 16000).toBeWithin(5, 14); expect([obeys, voice.takes(TEXT)]).toEqual([obeys, before]); void forever.stop(true);
    }
  });
});

describe("an engine that breaks off", () => {
  test("is asked for the rest, from the word it was at", async () => {
    for (const how of ["error", "end"]) {
      set({ stream: 0.02, speak: 0.3, breaks: 1, how }); const { got, wrong } = await hear(createVoice(at), TEXT), [first, second] = asked().map(({ text }) => text as string);
      expect([how, wrong, first]).toEqual([how, "", TEXT]); expect(TEXT).toEndWith(second); expect(second.length).toBeWithin(20, TEXT.length); expect(asked()).toHaveLength(2);
      // The sound it broke off in fades out.
      for (const { pcm, open } of got) if (!open) expect(Math.abs(pcm.at(-1)!)).toBeLessThan(500);
    }
  });
  test("without a sound is asked once more, and then it's out", async () => {
    set({ stream: 0.02, mute: [""] }); const { got, wrong } = await hear(createVoice(at), TEXT); expect([got.length, asked().length, wrong]).toEqual([0, 2, "voice sent no sound"]);
    set({ stream: 0.02, mute: [""], how: "end" }); expect((await hear(createVoice(at), TEXT)).wrong).toBe("voice sent no sound");
    set({ off: ["speak"] }); expect((await hear(createVoice(at), TEXT)).wrong).toBe("voice said 500");
  });
  test("what's left starts with a word, at a comma where it stopped to breathe", () => {
    expect(rest(TEXT, 0, true)).toBe(TEXT); expect(rest(TEXT, 0.4, true)).toBe("so you're free until it's done."); expect(rest(TEXT, 0.4, false)).toBe("once, so you're free until it's done.");
    expect(rest(TEXT, 0.6, false)).toBe("you're free until it's done."); expect(rest("Yes. It's here.", 0.02, true)).toBe("Yes. It's here."); expect(rest(TEXT, 1, true)).toBe("");
  });
});

describe("voices to choose from", () => {
  const voices = ["speak-one /clips/old_tom.wav", "speak-two ann+x.6", "speak-one zoe"];
  test("are what the server lists, by the names people would give them", async () => {
    set({ voices }); const voice = createVoice(at); await voice.list();
    expect(voice.speakers).toEqual([{ id: "speak-two ann+x.6", name: "Ann", model: "speak-two" }, { id: "speak-one /clips/old_tom.wav", name: "Old Tom", model: "speak-one" }, { id: "speak-one zoe", name: "Zoe", model: "speak-one" }]);
    await hear(voice, "Yes.", { voice: "speak-one zoe" }); expect(asked()).toMatchObject([{ model: "speak-one", voice: "zoe" }]);
    set(); const none = createVoice(at); await none.list(); expect(none.speakers).toEqual([]); expect(called("grey_ada")).toBe("Grey Ada");
  });
  test("one that fails is answered by the server's own, also for the next piece, unless only that voice will do", async () => {
    set({ voices, mute: ["zoe"] }); const voice = createVoice(at), zoe = { voice: "speak-one zoe" }; await voice.list();
    expect((await hear(voice, TEXT, zoe)).pcm.length).toBeGreaterThan(16000); await hear(voice, TEXT, zoe);
    expect(asked().map(({ model }) => model)).toEqual(["speak-one", "speak", "speak"]);
    expect((await hear(voice, TEXT, { ...zoe, strictly: true })).got).toEqual([]); expect(asked().at(-1)).toMatchObject({ voice: "zoe" });
    await expect(gather(voice.speak(TEXT, { signal: never, voice: "speak-one gone", strictly: true }))).rejects.toThrow("no such voice"); await hear(voice, TEXT, { voice: "speak-one gone" }); expect(asked().at(-1)).toMatchObject({ model: "speak" });
  });
});

test("a turn is sent as a file, for the model named transcribe", async () => {
  let got: any, answer = () => Response.json({ text: " Hello. " }); const ears = Bun.serve({ port: 0, async fetch(request) { const form = await request.formData(); got = [form.get("model"), unwav(new Uint8Array(await (form.get("file") as Blob).arrayBuffer()))]; return answer(); } }), voice = createVoice(`http://127.0.0.1:${ears.port}`);
  expect(await voice.listen(tone(100, 16000), never)).toBe("Hello."); expect(got).toEqual(["transcribe", { rate: 16000, pcm: tone(100, 16000) }]);
  answer = () => new Response("Secret words, said aloud."); await expect(voice.listen(tone(100), never)).rejects.toThrow("isn't JSON");
  answer = () => new Response("no", { status: 500 }); await expect(voice.listen(tone(100), never)).rejects.toThrow("voice said 500"); void ears.stop(true);
});
