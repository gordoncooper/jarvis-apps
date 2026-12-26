// What a person is: the parts that never change. Who they are lives in cast.ts.

import type { PlaceId, Pose } from "./map.ts";

export type HairStyle = "bald" | "crop" | "bob" | "bun" | "long" | "curls" | "braid" | "tuft" | "topknot" | "sidepart";
export type Hat = "souwester" | "flatcap" | "straw" | "bowler" | "headscarf" | "beanie" | "beret" | "tophat" | "peaked" | "widebrim";
export type Beard = "full" | "moustache" | "goatee" | "sideburns";
export type Over = "apron" | "coat" | "waistcoat" | "cape" | "overalls" | "shawl" | "oilskin" | "cardigan";
export type Prop = "basket" | "satchel" | "cane" | "hammer" | "book" | "lantern" | "pipe" | "net" | "bag" | "watch" | "tape" | "goose";

/** Colours are #rrggbb; the art direction may shift them towards its own inks, never swap them. */
export interface Look {
  /** 0.85 to 1.18, where 1 is average. */
  height: number;
  /** 0.8 slight to 1.35 stout. */
  girth: number;
  skin: string;
  hair: HairStyle;
  hairColor: string;
  beard?: Beard;
  hat?: Hat;
  hatColor?: string;
  top: string;
  bottom: string;
  /** A skirt or long robe rather than trousers. */
  skirt?: boolean;
  over?: Over;
  overColor?: string;
  glasses?: boolean;
  /** Something always about them, told apart from across the square. */
  prop?: Prop;
}

/** 0 to 100 each; 50 is most people. */
export interface Temper {
  /** Kindness, and how fast a hurt heals. */
  warmth: number;
  /** How quickly they flare up. */
  fire: number;
  /** How much they pass on. */
  talk: number;
  /** Whether they do the frightening thing. */
  nerve: number;
  /** Care with work, money and time. */
  order: number;
}

export interface Task {
  /** What they're seen to be doing, after "is": "kneading the second batch". */
  doing: string;
  /** At the work place, or somewhere else the job takes them. */
  at?: PlaceId;
  outside: boolean;
  pose: Pose;
  /** Done walking about the place. */
  roam?: boolean;
}

export interface Person {
  id: string;
  name: string;
  /** What neighbours call them. */
  short: string;
  age: number;
  they: "she" | "he" | "they";
  job: string;
  work: PlaceId;
  home: PlaceId;
  /** One line for their card. */
  portrait: string;
  /** Why you'd care, in one or two short sentences. True on day one. */
  hook: string;
  /** How they talk, for the model: two sentences at most. */
  voice: string;
  /** Three things they might say, for the model. */
  sample: [string, string, string];
  temper: Temper;
  loves: string[];
  hates: string[];
  /** Town minutes from midnight. */
  wake: number;
  sleep: number;
  from: number;
  until: number;
  /** Day of the week they don't work, 0 is Monday. */
  off: number;
  /** Where they like to be with nothing to do. */
  haunts: PlaceId[];
  tasks: Task[];
  look: Look;
}
