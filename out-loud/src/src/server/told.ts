// Who is speaking to Jarvis (and whether they are taking back what was just written, or it says that it wasn't meant), plus date helpers and note-lookup
// wording. The model itself decides when to call remember or forget — no list of save/forget phrases.
import type { English } from "./english.ts";
import { NAME, named } from "./heard.ts";
import { dated, names, telling } from "./house.ts";

export interface Addressed { may: boolean; called: boolean }
export type UndoKind = "undo" | "nothing" | "first";

const UNDO = /^(?:please )?(?:(?:forget|delete|erase|scratch|strike|cancel|undo|remove) (?:that|it|this|about (?:that|it)|what i (?:just )?(?:said|told you))(?: one| line)?|take (?:that|it) back|undo|never ?mind)(?: again| please| then| now)*$/;
// What one says on the way to something else.
const TURNS = /^(?:(?:actually|wait|sorry|no|nope|oh|ah|hm+|hang on|hold on|never mind|nevermind|rather)\b[\s,.!]*)+/;
const WITHIN = new RegExp(`, ${NAME}, `, "i"), NAMES = new RegExp(`\\b${NAME}\\b`, "gi"), SENTENCES = /(?<=[.!?…])\s+/;

/** Without its name and what one opens with, which nobody wrote down anywhere. */
export const nameless = (text: string) => text.replace(NAMES, " ").replace(/^[\s,.!?]*(?:(?:hey|hi|hello|okay|ok|oh|um|uh|so|good|please|right|alright|now|well|and|but|yes|yeah|thanks|thank you|also|then)[\s,.!]+)*/i, "").replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").replace(/,(?=[,.!?])/g, "").trim();
const bare = (sentence: string) => nameless(sentence).toLowerCase().replace(/[’‘]/g, "'");

/**
 * Whether this turn was plainly meant for Jarvis, so write tools may be offered.
 * `meant`: typed, or said with the button held. `after`: right after an answer of Jarvis's own to someone who meant it.
 */
export function addressed(text: string, { meant = false, after = false } = {}): Addressed {
  if (meant) return { may: true, called: true };
  const sentences = text.trim().split(SENTENCES);
  const by = sentences.some((each) => named(each) || WITHIN.test(each));
  return { may: by || after, called: by };
}

/**
 * Deterministic undo / same-breath cancellation:
 * - "undo": the whole turn is taking back what was just written ("Forget that.", "Take that back.", "Never mind.").
 * - "nothing": they asked for something and took it back in the same breath ("... No, forget that.").
 * - "first": they took back what was just written and then said something else ("Forget that. Remember ...").
 */
export function undoWish(text: string, { wrote = false } = {}): { kind: UndoKind; rest: string } | null {
  const sentences = text.trim().split(SENTENCES);
  const isUndo = (sentence: string) => {
    const raw = bare(sentence).replace(/[.!?…,]+/g, "").trim();
    if (!wrote && /^never ?mind$/.test(raw)) return false;
    if (UNDO.test(raw)) return true;
    const stripped = bare(bare(sentence).replace(TURNS, "")).replace(/[.!?…,]+/g, "").trim();
    return Boolean(stripped) && (wrote || !/^never ?mind$/.test(stripped)) && UNDO.test(stripped);
  };
  if (sentences.length === 1) return isUndo(sentences[0]!) ? { kind: "undo", rest: "" } : null;
  if (isUndo(sentences.at(-1)!) && sentences.slice(0, -1).some((each) => /\w/.test(bare(each)))) {
    return { kind: "nothing", rest: "" };
  }
  if (isUndo(sentences[0]!)) {
    const rest = sentences.slice(1).join(" ").trim();
    return rest ? { kind: "first", rest } : { kind: "undo", rest: "" };
  }
  return null;
}

// ---- an answer that only says that Jarvis wasn't meant

const OPENS = /^\W*(?:this|that|it|the user|some(?:one|body)|people|they|sounds|seems|i think|i(?:['’]m| am) not|not)\b/i, HINTS = /\b(?:some(?:one|body)|people|user|others?|talking|speaking|directed|addressed|aimed|meant|intended|tv|television|radio|commercial|ad|advert\w*|news|conversation|pass)\b/i;
const LIKE = "(?:(?:sounds|seems|looks|appears)(?: just| more)? (?:like|to be|as if))", WHO = "(?:some(?:one|body)|(?:two |some |other )?people|others|(?:a |the )?family|a (?:person|parent|couple)|parents)", ELSE = "(?:some(?:one|body) else|another (?:person|family member)|other people|others)";
const TALKS = "(?:(?: (?:is|are|was|were)|['’](?:s|re))?(?: just)? (?:talking|speaking|chatting) (?:to|with) )";
const NOT_MEANT = [
  /(?:\bnot|n['’]t|\bnever)(?: [\w'’]+){0,3} (?:directed|addressed|aimed|meant|intended) (?:at|for|to|towards?) me\b(?! to\b)/i,
  /^\W*this\b.*\bnot (?:a question |something )?for me\b(?! to\b)/i,
  /\bso i(?:['’]ll| will| should) (?:just )?(?:pass|stay (?:quiet|silent))\W*$/i,
  new RegExp(`^\\W*the user(?: (?:is|was|seems to be|appears to be))(?: just)? (?:talking|speaking|chatting) (?:to|with) (?!me\\b|you\\b|jarvis\\b)`, "i"),
  new RegExp(`^\\W*(?:i think )?(?:(?:(?:this|that|it) )?${LIKE}|th(?:is|at)(?: is| was|['’]s))(?: just)? (?:${WHO}${TALKS}(?:each other|one another|${ELSE})|you${TALKS}${ELSE})\\b`, "i"),
  new RegExp(`^\\W*(?:this (?:is|was)|(?:(?:this|that|it) )?${LIKE})(?: just)? (?:an?|the) (?:\\w+ )?(?:conversation|exchange|chat) between\\b`, "i"),
  new RegExp(`^\\W*this (?:is|was|${LIKE})(?: (?:just|probably|likely|clearly))*(?: from)? (?:an?|the) (?:tv|television|radio|commercial|ad|advert|advertisement|news)(?: (?:ad|advert|commercial|show|program(?:me)?|broadcast|report|bulletin))?(?= (?:talking|playing|speaking|in the background)\\b|\\W*$|\\s*[,;:—–-])`, "i"),
];
const first = (text: string) => /^[^]*?[.!?…]["'”’)]*(?=\s|$)/.exec(text)?.[0];
/** "This is people talking to each other, not directed at me.": that should only have been a [pass]. */
export const unmeant = (text: string) => { const said = first(text) ?? text; return OPENS.test(said) && !/\bbut\b(?! (?:if|let|just|i['’]m)\b)/i.test(said) && NOT_MEANT.some((each) => each.test(said)); };
/** It may become one yet, as far as it's written. */
export const mayBeUnmeant = (text: string) => !first(text) && text.length < 240 && (/^\W*[\w'’]*(?:\s+[\w'’]*)?$/.test(text) || (OPENS.test(text) && (text.trim().split(/\s+/).length < 6 || HINTS.test(text))));

const SPECIFIC = /\b(?:about|for|on|regarding|concerning|with|from)\s+(?!(?:me|us|you|now|today|yesterday|earlier|recently|yet|here|there|my|our|your|the\s+(?:list|notes?|reminders?))\b)\w/i;
/** "What have I told you?", "What notes do I have?", "Read my notes." (but not topic-specific lookups like "What notes do I have about the boiler?"). */
export const recites = (text: string) => {
  const s = text.replace(/[’‘]/g, "'").trim();
  if (/\b(?:about|of|on|regarding|concerning|for|with|from|when|where)\b/i.test(s) && SPECIFIC.test(s)) return false;
  return (
    /\bwhat (?:(?:else )?(?:have|has|did) (?:i|we|anyone|anybody|someone|they) (?:told|tell|asked|ask|said to) you\b(?! (?:about|of|on|when|where|that))|(?:else )?(?:have|has|did) (?:i|we) (?:saved?|written down|write down|noted|jotted down|asked you to (?:remember|save|note|write down))\b|(?:else )?(?:do|did|can|have) you (?:remember(?:ed)?|been told|written down|write down|saved|noted|jotted down|got (?:saved|written down|noted)|have (?:saved|written down|noted))\b(?! (?:about|of|when|from)))/i.test(s) ||
    /\b(?:what (?:other )?(?:(?:types?|kinds?) of )?(?:saved )?(?:notes?|reminders?) (?:(?:do )?(?:i|we|you) (?:have|see)|are (?:there|saved|in (?:my|our|your|the) (?:notes?|reminders?)|in the library)|have (?:i|we|you) (?:saved|got|written down))|what(?:'s| is| are) (?:all )?(?:saved )?(?:in (?:my|our|your|the) (?:saved )?(?:notes?|reminders?)|in the library)|what was (?:that|the) (?:note|reminder) (?:i|we) (?:just )?(?:saved|made|added|left))\b/i.test(s) ||
    /^(?:(?:hey |hi |ok(?:ay)? |good[.!, ]*|please |can you |could you |would you |will you |jarvis[, ]*)*)(?:read|list|show(?: me)?|tell me|check|look up|recite)(?: all(?: of)?)? (?:my|our|your|the) (?:saved )?(?:notes?|reminders?)(?: in the library)?\W*$/i.test(s) ||
    /\b(?:do (?:you|i|we) have|are there|have (?:i|we) saved) any (?:other )?(?:saved )?(?:notes?|reminders?)(?: in the library)?\W*$/i.test(s)
  );
};

const LOOKUP_LEAD = /^(?:(?:can|could|would|will|do) you |please |just |go ahead and )*(?:check|find|look up|lookup|search|read|pull up|show me|tell me|give me|get|see|what(?:'s| is| are| did| do| have| was)|do (?:i|we|you) (?:have|remember|know)|is there)\b\s*/i;
const LOOKUP_FILLER = /^(?:(?:in |from |for |if (?:i|we|you) (?:have|saved) )*(?:(?:a|an|any|my|our|your|the|that|those) )*(?:saved )?(?:notes?|reminders?|library|memory|things?|lines?|(?:what )?(?:i|we|anyone) (?:told you|tell you|said|saved?|wrote down|write down|noted|asked you to (?:remember|save|note)))(?:\s+or\s+(?:a\s+)?(?:notes?|reminders?))?\s*(?:about|for|on|regarding|concerning|saying|with|from)?\s*)+/i;
/** Strip conversational note-lookup wrappers ("Check what I saved about the spare car key" -> "the spare car key") so that what's looked for isn't drowned in filler words. */
export function lookup(text: string): string {
  const clean = nameless(text).replace(/[’‘]/g, "'");
  let q = clean;
  if (LOOKUP_LEAD.test(q)) {
    const rest = q.replace(LOOKUP_LEAD, "").replace(LOOKUP_FILLER, "").replace(/[?!.]+$/, "").trim();
    if (rest && rest !== q.replace(/[?!.]+$/, "").trim() && telling(rest).size >= 1) q = rest;
  }
  return q;
}

// ---- dates

const VAGUE = /\b(?:(?:next|this|last|the coming|the following) (?:week|month|year|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|in (?:a|an|one|two|three|four|five|six|seven|ten|\d+) (?:day|week|month|year)s?(?: time)?|(?:a|one|two|three|\d+) (?:day|week|month)s? ago)\b/i;
const PART = "(?: (morning|afternoon|evening|night))?", NEAR: [RegExp, number][] = [[new RegExp(`\\bthe day after tomorrow${PART}\\b`, "gi"), 2], [new RegExp(`\\bthe day before yesterday${PART}\\b`, "gi"), -2], [new RegExp(`(?<!day after )\\btomorrow${PART}\\b`, "gi"), 1], [new RegExp(`(?<!day before )\\byesterday${PART}\\b`, "gi"), -1], [/\bthis (morning|afternoon|evening)\b/gi, 0], [/\bto(night)\b/gi, 0], [/\btoday()\b/gi, 0]];
/** Words with "tomorrow" and the like by their dates, which are known for certain. */
export function byDate(text: string, now: number, zone: string, english: English): string {
  let out = text;
  for (const [word, days] of NEAR) out = out.replace(word, (_, part: string | undefined) => {
    const date = dated(now, zone, english, days);
    // The date may stand beside it already: "tomorrow, Monday 28 December".
    return names(out, date) ? "\u0000" : `on ${date}${!part ? "" : /night/i.test(part) ? " at night" : ` in the ${part.toLowerCase()}`}`;
  });
  return out.replace(/\s*\u0000\s*[,(]?\s*/g, " ").replace(/\s+([,.)])/g, "$1").replace(/\b(on|from|until|till|by|since|for) on\b/gi, "$1").trim();
}
/** A line that still makes sense in a year. What only a calendar can tell is `vague`. */
const HAS_DATE = /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\b/i;
export function lasting(line: string, now: number, zone: string, english: English): { line: string; vague: string } {
  const out = byDate(line.replace(/\s+/g, " ").trim(), now, zone, english);
  return { line: out && `${out[0]!.toUpperCase()}${out.slice(1)}${/[.!?]$/.test(out) ? "" : "."}`, vague: HAS_DATE.test(out) ? "" : (VAGUE.exec(out)?.[0] ?? "") };
}
/** The days somebody named by how near they are: "tomorrow", "the day after tomorrow". */
export const near = (words: string, now: number, zone: string, english: English) => NEAR.flatMap(([word, days]) => [...words.matchAll(word)].map(([said]) => ({ said: said.toLowerCase(), days, date: dated(now, zone, english, days) })));
/** The days ahead, where that's what it takes: for "next Friday", or "in two weeks". */
export const ahead = (words: string, now: number, zone: string, english: English) => (VAGUE.test(words) ? ` Today is ${dated(now, zone, english)}. The days ahead: ${Array.from({ length: 20 }, (_, n) => dated(now, zone, english, n + 1)).join(english === "en-US" ? "; " : ", ")}.` : "");

const DATED = "(?:on \\w+day|yesterday|today|last \\w+|\\w+ \\w+ ago)", SAID = "you(?:['\u2019]ve| have)?(?: \\w+)? (?:told|asked) me", FIRST = new RegExp(`^\\W*(?:(?:yes|no|well),? )?(?:${DATED},? )?${SAID}(?: ${DATED})?,?(?: that)? (?=\\w)`, "i"), LAST = new RegExp(`,? (?:as |or so )?${SAID}(?: ${DATED})?(?=[.!?]*$)`, "i");
/** A sentence without the "You told me on Tuesday that" it opens or ends with; empty if it has none. */
export function unattributed(sentence: string): string {
  const rest = sentence.replace(FIRST, "").replace(LAST, "").trim();
  return rest === sentence.trim() || !/\w/.test(rest) || /^(?:about|to|of|on|yesterday|today)\b/i.test(rest) ? "" : `${rest[0]!.toUpperCase()}${rest.slice(1)}`;
}
/** A question of how something is, and not for advice, or of what Jarvis can do. */
export const factual = (text: string) => { const last = nameless(text).split(SENTENCES).at(-1)!; return /\?$/.test(last) && !/\b(?:should|could|would|can|shall|might)\b|^(?:are|do|did|have|will) you\b(?! know (?:where|when|who|what|which|how|if|whether|about)\b)|\bwhat (?:time|day|date) is it\b|\bthe (?:time|date)\?$/i.test(last); };
/** It may be about the answer before: then what was found for that is found again. */
const ACK = /^\W*(?:no|nope|nah|yes|yeah|yep|okay|ok|alright|all right|sure|fine|cool|great|thanks|thank you)(?:[,\s]+(?:that['’]s|it['’]s|i['’]m|you can)?\s*(?:okay|ok|fine|good|all right|alright|please|thanks|thank you|cool|never mind|go to sleep))*\W*$/i;
export const goesOn = (text: string) => !ACK.test(text) && (/^\W*(?:(?:and|or|but|so|what about|how about)\b|\w+\W*$)/i.test(text) || (telling(text).size < 4 && /\b(?:they|them|their|she|he|her|his|him|that|those|these|ones?|there)\b|(?<!\btime is )\bit\b/i.test(text)));
/** Nothing to look for in the library: news of their own, or a word or two that go on from an answer that wasn't from there. */
export const unrelated = (text: string, fresh: boolean) => /^\W*did you know\b|\bit(?:['’]s| is) my\b/i.test(text) || (!fresh && /^\W*(?:and|or|but|what about|how about)\b/i.test(text) && telling(text).size < 2);
