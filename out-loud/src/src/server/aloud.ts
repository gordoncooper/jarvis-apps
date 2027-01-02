// What every open page is saying. Another one in the same room hears that too, and would take it for a person: two of
// them would answer each other for as long as the model does.
import { bare } from "./heard.ts";
import { say } from "./say.ts";

const STAYS = 30_000, SHORT = 5000;               // how long after it was said it's still taken for that; a word or two, less

export function createAloud() {
  let said: { by: object; words: string[]; until: number }[] = [];
  const busy = new WeakMap<object, number>();     // until when each page has something to say
  return {
    // `by` starts on this once it's done with what it was saying. The seconds are those there's sound for by now.
    add(by: object, text: string, seconds: number) {
      const now = performance.now();
      said = [...said.filter((each) => now - each.until < STAYS), { by, words: bare(say(text)).split(" "), until: now }];
      this.more(by, seconds);
    },
    // There's more sound for the last of it.
    more(by: object, seconds: number) {
      const last = said.findLast((each) => each.by === by), until = Math.max(performance.now(), busy.get(by) ?? 0) + seconds * 1000;
      busy.set(by, until); if (last) last.until = until;
    },
    // Seconds of sound a page still has, below zero for as long as it has had none.
    left(by: object) { return ((busy.get(by) ?? performance.now()) - performance.now()) / 1000; },
    // It was cut short, or never begun. It may still go on with it.
    stop(by: object) { busy.delete(by); },
    // Is this what another page was saying? A recogniser gets a word wrong now and then.
    was(text: string, me: object) {
      // That page may say "two thirty" where this one says "half past two".
      return (["en-GB", "en-US"] as const).some((english) => {
        const now = performance.now(), heard = bare(say(text, english)).split(" ").filter(Boolean), stays = heard.length < 3 ? SHORT : STAYS;
        const others = said.filter(({ by, until }) => by !== me && now - until < stays).flatMap(({ words }) => words);
        return heard.length > 0 && others.some((_, at) => inOrder(heard, others.slice(at, at + heard.length + 2)) >= heard.length * 0.75);
      });
    },
  };
}
export type Aloud = ReturnType<typeof createAloud>;

// How many of these words come in that order in those.
function inOrder(a: string[], b: string[]): number {
  let row = new Array(b.length + 1).fill(0);
  for (const word of a) { const next = [0]; for (let j = 0; j < b.length; j++) next.push(word === b[j] ? row[j] + 1 : Math.max(row[j + 1], next[j])); row = next; }
  return row[b.length];
}
