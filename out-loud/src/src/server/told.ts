// When someone asks to have something written down or forgotten, and whether they asked Jarvis. The model is offered the
// tools for it only when both are so, however sure it is by itself: a television says "remember" too.
import { NAME, named } from "./heard.ts";
import { dated, telling } from "./house.ts";

/**
 * right: another word on what was written down just now. undo: it's to be as it was before that. nothing: they took it
 * back in the same breath. `may`: it was said to Jarvis; `called`: beyond doubt. `about`: what it's about, in their words.
 * `first`: before that, what was written down last is to be taken back.
 */
export interface Wish { what: "remember" | "forget" | "right" | "undo" | "nothing"; may: boolean; called: boolean; about: string; first: boolean }

const CIVIL = "(?:(?:can|could|would|will) you |(?:do|would) you mind |please |kindly |just |also |always |go ahead and |help me |i(?:'d| would) like (?:you )?to |i (?:want|need) (?:you )?to |you (?:should|have to|need to|must) |let's |let me )*";
const NOTE_NOUN = "(?:(?:quick |new |short )?(?:note|reminder))";
const NOTE_PLACE = "(?:(?:your|the|my|our) )?(?:notes?|reminders?|library|memory)";
const REMEMBER = new RegExp(`^${CIVIL}(?:remember|memori[sz]e|don't (?:you |let me )?forget|(?:write|jot|put|note) (?:(?:it|this|that) )?down|(?:make|take|save|add|create|write|leave|keep|put|jot|store|record|log|set) (?:yourself |me )?(?:a |this |that )?${NOTE_NOUN}|(?:new|quick) ${NOTE_NOUN}|note to self|(?:save|add|put|store|record|log|file|keep) (?:(?:it|this|that) )?(?:in|into|to|on) ${NOTE_PLACE}|(?:save|record|log|store|note) (?:that|this|it)|note(?=:)|remind me (?:to|that|about)|bear in mind|keep in mind)\\b[,:]?(?: (?:for me|for us|as a note|as a reminder|in ${NOTE_PLACE}|to ${NOTE_PLACE}|down|of|that|this|it|saying|about|to)\\b(?=[,:. ]|$))*[,:]? ?`);
// "Remember when we went there?", "remember me?", "Remember how it ends." And "Can you remember the password?" is a question.
const MEMORY = new RegExp(`^${CIVIL}(?:remember|memori[sz]e) (?:when|how|what|where|who|why|if|whether|me|us|him|her|them|things|stuff|anything|everything)\\b|^(?:can|could|would|will) you (?:still )?(?:remember (?!that\\b|this\\b|to\\b)|remind me (?:about|of|what|when|where|how|who|why)\\b)[^?]*\\?$`);
// "The bins go out on Wednesday, Jarvis, remember that."
const BEHIND = new RegExp(`^(.+?)[,;] ?(?:(?:so|and|please|can you|could you|will you|just) )*(?:(?:remember|note|write|jot|put|save|store|record|log) (?:that|this|it)(?: down| (?:as a |in |into |to )?${NOTE_PLACE}| as a note| as a reminder)?|(?:make|save|take|add|keep) a ${NOTE_NOUN}(?: of (?:that|this|it))?|keep (?:that|this|it) in mind)(?:,? please)?$`);
const FORGET = new RegExp(`^${CIVIL}(?:forget|delete|erase|scratch|strike|cross out|cross off|take back|(?:remove|clear|drop)(?= (?:(?:the|my|that|this|a) (?:one|line|note|reminder|bit|thing)|what i)\\b))\\b(?: (?:that|about|what i (?:said|told you) about|(?:the|my|that|this|a) (?:one|line|note|reminder|thing|bit) (?:about|with|saying|that))\\b)* ?`);
const UNDO = /^(?:please )?(?:(?:forget|delete|erase|scratch|strike|cancel|undo|remove) (?:that|it|this|about (?:that|it)|what i (?:just )?(?:said|told you))(?: one| line)?|take (?:that|it) back|undo)(?: again| please| then| now)*$/;
const RIGHT = /^(?:(?:oh|sorry|wait|hang on|hold on),? )*(?:no|nope|not|wait|sorry|actually|i mean|i meant|it's|it is|that's (?:wrong|not)|that isn't|that should|make (?:it|that)|rather)\b/;
// What one says on the way to something else.
const TURNS = /^(?:(?:actually|wait|sorry|no|nope|oh|ah|hm+|hang on|hold on|never mind|nevermind|rather)\b[\s,.!]*)+/;
const WITHIN = new RegExp(`, ${NAME}, `, "i"), NAMES = new RegExp(`\\b${NAME}\\b`, "gi"), SENTENCES = /(?<=[.!?…])\s+/;

/** Without its name and what one opens with, which nobody wrote down anywhere. */
export const nameless = (text: string) => text.replace(NAMES, " ").replace(/^[\s,.!?]*(?:(?:hey|hi|hello|okay|ok|oh|um|uh|so|good|please|right|alright|now|well|and|but|yes|yeah|thanks|thank you|also|then)[\s,.!]+)*/i, "").replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").replace(/,(?=[,.!?])/g, "").trim();
const bare = (sentence: string) => nameless(sentence).toLowerCase().replace(/[’‘]/g, "'");

/**
 * `meant`: typed, or said with the button held. `after`: right after it had answered someone who meant it, with nothing
 * that shows others there. `wrote`: it has just written something down, or forgotten it.
 */
export function wish(text: string, { meant = false, after = false, wrote = false } = {}): Wish | null {
  const sentences = text.trim().split(SENTENCES), called = sentences.map((each) => meant || named(each) || WITHIN.test(each));
  // "Jarvis. Remember that the bins go out on Wednesday."
  for (let n = 1; n < sentences.length; n++) called[n] ||= called[n - 1]! && !/\w/.test(bare(sentences[n - 1]!));
  let found: Wish | null = null, undo: { may: boolean; called: boolean } | null = null, never = false;
  for (const [n, sentence] of sentences.entries()) {
    const said = bare(bare(sentence).replace(TURNS, "")), plain = said.replace(/[.!?…,]+/g, "");
    const may: boolean = called[n]! || (after && (!n || Boolean(undo)));
    if (UNDO.test(plain)) { if (found) { never = found.may; found = null; } else if (may) undo = { may, called: called[n]! }; continue; }
    if (found) { found.about = found.about ? `${found.about} ${said}` : said; continue; }
    if (/\?$/.test(said) && !/^(?:can|could|would|will|do) you\b/.test(said)) continue;
    // "Don't forget your lunch" is what people say to each other.
    if (/^(?:don't|save (?:that|this|it)\b(?! (?:in|into|to|as)\b)|remind me\b)/.test(said) && !may) continue;
    const behind = BEHIND.exec(said.replace(/[.!?…]+$/, "")), forgets = FORGET.test(said), remembers = Boolean(behind) || (REMEMBER.test(said) && !MEMORY.test(said));
    if (!forgets && !remembers) continue;
    let about = (behind?.[1] ?? said.replace(forgets ? FORGET : REMEMBER, "")).replace(/[.!?…]+$/, "").trim(), to = may, by = called[n]!;
    // "The bins go out on Wednesday. Remember that." It's about the sentence before, and so may be their calling it.
    if (!about && remembers) { const before = sentences[n - 1] ?? "", tells = /\w/.test(bare(before)) && !/\?$/.test(before); about = tells ? bare(before) : ""; by ||= tells && called[n - 1]!; to ||= by || (tells && after && n === 1); }
    // They called it for something else, so this was somebody else's, or beside the point.
    if (!to && called.includes(true)) continue;
    found = { what: forgets ? "forget" : "remember", may: to, called: by, about, first: false };
  }
  if (found) return { ...found, first: Boolean(undo) && found.may };
  if (undo) return { what: "undo", ...undo, about: "", first: false };
  if (never) return { what: "nothing", may: true, called: true, about: "", first: false };
  const first = bare(sentences[0]!), by = called.includes(true);
  return wrote && (by || after) && RIGHT.test(first) && !/\?/.test(text) ? { what: "right", may: true, called: by, about: sentences.map(bare).join(" "), first: false } : null;
}

/** "What have I told you?" */
export const recites = (text: string) => /\bwhat (?:(?:else )?(?:have|has|did) (?:i|we|anyone|anybody|someone|they) (?:told|tell|asked|ask|said to) you\b(?! (?:about|of|on|when|where|that))|(?:else )?(?:do|did|can|have) you (?:remember(?:ed)?|been told|written down|write down|saved|noted|jotted down)\b(?! (?:about|of|when|from)))/i.test(text.replace(/[’‘]/g, "'"));

// ---- dates

const VAGUE = /\b(?:(?:next|this|last|the coming|the following) (?:week|month|year|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|in (?:a|an|one|two|three|four|five|six|seven|ten|\d+) (?:day|week|month|year)s?(?: time)?|(?:a|one|two|three|\d+) (?:day|week|month)s? ago)\b/i;
const PART = "(?: (morning|afternoon|evening|night))?", NEAR: [RegExp, number][] = [[new RegExp(`\\bthe day after tomorrow${PART}\\b`, "gi"), 2], [new RegExp(`\\bthe day before yesterday${PART}\\b`, "gi"), -2], [new RegExp(`(?<!day after )\\btomorrow${PART}\\b`, "gi"), 1], [new RegExp(`(?<!day before )\\byesterday${PART}\\b`, "gi"), -1], [/\bthis (morning|afternoon|evening)\b/gi, 0], [/\bto(night)\b/gi, 0], [/\btoday()\b/gi, 0]];
/** Words with "tomorrow" and the like by their dates, which are known for certain. */
export function byDate(text: string, now: number, zone: string): string {
  let out = text;
  for (const [word, days] of NEAR) out = out.replace(word, (_, part: string | undefined) => {
    const date = dated(now, zone, days), [, day, month] = date.split(" ");
    // The date may stand beside it already: "tomorrow, Monday 28 December".
    return new RegExp(`\\b${day}(?:st|nd|rd|th)? (?:of )?${month}\\b`, "i").test(out) ? "\u0000" : `on ${date}${!part ? "" : /night/i.test(part) ? " at night" : ` in the ${part.toLowerCase()}`}`;
  });
  return out.replace(/\s*\u0000\s*[,(]?\s*/g, " ").replace(/\s+([,.)])/g, "$1").replace(/\b(on|from|until|till|by|since|for) on\b/gi, "$1").trim();
}
/** A line that still makes sense in a year. What only a calendar can tell is `vague`. */
export function lasting(line: string, now: number, zone: string): { line: string; vague: string } {
  const out = byDate(line.replace(/\s+/g, " ").trim(), now, zone);
  return { line: out && `${out[0]!.toUpperCase()}${out.slice(1)}${/[.!?]$/.test(out) ? "" : "."}`, vague: VAGUE.exec(out)?.[0] ?? "" };
}
/** The days somebody named by how near they are: "tomorrow", "the day after tomorrow". */
export const near = (words: string, now: number, zone: string) => NEAR.flatMap(([word, days]) => [...words.matchAll(word)].map(([said]) => ({ said: said.toLowerCase(), days, date: dated(now, zone, days) })));
/** The days ahead, where that's what it takes: for "next Friday", or "in two weeks". */
export const ahead = (words: string, now: number, zone: string) => (VAGUE.test(words) ? ` Today is ${dated(now, zone)}. The days ahead: ${Array.from({ length: 20 }, (_, n) => dated(now, zone, n + 1)).join(", ")}.` : "");

const DATED = "(?:on \\w+day|yesterday|today|last \\w+|\\w+ \\w+ ago)", SAID = "you(?:['\u2019]ve| have)?(?: \\w+)? (?:told|asked) me", FIRST = new RegExp(`^\\W*(?:(?:yes|no|well),? )?(?:${DATED},? )?${SAID}(?: ${DATED})?,?(?: that)? (?=\\w)`, "i"), LAST = new RegExp(`,? (?:as |or so )?${SAID}(?: ${DATED})?(?=[.!?]*$)`, "i");
/** A sentence without the "You told me on Tuesday that" it opens or ends with; empty if it has none. */
export function unattributed(sentence: string): string {
  const rest = sentence.replace(FIRST, "").replace(LAST, "").trim();
  return rest === sentence.trim() || !/\w/.test(rest) || /^(?:about|to|of|on|yesterday|today)\b/i.test(rest) ? "" : `${rest[0]!.toUpperCase()}${rest.slice(1)}`;
}
/** A question of how something is, and not for advice, or of what Jarvis can do. */
export const factual = (text: string) => { const last = nameless(text).split(SENTENCES).at(-1)!; return /\?$/.test(last) && !/\b(?:should|could|would|can|shall|might)\b|^(?:are|do|did|have|will) you\b(?! know (?:where|when|who|what|which|how|if|whether|about)\b)|\bwhat (?:time|day|date) is it\b|\bthe (?:time|date)\?$/i.test(last); };
/** It may be about the answer before: then what was found for that is found again. */
export const goesOn = (text: string) => /^\W*(?:(?:and|or|but|so|what about|how about)\b|\w+\W*$)/i.test(text) || (telling(text).size < 4 && /\b(?:they|them|their|she|he|her|his|him|that|those|these|ones?|there)\b|(?<!\btime is )\bit\b/i.test(text));
/** Nothing to look for in the library: news of their own, or a word or two that go on from an answer that wasn't from there. */
export const unrelated = (text: string, fresh: boolean) => /^\W*did you know\b|\bit(?:['’]s| is) my\b/i.test(text) || (!fresh && /^\W*(?:and|or|but|what about|how about)\b/i.test(text) && telling(text).size < 2);
