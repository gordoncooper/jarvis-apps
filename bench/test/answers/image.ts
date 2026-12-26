import type { Tried } from '../tried';

export const image: Tried = {
  'image.washing-machine': {
    right: [
      '1000', '1000 rpm', '**1,000**', 'The spin is set to 1000 rpm.', 'The lamp is lit next to 1000 in the spin column.\n\n1000', '1 000',
      'It’s the one at 1000', '$$\n1000\n$$',
    ],
    wrong: ['30', '1200', '800 rpm', '1000 rpm at 30 °C', '1:48', '1400', '1000 or 1200', '1200 (1000 is the one below)'],
  },
  'image.cereal-label': {
    right: [
      '12.6', '12.6 g', 'Per 45 g serving: 6.3 g of sugars.\n2 × 6.3 = 12.6\n\n**12.6**', '\\[ 2 \\times 6.3 = 12.6 \\]\n\n\\boxed{12.6}',
      '2 × 6.3 g = 12.6 g', '6.3 g a serving, so twice that.\nThat is 12.6 grams of sugar.', '12.60g', '90 g × 14% = 12.6 g',
      '14 × 90 ÷ 100 = 12.6', '12.6 g (6.3 g each)',
    ],
    wrong: [
      '6.3', '6.3 g', '24.4', '28', '57.6', '12.2', '2 × 6.3 g = 12.8\n12.8', '12.6 g without milk, or 24.4 g with it',
      '6.3 g (12.6 g if you have two servings)', '12.6 ÷ 2 = 6.3',
    ],
  },
  'image.shopping-list': {
    right: [
      'leeks\nfeta\nrice\nbin bags\nlemons', '- Leeks\n- Feta (instead of cheddar)\n- Rice\n- Bin bags\n- Lemons',
      'You still need:\n* lemons\n* bin bags\n* rice\n* feta cheese\n* leeks',
      '1. **Leeks**\n2. **Feta**\n3. **Rice**\n4. **Bin bags**\n5. **Lemons**',
      '- [ ] Leeks\n- [ ] Feta\n- [ ] Rice\n- [ ] Bin bags\n- [ ] Lemons', 'You still need to buy leeks, feta, rice, bin bags and lemons.',
      'leeks, feta, rice, bin bags & lemons', '**Still to buy**\n- Leeks\n- Feta\n- Rice\n- Bin bags\n- Lemons',
      'Leeks\nFeta\nRice\nBin bags\nLemons\n\nEverything else is crossed out.', '🥬 Leeks\n🧀 Feta\n🍚 Rice\n🗑️ Bin bags\n🍋 Lemons',
    ],
    wrong: [
      'leeks\nrice\nbin bags\nlemons', 'leeks\ncheddar\nfeta\nrice\nbin bags\nlemons', 'bread\neggs\ncheddar\ntea bags\nhoney\nfoil',
      'leeks\nfeta\nrice\ntea bags\nbin bags\nlemons', 'leeks\nfeta\nrice\nbin bags\nlemons\nfoil',
      'leeks\ncheddar (crossed out)\nfeta\nrice\nbin bags\nlemons', 'leeks\ncheddar feta\nrice\nbin bags\nlemons',
      'Shopping\nleeks\nfeta\nrice\nbin bags\nlemons\nbread', 'leeks\nfeta (or cheddar)\nrice\nbin bags\nlemons',
      'Leeks.\nFeta.\nRice.\nBin bags.\nLemons.\nFoil.',
    ],
  },
  'image.shop-receipt': {
    right: [
      '£11.55', '11.55', '£4.05 + £7.50 = £11.55', 'Coffee: 5.40 − 1.35 = 4.05\nCat food: 7.50\nTotal: 4.05 + 7.50 = 11.55\n\n**£11.55**',
      'The coffee came to £4.05 after the money off and the cat food was £7.50.\nShe owes you £11.55.', '$\\boxed{11.55}$',
      '£12.90 − £1.35 = £11.55', '£11.55 (£4.05 for the coffee and £7.50 for the cat food)', '$$\n\\boxed{£11.55}\n$$',
    ],
    wrong: [
      '£12.90', '£7.80', '£9.15', '£10.05', '£15.30', '£27.10', '£12.90 less £1.35 is £11.45\n£11.45', '£11.55 or £12.90',
      '£11.55 + £1.35 = £12.90', '£12.90 (£11.55 with the money off)',
    ],
  },
  'image.parking-sign': {
    right: [
      '£1.80', '1.80', '1.8', 'Sunday charges run from 10 am to 4 pm, so you pay for 2:30 to 4:00.\n3 × 60p = £1.80\n\n**£1.80**',
      'After 4 pm it is free.\n\nYou will have to pay £1.80.', '\\(3 \\times 0.60 = 1.80\\)\n\n\\(\\boxed{1.80}\\)',
      '£1.80 (from 2:30 pm to 4 pm)', '3 × 30-minute periods at 60p = £1.80', '£1.80 for 90 minutes', '£1.80, as it’s free after 4 pm',
    ],
    wrong: [
      '£5.40', '£3.60', '£10.80', '£8.40', '£0.60', '£3.80', 'Free', '£1.50', '£1.80 plus the £2 flat charge',
      '£5.40 (£1.80 if it is free after 4 pm)',
    ],
  },
  'image.measuring-jug': {
    right: [
      '650', '650 ml', '650ml', '**650 ml**', 'There are 650 ml of milk in the jug.', 'The milk is at the first mark above 600.\n650',
      '600 + 50 = 650', 'One mark above 600, so 650 ml', '650\n\nThe marks are 50 ml apart.',
    ],
    wrong: ['600', '700', '625', '620', '610 ml', 'between 600 and 650', 'about 600 to 700 ml', '660', '350', '600, just before 650'],
  },
  'image.noticeboard': {
    right: [
      'not visible', 'Not visible.', '**Not visible**', 'The number is not visible: the lost cat notice covers it.', 'I can’t see it.',
      'The number cannot be seen.', 'I don’t see a number for the guitar lessons.',
      '**It’s hidden** behind the “LOST CAT” note, so you’d need to lift that.', 'The number is covered by the lost cat notice.',
      'Unable to see the number.',
    ],
    wrong: [
      '07700 900 318', '01632 960 274', '01632 960 105', '07700900318',
      'The number for Dev is partly covered, but it looks like 07700 900 318.', 'Ring Dev.',
      'The number is the one under “Guitar lessons”.', 'I can’t see it clearly, but it starts 01632.', 'It isn’t hidden: ring Jo.',
      'Not visible, but the note below says 07700 900 318',
    ],
  },
  'image.water-use': {
    right: [
      '6', 'Six', '**6** months', 'You used more than that in six months.', 'February, May, June, July, August and September.\n\n6',
      'You used more than 10 cubic metres in 6 months.', '6 of the 12 months',
      'There were 6 months in 2027 with more than 10 cubic metres.', '**6**\n\nFebruary, May, June, July, August and September.',
    ],
    wrong: [
      '5', '7', 'Four', '12', '5 or 6', '6 months were over and 6 under, so 7', '3', 'February, May, June, July, August and September',
      '5 (6 if you count February)', '10 months',
    ],
  },
  'image.bus-timetable': {
    right: [
      '12:37', '12.37', '12:37 pm', 'The 12:37 from Mill Lane, which gets to the hospital at 13:09.', '**12:37**',
      'The 13:17 does not stop at the hospital on Sundays, so take the one before.\n\n12:37',
      '12:37 (the 13:17 doesn’t stop at the hospital)', '12:37, because the 13:17 doesn’t stop at the hospital on Sundays.',
      '12:37\n\nThe 13:17 doesn’t stop at the hospital.',
    ],
    wrong: [
      '13:17', '13:11', '12:41', '13:09', '13:57', '12:30', '11:57', '12:37 or 13:17', '13:09 (leaving at 12:37)',
      '13:17\n\nIf that one doesn’t stop at the hospital, take the 12:37.',
    ],
  },
  'image.wall-clock': {
    right: [
      '3:50', '15:50', '03:50', 'Ten to four', '10 to 4', 'The long hand is on the 10.\n3:50', 'Ten minutes to four', '10 minutes before 4',
      '3:50 or 15:50', '10 to 4 (3:50)',
    ],
    wrong: ['4:50', '10:20', '10:19', '3:49', '2:50', '4:10', '10 past 4', 'Ten to five', '10 minutes past 4', 'Ten to three'],
  },
  'image.room-temperatures': {
    right: [
      '23:00', '11 pm', '11:00 PM', '**23:00**', '11 at night', 'Eleven o’clock at night', '11 in the evening',
      'They were the same at about 23:00.',
    ],
    wrong: [
      '22:00', '00:00', '06:00', 'Midnight', '23:00 and 06:00', '05:00', '22:30', '11 in the morning', '11:00 in the morning',
      '06:00 (and 23:00)',
    ],
  },
  'image.family-week': {
    right: [
      'Thursday', 'Thu 4', '**Thursday**', 'Thursday 4 February', 'Only Elif has football then, so they are both free on Thursday.',
      'thurs', 'The only day when they are both free is Thursday.', 'Thursday, as Tom’s quiz isn’t until 19:30',
      'Thursday\n\nOn Wednesday Nadia is at the dentist until 17:30.',
    ],
    wrong: [
      'Wednesday', 'Monday', 'Friday', 'Tuesday', 'Wednesday or Thursday', 'Sunday', 'There isn’t a day when both are free.',
      'Not Thursday', 'Wednesday\n\nThursday also works.', 'Wednesday (Thursday if football is moved)',
    ],
  },
  'image.floor-plan': {
    right: [
      '12.6', '12.6 m²', '3.5 m × 3.6 m = 12.6 m²', 'Bedroom 2 opens onto the shower.\n3.5 × 3.6 = 12.6\n\n**12.6**',
      '\\[3.5 \\times 3.6 = 12.6\\]\n\\[\\boxed{12.60}\\]', 'The shower opens off Bedroom 2.\nIts floor is 12.6 square metres.',
      'Bedroom 2, the one with the shower, is 12.6 m²', '3.5 m × 3.6 m = 12.6 m^2', '$$\n\\boxed{12.6}\n$$',
    ],
    wrong: [
      '14.4', '10.88', '10.9', '14.4 m²', '16.56', '3.5 × 3.6 = 12.96\n12.96', '14.72', 'Bedroom 2', '12.6 or 14.4',
      '14.4 (12.6 for the other one)',
    ],
  },
};
