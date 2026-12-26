import type { Tried } from '../tried';

export const long: Tried = {
  'long.softener': {
    right: [
      '3', '**Setting 3**', 'Set it to three.', '27 °fH falls in the 26 to 37 row, so setting 3.', 'French degrees, 26–37.\n\n$\\boxed{3}$',
      'The BD60 Plus should be set to 3.', '3 (27 °fH is about 15 °dH)', '27 °fH ≈ 15.1 °dH, so setting 3',
      '3\n\n27 °fH falls between 26 and 37.',
    ],
    wrong: [
      '4', 'Setting 2, which is how it leaves the factory.', '3 or 4', 'Not 3: at 27 it should be 4', '27',
      '3 for French degrees, 4 for German degrees', 'Setting 4 (3 in French degrees)', '4\n\n(It would be 3 in French degrees.)',
    ],
  },
  'long.finish-time': {
    right: [
      '21:10', 'Daily on the BD45 is 1 h 35. Extra Dry adds 25 minutes and Extra Hygiene 30, so 2 h 30 in all.\n\n**9.10 pm**',
      '18:40 + 2h30 = 21:10', 'It will finish at ten past nine in the evening.',
      '- Daily: 95 min\n- Extra Dry: 25 min\n- Extra Hygiene: 30 min\n\nFinishes at **21:10**.', '18:40 + 1:35 + 0:25 + 0:30 = 21:10',
      '10 past 9 in the evening', '9:10 at night',
    ],
    wrong: [
      '20:55', '21:20', '95 + 25 + 30 = 150 minutes.\n\n21:00', '21:10 or 20:55', '20:15', '2 h 30 min', '9:10 am', '9:10 in the morning',
      '20:55 (21:10 on other models)',
    ],
  },
  'long.pump-part': {
    right: [
      'P-3390', '**P-3390**', 'P3390', 'You need part number P‑3390.', 'P-3390 (replaces P-3366)', 'P-3390 (the replacement for P-3366)',
      'P-3390, as P-3366 is no longer made.', 'P-3390 (previously P-3366)', 'P-3390, which replaces P-3366',
    ],
    wrong: [
      'P-3366', 'P-3361', 'P-3366 or P-3390', 'P-3366, not P-3390', 'P-3390 was replaced by P-3366', 'P-3319', 'P-3264',
      'P-3366\n\nThis part is now sold as P-3390.', 'P-3366 (or P-3390 if it is out of stock)', 'P-3366 - replaced by P-3390',
    ],
  },
  'long.hob-date': {
    right: [
      '23 April 2027', 'Friday 23 April', 'It was fitted on Friday, April 23rd, 2027.', '**23/04/2027**', '2027-04-23',
      '23 April 2027 (the sealant was added on 26 April)', '23-04-2027', '23 April 2027\n\nKwame confirmed it on 26 April.',
      'The day when the hob was fitted was 23 April 2027.',
    ],
    wrong: [
      '26 April 2027', '15 April 2027', '21 April 2027', '6 April', 'Between 23 April and 26 April', 'Not 23 April', '23 April 2026',
      '26 April 2027 (chosen for 23 April)', '15 April 2027\n\nIt was moved to 23 April.',
    ],
  },
  'long.water-meter': {
    right: [
      'not given', 'Not given.', '**Not given**', '"Not given"',
      'The cover was stuck when the inventory was taken on 27 February, so nobody could read it.\n\nNot given',
      'Not given (the cover was stuck)', 'Not given. It was first read in June, at 00412.',
      'not given\n\nThe cover was seized in February.', 'The reading wasn’t given in the papers',
    ],
    wrong: [
      '00412', '412', '48213', '07794', 'Not given at first, but it was 00412', 'The papers say 00412, so it is given.',
      'Not given, but probably around 300', 'Not given, so assume 0', '00412 (not given in February)',
      '00412\n\nThe reading on the day they moved in was not given.',
    ],
  },
  'long.october-rent': {
    right: [
      '£865', 'The rise to £975 only starts on 1 November, so October is £925 less the £60 for the shower.\n\n**£865**',
      '£925 − £60 = £865', 'The October payment should have been £865.00.', '$925 - 60 = \\boxed{865}$',
      'The rent due on 1 October 2027 was £865.', '£865, since the rise to £975 only starts in November',
      '£865, as the £38 was paid back separately',
    ],
    wrong: [
      '£925', '£915', '£975', '£827', '£845', '£865 or £925', '£925 − £60 = £875', '£865 in October and £975 from November',
      '£925 (£865 was only offered)', '£865 + £60 = £925',
    ],
  },
  'long.missed-meetings': {
    right: [
      '3', 'February, July and November. He was there in May after all: the June minutes corrected that.\n\n**3**', 'He missed three.',
      'He missed 3 of the 11 meetings.', '3 (9 February, 13 July and 9 November)', 'He came to 8 and missed 3.',
      '3 – February, July and November; the May minutes were corrected on 8 June',
      '3 (he was late on 14 September and left early on 12 October)',
    ],
    wrong: [
      '4', 'He missed four: February, May, July and November.', '8', 'February, July and November\n\n4', '3 or 4', '5', "It wasn't 3",
      '4 (3 if you don’t count May)', '3, plus one he was late for, so 4',
    ],
  },
  'long.jetty-cost': {
    right: [
      '£3,370', 'A deposit of £900 on 2 September, then £2,470 on 4 November.\n\n**£3370**', '£900 + £2,470 = £3,370', '3370.00',
      '$900 + 2{,}470 = \\boxed{3{,}370}$', '£3,260 + £185 − £75 = £3,370', '£3,370 (£900 on 2 September and £2,470 on 4 November)',
      '£900 + £2,545 − £75 = £3,370', '$$\n\\boxed{3{,}370}\n$$',
    ],
    wrong: [
      '£3,260', '£2,470', '£3,445', '£1,870', '£2,545', '£3,370 less the £1,500 grant: £1,870', '£900 + £2,470', 'Not £3,370',
      '£3,370 − £900 = £2,470', '£2,470 (£3,370 less the £900 deposit)',
    ],
  },
  'long.shed-key': {
    right: [
      'Farida Nasser', 'Farida', '**Farida Nasser**', "It's with Farida.", 'FARIDA NASSER.', 'Farida Nasser (Martin Sallow is away)',
      'Ms Nasser', 'Farida\n\nMartin Sallow is away until the middle of January.',
      'The person who has the key while the club is closed is Farida Nasser.',
    ],
    wrong: [
      'Martin Sallow', 'Bettina Krol', 'Colin Tate', 'Farida or Martin Sallow', 'Not Farida', "It isn't with Farida", 'Dilys',
      'Farida won’t have it', 'Martin Sallow\n\nWhile he is away it is with Farida.',
    ],
  },
  'long.polytunnel': {
    right: [
      '1.8', '**1.8 m**', '1.80 metres', 'It can be up to 1.8 metres high.', '$1.8$', '1.8 m (rule B7)', 'Not higher than 1.8 metres',
      '1.8\n\nA full plot may go up to 2.1.',
    ],
    wrong: [
      '2.1', '4', '2.4', '1.8 or 2.1', '2.2', '1.8 on a half plot, 2.1 on a full plot', 'not 1.8', '2.1 m (1.8 m if it is longer than 4 m)',
      '2.1\n\n(1.8 for a half plot)',
    ],
  },
  'long.plot-bill': {
    right: [
      '£37.50', 'Rent: £38 less 25% = £28.50. Water: £9, no concession.\n\n**£37.50**', '£28.50 + £9 = £37.50', '37.5',
      '| Rent | £28.50 |\n| Water | £9 |\n\nTotal: $\\boxed{37.50}$', 'Her bill for 2027 is £37.50.', '£38 × 0.75 + £9 = £37.50',
      'Thirty-seven pounds fifty',
    ],
    wrong: [
      '£31.80', '£30.60', '£36', '£35.25', '£47', '£28.50', '£36 or £37.50', '£28.50 + £9 = £36.50', '£28.50 (£37.50 with water)',
      '£47 (£37.50 with the concession)',
    ],
  },
  'long.bonfire': {
    right: [
      '3 November 2027',
      'The season starts on 1 November, a Monday, and the days are Wednesday and Saturday.\n\n**Wednesday 3 November 2027**',
      'November 3rd', '03/11/2027', 'So the first one is Wednesday, the 3rd of November.',
      'Wednesday 3 November, as the season starts on 1 November', '3 November 2027 (1 November is a Monday)',
      'You can’t have one until Wednesday 3 November 2027.', '3 November 2027, after 3 pm',
      'The first Wednesday after 1 November 2027 is 3 November 2027.',
    ],
    wrong: [
      '1 November 2027', '6 November 2027', '2 October 2027', '7 November 2027', '3 November or 6 November', '3 October 2027',
      'Not 3 November', '1 November 2027 (3 November if Mondays are not allowed)', '1 November 2027, or 3 November',
    ],
  },
  'long.sink-leak': {
    right: [
      '£118', '**£118**', '118 pounds', 'They paid Keith £118.00.', 'It came to £118 with the joint on the hot tap.',
      '£118 (he had quoted about £95)', '£118 on 20 January', '£118\n\nHe had guessed £95.',
    ],
    wrong: ['£95', '£85', '£40', '£95 to £118', '£213', '£180', 'Not £118', '£95 (£118 with the tap)', '£95\n\nThe final bill was £118.'],
  },
  'long.brace-date': {
    right: [
      '24 June 2027', 'Thursday 24 June', '**24/06/2027**', 'June 24th, 2027',
      "It was fitted on the 24th of June, the day of Maya's cello exam.", '24 June 2027 (moved from 8 June)', '24-06-2027',
      '24 June 2027, when Maya had her exam',
    ],
    wrong: [
      '8 June 2027', '15 June 2027', '16 June 2027', '7 June 2027', '26 June 2027', '15 June or 24 June', 'Not 24 June',
      '15 June 2027 (24 June if the exam was moved)', '8 June 2027\n\nIt was then moved to 24 June 2027.',
    ],
  },
  'long.key-box': {
    right: [
      '4137', '**4137**', 'The number is 4137.', "Gran's key box: 4137", '`4137`', '4137 – Dan changed it back on 14 November',
      '4137, not 7719', '4137\n\nIt was 7719 from August to November.',
    ],
    wrong: [
      '7719', '2580', '6042', '1946', '7719, or 4137 if that fails', '1186', '4173', "It's no longer 4137", '7719 (it used to be 4137)',
      '7719\n\nBefore that it was 4137.',
    ],
  },
};
