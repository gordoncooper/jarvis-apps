// What Jarvis writes down, puts right, takes back and forgets, one thing after the other. Nothing is written for a turn
// before it's over; and if they go on with it all the same, before they've heard a word of the answer, what it wrote is undone.
import type { English } from "./english.ts";
import { type House, type Line, names, Refused, telling } from "./house.ts";
import type { Call } from "./model.ts";
import { plain } from "./say.ts";
import { ahead, lasting, nameless, near } from "./told.ts";

/** id: the line, or null for one that was forgotten. old: what stood there before it was first told of it, if anything did; was: before this turn. */
export interface Kept { id: number | null; line: string; old: string; was: string }
interface Done { by: number; at: number; kept: Kept[]; before: Done | null }
const JUST = 120_000;                             // how long "forget that" can be about what was written down last

const NO_LIBRARY = "I can\u2019t get at my notes right now, so nothing has changed there. Tell me again in a bit.", PERHAPS = "I can\u2019t tell whether that was written down. Ask me in a bit what you\u2019ve told me.";
const WHICH = "Nothing was written down just now. Tell me which note you want me to forget.";
const NONE = "I don\u2019t have a line about that, so nothing has changed.", MEANS = (line: string) => `Do you mean this one? ${line} Tell me a word from the one you want forgotten.`;
export const SAYS = { away: NO_LIBRARY, which: WHICH, never: "Okay, nothing\u2019s written down." };
const alike = (a: string, b: string) => { const words = telling(b); return [...telling(a)].filter((word) => words.has(word)).length; };
/** Whether two lines have a word in common that says something. */
export const shares = (a: string, b: string) => alike(a, b) > 0;
// The page about this home knows who goes by what, and who is somebody.
/** Words, and the other half of each name of two that's in them: whoever says grandma means Odile, if the page has a Grandma Odile. */
export const known = (words: string, about: string) => [words, ...(about.match(/\p{Lu}[\p{L}'-]+ \p{Lu}[\p{L}'-]+/gu) ?? []).filter((name) => shares(name, words))].join(" ");
/** Lines that begin with two people's names are about two people, and neither takes the other's place. */
function apart(a: string, b: string, about: string): boolean {
  const [one, other] = [a, b].map((line) => { const name = /^[\p{L}-]*/u.exec(line)![0]; return name && new RegExp(`[\\p{L},] ${name}(?!\\p{L})`, "u").test(about) ? name : ""; });
  return Boolean(one && other && one !== other && !shares(known(one, about), other));
}
const why = (error: unknown) => (error instanceof Refused ? `I can\u2019t write that down. ${error.message}` : (error as { code?: string }).code === "ConnectionRefused" ? NO_LIBRARY : PERHAPS);

export function createDesk(house: House) {
  let last: Done | null = null, work: Promise<unknown> = Promise.resolve();
  const next = <T>(job: () => Promise<T>): Promise<T> => { const mine = work.then(job); work = mine.catch(() => {}); return mine; };
  const over = (sure: Promise<void>, signal: AbortSignal) => Promise.race([sure, new Promise<void>((go) => { signal.addEventListener("abort", () => go(), { once: true }); })]);
  const back = (text: string, id: number | null) => house.remember(text, "", id ?? undefined);

  // Things as they were before what was written last, and what to say of it.
  async function restore(): Promise<string> {
    if (!last) return WHICH;                      // another device has just done it
    const done: string[] = [], now = await house.told(AbortSignal.timeout(5000));
    for (const { id, line, old } of last.kept) {
      const there = now.find((each) => each.id === id);
      if (there && there.title !== line) done.push(`Somebody has changed that line since, so I\u2019ve left it: ${there.title}`);
      else if (old) { await back(old, there ? id : null); done.push(`Okay, it\u2019s back to this: ${old}`); }
      else { if (there) await house.forget(id!); done.push(`Okay, I\u2019ve forgotten this: ${line}`); }
    }
    last = null;
    return done.join(" ");
  }

  return {
    /** Everything that's under way is done. */
    idle: () => work,
    get last() { return last && performance.now() - last.at < JUST ? last : null; },
    /** The number of the line that's about it, where one is more so than any other. 0 where that takes thinking. */
    only(lines: Line[], about: string): number {
      const by = lines.map(({ title }, n) => ({ n: n + 1, words: alike(title, about) })).sort((a, b) => b.words - a.words);
      return by[0]?.words && by[0].words > (by[1]?.words ?? 0) ? by[0].n : 0;
    },
    takeBack: (sure: Promise<void>, signal: AbortSignal): Promise<string> => over(sure, signal).then(() => next(async () => { if (signal.aborted) return ""; try { return await restore(); } catch (error) { return why(error); } })),
    /** That turn wasn't over, or came to nothing before they heard of it. */
    undo(by: number) {
      void next(async () => {
        if (last?.by !== by) return;
        for (const { id, was } of [...last.kept].reverse()) if (was || id === null) await back(was, id); else await house.forget(id);
        last = last.before;
      }).catch((error) => console.error("knowledge:", (error as Error).name));
    },
    /**
     * Carries out remember/forget tool calls. Returns what to say once done, or a tool reply telling the model what it needs
     * to check first (e.g. numbered lines, a date, or a conflicting line).
     */
    async write(
      by: number,
      lines: Line[],
      calls: Call[],
      { heard, about, zone, english, again, listed, recent, restoreFirst = false, sure, signal }: {
        heard: string; about: string; zone: string; english: English; again: boolean; listed: boolean; recent: Kept[]; restoreFirst?: boolean; sure: Promise<void>; signal: AbortSignal;
      },
    ): Promise<{ say?: string; tell?: string; listed?: boolean }> {
      const plans: { id: number | null; line: string; old: string; was: string; isFix: boolean }[] = [];
      const recentWritten = recent.filter(({ id }) => id !== null);
      const free = <T extends { id: number | null }>(one: T | undefined) => (one && !plans.some(({ id }) => id === one.id) ? one : undefined);
      const numbered = lines.map(({ title }, n) => `${n + 1}. ${title}`).join("\n");
      for (const { name, args } of calls) {
        let given: { line?: unknown; instead?: unknown; number?: unknown; about?: unknown } = {};
        try { given = JSON.parse(args || "{}"); } catch { /* it's told what's missing */ }
        if (name === "forget") {
          if (!lines.length) return { say: NONE };
          const aboutText = typeof given.about === "string" && given.about.trim() ? given.about.trim() : nameless(heard);
          const aboutWords = known(aboutText, about);
          const num = Number(given.number);
          if (!listed) {
            // Fast path: if one line uniquely matches their words, forget it straight away without an extra round.
            const unique = this.only(lines, aboutWords);
            if (unique > 0) {
              const target = free(lines[unique - 1]);
              if (target) { plans.push({ id: target.id, line: "", old: target.title, was: target.title, isFix: false }); continue; }
            }
            return {
              listed: true,
              tell: `Nothing has been forgotten yet. Here are the saved lines:\n${numbered}\nCall forget again with the number of the one they mean, or 0 if it's none of them.`,
            };
          }
          if (num === 0) return { say: NONE };
          const one = free(lines[num - 1]);
          if (!one) return { tell: "There's no line with that number. Call it again, with 0 if it's none of them." };
          // Nothing goes on the model's word alone.
          if (!shares(one.title, aboutWords) && !shares(one.title, known(nameless(heard), about))) {
            return again ? { say: MEANS(one.title) } : { tell: `Is that the one they mean? It says: ${one.title} If so, call it again. If none is, call it with 0.` };
          }
          plans.push({ id: one.id, line: "", old: one.title, was: one.title, isFix: false });
          continue;
        }
        if (name !== "remember") return { tell: "Call remember or forget, or answer them." };
        if (typeof given.line !== "string" || !given.line.trim()) return { tell: "Call remember with a line." };
        // As it will be said, so it's one and the same.
        const nowMs = Date.now();
        const { line, vague } = lasting(plain(given.line), nowMs, zone, english);
        if (vague) return again ? { say: `Which date is \u201c${vague}\u201d? Tell me the whole thing again with it.` } : { tell: `Nobody can tell in a year when \u201c${vague}\u201d was.${ahead(vague, nowMs, zone, english)} Replace \u201c${vague}\u201d with the exact calendar date and call remember again.` };
        // Days are easy to get wrong by one.
        const wrong = near(heard, nowMs, zone, english).find(({ days, date }) => days && !names(line, date));
        if (wrong && calls.length < 2) return again ? { say: "I\u2019m not sure of the date. Tell me the whole thing again with it." } : { tell: `\u201c${wrong.said}\u201d is ${wrong.date}. Call it again with that date.` };
        const insteadGiven = given.instead !== undefined && given.instead !== null;
        const insteadNum = Number(given.instead ?? 0);
        const one = insteadNum > 0 ? free(lines[insteadNum - 1]) : undefined;
        // If they just wrote a line and are putting it right (either by number or by shared words without explicit instead: 0), update that line.
        const byRecentNum = one ? free(recentWritten.find(({ id }) => id === one.id)) : undefined;
        const byRecentWord = !insteadGiven ? free(recentWritten.find((each) => shares(each.line, line) && !apart(each.line, line, about))) : undefined;
        if (byRecentNum && !shares(byRecentNum.line, line)) {
          return { tell: `That has nothing to do with \u201c${byRecentNum.line}\u201d. If they're putting that right, call remember with the whole sentence as it should be. If it's a separate new note, call remember with instead: 0. If not a note, just answer them.` };
        }
        const fixed = byRecentNum ?? byRecentWord;
        if (fixed) {
          plans.push({ id: fixed.id, line, old: fixed.old, was: fixed.line, isFix: true });
          continue;
        }
        // Check existing saved lines for an update/conflict.
        const old = one && shares(one.title, line) && !apart(one.title, line, about) ? one : undefined;
        const might = lines
          .map(({ title }, n) => ({ title, n: n + 1, words: alike(title, line) }))
          .filter(({ title, words }) => words && !apart(title, line, about))
          .sort((a, b) => b.words - a.words)
          .slice(0, 3);
        if (!old && !again && might.length) {
          return {
            listed: true,
            tell: `Nothing is written down yet. ${might.map(({ title, n }) => `Line ${n} says: \u201c${title}\u201d`).join(" ")} Does ${might.length > 1 ? "any of them" : "it"} no longer hold, now that they say \u201c${line}\u201d? Then call remember again with \u201c${line}\u201d and its number as instead. If all of it can be true at once, call remember again with \u201c${line}\u201d and 0.`,
          };
        }
        plans.push(old ? { id: old.id, line, old: old.title, was: old.title, isFix: false } : { id: null, line, old: "", was: "", isFix: false });
      }
      await over(sure, signal);
      return next(async () => {
        if (signal.aborted) return {};
        const kept: Kept[] = [], done: string[] = [];
        try {
          if (restoreFirst && plans.length && last) {
            const restored = await restore();
            if (restored) done.push(restored);
          }
          for (const { id, line, old, was, isFix } of plans) {
            if (!line) {
              const { text } = await house.forget(id!);
              kept.push({ id: null, line, old: text, was: text });
              done.push(`${done.length && !restoreFirst ? "And" : "Okay, I\u2019ve forgotten"} this: ${text}`);
              continue;
            }
            const now = await house.remember(line, heard, id ?? undefined);
            kept.push({ id: now.id, line: now.text, old, was });
            done.push(isFix ? `Okay, this instead: ${now.text}` : `${done.length ? "And" : "Okay, I\u2019ll remember"}: ${now.text}${now.instead ? ` Until now it was: ${now.instead}` : ""}`);
          }
        } catch (error) {
          console.error("knowledge:", (error as Error).name);
          done.push(done.length ? `The rest I couldn\u2019t write down.` : why(error));
        }
        if (kept.length) last = { by, at: performance.now(), kept, before: last };
        return { say: done.join(" ") };
      });
    },
  };
}
export type Desk = ReturnType<typeof createDesk>;
