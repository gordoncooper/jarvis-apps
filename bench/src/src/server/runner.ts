// The one worker: one question at a time, politely, until the run is done or someone stops it.
import { join } from 'node:path';
import { sameModel, shortName } from '../shared/names';
import type { ModelFacts } from '../shared/types';
import { newChat } from '../tasks/speed';
import { ask, look, NoAnswer, working, type Question, type Said } from './models';
import { askedWith, keyOf, plan, TASTED, type Step } from './plan';
import type { Job, RunRow, Store } from './store';
import { MOST, time } from './timing';

/** Why nothing is being asked just now. */
export type Waiting = 'busy' | 'loading' | 'silent' | 'changed';

export interface Now {
  /** What it's asking, and which run it's for. */
  step: Step | null;
  waiting: Waiting | null;
  /** What the server holds instead, when that's why it waits. */
  instead?: ModelFacts;
}

const PICTURES = join(import.meta.dir, '..', 'images');
/** Longest wait for a quiet moment: a question may join the queue, but a timing needs the server to itself. */
const PATIENCE = { task: 60_000, taste: 60_000, speed: 10 * 60_000 };
const TRIES = 3;
/** After this long without a question, the model may have been put to sleep or out of the card. */
const COLD = 5 * 60_000;

export class Runner {
  now: Now = { step: null, waiting: null };
  /** What stopped the worker that nobody asked for, a full disk say. The job may still read as going. */
  broke: string | null = null;
  private stopper = new AbortController();
  private going: Promise<void> | null = null;
  private closing = false;
  /** When each run's model last answered, how many tokens each of its chats opens with, and whose turn was last on each server. */
  private warm = new Map<number, number>();
  private opening = new Map<number, number>();
  private turn = new Map<string, number>();
  private pictures = new Map<string, string>();

  /** `pause` is how long to wait between looks at a server, in milliseconds; tests make it short. */
  constructor(private readonly store: Store, private readonly pause = 3000) {}

  steps(job: Pick<Job, 'runs' | 'passes'>): Step[] {
    const runs = job.runs.map((id) => this.store.run(id)).filter((r): r is RunRow => !!r);
    return plan(runs, job.passes, askedWith(this.store.own()));
  }
  /** Keys of what's been asked, over these runs. Answers cut off at the token limit are re-asked next run. */
  done(runs: number[]): Set<string> {
    const keys = new Set<string>();
    for (const run of runs) {
      for (const a of this.store.answered(run)) if (a.end !== 'length') keys.add(`${run}/${a.hash}/${a.pass}`);
      for (const t of this.store.timings(run)) keys.add(`${run}/${t.size}/${t.round}`);
    }
    return keys;
  }

  /** Carry on with a job that's going: after a start, or after the pod came back. */
  wake() {
    if (this.going || this.closing || this.store.job()?.state !== 'going') return;
    this.stopper = new AbortController();
    this.broke = null;
    this.going = this.work().catch((e) => {
      if (this.stopper.signal.aborted) return;
      console.error('the run broke off:', e);
      this.broke = `It broke off: ${(e as Error).message}`;
    }).finally(() => {
      this.going = null;
      this.set(null, null);
    });
  }
  /** Stop asking. Closing the connection frees the server at once, and the question in hand is asked again later. */
  async halt(forGood = false) {
    this.closing ||= forGood;
    this.stopper.abort(new Error('stopped'));
    await this.going;
  }

  private set(step: Step | null, waiting: Waiting | null, instead?: ModelFacts) { this.now = { step, waiting, instead }; }
  private async sleep(ms: number) {
    const { signal } = this.stopper;
    signal.throwIfAborted();
    await new Promise<void>((ok, no) => {
      const stop = () => { clearTimeout(t); no(signal.reason); };
      const t = setTimeout(() => { signal.removeEventListener('abort', stop); ok(); }, ms);
      signal.addEventListener('abort', stop, { once: true });
    });
  }

  private async work() {
    const job = this.store.job()!, tried = this.done(job.runs);
    this.warm.clear();
    let unanswered = 0;
    /** By run, what its server gave no answer to since its last one. */
    const streaks = new Map(job.runs.map((id): [number, Step[]] => [id, []]));
    // Worked out again whenever a round ends: a router may only say that a model sees once it has loaded it.
    for (let todo; (todo = this.steps(job).filter((s) => !tried.has(keyOf(s)))).length; ) for (const step of todo) {
      tried.add(keyOf(step));
      const run = this.store.run(step.run)!, streak = streaks.get(run.id)!;
      for (let tries = 1; ; tries++) {
        await this.ready(run, step);
        await this.quiet(run, step);
        this.set(step, null);
        try {
          await this.wakeModel(run);
          await this.take(run, step, tries);
          this.warm.set(run.id, Date.now());
          streak.length = 0;
          break;
        } catch (e) {
          this.stopper.signal.throwIfAborted();
          if (!(e instanceof NoAnswer)) throw e;
          if (e.why === 'again' && tries < TRIES) { await this.sleep(this.pause); continue; }
          if (e.why === 'again' || e.why === 'refused') streak.push(step);
          // Three in a row is about the server, unless it still answers a question it answered before: then it's about those three.
          if (streak.length >= TRIES && !(await this.stillAnswers(run))) return this.giveUp(job, run, streak, e.message);
          if (streak.length >= TRIES) streak.length = 0;
          // What the server refused stays refused. What it failed on is left unasked, for the next start.
          if (e.why === 'again') unanswered++;
          else this.refused(run, step, e);
          break;
        }
      }
    }
    for (const id of job.runs) this.store.endRun(id);
    this.store.setJob({ ...job, state: 'done', note: unanswered ? `The server failed on ${unanswered} of the questions. Start again to ask just those.` : '' });
  }

  private refused(run: RunRow, step: Step, e: NoAnswer) {
    const why = e.why === 'too long' ? 'too long' : 'refused', at = Date.now();
    if (step.what === 'speed') {
      const none = { run: run.id, size: step.size, round: step.round, first: 0, thinking: 0, pace: 0, words: 0, read: null, remembered: null, ms: 0 };
      this.store.addTimings((['new', 'then'] as const).map((turn) => ({ ...none, turn, clock: why, at })));
    } else this.store.addAnswer({ run: run.id, hash: step.hash, pass: step.pass, text: '', calls: [], end: e.message, thought: 0, fail: why, ms: 0, tokens: null, at });
  }
  private giveUp(job: Job, run: RunRow, streak: Step[], why: string) {
    for (const s of streak) this.store.forget(s.what === 'speed' ? { run: s.run, size: s.size, round: s.round } : { run: s.run, hash: s.hash, pass: s.pass });
    this.store.setJob({ ...job, state: 'stopped', note: `${shortName(run.model.id)}’s server gave no answer to ${streak.length} questions in a row: “${why}”` });
  }

  /** Wait until the server answers and holds the model this run is about. */
  private async ready(run: RunRow, step: Step) {
    for (let wait = this.pause; ; wait = Math.min(wait * 1.5, 20 * this.pause)) {
      const found = await look(`http://${run.where}`, this.stopper.signal);
      this.stopper.signal.throwIfAborted();
      if (found.state === 'ready') {
        const same = found.models.find((m) => sameModel(run.model, m));
        if (same) {
          if (!run.model.bytes && same.bytes) this.store.learn(run.id, (run.model = same));
          return;
        }
        if (found.models.length) this.set(step, 'changed', found.models.find((m) => m.id === run.model.id) ?? found.models[0]);
        else this.set(step, 'silent');
      } else this.set(step, found.state === 'loading' ? 'loading' : 'silent');
      await this.sleep(wait);
    }
  }

  private others = async (run: RunRow) => (await working(`http://${run.where}`, run.model, this.stopper.signal)) ?? 0;
  /** Let others finish first. */
  private async quiet(run: RunRow, step: Step) {
    const until = Date.now() + PATIENCE[step.what];
    while (Date.now() < until) {
      if (!(await this.others(run))) return;
      this.set(step, 'busy');
      await this.sleep(this.pause);
    }
  }

  /**
   * Two words first, so that loading the model or waking the card isn't timed as slow reading. The second tells how much
   * of any chat the server has read already: what the model's template says before the first word that differs.
   */
  private async wakeModel(run: RunRow) {
    if (this.turn.get(run.where) === run.id && Date.now() - (this.warm.get(run.id) ?? 0) < COLD) return;
    await this.hello(run);
    this.opening.set(run.id, (await this.hello(run)).prompt?.remembered ?? 0);
    this.turn.set(run.where, run.id);
    this.warm.set(run.id, Date.now());
  }

  private hello = (run: RunRow) => this.ask(run, { messages: newChat('short', crypto.randomUUID()), most: 8, seed: 1 });
  /** Whether the server can still do what it did: the question it answered soonest in this run is asked again. A hello proves too little. */
  private async stillAnswers(run: RunRow): Promise<boolean> {
    const { hashes, sizes } = this.store.quickest(run.id);
    let known: Awaited<ReturnType<Runner['question']>> = sizes[0] ? { messages: newChat(sizes[0], crypto.randomUUID()) } : null;
    for (const hash of hashes) { const q = await this.question(hash); if (q) { known = q; break; } }
    if (!known) return false;
    try { return !!(await this.ask(run, { ...known, most: MOST, seed: 1 })); } catch (e) {
      this.stopper.signal.throwIfAborted();
      if (e instanceof NoAnswer) return false;
      throw e;
    }
  }

  private async ask(run: RunRow, q: Question): Promise<Said> {
    const said = await ask(`http://${run.where}`, run.model.id, q, this.stopper.signal);
    // llama-server signs every answer, so one from a model swapped in a moment ago is never taken for this one's.
    if (run.model.build && !run.model.router && said.by && said.by !== run.model.id) throw new NoAnswer('again', `${said.by} answered.`);
    return said;
  }

  private async picture(name: string) {
    if (!this.pictures.has(name)) this.pictures.set(name, `data:image/png;base64,${Buffer.from(await Bun.file(join(PICTURES, name)).bytes()).toString('base64')}`);
    return this.pictures.get(name)!;
  }

  /** What a question sends, if it's still one of ours. */
  private async question(hash: string): Promise<Pick<Question, 'messages' | 'tools' | 'image'> | null> {
    const task = askedWith(this.store.own()).find((t) => t.hash === hash)?.task;
    if (task) return { messages: task.messages, tools: task.tools, image: task.image ? await this.picture(task.image) : undefined };
    const taste = TASTED.find((t) => t.hash === hash);
    return taste ? { messages: taste.request.messages } : null;
  }

  private async take(run: RunRow, step: Step, tries: number) {
    if (step.what === 'speed') {
      let n = 0;
      this.store.addTimings(await time(step.size, run.id, step.round, this.opening.get(run.id) ?? 0, async (messages) => {
        const said = await this.ask(run, { messages, most: MOST, seed: step.round * 10 + n++ });
        // Several slots share one card: someone else's chat slows this one without any queue to see.
        return { ...said, crowded: (await this.others(run)) > 0 };
      }));
      return;
    }
    const question = await this.question(step.hash);
    if (!question) return; // one of your own, removed since the run began
    const said = await this.ask(run, { ...question, most: MOST, seed: step.pass + 1000 * (tries - 1) }); // an answer the server choked on would only come out the same
    if (said.end === 'length') throw new NoAnswer('too long', 'ran out of room');
    this.store.addAnswer({
      run: run.id, hash: step.hash, pass: step.pass, text: said.text, calls: said.calls, end: said.end, thought: said.thinking.length, fail: null,
      ms: said.at.done, tokens: said.tokens ?? null, at: Date.now(),
    });
  }
}
