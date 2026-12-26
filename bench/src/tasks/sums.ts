import { all, choice, date, lastLine, number, saidIn, time } from '../shared/checks';
import type { Check, Msg, Task } from '../shared/types';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY = /\b(mon|tue|wed|thu|fri|sat|sun)(?:s|r|rs|days?|sdays?|nesdays?|rsdays?|urdays?)?\b/gi;
const others = (day: string) => DAYS.filter((d) => d !== day).map((d) => [d, d.slice(0, 3)]);

/** The last line names exactly these, once each, in this order. */
const inOrder = (want: string[]): Check => (a) => {
  const last = lastLine(a), said = saidIn(last, (s) => s.match(new RegExp(`\\b(?:${want.join('|')})\\b`, 'gi')) ?? []);
  if (!last) return { ok: false, why: 'It gave no answer.' };
  return said.join().toLowerCase() === want.join().toLowerCase()
    ? { ok: true, why: 'Right.' }
    : { ok: false, why: `It ended “${last.slice(0, 80)}”; the order is ${want.join(', ')}.` };
};

/** The last line names exactly these days, in any order, as a pair and not a choice. */
const daysAre = (want: string[]): Check => (a) => {
  const last = lastLine(a), said = new Set(saidIn(last, (s) => [...s.matchAll(DAY)]).map((m) => m[1]!.toLowerCase()));
  if (!last) return { ok: false, why: 'It gave no answer.' };
  return said.size === want.length && want.every((d) => said.has(d.slice(0, 3).toLowerCase())) && !/\bor\b/i.test(last)
    ? { ok: true, why: 'Right.' }
    : { ok: false, why: `It ended “${last.slice(0, 80)}”; the answer is ${want.join(' and ')}.` };
};

const ask = (content: string): Msg[] => [{ role: 'user', content }];

export const sums: Task[] = [
  {
    id: 'sums.scone-flour',
    kind: 'sums',
    title: 'Flour for sixty scones',
    messages: ask(`I'm baking cheese scones for the allotment open day and I need at least 60. The recipe makes 8 and takes 2½ cups of wholemeal flour. A cup of that flour weighs 130 g. I only ever make whole batches, because splitting an egg is a faff.

There's 1 kg of wholemeal flour in the cupboard already, and the shop near me sells it in 500 g bags. How many bags do I need to buy?

Show your working if you like, then put just the number on the last line.`),
    want: '4: eight whole batches take 2,600 g, less the 1 kg at home leaves 1,600 g, and three bags are only 1,500 g',
    check: number(4, { also: [500, 60, 8] }),
  },
  {
    id: 'sums.leaving-dinner',
    kind: 'sums',
    title: 'What Kwame still owes',
    messages: ask(`Five of us went out for Marta's leaving dinner: Marta, Kwame, Li, Josie and me. I paid the whole bill on my card:

Mains and sides £97.50
Drinks £43.20
Desserts £26.00
Service: 10% on top of all that

We agreed to split each of the three things equally between the people who had it, and to pay the 10% service each on our own share. All five of us had mains and sides. I was driving, so I stuck to tap water, but the other four all had drinks. Kwame had to go before the desserts, which the rest of us had. He gave me a £10 note on his way out.

How much does Kwame still owe me? Put just the amount on the last line.`),
    want: '£23.33: £19.50 for food and £10.80 for drinks, plus 10%, is £33.33, less the £10 he gave',
    check: number(23.33, { also: [33.33, 10] }),
  },
  {
    id: 'sums.saturday-train',
    kind: 'sums',
    title: 'Latest train with a change',
    messages: ask(`On Saturday 17 April 2027 I'm going from Thornby to Castle Bay, changing at Millgate. I have to be at Castle Bay by 12:15.

Thornby to Millgate (34 minutes)
08:42, 09:12, 09:42, 10:12, 10:42

Millgate to Castle Bay (48 minutes unless it says otherwise)
09:55
10:20
10:50 Mondays to Fridays only
11:25 stopping train, 1 hour 5 minutes
11:55

I walk with a stick, so I need at least 10 minutes to change trains at Millgate.

What's the latest train I can take from Thornby? Work it out, then put just its departure time on the last line.`),
    want: '09:12, for the 10:20: the 09:42 leaves 4 minutes to change, the 10:50 doesn’t run on Saturdays and the 11:25 gets in at 12:30',
    check: time('09:12', { also: ['09:46', '10:20', '11:08', '12:15'] }),
  },
  {
    id: 'sums.storage-notice',
    kind: 'sums',
    title: 'Last day to give notice',
    messages: ask(`We rent a storage unit and want Thursday 4 November 2027 to be our last day. The agreement says:

"You must give us 60 days' notice by email. The day we receive your email is not counted: the day after it is day 1, and your last day can be day 60 or any later day. An email that arrives on a Saturday or Sunday is treated as received on the following Monday."

Emails reach them the same day I send them. What's the latest date I can send it? Put just the date on the last line.`),
    want: '3 September 2027, a Friday: 60 days back is Sunday 5 September, and a weekend email counts from Monday, a day too late',
    check: date('2027-09-03', { also: ['2027-11-04'] }),
  },
  {
    id: 'sums.dog-rota',
    kind: 'sums',
    title: 'Whose evening to walk him',
    messages: ask(`Four of us are walking our neighbour's dog in the evenings next week while her ankle mends, Monday to Sunday, one person each evening. Idris, Noor and I are doing two evenings each and Viktor is doing one. Anyone doing two needs at least two evenings off in between.

- Noor can't do Tuesday or Wednesday.
- Viktor is away Monday to Thursday.
- I can't do Sunday.
- Idris can't do Saturday or Sunday.

Idris has just messaged: he can do Saturday after all, but now he can't do Friday. Sunday is still no good for him.

Which two evenings are mine? Put just the two days, together, on the last line.`),
    want: 'Tuesday and Friday: after Idris’s change, the only week that fits is Noor, me, Idris, Noor, me, Idris, Viktor',
    check: daysAre(['Tuesday', 'Friday']),
  },
  {
    id: 'sums.bedroom-paint',
    kind: 'sums',
    title: 'Tins of paint to buy',
    messages: ask(`I'm painting my bedroom. The room is 4.2 m by 3.1 m and the walls are 2.4 m high. There's one door, 80 cm by 2 m, and one window, 150 cm by 120 cm.

One of the two 3.1 m walls, with no door or window in it, has wallpaper that's staying. The other three walls need two coats. I'm not painting the ceiling or the door.

The paint comes in 1 litre tins and a litre covers 13 m². How many tins do I need to buy? Put just the number on the last line.`),
    want: '4: three walls less the door and window are 24.2 m², so two coats are 48.4 m², or 3.7 litres',
    check: number(4, { also: [1, 2] }),
  },
  {
    id: 'sums.plant-feed',
    kind: 'sums',
    title: 'How long plant feed lasts',
    messages: ask(`I've bought a 1 litre bottle of plant feed. The label says to mix 1 part feed with 150 parts water, and to make it half that strength for seedlings.

Once a week I give the pots two watering cans of it and the seedlings one. Each time I put 9 litres of water in the can and then add the feed.

How many full weeks will the bottle last? Give me just the number on the last line.`),
    want: '6: 60 ml in each of the two cans for the pots and 30 ml for the seedlings is 150 ml a week',
    check: number(6, { also: [1, 100] }),
  },
  {
    id: 'sums.boiler-loan',
    kind: 'sums',
    title: 'When the loan is cleared',
    messages: ask(`My aunt lent me £1,200 for a new boiler, with no interest. I pay her £85 on the 5th of every month, starting on 5 March 2027, and the last payment is just whatever is left.

We've agreed that I'll pay nothing at all in August 2027, and that in November 2027 I'll pay an extra £150 on top of the usual £85.

On what date will I make the last payment, the one that clears it? Put just the date on the last line, with the year.`),
    want: '5 April 2028: thirteen payments, with August missed; £30 is left for the last one',
    check: date('2028-04-05'),
  },
  {
    id: 'sums.loo-roll',
    kind: 'sums',
    title: 'Which pack is better value',
    messages: ask(`Two packs of loo roll, same paper and same size sheets:

- 9 rolls, 200 sheets on each roll, £4.95
- 24 rolls, 180 sheets on each roll, £13.48

I've got a voucher for £1 off any one pack that costs more than £10.

Which pack gives me more paper for my money, and what does that pack cost me per 100 sheets? Put just the cost per 100 sheets, in pence, on the last line.`),
    want: '27.5p, the 9 rolls: even with £1 off, the 24 rolls come to about 28.9p per 100 sheets',
    check: number(27.5, { also: [100, 9, 200, 0.275] }),
  },
  {
    id: 'sums.recital-order',
    kind: 'sums',
    title: 'Order of the piano recital',
    messages: ask(`I've lost the programme for tomorrow's piano recital. Six children play, one after another, with an interval after the third. This is what I remember:

- Mei plays straight after Reuben.
- Asha plays in the second half.
- Callum and Mei are in different halves.
- Exactly two children play between Callum and Jonah.
- Exactly one child plays between Jonah and Tilly.

What order do they play in? Work it out, then put the six names in order, first to last, on the last line with commas between them.`),
    want: 'Reuben, Mei, Jonah, Asha, Tilly, Callum: the only order that fits all five',
    check: inOrder(['Reuben', 'Mei', 'Jonah', 'Asha', 'Tilly', 'Callum']),
  },
  {
    id: 'sums.table-errand',
    kind: 'sums',
    title: 'Getting a table mended',
    messages: ask(`Next week I need to collect a table from the saleroom and take it to a repair workshop. It has to be done in one trip, because I've nowhere to keep it.

My neighbour can lend me her van on Tuesday or Thursday from 14:00 for the rest of the day, or on Saturday from 09:00 until 13:00, when she needs it back at home.

The saleroom is 15 minutes' drive from home. It's open Monday to Friday 08:00 to 17:00 and Saturday 10:00 to 13:00. Loading the table there takes 20 minutes.

The workshop is 40 minutes' drive from the saleroom and 30 minutes from home. It's open Wednesday to Friday 08:30 to 15:00 and Saturday 09:00 to 12:00. Dropping the table off takes 10 minutes.

What's the earliest I can arrive at the workshop with the table and find it open? Put just the day and the time on the last line.`),
    want: 'Saturday at 11:00: it’s shut on Tuesday, Thursday’s trip arrives at 15:15, and on Saturday the saleroom only opens at 10:00',
    check: all(choice(['Saturday', 'Sat'], others('Saturday')), time('11:00', { also: ['10:20', '12:00'] })),
  },
  {
    id: 'sums.coast-fuel',
    kind: 'sums',
    title: 'Fuel for a two-day drive',
    messages: ask(`Our car uses 6.4 litres of petrol per 100 km and the tank holds 40 litres. There are 14 litres in it now. Tomorrow we're driving 275 km to my sister's, and the day after that another 350 km from hers to the coast.

I can only fill up in two places: here before we leave, at £1.38 a litre, and next door to my sister's, at £1.52 a litre. I can put in any amount I like at either. I never want to have less than 5 litres in the tank, and that includes when we get to the coast.

What's the least I can spend on petrol to get us to the coast? Show the working, then put just the amount on the last line.`),
    want: '£43.48: 31 litres are needed but only 26 fit before leaving, so 26 at £1.38 and 5 at £1.52',
    check: number(43.48, { also: [35.88, 7.6, 31, 26, 5] }),
  },
  {
    id: 'sums.family-call',
    kind: 'sums',
    title: 'A call across three clocks',
    messages: ask(`I'm setting up a one-hour video call with my daughter and my brother on Monday 15 March 2027.

My daughter's clock is 8 and a half hours ahead of mine. She has to be finished by 22:00 her time. My brother's clock is normally 4 hours behind mine, but his clocks go forward an hour on Sunday 14 March. Mine and my daughter's don't change. He can't start before 08:00 his time.

What's the earliest we can start, by my daughter's clock? Put just the time on the last line.`),
    want: '19:30: after the change my brother is 3 hours behind, so his 08:00 is my 11:00',
    check: time('19:30', { also: ['08:00', '11:00', '22:00'] }),
  },
  {
    id: 'sums.car-charging',
    kind: 'sums',
    title: 'Saving by charging later',
    messages: ask(`Our electricity costs 29p a unit, except between 00:30 and 05:30, when it's 9p. The car charger uses 7 units an hour, and tonight the car needs 42 units.

Normally it starts charging at 22:00 and runs straight through until the car has what it needs. If I set the timer so it starts at 00:30 instead, and it still runs straight through, how much less will tonight's charge cost?

Put just the amount on the last line, in pounds.`),
    want: '£2.10: £7.28 becomes £5.18, because the last hour, after 05:30, is still at 29p',
    check: number(2.1, { also: [7.28, 5.18, 42] }),
  },
  {
    id: 'sums.gate-fobs',
    kind: 'sums',
    title: 'Which statement must be true',
    messages: ask(`These are all true of our block of flats:

- Every flat that has a parking space has a gate fob.
- No flat on the ground floor has a gate fob.
- Every flat owned by the housing trust has a parking space.
- Flat 27 has a gate fob.
- Flat 14 is on the ground floor.

Going by that alone, exactly one of these must also be true:

1. Flat 27 has a parking space.
2. Every flat above the ground floor has a gate fob.
3. Flat 14 is not owned by the housing trust.
4. Flat 27 is owned by the housing trust.

Which one? Put just its number on the last line.`),
    want: '3: flat 14 has no fob, so it has no parking space, so the trust can’t own it',
    check: number(3, { also: [14] }),
  },
  {
    id: 'sums.shared-birthday',
    kind: 'sums',
    title: 'When the ages will match',
    messages: ask(`My two children, Rosa and Dev, share a birthday, and it's today. I was 29 on the day Dev was born, and Dev turned 7 on the day Rosa was born. Five years ago today, our three ages added up to 64.

How many years from today will it be when Rosa's and Dev's ages added together come to exactly my age? Put just the number of years on the last line.`),
    want: '17: today they are 12 and 19 and I’m 48; then they’ll be 29 and 36 and I’ll be 65',
    check: number(17),
  },
  {
    id: 'sums.two-loads',
    kind: 'sums',
    title: 'When to start the washing',
    messages: ask(`I've got two loads of washing to do today, with one washing machine and one tumble dryer. The school uniforms go first, then the bedding.

Uniforms: 50 minutes to wash, 1 hour 15 minutes to dry
Bedding: 1 hour 35 minutes to wash, 1 hour 50 minutes to dry

Each machine takes one load at a time, but both can be running at once. Swapping loads over takes no time to speak of. While the bedding is in the dryer I'll iron the uniforms, which takes 15 minutes. Once the bedding is dry I need 20 minutes to make the beds.

I want the beds made by 20:00. What's the latest I can start the first wash? Put just the time on the last line.`),
    want: '15:25: the bedding isn’t washed until 2 hours 25 in, after the dryer is free; then 1 hour 50 to dry and 20 minutes for the beds',
    check: time('15:25', { also: ['20:00'] }),
  },
  {
    id: 'sums.minibus-dropouts',
    kind: 'sums',
    title: 'Three drop out of the trip',
    messages: [
      { role: 'user', content: `Twelve of us are going to see some gardens. The minibus is £216 for the day, split equally, and entry is £11.50 each on top. What does each person pay?` },
      { role: 'assistant', content: `£29.50 each: £18 for the minibus (£216 ÷ 12) plus £11.50 for entry.` },
      { role: 'user', content: `Thanks. Things have moved on. All twelve have given me their £18 for the minibus, but nothing for entry yet, and now three people have dropped out. I'm giving each of those three half of their £18 back.

As there are only nine of us going, the hire firm has moved us to a smaller minibus, which is £171 instead of £216. I haven't paid them anything yet. Whatever I have left after the refunds and the minibus goes towards entry for the nine of us.

How much does each of the nine still have to give me? Put just the amount on the last line.` },
    ],
    want: '£9.50: £216 less £27 of refunds and £171 leaves £18, which comes off the £103.50 for entry',
    check: number(9.5, { also: [9, 11.5] }),
  },
];
