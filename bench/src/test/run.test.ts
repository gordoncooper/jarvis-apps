// The worker against stand-ins whose skill, speed and habits are known.
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Bench } from '../src/server/bench';
import { askedWith, plan, ROUNDS, TASTED } from '../src/server/plan';
import { Runner } from '../src/server/runner';
import { Store } from '../src/server/store';
import { SIZES } from '../src/shared/types';
import { TASKS } from '../src/tasks';
import { TASTE } from '../src/tasks/taste';
import { standIn, type Nature } from './standin';

/** What a test may start, all of it gone when it ends. Each has its own, so that they can wait side by side. */
function kit() {
  const open: (() => unknown)[] = [];
  const folder = () => { const d = mkdtempSync(join(tmpdir(), 'bench-')); open.push(() => rmSync(d, { recursive: true })); return d; };
  const server = (n: Partial<Nature>) => { const s = standIn(n); open.push(s.stop); return s; };
  /** Bench on a folder, with a pause between looks short enough for a test. */
  const bench = (dir: string, baseline?: string, candidate?: string) => {
    const store = new Store(dir), runner = new Runner(store, 10), b = new Bench(store, runner, { baseline, candidate });
    open.push(async () => { await runner.halt(true); store.close(); });
    return { store, runner, b };
  };
  /** One model's timings, and nothing else. */
  const timed = async (n: Partial<Nature>, rounds = ROUNDS) => {
    const s = server(n), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => r.store.timings(1).length >= 2 * rounds * SIZES.length);
    await r.b.stop();
    return { rows: r.store.timings(1), s, r, c: r.b.compare(1, 1) };
  };
  return { open, folder, server, bench, timed };
}
type Kit = ReturnType<typeof kit>;
const tidily = (body: (k: Kit) => unknown) => async () => { const k = kit(); try { await body(k); } finally { for (const shut of k.open.reverse()) await shut(); } };
/** By itself: what it measures is time. */
const alone = (name: string, body: (k: Kit) => unknown, ms?: number) => test(name, tidily(body), ms);
/** Beside the others: most of it is waiting. */
const beside = (name: string, body: (k: Kit) => unknown, ms?: number) => test.concurrent(name, tidily(body), ms);
type Rig = ReturnType<Kit['bench']>;
const until = async (what: () => unknown, ms = 60_000) => { for (const t0 = Date.now(); !(await what()); await Bun.sleep(5)) if (Date.now() - t0 > ms) throw new Error('waited too long'); };
const finished = (r: Rig) => until(() => r.store.job()?.state !== 'going' && !r.runner.now.step);
const once = { passes: 1, again: false };
const measured = async (r: Rig, w = once) => { await r.b.start(w); await finished(r); };
const PASS = TASKS.length, PICTURES = TASKS.filter((t) => t.kind === 'image').length, SPEED = ROUNDS * SIZES.length, ALL = PASS + TASTE.length + SPEED;

describe('a verdict', () => {
  alone('two of known quality and speed are ranked right, on answers and on speed', async ({ folder, server, bench }) => {
    const heron = server({ name: 'x/Heron-9B-GGUF:Q4_K_M', skill: 0.3, writes: 6000, reads: 64_000 }), kestrel = server({ name: 'x/Kestrel-30B-GGUF:Q4_K_M', skill: 2, writes: 3000, reads: 24_000 });
    const r = bench(folder(), heron.where, kestrel.where);
    await measured(r);
    const s = await r.b.state(), c = r.b.compare(s.pair[0]!, s.pair[1]!);
    expect([c.a.name, c.b.name]).toEqual(['Heron 9B', 'Kestrel 30B']);
    expect(s.runs.map((x) => x.now)).toEqual(['candidate', 'baseline']);
    expect(c.verdict).toMatchObject({ call: 'better', run: 'b', headline: 'Run Kestrel 30B.' });
    expect(c.verdict.values).toContain('LLAMA_ARG_HF_REPO: x/Kestrel-30B-GGUF:Q4_K_M');
    expect(c.speed.words.says).toBe('a');
    expect(c.speed.words.a! / c.speed.words.b!).toBeCloseTo(2, 0);
    expect(c.speed.rows.find((x) => x.turn === 'new' && x.size === 'long')!.first.says).toBe('a');
    // One question at a time, and every question once.
    expect([heron.most, kestrel.most]).toEqual([1, 1]);
    expect(s.job).toMatchObject({ state: 'done', done: 2 * ALL });
  }, 120_000);

  alone('two equal ones are called equal', async ({ folder, server, bench }) => {
    const one = server({ name: 'x/One-9B:Q4_K_M', skill: 1 }), two = server({ name: 'x/Two-9B:Q4_K_M', skill: 1 }), r = bench(folder(), one.where, two.where);
    await measured(r);
    const c = r.b.compare(1, 2);
    expect(c.overall!.says).toBe('close');
    expect(c.verdict.headline).toBe('Too close to call.');
    expect(c.kinds.filter((k) => k.gap && k.gap.says !== 'close')).toEqual([]);
    // A hundredth of a second each: a busy machine may leave it at "can't tell", and neither is ever the quicker.
    expect(['same', 'unsure']).toContain(c.speed.answer.says);
  }, 120_000);

  beside('one server is enough: a model changed later is compared with the kept run of the one before', async ({ folder, server, bench }) => {
    const s = server({ name: 'x/Old-9B:Q4_K_M', skill: -1 }), r = bench(folder(), s.where);
    await measured(r);
    expect((await r.b.state()).seats.baseline.models[0]).toMatchObject({ measured: true, asks: { left: { 1: 0 }, all: { 1: ALL } } });
    s.is.name = 'x/New-9B:Q4_K_M';
    s.is.skill = 3;
    await measured(r);
    const state = await r.b.state();
    expect(state.runs.map((x) => [x.name, x.now])).toEqual([['New 9B', 'baseline'], ['Old 9B', null]]);
    expect(state.pair).toEqual([1, 2]);
    expect(r.b.compare(1, 2).verdict).toMatchObject({ call: 'better', run: 'b' });
  }, 120_000);

  beside('a model that can’t see isn’t asked about pictures, isn’t marked down for it, and is said to', async ({ folder, server, bench }) => {
    const sees = server({ name: 'x/Sees-9B', skill: 1 }), blind = server({ name: 'x/Blind-9B', skill: 1, vision: false }), r = bench(folder(), sees.where, blind.where);
    await measured(r);
    const c = r.b.compare(1, 2);
    expect(c.kinds.find((k) => k.kind === 'image')).toMatchObject({ blind: 'b', gap: null, b: null });
    expect(c.overall!.tasks).toBe(PASS - PICTURES);
    expect(c.verdict.notes[0]).toStartWith('Blind 9B can’t read pictures, and Sees 9B can.');
    expect(JSON.stringify(blind.seen)).not.toContain('image_url');
  }, 60_000);

  beside('a router’s models are measured one by one, and each says what it still has to be asked', async ({ folder, server, bench }) => {
    const s = server({ name: 'x/One-9B-GGUF:Q4_K_M', models: ['x/One-9B-GGUF:Q4_K_M', 'x/One-9B-GGUF:Q8_0'], skill: 1 }), r = bench(folder(), s.where, s.where);
    const [small, big] = s.is.models as [string, string];
    expect((await r.b.state()).seats.candidate.models.map((m) => [m.name, m.asks.left[1]])).toEqual([['One 9B Q4_K_M', ALL], ['One 9B Q8_0', ALL - PICTURES]]);
    await measured(r, { ...once, baseline: small, candidate: small } as never);
    expect((await r.b.state()).runs.length).toBe(1);
    expect((await r.b.state()).seats.baseline.models.map((m) => m.asks.left[1])).toEqual([0, ALL - PICTURES]);
    await measured(r, { ...once, baseline: small, candidate: big } as never);
    // Nobody has said which of a router's models is the one you run, so neither is called that.
    expect((await r.b.state()).runs.map((x) => x.now)).toEqual([null, null]);
    expect((await r.b.state()).runs.map((x) => [x.name, x.answered])).toEqual([['One 9B Q8_0', PASS + TASTE.length], ['One 9B Q4_K_M', PASS + TASTE.length]]);
  }, 60_000);
});

describe('manners', () => {
  beside('stopping frees the server at once, and carrying on asks nothing twice', async ({ folder, server, bench }) => {
    const s = server({ writes: 3000 }), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => r.store.answered(1).length > 20);
    s.is.writes = 20;
    await until(() => s.working === 1);
    await Bun.sleep(30);
    await r.b.stop();
    s.is.writes = 3000;
    expect(r.store.job()!.state).toBe('stopped');
    const sent = s.seen.length;
    await until(() => s.hangUps === 1, 2000);
    await Bun.sleep(60);
    expect(s.seen.length).toBe(sent);
    await r.b.resume();
    await finished(r);
    expect(r.store.answered(1).length).toBe(PASS + TASTE.length);
    const asked = new Map<string, number>();
    for (const q of s.seen) { const k = JSON.stringify(q.messages.at(-1)); asked.set(k, (asked.get(k) ?? 0) + 1); }
    // Only the one that was cut off goes out again.
    expect(TASKS.filter((t) => (asked.get(JSON.stringify(t.messages.at(-1))) ?? 0) > 1).length).toBeLessThanOrEqual(1);
  }, 60_000);

  beside('a new pod picks the run up where the last one was', async ({ folder, server, bench, open }) => {
    const s = server({ writes: 3000 }), dir = folder(), first = bench(dir, s.where);
    await first.b.start(once);
    await until(() => first.store.answered(1).length > 10);
    await first.runner.halt(true);
    first.store.close();
    open.pop();
    const second = bench(dir, s.where), had = second.store.answered(1).length;
    expect(second.store.job()!.state).toBe('going');
    second.runner.wake();
    await finished(second);
    expect(second.store.job()!.state).toBe('done');
    expect(second.store.answered(1).length).toBe(PASS + TASTE.length);
    expect(had).toBeGreaterThan(10);
  }, 60_000);

  beside('two tabs that press start at once start one run', async ({ folder, server, bench }) => {
    const one = server({ name: 'x/One-9B', writes: 3000 }), two = server({ name: 'x/Two-9B', writes: 3000 }), r = bench(folder(), one.where, two.where);
    const pressed = await Promise.allSettled([r.b.start({ passes: 3, again: true }), r.b.start({ passes: 1, again: true })]);
    expect(pressed.map((p) => p.status)).toEqual(['fulfilled', 'rejected']);
    expect(r.store.runs().length).toBe(2);
    expect(r.store.job()).toMatchObject({ runs: [1, 2], passes: 3 });
  }, 20_000);

  beside('stop then carry on, pressed faster than a slow server answers, leaves a worker working', async ({ folder, server, bench }) => {
    const s = server({ writes: 3000, dawdles: 400 }), r = bench(folder(), s.where);
    await r.b.start(once);
    await Bun.sleep(50);
    const t0 = Date.now(), stop = r.b.stop(), resume = r.b.resume();
    await Promise.all([stop, resume]);
    expect(Date.now() - t0).toBeLessThan(2500);
    expect(r.store.job()!.state).toBe('going');
    s.is.dawdles = 0;
    const had = r.store.timings(1).length;
    await until(() => r.store.timings(1).length > had, 10_000);
  }, 30_000);

  beside('a worker that breaks off, on a full disk say, is said to, and can be started again', async ({ folder, server, bench }) => {
    const s = server({}), r = bench(folder(), s.where), write = r.store.addAnswer.bind(r.store);
    r.store.addAnswer = () => { throw new Error('database or disk is full'); };
    await r.b.start(once);
    await until(() => r.runner.broke);
    expect((await r.b.state()).job).toMatchObject({ state: 'stopped', note: 'It broke off: database or disk is full' });
    r.store.addAnswer = write;
    await r.b.resume();
    await finished(r);
    expect((await r.b.state()).job!.state).toBe('done');
  }, 30_000);

  beside('it waits while someone else is using the server', async ({ folder, server, bench }) => {
    const s = server({}), r = bench(folder(), s.where);
    void s.busy(400);
    await Bun.sleep(20);
    await r.b.start(once);
    await until(() => r.runner.now.waiting === 'busy', 2000);
    expect(s.seen.length).toBe(0);
    await until(() => s.seen.length > 3, 5000);
    expect(r.runner.now.waiting).toBeNull();
  }, 20_000);

  beside('it waits for a model that is loading or gone, and counts nothing against it', async ({ folder, server, bench }) => {
    const s = server({}), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => r.store.answered(1).length > 5);
    s.is.state = 'loading';
    await until(() => r.runner.now.waiting === 'loading', 5000);
    s.is.state = 'ready';
    await finished(r);
    expect(r.store.answers(1).filter((a) => a.fail)).toEqual([]);
  }, 60_000);

  beside('it never marks one model with another’s answers', async ({ folder, server, bench }) => {
    const s = server({ name: 'x/Mine-9B' }), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => r.store.answered(1).length > 5);
    s.is.name = 'x/Other-9B';
    await until(() => r.runner.now.waiting === 'changed', 5000);
    const had = r.store.answered(1).length;
    expect((await r.b.state()).job).toMatchObject({ waiting: 'changed', instead: { name: 'Other 9B', changes: '' } });
    await Bun.sleep(100);
    expect(r.store.answered(1).length).toBe(had);
    s.is.name = 'x/Mine-9B';
    await finished(r);
    expect(r.store.job()!.state).toBe('done');
  }, 60_000);

  for (const [state, note] of [['failing', 'something broke'], ['refusing', 'extra fields not permitted']] as const)
    beside(`a server that is ${state} every question stops the run instead of failing the model`, async ({ folder, server, bench }) => {
      const s = server({}), r = bench(folder(), s.where);
      await r.b.start(once);
      await until(() => r.store.answered(1).length > 5);
      s.is.state = state;
      await finished(r);
      expect(r.store.job()).toMatchObject({ state: 'stopped' });
      expect(r.store.job()!.note).toContain(note);
      expect(r.store.answers(1).filter((a) => a.fail)).toEqual([]);
      expect(r.store.timings(1).length).toBe(2 * SPEED);
      s.is.state = 'ready';
      await r.b.resume();
      await finished(r);
      expect(r.store.answered(1).length).toBe(PASS + TASTE.length);
    }, 60_000);

  for (const state of ['failing', 'refusing'] as const)
    beside(`beside a good server, one that is ${state} everything still stops the run, and is named`, async ({ folder, server, bench }) => {
      const good = server({ name: 'x/Heron-9B' }), bad = server({ name: 'x/Kestrel-30B', state }), r = bench(folder(), good.where, bad.where);
      await measured(r);
      expect(r.store.job()).toMatchObject({ state: 'stopped' });
      expect(r.store.job()!.note).toStartWith('Kestrel 30B’s server gave no answer to 3 questions in a row');
      expect([r.store.answers(2), r.store.timings(2)]).toEqual([[], []]);
      expect(good.seen.length).toBeLessThan(12);
      bad.is.state = 'ready';
      await r.b.resume();
      await finished(r);
      expect([1, 2].map((id) => r.store.answered(id).length)).toEqual([PASS + TASTE.length, PASS + TASTE.length]);
    }, 60_000);

  test('pictures are never asked three in a row, so a server that only refuses those isn’t taken for a dead one', () => {
    const steps = plan([{ id: 1, where: 'x', model: { id: 'x', vision: true } }], 3, askedWith([])), pictures = new Set(askedWith([]).filter((t) => t.task.image).map((t) => t.hash));
    expect(steps.map((s) => (s.what === 'task' && pictures.has(s.hash) ? 'p' : '-')).join('')).not.toContain('ppp');
  });

  beside('questions that fail every time are left out, however often it’s started again, and hold nothing up', async ({ folder, server, bench }) => {
    const fails = ['facts.lunch-plan', 'json.voicemail', 'sums.scone-flour'], good = server({ name: 'x/Heron-9B' }), bad = server({ name: 'x/Kestrel-30B', fails }), r = bench(folder(), good.where, bad.where);
    await measured(r);
    expect(r.store.job()).toMatchObject({ state: 'done', note: 'The server failed on 3 of the questions. Start again to ask just those.' });
    await measured(r);
    expect(r.store.job()).toMatchObject({ state: 'done' });
    await measured(r, { passes: 3, again: false });
    expect(r.store.job()).toMatchObject({ state: 'done' });
    expect([1, 2].map((id) => r.store.answered(id).length)).toEqual([3 * PASS + TASTE.length, 3 * (PASS - 3) + TASTE.length]);
    expect(r.b.compare(1, 2)).toMatchObject({ shared: PASS - 3, of: PASS });
    // Each of the three was tried with other luck, not the same failure over again.
    expect(r.store.answers(2).filter((a) => a.fail)).toEqual([]);
  }, 120_000);

  beside('a context that came out a little smaller is no other model; a much smaller one is said to be', async ({ folder, server, bench }) => {
    const s = server({ name: 'x/Mine-9B' }), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => r.store.answered(1).length > 5);
    s.is.context = 32512;
    const had = r.store.answered(1).length;
    await until(() => r.store.answered(1).length > had + 5);
    s.is.context = 8192;
    await until(() => r.runner.now.waiting === 'changed', 5000);
    expect((await r.b.state()).job!.instead).toEqual({ name: 'Mine 9B', changes: 'room for 8,192 tokens instead of 32,768' });
  }, 30_000);

  for (const [name, more] of [['refuses any answer over 2,048 tokens', { mostAsked: 2048 }], ['answers a hello and fails every real question', { fails: 'all' }]] as [string, Partial<Nature>][])
    beside(`a server that ${name} stops the run, and its model isn’t scored`, async ({ folder, server, bench }) => {
      const good = server({ name: 'x/Heron-9B' }), bad = server({ name: 'x/Kestrel-30B', ...more }), r = bench(folder(), good.where, bad.where);
      await measured(r);
      expect(r.store.job()).toMatchObject({ state: 'stopped' });
      expect(r.store.job()!.note).toStartWith('Kestrel 30B’s server gave no answer to 3 questions in a row');
      expect([r.store.answers(2), r.store.timings(2)]).toEqual([[], []]);
      expect(bad.turnedAway).toBeLessThan(10); // three questions, three tries each
      Object.assign(bad.is, { mostAsked: Infinity, fails: [] });
      await r.b.resume();
      await finished(r);
      expect(r.store.answered(2).length).toBe(PASS + TASTE.length);
    }, 60_000);

  beside('a server that broke since it last answered stops the run too, whatever was kept from before', async ({ folder, server, bench }) => {
    const s = server({ name: 'x/Kestrel-30B' }), r = bench(folder(), s.where);
    await measured(r);
    s.is.mostAsked = 2048;
    await measured(r, { passes: 3, again: false });
    expect(r.store.job()).toMatchObject({ state: 'stopped' });
    expect(r.store.answers(1).filter((a) => a.fail)).toEqual([]);
  }, 60_000);

  beside('a server that gives only a name starts a new run each time, so two models never share one', async ({ folder, server, bench }) => {
    const s = server({ name: 'chat', bare: true, skill: -1 }), r = bench(folder(), s.where), seat = async () => (await r.b.state()).seats.baseline.models[0]!;
    expect(await seat()).toMatchObject({ onlyNamed: true, measured: false });
    await measured(r);
    expect(await seat()).toMatchObject({ onlyNamed: true, measured: true });
    expect((await seat()).asks.left).toEqual((await seat()).asks.all);
    s.is.skill = 3; // another model behind the same name
    await measured(r);
    const state = await r.b.state();
    expect(state.runs.map((x) => [x.name, x.now])).toEqual([['chat, run 2', 'baseline'], ['chat, run 1', null]]);
    expect(state.pair).toEqual([1, 2]);
    expect(r.b.compare(1, 2).verdict).toMatchObject({ call: 'better', run: 'b', values: null });
    // Stopping and carrying on is still one run.
    await r.b.start(once);
    await until(() => r.store.answered(3).length > 5);
    await r.b.stop();
    await r.b.resume();
    await finished(r);
    expect(r.store.runs().length).toBe(3);
    expect(r.store.answered(3).length).toBe(PASS - PICTURES + TASTE.length);
  }, 60_000);

  beside('speech, embeddings and pictures listed in front of the language model are never offered, nor asked anything', async ({ folder, server, bench }) => {
    const others = ['embeddings', 'transcribe', 'speak', 'picture'], s = server({ name: 'chat', bare: true, beside: others }), r = bench(folder(), s.where);
    expect((await r.b.state()).seats.baseline.models.map((m) => m.id)).toEqual(['chat']);
    await r.b.start(once);
    await until(() => r.store.answered(1).length > 5);
    expect(r.store.runs().map((x) => x.model.id)).toEqual(['chat']);
    // A server with nothing else has no language model to measure.
    const mute = server({ name: '', bare: true, beside: others }), t = bench(folder(), mute.where);
    expect((await t.b.state()).seats.baseline).toEqual({ state: 'ready', models: [] });
    await expect(t.b.start(once)).rejects.toThrow('has no language model');
  }, 60_000);

  beside('a server that never takes a question isn’t marked at all', async ({ folder, server, bench }) => {
    const s = server({ state: 'refusing' }), r = bench(folder(), s.where);
    await measured(r);
    expect(r.store.job()!.state).toBe('stopped');
    expect([r.store.answers(1), r.store.timings(1)]).toEqual([[], []]);
  }, 20_000);
});

describe('timing', () => {
  alone('a new chat is never one the server knew, and a follow-up is', async ({ timed }) => {
    const { rows, s } = await timed({});
    for (const t of rows) {
      if (t.turn === 'new') expect(t.remembered!).toBeLessThanOrEqual(20);
      else expect(t.remembered! / (t.read! + t.remembered!)).toBeGreaterThan(0.5);
    }
    const chats = s.seen.filter((q) => q.messages.length > 2 && q.messages[0]!.content.startsWith('Chat ')).map((q) => q.messages[0]!.content);
    expect(new Set(chats).size).toBe(chats.length);
  }, 60_000);
  alone('a template that opens every chat with five hundred tokens is timed all the same', async ({ timed }) => {
    const { rows } = await timed({ preamble: 500, thinks: 60 });
    expect(rows.filter((t) => t.turn === 'new' && t.clock !== 'refused').length).toBe(SPEED);
    expect(rows.filter((t) => t.size === 'short').every((t) => t.first > 0)).toBe(true);
  }, 60_000);
  alone('a server that stumbles as it’s woken is woken again, and nothing is lost', async ({ folder, server, bench }) => {
    const s = server({ preamble: 26, stumbles: 1 }), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => r.store.timings(1).length >= 2 * SPEED);
    expect(r.store.timings(1).filter((t) => t.clock === 'refused')).toEqual([]);
  }, 60_000);
  beside('a model that thinks until it runs out of room isn’t taken for a dead server', async ({ folder, server, bench }) => {
    const s = server({ thinks: 5000, writes: 60_000 }), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => r.store.answered(1).length > 3);
    expect(r.store.job()!.state).toBe('going');
  }, 60_000);
  alone('waiting and pace come out as the stand-in was set', async ({ timed }) => {
    const { rows } = await timed({ reads: 50_000, writes: 2000, wobble: 0 }, 2);
    // 27,000 characters are some 7,000 tokens: 0.14 s to read at 50,000 a second.
    for (const t of rows.filter((x) => x.size === 'long' && x.turn === 'new')) {
      expect(t.first).toBeGreaterThan(0.12);
      expect(t.first).toBeLessThan(0.25);
      expect(t.pace).toBeGreaterThan(1300);
      expect(t.pace).toBeLessThan(2300);
    }
  }, 60_000);
  for (const tags of [false, true])
    alone(`thinking ${tags ? 'left in the answer between tags' : 'sent apart'} is part of the wait, and is told apart`, async ({ timed }) => {
      const { rows, r } = await timed({ thinks: 200, writes: 4000, wobble: 0, tags }, 2);
      for (const t of rows) { expect(t.thinking).toBeGreaterThan(0.04); expect(t.first).toBeGreaterThan(t.thinking); expect(t.pace).toBeGreaterThan(2000); expect(t.pace).toBeLessThan(5000); }
      expect(r.store.answers(1).filter((a) => a.text.includes('think>'))).toEqual([]);
    }, 60_000);
  alone('a model that thinks for a different time at each go still has a speed', async ({ folder, server, bench }) => {
    const quick = server({ name: 'x/Quick-9B', skill: 1, writes: 5000 }), slow = server({ name: 'x/Thinker-9B', skill: 1, writes: 5000, thinks: [500, 2200] }), r = bench(folder(), quick.where, slow.where);
    await r.b.start(once);
    // Four goes at each, which is as few as can speak for something that varies.
    await until(() => [1, 2].every((id) => r.store.timings(id).length >= 2 * 4 * SIZES.length));
    await r.b.stop();
    const c = r.b.compare(1, 2);
    expect(c.speed.answer.says).toBe('a');
    expect(c.speed.rows.filter((x) => x.first.says === 'a').length).toBeGreaterThan(3);
    expect(c.speed.rows.filter((x) => x.first.says === 'b')).toEqual([]);
  }, 60_000);
  alone('an answer held back until it’s whole is timed by the server’s own clock', async ({ timed }) => {
    // At this pace an answer takes under a tenth of a second, and still isn't mistaken for a hundred thousand words a second.
    const { rows, c } = await timed({ holds: true, writes: 1500, reads: 50_000 }, 2);
    expect(new Set(rows.map((t) => t.clock))).toEqual(new Set(['server']));
    for (const t of rows) { expect(t.pace).toBeGreaterThan(1000); expect(t.pace).toBeLessThan(2100); }
    expect(c.speed.notes.join()).toContain('holds each answer until it’s whole');
  }, 60_000);
  alone('held back by a server with no clock, the pace is unknown, not enormous', async ({ timed }) => {
    const { rows, c } = await timed({ holds: true, bare: true, writes: 1500 }, 2);
    expect(rows.every((t) => t.pace === 0 && t.first > 0.04)).toBe(true);
    expect(c.speed.words).toEqual({ a: null, b: null, says: 'unsure' });
  }, 60_000);
  alone('a plain OpenAI server, with no facts or timings, works too', async ({ timed }) => {
    const { rows } = await timed({ bare: true, writes: 1500, wobble: 0 }, 2);
    expect(new Set(rows.map((t) => t.clock))).toEqual(new Set(['felt']));
    expect(rows.every((t) => t.remembered === null && t.pace > 900 && t.pace < 1900)).toBe(true);
  }, 60_000);
  beside('a server that forgets the chat is said to, not passed off as remembering', async ({ timed }) => {
    const { c } = await timed({ remembers: false });
    expect(c.speed.notes.join()).toContain('reads the whole chat again');
  }, 60_000);
  alone('a timing that shared the card with someone else is taken again', async ({ folder, server, bench }) => {
    const s = server({ slots: 4, writes: 3000 }), r = bench(folder(), s.where);
    await r.b.start(once);
    await until(() => s.seen.length === 3);
    s.others = 1;
    await until(() => s.seen.length === 4);
    await Bun.sleep(5);
    s.others = 0;
    await until(() => r.store.timings(1).length >= 2);
    // Two words to wake it, then the pair that was crowded, then the pair that's kept.
    expect(s.seen.length).toBeGreaterThanOrEqual(6);
  }, 20_000);
  beside('questions too long for the server count as wrong and are said to', async ({ folder, server, bench }) => {
    const small = server({ name: 'x/Small-9B', context: 4096 }), big = server({ name: 'x/Big-9B' }), r = bench(folder(), small.where, big.where);
    await measured(r);
    const c = r.b.compare(1, 2);
    expect(c.verdict.notes.join()).toMatch(/\d+ questions were too long for Small 9B/);
    expect(c.speed.rows.find((x) => x.size === 'long')!.first.a).toBeNull();
    expect(c.speed.notes.join()).toContain('The long question didn’t fit Small 9B');
    expect(r.store.job()!.state).toBe('done');
  }, 60_000);
});

describe('blind taste and your own tasks', () => {
  beside('names stay out until every pair is judged, and picks go to the right model whichever way round they are', async ({ folder, server, bench }) => {
    const one = server({ name: 'x/One-9B' }), two = server({ name: 'x/Two-9B' }), r = bench(folder(), one.where, two.where);
    await measured(r);
    // Give each model's answers a mark that only this test can see.
    for (const run of [1, 2]) for (const a of r.store.answers(run)) r.store.addAnswer({ ...a, text: `${a.text} [${run}]` });
    let q = r.b.blind(1, 2), n = 0, firsts = 0;
    for (; q; n++) {
      expect(Object.keys(q).sort()).toEqual(['first', 'hash', 'left', 'prompt', 'second', 'title']);
      firsts += Number(q.first.endsWith('[1]'));
      if (n) expect(r.b.compare(1, 2).taste.says).toBe('close');
      expect(r.b.blind(2, 1)).toEqual(q);
      q = r.b.pick(1, 2, q.hash, q.first.endsWith('[2]') ? 'first' : 'second');
    }
    expect(n).toBe(TASTE.length);
    expect(firsts).toBeGreaterThan(2);
    expect(firsts).toBeLessThan(n - 2);
    expect(r.b.compare(1, 2).taste).toMatchObject({ a: 0, b: n, left: 0, says: 'b' });
    expect(r.b.compare(2, 1).taste).toMatchObject({ a: n, b: 0, left: 0, says: 'a' });
    // One that got no answer can't be judged, and one not asked yet still has to be.
    const [x, y] = r.store.answers(1).filter((a) => TASTED.some((t) => t.hash === a.hash));
    r.store.addAnswer({ ...x!, text: '' });
    expect(r.b.compare(1, 2).taste).toMatchObject({ left: 0, of: TASTE.length - 1 });
    r.store.forget(y!);
    expect(r.b.compare(1, 2).taste).toMatchObject({ b: TASTE.length - 2, left: 0, of: TASTE.length - 1, says: 'close' });
  }, 60_000);

  beside('a task you add is asked next time, alone; mended, its answer is marked again; removed, it counts for nothing', async ({ folder, server, bench }) => {
    const s = server({}), r = bench(folder(), s.where), prompt = 'Can I freeze rice?';
    await measured(r);
    await r.b.addOwn({ prompt, holds: ['a fortnight'], lacks: [] });
    const left = async () => (await r.b.state()).seats.baseline.models[0]!.asks.left[1], mine = () => r.b.lines(1, 1).filter((l) => l.kind === 'own').map((l) => l.a);
    expect(await left()).toBe(1);
    const sent = s.seen.length;
    await measured(r);
    expect(s.seen.slice(sent).map((q) => q.messages.at(-1)!.content).at(-1)).toBe(prompt);
    expect(s.seen.length - sent).toBe(3); // two words to wake it, and the task
    expect(mine()).toEqual([[false]]);
    await r.b.addOwn({ prompt, holds: ['month'], lacks: ['never'] });
    expect([await left(), mine()]).toEqual([0, [[true]]]);
    await r.b.dropOwn(r.store.own()[0]!.id);
    expect(mine()).toEqual([]);
    expect(r.b.compare(1, 1)).toMatchObject({ shared: PASS, of: PASS });
    expect(() => r.b.addOwn({ prompt: 'x', holds: [], lacks: [] })).toThrow('at least one thing');
  }, 60_000);
});

describe('what is kept', () => {
  const stocked = (dir: string, id = 'kept') => { const s = new Store(dir); s.addRun('baseline', 'x:1', { id, vision: false }); return s; };
  const ids = (s: Store) => s.runs().map((r) => r.model.id);
  alone('hourly copies: three, whole, and none when nothing changed, a restart included', ({ folder }) => {
    const dir = folder(), store = new Store(dir);
    for (let i = 0; i < 5; i++) { store.addRun('baseline', 'x:1', { id: `m${i}`, vision: false }); store.copy(new Date(2027, 0, 1, i)); }
    store.copy(new Date(2027, 0, 1, 9));
    store.close();
    const copies = readdirSync(join(dir, 'copies'));
    expect(copies.length).toBe(3);
    utimesSync(join(dir, 'bench.db'), 1, 1);
    const again = new Store(dir);
    again.copy(new Date(2027, 0, 2));
    again.close();
    expect(readdirSync(join(dir, 'copies'))).toEqual(copies);
  });
  alone('a copy that fails, or was cut off, keeps no room', ({ folder }) => {
    const dir = folder(), copies = join(dir, 'copies'), store = stocked(dir);
    writeFileSync(join(copies, 'bench-20260101T000000.db.part'), 'half of one');
    store.copy(new Date(2027, 0, 1));
    expect(readdirSync(copies).filter((f) => f.includes('.part'))).toEqual([]);
    store.addRun('baseline', 'x:1', { id: 'newer', vision: false });
    store.db.exec('begin'); // which is how a copy can be made to fail here
    expect(() => store.copy(new Date(2027, 0, 2))).toThrow();
    store.db.exec('rollback');
    expect(readdirSync(copies).length).toBe(1);
    store.close();
  });
  for (const [what, bytes] of [['unreadable', 'not a database, half of one'], ['empty', '']] as const)
    alone(`a database a restore left ${what} gives way to its newest good copy, and is kept beside it`, async ({ folder }) => {
      const dir = folder(), store = stocked(dir);
      store.copy(new Date(2027, 0, 1));
      store.close();
      for (let time = 1; time <= 2; time++) {
        await Bun.sleep(2); // each one kept is named by its millisecond
        writeFileSync(join(dir, 'bench.db'), bytes);
        const back = new Store(dir);
        expect(ids(back)).toEqual(['kept']);
        back.close();
        expect(readdirSync(dir).filter((f) => /unreadable-\d+$/.test(f)).length).toBe(time);
      }
    });
  beside('with the newest copy bad too, both bad files are kept', ({ folder }) => {
    for (let i = 0; i < 20; i++) {
      const dir = folder(), store = stocked(dir);
      store.copy(new Date(2027, 0, 1));
      store.addRun('baseline', 'x:1', { id: 'newer', vision: false });
      store.copy(new Date(2027, 0, 2));
      store.close();
      writeFileSync(join(dir, 'bench.db'), 'bad one');
      writeFileSync(join(dir, 'copies', readdirSync(join(dir, 'copies')).sort().at(-1)!), 'bad two');
      const back = new Store(dir);
      expect(ids(back)).toEqual(['kept']);
      back.close();
      expect(readdirSync(dir).filter((f) => /unreadable-\d+$/.test(f)).map((f) => readFileSync(join(dir, f), 'utf8')).sort()).toEqual(['bad one', 'bad two']);
    }
  });
  beside('a database that is only locked is waited for, never replaced', async ({ folder }) => {
    const dir = folder(), store = stocked(dir);
    store.copy(new Date(2027, 0, 1));
    store.addRun('baseline', 'x:1', { id: 'newer', vision: false });
    store.close();
    const holder = Bun.spawn([process.execPath, '-e', `import { Database } from 'bun:sqlite'; const d = new Database(${JSON.stringify(join(dir, 'bench.db'))}); d.exec('begin exclusive'); console.log('held'); await Bun.sleep(1000); d.close();`], { stdout: 'pipe' });
    await holder.stdout.getReader().read();
    const back = new Store(dir);
    expect(ids(back)).toEqual(['newer', 'kept']);
    back.close();
    expect(readdirSync(dir).filter((f) => f.includes('unreadable'))).toEqual([]);
  }, 20_000);
});
