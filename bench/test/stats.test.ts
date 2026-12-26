// The arithmetic behind "too close to call", against known values and made-up models whose gap is known.
import { describe, expect, test } from 'bun:test';
import { coinToss, cutoff, gapOver, quicker, quickerOver, share, usual } from '../src/shared/stats';
import { dice, tryOut } from '../tools/calibrate';

const right = (n: number, of = 3) => Array.from({ length: of }, (_, i) => i < n);
const tasks = (n: number, a: number, b: number, of = 3) => Array.from({ length: n }, () => ({ a: right(a, of), b: right(b, of) }));

describe('the gap', () => {
  test('the t cut-off matches the tables', () => {
    expect(cutoff(1.959964, 10)).toBeCloseTo(2.2281, 2);
    expect(cutoff(2.241403, 114)).toBeCloseTo(2.2714, 3);
    expect(cutoff(2.432379, 14)).toBeCloseTo(2.7714, 2);
  });
  test('worked by hand: 10 tasks, b right on 6 where a is wrong', () => {
    const g = gapOver([...tasks(6, 0, 1, 1), ...tasks(4, 1, 1, 1)])!;
    // Twelve numbers, six 1s and four 0s, a 1 and a -1: mean 0.5, variance (6 + 2 - 12 * 0.25) / 11, t for 11 at 97.5%: 2.5931.
    expect(g.gap).toBeCloseTo(60, 6);
    expect(g.low).toBeCloseTo(100 * (0.5 - 2.5931 * Math.sqrt(5 / 11 / 12)), 0);
    expect(g.high).toBeCloseTo(100, 0);
  });
  test('models that agree everywhere are level, but not known to be the same', () => {
    const g = gapOver(tasks(113, 3, 3))!;
    expect(g).toMatchObject({ gap: 0, says: 'close' });
    expect(g.high).toBeGreaterThan(2);
    expect(g.high).toBeLessThan(5);
  });
  test('swapping the models mirrors it, and repeating a task isn’t new evidence', () => {
    const some = [...tasks(20, 0, 3), ...tasks(60, 3, 3), ...tasks(10, 3, 1)], g = gapOver(some)!, m = gapOver(some.map((t) => ({ a: t.b, b: t.a })))!;
    expect([m.low, m.high]).toEqual([-g.high, -g.low]);
    const often = gapOver(some.map((t) => ({ a: [...t.a, ...t.a, ...t.a], b: [...t.b, ...t.b, ...t.b] })))!;
    expect(often.low).toBeCloseTo(g.low, 9);
  });
  test('a lead that could be 1 in 100 is no lead', () => {
    for (let n = 0; n < 60; n++) {
      const g = gapOver([...tasks(n, 0, 3), ...tasks(113 - n, 2, 2)])!;
      expect(g.says).toBe(g.low > 1 ? 'b' : 'close');
    }
  });
  test('nothing in common, nothing to say', () => expect(gapOver([{ a: [true], b: [] }])).toBeNull());
});

describe('on made-up models whose gap is known', () => {
  const w = { hard: 2.5, alike: 0.75 };
  test('equal ones: a false winner less than 1 time in 20, and the range holds the truth', () => {
    for (const [a, passes] of [[1, 1], [1, 3], [-1.5, 3], [6, 3]] as const) {
      const r = tryOut({ ...w, a, b: a }, 113, passes, 1500);
      expect(r.wrong).toBeLessThan(0.05);
      expect(r.held).toBeGreaterThan(0.95);
    }
  });
  test('15 apart: found nearly always, never the wrong way, and a second run agrees', () => {
    const r = tryOut({ ...w, a: 1, b: 2.58 }, 113, 3, 1000);
    expect(r.called).toBeGreaterThan(0.9);
    expect(r.wrong).toBe(0);
    expect(r.against).toBe(0);
    expect(r.again).toBeGreaterThan(0.99);
  });
});

describe('speed', () => {
  const cell = (a: number[], b: number[]) => ({ a, b }), six = (x: number) => [0.98, 1, 1.02, 0.99, 1.01, 1].map((k) => k * x);
  test('quicker, about the same, and can’t tell', () => {
    expect(quicker([cell(six(1), six(2))])).toEqual(['a']);
    expect(quicker([cell(six(2), six(1))])).toEqual(['b']);
    expect(quicker([cell(six(1), six(1.05))])).toEqual(['same']);
    expect(quicker([cell([1, 1.6, 0.6, 1.1], [1.3, 0.8, 1.9, 1.2])])).toEqual(['unsure']);
    expect(quicker([cell([], six(1))])).toEqual(['unsure']);
  });
  test('one that was held up doesn’t count, nor does a gap nobody would feel', () => {
    expect(quicker([cell([...six(1).slice(1), 4], six(1.5))])).toEqual(['a']);
    expect(usual([1, 1, 1, 1, 1, 9])).toBeCloseTo(1, 9);
    expect(quicker([cell(six(0.05), six(0.1))], 0.15)).toEqual(['same']);
  });
  test('one that takes a different time at every go still has a speed, once it’s far enough off', () => {
    const thinker = [12, 19, 24, 27, 38, 55], usually = Math.exp(thinker.reduce((s, x) => s + Math.log(x), 0) / 6);
    expect(quicker([cell(thinker, six(0.4))], 0.15)).toEqual(['b']);
    expect(quicker([cell(six(2), six(1)), cell(thinker, six(0.4))])).toEqual(['b', 'b']); // and says nothing of the steady ones
    expect(usual(thinker)).toBeCloseTo(usually, 9);
    expect(quicker([cell(thinker, [16, 21, 25, 31, 33, 47])])).toEqual(['unsure']); // never the same: nobody can say
    expect(quicker([cell(thinker, six(22))])).toEqual(['unsure']);
    expect(quicker([cell([12, 55], six(0.4))])).toEqual(['unsure']);
    expect(quickerOver([cell(thinker, six(0.4)), cell([8, 14, 15, 22, 31, 60], six(0.5))]).says).toBe('b');
  });
  test('two that both take a different time at every go are seldom called', () => {
    const d = dice(3);
    let wrong = 0;
    for (let i = 0; i < 2000; i++) {
      const go = () => Array.from({ length: 6 }, () => 20 * Math.exp(0.5 * d.bell()));
      wrong += Number(quicker(Array.from({ length: 6 }, () => cell(go(), go()))).some((x) => x === 'a' || x === 'b'));
    }
    expect(wrong / 2000).toBeLessThan(0.05);
  });
  test('over all lengths: like with like, each counting the same', () => {
    expect(quickerOver([cell(six(1), six(2)), cell(six(4), six(8))])).toMatchObject({ a: expect.closeTo(2, 1), b: expect.closeTo(4, 1), says: 'a' });
    // Only a was timed at the slow length: that says nothing against it.
    expect(quickerOver([cell(six(1), six(1)), cell(six(9), [])])).toMatchObject({ a: expect.closeTo(1, 2), says: 'same' });
    expect(quickerOver([cell(six(1), []), cell([], six(1))])).toEqual({ a: null, b: null, says: 'unsure' });
    // Fewer samples of one length don't tip it.
    expect(quickerOver([cell(six(1), six(1).slice(0, 2)), cell(six(3).slice(0, 2), six(3))]).says).toBe('same');
  });
});

test('taste: how lopsided is luck', () => {
  expect(coinToss(13, 16)).toBeCloseTo(0.0213, 3);
  expect(coinToss(12, 16)).toBeCloseTo(0.0768, 3);
  expect(coinToss(5, 10)).toBe(1);
  const r = share(7, 10);
  expect(r.low).toBeCloseTo(39.7, 0);
  expect(r.high).toBeCloseTo(89.2, 0);
});
