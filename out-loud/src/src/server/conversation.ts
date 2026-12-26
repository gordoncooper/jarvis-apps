// One person's conversation with Jarvis, for as long as their page is open, and kept nowhere else. The page decides
// whose turn it is (page/turns.js); this turns sound into words, words into an answer, and the answer into speech,
// and drops each the moment it isn't wanted.
import { invites, LINES } from "../page/lines.js";
import { type Aloud, createAloud } from "./aloud.ts";
import { bare, type Heard, understand } from "./heard.ts";
import { type Call, type Message, type Model, ModelError } from "./model.ts";
import { createPieces } from "./pieces.ts";
import { plain, say } from "./say.ts";
import type { Tool } from "./tools.ts";
import type { Sound, Voice } from "./voice.ts";

const PERSON = `You are Jarvis, the voice of this home. People talk to you, and what you write is read aloud, so talk like a person at home: one or two short sentences, opening with a few words that already answer. Never lists, headings, symbols, links or emoji. When there is more to say, give the gist and offer the rest. If you don't know or can't do something, say so plainly. You can talk, tell the time and use your tools, nothing else. You hear through a speech recogniser: when a word makes no sense, take the likeliest meaning, or ask. The time is in square brackets. An answer of yours that ends in "—" was cut off there. If the words are plainly people talking to each other or a television, answer only [pass]. If other people's talk is mixed into what's said to you, begin with [part] and answer only what's meant for you.`;

const GO_ON = "[Go on from exactly there, to the end. Repeat nothing, and don't mention this.]";

const HEAR_RATE = 16_000;
const SETTLE = 20 * HEAR_RATE;                    // sound longer than this is written down once and let go of
const LONG = 45 * HEAR_RATE;                      // and this long without a pause, it's done without one
const STARTS = 3;                                 // answers begun for one turn before it's over
const TURNS_KEPT = 8, LETTERS_KEPT = 4000;        // what the model is told of before
const STILL = 6000, LATE = 45_000;                // silence after which it says it's still at it, and gives up

// whole: what the answer would have been, had nobody cut in.
export interface Exchange { id: number; user: string; assistant: string; whole?: string }
interface Utterance {
  id: number; over: boolean; asleep: boolean; asked: boolean; held: boolean; committed: boolean;
  chunks: Int16Array[]; samples: number; settled: string;     // sound not written down for good, and the words of what was
  heard: Words | null; sofar: Words | null; round: number;    // the words at its last pause, and the last there were; pauses and goings-on so far
  before: string; cut: boolean;                               // a question it joined, which nothing was heard of yet; whether it cut into an answer
  named: boolean;                                             // asleep, its name was in it
  paused: boolean; late: boolean; passed: boolean;            // whether they're quiet; were answered while they spoke; or weren't speaking to Jarvis
  skipped: number; told: number;                              // sound that's gone from `chunks`; how much of it all the page knows the words of
  listening: AbortController | null; pass: Promise<unknown> | null; failed: number; starts: number; slow?: Timer;
  hearing: number;                                            // how much sound is being written down
}
// upTo: how much of their sound these are the words of.
type Words = Heard & { upTo: number };
interface Piece { text: string; spoken: string; sent: boolean }
interface Answer {
  id: number; exchange: Exchange; said: string; upTo: number; meant: boolean; stop: AbortController;
  pieces: Piece[]; speaking: Promise<unknown>; written: boolean; ended: boolean;       // written: the model got to its end
  judging: boolean; decided: boolean;                         // they've gone on: all that's wanted is whether it was for Jarvis, until that's known
}
type Line = keyof typeof LINES;
const NUMBERED = new Set(["open", "peek", "goOn", "pause", "resume", "commit", "drop", "stop", "cut", "say"]);

export interface Parts {
  voice: Voice | null;
  model: Model | null;
  tools: Tool[];
  send(message: Record<string, unknown>, sound?: Sound | null): void;
  waits?: { still: number; late: number };
  aloud?: Aloud;                                              // what the open pages say, shared by all of them
}

export function createConversation({ voice, model, tools, send, waits = { still: STILL, late: LATE }, aloud = createAloud() }: Parts) {
  const me = {};
  let history: Exchange[] = [], current: Utterance | null = null, answer: Answer | null = null;
  // An answer someone cut into. If that wasn't for Jarvis it goes on, when the page says so: only the page knows what has
  // been heard meanwhile. It's kept until what the page says shows that the talk has moved on.
  let aside: Answer | null = null;
  // Besides the one being said, a turn that's over may still be waiting for its words.
  const utterances = new Map<number, Utterance>();
  // A turn that ended while they were still speaking, and from where on its sound belongs to the next.
  let rest: { u: Utterance; from: number } | null = null;
  let wary = false;                               // the last thing they said wasn't for Jarvis, so the next may not be
  let zone = "UTC", quiet = false, voiceFailed = false, trying = false, closed = false;

  const told = (name: Line) => { if (!quiet) aloud.add(me, LINES[name], LINES[name].length / 15); };
  const line = (id: number, name: Line, more = {}) => { told(name); send({ t: "line", id, name, ...more }); };
  const stamp = () => new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date()).replace(" at ", ", ");
  const forget = (id: number) => { history = history.filter((each) => each.id !== id); };
  const remember = (exchange: Exchange) => { history = [...history, exchange].slice(-2 * TURNS_KEPT); };

  function cancel(id?: number) {
    if (answer && (id === undefined || answer.id === id)) { answer.stop.abort(); answer = null; aloud.stop(me); }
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
      if (pcm.length > SETTLE && !stop.signal.aborted) { u.settled = text; u.chunks.splice(0, count); u.skipped += count; u.samples -= pcm.length; }
      return text;
    } finally { if (u.listening === stop) u.listening = null; }
  }
  // `peek`: they're still speaking, and it's only to know what this is.
  async function listen(u: Utterance, peek = false) {
    if (peek && u.listening) return;
    const round = peek ? u.round : ++u.round, began = performance.now();
    // A long stretch is let finish, or it would be begun again at every breath.
    if (u.samples > SETTLE) await u.pass; else u.listening?.abort();
    if (round !== u.round) return;
    let text: string;
    const upTo = (u.hearing = u.skipped + u.chunks.length), pass = hear(u), mine = (u.pass = pass.catch(() => {}));
    try {
      text = await pass;
    } catch (error) {
      if (!utterances.has(u.id)) return;
      if (u.late && u.sofar && u.pass === mine) return answerTo(u, u.sofar);
      if (peek || round !== u.round) return;
      console.error("voice:", (error as Error).message);
      clearTimeout(u.slow);
      return send({ t: "heard", id: u.id, text: "", kind: "nothing", wait: 0, sorry: voiceFailed ? "neither" : "noears" });
    }
    // They may have gone on since. What they said up to then still tells whether a question is complete.
    if (u.pass !== mine || !utterances.has(u.id)) return;
    const sofar = (peek || round !== u.round) && !u.late, another = aloud.was(text, me), heard = { ...understand(another ? "" : text, u), upTo };
    u.told = upTo;
    if (!sofar) { clearTimeout(u.slow); u.heard = heard; }
    if (heard.kind === "words") { u.sofar = heard; u.named = true; }
    send({ t: "heard", id: u.id, text: heard.text, kind: heard.kind, wait: heard.wait, complete: heard.complete, asks: heard.asks, called: heard.called, stops: heard.stops, others: u.asleep && !another && heard.kind === "nothing" && bare(text).split(" ").length > 2, another, quietly: another, sofar, ms: Math.round(performance.now() - began) });
    // Words that sound finished are answered before the silence is long enough to be sure: that saves half a second,
    // and what was started is dropped if they go on. But someone cutting in first has to be told apart from a nod,
    // and what they heard has to be known: see cut().
    // Someone who has gone on a few times may well again, and the model has others to answer.
    if (!sofar && heard.kind === "words" && (u.committed || (heard.finished && (!u.over || u.cut) && ++u.starts <= (wary ? 1 : STARTS)))) answerTo(u, heard);
    // They talk on without a pause. If others do too, the model can tell from what there is.
    else if (sofar && heard.kind === "words" && heard.complete && !heard.reply && !u.committed && (!u.over || u.cut) && !answer?.judging && ++u.starts <= STARTS) judge(u, heard);
  }

  const hearOut = (u: Utterance, peek = false) => { listen(u, peek).catch((error) => console.error("hearing:", (error as Error).name)); };

  // ---- answering

  const answerTo = (u: Utterance, { text, reply: fixed, bye, upTo }: Words) => reply(u.id, { text: `${u.before} ${text}`.trim(), reply: u.before && !bye ? null : fixed, bye, upTo }, u.committed, u.held);
  const judge = (u: Utterance, { text, upTo }: Words) => reply(u.id, { text: `${u.before} ${text}`.trim(), reply: null, bye: false, upTo }, false, u.held, true);
  // `meant`: typed, or said with the button held, so it can't have been for someone else.
  function reply(id: number, { text, reply: fixed, bye, upTo }: Pick<Words, "text" | "reply" | "bye" | "upTo">, committed: boolean, meant: boolean, judging = false) {
    cancel();
    const exchange: Exchange = { id, user: `[${stamp()}] ${text}`, assistant: "" };
    const mine: Answer = (answer = { id, exchange, said: text, upTo, meant, stop: new AbortController(), pieces: [], speaking: Promise.resolve(), written: false, ended: false, judging, decided: false });
    if (committed) remember(exchange);
    if (!fixed || judging) return void begin(mine);
    exchange.assistant = LINES[fixed]; mine.written = mine.ended = true;
    line(id, fixed, { bye });
    send({ t: "end", id });
  }
  // Whatever goes wrong in an answer nobody foresaw, it ends that answer and nothing else.
  function begin(mine: Answer) {
    const { signal } = mine.stop;
    think(mine).catch((error) => {
      console.error("answer:", (error as Error).name);
      if (signal.aborted) return;
      mine.ended = true; line(mine.id, "broke"); send({ t: "end", id: mine.id });
    });
  }

  // Speaks a piece once those before it have been. Without a voice, or with one that takes too long, it's written.
  function utter(mine: Answer, piece: Piece, more: { late?: () => boolean; sent?: () => void } = {}) {
    const { signal } = mine.stop, gone = () => signal.aborted && !more.late?.();
    mine.speaking = mine.speaking.then(async () => {
      let sound: Sound | null = null;
      if (!quiet && voice && !voiceFailed && !signal.aborted) {
        try { sound = await voice.speak(piece.spoken, signal); } catch (error) {
          if (!signal.aborted) {
            console.error("voice:", (error as Error).message);
            if (!voiceFailed) line(mine.id, "novoice");
            voiceFailed = true; tryVoice();
          }
        }
      }
      if (voiceFailed && piece === mine.pieces[0]) tryVoice();
      if (gone()) return;
      piece.sent = true;
      if (sound) aloud.add(me, piece.spoken, sound.pcm.length / sound.rate);
      send({ t: "piece", id: mine.id, text: piece.text }, sound);
      more.sent?.();
    });
  }
  // Until the voice is back, answers are written at once, and it's tried where nobody waits for it.
  function tryVoice() {
    if (trying || closed) return;
    trying = true;
    voice!.speak("Okay.", new AbortController().signal).then(() => { voiceFailed = false; }, () => {}).finally(() => { trying = false; });
  }
  // What they cut in with wasn't for Jarvis: the answer goes on, with what was still to be said of it, or written.
  async function goOn(mine: Answer) {
    answer = mine; mine.stop = new AbortController(); mine.speaking = Promise.resolve();
    const { signal } = mine.stop;
    if (mine.exchange.whole !== undefined) { mine.exchange.assistant = mine.exchange.whole; delete mine.exchange.whole; }
    if (mine.ended) return;
    for (const piece of mine.pieces) if (!piece.sent) utter(mine, piece);
    if (!mine.written) return begin(mine);
    await mine.speaking;
    if (signal.aborted) return;
    mine.ended = true; send({ t: "end", id: mine.id });
  }

  async function think(mine: Answer) {
    const { id, exchange, meant, stop } = mine, { signal } = stop, began = performance.now(), since = () => Math.round(performance.now() - began), timing: Record<string, number> = {};
    // An answer whose writing was cut short is taken up where it was.
    const before = exchange.assistant;
    let count = 0, lead = "", passed: boolean | null = before ? false : null, late = false, warned = false, looked = false, writing = true;

    // Whatever it waits for, it doesn't wait in silence, or for ever.
    let still: Timer | undefined, giveUp: Timer | undefined;
    const pieces = createPieces((cut) => {
      const text = plain(cut).replace(/\[\s*(?:pass|part)\s*\]/gi, "").trim(), spoken = say(text);
      if (!spoken) return;
      const n = count++, piece: Piece = { text, spoken, sent: false };
      wary = false; timing.piece ??= since();
      exchange.assistant += (exchange.assistant && " ") + text;
      mine.pieces.push(piece);
      utter(mine, piece, { late: () => late, sent: () => { if (n) return; if (!writing) clearTimeout(still); send({ t: "timing", id, ...timing, sound: since() }); } });
    }, voice?.pace);
    // The answer may be that this wasn't for it. That is one word, so look before anything is said.
    const write = (text: string) => {
      if (passed === null) {
        lead = (lead + text).trimStart();
        if (/^[\W_]*(?:p|pa|pas|pass|par|part)?[\W_]*$/i.test(lead) && lead.length < 14 && !/pa(?:ss|rt)\s*[\])]/i.test(lead)) return;
        const mark = lead.match(/^[\W_]*[[(]\s*(pass|part)\s*[\])][\s:,.-]*/i);
        passed = mark?.[1].toLowerCase() === "pass"; mine.decided = true;
        text = passed || !mark ? lead : lead.slice(mark[0].length);
        // Others are talking, so what was meant for it has been said, and this is the answer to that.
        if (mark && !passed && !meant) { mine.judging = false; send({ t: "part", id }); }
      }
      if (passed) return;
      if (mine.judging) stop.abort(); else pieces.push(text);
    };

    const patience = () => {
      clearTimeout(still); clearTimeout(giveUp);
      still = setTimeout(() => { if (!warned && !mine.judging) line(id, "still"); warned = true; }, waits.still);
      giveUp = setTimeout(() => { late = true; stop.abort(); }, waits.late);
    };
    let ending: Line | null = null;
    try {
      if (!model) throw new ModelError("nomodel", "no model provided");
      const messages: Message[] = [{ role: "system", content: PERSON }, ...recall(id), { role: "user", content: exchange.user }];
      if (before) messages.push({ role: "assistant", content: before }, { role: "user", content: GO_ON });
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
        if (!calls.length) { mine.written = true; break; }
        if (mine.judging) return stop.abort();
        if (passed === false) pieces.end();         // "Let me check that." is said now, not after the check
        messages.push({ role: "assistant", content: null, tool_calls: calls.map((call, n) => ({ id: call.id || `call${round}${n}`, type: "function", function: { name: call.name, arguments: call.args || "{}" } })) });
        for (const [n, call] of calls.entries()) {
          const tool = tools.find((each) => each.name === call.name);
          if (tool?.aside && !count && !looked) { looked = true; line(id, tool.aside); }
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
      if (passed && !meant && !signal.aborted) {
        const u = utterances.get(id);
        wary = true;
        // Someone who is still speaking may come to what's for Jarvis yet.
        if (mine.judging && !u?.cut) { send({ t: "others" }); return stop.abort(); }
        // And someone who has said more by now is judged by all of it.
        if (mine.judging && u?.paused) return stop.abort();
        send({ t: "pass", id }); cancel(id); forget(id); if (u) { u.passed = true; rest = { u, from: mine.upTo }; }
        if (current && !aside) current.over = false;                  // nothing is left for them to be over
        return;
      }
      if (mine.judging) return stop.abort();
    } catch (error) {
      if (!signal.aborted) {
        console.error("model:", (error as Error).message);
        ending = count ? "broke" : error instanceof ModelError ? error.why : "nomodel";
      }
    } finally {
      // The voice may still keep them waiting for the first of it.
      writing = false;
      clearTimeout(giveUp); if (!count || mine.pieces.some(({ sent }) => sent)) clearTimeout(still);
    }
    if (signal.aborted && !late) return clearTimeout(still);
    pieces.end();
    if (late) ending = "late"; else if (!count && !before && !ending) ending = "again";
    await mine.speaking;
    clearTimeout(still);
    if (signal.aborted && !late) return;
    if (ending) line(id, ending);
    mine.ended = true; send({ t: "end", id });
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

  function ended(id: number, text: string) {
    const exchange = history.find((each) => each.id === id);
    if (exchange) { exchange.whole ??= exchange.assistant; exchange.assistant = `${text} —`.trim(); }
    cancel(id); endOf(utterances.get(id));
  }

  const does: Record<string, (message: any) => void> = {
    hello({ tz, history: before, quiet: silent }) {
      try { new Intl.DateTimeFormat("en", { timeZone: tz }); zone = tz; } catch { zone = "UTC"; }
      quiet = Boolean(silent);
      if (Array.isArray(before)) history = before.slice(-TURNS_KEPT).map((each, n) => ({ id: -1 - n, user: String(each.user).slice(0, 1000), assistant: String(each.assistant).slice(0, 1000) }));
    },
    quiet({ on }) { quiet = Boolean(on); },
    // A recorded line it says of its own accord.
    says({ name }) { if (Object.hasOwn(LINES, name)) told(name as Line); },
    // `on`: they were speaking already, for a turn that has just ended.
    open({ id, over = false, cut = false, asleep = false, asked = false, held = false, on = false }) {
      const chunks = on && rest ? rest.u.chunks.slice(Math.max(0, rest.from - rest.u.skipped)) : [];
      rest = null;
      if (!over) aside = null;
      for (const u of utterances.values()) if (!u.committed || u.heard) endOf(u);
      current = { id, over: over && !cut, asleep, asked: asked || (!over && invites(history.at(-1)?.assistant ?? "")), held, committed: false, chunks, samples: chunks.reduce((sum, chunk) => sum + chunk.length, 0), settled: "", heard: null, sofar: null, round: 0, before: "", cut, named: !asleep, paused: false, late: false, passed: false, skipped: 0, told: 0, hearing: 0, listening: null, pass: null, failed: -Infinity, starts: 0 };
      utterances.set(id, current);
    },
    peek({ id }) { if (current && current.id === id) hearOut(current, true); },
    // What follows talk that wasn't for Jarvis comes back as a turn of its own.
    pause({ id }) { if (current && current.id === id) { current.paused = true; if (!current.passed) hearOut(current); } },
    resume({ id }) {
      // Whoever cut in may have been talking to someone else, which is worth knowing even so.
      const u = utterances.get(id);
      if (answer?.id === id && u?.named && !answer.decided && !answer.ended) answer.judging = true; else cancel(id);
      forget(id);
      send({ t: "resumed", id });
      // If what they said before wasn't for Jarvis, or came to nothing, they start afresh.
      if (!u || u.passed) return does.open({ id, over: Boolean(aside), cut: Boolean(aside), on: Boolean(u) });
      u.round++; u.committed = u.paused = false; u.heard = null; clearTimeout(u.slow);
      current = u;
    },
    commit({ id, sofar = false }) {
      const u = utterances.get(id);
      if (!u || u.passed) return;
      u.committed = true;
      const ready = answer?.id === id && !answer.judging && answer;
      if (sofar) {
        // The words of the last bit may still be on their way: they belong to this turn, and what comes after to the next.
        u.late = true;
        rest = { u, from: ready ? ready.upTo : u.listening ? u.hearing : (u.sofar?.upTo ?? u.told) };
        if (!ready && !u.listening && !u.heard) u.heard = u.sofar;
        // There are none when what they'd said wasn't for Jarvis, and the page didn't know that yet.
        if (!ready && !u.listening && !u.heard) { endOf(u); return send({ t: "pass", id }); }
      }
      if (ready) remember(ready.exchange);
      else if (u.heard?.kind === "words") answerTo(u, u.heard);
      else if (!u.heard) u.slow = setTimeout(() => line(id, "still"), waits.still);
    },
    drop({ id }) {
      const u = utterances.get(id);
      if (u) rest = { u, from: u.told };
      cancel(id); forget(id); endOf(u);
    },
    goOn({ id }) {
      if (aside?.id !== id) return;
      const last = aside;
      aside = null; cancel(); void goOn(last);
    },
    // An answer is over before its end; `text` is what they heard of it.
    stop({ id, text }) {
      ended(id, String(text ?? "").trim());
      if (aside?.id === id) aside = null;
      if (current?.over) current.over = false;
    },
    // Turn `by` isn't a nod, so the answer it's over makes way. Whoever cut in may have finished already.
    cut({ id, by, text, join = false }) {
      const said = String(text ?? "").trim(), old = answer?.id === id ? answer : null, u = utterances.get(by);
      if (!join) { aside = old; ended(id, said); } else {
        if (u) u.before = old?.said ?? "";
        ended(id, ""); forget(id);
      }
      if (!u) return;
      u.over = false; u.cut = true;
      const heard = u.heard ?? u.sofar;
      if (heard?.kind !== "words") return;
      if (u.heard) { if (heard.finished || u.committed) answerTo(u, heard); } else if (!heard.reply) judge(u, heard);
    },
    say({ id, text }) {
      aside = null;
      const words = String(text).slice(0, 2000).trim();
      if (words) reply(id, { ...understand(words, { asked: true }), text: words, upTo: 0 }, true, true);
    },
  };

  return {
    message(message: { t: string; id?: unknown }) { if (Object.hasOwn(does, message.t) && (Number.isSafeInteger(message.id) || !NUMBERED.has(message.t))) does[message.t](message); },
    sound(chunk: Int16Array) {
      if (!current || current.committed) return;
      current.chunks.push(chunk);
      current.samples += chunk.length;
      const u = current;
      if (u.samples > LONG && !u.listening && performance.now() - u.failed > 5000) u.pass = hear(u).catch(() => { u.failed = performance.now(); });
      // With ears that slow, the oldest goes.
      while (u.samples > 3 * LONG) { u.samples -= u.chunks.shift()!.length; u.skipped++; }
    },
    close() { closed = true; aloud.stop(me); aside = null; for (const u of utterances.values()) endOf(u); cancel(); },
    get history() { return history; },
  };
}
