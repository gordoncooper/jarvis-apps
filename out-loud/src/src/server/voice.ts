// The `voice` need: an OpenAI-compatible server whose models are named `transcribe` and `speak`.
import { createUnwav, createWords, type Sound, wav } from "./sound.ts";

// A voice the server lists, and what to ask it for. Its own has no name.
export interface Speaker { id: string; name: string; model: string; voice?: string; language?: string }
const OWN: Speaker = { id: "", name: "", model: "speak" };

const LISTED = 60_000, UNWELL = 30_000;           // how long its list holds, and how long a voice that failed is left alone
const LETTER = 1 / 16;                            // seconds, until it's known how fast a voice speaks
const JITTER = 0.05, TOGETHER = 20;               // seconds to spare on the way to the page; ms between what was sent at once
const STEPS = 12.5;                               // what an engine that counts its sound in steps calls a second of it

const reply = async (answer: Response) => {
  if (!answer.ok) throw new Error(`voice said ${answer.status}`);
  return answer;
};

// A voice's name as a person would read it: "/clips/old_tom.wav" and "old_tom+gravel.6" are both Old Tom.
export const called = (voice: string) =>
  voice.split("+")[0]!.split("/").pop()!.replace(/\.\w+$/, "").replace(/[_-]+/g, " ").trim().replace(/(^| )\p{Ll}/gu, (c) => c.toUpperCase()) || voice;

// What's left to say of a text when this much of it has been heard, from the start of a word: one said twice is better
// than one that's missing. `pause`: it stopped between words, which is most likely at a comma.
export function rest(text: string, part: number, pause: boolean): string {
  const heard = part * text.length; let best = 0, least = heard;
  if (heard) for (const { index } of [...text.matchAll(/(?<=\s)\S/g), { index: text.length }]) {
    const off = index > heard ? (pause ? 1.5 : 4) * (index - heard) : heard - index, miss = off - (pause && /[,;:.!?]\s+$/.test(text.slice(0, index)) ? Math.min(12, heard) : 0);
    if (miss < least) { least = miss; best = index; }
  }
  return text.slice(best);
}

// `lead`: seconds of sound the page still has, below zero for as long as it has been waiting.
export interface Saying { voice?: string; signal: AbortSignal; lead?: () => number }
// How a request went: how much of the text was heard, whether it stopped between words, and what was wrong.
interface Went { part: number; pause: boolean; wrong?: string; slow?: boolean }

export function createVoice(address: string) {
  let speakers: Speaker[] = [], asked = -Infinity, speaking = 0;
  const unwell = new Map<string, number>();
  // By voice, lately: how long it's waited for, for a second of speech that then goes on without a stop; whether it's heard
  // well before it's through, so that a longer piece starts no later; seconds a letter takes it; and how loud it gets.
  const ways = new Map<string, { pace: number; flows: boolean; letter: number; loudest?: number }>();
  const way = ({ id }: Speaker) => { let it = ways.get(id); if (!it) ways.set(id, (it = { pace: 0.4, flows: false, letter: LETTER })); return it; };
  const find = (id = "") => speakers.find((each) => each.id === id) ?? OWN;

  // One request. Its sound comes as soon as it can be played without running dry, and else whole words at a time.
  async function* ask(one: Speaker, text: string, { signal, lead = () => 0 }: Saying): AsyncGenerator<Sound, Went> {
    const its = way(one), stop = new AbortController(), began = performance.now(), read = createUnwav(), seconds = text.length * its.letter;
    // One that misses the end of its sentence may go on for minutes, and everyone else waits for it, whoever hangs up. Its
    // limit is a little more than what's listened to, so that it's known for one of those.
    const most = 3 + 2.5 * seconds, limit = Math.ceil(1.05 * most * STEPS);
    // Several times what it lately took, and what may still be in front of it: past that they'd rather read.
    let timer = setTimeout(() => stop.abort(), Math.min(12_000, 4000 + seconds * its.pace * 4000));
    let words = createWords(0), first = 0, last = 0, longest = 0, wait = 0, endless = false, wrong: string | undefined;
    try {
      const { voice, language, model } = one;
      const { body } = await reply(await fetch(`${address}/v1/audio/speech`, {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.any([signal, stop.signal]),
        // A server may keep a file of an answer it doesn't stream. One that doesn't know the limit takes no notice of it.
        body: JSON.stringify({ model, voice, language, input: text, response_format: "wav", stream: true, params: { max_new_tokens: String(limit) } }),
      }));
      for await (const bytes of body!) {
        const pcm = read.push(bytes), now = performance.now();
        if (!pcm.length) continue;
        if (!first) { words = createWords(read.rate, its.loudest); first = now; }
        // Played from the first sound on, it would have run dry by this much here.
        wait = Math.max(wait, (now - began) / 1000 - words.given - words.there);
        if (last && now - last > TOGETHER) longest = Math.max(longest, (now - last) / 1000);
        last = now; clearTimeout(timer); timer = setTimeout(() => stop.abort(), Math.max(4000, longest * 3000));
        words.push(pcm);
        // What there has to be, for the page not to run dry: an engine may send twice as much each time, and take twice as
        // long for it; and one that's slower than it plays falls behind until the end.
        const ahead = lead(), next = 2 * longest + JITTER, behind = ((now - first) / 1000 / (words.come - pcm.length / read.rate || 1) - 1) * (seconds * 1.2 - words.given - words.there);
        const soon = longest > 0 && ahead < next && Math.max(0, ahead) + words.there >= Math.max(next, behind);
        const sound = words.take(soon, -ahead);
        if (sound.pcm.length) yield sound;
        if ((endless = words.come > most)) break;
      }
      words.push(read.push(new Uint8Array(0), true));
      // An engine may stop without a word about it. Speech fades at its end, and isn't over in half the time.
      wrong = !words.come ? "voice sent no sound" : read.broken || words.given + words.there < seconds * (words.faded ? 0.45 : 0.8) ? "voice broke off" : undefined;
    } catch (error) {
      if (signal.aborted) throw error;
      wrong = stop.signal.aborted ? "voice took too long" : (error as Error).message;
    } finally { clearTimeout(timer); }
    const slow = stop.signal.aborted, pause = !words.open, sound = words.end(!wrong);
    stop.abort();
    if (sound.pcm.length) yield sound;
    if (!wrong && !endless && words.given > 0.3) {
      // A word or two says little about any of it.
      const share = Math.min(0.3, words.given / 10);
      its.pace += share * (Math.min(2, wait / words.given) - its.pace); its.letter += share * (words.given / text.length - its.letter); its.loudest = words.loudest;
      if (words.given > 1.5) its.flows = wait < 0.6 * (last - began) / 1000;
    }
    return { part: words.given / seconds, pause, wrong, slow };
  }

  return {
    // Seconds of waiting for a second of speech, and whether that's so for a long piece too, lately.
    pace(id?: string) { const { pace, flows } = way(find(id)); return { pace, flows }; },
    // Seconds it's likely to speak on this.
    takes: (text: string, id?: string) => text.length * way(find(id)).letter,
    get speakers() { return speakers.map(({ id, name, model }) => ({ id, name, model })); },
    get busy() { return speaking > 0; },
    async listen(pcm: Int16Array, signal: AbortSignal): Promise<string> {
      const form = new FormData();
      form.set("file", new Blob([wav(pcm, 16000) as BlobPart], { type: "audio/wav" }), "said.wav");
      form.set("model", "transcribe");
      form.set("response_format", "json");
      const answer = await reply(await fetch(`${address}/v1/audio/transcriptions`, { method: "POST", body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) }));
      // What isn't JSON may be the words themselves, and the error would quote them in the log.
      const { text } = (await answer.json().catch(() => { throw new Error("voice sent something that isn't JSON"); })) as { text?: string };
      return (text ?? "").trim();
    },
    // Says it in the voice they chose, and what that one can't in the server's own. `strictly`: in that voice or not at all.
    async *speak(text: string, how: Saying & { strictly?: boolean }): AsyncGenerator<Sound> {
      let one = find(how.voice), left = text, failed = 0;
      if (how.strictly && one.id !== (how.voice ?? "")) throw new Error("voice has no such voice");
      if (!how.strictly && performance.now() < (unwell.get(one.id) ?? 0)) one = OWN;
      speaking++;
      try {
        for (;; one = OWN) {
          const { wrong, part, pause, slow } = yield* ask(one, left, how);
          if (!wrong || !(left = rest(left, part, pause))) return;
          // Asked again, another engine may answer.
          if (how.strictly || (one === OWN && (slow || ++failed > 1))) throw new Error(wrong);
          if (one !== OWN) unwell.set(one.id, performance.now() + UNWELL);
        }
      } finally { speaking--; }
    },
    async up(): Promise<boolean> {
      try { return (await fetch(`${address}/v1/models`, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
    },
    // Asks who there is to choose from, now and then.
    async list(): Promise<void> {
      if (performance.now() - asked < LISTED) return;
      asked = performance.now();
      try {
        const answer = await fetch(`${address}/v1/audio/voices`, { signal: AbortSignal.timeout(3000) });
        // One that's only having trouble may be the same when it's well.
        if (!answer.ok && answer.status !== 404) return;
        const { data } = (answer.ok ? await answer.json() : {}) as { data?: { model: string; voices?: { name: string; language?: string }[] }[] };
        speakers = (data ?? []).flatMap(({ model, voices }) => (voices ?? []).map(({ name: voice, language }) => ({ id: `${model} ${voice}`, name: called(voice), model, voice, language })))
          .sort((a, b) => a.name.localeCompare(b.name) || a.model.localeCompare(b.model));
      } catch { asked = -Infinity; }
    },
  };
}
export type Voice = ReturnType<typeof createVoice>;
