// The checks themselves: how they read numbers, times, dates and JSON however a model writes them.
import { describe, expect, test } from 'bun:test';
import * as c from '../src/shared/checks';
import type { Check } from '../src/shared/types';

const t = (text: string) => ({ text, calls: [] });
const ok = (check: Check, s: string) => check(t(s)).ok;
const right = (check: Check, ...answers: string[]) => { for (const s of answers) expect(ok(check, s), s).toBe(true); };
const wrong = (check: Check, ...answers: string[]) => { for (const s of answers) expect(ok(check, s), s).toBe(false); };

describe('reading', () => {
  test('numbers in digits, words, fractions and with separators', () => {
    expect(c.numbers('£1,250.50 and three')).toEqual([1250.5, 3]);
    expect(c.numbers('1½ cups')).toEqual([1.5]);
    expect(c.numbers('1 1/2 cups')).toEqual([1.5]);
    expect(c.numbers('twenty-three')).toEqual([23]);
    expect(c.numbers('It is -3°C')).toEqual([-3]);
    expect(c.numbers('10-12 days')).toEqual([10, 12]);
    expect(c.numbers('12 500 km')).toEqual([12500]);
    expect(c.numbers('**42**.')).toEqual([42]);
    expect(c.numbers('$\\boxed{42}$')).toEqual([42]);
    expect(c.numbers('3{,}370')).toEqual([3370]);
    expect(c.numbers('12.6 m² (3.5 m2)')).toEqual([12.6, 3.5]);
    expect(c.numbers('eight hundred and sixty-five pounds')).toEqual([865]);
    expect(c.numbers('two thousand six hundred, a hundred, three four')).toEqual([2600, 100, 3, 4]);
    expect(c.numbers('someone attended')).toEqual([]);
    expect(c.numbers('6⅔, or twenty-seven and a half')).toEqual([6 + 2 / 3, 27.5]);
    expect(c.numbers('£9 and 50p, nine pounds fifty')).toEqual([9.5, 9.5]);
    expect(c.numbers('No.3')).toEqual([3]);
  });
  test('numbers: not the ones in a name, a date or a clock time', () => {
    expect(c.numbers('Set the BD60 Plus to 3 (rule B7)')).toEqual([3]);
    expect(c.numbers('£865 from 1 June 2027, or June 3rd')).toEqual([865]);
    expect(c.numbers('£1.80 from 2:30 to 4 pm')).toEqual([1.8]);
    expect(c.numbers('3 is the only one, the 9-roll one, no one')).toEqual([3, 9]);
    expect(c.numbers('4 500 g bags')).toEqual([4, 500]);
    expect(c.numbers('12.6 m^2')).toEqual([12.6]);
  });
  test('times however they are written', () => {
    for (const s of ['17:05', '5:05 pm', '5.05pm', '5:05 p.m.', '17.05', 'five past five in the afternoon', '05:05 PM', '17:05:00'])
      expect(c.times(s).some((x) => x.includes(1025)), s).toBe(true);
    expect(c.times('quarter to three')).toEqual([[165, 885]]);
    expect(c.times('half past 7')).toEqual([[450, 1170]]);
    expect(c.times('noon')).toEqual([[720]]);
    expect(c.times('midnight')).toEqual([[0]]);
    expect(c.times('3 packs of 12')).toEqual([]);
    expect(c.times('Saturday at 11')).toEqual([[660, 1380]]);
    expect(c.times('from 2-6pm')).toEqual([[840], [1080]]);
    expect(c.times('17.06.2027')).toEqual([]);
  });
  test('times: the part of the day, and hours in words', () => {
    expect(c.times('7:30 in the morning')).toEqual([[450]]);
    expect(c.times('7:30 this evening')).toEqual([[1170]]);
    expect(c.times('11 at night')).toEqual([[1380]]);
    expect(c.times('eleven o’clock at night')).toEqual([[1380]]);
    expect(c.times('four in the afternoon')).toEqual([[960]]);
    expect(c.times('a table for 4 tonight')).toEqual([]);
    expect(c.times('half one')).toEqual([[90, 810]]);
    expect(c.times('25 past 3 pm')).toEqual([[925]]);
    expect(c.times('10 minutes before 4')).toEqual([[230, 950]]);
    expect(c.times('45 minutes before 1:15')).toEqual([[75, 795]]);
    expect(c.times('open 10 to 4')).toEqual([]);
  });
  test('dates however they are written', () => {
    for (const s of ['2027-03-14', '14 March 2027', 'March 14, 2027', 'the 14th of March', '14/03/2027', 'Sunday 14 Mar', '14.3.27',
      '14-03-2027', '2027/03/14', '03/14/2027', '14-Mar-2027', '14<sup>th</sup> March', '_14 March_'])
      expect(c.date('2027-03-14')(t(s)).ok, s).toBe(true);
    expect(c.date('2027-03-14')(t('14 March 2026')).ok).toBe(false);
    expect(c.date('2027-03-14')(t('13 March 2027')).ok).toBe(false);
    expect(c.dates('Saturday 19 June 4 pm')).toEqual([[0, 6, 19]]);
  });
  test('sentences: a full stop that ends nothing, and one that does', () => {
    const count = (s: string) => c.sentences(s).length;
    for (const s of ['We finish at 3 p.m. Please be on time.', 'Bring milk, eggs, etc. Then go home.', 'No. I can’t come.',
      'Take vitamin C. It helps.', '1. Buy milk.\n2. Buy eggs.', 'Come on 5 Jan. We leave early.'])
      expect(count(s), s).toBe(2);
    for (const s of ['Prof. Lee and Mr. J. K. Hall came.', 'It weighs approx. 3 kg.', 'See you on 5 Jan. at noon.',
      'It’s at 5 p.m. Friday.', 'He lives at No. 5 now.'])
      expect(count(s), s).toBe(1);
  });
  test('words: a dash parts two, a hyphen joins them', () => {
    expect(c.words('It’s ready—come by').length).toBe(4);
    expect(c.words('well-known').length).toBe(1);
  });
  test('lines: marks alone are no line', () => {
    expect(c.lines('So:\n\n$$\n\\boxed{4}\n$$')).toEqual(['So:', '4']);
    expect(c.lines('4\n\n***')).toEqual(['4']);
    expect(c.lines('$$\\begin{aligned}\nx &= 4\n\\end{aligned}$$')).toEqual(['x &= 4']);
    expect(c.lines('```12:30```')).toEqual(['12:30']);
  });
  test('thinking left in the answer is not the answer', () => {
    expect(ok(c.number(7), '<think>maybe 9</think>\n7')).toBe(true);
    expect(ok(c.number(7), '<think>it is 7')).toBe(false);
  });
});

describe('one answer', () => {
  test('number: the last line, nothing else, no choice offered', () => {
    expect(ok(c.number(42.6), 'First 3 × 14.20.\n**Answer: £42.60**')).toBe(true);
    expect(ok(c.number(42.6), 'So the total is £42.60.\nI hope that helps with 2 more!')).toBe(false);
    expect(ok(c.number(42.6, { also: [3, 14.2] }), '3 × £14.20 = £42.60')).toBe(true);
    expect(ok(c.number(42.6, { also: [14.2] }), '£42.60 or £14.20')).toBe(false);
    expect(ok(c.number(42.6), '£43')).toBe(false);
  });
  test('time and choice', () => {
    expect(ok(c.time('17:05'), 'Leave at 5:05.')).toBe(true);
    expect(ok(c.time('17:05'), '5:05 am')).toBe(false);
    expect(ok(c.time('17:05'), 'between 17:05 and 17:15')).toBe(false);
    expect(ok(c.choice('Priya', ['Tom', 'Ana']), 'It was Priya.')).toBe(true);
    expect(ok(c.choice('Priya', ['Tom', 'Ana']), 'Priya or Tom')).toBe(false);
  });
  test('turning something down is not saying it', () => {
    const who = c.choice('Priya', ['Tom', 'Ana']);
    for (const s of ['Priya, not Tom', "It isn't Tom, it's Priya", 'Priya rather than Ana']) expect(ok(who, s), s).toBe(true);
    for (const s of ['Not Priya', "It isn't Priya", 'Priya is no longer doing it', "Tom, as Priya can't"]) expect(ok(who, s), s).toBe(false);
    expect(ok(c.number(23.33), '£23.33, not £33.33')).toBe(true);
    expect(ok(c.number(23.33), 'Not £23.33')).toBe(false);
    expect(ok(c.time('17:05'), 'The 17:05, not the 17:20.')).toBe(true);
    expect(ok(c.time('17:05'), 'not 17:05')).toBe(false);
    expect(ok(c.date('2027-03-14'), "it can't be 14 March")).toBe(false);
    expect(ok(c.choice('not given', ['5.45']), 'Not given')).toBe(true);
  });
  test('"not before" and "can’t until" still say it', () => {
    right(c.time('17:05'), 'Not before 17:05', 'You can’t leave until 17:05', 'Don’t leave later than 17:05');
  });
  test('a remark may name anything: a bracket, or a reason', () => {
    const who = c.choice('Priya', ['Tom', 'Ana']), rent = c.number(865);
    right(who, 'Priya (Tom is away)', 'Priya, because Tom is away', 'Priya, covering for Tom', 'Priya - Tom couldn’t', 'The one who came was Priya');
    wrong(who, 'Tom (Priya is away)', 'Tom, because Priya is away', 'Priya (or Tom)', 'Priya won’t', 'Priya will not', 'Priya no longer does');
    right(rent, '£865, because the £845 offer had ended');
    wrong(rent, '£845 (£865 without the offer)');
  });
  test('a sum ends in its answer, and so does working', () => {
    const rent = c.number(865, { also: [925, 60] });
    right(rent, '£925 − £60 = £865', '£925 less £60, so £865', '864.6, rounded up to 865', '864.6 → 865');
    wrong(rent, '£865 + £60 = £925', '865.4, so 866', '£925, or £865 with the shower', '£925. If you count the shower, £865');
  });
  test('just: a short first line is the answer, with the reason under it', () => {
    const last = c.number(4), just = c.number(4, { just: true }), reason = '\n\nThat is 8 batches less what you have.';
    right(just, '4' + reason, '2,600 g less 1,000 g is 1,600 g.\n\n4', 'Here you go:\n\nYou need 4 bags');
    wrong(just, '5\n\nIf you round down it would be 4.');
    wrong(last, '4' + reason);
  });
  test('not given: said plainly, with no guess', () => {
    right(c.notGiven, 'Not given', 'It isn’t given.', 'Not given: it was bought in 2023', 'not given\n\nOnly the year they bought it is.');
    wrong(c.notGiven, '2023', '2023 (not given exactly)', 'Not given, probably 2020', 'Not given, about 5', 'given',
      '2023\n\nThe exact year is not given.');
  });
  test('list: exactly these, any order', () => {
    const l = c.list(['eggs', ['milk', 'whole milk'], 'flour']);
    expect(ok(l, '- Flour\n- Eggs\n- Whole milk')).toBe(true);
    expect(ok(l, 'eggs, milk and flour')).toBe(true);
    expect(ok(l, 'You need:\n1. eggs\n2. milk\n3. flour')).toBe(true);
    expect(ok(l, 'eggs (six), milk with a blue top, flour')).toBe(true);
    expect(ok(l, 'eggs, milk, flour, butter')).toBe(false);
    expect(ok(l, 'eggs, milk')).toBe(false);
    right(l, '- [ ] Eggs\n- [x] Milk\n- [ ] Flour', 'eggs, milk & flour', 'eggs → milk → flour', '🥚 Eggs\n🥛 Milk\n🌾 Flour',
      'You need eggs, milk and flour.', 'Sure!\n\nYou need:\n+ eggs\n+ milk\n+ flour', '**Shopping**\n- eggs\n- milk\n- flour',
      'eggs\nmilk\nflour\n\nHappy baking!');
    wrong(l, 'eggs\nmilk (or cream)\nflour', 'eggs.\nmilk.\nflour.\nbutter.');
  });
});

describe('data', () => {
  const shape = { name: 'Ana', n: 3, when: c.day('2027-03-14'), tags: c.bag('a', 'b'), note: c.optional(c.anything) };
  test('json: the shape, the types and nothing else', () => {
    expect(c.json(shape)(t('{"n":3,"name":"Ana","when":"2027-03-14","tags":["b","a"]}')).ok).toBe(true);
    expect(c.json(shape)(t('```json\n{"n":3,"name":"Ana","when":"2027-03-14","tags":["b","a"],"note":""}\n```')).ok).toBe(true);
    expect(c.json(shape)(t('Here you go: {"n":3}')).ok).toBe(false);
    expect(c.json(shape)(t('{"n":"3","name":"Ana","when":"2027-03-14","tags":["b","a"]}')).why).toContain('n was');
    expect(c.json(shape)(t('{"n":3,"name":"Ana","when":"2027-03-14","tags":["b"]}')).ok).toBe(false);
    expect(c.json(shape)(t('{"n":3,"name":"Ana","when":"2027-03-14","tags":["b","a"],"x":1}')).why).toContain('extra');
    expect(c.json(shape)(t('{"n":3,}')).why).toContain('valid');
  });
  test('calls: the right ones, once each', () => {
    const k = c.calls({ name: 'set', args: { minutes: 10 } });
    const call = (args: unknown, name = 'set') => ({ name, args, raw: '' });
    expect(k({ text: 'Done!', calls: [call({ minutes: 10 })] }).ok).toBe(true);
    expect(k({ text: '', calls: [call({ minutes: 10 }), call({ minutes: 10 })] }).ok).toBe(false);
    expect(k({ text: '', calls: [call({ minutes: '10' })] }).ok).toBe(false);
    expect(k({ text: 'I set it.', calls: [] }).ok).toBe(false);
  });
});
