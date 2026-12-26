// What an adventure is made of, and what a game in progress holds. No logic here.

export type Way = 'bold' | 'sharp' | 'warm'
export type Role = 'lead' | 'stagehand' | 'understudy' | 'conjuror' | 'musician' | 'wardrobe'
export type Tone = 'family' | 'shivers' | 'midnight'
export type Tier = 'yes' | 'but' | 'wrong'
export type Face = 'star' | 'blank' | 'goat'

/** Paragraphs read aloud. A paragraph with `if` is said only when the condition holds. */
export type Say = string | (string | { if: string; say: string; else?: string })[]

/** One effect per string, from the fixed list in rules.ts: 'heart -1', 'clock +1', 'flag spared'. */
export type Do = string[]

export interface Outcome { say: Say; do?: Do }
/** What an idea of the player's own comes to. The storyteller may tell it instead, and then `still` is
 *  said after it: whatever the story goes on from, which nobody but the adventure knows. */
export interface Own extends Outcome { still?: Say }

/** Either it's rolled for (way, yes, but, wrong), or it simply happens (sure). */
export interface Choice {
  say: string
  way?: Way
  hard?: true
  /** What it costs, shown under the choice on the phone. */
  hint?: string
  if?: string
  yes?: Outcome
  but?: Outcome
  wrong?: Outcome
  sure?: Outcome
}

/** Shown on one phone only. A role nobody plays goes to the phone that has had the fewest. */
export interface Whisper { to: Role | Way | 'light' | 'anyone'; say: string; if?: string }

interface BeatBase {
  id: string
  scene: string
  if?: string
  /** Left out when the evening runs late. */
  optional?: true
  /** Never left out, however late it is. */
  key?: true
  text: Say
  /** What's at stake and who is here, for the storyteller model. Never a secret, never the twist. */
  gist: string
  whispers?: Whisper[]
  /** Every phone gets a different one, as far as they go. */
  whisperEach?: string[]
  /** The flags that are up once its text has been told, because it says so itself. A beat that has
   *  any isn't mentioned to the storyteller before it's begun. */
  tells?: string[]
}
export interface SpotBeat extends BeatBase {
  kind: 'spot'
  ask: string
  /** Who the light looks for: a way, a role, 'least' (whoever has had it least), or a named variable. */
  light?: string
  choices: Choice[]
  /** What an idea of the player's own comes to, if the storyteller can't be reached. */
  own?: { yes: Own; but: Own; wrong: Own }
}
export interface VoteBeat extends BeatBase {
  kind: 'vote'
  ask: string
  choices?: Choice[]
  /** Vote for one of the company instead (and the goat, if `goat`); the winner is kept under `as`. */
  people?: { as: string; goat: boolean; then: Outcome }
}
export interface AllBeat extends BeatBase {
  kind: 'all'
  ask: string
  jobs: { say: string; way: Way }[]
  hard?: string
  /** What it costs each player who rolled no star. */
  each?: Do
  /** Everyone managed it / at least half did / fewer. */
  yes: Outcome
  but: Outcome
  wrong: Outcome
}
/** What an answer is: a name, a line somebody says, or a thing that goes into the middle of a sentence. */
export type Writing = 'name' | 'saying' | 'thing'
export interface AskBeat extends BeatBase {
  kind: 'ask'
  ask: string
  /** Kept as {as} (all of them, joined) and {as.any} (one of them). */
  as: string
  hint: string
  writing: Writing
  fallback: string[]
  /** Not read out now: "you'll hear it later". */
  hidden?: true
  after?: Say
  do?: Do
}
export interface TellBeat extends BeatBase { kind: 'tell'; do?: Do }
export type Beat = SpotBeat | VoteBeat | AllBeat | AskBeat | TellBeat

export interface Act {
  title: string
  /** What the company is trying to do, on the TV and for the storyteller. */
  goal: string
  /** "Previously", for a company that stopped before this act. */
  before: Say
  beats: Beat[]
  /** When the curtain falls on it. */
  end?: Do
}

/** `also`: other words that would bring them into the story before their time. */
export interface Person { name: string; is: string; also?: string[] }
export interface Scene {
  place: string
  /** For whoever cuts the paper. */
  draw: string
  /** For the picture server: the empty place, no people, no words. */
  paint: string
}

export interface Adventure {
  id: string
  title: string
  tagline: string
  /** The shelf: one sentence, no spoilers. */
  about: string
  opening: Say
  openingScene: string
  clock: {
    name: string
    size: number
    /** One short label per step, from 0 to size. */
    steps: string[]
    full: { say: Say; do?: Do; to: string }
  }
  people: Record<string, Person>
  /** Other proper names the storyteller may use. */
  names: string[]
  items: Record<string, { name: string; line: string }>
  scenes: Record<string, Scene>
  /** A flag, and the sentence it means: what the storyteller and "previously" remember. */
  facts: Record<string, string>
  /** Words the storyteller may not say until the flag is up. */
  guards: { until: string; words: string[] }[]
  secrets: Record<Role, { say: string; ask: string }>
  mischief: Outcome[]
  /** Late at night everybody may be gone before the end. What becomes of the story then. */
  nobody: Say
  acts: Act[]
  /** `tells`: the flags that are up once an ending has been told, because it says so itself. */
  endings: { id: string; title: string; if?: string; say: Say; after: string; tells?: string[]; keep?: string[] }[]
}
