// What the page asks for, put together from what's kept.
import { clip } from '../shared/checks';
import { compare, type Comparison, type RunData, type Tally } from '../shared/compare';
import { changes, list, namesOf, onlyNamed, sameModel, shortName } from '../shared/names';
import { MOST_OWN, readOwn } from '../shared/own';
import type { Blind, Detail, Go, JobInfo, Line, PickName, Seat, SeatName, StartWish, State } from '../shared/state';
import { SIZES, type Mark, type ModelFacts, type Msg, type Size } from '../shared/types';
import { look, type Found } from './models';
import { askedWith, keyOf, plan, TASTED, type Asked, type Step } from './plan';
import type { Runner } from './runner';
import type { AnswerRow, Job, RunRow, Store } from './store';

/** Something the person can put right: said to them as it is. */
export class Wrong extends Error {}

const SEATS: SeatName[] = ['baseline', 'candidate'];
/** The passes the page offers: a quick look, and one worth acting on. */
export const PASSES = [1, 3];

type Wanted = { id: number; seat: SeatName; where: string; model: ModelFacts };

export class Bench {
  private marked = new Map<string, Mark>();
  private seen = new Map<string, { at: number; found: Promise<Found> }>();
  private turn: Promise<unknown> = Promise.resolve();

  /** `where` is each seat's server as host:port, or nothing where the env provides none. */
  constructor(private readonly store: Store, private readonly runner: Runner, private readonly where: Partial<Record<SeatName, string>>) {}

  // -------------------------------------------------------------- how things stand

  private look(seat: SeatName): Promise<Found> {
    const at = this.where[seat];
    if (!at) return Promise.resolve({ state: 'off' });
    const old = this.seen.get(at);
    if (old && Date.now() - old.at < 5000) return old.found;
    const found = look(`http://${at}`);
    this.seen.set(at, { at: Date.now(), found });
    return found;
  }
  private async held(): Promise<Record<SeatName, ModelFacts[]> & { states: Record<SeatName, Found['state']>; twin: boolean }> {
    const [a, b] = await Promise.all(SEATS.map((s) => this.look(s))), models = (f: Found) => (f.state === 'ready' ? f.models : []);
    return {
      baseline: models(a!), candidate: models(b!), states: { baseline: a!.state, candidate: b!.state },
      twin: !!this.where.baseline && this.where.baseline === this.where.candidate && models(a!).length === 1,
    };
  }

  async state(): Promise<State> {
    const held = await this.held(), runs = this.store.runs(), job = this.store.job(), tasks = askedWith(this.store.own());
    const seat = (name: SeatName): Seat => {
      const labels = namesOf(held[name].map((model, id) => ({ id, model })));
      return {
        state: held.states[name], ...(name === 'candidate' && held.twin ? { twin: true } : {}),
        models: held[name].map((model, i) => {
          const kept = this.kept(runs, name, model), one = { seat: name, where: this.where[name]!, model };
          return { id: model.id, name: labels.get(i)!, measured: !!kept && this.store.tally(kept.id).answered > 0, onlyNamed: onlyNamed(model), asks: { left: this.count(kept && !onlyNamed(model) ? kept : { ...one, id: -1 }, tasks), all: this.count({ ...one, id: -1 }, tasks) } };
        }),
      };
    };
    const labels = namesOf(runs), now = (r: RunRow) => SEATS.find((s) => r.where === this.where[s] && held[s].length === 1 && sameModel(r.model, held[s][0]!) &&
      (!onlyNamed(r.model) || r === this.kept(runs, s, r.model))) ?? null;
    return {
      seats: { baseline: seat('baseline'), candidate: seat('candidate') },
      runs: runs.map((r) => ({ id: r.id, name: labels.get(r.id)!, model: r.model, started: r.started, now: now(r), ...this.store.tally(r.id) })),
      job: job && this.jobInfo(job, labels), pair: this.pair(runs, held, job), tasks: tasks.length,
      own: this.store.own().map((t) => ({ ...t, prompt: clip(t.prompt, 200) })),
    };
  }
  /** Questions this run has still to be asked, by number of passes. */
  private count(run: Wanted, tasks: Asked[]): Record<number, number> {
    const done = run.id > 0 ? this.runner.done([run.id]) : new Set<string>();
    return Object.fromEntries(PASSES.map((p) => [p, plan([run], p, tasks).filter((s) => !done.has(keyOf(s))).length]));
  }

  /** The newest kept run about a model, as this server runs it. */
  private kept = (runs: RunRow[], seat: SeatName, model: ModelFacts, not?: number) =>
    runs.find((r) => r.id !== not && r.where === this.where[seat] && sameModel(r.model, model));
  private pair(runs: RunRow[], held: Awaited<ReturnType<Bench['held']>>, job: Job | null): State['pair'] {
    if (job?.runs.length === 2) return [job.runs[0]!, job.runs[1]!];
    const current = (seat: SeatName, not?: number) => held[seat].length === 1 ? this.kept(runs, seat, held[seat][0]!, not) : undefined;
    const old = current('baseline'), fresh = held.twin ? undefined : current('candidate', old?.id);
    if (old && fresh) return [old.id, fresh.id];
    // One server: what it holds now, against the last model that was measured before it.
    const now = runs.find((r) => r.id === job?.runs[0]) ?? old ?? fresh ?? runs[0];
    if (!now) return [null, null];
    const before = runs.find((r) => r.id !== now.id && !sameModel(r.model, now.model)) ?? runs.find((r) => r.id !== now.id);
    return before ? [before.id, now.id] : [now.id, null];
  }

  private jobInfo(job: Job, labels: Map<number, string>): JobInfo {
    const steps = this.runner.steps(job), done = this.runner.done(job.runs), todo = steps.filter((s) => !done.has(keyOf(s)));
    const { step, waiting, instead } = this.runner.now, next = step ?? todo[0] ?? null;
    return {
      state: this.runner.broke ? 'stopped' : job.state, note: this.runner.broke ?? job.note, runs: job.runs.map((id) => ({ id, name: labels.get(id) ?? '' })),
      passes: job.passes, done: steps.length - todo.length, of: steps.length,
      minutes: this.minutes(job, todo), asking: next && this.asking(next), waiting, instead: instead ? this.instead(this.store.run(step!.run)!.model, instead) : null,
    };
  }
  /** What the server holds instead of the model a run is about: another one, or the same one set up differently. */
  private instead = (was: ModelFacts, is: ModelFacts): JobInfo['instead'] => ({ name: shortName(is.id), changes: was.id === is.id ? list(changes(was, is)) : '' });
  private asking(s: Step): JobInfo['asking'] {
    if (s.what === 'speed') return { run: s.run, what: 'speed', title: `Timing a ${s.size} question and its follow-up`, kind: null, pass: s.round };
    if (s.what === 'taste') return { run: s.run, what: 'taste', title: TASTED.find((t) => t.hash === s.hash)?.request.title ?? '', kind: null, pass: s.pass };
    const task = askedWith(this.store.own()).find((t) => t.hash === s.hash)?.task;
    return { run: s.run, what: 'task', title: task?.title ?? '', kind: task?.kind ?? null, pass: s.pass };
  }
  /** From how long each sort of question has taken this model so far, or the other one if it hasn't had any. */
  private minutes(job: Job, todo: Step[]): number | null {
    const spent = new Map(job.runs.map((r) => [r, this.store.spent(r)]));
    const each = (run: number, what: 'speed' | 'answer') => {
      const own = spent.get(run)?.[what], any = [...spent.values()].map((s) => s[what]).filter((x) => x !== null);
      return own ?? (any.length ? any.reduce((s, x) => s + x, 0) / any.length : null);
    };
    let ms = 0;
    for (const s of todo) {
      const one = each(s.run, s.what === 'speed' ? 'speed' : 'answer');
      if (one === null) return null;
      ms += one;
    }
    return ms / 60_000;
  }

  // -------------------------------------------------------------- starting and stopping

  /** One at a time, whatever two tabs press at once. */
  private inTurn<T>(act: () => Promise<T>): Promise<T> {
    const mine = this.turn.then(act);
    this.turn = mine.catch(() => {});
    return mine;
  }

  /** What a start works on: kept runs where the model was measured before, else new ones, with an id below zero. */
  private wanted(held: Awaited<ReturnType<Bench['held']>>, w: StartWish): Wanted[] {
    const runs = this.store.runs(), out: Wanted[] = [];
    for (const seat of SEATS) {
      const model = held[seat].find((m) => m.id === w[seat]) ?? held[seat][0];
      if (!model || out.some((o) => o.where === this.where[seat] && o.model.id === model.id)) continue;
      // With only a name to go by, a kept run may be another model's.
      const kept = w.again || onlyNamed(model) ? undefined : this.kept(runs, seat, model, out[0]?.id);
      out.push(kept ? { ...kept, seat } : { id: -1 - out.length, seat, where: this.where[seat]!, model });
    }
    return out;
  }

  start = (w: StartWish): Promise<State> => this.inTurn(async () => {
    if (this.store.job()?.state === 'going' && !this.runner.broke) throw new Wrong('It’s already running.');
    if (!PASSES.includes(w?.passes)) throw new Wrong('Choose once or three times.');
    this.seen.clear();
    const held = await this.held(), wanted = this.wanted(held, w);
    if (!wanted.length) throw new Wrong(Object.values(held.states).includes('ready') ? 'The server has no language model to measure.' : 'No model server is answering. Check the app that serves it, then try again.');
    const runs = wanted.map((r) => (r.id > 0 ? r.id : this.store.addRun(r.seat, r.where, r.model)));
    this.store.setJob({ runs, passes: w.passes, state: 'going', note: '', started: Date.now() });
    this.runner.wake();
    return this.state();
  });
  stop = (): Promise<State> => this.inTurn(async () => {
    const job = this.store.job();
    if (job?.state === 'going') {
      this.store.setJob({ ...job, state: 'stopped', note: '' });
      await this.runner.halt();
    }
    return this.state();
  });
  resume = (): Promise<State> => this.inTurn(async () => {
    const job = this.store.job();
    if (job && (job.state === 'stopped' || this.runner.broke)) {
      this.store.setJob({ ...job, state: 'going', note: '' });
      this.runner.wake();
    }
    return this.state();
  });

  // -------------------------------------------------------------- results

  /** Right or wrong, and why. Kept by answer, since a check gives the same mark each time. */
  private mark(a: AnswerRow, task: Asked['task']): Mark {
    const key = `${a.run}/${a.hash}/${a.pass}/${a.at}`, old = this.marked.get(key);
    if (old) return old;
    let m: Mark;
    if (a.fail === 'too long') m = { ok: false, why: 'The question didn’t fit in the room its server gives it.' };
    else if (a.fail) m = { ok: false, why: `The server refused it: ${a.end}` };
    else {
      m = task.check({ text: a.text, calls: a.calls });
      if (!m.ok && a.end === 'length') m = { ok: false, why: a.text.trim() ? `It ran out of room before it finished. ${m.why}` : 'It was still thinking when it ran out of room.' };
    }
    this.marked.set(key, m);
    return m;
  }

  /** The tasks there are now. Answers to one that's gone stay, but count for nothing. */
  private known = () => new Map(askedWith(this.store.own()).map((t) => [t.hash, t.task]));
  private data(id: number): RunData {
    const run = this.store.run(id);
    if (!run) throw new Wrong('That run isn’t here.');
    const known = this.known(), marks: RunData['marks'] = {}, timings = this.store.timings(id);
    const rows = this.store.answers(id).filter((a) => known.has(a.hash)).sort((p, q) => p.pass - q.pass);
    for (const a of rows) (marks[a.hash] ??= []).push(this.mark(a, known.get(a.hash)!).ok);
    const tasksThat = (is: (a: AnswerRow) => boolean) => new Set(rows.filter(is).map((a) => a.hash)).size;
    return {
      id, model: run.model, marks, tooLong: tasksThat((a) => a.fail === 'too long'), refused: tasksThat((a) => a.fail === 'refused'),
      cutShort: rows.filter((a) => a.end === 'length' && !this.mark(a, known.get(a.hash)!).ok).length,
      noRoom: SIZES.filter((size) => timings.some((t) => t.size === size && t.clock === 'too long')),
      timings: timings.flatMap((t) => (t.clock === 'too long' || t.clock === 'refused' || t.words < 2 ? [] : [{
        size: t.size as Size, turn: t.turn, first: t.first, thinking: t.thinking, pace: t.pace, clock: t.clock,
        reread: t.turn === 'then' && t.read !== null && t.remembered !== null && t.remembered < t.read,
      }])),
    };
  }

  compare(a: number, b: number): Comparison {
    return compare(this.data(a), this.data(b), askedWith(this.store.own()).map((t) => ({ hash: t.hash, kind: t.task.kind })), this.tally(a, b), namesOf(this.store.runs()));
  }

  lines(a: number, b: number): Line[] {
    const [x, y] = [this.data(a), this.data(b)];
    return askedWith(this.store.own()).filter((t) => x.marks[t.hash] || y.marks[t.hash]).map(({ hash, task }) => ({
      hash, id: task.id, kind: task.kind, title: task.title, want: task.want, a: x.marks[hash] ?? [], b: y.marks[hash] ?? [],
    }));
  }

  detail(a: number, b: number, hash: string): Detail {
    const line = this.lines(a, b).find((l) => l.hash === hash), task = this.known().get(hash);
    if (!line || !task) throw new Wrong('That question isn’t here.');
    const goes = (run: number): Go[] => this.store.answers(run).filter((r) => r.hash === hash).sort((p, q) => p.pass - q.pass).map((r) => ({
      pass: r.pass, ...this.mark(r, task), text: r.text, calls: r.calls.map((c) => `${c.name}(${c.raw})`), thought: r.thought, seconds: r.ms / 1000,
    }));
    return { line, prompt: asText(task.messages), image: task.image ?? null, a: goes(a), b: goes(b) };
  }

  // -------------------------------------------------------------- blind taste

  private said = (run: number) => new Map(this.store.answers(run).map((r) => [r.hash, r.text.trim()]));
  private tastes(a: number, b: number) {
    const [x, y] = [this.said(a), this.said(b)], picked = new Map(this.store.picks(a, b).map((p) => [p.hash, p.pick === a ? 'a' : p.pick === b ? 'b' : 'neither']));
    return TASTED.filter((t) => x.get(t.hash) && y.get(t.hash)).map((t) => ({ ...t, a: x.get(t.hash)!, b: y.get(t.hash)!, pick: picked.get(t.hash) }));
  }
  private tally(a: number, b: number): Tally {
    const all = this.tastes(a, b), of = (p?: string) => all.filter((t) => t.pick === p).length, [x, y] = [this.said(a), this.said(b)];
    // A request that one of them answered with nothing can't be judged, and nobody waits for it.
    return { a: of('a'), b: of('b'), neither: of('neither'), left: of(undefined), of: TASTED.filter((t) => x.get(t.hash) !== '' && y.get(t.hash) !== '').length };
  }
  /** Which answer is shown first: a coin toss that comes out the same each time, so a reload doesn't swap them. */
  private swapped = (hash: string, a: number, b: number) => (Bun.hash(`${hash}/${Math.min(a, b)}/${Math.max(a, b)}`) % 2n === 1n) !== a > b;

  blind(a: number, b: number): Blind | null {
    const open = this.tastes(a, b).filter((t) => !t.pick), t = open[0];
    if (!t) return null;
    const [first, second] = this.swapped(t.hash, a, b) ? [t.b, t.a] : [t.a, t.b];
    return { hash: t.hash, title: t.request.title, prompt: asText(t.request.messages), first, second, left: open.length };
  }
  pick(a: number, b: number, hash: string, pick: PickName): Blind | null {
    if (!this.tastes(a, b).some((t) => t.hash === hash) || !['first', 'second', 'neither'].includes(pick)) throw new Wrong('That pick isn’t one of these.');
    this.store.addPick({ hash, a, b, pick: pick === 'neither' ? null : (pick === 'first') !== this.swapped(hash, a, b) ? a : b, at: Date.now() });
    return this.blind(a, b);
  }

  // -------------------------------------------------------------- your own tasks

  addOwn(v: unknown): Promise<State> {
    const t = readOwn(v), own = this.store.own();
    if (typeof t === 'string') throw new Wrong(t);
    if (own.length >= MOST_OWN && !own.some((o) => o.prompt === t.prompt)) throw new Wrong(`That’s ${MOST_OWN} tasks of your own, as many as Bench asks. Remove one first.`);
    this.store.addOwn(t);
    this.marked.clear();
    return this.state();
  }
  dropOwn(id: number): Promise<State> {
    this.store.dropOwn(id);
    this.marked.clear();
    return this.state();
  }
}

const WHO = { system: 'The app says', user: 'You say', assistant: 'It said', tool: 'The tool gave back' };
/** A chat as plain text, for reading. A lone question needs no label. */
export const asText = (messages: Msg[]) =>
  messages.length === 1 ? messages[0]!.content
    : messages.map((m) => `${WHO[m.role]}: ${m.content || (m.tool_calls ?? []).map((c) => `${c.function.name}(${c.function.arguments})`).join(', ')}`).join('\n\n');
