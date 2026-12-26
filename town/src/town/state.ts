// Everything the town is at one moment, as plain JSON: it's what the database keeps.

import type { PlaceId, Pose } from "./map.ts";
import type { Seed } from "./rng.ts";
import type { HappeningKind, WorkKind } from "../web/scene/contract.ts";

export type Kind =
  | "past" | "quarrel" | "madeup" | "spoke" | "helped" | "sheltered" | "letdown" | "stoodup" | "met" | "gave" | "lent" | "repaid" | "dunned" | "letoff"
  | "incident" | "out" | "ill" | "visited" | "well" | "courting" | "refused" | "engaged" | "wed" | "parted" | "won" | "festival"
  | "council" | "begun" | "built" | "damage" | "whale" | "balloon" | "fire" | "goose" | "marrow" | "fiddler" | "crate" | "lights"
  | "gale" | "returned" | "kept" | "note" | "snow" | "turned" | "swam" | "decided" | "got" | "visitor";

/** Something that happened. Nobody can say it did unless it's one of these. */
export interface Fact {
  id: number;
  t: number;
  kind: Kind;
  who: string[];
  place: PlaceId | null;
  /** One plain past-tense sentence. */
  said: string;
  /** The same in one breath, for passing on, when that's long. */
  brief?: string;
  /** Completes "words about …". */
  about: string;
  thing?: string;
  coins?: number;
  weight: number;
  secret?: boolean;
  /** Who would mind, and what it does to how they feel about who[0]. */
  hurts?: string[];
  sting?: number;
  /** For something from before day one: its id in PAST. */
  past?: string;
  /** What was said at the time, if words were the event. */
  lines?: Line[];
}

export interface Known { how: "did" | "saw" | "heard"; from?: string; t: number; s: number }

export interface Tie {
  /** -100 to 100. */
  warm: number;
  /** 0 to 100. */
  spark: number;
  /** When they last spoke. */
  at: number;
  /** The fact this one holds against the other, and since when. */
  sore?: number;
  soreAt?: number;
}

export type Errand = "apologise" | "confront" | "confess" | "dun" | "repay" | "give" | "tell" | "ask" | "propose";
export type Date_ = "meet" | "shelter" | "help" | "scene" | "festival" | "council" | "look" | "sit with" | "hand in";

/** Something a person means to do. An errand is about finding someone; a date has a place and an hour. */
export interface Plan {
  do: Errand | Date_;
  who?: string;
  place?: PlaceId;
  at: number;
  until: number;
  thing?: string;
  fact?: number;
  coins?: number;
  /** For a hand given: this is the one being helped. */
  mine?: boolean;
  /** When they got there, once they have. */
  came?: number;
  /** Minutes the other has been there since a little before the hour, and minutes of those with this one there too. */
  seen?: number;
  both?: number;
  /** Their own words for why, when they had any. */
  why?: string;
}

export type DoingKind = "sleep" | "wash" | "eat" | "work" | "walk" | "talk" | "rest" | "errand" | "drink" | "play" | "ill" | "watch" | "visitor";

export interface Doing {
  kind: DoingKind;
  /** Completes "Gunvor is …". */
  label: string;
  pose: Pose;
  since: number;
  until: number;
  /** Who it's done with, and what they're doing when that one isn't there: nobody has company who's gone. */
  with?: string;
  alone?: string;
  /** Done on the move, round and round the place. */
  roam?: boolean;
}

export interface Stand { x: number; z: number; face: number; place: PlaceId; spot: number; inside: boolean }

export interface Living {
  at: Stand;
  /** The way they're walking, and the times they set off and arrive; and what they'll do there. */
  go: { pts: [number, number][]; t0: number; t1: number; to: Stand; then: Doing } | null;
  doing: Doing;
  food: number;
  mood: number;
  purse: number;
  ill: number;
  plans: Plan[];
  /** Town minutes when they last did a thing: bread, shop, meal, task, swam. */
  last: Record<string, number>;
  /** What's on their mind, for their card and the model. */
  mind: string;
  want: { kind: string; who?: string; coins?: number; what: string; since: number; far: number };
}

export interface Line { who: string; say: string; at: number }

export interface Talk {
  id: number;
  a: string;
  b: string;
  place: PlaceId;
  t0: number;
  t1: number;
  matter: string;
  lines: Line[];
  by: "code" | "model" | "waiting";
}

export interface Sky { cloud: number; rain: number; snow: number; fog: number; wind: number }

export interface Couple { a: string; b: string; since: number; stage: "courting" | "engaged" | "wed" }
export interface Debt { from: string; to: string; coins: number; since: number }
export interface Going { id: string; kind: HappeningKind; place: PlaceId; x: number; z: number; from: number; until: number; visitor?: boolean; fact?: number; thing?: string; text?: string }
export interface Building { kind: WorkKind; done: number; since: number }

export type ThoughtKind = "talk" | "choice" | "diary" | "paper" | "visitor";

export interface Thought {
  id: number;
  kind: ThoughtKind;
  who: string[];
  asked: number;
  /** The clock doesn't pass this until there's an answer, or it's given up on. */
  due: number;
  /** The kind's own particulars, enough to build the prompt and to use the answer. */
  about: Record<string, unknown>;
}

export interface State {
  v: 1;
  seed: number;
  rng: Seed;
  t: number;
  next: number;
  people: Record<string, Living>;
  ties: Record<string, Record<string, Tie>>;
  couples: Couple[];
  facts: Record<string, Fact>;
  knows: Record<string, Record<string, Known>>;
  debts: Debt[];
  sky: Sky;
  aim: Sky & { until: number; name: string };
  works: Building[];
  fund: number;
  going: Going[];
  talks: Talk[];
  thoughts: Thought[];
  spent: { day: number; talk: number; choice: number; diary: number };
  /** Days on which hand-written things were last used, so nothing comes round too soon. */
  used: Record<string, number>;
  /** Secrets from before day one that are out, and when. */
  out: Record<string, number>;
  /** What has become of each person's own trouble, once it has come out. */
  since: Record<string, string>;
  /** Reveals under way: index into REVEALS, and tries so far. */
  scene: { reveal: number; at: number; tries: number } | null;
  homes: Record<string, PlaceId>;
  issue: number;
  visitor: { at: number; day: number; count: number };
  /** The last few things said between the visitor and each person. */
  chats: Record<string, { you: boolean; say: string; t: number }[]>;
}
