// What a stretch of speech was, from its words: something to answer, a nod while Jarvis talks, a "stop", or nothing.
// And whether it sounds finished, which decides how long a silence ends the turn.

export type Kind = "words" | "nod" | "hush" | "nothing";
export type Reply = "yes" | "anytime" | "night" | null;       // answered with a recorded line, without the model
export interface Heard { text: string; kind: Kind; wait: number; finished: boolean; reply: Reply; bye: boolean }

const list = (words: string) => new Set(words.split("|"));
export const bare = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();

// People string these together as they like ("Oh, right, okay"), so a phrase is one of a kind when it's made of
// nothing else, give or take the soft words that go with any of them.
const NOD = list("mm|mmm|ah|oh|ooh|aha|okay|ok|k|right|cool|nice|great|good|lovely|perfect|alright|all right|got it|gotcha|i see|yeah|yep|yup|ha|haha|hahaha|heh|wow|whoa|awesome|amazing|brilliant|excellent|fantastic|wonderful");
// While it's speaking, these too only cheer it on.
const NOD_OVER = new Set([...NOD, ...list("yes|sure|really|of course|exactly|absolutely|definitely|true|interesting|fair enough|no way|makes sense|that makes sense|sounds good|i know|oh my god|not bad|that's right|that's true|that's good|that's great|that's nice|that's cool|good to know|go ahead|go on then|no rush|take your time|please|thanks|thank you|yes please|very")]);
const HUSH = list("stop|stop it|stop talking|stop there|quiet|be quiet|hush|shush|shh|shhh|sh|shut up|enough|that's enough|never mind|nevermind|forget it|cancel|cancel that|wait|hold on|hang on|one second|one sec|one moment|pause");
const BYE = list("that's all|that is all|that'll be all|that's it|goodbye|good bye|bye|bye bye|see you|see you later|go to sleep|go back to sleep|i'm good|i'm fine|we're good");
const NIGHT = list("good night|goodnight|night night");
const THANKS = list("thanks|thank you|many thanks|cheers|much appreciated");
const SOFT = list("okay|ok|alright|all right|oh|ah|no|yeah|yes|hey|please|just|now|actually|well|um|uh|a second|a sec|a minute|a moment|for now|great|cool|lovely|perfect|brilliant|awesome|good|nice|right|got it|that's great|that's perfect|a lot|so much|very much|for that|for your help|thanks|thank you|can you|i said|jarvis");

function madeOf(said: string, these: Set<string>, around = SOFT): boolean {
  const words = said.split(" ");
  let found = false;
  for (let at = 0, n; at < words.length; at += n) {
    for (n = Math.min(4, words.length - at); n; n--) {
      const part = words.slice(at, at + n).join(" ");
      if (these.has(part)) { found = true; break; }
      if (around.has(part)) break;
    }
    if (!n) return false;
  }
  return found;
}
// However a recogniser spells a hum: "Mm-hmm", "mhm", "MMHMS".
const HUM = /\b(?:m+ ?h*u?m*s?|a+ ?ha|u+h? hu+h)\b/g;
const nods = (said: string, these: Set<string>) => madeOf(said.replace(HUM, "mm"), these, these);
const FILLER = /^(?:u+m+|u+h+|e+r+m*|a+h+|mm+|hmm*|so|well|like|and|but|oh)$/;

// ---- its name

// What a recogniser makes of it. "Travis" may be somebody's name, so only after a "hey".
const NAME = "(?:jarvis|jervis|jarvus|jarvas|jarves|garvis|jarvin|charvis)";
const OPENERS = "(?:hey|hi|hello|okay|ok|oh|um|uh|so|good|morning|evening|afternoon|yo|excuse me|please|right|alright|now|well|actually|sorry|there|and|but|yes|no|yeah|thanks|thank you)";
const CALLED_FIRST = new RegExp(`^(?:${OPENERS}[ ,]+){0,4}(?:${NAME}|(?<=hey[ ,]+)travis)(?!'s| (?:is|was|said|says|told|can't|doesn't|didn't|won't|has|had|will|heard|knows)\\b(?!.*\\?$))(?=\\W|$)`, "i");
const CALLED_LAST = new RegExp(`, ${NAME}(?:,? please)?[.!?]*$|^(?!who\\b).*(?<!\\b(?:what's|what is|that|ask|told|tell)) ${NAME}\\?$`, "i");
const NAMED = new RegExp(`^(?:(?:hey|hi|hello|okay|ok) )?(?:${NAME}|travis)\\b ?|(?:^| )${NAME}(?= please$|$)`, "g");

// The part of it that's said to Jarvis, from the sentence that calls it by name on; empty if none does. Talk about
// Jarvis isn't a call.
export function called(text: string): string {
  const sentences = text.trim().replace(/[’‘]/g, "'").split(/(?<=[.!?…])\s+/);
  const at = sentences.findIndex((sentence) => CALLED_FIRST.test(sentence) || CALLED_LAST.test(sentence));
  return at < 0 ? "" : sentences.slice(at).join(" ");
}

// ---- finished?

// No sentence ends in these, whatever mark the recogniser gave it.
const HANGING = list("the|a|an|my|your|his|her|our|their|and|but|or|because|cause|if|whether|when|while|which|i|i'm|i'd|we|there's|let's|what's|of|to|for|with|from|by|into|about|between|than|like|um|uh|er|erm");
// A question can: "What's it for?", "What's that made of?"
const PREPOSITION = list("of|to|for|with|from|by|into|about|like");
// Some do, and some are left in the air: "Tell me more." but "Can you."
const HALF = /^(?:(?:okay|right|so|and|well) )?(?:can|could|would|will|do|did|are|is|if|when|what if|how do) (?:you|i|we|it|this|that)$|^(?:tell|give|show) me$/;

export function understand(raw: string, { over = false, asleep = false, asked = false } = {}): Heard {
  const text = asleep ? called(raw) : raw.trim();
  const nothing: Heard = { text: "", kind: "nothing", wait: 0, finished: true, reply: null, bye: false };
  const words = (more: Partial<Heard>): Heard => ({ text, kind: "words", wait: 480, finished: true, reply: null, bye: false, ...more });
  const all = bare(text), said = all.replace(NAMED, "").trim(), end = text.at(-1) ?? "", asks = end === "?";
  if (!all) return nothing;
  if (!said) return words({ wait: 640, reply: "yes" });
  if (said.split(" ").every((word) => FILLER.test(word)) && !nods(said, NOD)) return nothing;

  // "How long do I boil an egg? Never mind." is a stop as well.
  if (madeOf(said, HUSH) || madeOf(bare(text.split(/[.!?…]\s+/).at(-1)!), list("stop|never mind|nevermind|forget it|cancel that"))) return { ...nothing, kind: "hush" };
  // "Yeah, that's it." may be the answer to what it asked.
  if (!asks && madeOf(said, BYE) && !(asked && !/^no\b/.test(said) && /\b(?:that's it|i'm (?:good|fine)|we're good)\b/.test(said))) return words({ reply: "anytime", bye: true });
  if (madeOf(said, NIGHT)) return words({ reply: "night", bye: true });
  if (!asked && !(asks && /^(?:huh|h+m+|eh)$/.test(said)) && nods(said, over ? NOD_OVER : NOD)) return { ...nothing, kind: "nod" };
  if (madeOf(said, THANKS)) return words({ reply: "anytime" });

  const last = said.split(" ").at(-1)!, marked = /[.!?]$/.test(text) && !/\.\.\.$/.test(text);
  if (/^(?:u+m+|u+h+|e+r+m*)$/.test(last)) return words({ wait: 1900, finished: false });
  if (HANGING.has(last) && !(asks && PREPOSITION.has(last))) return words({ wait: asks ? 900 : 1500, finished: false });
  if (HALF.test(said)) return words({ wait: 1300, finished: false });
  if (!marked) return words({ wait: /[,\-…]$|\.\.\.$/.test(text) ? 1300 : 800, finished: false });
  return words({ wait: asks ? 448 : 512 });
}

// Whether an answer leaves something to say yes to: "Shall I go on?", "I can give you the recipe, if you like."
export function invites(answer: string): boolean {
  const sentences = answer.split(/(?<=[.!?])\s+/).slice(-2);
  return sentences.some((sentence) => /\?["”]?$/.test(sentence)) || /\b(?:if you(?:'d)? (?:like|want)|let me know|just (?:ask|say)|want me to|i can)\b/i.test(sentences.at(-1) ?? "");
}
