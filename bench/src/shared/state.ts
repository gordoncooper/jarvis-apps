// What the page asks the server, and what it gets back.
import type { Comparison } from './compare';
import type { OwnTask } from './own';
import type { Kind, ModelFacts } from './types';

export type SeatName = 'baseline' | 'candidate';
/** Questions a start would ask of one model, by number of passes: what's left of its kept run, and a whole new one. */
export interface Asks { left: Record<number, number>; all: Record<number, number> }
export interface Seat {
  /** off: the env provides no server here. */
  state: 'off' | 'silent' | 'loading' | 'ready';
  models: { id: string; name: string; asks: Asks; measured: boolean; /** Its server says nothing else about it, so each start is a new run. */ onlyNamed?: boolean }[];
  /** Both seats lead to the one model one server holds. */
  twin?: boolean;
}
export interface RunInfo {
  id: number; name: string; model: ModelFacts; started: number;
  /** Where its model is now, if a server still holds it. A server that holds several doesn't say which one you run. */
  now: SeatName | null;
  /** Questions answered, and passes begun. */
  answered: number; passes: number;
}
export interface JobInfo {
  state: 'going' | 'stopped' | 'done';
  runs: { id: number; name: string }[];
  done: number; of: number;
  /** Minutes left, once there's a pace to go by. */
  minutes: number | null;
  passes: number;
  asking: { run: number; what: 'task' | 'taste' | 'speed'; title: string; kind: Kind | null; pass: number } | null;
  waiting: 'busy' | 'loading' | 'silent' | 'changed' | null;
  /** The model its server holds instead, when that's why it waits, and what's different if it's the same one set up differently. */
  instead: { name: string; changes: string } | null;
  note: string;
}
export interface State {
  sample?: boolean;
  seats: Record<SeatName, Seat>;
  runs: RunInfo[];
  job: JobInfo | null;
  /** The two runs worth comparing first: the one you run, then the newcomer. */
  pair: [number | null, number | null];
  /** How many questions a pass asks. */
  tasks: number;
  own: OwnTask[];
}

export interface Line { hash: string; id: string; kind: Kind; title: string; want: string; a: boolean[]; b: boolean[] }
export interface Go { pass: number; ok: boolean; why: string; text: string; calls: string[]; thought: number; seconds: number }
export interface Detail { line: Line; prompt: string; image: string | null; a: Go[]; b: Go[] }

export interface Blind { hash: string; title: string; prompt: string; first: string; second: string; left: number }

export interface StartWish { baseline?: string; candidate?: string; passes: number; again: boolean }
export type PickName = 'first' | 'second' | 'neither';

/** The page's way to the server; the sample is another one, kept in the browser. */
export interface Api {
  state(): Promise<State>;
  compare(a: number, b: number): Promise<Comparison>;
  lines(a: number, b: number): Promise<Line[]>;
  detail(a: number, b: number, hash: string): Promise<Detail>;
  start(w: StartWish): Promise<State>;
  stop(): Promise<State>;
  resume(): Promise<State>;
  blind(a: number, b: number): Promise<Blind | null>;
  pick(a: number, b: number, hash: string, pick: PickName): Promise<Blind | null>;
  addOwn(t: Omit<OwnTask, 'id'>): Promise<State>;
  dropOwn(id: number): Promise<State>;
}
