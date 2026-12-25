import { choice, date, notGiven, number, time } from '../shared/checks';
import type { Task } from '../shared/types';
import { FAMILY_CHAT, HANDBOOK, LETTING, MANUAL, MINUTES } from './documents';

const ask = (doc: string, question: string): Task['messages'] => [{ role: 'user', content: `${doc}\n\n---\n\n${question}` }];

export const long: Task[] = [
  {
    id: 'long.softener',
    kind: 'long',
    title: 'Set the water softener',
    messages: ask(MANUAL, 'We have the BD60 Plus. The water company says our water is 27 °fH. What should we set the softener to? '
      + 'Reply with just the setting number.'),
    want: '3: 27 French degrees is in the 26 to 37 row; 27 German degrees would be setting 4',
    check: number(3, { just: true, also: [27, 26, 37] }),
  },
  {
    id: 'long.finish-time',
    kind: 'long',
    title: 'When the dishwasher will finish',
    messages: ask(MANUAL, 'Ours is the BD45. If I shut the door at 18:40 and it starts straight away on Daily, with Extra Dry and '
      + 'Extra Hygiene both on, what time will it finish? Work it out, then put just the time on the last line.'),
    want: '21:10: 1 h 35 for Daily on the BD45, 25 minutes for Extra Dry and 30 (not 15) for Extra Hygiene on that model',
    check: time('21:10', { also: ['18:40', '02:30'] }),
  },
  {
    id: 'long.pump-part',
    kind: 'long',
    title: 'Which part to order',
    messages: ask(MANUAL, 'Our BD60 Duo keeps stopping with E10 L on the display. We had it off at the wall for ten minutes and the code '
      + 'came straight back. Which part number do I need to order? Reply with just the part number.'),
    want: 'P-3390: E10 L is the lower circulation pump, P-3366 in the table, which the loose sheet replaces',
    check: choice(['P-3390', 'P3390', 'P 3390', '3390'], [
      ['P-3366', 'P3366', '3366'], ['P-3361', 'P3361', '3361'], ['P-3316', 'P3316', '3316'], ['P-3319', 'P3319', '3319'],
      ['P-3264', 'P3264', '3264'], ['P-3310', 'P3310', '3310'], ['P-3318', 'P3318', '3318'],
    ], { just: true }),
  },
  {
    id: 'long.hob-date',
    kind: 'long',
    title: 'The day the hob was fitted',
    messages: ask(LETTING, 'On what date was the new hob fitted? Reply with just the date.'),
    want: '23 April 2027: the Friday they chose after the 15th fell through; the 26th was only the sealant',
    check: date('2027-04-23', { just: true }),
  },
  {
    id: 'long.water-meter',
    kind: 'long',
    title: 'The first water meter reading',
    messages: ask(LETTING, 'What was the water meter reading when Kwame and Lena moved in? Reply with just the reading, or with '
      + '"not given" if the papers don\'t say.'),
    want: 'Not given: the cover was stuck in February, and 00412 was read in June',
    check: notGiven,
  },
  {
    id: 'long.october-rent',
    kind: 'long',
    title: 'The rent for October',
    messages: ask(LETTING, 'How much rent should Kwame and Lena have paid on 1 October 2027, going by these papers? '
      + 'Work it out, then put just the amount on the last line.'),
    want: '£865: still £925, as the rise starts in November, less £60 for the shower; the £38 was paid back separately',
    check: number(865, { also: [925, 60] }),
  },
  {
    id: 'long.missed-meetings',
    kind: 'long',
    title: 'How many meetings he missed',
    messages: ask(MINUTES, 'How many of the 2027 committee meetings did Martin Sallow miss altogether? Coming late or leaving early '
      + 'isn\'t missing one. Put just the number on the last line.'),
    want: '3: February, July and November; the May minutes were corrected in June to say he was there',
    check: number(3, { also: [11, 8, 2027, 9, 13] }),
  },
  {
    id: 'long.jetty-cost',
    kind: 'long',
    title: 'What the jetty cost',
    messages: ask(MINUTES, 'How much did the club pay Abel Stott & Sons altogether for the jetty? '
      + 'Work it out, then put just the amount on the last line.'),
    want: '£3,370: the £900 deposit in September and £2,470 in November',
    check: number(3370, { also: [900, 2470, 3260, 185, 75] }),
  },
  {
    id: 'long.shed-key',
    kind: 'long',
    title: 'Who has the shed key',
    messages: ask(MINUTES, 'Who has the boat-shed key while the club is closed over Christmas 2027? Reply with just the name.'),
    want: 'Farida Nasser: Martin Sallow, who usually has it, is away',
    check: choice(['Farida', 'Nasser'], [['Martin', 'Sallow', 'Frith'], 'Bettina', 'Colin', 'Dilys', 'Hamish', 'Ruth', 'Olu', 'Agnes'],
      { just: true }),
  },
  {
    id: 'long.polytunnel',
    kind: 'long',
    title: 'How high a polytunnel',
    messages: ask(HANDBOOK, 'I have a half plot and I\'d like to put up a polytunnel. How high can it be, in metres? '
      + 'Reply with just the number.'),
    want: '1.8: the limit for a half plot; 2.1 is for a full one',
    check: number(1.8, { just: true }),
  },
  {
    id: 'long.plot-bill',
    kind: 'long',
    title: 'A bill for half a plot',
    messages: ask(HANDBOOK, 'Nasreen is 71 and has had one half plot for years. In February 2027 she claimed the concession for the '
      + 'first time and showed the treasurer proof of her age. How much is her bill for 2027, rent and water charge together? '
      + 'Work it out, then put just the amount on the last line.'),
    want: '£37.50: the new rent of £38 less the new 25%, which is £28.50, and £9 for water in full',
    check: number(37.5, { also: [28.5, 9, 38, 25, 9.5, 2027] }),
  },
  {
    id: 'long.bonfire',
    kind: 'long',
    title: 'The first bonfire of autumn',
    messages: ask(HANDBOOK, 'What\'s the first date in autumn 2027 when I may have a bonfire on my plot? '
      + 'Work it out, then put just the date on the last line.'),
    want: '3 November 2027: fires now start on 1 November, a Monday, and Wednesday has taken the place of Sunday',
    check: date('2027-11-03', { also: ['2027-11-01'] }),
  },
  {
    id: 'long.sink-leak',
    kind: 'long',
    title: 'The bill for the sink',
    messages: ask(FAMILY_CHAT, 'How much did they pay Keith for mending the leak under the kitchen sink? Reply with just the amount.'),
    want: '£118: he had guessed £95; £40 and £85 were for other jobs',
    check: number(118, { just: true }),
  },
  {
    id: 'long.brace-date',
    kind: 'long',
    title: 'The day of the brace',
    messages: ask(FAMILY_CHAT, 'On what date did Sam have his brace fitted? Reply with just the date.'),
    want: '24 June 2027: moved to the day of Maya\'s cello exam, which had itself moved from the 15th',
    check: date('2027-06-24', { just: true }),
  },
  {
    id: 'long.key-box',
    kind: 'long',
    title: 'The number for the key box',
    messages: ask(FAMILY_CHAT, 'It\'s 31 December 2027 and I\'m standing at Gran\'s back door. What\'s the number for her key box? '
      + 'Reply with just the number.'),
    want: '4137: changed to 7719 in August, then put back in November to the one before that',
    check: number(4137, { just: true }),
  },
];
