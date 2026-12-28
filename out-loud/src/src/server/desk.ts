// What Jarvis writes down, puts right, takes back and forgets, one thing after the other. Nothing is written for a turn
// before it's over; and if they go on with it all the same, before they've heard a word of the answer, what it wrote is undone.
import { type House, type Line, Refused, telling } from "./house.ts";
import type { Call } from "./model.ts";
import { plain } from "./say.ts";
import { lasting, near, type Wish } from "./told.ts";

/** id: the line, or null for one that was forgotten. old: what stood there before it was first told of it, if anything did; was: before this turn. */
interface Kept { id: number | null; line: string; old: string; was: string }
interface Done { by: number; at: number; kept: Kept[]; before: Done | null }
const JUST = 120_000;                             // how long "forget that" can be about what was written down last

const NO_LIBRARY = "I can\u2019t get at my notes right now, so nothing has changed there. Tell me again in a bit.", PERHAPS = "I can\u2019t tell whether that was written down. Ask me in a bit what you\u2019ve told me.";
const WHICH = "Nothing was written down just now. Tell me which one to forget: \u201cJarvis, forget the one about the bins.\u201d";
const NONE = "I don\u2019t have a line about that, so nothing has changed.", MEANS = (line: string) => `Do you mean this one? ${line} Then say \u201cJarvis, forget the one about\u201d, with a word that\u2019s in it.`;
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
     * What the model made of a wish. Returns what to say once it's done, or what to tell the model instead. `lines`: the
     * ones it was given, by number. `again`: it has been told once already. `about`: the page about this home.
     */
    async write(by: number, asked: Wish, lines: Line[], calls: Call[], { heard, about, zone, again, sure, signal }: { heard: string; about: string; zone: string; again: boolean; sure: Promise<void>; signal: AbortSignal }): Promise<{ say?: string; tell?: string }> {
      const tool = asked.what === "forget" ? "forget" : "remember", plans: { id: number | null; line: string; old: string; was: string }[] = [], recent = asked.what === "right" ? last?.kept.filter(({ id }) => id !== null) ?? [] : [];
      const free = <T extends { id: number | null }>(one: T | undefined) => (one && !plans.some(({ id }) => id === one.id) ? one : undefined);
      for (const { name, args } of calls) {
        let given: { line?: unknown; instead?: unknown; number?: unknown } = {};
        try { given = JSON.parse(args || "{}"); } catch { /* it's told what's missing */ }
        const one = free(lines[Number(given.instead ?? given.number) - 1]);
        if (name !== tool) return { tell: `They didn't ask for that. Call ${tool}, or answer them.` };
        if (tool === "forget") {
          if (Number(given.number) === 0) return { say: NONE };
          if (!one) return { tell: "There's no line with that number. Call it again, with 0 if it's none of them." };
          // Nothing goes on the model's word alone.
          if (!shares(one.title, asked.about)) return again ? { say: MEANS(one.title) } : { tell: `Is that the one they mean? It says: ${one.title} If so, call it again. If none is, call it with 0.` };
          plans.push({ id: one.id, line: "", old: one.title, was: one.title }); continue;
        }
        if (typeof given.line !== "string" || !given.line.trim()) return { tell: "Call remember with a line." };
        // As it will be said, so it's one and the same.
        const { line, vague } = lasting(plain(given.line), Date.now(), zone);
        if (vague) return again ? { say: `Which date is \u201c${vague}\u201d? Tell me the whole thing again with it.` } : { tell: `Nobody can tell in a year when \u201c${vague}\u201d was. Call it again with the date.` };
        // Days are easy to get wrong by one.
        const wrong = near(heard, Date.now(), zone).find(({ days, date }) => days && !line.includes(date.split(" ").slice(1, 3).join(" ")));
        if (wrong && calls.length < 2) return again ? { say: "I\u2019m not sure of the date. Tell me the whole thing again with it." } : { tell: `\u201c${wrong.said}\u201d is ${wrong.date}. Call it again with that date.` };
        // What goes has to have a word in common with what comes.
        const fixed = free(recent.find(({ id }) => id === one?.id) ?? recent.find((each) => shares(each.line, line)));
        if (recent.length && !(fixed && shares(fixed.line, line))) return { tell: `That has nothing to do with \u201c${recent.at(-1)!.line}\u201d. If they're putting that right, call remember with the whole sentence as it should be. If not, answer them.` };
        // It seldom says by itself that a line no longer holds.
        const old = one && shares(one.title, line) && !apart(one.title, line, about) ? one : undefined, might = lines.map(({ title }, n) => ({ title, n: n + 1, words: alike(title, line) })).filter(({ title, words }) => words && !apart(title, line, about)).sort((a, b) => b.words - a.words).slice(0, 3);
        if (!fixed && !old && !again && might.length) return { tell: `Nothing is written down yet. ${might.map(({ title, n }) => `Line ${n} says: \u201c${title}\u201d`).join(" ")} Does ${might.length > 1 ? "any of them" : "it"} no longer hold, now that they say \u201c${line}\u201d? Then call remember again with its number as instead. If all of it can be true at once, call it again with 0.` };
        plans.push(fixed ? { id: fixed.id, line, old: fixed.old, was: fixed.line } : old ? { id: old.id, line, old: old.title, was: old.title } : { id: null, line, old: "", was: "" });
      }
      await over(sure, signal);
      return next(async () => {
        if (signal.aborted) return {};
        const kept: Kept[] = [], done: string[] = [];
        try {
          for (const { id, line, old, was } of plans) {
            if (!line) { const { text } = await house.forget(id!); kept.push({ id: null, line, old: text, was: text }); done.push(`${done.length ? "And" : "Okay, I\u2019ve forgotten"} this: ${text}`); continue; }
            const now = await house.remember(line, heard, id ?? undefined);
            kept.push({ id: now.id, line: now.text, old, was });
            done.push(recent.length ? `Okay, this instead: ${now.text}` : `${done.length ? "And" : "Okay, I\u2019ll remember"}: ${now.text}${now.instead ? ` Until now it was: ${now.instead}` : ""}`);
          }
        } catch (error) { console.error("knowledge:", (error as Error).name); done.push(done.length ? `The rest I couldn\u2019t write down.` : why(error)); }
        if (kept.length) last = { by, at: performance.now(), kept, before: last };
        return { say: done.join(" ") };
      });
    },
  };
}
export type Desk = ReturnType<typeof createDesk>;
