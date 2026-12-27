// When someone asks to have something written down or forgotten, and whether they asked Jarvis. The model is offered the
// tools for it only when both are so, however sure it is by itself: a television says "remember" too.
import { NAME, named } from "./heard.ts";
import { dated } from "./house.ts";

/** right: another word on what was written down just now. undo: it's to be as it was before that. */
export interface Wish { what: "remember" | "forget" | "right" | "undo"; may: boolean; about: string }

const CIVIL = "(?:(?:can|could|would|will) you |please |kindly |just |also |always |i(?:'d| would) like you to |i (?:want|need) you to |you (?:should|have to|need to|must) |let's )*";
const REMEMBER = new RegExp(`^${CIVIL}(?:remember|memori[sz]e|write (?:it |this |that )?down|make (?:yourself )?a note|take (?:a )?note|note (?:it |this |that )?down|note that|bear in mind|keep in mind|don't (?:you )?forget)\\b[,:]?(?: (?:of|that|this|it|down)\\b(?=[,:. ]|$))*[,:]? ?`);
// "Remember when we went there?", "remember me?", "Remember how it ends."
const MEMORY = new RegExp(`^${CIVIL}(?:remember|memori[sz]e) (?:when|how|what|where|who|why|if|whether|me|us|him|her|them|things|stuff|anything|everything)\\b`);
// "The bins go out on Wednesday, Jarvis, remember that."
const BEHIND = /^(.+?)[,;] ?(?:(?:so|and|please|can you|could you|will you) )*(?:remember|note|write) (?:that|this|it)(?: down)?(?:,? please)?$/;
const FORGET = new RegExp(`^${CIVIL}(?:forget|delete|erase|scratch|strike|cross out|cross off|take back)\\b(?: (?:that|about|what i (?:said|told you) about|the (?:one|line|thing|bit) (?:about|with))\\b)* ?`);
const UNDO = /^(?:no,? )?(?:please )?(?:(?:forget|delete|erase|scratch|strike|cancel|undo|remove) (?:that|it|this|about (?:that|it)|what i (?:just )?(?:said|told you))(?: one| line)?|take (?:that|it) back|undo)(?: again| please| then| now)*$/;
const RIGHT = /^(?:(?:oh|sorry|wait|hang on|hold on),? )*(?:no|nope|not|wait|sorry|actually|i mean|i meant|it's|it is|that's (?:wrong|not)|that isn't|that should|make (?:it|that)|rather)\b/;
const WITHIN = new RegExp(`, ${NAME}, `, "i");
const NAMES = new RegExp(`\\b${NAME}\\b`, "gi");
const SENTENCES = /(?<=[.!?…])\s+/;

/** Without its name and what one opens with, which nobody wrote down anywhere. */
export const nameless = (text: string) => text.replace(NAMES, " ").replace(/^[\s,.!?]*(?:(?:hey|hi|hello|okay|ok|oh|um|uh|so|good|please|right|alright|now|well|and|but|yes|yeah|thanks|thank you|also|then)[\s,.!]+)*/i, "").replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").replace(/,(?=[,.!?])/g, "").trim();
const bare = (sentence: string) => nameless(sentence).toLowerCase().replace(/[’‘]/g, "'");

/**
 * `meant`: typed, or said with the button held. `after`: right after it had answered, with nothing that shows others
 * there. `wrote`: what was answered was that something is written down or forgotten.
 */
export function wish(text: string, { meant = false, after = false, wrote = false } = {}): Wish | null {
  const sentences = text.trim().split(SENTENCES), called = sentences.map((each) => meant || named(each) || WITHIN.test(each));
  // "Jarvis. Remember that the bins go out on Wednesday."
  for (let n = 1; n < sentences.length; n++) called[n] ||= called[n - 1] && !bare(sentences[n - 1]).replace(/\W/g, "");
  for (const [n, sentence] of sentences.entries()) {
    const said = bare(sentence), plain = said.replace(/[.!?…,]+/g, ""), behind = BEHIND.exec(said.replace(/[.!?…]+$/, "")), to = called[n] || (after && !n);
    if (UNDO.test(plain) && (wrote || to)) return { what: "undo", may: to, about: "" };
    if (/\?$/.test(said) && !/^(?:can|could|would|will) you\b/.test(said)) continue;
    // "Don't forget your lunch" is what people say to each other.
    if (/^don't/.test(said) && !to) continue;
    const forgets = FORGET.test(said) && !UNDO.test(plain), remembers = Boolean(behind) || (REMEMBER.test(said) && !MEMORY.test(said));
    if (!forgets && !remembers) continue;
    const about = behind?.[1] ?? said.replace(forgets ? FORGET : REMEMBER, "").replace(/[.!?…]+$/, "").trim();
    // "The bins go out on Wednesday. Remember that." It's about what was said before, and so is their calling it.
    const back = !about && remembers;
    const may = to || (back && (called.slice(0, n).includes(true) || after));
    // They called it for something else, so this was somebody else's, or beside the point.
    if (!may && called.includes(true)) continue;
    return { what: forgets ? "forget" : "remember", may, about: [back ? sentences.slice(0, n).map(bare).join(" ") : about, ...sentences.slice(n + 1).map(bare)].join(" ").trim() };
  }
  if (wrote && RIGHT.test(bare(sentences[0]).replace(/^,\s*/, ""))) return { what: "right", may: called.includes(true) || after, about: sentences.map(bare).join(" ") };
  return null;
}

/** "What have I told you?" */
export const recites = (text: string) => /\bwhat (?:(?:else )?(?:have|has|did) (?:i|we|anyone|anybody|someone|they) (?:told|tell|asked|ask|said to) you\b(?! (?:about|of|on|when|where|that))|(?:else )?(?:do|did|can|have) you (?:remember(?:ed)?|been told|written down|write down|noted)\b(?! (?:about|of|when|from)))/i.test(text.replace(/[’‘]/g, "'"));

// ---- dates

const VAGUE = /\b(?:(?:next|this|last|the coming|the following) (?:week|month|year|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|in (?:a|an|one|two|three|four|five|six|seven|ten|\d+) (?:day|week|month|year)s?(?: time)?|(?:the )?day (?:after tomorrow|before yesterday)|(?:a|one|two|three|\d+) (?:day|week|month)s? ago)\b/i;
const NEAR: [RegExp, number, string][] = [[/\btomorrow (morning|afternoon|evening|night)\b/gi, 1, " in the $1"], [/\byesterday (morning|afternoon|evening|night)\b/gi, -1, " in the $1"], [/\bthis (morning|afternoon|evening)\b/gi, 0, " in the $1"], [/\btonight\b/gi, 0, " in the evening"], [/\btomorrow\b/gi, 1, ""], [/\byesterday\b/gi, -1, ""], [/\btoday\b/gi, 0, ""]];
/** A line that still makes sense in a year: "tomorrow" is that day's date. What only a calendar can tell is `vague`. */
export function lasting(line: string, now: number, zone: string): { line: string; vague: string } {
  let out = line.replace(/\s+/g, " ").trim();
  const vague = VAGUE.exec(out)?.[0] ?? "";
  // The date may stand beside it already: "tomorrow, Monday 28 December".
  for (const [word, days, more] of NEAR) out = out.replace(word, (all, part) => { const date = dated(now, zone, days), [weekday, day, month] = date.split(" "); return out.includes(`${day} ${month}`) ? "\u0000" : `on ${date}${more.replace("$1", part)}`.replace("in the night", "at night"); });
  out = out.replace(/\s*\u0000\s*[,(]?\s*/g, " ").replace(/\s+([,.)])/g, "$1").replace(/\b(on|from|until|till|by|since|for) on\b/gi, "$1").trim();
  return { line: out && `${out[0].toUpperCase()}${out.slice(1)}${/[.!?]$/.test(out) ? "" : "."}`, vague };
}
/** The days ahead, for whoever has to work out "next Thursday". */
export const calendar = (now: number, zone: string) => Array.from({ length: 14 }, (_, n) => `${dated(now, zone, n)}${["  is today", " is tomorrow"][n] ?? ""}`.replace("  ", " ")).join(", ");
