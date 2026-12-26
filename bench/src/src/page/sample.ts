// A made-up pair of models, kept in this tab, so that the page can be tried with no model server at all.
//   ?source=sample                     one is better
//   ?source=sample&show=close          too close to call
//   ?source=sample&show=first|one|running|waiting|stopped
import { compare, type RunData, type Timing } from '../shared/compare';
import { readOwn, type OwnTask } from '../shared/own';
import type { Api, Blind, Go, JobInfo, Line, State } from '../shared/state';
import type { Kind, ModelFacts, Size, Task } from '../shared/types';
import { TASKS } from '../tasks';
import { TASTE } from '../tasks/taste';
import { SAID, TASTED } from './sample-answers';

const DAY = 86_400_000;
const HERON: ModelFacts = { id: 'invented/Heron-9B-Instruct-GGUF:Q5_K_M', params: 9.2e9, bytes: 6.4e9, quant: 'Q5_K_M', context: 32768, slots: 1, vision: true };
const KESTREL: ModelFacts = { id: 'invented/Kestrel-30B-Instruct-GGUF:Q4_K_M', params: 30.5e9, bytes: 18.1e9, quant: 'Q4_K_M', context: 32768, slots: 1, vision: false };

/** The same number between 0 and 1 for the same words. */
const chance = (s: string) => {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  x = Math.imul(x ^ (x >>> 15), 2246822507);
  x = Math.imul(x ^ (x >>> 13), 3266489909);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
type Rates = Record<Exclude<Kind, 'own'>, number>;
const SKILL: Record<'heron' | 'kestrel' | 'twin', Rates> = {
  heron: { tools: 0.52, facts: 0.72, rules: 0.42, long: 0.68, sums: 0.55, json: 0.7, image: 0.7 },
  kestrel: { tools: 0.95, facts: 0.84, rules: 0.86, long: 0.78, sums: 0.74, json: 0.84, image: 0 },
  twin: { tools: 0.6, facts: 0.7, rules: 0.5, long: 0.72, sums: 0.5, json: 0.72, image: 0.68 },
};
/** A task is mostly right or mostly wrong for a model, as with real ones, and now and then goes the other way. */
const goes = (who: keyof typeof SKILL, t: Task) => {
  const settled = chance(`${t.id}!`) < SKILL[who][t.kind as keyof Rates];
  return [1, 2, 3].map((pass) => (chance(`${who}${t.id}${pass}`) < 0.12 ? !settled : settled));
};
const PACE: Record<string, { new: number[]; then: number[]; words: number }> = {
  heron: { new: [0.3, 0.9, 6.1], then: [0.2, 0.3, 0.4], words: 34 }, kestrel: { new: [0.6, 1.9, 14.2], then: [0.4, 0.5, 0.9], words: 21 },
};
const timings = (who: string): Timing[] => (['short', 'middling', 'long'] as Size[]).flatMap((size, i) => (['new', 'then'] as const).flatMap((turn) =>
  Array.from({ length: 6 }, (_, n) => {
    const wobble = (k: string) => 1 + 0.08 * (chance(`${who}${size}${turn}${n}${k}`) - 0.5), p = PACE[who]!;
    return { size, turn, first: p[turn][i]! * wobble('f'), pace: p.words * wobble('p'), thinking: 0, reread: false, clock: 'felt' as const };
  })));

export function sample(show: string): Api {
  const own: OwnTask[] = [], picks = new Map<string, 'a' | 'b' | 'neither'>();
  const close = show === 'close', second: keyof typeof SKILL = close ? 'twin' : 'kestrel';
  const run = (id: 1 | 2, started = Date.now()): State['runs'][number] => (id === 1 ? { id, name: 'Heron 9B', model: HERON, started, now: 'baseline', answered: 355, passes: 3 }
    : { id, name: 'Kestrel 30B', model: { ...KESTREL, vision: close }, started, now: one ? null : 'candidate', answered: close ? 355 : 316, passes: 3 });
  const first = show === 'first', one = show === 'one', kept = first ? [] : one ? [run(1, Date.now() - 8 * DAY)] : [run(1, Date.now() - 8 * DAY), run(2)];
  const OF = 707, RATE = 40;
  /** Stopped early, both have been asked the same first sixty or so. */
  const asked = show === 'stopped' ? TASKS.filter((t) => chance(`${t.id}?`) < 0.6) : TASKS;
  let job: { began: number; had: number; state: JobInfo['state'] } | null = show === 'running' || show === 'waiting' ? { began: Date.now(), had: 143, state: 'going' }
    : show === 'stopped' ? { began: 0, had: 143, state: 'stopped' } : null;

  const done = () => (job ? (job.state === 'going' && show !== 'running' && show !== 'waiting' ? Math.min(OF, job.had + Math.floor(((Date.now() - job.began) / 1000) * RATE)) : job.had) : OF);
  const state = async (): Promise<State> => {
    if (job?.state === 'going' && done() >= OF) { job.state = 'done'; if (!kept.length) kept.push(run(1), run(2)); }
    const n = done(), t = TASKS[(n * 7) % TASKS.length]!, more = { 1: own.length, 3: 3 * own.length };
    const seat = (id: string, name: string, all: Record<number, number>, measured: boolean) => ({ state: 'ready' as const, models: [{ id, name, measured, asks: { all, left: measured ? more : all } }] });
    return {
      sample: true, own, tasks: TASKS.length + own.length, runs: kept, pair: kept.length > 1 ? [1, 2] : [kept[0]?.id ?? null, null],
      seats: {
        baseline: seat(HERON.id, 'Heron 9B', { 1: 147, 3: 373 }, kept.length > 0),
        candidate: one ? { state: 'off', models: [] } : seat(KESTREL.id, 'Kestrel 30B', { 1: 134, 3: 334 }, kept.length > 1),
      },
      job: job && {
        state: job.state, runs: [{ id: 1, name: 'Heron 9B' }, { id: 2, name: 'Kestrel 30B' }], done: n, of: OF, minutes: (OF - n) * 0.062, passes: 3, note: '', instead: null,
        asking: job.state === 'done' ? null : { run: show === 'waiting' ? 2 : 1 + (n % 2), what: 'task', title: t.title, kind: t.kind, pass: 1 }, waiting: show === 'waiting' ? 'busy' : null,
      },
    };
  };

  /** Where there are words, the real check marks them. */
  const marked = (who: 'heron' | 'kestrel' | 'twin', t: Task) => {
    const said = SAID[t.id]?.[who === 'heron' ? 'a' : 'b'];
    return said ? said.map((s) => t.check({ text: s.text ?? '', calls: (s.calls ?? []).map(([name, args]) => ({ name, args, raw: JSON.stringify(args) })) }).ok) : goes(who, t);
  };
  const data = (id: number): RunData => {
    const who = id === 1 ? 'heron' : second, model = kept.find((r) => r.id === id)!.model;
    const marks = Object.fromEntries(asked.filter((t) => t.kind !== 'image' || model.vision).map((t) => [t.id, show === 'stopped' ? marked(who, t).slice(0, 1) : marked(who, t)]));
    return { id, model, marks, tooLong: 0, cutShort: 0, refused: 0, noRoom: [], timings: timings(id === 1 ? 'heron' : 'kestrel') };
  };
  const lines = (): Line[] => {
    const [a, b] = [data(1), data(2)];
    return asked.map((t) => ({ hash: t.id, id: t.id, kind: t.kind, title: t.title, want: t.want, a: a.marks[t.id] ?? [], b: b.marks[t.id] ?? [] }));
  };
  const count = (p: string) => [...picks.values()].filter((x) => x === p).length;
  const blind = (): Blind | null => {
    const open = TASTED.filter((t) => !picks.has(t.id)), t = open[0];
    if (!t) return null;
    const swap = chance(t.id) < 0.5;
    return { hash: t.id, title: t.id, prompt: TASTE.find((r) => r.id === t.id)!.messages[0]!.content, first: swap ? t.b : t.a, second: swap ? t.a : t.b, left: open.length };
  };
  return {
    state,
    compare: async (a, b) => compare(data(a), data(b), TASKS.map((t) => ({ hash: t.id, kind: t.kind })), { a: count('a'), b: count('b'), neither: count('neither'), left: TASTED.length - picks.size, of: show === 'stopped' ? TASTE.length : TASTED.length }),
    lines: async () => lines(),
    detail: async (_a, _b, hash) => {
      const line = lines().find((l) => l.hash === hash)!, t = TASKS.find((x) => x.id === hash)!;
      const go = (w: 'a' | 'b'): Go[] => line[w].map((ok, i) => {
        const s = SAID[hash]?.[w][i], text = s ? s.text ?? '' : 'This sample has words for a few questions only.';
        const why = s ? t.check({ text, calls: (s.calls ?? []).map(([name, args]) => ({ name, args, raw: '' })) }).why : ok ? 'Right.' : 'The answer is made up, so there’s nothing to show.';
        return { pass: i + 1, ok, why, text, calls: (s?.calls ?? []).map(([n, args]) => `${n}(${JSON.stringify(args)})`), thought: 0, seconds: (w === 'a' ? 2.1 : 4.4) * (0.8 + 0.4 * chance(hash + w + i)) };
      });
      const prompt = t.messages.length === 1 ? t.messages[0]!.content : t.messages.map((m) => `${m.role}: ${m.content}`).join('\n\n');
      return { line, prompt, image: t.image ?? null, a: go('a'), b: go('b') };
    },
    start: async () => { job = { began: Date.now(), had: 0, state: 'going' }; return state(); },
    stop: async () => { if (job) job = { ...job, had: done(), state: 'stopped' }; return state(); },
    resume: async () => { if (job) job = { ...job, began: Date.now(), state: 'going' }; return state(); },
    blind: async () => blind(),
    pick: async (_a, _b, hash, pick) => {
      picks.set(hash, pick === 'neither' ? 'neither' : (pick === 'first') !== chance(hash) < 0.5 ? 'a' : 'b');
      return blind();
    },
    addOwn: async (v) => {
      const t = readOwn(v);
      if (typeof t === 'string') throw new Error(t);
      const same = own.findIndex((o) => o.prompt === t.prompt);
      if (same >= 0) own.splice(same, 1);
      own.push({ ...t, id: Date.now() });
      return state();
    },
    dropOwn: async (id) => { own.splice(own.findIndex((t) => t.id === id), 1); return state(); },
  };
}
