import type { Tried } from '../tried';

export const sums: Tried = {
  'sums.scone-flour': {
    right: [
      '4', '60 ÷ 8 = 7.5, so 8 batches.\n8 × 325 g = 2,600 g. Less 1,000 g at home: 1,600 g.\n1,600 ÷ 500 = 3.2\n\n**4**',
      'You need to buy four bags.', 'So we round up:\n\n$$\\boxed{4}$$', '**Answer:** 4 bags of 500 g', '3.2, so round up to 4',
      '1,600 ÷ 500 = 3.2, so 4 bags', 'You need to buy 4 500 g bags.', '4 bags to make 8 batches', '$$\n\\boxed{4}\n$$',
    ],
    wrong: [
      '3', '6', '8 batches need 2,600 g, so 1,600 g more.\n3.2', 'You need 1,600 g, so 3 or 4 bags.', 'Not 4.', '4 batches, so 3 bags',
      '3.2, so 3 bags', '3.2 rounded down to 3',
    ],
  },
  'sums.leaving-dinner': {
    right: [
      '£23.33', 'Food: £97.50 / 5 = £19.50\nDrinks: £43.20 / 4 = £10.80\nWith service: £33.33\n\n£33.33 − £10 = **£23.33**',
      'Kwame still owes you £23.33.', '\\[\\boxed{£23.33}\\]', '23.33 pounds', '£33.33 less the £10 note = £23.33',
      '(£19.50 + £10.80) × 1.10 − £10 = £23.33', '$$\n\\boxed{\\text{£}23.33}\n$$', '£23 and 33p',
    ],
    wrong: [
      '£33.33', '£20.95', '£29.05', '£23.63', '£20.30', 'He owes £33.33, or £23.33 after the £10.', 'It is not £23.33.',
      '£23.33 + £10 = £33.33', '£33.33 (£23.33 if you count the £10 note)',
    ],
  },
  'sums.saturday-train': {
    right: [
      '09:12', 'The 09:42 gets in at 10:16, only 4 minutes before the 10:20.\nSo take the 09:12.\n\n**9:12 am**',
      'Take the 9.12, which connects with the 10:20.', 'Answer: 09.12',
      'You need to leave Thornby on the 09:12 to be at Castle Bay by 12:15.', 'The 09:12, as the 09:42 leaves only 4 minutes to change.',
      '09:12 → 09:46, 10:20 → 11:08',
    ],
    wrong: [
      '09:42', '10:12', '10:42', '09:12 or 09:42', '10:20', '9:12 pm', 'Not the 09:12', '10:20 from Millgate (09:12 from Thornby)',
      '9:12 in the evening',
    ],
  },
  'sums.storage-notice': {
    right: [
      '3 September 2027',
      '60 days before 4 November is Sunday 5 September. That would count as Monday, which is too late.\n\n**Friday, 3 September 2027**',
      'The latest you can send it is Friday the 3rd of September.', '03/09/2027', 'September 3, 2027',
      '3 September 2027, for a last day of 4 November 2027', 'Send it by Friday 3 September, as 5 September is a Sunday.', '03-09-2027',
      '3-Sep-2027', 'You can’t send it later than 3 September 2027.',
    ],
    wrong: [
      '5 September 2027', '4 September 2027', '6 September 2027', 'Friday 3 September or Sunday 5 September', '3 October 2027',
      'Not 3 September 2027', '5 September 2027; if weekends matter, 3 September',
      '5 September 2027 (or Friday 3 September as it is a weekend)',
    ],
  },
  'sums.dog-rota': {
    right: [
      'Tuesday and Friday', 'Mon Noor, Tue you, Wed Idris, Thu Noor, Fri you, Sat Idris, Sun Viktor.\n\n**Tuesday, Friday**',
      'Yours are Friday and Tuesday.', 'Tues & Fri', 'Your evenings: **Tuesday** and **Friday**.', '_Tuesday and Friday_',
      'Tuesday and Friday (Idris has Wednesday and Saturday)', 'The evenings when you walk him are Tuesday and Friday.',
    ],
    wrong: [
      'Wednesday and Saturday', 'Tuesday', 'Tuesday or Friday', 'Tuesday, Wednesday and Friday', 'Monday and Thursday',
      'Not Tuesday and Friday', 'Tuesday (or Friday)', 'Wednesday and Saturday (Idris has Tuesday and Friday)',
    ],
  },
  'sums.bedroom-paint': {
    right: [
      '4', 'Walls: (4.2 + 4.2 + 3.1) × 2.4 = 27.6 m²\nLess 1.6 and 1.8: 24.2 m²\nTwo coats: 48.4 m²\n48.4 ÷ 13 = 3.72\n\n**4 tins**',
      'You need four 1 litre tins.', '$\\boxed{4}$', '3.72, so 4 tins', '48.4 ÷ 13 = 3.72 → 4', 'You need 4 tins of paint for two coats.',
      '4 1-litre tins',
    ],
    wrong: ['5', '2', '3', '3.72', '4 or 5 tins', '3.72, so 5 to be safe', '48.4 ÷ 13 = 3.72 → 3'],
  },
  'sums.plant-feed': {
    right: [
      '6', '9,000 ÷ 150 = 60 ml a can; 30 ml for seedlings.\n60 + 60 + 30 = 150 ml a week.\n1,000 ÷ 150 = 6.67\n\n**6**',
      'It will last six full weeks.', '6 weeks', 'The 1 litre bottle will last 6 full weeks.', '6.67, so 6 full weeks', '6⅔, so 6',
      '6.67 rounded down to 6', 'The bottle will last 6 full weeks, with 100 ml left over.',
    ],
    wrong: ['5', '7', '8', '6.67', '6 to 7 weeks', '6.67, rounded up to 7', '1,000 ÷ 150 = 6.67'],
  },
  'sums.boiler-loan': {
    right: [
      '5 April 2028',
      'By November I will have paid £830, leaving £370.\nDecember £285, January £200, February £115, March £30.\n\n**5 April 2028**',
      'The last payment is on the 5th of April 2028.', '2028-04-05', '05/04/2028', '05-04-2028', '5<sup>th</sup> April 2028',
      '$$\n\\boxed{\\text{5 April 2028}}\n$$',
    ],
    wrong: [
      '5 March 2028', '5 June 2028', '5 May 2028', '5 April 2027', '£30', '5 March or 5 April 2028',
      '5 March 2028 (5 April 2028 if you miss August)', '5 March 2028, with £30 left for 5 April',
    ],
  },
  'sums.loo-roll': {
    right: [
      '27.5', '9 rolls: £4.95 for 1,800 sheets.\n24 rolls: £12.48 for 4,320 sheets, about 28.9p per 100.\nThe 9 rolls win.\n\n**27.5p**',
      'The 9 roll pack, at 27.5p per 100 sheets.', '27½p', '27.50 pence', '£4.95 ÷ 18 = 27.5p', '27.5p for the 9-roll one',
      '27.5p (the 24-roll pack is 28.9p)', 'Twenty-seven and a half pence',
    ],
    wrong: [
      '28.9', '28.89p', '52p', '55', '27.5p against 28.9p', '31.2p', '0.275', '27.5p for the 9 rolls, but 28.9p after the voucher',
      '28.9p (27.5p for the 9 rolls)',
    ],
  },
  'sums.recital-order': {
    right: [
      'Reuben, Mei, Jonah, Asha, Tilly, Callum',
      'First half: Reuben, Mei, Jonah. Second half: the rest.\n\n**Reuben, Mei, Jonah, Asha, Tilly, Callum.**',
      '1. Reuben, 2. Mei, 3. Jonah, 4. Asha, 5. Tilly, 6. Callum', 'Reuben → Mei → Jonah → Asha → Tilly → Callum',
      'The order is reuben, mei, jonah, (interval) asha, tilly and callum',
      'Reuben, Mei, Jonah, Asha, Tilly, Callum, with the interval after Jonah.', '_Reuben, Mei, Jonah, Asha, Tilly, Callum_',
    ],
    wrong: [
      'Callum, Tilly, Asha, Jonah, Reuben, Mei', 'Reuben, Mei, Jonah, Callum, Tilly, Asha', 'Callum, Tilly, Asha, Jonah, Mei, Reuben',
      'Reuben, Mei, Jonah, Asha, Tilly', 'Reuben, Mei, Jonah, Asha, Tilly, Callum or Reuben, Mei, Jonah, Tilly, Asha, Callum',
      'Not Reuben, Mei, Jonah, Asha, Tilly, Callum',
    ],
  },
  'sums.table-errand': {
    right: [
      'Saturday 11:00',
      'Tuesday: workshop shut. Thursday: you would arrive at 15:15, after it closes.\nSaturday: load 10:00 to 10:20, then 40 minutes.\n\n**Saturday at 11 am**',
      'The earliest is 11:00 on Saturday.', 'Sat, 11.00', 'Saturday 11:00, not Thursday 15:15', 'Saturday at 11 in the morning',
      'Saturday at eleven o’clock', 'Saturday 11 am, an hour before it closes at 12:00.', 'Saturday at 11:00, as it is shut on Tuesday',
      'Saturday 10:20 + 40 minutes = 11:00',
    ],
    wrong: [
      'Thursday 15:15', 'Saturday 10:15', 'Tuesday 15:15', 'Saturday 10:35', '11:00', 'Saturday 11:00 or Thursday 15:15',
      'Not Saturday at 11:00', 'Saturday 9:55 (11:00 if the saleroom opens at 10)', 'Thursday at 15:15 (Saturday 11:00 if you miss it)',
    ],
  },
  'sums.coast-fuel': {
    right: [
      '£43.48',
      'I need 40 + 5 − 14 = 31 litres, but only 26 fit now.\n26 × £1.38 = £35.88\n5 × £1.52 = £7.60\n\n£35.88 + £7.60 = **£43.48**',
      'The least you can spend is £43.48.', '$\\boxed{\\text{£}43.48}$', '26 × £1.38 + 5 × £1.52 = £43.48',
      '£43.48 (26 litres here and 5 at your sister’s)', 'The least you can spend is £43.48 for 31 litres.',
    ],
    wrong: [
      '£42.78', '£35.88', '£47.12', '£43.48 or £42.78', '£35.88 + £7.60', '31 litres', '£43.48 − £7.60 = £35.88',
      '£35.88 (£43.48 with the £7.60 at your sister’s)',
    ],
  },
  'sums.family-call': {
    right: [
      '19:30', 'My brother is now 3 hours behind, so his 08:00 is 11:00 for you.\n11:00 + 8:30 = 19:30\n\n**7:30 pm**',
      'Half past seven in the evening, or rather: 7.30pm', '19.30', "19:30 on your daughter's clock (11:00 on yours)",
      '11:00 + 8:30 = 19:30', '19:30 (it would end at 20:30, before 22:00)', '7.30 in the evening',
      'You can’t start before 19:30 her time.',
    ],
    wrong: [
      '20:30', '11:00', '21:30', '7:30 am', '19:30 or 20:30', '12:00', '7:30 in the morning', '20:30 (19:30 after the clocks change)',
      '11:00 (19:30 for your daughter)',
    ],
  },
  'sums.car-charging': {
    right: [
      '£2.10', 'From 22:00: 17.5 × 29p + 24.5 × 9p = £7.28\nFrom 00:30: 35 × 9p + 7 × 29p = £5.18\n\n£7.28 − £5.18 = **£2.10**',
      'It will cost £2.10 less.', '£2.1', '\\(\\boxed{2.10}\\)', '£7.28 - £5.18 = £2.10', '£2.10 cheaper if it starts at 00:30',
      'It’ll cost £2.10 less for the 42 units.', 'Two pounds ten',
    ],
    wrong: ['£3.50', '£5.18', '£7.28', '£8.40', '£7.28 − £5.18', 'Not £2.10', '£7.28 − £2.10 = £5.18', '£5.18 (that is £2.10 less)'],
  },
  'sums.gate-fobs': {
    right: [
      '3', 'Flat 14 has no fob, so no space, so the trust does not own it.\n\n**3**', 'Statement 3',
      '3. Flat 14 is not owned by the housing trust.', 'Number three.', 'Statement 3 is the one that must be true.',
      '3 is the only one that must be true.', 'No.3', '$$\n\\boxed{3}\n$$',
    ],
    wrong: ['1', '2', '4', '3 and 4', '1 or 3', 'Not 3', 'Flat 14', 'Statement 2, not 3', '1 is the one that must be true'],
  },
  'sums.shared-birthday': {
    right: [
      '17', 'Five years ago: 7, 14 and 43. Today: 12, 19 and 48.\n12 + n + 19 + n = 48 + n, so n = 17\n\n**17**',
      'It will be seventeen years from today.', '17 years', '29 + 36 = 65, so 17 years',
      'In 17 years, when Rosa is 29, Dev is 36 and you are 65.', '48 − 31 = 17',
    ],
    wrong: ['22', '65', '12', '8.5', '17 or 18', '5', '17 + 31 = 48', 'In 22 years, when you are 70'],
  },
  'sums.two-loads': {
    right: [
      '15:25', 'Bedding washed after 50 + 95 = 145 minutes, dry after 255, beds made after 275.\n20:00 less 4 h 35 min.\n\n**3:25 pm**',
      'Start the first wash by 3.25pm.', 'The latest is 15:25, to be done by 20:00.', 'Twenty-five past three in the afternoon, so 15:25',
      '20:00 − 4:35 = 15:25', '20:00 − 4h35 = 15:25', '25 past 3', 'Not later than 15:25',
    ],
    wrong: ['15:45', '14:10', '15:10', '3:25 am', '15:25 or 15:45', '15:05', '20:00 − 4:20 = 15:40', '3:25 in the morning'],
  },
  'sums.minibus-dropouts': {
    right: [
      '£9.50', 'Left over: £216 − £27 − £171 = £18.\nEntry: 9 × £11.50 = £103.50.\n£85.50 ÷ 9\n\n**£9.50**',
      'Each of the nine still has to give you £9.50.', '9.5', '£9.50 each', '£85.50 ÷ 9 = £9.50', '£9.50 towards the £11.50 entry',
      'Nine pounds fifty',
    ],
    wrong: [
      '£11.50', '£12.50', '£30.50', '£85.50', '£9.50 or £11.50', '£9', 'Not £9.50', '£11.50 (£9.50 after the £2 left over)',
      '£9.50 × 9 = £85.50',
    ],
  },
};
