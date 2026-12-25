// One person's conversation with Jarvis, for as long as their page is open, and kept nowhere else. The page decides
// whose turn it is (page/turns.js); this turns sound into words, words into an answer, and the answer into speech,
// and drops each the moment it isn't wanted.
import { LINES } from "../page/lines.js";
import { type Heard, invites, understand } from "./heard.ts";
import { type Call, type Message, type Model, ModelError } from "./model.ts";
import { createPieces } from "./pieces.ts";
import { plain, say } from "./say.ts";
import type { Tool } from "./tools.ts";
import type { Sound, Voice } from "./voice.ts";

const PERSON = `You are Jarvis, the voice of this home. People talk to you, and what you write is read aloud, so talk like a person at home: one or two short sentences, opening with a few words that already answer. Never lists, headings, symbols, links or emoji. When there is more to say, give the gist and offer the rest. If you don't know or can't do something, say so plainly. You can talk, tell the time and use your tools, nothing else. You hear through a speech recogniser: when a word makes no sense, take the likeliest meaning, or ask. The time is in square brackets. An answer of yours that ends in "—" was cut off there. If the words are plainly people talking to each other or a television, answer only [pass].`;

const HEAR_RATE = 16_000;
const SETTLE = 20 * HEAR_RATE;                    // sound longer than this is written down once and let go of
const LONG = 45 * HEAR_RATE;                      // and this long without a pause, it's done without one
const TURNS_KEPT = 8, LETTERS_KEPT = 4000;        // what the model is told of before
const STILL = 6000, LATE = 45_000;                // silence after which it says it's still at it, and gives up

export interface Exchange { id: number; user: string; assistant: string }
interface Utterance {
  id: number; over: boolean; asleep: boolean; asked: boolean; held: boolean; committed: boolean;
  chunks: Int16Array[]; samples: number; settled: string;     // sound not written down for good, and the words of what was
  heard: Heard | null; round: number;                         // the words at its last pause; pauses and goings-on so far
  listening: AbortController | null; pass: Promise<unknown> | null; slow?: Timer;
}
interface Answer { id: number; exchange: Exchange; stop: AbortController }
type Line = keyof typeof LINES;

export interface Parts {
  voice: Voice | null;
  model: Model | null;
  tools: Tool[];
  send(message: Record<string, unknown>, sound?: Sound | null): void;
  waits?: { still: number; late: number };
}

export function createConversation({ voice, model, tools, send, waits = { still: STILL, late: LATE } }: Parts) {
  let history: Exchange[] = [], current: Utterance | null = null, answer: Answer | null = null;
  // Besides the one being said, a turn that's over may still be waiting for its words.
  const utterances = new Map<number, Utterance>();
  let zone = "UTC", quiet = false, voiceFailed = false;

  const line = (id: number, name: Line, more = {}) => send({ t: "line", id, name, ...more });
  const stamp = () => new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date()).replace(" at ", ", ");
  const forget = (id: number) => { history = history.filter((each) => each.id !== id); };
  const remember = (exchange: Exchange) => { history = [...history, exchange].slice(-2 * TURNS_KEPT); };

  function cancel(id?: number) {
    if (answer && (id === undefined || answer.id === id)) { answer.stop.abort(); answer = null; }
  }
  function endOf(u?: Utterance) {
    if (!u) return;
    u.round++; u.listening?.abort(); clearTimeout(u.slow); utterances.delete(u.id);
    if (current === u) current = null;
  }

  // ---- hearing

  // All its words so far.
  async function hear(u: Utterance): Promise<string> {
    const stop = (u.listening = new AbortController()), count = u.chunks.length, pcm = new Int16Array(u.samples);
    let at = 0;
    for (const chunk of u.chunks) { pcm.set(chunk, at); at += chunk.length; }
    try {
      const text = [u.settled, await voice!.listen(pcm, stop.signal)].filter(Boolean).join(" ");
      if (pcm.length > SETTLE && !stop.signal.aborted) { u.settled = text; u.chunks.splice(0, count); u.samples -= pcm.length; }
      return text;
    } finally { if (u.listening === stop) u.listening = null; }
  }
  async function listen(u: Utterance) {
    const round = ++u.round, began = performance.now();
    // A long stretch is let finish, or it would be begun again at every breath.
    if (u.samples > SETTLE) await u.pass; else u.listening?.abort();
    if (round !== u.round) return;
    let text: string;
    try {
      const pass = hear(u);
      u.pass = pass.catch(() => {});
      text = await pass;
    } catch (error) {
      if (round !== u.round) return;
      console.error("voice:", (error as Error).message);
      clearTimeout(u.slow);
      return send({ t: "heard", id: u.id, text: "", kind: "nothing", wait: 0, sorry: voiceFailed ? "neither" : "noears" });
    }
    if (round !== u.round) return;
    clearTimeout(u.slow);
    const heard = (u.heard = understand(text, u));
    send({ t: "heard", id: u.id, text: heard.text, kind: heard.kind, wait: heard.wait, ms: Math.round(performance.now() - began) });
    // Words that sound finished are answered before the silence is long enough to be sure: that saves half a second,
    // and what was started is dropped if they go on. But someone cutting in first has to be told apart from a nod,
    // and what they heard has to be known: see stop().
    if (heard.kind === "words" && (u.committed || (heard.finished && !u.over))) reply(u.id, heard, u.committed, u.held);
  }

  // ---- answering

  // `meant`: typed, or said with the button held, so it can't have been for someone else.
  function reply(id: number, { text, reply: fixed, bye }: Pick<Heard, "text" | "reply" | "bye">, committed: boolean, meant: boolean) {
    cancel();
    const exchange: Exchange = { id, user: `[${stamp()}] ${text}`, assistant: "" };
    const mine: Answer = (answer = { id, exchange, stop: new AbortController() });
    if (committed) remember(exchange);
    if (!fixed) return void think(mine, meant);
    exchange.assistant = LINES[fixed];
    line(id, fixed, { bye });
    send({ t: "end", id });
  }

  async function think({ id, exchange, stop }: Answer, meant: boolean) {
    const { signal } = stop, began = performance.now(), since = () => Math.round(performance.now() - began), timing: Record<string, number> = {};
    let count = 0, speaking = Promise.resolve(), mute = quiet || !voice, lead = "", passed: boolean | null = null, late = false, warned = false;

    const pieces = createPieces((piece) => {
      const text = plain(piece).replace(/\[\s*pass\s*\]/gi, "").trim(), spoken = say(text);
      if (!spoken) return;
      const n = count++;
      timing.piece ??= since();
      exchange.assistant += (exchange.assistant && " ") + text;
      speaking = speaking.then(async () => {
        let sound: Sound | null = null;
        if (!mute && !signal.aborted) {
          try {
            sound = await voice!.speak(spoken, signal);
            voiceFailed = false;
          } catch (error) {
            // The rest of this answer is written at once, not after as many waits as it has pieces.
            mute = true;
            if (!signal.aborted) { console.error("voice:", (error as Error).message); if (!voiceFailed) line(id, "novoice"); voiceFailed = true; }
          }
        }
        if (signal.aborted && !late) return;
        send({ t: "piece", id, text }, sound);
        if (n === 0) send({ t: "timing", id, ...timing, sound: since() });
      });
    }, voice?.pace);
    // The answer may be that this wasn't for it. That is one word, so look before anything is said.
    const write = (text: string) => {
      if (passed === null) {
        lead = (lead + text).trimStart();
        if (/^[\W_]*(?:p|pa|pas|pass)?[\W_]*$/i.test(lead) && lead.length < 14 && !/pass\s*[\])]/i.test(lead)) return;
        passed = /^[\W_]*[[(]\s*pass\s*[\])]/i.test(lead);
        text = lead;
      }
      if (!passed) pieces.push(text);
    };

    // Whatever it waits for, it doesn't wait in silence, or for ever.
    let still: Timer | undefined, giveUp: Timer | undefined;
    const patience = () => {
      clearTimeout(still); clearTimeout(giveUp);
      still = setTimeout(() => { if (!warned) line(id, "still"); warned = true; }, waits.still);
      giveUp = setTimeout(() => { late = true; stop.abort(); }, waits.late);
    };
    let ending: Line | null = null;
    try {
      if (!model) throw new ModelError("nomodel", "no model provided");
      const messages: Message[] = [{ role: "system", content: PERSON }, ...recall(id), { role: "user", content: exchange.user }];
      const offered = tools.map(({ name, description, parameters }) => ({ type: "function", function: { name, description, parameters } }));
      for (let round = 0; round < 4; round++) {
        const calls: Call[] = [];
        patience();
        for await (const delta of model.think(messages, round < 3 ? offered : [], signal)) {
          patience();
          timing.first ??= since();
          if ("text" in delta) write(delta.text); else calls.push(delta.call);
        }
        if (signal.aborted) break;
        if (!calls.length) break;
        if (passed === false) pieces.end();         // "Let me check that." is said now, not after the check
        messages.push({ role: "assistant", content: null, tool_calls: calls.map((call, n) => ({ id: call.id || `call${round}${n}`, type: "function", function: { name: call.name, arguments: call.args || "{}" } })) });
        for (const [n, call] of calls.entries()) {
          const tool = tools.find((each) => each.name === call.name);
          if (tool?.aside && !count) line(id, tool.aside);
          let result: string;
          try {
            result = tool ? await tool.run(call.args ? JSON.parse(call.args) : {}, { now: new Date(), signal }) : "There is no such tool.";
          } catch {
            result = "That can't be read right now.";
          }
          messages.push({ role: "tool", tool_call_id: call.id || `call${round}${n}`, content: result });
        }
        if (signal.aborted) break;
      }
      if (passed === null && lead) { passed = /^[\W_]*pass[\W_]*$/i.test(lead); if (!passed) pieces.push(lead); }
      if (passed && !meant && !signal.aborted) { send({ t: "pass", id }); does.drop({ id }); return; }
    } catch (error) {
      if (!signal.aborted) {
        console.error("model:", (error as Error).message);
        ending = count ? "broke" : error instanceof ModelError ? error.why : "nomodel";
      }
    } finally {
      clearTimeout(still); clearTimeout(giveUp);
    }
    if (signal.aborted && !late) return;
    pieces.end();
    if (late) ending = "late"; else if (!count && !ending) ending = "again";
    await speaking;
    if (signal.aborted && !late) return;
    if (ending) line(id, ending);
    send({ t: "end", id });
  }

  // What was said lately, no more than a small prompt holds. Each answer follows a question, which some models insist on.
  function recall(id: number): Message[] {
    const kept: Message[] = [];
    let letters = 0;
    for (const { user, assistant } of history.filter((each) => each.id !== id).slice(-TURNS_KEPT).reverse()) {
      if ((letters += user.length + assistant.length) > LETTERS_KEPT) break;
      kept.unshift({ role: "user", content: user }, { role: "assistant", content: assistant || "—" });
    }
    return kept;
  }

  // ---- what the page says

  const does: Record<string, (message: any) => void> = {
    hello({ tz, history: before, quiet: silent }) {
      try { new Intl.DateTimeFormat("en", { timeZone: tz }); zone = tz; } catch { zone = "UTC"; }
      quiet = Boolean(silent);
      if (Array.isArray(before)) history = before.slice(-TURNS_KEPT).map((each, n) => ({ id: -1 - n, user: String(each.user).slice(0, 1000), assistant: String(each.assistant).slice(0, 1000) }));
    },
    quiet({ on }) { quiet = Boolean(on); },
    open({ id, over = false, asleep = false, asked = false, held = false }) {
      for (const u of utterances.values()) if (!u.committed || u.heard) endOf(u);
      current = { id, over, asleep, asked: asked || (!over && invites(history.at(-1)?.assistant ?? "")), held, committed: false, chunks: [], samples: 0, settled: "", heard: null, round: 0, listening: null, pass: null };
      utterances.set(id, current);
    },
    pause({ id }) { if (current?.id === id) void listen(current); },
    resume({ id }) {
      cancel(id); forget(id);
      send({ t: "resumed", id });
      const u = utterances.get(id);
      // They go on with something that was taken for no turn at all.
      if (!u) return does.open({ id });
      u.round++; u.committed = false; u.heard = null; clearTimeout(u.slow);
      if (u.samples <= SETTLE) u.listening?.abort();
      current = u;
    },
    commit({ id }) {
      const u = utterances.get(id);
      if (!u) return;
      u.committed = true;
      if (answer?.id === id) remember(answer.exchange);
      else if (u.heard?.kind === "words") reply(id, u.heard, true, u.held);
      else if (!u.heard) u.slow = setTimeout(() => line(id, "still"), waits.still);
    },
    drop({ id }) { cancel(id); forget(id); endOf(utterances.get(id)); },
    // An answer is cut short; `text` is what they heard of it. Whoever cut in may have finished already.
    stop({ id, text }) {
      const cut = history.find((each) => each.id === id);
      if (cut) cut.assistant = `${String(text ?? "").trim()} —`.trim();
      cancel(id); endOf(utterances.get(id));
      if (!current?.over) return;
      current.over = false;
      if (current.heard?.kind === "words" && current.heard.finished) reply(current.id, current.heard, current.committed, current.held);
    },
    say({ id, text }) {
      const words = String(text).slice(0, 2000).trim();
      if (words) reply(id, { ...understand(words, { asked: true }), text: words }, true, true);
    },
  };

  return {
    message(message: { t: string }) { if (Object.hasOwn(does, message.t)) does[message.t](message); },
    sound(chunk: Int16Array) {
      if (!current || current.committed) return;
      current.chunks.push(chunk);
      current.samples += chunk.length;
      if (current.samples > LONG && !current.listening) current.pass = hear(current).catch(() => {});
      // With ears that slow, the oldest goes.
      while (current.samples > 3 * LONG) current.samples -= current.chunks.shift()!.length;
    },
    close() { for (const u of utterances.values()) endOf(u); cancel(); },
    get history() { return history; },
  };
}
