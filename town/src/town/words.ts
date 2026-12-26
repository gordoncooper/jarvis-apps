// The shape of everything written by hand: what people say, what happens to them, and how the paper
// tells it when there's no model to write it. Slots in braces are filled by the simulation.

import type { PlaceId } from "./map.ts";

/** What one person says. Every line fits a speech bubble: 110 characters at most, better 70. */
export interface Voice {
  /** To someone they like. */ hello: string[];
  /** To someone they don't, or aren't sure of. */ cool: string[];
  /** Their own small talk: work, body, town, whatever they notice. True on any day. */ chat: string[];
  fine: string[]; rain: string[]; wind: string[]; snow: string[]; fog: string[];
  /** Passing on news. {news} is a whole sentence with its full stop, such as: Femke and Gunvor had words about the ironwork. */ news: string[];
  /** Hearing bad news about somebody. */ sorry_to_hear: string[];
  /** Hearing news that's good or odd. */ well_well: string[];
  /** Telling a friend something they shouldn't. {news} as above. */ secret: string[];
  /** Starting a quarrel. {about} is a noun phrase, such as: the ironwork. */ gripe: string[];
  /** Answering back in a quarrel, whatever it's about. */ retort: string[];
  /** The last word before walking off. */ off: string[];
  /** Saying sorry, their way. {about} as above. */ sorry: string[];
  /** Taking an apology. */ forgive: string[];
  /** Not taking it. */ refuse: string[];
  /** Asking a favour. {thing} completes "give me a hand with": the roof. */ ask: string[];
  yes: string[]; no: string[]; thanks: string[];
  /** Asking someone along. {plan} is like: supper at the Slack Rope tomorrow. */ invite: string[];
  /** Giving a present. {thing} is like: a jar of honey. */ give: string[];
  /** Saying they love someone, or asking them to walk out. */ love: string[];
  /** Told they're loved: yes, and no. */ love_yes: string[]; love_no: string[];
  /** Asking for money owed. {coins} is a number. */ dun: string[];
  bye: string[];
  /** To the visitor, a stranger who leans over the wall and talks to people. */
  visitor_hello: string[];
  /** They haven't an answer to that. */ visitor_shrug: string[];
  /** Asked about themselves. */ visitor_self: string[];
  /** Woken, or nearly asleep. */ visitor_asleep: string[];
  /** Diary: how an entry opens after a good day, an ordinary one, a bad one; and how one ends. No slots. */
  diary_good: string[]; diary_plain: string[]; diary_bad: string[]; diary_end: string[];
}

/** Something that befalls people. It really happens in the simulation, so it may not claim more than it does. */
export interface Incident {
  id: string;
  /** Whose it is: an id, or "*" for anyone. {a} in the text is their short name. */
  a: string;
  /** Someone else in it: an id, "*" for anyone else, or absent. {b} in the text. */
  b?: string;
  /** Where its sentence says or implies it happened: a place, at a's home, indoors, out of doors, or
   *  "away" for a thing that no one place would hold. Absent when it could have been anywhere. */
  at?: PlaceId | "home" | "in" | "out" | "away";
  /** A secret kept from b to b's face, so they're both there. */
  facing?: boolean;
  /** One plain past-tense sentence, as a neighbour would tell it, with {a} and {b}. */
  said: string;
  /** Completes "words about …": a noun phrase, no slots but {a} or {b}. */
  about: string;
  /** 10 a trifle, 30 worth telling, 50 the talk of the evening, 70 the talk of the week. */
  weight: number;
  /** What it does to how a feels, -25 to 25; and b. */
  mood: number;
  moodB?: number;
  /** What it does to b's feeling for a, -30 to 30. */
  tie?: number;
  /** Coins a gains or loses, -15 to 15. */
  coins?: number;
  /** Only a knows it, and b would mind: it can come out later. */
  secret?: boolean;
  /** Seen by whoever is about. False when it happens alone indoors. */
  seen: boolean;
  /** Only in this season (0 spring to 3 winter), or this weather. */
  season?: number;
  weather?: "rain" | "wind" | "snow" | "fog" | "fine";
}

/** One way a secret from before day one comes out. */
export interface Reveal {
  /** The PAST id it brings out. */
  secret: string;
  /** Other secrets that must be out first. */
  after?: string[];
  /** One plain past-tense sentence saying how it came out, true and complete in itself. */
  said: string;
  about: string;
  /** Where it happens, and who must be there: someone only spoken of isn't. */
  place: PlaceId;
  there: string[];
  /** The same in one breath, as it's passed on: 88 characters at most. */
  brief: string;
  /** Who learns it all. The rest of the town hears as gossip travels. */
  learns: string[];
  weight: number;
  /** What it does to how one person feels about another, -60 to 60. */
  ties: { from: string; to: string; by: number }[];
  /** What it does to moods, -30 to 30. */
  moods?: Record<string, number>;
}
