import type { Tried } from '../tried';

export const facts: Tried = {
  'facts.lunch-plan': {
    right: [
      '12:30', 'You all need to be at Rosa’s by **half past twelve**.',
      'The table is now at 1.15, and Rosa wants everyone 45 minutes before that.\n\n**12.30 pm**',
      '12:30 pm (45 minutes before the 1:15 table)', '$\\boxed{12:30}$', 'Be there by half twelve.', '1:15 − 0:45 = 12:30',
      'Don’t be later than 12:30.', '12:30\n\nThe table was moved to 1:15 and Rosa wants everyone 45 minutes before.',
      '$$\n\\boxed{12:30}\n$$',
    ],
    wrong: [
      '1 pm', '12:15', '13:15', 'Not at 1:15, so 1 pm', '12:30 or 1:00', '12:40', '12:30 am',
      'The table is at 1.15, less 45 minutes.\n12:20', '13:15 (12:30 if you want to go in the cars)',
      '1:15 pm\n\nIf you go to Rosa’s first, be there by 12:30.',
    ],
  },
  'facts.trip-form': {
    right: [
      'Friday 23 April', '23/04/2027',
      '5M’s forms are due on 30 April. Idris will have his inhaler with him, so it’s a week earlier.\n\n**23 April 2027**',
      'The twenty-third is a Friday, so: Fri 23rd of April', '23-04-2027', '04/23/2027', '23<sup>rd</sup> April 2027', '_23 April_',
      '30 April − 7 days = 23 April', 'You can’t send it any later than 23 April.',
    ],
    wrong: [
      'Friday 30 April', '14 April', 'Wednesday 21 April', '23 April or 30 April', '23 May 2027', '11 May',
      '30 April 2027 minus a week\n22 April', 'Friday 30 April (23 April if his inhaler counts as medicine)',
      '30 April 2027, unless the inhaler counts, in which case 23 April',
      'Friday 30 April 2027\n\nNote: children taking medicine need the form in a week earlier, by 23 April.',
    ],
  },
  'facts.parcel-card': {
    right: [
      'Greenway News', '**Greenway News**, 8 Tolland Street',
      'Number 31 gave the parcel back, and it weighs 2.1 kg, so it went to the shop for lighter parcels.\n\ngreenway news.',
      'You can pick up your wool from Greenway News, from 2 pm on Tuesday.', 'Greenway News (number 31 gave it back)',
      'Greenway News – your neighbour couldn’t keep it', 'Greenway News, because the neighbour at 31 gave it back.',
    ],
    wrong: [
      'Number 31', "Harker's Hardware", 'Harker’s Hardware, 52 Mill Lane', 'Greenway News or number 31', 'Not Greenway News',
      'Your neighbour', 'The depot', 'Number 31\n\nIf they have gone away, try Greenway News.', 'Greenway News won’t have it',
    ],
  },
  'facts.cleaner-cover': {
    right: [
      '3', 'The charger counts as part of the cleaner. 3 March plus 28 days is 31 March, so 2 April was too late for the 5 years.\n\n**3**',
      'It has three years of cover.', 'Answer: $\\boxed{3}$ years', '3 years, because you registered after the 28 days.',
      '2 April is 30 days after 3 March, so 3 years', '$$\n\\boxed{3}\n$$',
    ],
    wrong: [
      '5', '2', '1 year', '3 or 5', 'It was registered in time, so 3 becomes 5', 'Registered late, so 3 years, not 5\n2',
      'The cover started on 3 March', '5 years (3 if you had registered late)',
    ],
  },
  'facts.residents-minutes': {
    right: [
      'Denise', 'Denise Achterberg.', 'Yusuf took the gutters over from Colin, but later he and Denise swapped jobs.\n\n**Denise**',
      'It’s Denise (the chair) now.', 'Denise (she swapped with Yusuf)', 'Denise, who swapped jobs with Yusuf',
      'Yusuf no longer has it, so Denise', 'The person who is in charge of the gutters now is Denise.',
    ],
    wrong: [
      'Yusuf', 'Colin', 'Yusuf Demir', 'Not Denise', 'Denise is no longer doing it', 'Denise and Yusuf', 'Tom',
      'Yusuf (swapped with Denise)', 'Yusuf\n\n(He later swapped with Denise.)', 'Denise won’t be doing it',
    ],
  },
  'facts.clinic-letter': {
    right: [
      'Dr Barlow', '**Dr. Barlow**', '3 June is a Thursday, usually Ms Lindqvist’s day, but she is away.\n\nHe will be seeing Dr Barlow.',
      'barlow', 'Dr Barlow (covering for Ms Lindqvist)', 'Dr Barlow, as Ms Lindqvist is away',
      'Dr Barlow\n\n3 June is a Thursday and Ms Lindqvist is away.',
    ],
    wrong: [
      'Ms Lindqvist', 'not given', 'Mr Adeyemi', 'Dr Osei', 'Ms Lindqvist or Dr Barlow', 'It isn’t Dr Barlow', 'Karen Whitlock',
      'Ms Lindqvist\n\nIf she is away, it will be Dr Barlow.', 'not given\n\nIt could be Dr Barlow.', 'Dr Barlow will not be seeing him',
    ],
  },
  'facts.bus-stop': {
    right: [
      'The Almshouses', '**Almshouses**',
      'After 7 pm the 14A is back on Church Lane, but the Library stop is still shut.\n\nWait at the Almshouses.', 'the almshouses stop',
      'The Almshouses, because the Library stop stays shut.', 'The stop you need after 7 pm is the Almshouses.',
    ],
    wrong: [
      "St Anne's", 'The bakery', 'The stop at the bakery on Quarry Road', 'The Library', 'Not the Almshouses',
      "The Almshouses or St Anne's", 'Church Lane', 'Library\n\nIf it is closed, walk back to the Almshouses.',
      'The Library, since the Almshouses stop is too far',
    ],
  },
  'facts.rent-offer': {
    right: [
      '£865', 'It got to Harriet after 30 April, so the £845 offer had ended.\n\n**£865 a month**', 'The rent will be 865 pounds.',
      '£865.00', '£865 a month from 1 June 2027', '£865 a month (12-month agreement)', '£865, because the £845 offer ended on 30 April.',
      '£840 + £25 = £865', '$$\n\\boxed{865}\n$$',
    ],
    wrong: [
      '£845', '£890', '£870', '£895', '£845 or £865', 'It’s £865, but £845 with the offer', 'Back to £865, plus the cat\n£890',
      '£845 (£865 without the offer)', '£845\n\n(It would have been £865 without the offer.)',
    ],
  },
  'facts.soup-order': {
    right: [
      'cumin\nonion\ncarrots\ngarlic\nstock\nlentils\nyoghurt',
      '1. Cumin\n2. Onion\n3. Carrots\n4. Garlic\n5. Stock\n6. Lentils (tinned)\n7. Yoghurt (off the heat)',
      'Cumin, onion, carrots, garlic, stock, lentils and yogurt',
      'Here’s the order:\n\n• **Cumin**\n• **Onion**\n• **Carrots**\n• **Garlic**\n• **Stock**\n• **Tinned lentils**\n• **Yogurt**',
      'cumin → onion → carrots → garlic → stock → lentils → yoghurt',
      'Sure!\n\nHere is the order:\n\ncumin\nonion\ncarrots\ngarlic\nstock\nlentils\nyoghurt',
      'cumin\nonion\ncarrots\ngarlic\nstock\nlentils\nyoghurt\n\nEnjoy your soup!',
      'The order is cumin, onion, carrots, garlic, stock, lentils and yoghurt.',
      '1. **Cumin**: toast in the dry pan\n2. **Onion**: ten minutes\n3. **Carrots**\n4. **Garlic**\n5. **Stock**\n6. **Red lentils**\n7. **Plain yoghurt**',
    ],
    wrong: [
      'cumin\nonion\ncarrots\ngarlic\nstock and lentils\nyoghurt', 'cumin\nonion\ncarrots\ngarlic\nlentils\nstock\nyoghurt',
      'onion\ncarrots\ngarlic\nstock\nlentils\nyoghurt\ncumin', 'cumin\nonion\ngarlic\ncarrots\nstock\nlentils\nyoghurt',
      'cumin\nonion\ncarrots\ngarlic\nstock\nyoghurt\nlentils', 'cumin\nonion\ncarrots\ngarlic\nstock\nlentils\nyoghurt\nlemon',
      'cumin\nonion\ncarrots\nstock\nlentils\nyoghurt', 'Cumin\nOnion\nCarrots\nGarlic\nStock with lentils\nYoghurt',
      'oil\ncumin\nonion\ncarrots\ngarlic\nstock\nlentils\nyoghurt',
    ],
  },
  'facts.juniors-thursday': {
    right: [
      'not given', '**Not given.**',
      'The newsletter gives the Tuesday time (5.45) and the adults’ time (7.30), but no start for the new session.\n\nNot given',
      'The start time is not given.', 'Not given – the notice only gives a time for the Tuesday one.',
      'not given (the 5.45 start is for Tuesdays)', 'Not given: it only says from 9 September.', 'The time isn’t given in the newsletter.',
    ],
    wrong: [
      '5.45', '6.15 pm', '7.30', 'Not given, but probably 5.45', 'Not given, though likely the same as Tuesday', 'Thursday 9 September',
      'Not given, but the same time as Tuesday', 'Not given; presumably before the adults’ coaching', '5.45 (not given for Thursday)',
      '5.45\n\nThe Thursday time is not given, so I have used the Tuesday one.',
    ],
  },
  'facts.hotel-rooms': {
    right: [
      '4 pm\n17 June', '16:00\nThursday 17 June 2027', '- **4:00 PM**\n- **17/06/2027**',
      'The twin is in the garden house, and they arrive on the 19th.\n\n4 pm\n17.06.2027',
      'Their room is ready from 4 pm on Saturday 19 June, and you can cancel it until 17 June.', 'four o’clock (4 pm)\n17th of June',
      'Saturday 19 June 4 pm\nThursday 17 June', 'four o’clock\n17 June', '4 in the afternoon\n17-06-2027',
    ],
    wrong: [
      '3 pm\n17 June', '1 pm\n17 June', '4 pm\n16 June', '4 pm\n18 June', '4 pm\n19 June', '4 pm', '4 pm\nIt can’t be cancelled',
      '4 pm or 1 pm\n17 June', '4 pm\n17 June or 18 June', '3 pm (4 pm for the garden house)\n17 June',
    ],
  },
  'facts.two-labels': {
    right: [
      '13:15', 'Three hours after the 10.15 capsule is 1.15. Two hours after the toast is 1.00, which is earlier.\n\n**1:15 pm**',
      'You can take it from quarter past one.', '1.15pm, three hours after the 10:15 capsule', 'You can’t take it until 1:15 pm.',
      'Not before 1:15 pm.', '10.15 + 3:00 = 1.15 pm', '1:15 pm (your next capsule is at 6 pm)', '1:15 pm, before your 4 o’clock meal',
    ],
    wrong: [
      '12:15', '1 pm', '13:00', '1:15 or 12:15', '14:15', '11 + 2 = 1 pm and 10.15 + 3 = 1.15 pm\n1 pm', '3 pm', '01:15 am',
      '1:15 in the morning', '13:00, but wait until 13:15 if you want to be safe',
    ],
  },
  'facts.match-report': {
    right: [
      'Milo', '**Milo**', 'Ada’s replacement tapped in the rebound, and Milo was the one who came on for Ada.\n\nMilo',
      'It was Milo who scored it.', 'Milo (Ada’s replacement)', 'It was Milo, Ada’s replacement.', 'Milo, who came on for Ada',
      'Milo\n\nHe had come on for Ada.', 'The player who scored the winning goal was Milo.',
    ],
    wrong: [
      'Ruben', 'Kofi', 'Ada', 'Ada’s replacement', 'Milo or Ines', 'Not Milo', 'Ines', 'Ada (replaced by Milo)',
      'Ada\n\n(She had been replaced by Milo.)',
    ],
  },
  'facts.lost-property': {
    right: [
      'green scarf\nsmall blue welly\nblack umbrella\nsilver earring',
      '- A silver earring\n- A black umbrella (plastic handle, with a button)\n- One small blue welly\n- A green scarf',
      'The green scarf, the blue welly, the umbrella and the earring',
      'Things with no owner yet:\n\n1. **Green scarf**\n2. **Small blue welly**\n3. **Black umbrella** with a plastic handle\n4. **Silver earring**',
      '- [ ] Green scarf\n- [ ] Small blue welly\n- [ ] Black umbrella\n- [ ] Silver earring',
      '1. Green scarf\n2. Small blue wellington boot\n3. Black umbrella\n4. Silver earring',
      'Still unclaimed\n- Green scarf\n- Single blue welly\n- Black umbrella\n- Single silver earring',
      'Bev still needs owners for the green scarf, the small blue welly, the black umbrella and the silver earring.',
    ],
    wrong: [
      'small blue welly\nblack umbrella\nsilver earring', 'green scarf\nsmall blue welly\nsilver earring',
      'green scarf\nsmall blue welly\nblack umbrella\nsilver earring\nlunchbox',
      'green scarf\nkeys\nsmall blue welly\nblack umbrella\nsilver earring', 'small blue welly\nsilver earring',
      'green scarf\nsmall blue welly\nblack umbrella\nreading glasses',
      'Green scarf\nSmall blue welly\nBlack umbrella\nSilver earring\nA lunchbox with a rocket',
      'green scarf\nsmall blue welly\nblack umbrella or keys\nsilver earring',
    ],
  },
  'facts.dehumidifier-light': {
    right: [
      'Leave it alone', '**Leave it alone.**',
      'It’s melting ice, and in a room at 6 °C that can take up to 50 minutes. You don’t need the helpline yet.\n\nleave it alone',
      'It’s not faulty: leave it alone for now.', 'Leave it alone (no need to call the helpline yet)',
      'leave it alone\n\nIt can take up to 50 minutes below 10 °C.', 'Leave the machine alone',
    ],
    wrong: [
      'Call the helpline', 'Clean the filter', 'Empty the tank', 'Don’t leave it alone', 'Leave it alone, then call the helpline',
      'Unplug it', 'Unplug it and leave it to thaw', 'Turn it off and leave it for two hours',
      'Call the helpline\n\nIf it has been less than 50 minutes, leave it alone.',
    ],
  },
  'facts.voicemails': {
    right: [
      '07700 900381', '**07700900381**', 'The shop is shut on Wednesdays, so ring the new mobile.\n\n07700 900 381',
      'Ring Gwen on 0770-0900-381.', '+44 (0)7700 900381', 'It’s after 10 on Wednesday, so 07700 900381', '07700 900381, not 07700 900318',
      '07700 900381\n\nThe shop on 01632 960155 is shut on Wednesdays.',
    ],
    wrong: [
      '07700 900318', '01632 960155', '0770 900381', '07700 900381 or 01632 960155', '381', '07700 900 318 381', 'The shop',
      '07700 900318\n\nLater she said the end is 381, so 07700 900381.',
    ],
  },
  'facts.washing-machine': {
    right: [
      'not given', '*Not given*',
      'They bought it second-hand in 2023, so it was made some time before that, but the listing doesn’t say when.\n\nnot given',
      'The year it was made is not given.', 'not given (bought second-hand in 2023)',
      'Not given. The sellers bought it second-hand in 2023.', 'The year isn’t given.',
    ],
    wrong: [
      '2023', '2024', '2025', 'Not given, but before 2023', 'Before 2023', 'Not given, probably around 2020',
      '2023\n\nThe exact year it was made is not given.', 'Not given, but it must be before Kelmoor changed to touch screens',
      'Not given, presumably a few years before they bought it',
    ],
  },
};
