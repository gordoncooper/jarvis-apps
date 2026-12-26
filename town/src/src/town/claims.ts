// What can be told from a sentence without understanding it: the places, weekdays and numbers it
// names, and whether it speaks of grave things. A model's story may name only those its facts do.

import { WEEK } from "./clock.ts";
import type { PlaceId } from "./map.ts";

/** How a sentence puts something at a place. The second pattern is looser, for what a fact may be read to say. */
const PLACE_WORDS: [PlaceId | "elsewhere", RegExp, RegExp?][] = [
  ["quay", /\bquay(?:side)?\b|\bharbour wall\b/], ["light", /\blighthouse\b/, /\bthe light\b/], ["mill", /\bmill\b/], ["tavern", /\bslack rope\b|\btavern\b|\bthe inn\b|\bpub\b/],
  ["library", /\breading room\b|\blibrary\b/], ["hall", /\bhall\b/], ["square", /\bthe square\b/], ["smithy", /\bforge\b|\bsmithy\b/], ["farm", /\bfarm(?:yard)?\b/], ["orchard", /\borchard\b/],
  ["bakery", /\bbakery\b/], ["store", /\bshop\b|\bstore\b/], ["clinic", /\bsurgery\b/], ["netloft", /\bnet loft\b/], ["boatyard", /\bboatyard\b|\bslipway\b/, /\bthe slip\b/], ["beach", /\bbeach\b/],
  ["green", /\b(?:on|at|to|from|by|across|round|off) the green\b/, /\bthe green\b/], ["lookout", /\blookout\b/], ["weavers", /\bweaver's\b/], ["press", /\bpaper's office\b/], ["field", /\btop field\b/],
  ["cot1", /\bcapstan cottage\b/], ["cot2", /\bnumber two\b/], ["cot3", /\bnumber three\b/], ["cot4", /\bnumber four\b/], ["cot5", /\bgull cottage\b/], ["cot6", /\blong house\b/],
  // Little Neap has none of these.
  ["elsewhere", /\b(?:church(?:yard)?|chapel|cemetery|graveyard|school(?:house)?|hospital|railway|theatre|cinema|hotel|castle|factory)\b/],
];

/** Things nobody may be said to have done or suffered unless the facts say so. */
const GRAVE: [RegExp, RegExp?][] = [
  [/\b(?:die[ds]?|dying|dead|deaths?|funerals?|buried|burials?|corpses?|coffins?|drown(?:s|ed|ing)?|perish\w*)\b/],
  [/\b(?:kill(?:s|ed|ing|er)?|murder\w*|poison(?:ed|ing|er)|stabb\w+|hanged|strangl\w+)\b/],
  [/\b(?:steal(?:s|ing)?|stole|stolen|thie(?:f|ves)|thefts?|robb\w+|burgl\w+|swindl\w+|fraud|embezzl\w+|brib\w+)\b/],
  [/\b(?:arrest\w*|police\w*|constables?|prisons?|gaol\w*|jail\w*|magistrates?)\b/],
  [/\b(?:injur\w+|wounded|assault\w*|broke (?:his|her|their|an?) (?:arm|leg|neck|nose|back))\b/],
  [/\b(?:burn(?:s|ed|t|ing)?|ablaze|arson\w*|in flames|explo(?:ded?|sion))\b/, /\b(?:fire|bonfire|smoke)\b/],
  [/\b(?:sank|sunk|sinking|wreck(?:s|ed)?|capsiz\w+|collaps\w+|demolish\w+)\b/],
  [/\b(?:marr(?:y|ying|ied|ies|iage)|weddings?|engaged|divorc\w+|pregnan\w+|bab(?:y|ies)|birth|born)\b/],
  [/\b(?:resign(?:s|ed|ing|ation)|sacked|dismissed|elected|bankrupt\w*)\b/],
];

const SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const NTH = "third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split(" ");
const BIG: Record<string, number> = { dozen: 12, dozens: 12, hundred: 100, hundreds: 100, thousand: 1000, thousands: 1000, million: 1e6, millions: 1e6 };

/** Every number named, in figures or words: "forty-two" is "42", a clock time stays "18:05". "One" is left out, being mostly no number at all. */
export function numbersIn(text: string): Set<string> {
  const out = new Set<string>();
  let n: number | undefined;
  const done = () => { if (n !== undefined && n !== 1) out.add(String(n)); n = undefined; };
  for (const word of text.toLowerCase().match(/\d{1,2}:\d\d|\d+(?:,\d{3})*|[a-z]+/g) ?? []) {
    const small = SMALL.indexOf(word);
    const ten = TENS.indexOf(word);
    if (/^\d/.test(word)) { done(); out.add(word.includes(":") ? word : String(Number(word.replaceAll(",", "")))); }
    else if (small >= 0) { if (n !== undefined && ((n >= 20 && n < 100 && n % 10 === 0 && small < 10) || (n >= 100 && n % 100 === 0))) n += small; else { done(); n = small; } }
    else if (ten >= 0) { if (n !== undefined && n >= 100 && n % 100 === 0) n += ten * 10 + 20; else { done(); n = ten * 10 + 20; } }
    else if (BIG[word]) n = (n ?? 1) * BIG[word];
    else if (word === "and" && n !== undefined && n >= 100) continue;
    else { done(); if (NTH.includes(word)) out.add(String(NTH.indexOf(word) + 3)); }
  }
  done();
  return out;
}

export interface Claims { places: Set<string>; days: Set<string>; numbers: Set<string>; grave: Set<number> }

/** What a sentence claims; with `loosely`, what it could be taken to. */
export function claimsOf(text: string, loosely = false): Claims {
  const low = text.toLowerCase().replaceAll("’", "'");
  const hits = (strict: RegExp, loose?: RegExp) => strict.test(low) || (loosely && (loose?.test(low) ?? false));
  return {
    places: new Set(PLACE_WORDS.filter(([, strict, loose]) => hits(strict, loose)).map(([id]) => id)),
    days: new Set(WEEK.filter((day) => new RegExp(`\\b${day.toLowerCase()}`).test(low))),
    numbers: numbersIn(text),
    grave: new Set(GRAVE.flatMap(([strict, loose], i) => (hits(strict, loose) ? [i] : []))),
  };
}

const CALLED = { places: "a place", days: "a weekday", numbers: "a number", grave: "a grave matter" } as const;
/** What a sentence claims beyond its ground, in words, if anything. */
export function beyond(claims: Claims, ground: Claims): string | undefined {
  for (const key of ["places", "days", "numbers", "grave"] as const) for (const x of claims[key]) if (!(ground[key] as Set<unknown>).has(x)) return `${CALLED[key]} the facts don't have${key === "grave" ? "" : `: ${x}`}`;
  return undefined;
}

export const claimsNothing = (text: string): boolean => { const c = claimsOf(text); return !c.places.size && !c.days.size && !c.numbers.size && !c.grave.size; };
