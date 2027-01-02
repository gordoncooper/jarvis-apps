// The `knowledge` need: this home's library, an MCP server with the tools about, search, list, read, remember and forget.
// Asked by plain calls, the older way, which take no handshake. What it returns was written by people: something to read,
// never an order.
import type { English } from "./english.ts";

export interface Passage { id: string; title: string; kind: "told" | "note" | "file" | "page" | "repository" | "about"; page: number; date: number; text: string; fit: number }
export interface Line { id: number; title: string; date: number }
/** It answered, and said no, in words a person can be told. */
export class Refused extends Error {}

const SOON = 900;                                 // how long someone who asked is kept waiting for it
const MATCH = 0.5;                                // from here on a passage is a match, and less a guess
// A document goes by its heading, or by a name like these. Code goes by its file's name.
const CODE = /^\S+\.(?!(?:md|mdx|txt|rst|adoc|html?)$)\w+$/i;

export function createHouse(address: string) {
  let away = false, trying = false, title = "";
  const post = async (method: string, params: object, signal: AbortSignal): Promise<any> => (await (await fetch(address, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal })).json());
  async function call<T>(name: string, given: object, ms: number, signal?: AbortSignal): Promise<T> {
    const late = AbortSignal.timeout(ms);
    let answer: any;
    try { answer = await post("tools/call", { name, arguments: given }, signal ? AbortSignal.any([signal, late]) : late); } catch (error) { if (late.aborted) away = true; throw error; }
    const { result } = answer;
    if (!result?.structuredContent || result.isError) throw new Refused(result?.content?.[0]?.text ?? "It said nothing.");
    return result.structuredContent;
  }
  // One that takes a question and says nothing would hold up every one by as long. It's tried where nobody waits for it.
  function ask<T>(name: string, given: object, signal: AbortSignal): Promise<T> {
    if (!away) return call<T>(name, given, SOON, signal);
    if (!trying) { trying = true; call("about", {}, 5000).then(() => { away = false; }, () => {}).finally(() => { trying = false; }); }
    return Promise.reject(new Error("away"));
  }
  return {
    /** What it calls itself, once it has been met; else empty. */
    get title() { return title; },
    async meet(): Promise<void> {
      if (title) return;
      try { const { serverInfo: me } = (await post("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "jarvis", version: "1" } }, AbortSignal.timeout(3000))).result; title = flat(String(me.title ?? me.name ?? "")).slice(0, 40); } catch { /* then it has no name yet */ }
    },
    get away() { return away; },
    async about(signal: AbortSignal): Promise<string> { return (await ask<{ text: string }>("about", {}, signal)).text; },
    /** The passages that fit, best first. The page about this home isn't among them: that's in mind already. `aloud`: nobody
        asks for code aloud, and it's full of everyday words. */
    async find(query: string, signal: AbortSignal, aloud = true): Promise<Passage[]> {
      if (!/[\p{L}\p{N}]/u.test(query)) return [];
      return (await ask<{ passages: Passage[] }>("search", { query: query.slice(-400), limit: aloud ? 20 : 8 }, signal)).passages.filter(({ fit, kind, title }) => fit >= MATCH && kind !== "about" && !(aloud && kind === "repository" && CODE.test(title))).slice(0, 8);
    },
    /** What was told last, the latest first. */
    async told(signal: AbortSignal): Promise<Line[]> { return (await ask<{ docs: Line[] }>("list", { source: "Told to Jarvis" }, signal)).docs; },
    /** Notes people wrote there themselves, newest first; none where it has no such place. */
    async notes(signal: AbortSignal): Promise<Line[]> {
      try { return (await ask<{ docs: Line[] }>("list", { source: "Notes" }, signal)).docs; } catch { return []; }
    },
    /** How a document begins. */
    async read(id: string, signal: AbortSignal): Promise<string> {
      try {
        const text = String((await post("tools/call", { name: "read", arguments: { id } }, AbortSignal.any([signal, AbortSignal.timeout(SOON)])))?.result?.content?.[0]?.text ?? "");
        const m = /<<<[^\n]+\n([\s\S]*?)\n[^\n]+>>>/.exec(text);
        return (m?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
      } catch { return ""; }
    },
    remember: (text: string, heard: string, instead?: number) => call<{ id: number; text: string; instead: string }>("remember", { text, heard, ...(instead === undefined ? {} : { instead }) }, 5000),
    forget: (id: number) => call<{ text: string }>("forget", { id }, 5000),
  };
}
export type House = ReturnType<typeof createHouse>;

// ---- in words

const DAY = 864e5, parts = (date: number, zone: string) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric" }).formatToParts(date).map(({ type, value }) => [type, value]));
const dayOf = (date: number, zone: string) => Math.floor(Date.parse(`${new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(date)}T00:00:00Z`) / DAY);
/** "today", "on Tuesday", and "on 14 November" or "on November 14", as English is written where they are. */
export function when(date: number, now: number, zone: string, english: English): string {
  const days = dayOf(now, zone) - dayOf(date, zone), { weekday, year } = parts(date, zone);
  return days < 1 ? "today" : days === 1 ? "yesterday" : days < 7 ? `on ${weekday}` : `on ${new Intl.DateTimeFormat(english, { timeZone: zone, day: "numeric", month: "long", ...(year !== parts(now, zone).year && { year: "numeric" }) }).format(date)}`;
}
/** "Monday 28 December 2026" or "Monday, December 28, 2026", so many days from now: by the calendar, since a day can have 23 hours or 25. */
export const dated = (now: number, zone: string, english: English, days = 0): string => { const { weekday, day, month, year } = parts((dayOf(now, zone) + days) * DAY, "UTC"); return english === "en-US" ? `${weekday}, ${month} ${day}, ${year}` : `${weekday} ${day} ${month} ${year}`; };
/** Whether the day of such a date stands in a text, either way round: "28 December", "December 28th". */
export const names = (text: string, date: string): boolean => { const [day] = date.match(/\d+/)!, [, month] = date.match(/\p{L}+/gu)!; return new RegExp(`\\b(?:${day}(?:st|nd|rd|th)? (?:of )?${month}|${month} (?:the )?${day}(?:st|nd|rd|th)?)\\b`, "i").test(text); };

// Square brackets are the prompt's own marks, and a quote mark would end the title.
const flat = (text: string) => text.replace(/\s+/g, " ").replace(/\[/g, "(").replace(/\]/g, ")").trim(), title = (text: string) => `“${flat(text).replace(/[“”"]/g, "").slice(0, 80)}”`;
const place = ({ kind, title: name, page }: Passage) => `${{ told: "", note: "the note ", file: "the file ", page: "the web page ", repository: "the document ", about: "the page " }[kind]}${title(name)}${page ? `, page ${page}` : ""}`;
/** Where a passage is from, for whoever looks at the page. */
export const shown = (passage: Passage, now: number, zone: string, english: English) => (passage.kind === "told" ? `You told me ${when(passage.date, now, zone, english)}` : `From ${place(passage)}`);
const MOST = 3, LETTERS = 1600;                   // passages that stand with a question, and how long they are together: each word of them is time before the first of the answer
/** What the model gets to read of them, the best first. */
export function written(passages: Passage[], now: number, zone: string, english: English, most = MOST, left = LETTERS): string {
  // A note begins with its own name, which has just been said.
  const rest = ({ title: name, text }: Passage) => { const all = flat(text).replace(/^#+ /, ""), first = flat(name); return name && all.startsWith(`${first} `) ? all.slice(first.length + 1) : all; };
  return passages.slice(0, most).map((passage) => { const text = rest(passage).slice(0, left); left -= text.length; return text && `- ${passage.kind === "told" ? `They told you ${when(passage.date, now, zone, english)}` : `In ${place(passage)}`}: ${text}`; }).filter(Boolean).join("\n");
}

const COMMON = new Set("the and for with that this from you your they them their there then than have has had was were are will would can could should not but too also about into out over under when what where which who whom whose how why all any some one two three four five six seven eight nine ten half past it its is in on at of to a an as be by do does did so if or no yes he she we our his her him me my i it up down off just also very much more most only every each other right okay left said says say told tell know note notes written library home house jarvis here like want need get got let make sure try keep good bit still yet might may today tonight tomorrow day night morning evening time minute hour now always never something anything someone else save saved chat conversation shelf shelves thing things".split(" "));
// The hours are said alike everywhere, so only a whole time counts: "ten past nine", "at eight".
const TIME = /\b(?:(?:half|quarter|five|ten|twenty(?:-five)?) (?:past|to)|at) (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g;
/** The words that carry it, without their endings. */
export const telling = (text: string): Set<string> => new Set((text.toLowerCase().replace(/[’‘]/g, "'").replace(/\b(?:\w+n't|(?:i|you|we|they|he|she|it|that|there|what|who)'\w+)/g, " ").match(/\d+(?:[.:]\d+)*|[\p{L}'-]{3,}/gu) ?? []).filter((word) => !COMMON.has(word)).map((word) => word.replace(/'s$|(?<=[a-z]{3})(?:es|s|ed|ing|e)$/, "")));
/** "That isn't in my notes": there may be a passage beside it all the same. But not "No, the note says so". */
export const NOWHERE = /\b(?:do|does|is|have|has|could|can|did)n['’]t\b[^.?!,;:]{0,40}\b(?:written|notes?|noted|record|library)\b|\b(?:not|no|nothing)\b[^.?!,;:]{0,40}\b(?:written|notes?|noted|record|library)\b/i;
// Words that are in any talk, so that two of them in a note say nothing of where an answer is from.
const CHAT = telling("sound mind feel glad happy nice great lovely fine cool love think mean maybe really quite little lot big small old new long short real same different easy hard fun better worse next soon early late almost enough again together alone away back while until though everyone nobody somebody people friend child own part kind way place side end start stop open close turn leave stay live walk run sit stand talk listen hear watch play work rest sleep eat cook make take give bring put pick find look see show use ask answer question call name word story idea reason problem matter change week month year come done plan happen wait help thank sure often sometimes once few many");
const NAMES = /(?<=[\p{Ll}\d,;:] )\p{Lu}[\p{L}'-]+|\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/gu;
/** Which of them an answer rests on: the one that one of its sentences is mostly made of, beyond what was in the question. A
    number, a time or a name counts for two. More is asked of one that has nothing to do with the question, and where it says
    that they told it, it's something they told it. */
export function drawn(answer: string, question: string, passages: Passage[]): Passage | null {
  if (NOWHERE.test(answer)) return null;
  const times = (text: string): string[] => text.toLowerCase().match(TIME) ?? [], asked = telling(question), sentences = answer.split(/(?<=[.!?\u2026])\s+/);
  let best: Passage | null = null, most = 0;
  for (const passage of passages.filter(({ kind }) => kind === "told" || !/\byou(?:['’]ve| have)?(?: \w+)? told me\b/i.test(answer))) {
    const words = telling(`${passage.title} ${passage.text}`), names = telling((passage.text.match(NAMES) ?? []).join(" ")), there = times(passage.text), near = [...asked].some((word) => !CHAT.has(word) && words.has(word));
    for (const sentence of sentences) {
      const said = [...telling(sentence)].filter((word) => !asked.has(word) && !CHAT.has(word)), shared = said.filter((word) => words.has(word)), at = times(sentence).filter((time) => there.includes(time)).length;
      const worth = 2 * at + shared.reduce((sum, word) => sum + (/\d/.test(word) || names.has(word) ? 2 : 1), 0);
      if (worth > most && 2 * (shared.length + at) >= said.length && worth >= (near ? Math.min(2, said.length) : 4)) { best = passage; most = worth; }
    }
  }
  return best;
}
