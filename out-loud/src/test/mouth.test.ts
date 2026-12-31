// The page's end of a voice that's still speaking: sound in stretches, whose end nobody knows until it's there.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { createMouth } from "../src/page/mouth.js";
import { createResampler } from "../src/page/pcm.js";
import { madeUpTime, pass, realTime, speaker } from "./room.ts";

beforeAll(madeUpTime);
afterAll(realTime);
const RATE = 24000, TEXT = "one two three four five six seven eight nine ten";
// A mouth, what it was given to play, and what became of it. Each stretch is known by the sample in its middle.
function mouth({ rate = 48000 } = {}) {
  const audio = speaker(rate), laid: { at: number; until: number; from: number; name: number; gain: any }[] = [], done: string[] = [], starts: number[] = [];
  audio.createBufferSource = (() => { const it: any = { buffer: null, to: null, connect(to: any) { it.to = to; }, start(at: number, from = 0) { laid.push(it.laid = { at, until: at + it.buffer.duration - from, from: from + 0, name: Math.round(it.buffer.data[it.buffer.data.length >> 1] * 32768), gain: it.to.gain }); }, stop(at: number) { it.laid.until = Math.min(it.laid.until, at); } }; return it; }) as any;
  const mouth = createMouth(audio as any, { onStart: (_: number, at: number) => starts.push(at), onDone: (_: number, text: string) => done.push(text) });
  setInterval(() => mouth.tick(), 20);
  const sound = (name: number, seconds: number, how = {}) => ({ rate: RATE, pcm: new Int16Array(seconds * RATE).fill(name), more: true, ...how });
  return { mouth, laid, done, starts, sound, audio };
}
const said = (it: ReturnType<typeof mouth>) => it.mouth.said?.parts[0].done;

test("sound in stretches is the same samples as in one, in the speaker's rate, and still the same sound", () => {
  const wave = (rate: number, n: number) => Math.sin(2 * Math.PI * 440 * n / rate) / 3 + Math.sin(2 * Math.PI * 3100 * n / rate) / 6;
  for (const [from, to] of [[24000, 48000], [24000, 44100], [16000, 48000], [48000, 44100]]) {
    const pcm = Int16Array.from({ length: from / 4 }, (_, n) => 32768 * wave(from, n)), whole = createResampler(from, to)(pcm, true), step = createResampler(from, to), parts: number[] = [];
    for (let at = 0, size = 1; at < pcm.length; at += size, size = (size * 7) % 997 + 1) parts.push(...step(pcm.subarray(at, at + size), at + size >= pcm.length));
    expect(whole.length).toBe(to / 4); expect(parts).toEqual([...whole]); for (let n = 100; n < whole.length - 100; n++) if (Math.abs(whole[n] - wave(to, n)) > 2e-4) throw new Error(`${from} to ${to}: off at ${n}`);
  }
});
test("stretches meet on the very sample, at any rate, and the whole of it is played once", async () => {
  for (const rate of [48000, 44100, 24000]) {
    const it = mouth({ rate }), sizes = [0.08, 0.16, 0.3271, 0.64, 0.05, 0.64]; it.mouth.release(1);
    for (const [n, size] of sizes.entries()) { const how = it.sound(1000, size, { open: n % 2 === 0, about: 2 }); if (n) it.mouth.more(1, how); else it.mouth.add(1, TEXT, how); await pass(size * 300); }
    it.mouth.more(1, {}); it.mouth.end(1); await pass(3000);
    for (const [n, { at, until }] of it.laid.entries()) { expect(Math.abs(at * rate - Math.round(at * rate))).toBeLessThan(1e-6); if (n) expect(at).toBe(it.laid[n - 1].until); expect(until).toBeGreaterThan(at); }
    expect(it.laid.at(-1)!.until - it.laid[0].at).toBeCloseTo(sizes.reduce((a, b) => a + b), 2); expect(it.done).toEqual([TEXT]);
    // Each fade that stood by for a stretch that came in time is gone again; the last one had no need of one.
    expect(it.laid[0].gain.plan.filter(([at]: [number, number]) => at < it.laid.at(-1)!.until - 0.02)).toEqual([]);
  }
});
test("sound that comes late after a whole word is waited for, and what was said isn't said again", async () => {
  const it = mouth(); it.mouth.release(1); it.mouth.add(1, TEXT, it.sound(1000, 1, { about: 3 })); await pass(2500); expect(it.mouth.talking).toBe(false); const before = said(it)!; expect(before).toBeCloseTo(1 / 3, 1);
  it.mouth.more(1, it.sound(2000, 1)); expect(it.laid.map(({ name, from }) => [name, from])).toEqual([[1000, 0], [2000, 0]]); expect(it.laid[1].at - it.laid[0].until).toBeWithin(1.4, 1.6);
  await pass(500); expect(it.mouth.talking).toBe(true); expect(said(it)).toBeGreaterThan(before); it.mouth.end(1); await pass(3000); expect(it.done).toEqual([]);      // the end, but not of that piece yet
  it.mouth.more(1, {}); await pass(50); expect(it.done).toEqual([TEXT]);
});
test("sound that stops in the middle of a word fades out, and that word is said again once all of it is there", async () => {
  const it = mouth(); it.mouth.release(1); it.mouth.add(1, TEXT, it.sound(1000, 1, { about: 3 })); it.mouth.more(1, it.sound(2000, 0.4, { open: true }));
  const end = it.laid[1].until; expect(it.laid[0].gain.plan).toEqual([[end - 0.015, 1], [end, 0]]);
  await pass(2000); it.mouth.more(1, it.sound(3000, 0.4, { open: true })); expect(it.laid).toHaveLength(2);            // still half a word
  it.mouth.more(1, it.sound(4000, 0.4)); expect(it.laid.slice(2).map(({ name, from }) => [name, from])).toEqual([[2000, 0], [3000, 0], [4000, 0]]);
  expect(it.laid[2].at).toBeGreaterThan(end); expect(it.laid[3].at).toBe(it.laid[2].until); expect(it.laid[4].at).toBe(it.laid[3].until);
});
test("held while more of it comes, it goes on a little before where it stopped, to the end", async () => {
  const it = mouth(); it.mouth.release(1); it.mouth.add(1, TEXT, it.sound(1000, 1, { about: 3 })); await pass(830); it.mouth.hold(); const at = said(it)! * 3; expect(at).toBeCloseTo(0.8, 1);
  expect(it.laid[0].until).toBeLessThan(0.9 + performance.now() / 1000); it.mouth.more(1, it.sound(2000, 1)); it.mouth.more(1, it.sound(3000, 1, { more: false })); await pass(4000); expect(it.laid).toHaveLength(1);
  it.mouth.carryOn(); expect(it.laid.slice(1).map(({ name }) => name)).toEqual([1000, 2000, 3000]); expect(it.laid[1].from).toBeCloseTo(at - 0.3, 2);
  it.mouth.end(1); await pass(5000); expect(it.done).toEqual([TEXT]);
});
test("the words heard of a piece are counted by how long it's likely to be, then by how long it is", async () => {
  const it = mouth(); it.mouth.release(1); it.mouth.add(1, TEXT, it.sound(1000, 1, { about: 5 })); await pass(1000); expect(it.mouth.setAside(false)).toMatchObject({ id: 1, text: "one" });
  it.mouth.more(1, it.sound(2000, 4, { more: false })); it.mouth.takeUp(); await pass(4000); expect(it.mouth.stop()).toEqual([{ id: 1, text: "one two three four five six seven eight nine", k: 0, at: expect.any(Number) }]);
});
test("a piece that turns out longer than it seemed doesn't take back words that were lit", async () => {
  const it = mouth(); it.mouth.release(1); it.mouth.add(1, TEXT, it.sound(1000, 1, { about: 2 })); let last = 0;
  for (let n = 1; n < 5; n++) { for (let t = 0; t < 900; t += 50) { await pass(50); expect(said(it)!).toBeGreaterThanOrEqual(last); last = said(it)!; } it.mouth.more(1, it.sound(1000, 1)); }
});
test("with the line down, what has come is all there is, and only that was said", async () => {
  const it = mouth(); it.mouth.release(1); it.mouth.add(1, TEXT, it.sound(1000, 1, { about: 1.9 })); await pass(500); it.mouth.cutOff(); it.mouth.end(1); await pass(1000); expect(it.done).toEqual(["one two three four five"]);
});
