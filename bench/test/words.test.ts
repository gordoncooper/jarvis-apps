// What the page says: names, values, verdicts, your own checks, and the sample.
import { describe, expect, test } from 'bun:test';
import { compare, outward, seconds, TYPICAL_WORDS, type RunData, type Tally } from '../src/shared/compare';
import { namesOf, repoOf, shortName, valuesFor } from '../src/shared/names';
import { found, ownCheck, readOwn } from '../src/shared/own';
import type { ModelFacts } from '../src/shared/types';
import { TASKS } from '../src/tasks';
import { SAID, TASTED } from '../src/page/sample-answers';
import { REPLAY } from '../src/page/results';
import { sample } from '../src/page/sample';
import { TASTE } from '../src/tasks/taste';

const model = (id: string, more: Partial<ModelFacts> = {}): ModelFacts => ({ id, vision: true, ...more });

test('a model’s name as a person would say it', () => {
  expect(shortName('someone/Kestrel-30B-A3B-Instruct-GGUF:UD-Q4_K_XL')).toBe('Kestrel 30B A3B');
  expect(shortName('../models/Heron-9B-it-Q5_K_M.gguf')).toBe('Heron 9B');
  expect(shortName('heron')).toBe('heron');
  expect(shortName('/')).toBe('/');
});
test('two models never share a name, whatever they share', () => {
  const all = (...of: [string, Partial<ModelFacts>?][]) => [...namesOf(of.map(([id, more], i) => ({ id: i + 1, model: model(id, more) }))).values()];
  expect(all(['x/A-9B:Q4_K_M'], ['x/B-9B:Q4_K_M'])).toEqual(['A 9B', 'B 9B']);
  expect(all(['x/A-9B:Q4_K_M'], ['x/A-9B:Q8_0'], ['x/B-9B:Q8_0'])).toEqual(['A 9B Q4_K_M', 'A 9B Q8_0', 'B 9B']);
  expect(all(['x/A-9B:Q4_K_M', { context: 4096 }], ['x/A-9B:Q4_K_M', { context: 8192 }])).toEqual(['A 9B Q4_K_M (4096)', 'A 9B Q4_K_M (8192)']);
  expect(all(['x/A-9B:Q4_K_M'], ['x/A-9B:Q4_K_M'])).toEqual(['A 9B, run 1', 'A 9B, run 2']);
  const three = all(['x/A-9B:Q4_K_M'], ['x/A-9B:Q4_K_M'], ['x/A-9B:Q8_0'], ['y/A-9B:Q8_0', { context: 9 }]);
  expect(new Set(three).size).toBe(4);
});

test('values that llama-cpp takes, from the id or from where the cache put the file', () => {
  expect(repoOf(model('someone/Heron-9B-GGUF:Q4_K_M'))).toBe('someone/Heron-9B-GGUF:Q4_K_M');
  expect(repoOf(model('heron', { path: '/models/models--someone--Heron-9B-GGUF/snapshots/abc123/Heron-9B-Q4_K_M.gguf' }))).toBe('someone/Heron-9B-GGUF:Q4_K_M');
  expect(repoOf(model('heron.gguf', { path: '/models/heron.gguf' }))).toBeNull();
  expect(repoOf(model('someone/Heron-9B'))).toBeNull(); // as another server names it: not a repository llama.cpp reads
  expect(valuesFor(model('a/b:Q4', { context: 8192, slots: 2, build: 'v1.2.0' }))).toEndWith('LLAMA_ARG_HF_REPO: a/b:Q4\n            LLAMA_ARG_CTX_SIZE: "8192"');
});

describe('the verdict', () => {
  const tasks = Array.from({ length: 100 }, (_, i) => ({ hash: `t${i}`, kind: 'facts' as const }));
  const run = (id: number, name: string, right: number, wait: number, more: Partial<RunData> = {}): RunData => ({
    id, model: model(`x/${name}`), tooLong: 0, cutShort: 0, refused: 0, noRoom: [], marks: Object.fromEntries(tasks.map((t, i) => [t.hash, [i < right]])),
    timings: Array.from({ length: 6 }, (_, i) => ({ size: 'middling' as const, turn: 'new' as const, first: wait * (1 + i / 100), pace: 30 / wait, thinking: 0, reread: false, clock: 'felt' as const })), ...more,
  });
  const none: Tally = { a: 0, b: 0, neither: 0, left: 16, of: 16 };
  const say = (a: RunData, b: RunData, picks = none) => compare(a, b, tasks, picks).verdict;

  test('right answers decide, and the wait is said', () => {
    expect(say(run(1, 'Heron', 60, 1), run(2, 'Kestrel', 80, 2))).toMatchObject({
      call: 'better', run: 'b', headline: 'Run Kestrel.', why: 'It got 80 in 100 right; Heron got 60. You’ll wait longer: a typical answer takes about 10 seconds, not 5.',
    });
    expect(say(run(1, 'Heron', 80, 1), run(2, 'Kestrel', 60, 2)).why).toContain('It’s quicker too');
  });
  test('too close: the quicker one, or no reason to change', () => {
    const v = say(run(1, 'Heron', 70, 1), run(2, 'Kestrel', 72, 2));
    expect(v).toMatchObject({ call: 'quicker', run: 'a', headline: 'Too close to call.', action: 'Run Heron: it’s quicker.' });
    expect(v.why).toBe('Heron got 70 in 100 right and Kestrel got 72, but another run could turn that round. With Heron, a typical answer takes about 5 seconds, not 10.');
    expect(say(run(1, 'Heron', 70, 1), run(2, 'Kestrel', 72, 1))).toMatchObject({ call: 'close', run: null, values: null, action: 'No reason to change.' });
    expect(say(run(1, 'Heron', 70, 1), run(2, 'Kestrel', 70, 1)).why).toStartWith('Each got 70 in 100 right.');
  });
  test('too little asked: nothing is called', () => {
    const few = run(2, 'Kestrel', 80, 1);
    few.marks = Object.fromEntries(Object.entries(few.marks).slice(0, 30));
    expect(say(run(1, 'Heron', 10, 1), few)).toMatchObject({ call: 'early', run: null });
  });
  test('it says when your picks went the other way, when chats didn’t fit, and when thinking ran out of room', () => {
    const v = say(run(1, 'Heron', 60, 1), run(2, 'Kestrel', 80, 1, { tooLong: 3, cutShort: 9 }), { a: 14, b: 2, neither: 0, left: 0, of: 16 });
    expect(v.notes.join(' ')).toContain('Your own picks went the other way: Heron, 14 times out of 16.');
    expect(v.notes.join(' ')).toContain('3 questions were too long for Kestrel');
    expect(v.notes.join(' ')).toContain('Kestrel ran out of room 9 times');
    expect(say(run(1, 'Heron', 60, 1), run(2, 'Kestrel', 80, 1, { tooLong: 1, refused: 1 })).notes).toEqual(['1 question was too long for Kestrel as its server is set up. Wrong, then.', 'Kestrel’s server refused 1 question. Wrong, then.']);
  });
  test('your picks are called once all sixteen are judged, not each time they lean', () => {
    const says = (t: Tally) => compare(run(1, 'Heron', 60, 1), run(2, 'Kestrel', 60, 1), tasks, t).taste.says;
    expect([says({ a: 0, b: 13, neither: 0, left: 3, of: 16 }), says({ a: 3, b: 13, neither: 0, left: 0, of: 16 }), says({ a: 4, b: 12, neither: 0, left: 0, of: 16 })]).toEqual(['close', 'b', 'close']);
  });
  test('a run is called what the rest of the page calls it', () => {
    const three = [1, 2, 3].map((id) => run(id, 'Heron', 60 + 10 * id, 1)), c = compare(three[1]!, three[2]!, tasks, none, namesOf(three));
    expect([c.a.name, c.b.name]).toEqual(['Heron, run 2', 'Heron, run 3']);
  });
  test('a server that doesn’t say whether its model sees isn’t said to be blind', () => {
    const marks = { p: [true] }, all = [...tasks, { hash: 'p', kind: 'image' as const }], quiet = run(2, 'Kestrel', 60, 1);
    const note = (vision?: boolean) => { const a = run(1, 'Heron', 60, 1); return compare({ ...a, marks: { ...a.marks, ...marks } }, { ...quiet, model: { ...quiet.model, vision } }, all, none).verdict.notes[0]; };
    expect(note(false)).toStartWith('Kestrel can’t read pictures, and Heron can.');
    expect(note()).toStartWith('Kestrel’s server doesn’t say it can read pictures, and Heron can.');
  });
  test('a length only one of them managed favours nobody', () => {
    const base = run(1, 'Heron', 60, 1), slow = { size: 'long' as const, turn: 'new' as const, first: 9, pace: 3, thinking: 0, reread: false, clock: 'felt' as const };
    const c = compare({ ...base, timings: [...base.timings, slow, slow] }, run(2, 'Kestrel', 60, 1, { noRoom: ['long'] }), tasks, none);
    expect(c.speed.words).toMatchObject({ says: 'same' });
    expect(c.speed.rows.find((x) => x.turn === 'new' && x.size === 'long')!.words).toMatchObject({ b: null, says: 'unsure' });
    expect(c.speed.notes).toEqual(['The long question didn’t fit Kestrel as its server is set up.']);
  });
  test('a range is said no narrower than it is', () => {
    expect([outward({ low: 1.2, high: 9.1 }), outward({ low: -9.1, high: -1.2 }), outward({ low: 2, high: 3 })]).toEqual([{ low: 1, high: 10 }, { low: -10, high: -1 }, { low: 2, high: 3 }]);
  });
  test('a model with no name of its own can’t put markup on the page through its name', () => {
    expect(say(run(1, '<img src=x>', 60, 1), run(2, 'Kestrel', 80, 1)).why).toContain('<img src=x>'); // text, which the page shows as text
  });
  test('seconds as a person says them', () => expect([0.42, 1.96, 3.4, 4.6, 7.6, 9.8, 14.2].map(seconds)).toEqual(['0.4', '2', '3½', '4½', '7½', '10', '14']));
});

test('your own checks: numbers and times however they are written, other things as whole words', () => {
  expect(found('It comes to £1,250.50 in all.', '1250.5')).toBe(true);
  expect(found('Leave at five past five.', '17:05')).toBe(true);
  expect(found('Leave at 5.15 pm', '17:05')).toBe(false);
  expect(found('Use the navy one', 'blue | navy')).toBe(true);
  expect(found('Catering is included', 'cat')).toBe(false);
  expect(found('It opened in 1969.', '1969')).toBe(true);
  expect(found('It opened on 20 July 1969.', '1969')).toBe(true);
  expect(found('Come at three in the afternoon.', '3 pm')).toBe(true);
  expect(found('Come at 15:00.', '3pm')).toBe(true);
  expect(found('It’s due June 30th.', '30 June')).toBe(true);
  expect(found('It’s due 3 June.', '30 June')).toBe(false);
  expect(found('Use 3.5 cups.', '5')).toBe(false);
  expect(found('Use 1,500 g.', '500')).toBe(false);
  expect(found('Room B12', '12')).toBe(false);
  expect(found('It’s 5 degrees out.', '-5')).toBe(false);
  expect(found('It’s -5 degrees out.', '-5')).toBe(true);
  expect(found('It’s minus five out.', '-5')).toBe(true);
  expect(found('It’s -5 degrees out.', '5')).toBe(false);
  for (const said of ['50%', '50 %', 'about 50 per cent', 'Fifty percent of it']) expect([said, found(said, '50%'), found(said, '50 per cent')]).toEqual([said, true, true]);
  expect(found('50 people, 20% of them late', '50%')).toBe(false);
  expect(found('Take 50% off the price.', '50% of the guests')).toBe(false);
  expect(ownCheck({ holds: ['12'], lacks: ['maybe'] })({ text: '12, maybe', calls: [] })).toEqual({ ok: false, why: 'It said “maybe”.' });
  expect(ownCheck({ holds: [], lacks: ['x'] })({ text: '', calls: [] }).ok).toBe(false);
  expect(readOwn({ prompt: ' a ', holds: [' b ', '', 3], lacks: 'no' })).toEqual({ prompt: 'a', holds: ['b'], lacks: [] });
  expect(readOwn({ prompt: 'a' })).toContain('at least one thing');
});

test('the replayed answer is as long as the typical one the page times', () => expect(REPLAY.length).toBe(TYPICAL_WORDS));

test('the sample: its words are marked as they should be, and it shows both verdicts', async () => {
  for (const [id, said] of Object.entries(SAID)) {
    const t = TASKS.find((x) => x.id === id)!;
    expect(t, id).toBeDefined();
    const right = (w: 'a' | 'b') => said[w].filter((s) => t.check({ text: s.text ?? '', calls: (s.calls ?? []).map(([name, args]) => ({ name, args, raw: '' })) }).ok).length;
    expect([id, right('a') < right('b')]).toEqual([id, true]);
  }
  for (const t of TASTED) expect(TASTE.map((r) => r.id)).toContain(t.id);
  expect((await sample('').compare(1, 2)).verdict).toMatchObject({ call: 'better', run: 'b' });
  expect((await sample('close').compare(1, 2)).verdict).toMatchObject({ call: 'quicker', run: 'a' });
});
