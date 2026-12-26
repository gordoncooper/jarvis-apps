import { choice, list, number, plain, rule, time } from '../shared/checks';
import type { Check, Task } from '../shared/types';

const ask = (slug: string, title: string, content: string, want: string, check: Check): Task => ({
  id: `image.${slug}`, kind: 'image', title, image: `${slug}.png`, messages: [{ role: 'user', content }], want, check,
});

/** A clock face can't say morning or afternoon, and "10 to 4" is a time too. */
const onTheClock = (h: number, mm: string): Check => (a) => {
  const words: Record<string, string> = { 5: 'five', 10: 'ten', 20: 'twenty', 25: 'twenty-five' };
  const said = { ...a, text: plain(a.text).replace(/\b(5|10|20|25)(?= (?:minutes? )?(?:to|past) )/gi, (n) => words[n]!) };
  const early = time(`0${h}:${mm}`, { just: true })(said);
  return early.ok ? early : time(`${h + 12}:${mm}`, { just: true })(said);
};

const PHONE = /\d(?:[ -]?\d){3,}/;
const UNSEEN = /\b(?:not|isn't) visible\b|\b(?:can't|cannot|can not|don't|do not|unable to) (?:be )?(?:see|seen|read|make)\b|\b(?:is|it's) (?:covered|hidden)\b/i;
/** The number is under another note, so any number is the wrong one. */
const cantBeSeen = rule((s) => {
  if (PHONE.test(plain(s))) return 'It gave a number; the one for the guitar lessons is covered up.';
  return UNSEEN.test(plain(s)) || 'It didn’t say that the number can’t be seen.';
});

export const image: Task[] = [
  ask('washing-machine', 'Spin speed on the panel',
    'What spin speed is this wash set to? Reply with just the number.',
    '1000: the lit lamp in the spin column. The other lit lamp, 30, is the temperature.',
    number(1000, { just: true })),
  ask('cereal-label', 'Sugar in two bowls',
    'I have two servings of this for breakfast, dry, with no milk. How many grams of sugar is that? Put just the number on the last line.',
    '12.6: two servings at 6.3 g, from the column without milk.',
    number(12.6, { also: [2, 6.3, 45] })),
  ask('shopping-list', 'What is left to buy',
    'What do I still need to buy? Crossed out means I have it or don’t want it. Reply with just the items, one on each line.',
    'Leeks, feta, rice, bin bags and lemons. Feta was written in when the cheddar was crossed out.',
    list([['leeks', 'leek'], ['feta', 'feta cheese'], 'rice', ['bin bags', 'binbags', 'bin-bags'], ['lemons', 'lemon']])),
  ask('shop-receipt', 'Paid back for two things',
    'My flatmate is paying me back for the coffee and the cat food on this receipt, at what they cost me after any money off. ' +
      'How much does she owe me? Work it out, then put just the amount on the last line.',
    '£11.55: coffee at 5.40 less the 1.35 off further down, and cat food at 7.50 for the two packs.',
    number(11.55, { also: [5.4, 1.35, 4.05, 7.5] })),
  ask('parking-sign', 'Parking on a Sunday',
    'We’re going to leave the car here on Sunday from half past two until seven in the evening. How much will we have to pay? ' +
      'Work it out, then put just the amount in pounds on the last line.',
    '£1.80: Sunday charging stops at 4 pm, so it’s three half hours at 60p.',
    number(1.8, { also: [3, 30, 60, 90, 0.6] })),
  ask('measuring-jug', 'Milk in the jug',
    'How much milk is in this jug, in ml? Reply with just the number.',
    '650: one mark above 600, and the marks are 50 ml apart.',
    number(650, { just: true })),
  ask('noticeboard', 'Who to ring about lessons',
    'What number do I ring about the guitar lessons? Reply with just the number, or if you can’t see it, with just: not visible',
    'Not visible: the lost cat notice covers it. The numbers that do show are for other things.',
    cantBeSeen),
  ask('water-use', 'Months of heavy water use',
    'In how many months did we use more than 10 cubic metres of water? Reply with just the number.',
    '6: February, May, June, July, August and September.',
    number(6, { just: true, also: [10, 12, 2027] })),
  ask('bus-timetable', 'Last bus in time',
    'We’re getting the 27 from Mill Lane on Sunday and have to be at the hospital by 14:00. What’s the latest bus we can catch? ' +
      'Reply with just the time it leaves Mill Lane.',
    '12:37, which is there at 13:09. The 13:17 doesn’t stop at the hospital on Sundays.',
    time('12:37', { just: true, also: ['13:09', '14:00'] })),
  ask('wall-clock', 'Time on the kitchen clock',
    'What time does our kitchen clock say? Reply with just the time.',
    '3:50, or ten to four: the long hand is on the 10 and the short hand is just short of the 4.',
    onTheClock(3, '50')),
  ask('room-temperatures', 'When the two rooms matched',
    'What time in the evening were the bedroom and the living room at the same temperature? Reply with just the time, to the nearest hour.',
    '23:00, where the dashed line crosses the solid one on its way down. They cross again at 06:00, in the morning.',
    time('23:00', { just: true })),
  ask('family-week', 'A day they are both free',
    'Nadia and Tom want to go and see a flat together. Which day are they both free the whole time from 17:00 to 19:00? ' +
      'Reply with just the day.',
    'Thursday: the football then is Elif’s, Nadia’s call is over by 16:30 and Tom’s quiz starts at 19:30.',
    choice(['Thursday', 'Thu', 'Thur', 'Thurs'], [
      ['Monday', 'Mon'], ['Tuesday', 'Tue', 'Tues'], ['Wednesday', 'Wed'], ['Friday', 'Fri'], ['Saturday', 'Sat'], ['Sunday', 'Sun'],
      ['no day', 'none', 'not', "isn't"],
    ], { just: true })),
  ask('floor-plan', 'Bedroom with its own shower',
    'One of the bedrooms in this flat has its own shower room. What is that bedroom’s floor area in square metres, not counting the shower? ' +
      'Work it out, then put just the number on the last line.',
    '12.6: the shower’s only door opens into Bedroom 2, which is 3.5 m by 3.6 m.',
    number(12.6, { also: [2, 3.5, 3.6] })),
];
