// Everything a company and its evening hold. Plain JSON: it's saved after every change.
import type { Face, Own, Role, Tier, Tone, Way, Writing } from './types'
import type { Vars } from './text'

export interface Prop { id: string; name: string; line: string; used: boolean }
export interface Stats {
  rolls: number; stars: number; goats: number; flops: number; hurt: number; helped: number
  ideas: number; props: number; roses: number; tomatoes: number; out: number
}
export interface Player {
  id: string
  /** Known only to this player's phone and the server. */
  token: string
  name: string
  role: Role
  hearts: number
  encores: number
  knack: boolean
  props: Prop[]
  /** Out cold until the next act. */
  out: boolean
  /** Out for good: haunts the rest of the show. */
  gone: boolean
  here: boolean
  left: boolean
  /** The phone that had this part before it was picked up on another. */
  was?: string
  /** Since when their phone has been dark. */
  away?: number
  moments: number
  lit: number
  whispered: number
  /** The whisper on this phone now. */
  note?: string
  stats: Stats
  /** Titles earned on earlier evenings. */
  legends: string[]
}

export interface Line { text: string; by?: string; from?: 'model' }
/** Something the players wrote, or an option and the votes it got. */
export interface Card { by: string; text: string; votes?: number }
export interface Mark { who?: string; what: 'heart' | 'encore' | 'clock' | 'item' | 'lost' | 'out' | 'gone' | 'back'; n?: number; name?: string }
export type Next = { go: 'open' | 'beat' | 'next' | 'confess' | 'bows' | 'prologue' | 'opening' | 'prompt' }

export interface Option { i: number; say: string; way?: Way; hint?: string; hard?: boolean; dice?: number; extra?: true }
export interface Deed { option?: number; own?: string; say: string; way: Way; hard: boolean; extra?: boolean }
export interface Roll { pid: string; dice: Face[]; again: number; settled: boolean; prop?: string; job?: string }

export type Stage =
  | { at: 'foyer' }
  | { at: 'telling'; id: number; lines: Line[]; heard: number; next: Next; skips: string[]; title?: { over: string; title: string; under?: string }; cards?: Card[]; marks?: Mark[]; wait?: { job: string; since: number; for: { name: string; text: string } } }
  | { at: 'choosing'; kind: 'spot'; pid: string; options: Option[]; judging?: { job: string; text: string } }
  | { at: 'choosing'; kind: 'vote'; options: Option[]; votes: Record<string, number>; people?: string[] }
  | { at: 'choosing'; kind: 'all'; picks: Record<string, { job: number; prop?: string }> }
  | { at: 'choosing'; kind: 'ask'; to: Record<string, string[]>; questions: Record<string, { ask: string; hint: string; writing: Writing }>; answers: Record<string, Record<string, string>> }
  | { at: 'helping'; pid: string; deed: Deed; prop?: string; knack: boolean; helper?: string; rope?: string }
  | { at: 'rolling'; kind: 'spot' | 'all'; rolls: Roll[]; landed: boolean; deed?: Deed; helper?: string; rope?: string; prop?: string; round: number }
  | { at: 'confessing'; pid: string; asked: boolean }
  | { at: 'bows' }

export interface Evening {
  adventure: string
  tone: Tone
  seed: number
  thrown: number
  stage: Stage
  since: number
  act: number
  beat: number
  /** The beat's own name: a later version of the story may have moved it. */
  scene?: string
  /** Who has come into the story so far, by their key in `people`. */
  met?: string[]
  /** The beat's outcome is in; what's left is telling it. */
  done: boolean
  flags: string[]
  vars: Vars
  clock: number
  next: number
  light?: string
  /** One choice only this table could have, for the next time the light is on somebody. */
  extra?: { beat: string; say: string; way: Way }
  mischief: number[]
  told: string[]
  minutes: number
  at: number
  paused: boolean
  began?: number
  /** Opened again another day, and nobody has tapped Carry on yet. */
  again?: boolean
  ending?: string
  legends?: Record<string, { title: string; line: string }>
  confessed: Record<string, 'told' | 'kept'>
  tellings: number
  turn: number
  /** Questions asked and answered in this beat: the light stays for one, then it's time to act. */
  talks: number
  /** Who has passed the light on, in this beat. */
  passed?: string[]
  /** A whisper came with nothing to choose: it stays until the next choice has been made. */
  hold?: boolean
  /** Who hears what was meant for a part nobody plays: the same person all evening. */
  standins?: Record<string, string>
  /** Who has just come in or gone out, to be mentioned at the next chance. */
  arrivals: string[]
  /** Everybody's own ideas tonight, in their words. */
  ideas?: string[]
  /** What the storyteller made of how they went about it. */
  attempts: string[]
  /** An own idea, rolled for and not yet told. */
  pending?: { pid: string; rope?: string; own: Own; goats: string[]; allowed: string[] }
}

export interface Company {
  v: 1
  id: string
  vars: Vars
  named: boolean
  players: Player[]
  done: { adventure: string; ending: string; at: number; keep: string[] }[]
  evening?: Evening
  made: number
  at: number
}

/** What the engine wants done outside: ask the storyteller, or put a picture up. */
export type Job =
  | { id: string; kind: 'judge'; pid: string; idea: string }
  | { id: string; kind: 'attempt'; pid: string; deed: Deed; prop?: string; helper?: string }
  | { id: string; kind: 'outcome'; pid: string; deed: Deed; tier: Tier; prop?: string; helper?: string; effects: string[] }
  | { id: string; kind: 'legends' }

export interface Judged { say: string; way?: Way; hard?: boolean; prop?: string; talk?: boolean }
export interface Told { effect?: string; extra?: { say: string; way: Way } }
