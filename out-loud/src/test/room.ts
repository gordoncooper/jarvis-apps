// The page's side and the server's side of a conversation, both real, in a room where time is made up: a person speaks
// in words, the line has a delay, and an hour passes in a second. Nothing here knows how turns are taken.
const realNow = setImmediate;
let now = 0, count = 0, timers: { at: number; n: number; run(): void; every?: number }[] = [];
const later = (run: any, ms = 0, args: unknown[] = [], every?: number) => { const timer = { at: now + Math.max(0, ms || 0), n: ++count, run: () => run(...args), every }; timers.push(timer); return timer; };
const never = (timer: any) => { timers = timers.filter((each) => each !== timer); };
const kept = { performance: globalThis.performance, setTimeout, clearTimeout, setInterval, clearInterval, WebSocket: globalThis.WebSocket };
export function madeUpTime() {
  Object.assign(globalThis, { setTimeout: (run: any, ms: number, ...args: unknown[]) => later(run, ms, args), clearTimeout: never, setInterval: (run: any, ms: number) => later(run, ms, [], ms), clearInterval: never });
  Object.defineProperty(globalThis, "performance", { value: { now: () => now }, configurable: true });
}
export function realTime() { Object.assign(globalThis, { ...kept, performance: undefined }); Object.defineProperty(globalThis, "performance", { value: kept.performance, configurable: true }); }
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise<void>((done) => realNow(done)); };
export async function pass(ms: number) {
  const end = now + ms;
  for (;;) {
    const next = timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at || a.n - b.n)[0];
    if (!next) break;
    now = Math.max(now, next.at);
    if (next.every) { next.at += next.every; next.n = ++count; } else never(next);
    next.run(); await settle();
  }
  now = end; await settle();
}
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((done, gone) => { if (signal.aborted) return gone(new Error("gone")); const timer = setTimeout(done, ms); signal.addEventListener("abort", () => { clearTimeout(timer); gone(new Error("gone")); }); });

// ---- what the browser has

// What's laid down for a value, by time.
const param = () => ({ value: 1, plan: [] as [number, number][], cancelScheduledValues(from: number) { this.plan = this.plan.filter(([at]) => at < from); }, setValueAtTime(to: number, at: number) { this.plan.push([at, to]); }, linearRampToValueAtTime(to: number, at: number) { this.plan.push([at, to]); }, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
const node = () => ({ gain: param(), frequency: param(), out: null as unknown, connect(to: any) { this.out = to; return to; }, disconnect() { this.out = null; }, start() {}, stop() {}, getFloatTimeDomainData(wave: Float32Array) { wave.fill(0); } });
export function speaker(sampleRate = 16000) {
  const sounds: { at: number; from: number; until: number; name: string; long: number; text: number; words?: number[] }[] = [], taps: number[] = [];
  // Speech that comes in stretches is one sound here, if each begins on the very sample the last one ended on.
  const lay = (at: number, from: number, { duration, name, data = [] }: any) => {
    const [text = 0, start = 0, long = duration * 1000] = Array.from(data.slice(0, 3), (x: number) => Math.round(x * 32768)), last = sounds.at(-1);
    if (last && start && !from && last.text === text && Math.abs(at - last.until) < 1e-9) { last.until = at + duration; return last; }
    sounds.push({ at, from: from + start / 1000, until: at + duration - from, name, long: long / 1000, text }); return sounds.at(-1)!;
  };
  return {
    sounds, taps, destination: node(), outputLatency: 0, sampleRate,
    get currentTime() { return now / 1000; },
    createGain: node, createAnalyser: node,
    createOscillator: () => ({ ...node(), start: () => taps.push(now) }),
    createBuffer: (_: number, length: number, rate: number) => { const data = new Float32Array(length); return { duration: length / rate, name: "", data, getChannelData: () => data }; },
    createBufferSource() { let sound: (typeof sounds)[number]; const it = { ...node(), buffer: null as any, start: (at: number, from = 0) => { sound = lay(at, from, it.buffer); }, stop: (at: number) => { sound.until = Math.min(sound.until, at); } }; return it; },
  };
}

// ---- the room

// stream: the seconds of speech its voice sends at a time. 0: a whole piece at once.
// takes: what's said while its speaker sounds is heard by nobody, as with an echo canceller that takes both. least: how long the shortest word is, in ms.
// chosen: what the device's page offers, and may change at any time.
export interface Chosen { asked: number; doze: number; pause: number }
export interface Pace { delay: number; hear: number; first: number; words: number; speak: number; stream: number }
export async function room({ reply = (_said: string): string => "Right you are. I don't know much more about that one, but ask me something else and I'll try.", pace: given = {} as Partial<Pace>, chosen = {} as Partial<Chosen>, waits = undefined as undefined | { still: number; late: number }, beside = null as any, house = null as any, takes = false, least = 160 } = {}) {
  if (!beside) { now += 1000; timers = []; }
  const { createConversation } = await import("../src/server/conversation.ts"), { createTalk, USUAL } = await import("../src/page/talk.js"), { createLink } = await import("../src/page/link.js"), { LINES } = await import("../src/page/lines.js"), { createAloud } = await import("../src/server/aloud.ts");
  // `beside`: another device in the same room, on the same server. Each hears the person, and the other.
  const shared = beside?.shared ?? { words: [""], lengths: [0], whole: [], theirs: new Set(), script: [], speakers: [], aloud: createAloud(), texts: [""] };
  const pace: Pace = { delay: 10, hear: 120, first: 250, words: 45, speak: 0.35, stream: 0, ...given }, { words, lengths, whole, theirs, texts, aloud } = shared as { words: string[]; lengths: number[]; whole: number[]; theirs: Set<number>; texts: string[]; aloud: any }, asked: string[][] = [], voice = { off: false }, busy = { model: 0, voice: 0 }, line = { up: true, frozen: false };
  const talks = (send: any) => createConversation({
    waits, tools: [], send, aloud, house,
    voice: {
      pace: () => ({ pace: pace.speak, flows: false }), takes: (text: string) => text.length / 15, up: async () => true,
      // It hears a word when most of it is there: each sample is the number of the word it belongs to.
      async listen(pcm: Int16Array, signal: AbortSignal) {
        const heard = new Map<number, number>(); for (let i = 0; i < pcm.length; i += 512) if (pcm[i]) heard.set(pcm[i], (heard.get(pcm[i]) ?? 0) + 32); for (const [word, ms] of heard) whole[word] = Math.max(whole[word] ?? 0, ms / lengths[word]);
        await wait(pace.hear, signal); if (voice.off) throw new Error("voice said 500");
        // Where one voice breaks into another's sentence, it writes a new one.
        const said = [...heard].filter(([word, ms]) => ms >= lengths[word] / 2).map(([word]) => word);
        return said.map((word, n) => words[word] + (n + 1 < said.length && theirs.has(word) !== theirs.has(said[n + 1]) && !/[.!?]$/.test(words[word]) ? "." : "")).join(" ").replace(/,\./g, ".");
      },
      async *speak(text: string, { signal }: { signal: AbortSignal }) {
        const seconds = Math.max(0.4, text.length / 15), name = texts.push(text) - 1, size = pace.stream || seconds; busy.voice++;
        try { for (let at = 0; at < seconds; at += size) { const long = Math.min(size, seconds - at); await wait(long * pace.speak * 1000, signal); const pcm = new Int16Array(Math.round(long * 16000)); pcm.set([name, Math.round(at * 1000), Math.round(seconds * 1000)]); yield { rate: 16000, pcm }; } } finally { busy.voice--; }
      },
    },
    model: { up: async () => "ok", async *think(messages, tools, signal) {
      asked.push(messages.map(({ content }) => content ?? "")); let answer = reply(asked.at(-1)!.at(-1)!);
      // It writes down what follows "that", where it may.
      const rawSaid = asked.at(-1)!.at(-1)!.split("\n\n(")[0];
      if (tools.some((tool: any) => tool.function.name === "remember") && (/remember that /i.test(rawSaid) || /No, on \w+day/i.test(rawSaid))) { await wait(pace.first, signal); yield { call: { id: "", name: "remember", args: JSON.stringify({ line: /No, on/.test(rawSaid) ? `The bins go out on ${rawSaid.match(/\w+day(?=\.$)/)![0]}.` : rawSaid.replace(/^.*? that /, "") }) } }; return; }
      busy.model++; try { await wait(pace.first, signal); for (const text of answer.match(/\S+\s*/g) ?? []) { yield { text }; await wait(1000 / pace.words, signal); } } finally { busy.model--; }
    } },
  } as any);
  const sockets = new Set<any>();
  (globalThis as any).location = { protocol: "http:", host: "home" };
  (globalThis as any).WebSocket = class {
    readyState = 0; onopen: any; onmessage: any; onclose: any; far: any = null;
    constructor() { sockets.add(this); setTimeout(() => { if (this.readyState === 3) return; if (!line.up) return this.close(); this.readyState = 1; this.far = talks((message: any, sound: any) => { this.down(JSON.stringify(sound ? { ...message, rate: sound.rate } : message)); if (sound) this.down(sound.pcm.slice().buffer); }); this.onopen(); this.well(); }, 2 * pace.delay); }
    // As server.ts does, every ten seconds.
    well() { if (this.readyState !== 1) return; this.down('{"t":"needs","needs":{"model":"ok","voice":"ok","cluster":true}}'); setTimeout(() => this.well(), 10_000); }
    down(data: unknown) { setTimeout(() => { if (this.readyState === 1 && !line.frozen) this.onmessage({ data }); }, pace.delay); }
    send(data: any) { const copy = typeof data === "string" ? JSON.parse(data) : data.slice(); setTimeout(() => { if (this.readyState === 1 && !line.frozen) copy.t ? this.far.message(copy) : this.far.sound(copy); }, pace.delay); }
    close() { if (this.readyState === 3) return; this.readyState = 3; sockets.delete(this); this.far?.close(); if (line.frozen) setTimeout(() => this.onclose(), 60_000); else this.onclose(); }
  };
  const audio = speaker(), clips = Object.fromEntries(Object.entries(LINES).map(([name, text]) => [name, { duration: Math.max(0.4, text.length / 15), name }]));
  const link = createLink((message: any) => talk.receive(message), (up: boolean) => talk.line(up));
  const talk = createTalk({ audio, link, clips, chosen: chosen = { ...USUAL, ...chosen } } as any);
  talk.deafen(false); link.start(talk.greeting); setInterval(() => talk.tick(), 100);
  type Script = { until: number; word: number; p: number }[];
  // A television, which talks whenever nobody else does.
  const NEWS = ["In other news the prime minister said nothing new today.", "Rain is moving in from the west, with gales later on.", "She never told him where the letter was.", "And that brings us to the football."];
  let tv: { gap: number; loud: number; said: number; script: Script; news: string[] } | null = null;
  const lay = (to: Script, at: number, words_: string) => { for (const word of words_.split(" ")) { words.push(word); theirs.add(words.length - 1); lengths.push(Math.max(160, 60 * word.length)); to.push({ until: (at += lengths.at(-1)!), word: words.length - 1, p: 0.95 }); } return at; };
  const telly = () => {
    if (!tv) return undefined;
    while (tv.script.length && tv.script[0].until <= now) tv.script.shift();
    if (!tv.script.length) { const end = lay(tv.script, now, tv.news[tv.said++ % tv.news.length]); tv.script.push({ until: end + tv.gap, word: 0, p: 0.02 }); }
    return tv.script[0];
  };
  // What the other device is saying just now, word by word.
  shared.speakers.push(audio);
  const other = () => {
    for (const each of shared.speakers) if (each !== audio) for (const sound of each.sounds) if (sound.at <= now / 1000 && now / 1000 < sound.until) {
      const text: string = LINES[sound.name as "hello"] ?? texts[sound.text], [part, letters] = [(now / 1000 - sound.at + sound.from) / sound.long, text.length];
      sound.words ??= text.split(" ").map((word) => { lengths.push(Math.max(60, ((word.length / letters) * sound.long) * 1000)); return words.push(word) - 1; });
      let so = 0; const at = text.split(" ").findIndex((word) => (so += word.length + 1) / (letters + 1) > part); return { word: sound.words[at], p: 0.95 };
    }
  };
  setInterval(() => { const script: Script = shared.script; while (script.length && script[0].until <= now) script.shift(); const news = other() ?? telly(), bit = script[0]?.word || (script[0]?.p ?? 0) > 0.5 ? script[0] : news ?? script[0]; talk.frame({ p: bit?.p ?? 0.02, echo: false, level: bit?.word ? (bit === news ? tv?.loud ?? 0.1 : 0.1) : 0.001, pcm: new Int16Array(512).fill(takes && audio.sounds.some(({ at, until }) => at <= now / 1000 && now / 1000 < until) ? 0 : bit?.word ?? 0) }); }, 32);
  const until = async (what: () => unknown, most = 30_000) => { for (const end = now + most; now < end; ) { if (what()) return true; await pass(16); } return false; };
  await pass(200);
  return {
    talk, audio, asked, pace, voice, busy, until, shared, chosen: chosen as Chosen,
    // Words at about the speed people say them; a number is that many ms of quiet, a negative one of noise.
    async say(...bits: (string | number)[]) {
      let at = now; const script: Script = (shared.script = []);
      const add = (ms: number, p: number, word = 0) => { at += ms; script.push({ until: at, word, p }); };
      for (const bit of bits) if (typeof bit === "number") add(Math.abs(bit), bit < 0 ? 0.95 : 0.02); else for (const word of bit.split(" ")) { words.push(word); lengths.push(Math.max(least, 60 * word.length)); add(lengths.at(-1)!, 0.95, words.length - 1); }
      await pass(at - now);
    },
    // Turns the television on, with this much quiet between sentences and this loud (a person is 0.1), or off.
    tv(gap: number | null, loud = 0.1, news = NEWS) { tv = gap === null ? null : { gap, loud, said: 0, script: [], news }; },
    line: { drop() { line.up = false; for (const socket of [...sockets]) socket.close(); }, back() { line.up = true; }, freeze() { line.frozen = true; line.up = false; }, thaw() { line.frozen = false; line.up = true; } },
    speaks: () => until(() => talk.now.state === "speaking"),
    quiet: (most?: number) => until(() => talk.now.floor === "free" && !talk.said && talk.now.state !== "hearing", most),
    // How much of each word ever reached the recogniser, from the first they said.
    get whole() { return Array.from({ length: words.length - 1 }, (_, n) => Math.min(1, whole[n + 1] ?? 0)); },
    get log() { return talk.log.filter(({ asked }: any) => asked).map(({ asked, answer }: any) => [asked, answer]); },
  };
}

// The same talk every time, at random: things to ask about, a number from 0 to 1, and one of a list.
export const THINGS = "apple brush candle drum engine fence garden hammer island jacket kettle ladder mirror needle oven parcel quilt ribbon saddle tunnel umbrella violin window yogurt zipper anchor basket carpet dagger eagle feather goblet harbour igloo jungle kitten lantern magnet nephew orchard pillow quarry rocket shovel ticket uncle velvet walrus".split(" ");
export const chance = (seed: number) => { const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647; return { random, pick: <T>(list: T[]) => list[Math.floor(random() * list.length)] }; };
