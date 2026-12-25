// One person's conversation with Jarvis, for as long as their page is open, and kept nowhere else. The page decides
// whose turn it is (page/turns.js); this turns sound into words, words into an answer, and the answer into speech,
// and drops each the moment it isn't wanted.
import { LINES } from "../page/lines.js";
import { type Heard, understand } from "./heard.ts";
import { type Message, type Model, ModelError } from "./model.ts";
import { createPieces } from "./pieces.ts";
import { plain, say } from "./say.ts";
import type { Tool } from "./tools.ts";
import type { Sound, Voice } from "./voice.ts";

const PERSON = `You are Jarvis, the voice of this home. People talk to you, and what you write is read aloud, so talk like a person at home: one or two short sentences, opening with a few words that already answer. Never lists, headings, symbols, links or emoji. When there is more to say, give the gist and offer the rest. If you don't know or can't do something, say so plainly. You can talk, tell the time and use your tools, nothing else. You hear through a speech recogniser: when a word makes no sense, take the likeliest meaning, or ask. The time is in square brackets. An answer of yours that ends in "—" was cut off there. If the words are plainly people talking to each other or a television, answer only [pass].`;

const HEAR_RATE = 16_000, MOST_SOUND = 90 * HEAR_RATE, SETTLE = 20 * HEAR_RATE;
const TURNS_KEPT = 8, LETTERS_KEPT = 4000, STILL = 6000, LATE = 45_000;

export interface Exchange { id: number; user: string; assistant: string }
interface Utterance { id: number; chunks: Int16Array[]; samples: number; over: boolean; asleep: boolean; settled: string; text: string; heard: Heard | null; committed: boolean; listening: AbortController | null }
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
  let history: Exchange[] = [], utterance: Utterance | null = null, answer: Answer | null = null;
  let zone = "UTC", quiet = false, voiceFailed = false;

  const line = (id: number, name: Line, more = {}) => send({ t: "line", id, name, ...more });
  const stamp = () => new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date()).replace(" at ", ", ");

  function cancel(id?: number) {
    if (answer && (id === undefined || answer.id === id)) { answer.stop.abort(); answer = null; }
  }
  const forget = (id: number) => { history = history.filter((each) => each.id !== id); };

  // ---- hearing

  async function listen(u: Utterance) {
    u.listening?.abort();
    const stop = (u.listening = new AbortController()), began = performance.now();
    const pcm = new Int16Array(u.samples);
    let at = 0;
    for (const chunk of u.chunks) { pcm.set(chunk, at); at += chunk.length; }
    let text: string;
    try {
      text = await voice!.listen(pcm, stop.signal);
    } catch {
      if (stop.signal.aborted) return;
      return send({ t: "heard", id: u.id, text: "", kind: "nothing", wait: 0, sorry: voiceFailed ? "neither" : "noears" });
    }
    if (stop.signal.aborted) return;
    u.listening = null;
    u.text = [u.settled, text].filter(Boolean).join(" ");
    const heard = (u.heard = understand(u.text, { over: u.over, asleep: u.asleep, asked: /\?$/.test(history.at(-1)?.assistant ?? "") }));
    send({ t: "heard", id: u.id, text: heard.kind === "nothing" ? "" : u.text, kind: heard.kind, wait: heard.wait, ms: Math.round(performance.now() - began) });
    // Words that sound finished are answered before the silence is long enough to be sure: that saves half a second,
    // and what was started is dropped if they go on.
    // Someone cutting in first has to be told apart from a nod, and what they heard has to be known: see stop().
    if (heard.kind === "words" && (u.committed || (heard.finished && !u.over))) begin(u);
  }

  // ---- answering

  function begin(u: Utterance) {
    reply(u.id, u.text, u.heard!, u.committed);
  }

  function reply(id: number, text: string, heard: Pick<Heard, "reply" | "bye">, committed: boolean) {
    cancel();
    const exchange: Exchange = { id, user: `[${stamp()}] ${text}`, assistant: "" };
    const mine: Answer = (answer = { id, exchange, stop: new AbortController() });
    if (committed) history.push(exchange);
    if (heard.reply) {
      exchange.assistant = LINES[heard.reply];
      line(id, heard.reply, { bye: heard.bye });
      send({ t: "end", id, pieces: 0 });
      return;
    }
    void think(mine).catch((error) => { if (!mine.stop.signal.aborted) { console.error("answering failed:", error?.message ?? error); line(id, "nomodel"); send({ t: "end", id, pieces: 0 }); } });
  }

  async function think(mine: Answer) {
    const { id, exchange, stop: { signal } } = mine, began = performance.now(), since = () => Math.round(performance.now() - began);
    const timing: Record<string, number> = {};
    let count = 0, speaking = Promise.resolve(), lead = "", passed: boolean | null = null, late = false;

    const pieces = createPieces((piece) => {
      const n = count++, text = plain(piece).trim();
      timing.piece ??= since();
      exchange.assistant += (exchange.assistant ? " " : "") + text;
      speaking = speaking.then(async () => {
        if (signal.aborted) return;
        let sound: Sound | null = null;
        if (voice && !quiet) {
          try {
            sound = await voice.speak(say(piece), signal);
            voiceFailed = false;
          } catch {
            if (signal.aborted) return;
            if (!voiceFailed) line(id, "novoice");
            voiceFailed = true;
          }
        }
        if (signal.aborted) return;
        send({ t: "piece", id, n, text }, sound);
        if (n === 0) send({ t: "timing", id, ...timing, sound: since() });
      });
    }, voice?.pace);
    // The answer may be that this wasn't for it. That is one word in brackets, so look before anything is said.
    const write = (text: string) => {
      if (passed === null) {
        lead = (lead + text).trimStart();
        if (!lead || (lead[0] === "[" && !lead.includes("]") && lead.length < 12)) return;
        passed = /^\[pass\]/i.test(lead);
        text = lead;
      }
      if (!passed) pieces.push(text);
    };

    const still = setTimeout(() => line(id, "still"), waits.still);
    const giveUp = setTimeout(() => { late = true; mine.stop.abort(); }, waits.late);
    try {
      if (!model) throw new ModelError("nomodel", "no model provided");
      const messages: Message[] = [{ role: "system", content: PERSON }, ...recall(id), { role: "user", content: exchange.user }];
      const offered = tools.map(({ name, description, parameters }) => ({ type: "function", function: { name, description, parameters } }));
      for (let round = 0; round < 4; round++) {
        const calls = [];
        for await (const delta of model.think(messages, round < 3 ? offered : [], signal)) {
          timing.first ??= since();
          clearTimeout(still); clearTimeout(giveUp);
          if ("text" in delta) write(delta.text); else calls.push(delta.call);
        }
        if (signal.aborted) return;
        if (!calls.length) break;
        messages.push({ role: "assistant", content: null, tool_calls: calls.map((call, n) => ({ id: call.id || `call${round}${n}`, type: "function", function: { name: call.name, arguments: call.args || "{}" } })) });
        for (const [n, call] of calls.entries()) {
          const tool = tools.find((each) => each.name === call.name);
          send({ t: "working", id });
          if (tool?.aside && !count) line(id, tool.aside);
          let result: string;
          try {
            result = tool ? await tool.run(call.args ? JSON.parse(call.args) : {}, { now: new Date(), signal }) : "There is no such tool.";
          } catch {
            result = "That can't be read right now.";
          }
          if (signal.aborted) return;
          messages.push({ role: "tool", tool_call_id: call.id || `call${round}${n}`, content: result });
        }
      }
      if (passed === null && lead) { passed = false; pieces.push(lead); }
      if (passed) { send({ t: "pass", id }); does.drop({ id }); return; }
      pieces.end();
      if (!count) line(id, "again");
    } catch (error) {
      if (signal.aborted && !late) return;
      if (!late) console.error("model:", (error as Error).message);
      if (!count) line(id, late ? "late" : error instanceof ModelError ? error.why : "nomodel");
    } finally {
      clearTimeout(still); clearTimeout(giveUp);
    }
    await speaking;
    if (!signal.aborted || late) send({ t: "end", id, pieces: count });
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
    open({ id, over, asleep }) {
      utterance?.listening?.abort();
      utterance = { id, chunks: [], samples: 0, over, asleep, settled: "", text: "", heard: null, committed: false, listening: null };
    },
    pause({ id }) { if (utterance?.id === id) void listen(utterance); },
    resume({ id }) {
      cancel(id); forget(id);
      if (utterance?.id !== id) return;
      utterance.listening?.abort();
      if (utterance.samples > SETTLE && utterance.heard) { utterance.settled = utterance.text; utterance.chunks = []; utterance.samples = 0; }
      utterance.committed = false; utterance.heard = null;
    },
    commit({ id }) {
      if (utterance?.id !== id) return;
      utterance.committed = true;
      if (answer?.id === id) history.push(answer.exchange);
      else if (utterance.heard?.kind === "words") begin(utterance);
    },
    drop({ id }) {
      cancel(id); forget(id);
      if (utterance?.id === id) { utterance.listening?.abort(); utterance = null; }
    },
    // An answer is cut short; `text` is what they heard of it. Whoever cut in may have finished already.
    stop({ id, text }) {
      const cut = history.find((each) => each.id === id);
      if (cut) cut.assistant = `${String(text ?? "").trim()} —`.trim();
      cancel(id);
      if (!utterance?.over) return;
      utterance.over = false;
      if (utterance.heard?.kind === "words" && utterance.heard.finished) begin(utterance);
    },
    say({ id, text }) {
      const words = String(text).slice(0, 2000).trim();
      if (words) reply(id, words, understand(words, { asked: true }), true);
    },
  };

  return {
    message(message: { t: string }) { if (Object.hasOwn(does, message.t)) does[message.t](message); },
    sound(chunk: Int16Array) {
      if (!utterance || utterance.committed) return;
      utterance.chunks.push(chunk);
      utterance.samples += chunk.length;
      while (utterance.samples > MOST_SOUND) utterance.samples -= utterance.chunks.shift()!.length;
    },
    close() { utterance?.listening?.abort(); cancel(); },
    get history() { return history; },
  };
}
