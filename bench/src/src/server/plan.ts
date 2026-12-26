// What a run asks, in order. Worked out afresh each time from what's kept, so stopping loses at most one question.
import { TASKS } from '../tasks';
import { TASTE } from '../tasks/taste';
import { asTask, type OwnTask } from '../shared/own';
import { SIZES, type Size, type Task } from '../shared/types';
import type { RunRow } from './store';

const mark = (s: string) => Bun.hash(s).toString(36);
/** What the model is sent, in short. A task whose words change is a new task; one whose check changes isn't. */
export const hashOf = (t: Pick<Task, 'messages' | 'tools' | 'image'>) => mark(JSON.stringify([t.messages, t.tools ?? null, t.image ?? null]));

export interface Asked { hash: string; task: Task }
const SHIPPED: Asked[] = TASKS.map((task) => ({ hash: hashOf(task), task }));
export const TASTED = TASTE.map((r) => ({ hash: hashOf(r), request: r }));
export const askedWith = (own: OwnTask[]): Asked[] => [...SHIPPED, ...own.map(asTask).map((task) => ({ hash: hashOf(task), task }))];

export type Step =
  | { run: number; what: 'task' | 'taste'; hash: string; pass: number }
  | { run: number; what: 'speed'; size: Size; round: number };
export const keyOf = (s: Step) => (s.what === 'speed' ? `${s.run}/${s.size}/${s.round}` : `${s.run}/${s.hash}/${s.pass}`);

/** How often each length is timed. Spread over the passes, so that one slow minute doesn't colour them all. */
export const ROUNDS = 6;

/**
 * Shuffled, so that a run stopped halfway hasn't asked only the easy kinds. Questions about one document stay together:
 * the server still remembers it, and nobody waits while it reads it again.
 */
function shuffled(tasks: Asked[], pass: number): Asked[] {
  const key = `${pass}/${tasks.map((t) => t.hash).join()}`, old = ORDERS.get(key);
  if (old) return old;
  if (ORDERS.size > 20) ORDERS.clear();
  const block = (a: Asked) => (a.task.kind === 'long' ? mark(a.task.messages.at(-1)!.content.slice(0, 200)) : a.hash);
  const order = (x: string) => mark(`${pass}/${x}`);
  const placed = tasks.map((t) => ({ t, at: `${order(block(t))}/${order(t.hash)}` })).sort((p, q) => (p.at < q.at ? -1 : 1)).map((x) => x.t);
  ORDERS.set(key, placed);
  return placed;
}
/** The same tasks are put in the same order every time the page looks. */
const ORDERS = new Map<string, Asked[]>();

/** What a plan needs to know of a run, kept or not yet made. */
type Asking = Pick<RunRow, 'id' | 'where' | 'model'>;
export function plan(runs: Asking[], passes: number, tasks: Asked[]): Step[] {
  // Two servers take turns, question by question, so that a busy spell falls on both. One server that would have to
  // swap models does a whole pass with each.
  const turns = new Set(runs.map((r) => r.where)).size === runs.length;
  const perPass = Math.ceil(ROUNDS / passes);
  const steps: Step[] = [];
  for (let pass = 1; pass <= passes; pass++) {
    const items: ((r: Asking) => Step | null)[] = [];
    for (let round = (pass - 1) * perPass + 1; round <= Math.min(ROUNDS, pass * perPass); round++)
      for (const size of SIZES) items.push((r) => ({ run: r.id, what: 'speed', size, round }));
    for (const { hash, task } of shuffled(tasks, pass)) items.push((r) => (task.image && !r.model.vision ? null : { run: r.id, what: 'task', hash, pass }));
    if (pass === 1) for (const { hash } of TASTED) items.push((r) => ({ run: r.id, what: 'taste', hash, pass }));
    const order = turns ? items.flatMap((i) => runs.map((r) => i(r))) : runs.flatMap((r) => items.map((i) => i(r)));
    steps.push(...order.filter((s) => s !== null));
  }
  return steps;
}
