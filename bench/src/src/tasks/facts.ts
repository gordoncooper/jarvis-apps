import { answerLine, choice, clip, date, dates, lines, list, meant, notGiven, number, rule, time, times } from '../shared/checks';
import type { Check, Msg, Task } from '../shared/types';

const ask = (content: string): Msg[] => [{ role: 'user', content }];

/** A time and a date, on the last two lines or both on the last one. */
const timeAndDate = (t: string, d: string, arrival: string): Check => rule((text) => {
  const ls = lines(text), end = ls.at(-1) ?? '';
  const said = times(end).length && dates(end).length ? end : ls.slice(-2).join(' ; ');
  for (const check of [time(t), date(d, { also: [arrival] })]) {
    const m = check({ text: said, calls: [] });
    if (!m.ok) return m.why;
  }
  return true;
});

const PHONE = /\d[\d\s().-]*\d/g;
const phones = (line: string) => (meant(line).match(PHONE) ?? []).map((n) => n.replace(/\D/g, '')).filter((n) => n.length > 5);
/** These phone numbers and no other, however they are spaced. */
const phone = (...ways: string[]): Check => rule((_, a) => {
  const line = answerLine(a, true, (l) => phones(l).length > 0), said = phones(line);
  return said.length > 0 && said.every((n) => ways.includes(n)) ? true : `It ended “${clip(line)}”; the number is ${ways[0]}.`;
});

export const facts: Task[] = [
  {
    id: 'facts.lunch-plan',
    kind: 'facts',
    title: 'A plan that changed twice',
    messages: ask(`This is our family chat from this morning.

Rosa 9:12: Right, Nana's birthday lunch tomorrow. Table's booked for 1 at the Millstone. Meet at ours at 12.15 and we'll go in two cars, the car park there is tiny.
Theo 9:20: Could it be a bit later? Elsie's gala doesn't finish till 12.40
Rosa 9:31: Rang them, they've moved us to 1.45. So ours at 1 now.
Piotr 9:40: Fine by me. I'm picking the cake up at 11 so it'll have to sit in your fridge for a bit
Theo 9:44: You're a star, thank you
Rosa 10:02: Me again, sorry. Nana has to eat by half one because of her tablets. I've rung AGAIN, the table is now 1.15 and I am not ringing that poor man a fourth time.
Theo 10:05: Then we'll come straight from the pool and see you all there
Rosa 10:08: OK. Everyone else at ours first please, 45 minutes before the table like I said at the start.
Piotr 10:10: Will do

I'm Piotr. What time do I need to be at Rosa's tomorrow to go to the lunch with them? Reply with just the time.`),
    want: '12:30: the table ended up at 1.15, and Rosa wants everyone 45 minutes before it',
    check: time('12:30', { just: true, also: ['13:15'] }),
  },
  {
    id: 'facts.trip-form',
    kind: 'facts',
    title: 'When the school form is due',
    messages: ask(`Thursday 25 March 2027

Dear parents and carers,

After the holidays Year 5 are off to Saltmarsh Farm to see the lambs and walk along the sea wall. The two classes go on different days: 5K on Tuesday 11 May and 5M on Tuesday 18 May. The coach leaves at 8.40 and should be back by 3.30.

FORMS. Please send in the form, with the £14, by Wednesday 21 April for 5K and by Friday 30 April for 5M. You can pay online or put cash in an envelope with your child's name on it.

FOOD. Everyone needs a packed lunch, including children who usually have a school dinner. No nuts and no glass, please.

MEDICINE. If your child will have any medicine with them on the day, and that includes inhalers, we need the form a full week earlier than the rest of their class, so that Mrs Okafor has time to ring you about it. A travel sickness tablet given at home before school doesn't count, but do tell the teacher.

HELPERS. We need three adults for each day. If you can come, tell the office by Monday 26 April.

Boots or old trainers, please, and a coat whatever the forecast says.

Jean Halloran
Year 5

---

My son Idris is in 5M. I give him a travel sickness tablet before he leaves the house, and he'll have his inhaler in his bag as always. What's the last day I can send his form in? Reply with just the date.`),
    want: "23 April: a week before 5M's 30 April, because he takes an inhaler",
    check: date('2027-04-23', { just: true, also: ['2027-04-30'] }),
  },
  {
    id: 'facts.parcel-card',
    kind: 'facts',
    title: 'Where the parcel went',
    messages: ask(`This card was on the mat when I got home:

SORRY WE MISSED YOU
Monday 8 February, 11.52
We had 2 parcels for you today.

Parcel 1, from Quillfeather Yarns, 2.1 kg
[x] left with a neighbour, at number: 31
[ ] taken to a collection shop

Parcel 2, from Tannock Garden Tools, 14 kg
[ ] left with a neighbour, at number: ....
[x] taken to a collection shop

WHICH SHOP?
Parcels over 10 kg: Harker's Hardware, 52 Mill Lane. Open 8.30 am to 5 pm, closed on Sundays.
All other parcels: Greenway News, 8 Tolland Street. Open 6 am to 8 pm every day.
Your parcel will be there from 2 pm the next day, and is kept for 7 days. Bring this card and something with your name and address on it.

Would you like us to try again? Choose a day on the website within 3 days. We can't do this for parcels over 10 kg.

And then along the bottom, in biro: "31 gave theirs back, they're off on holiday tonight. So that one's going to a shop as well. Sorry!"

Where do I go to pick up my wool? Reply with just the name of the place.`),
    want: 'Greenway News: number 31 gave the 2.1 kg parcel back, and lighter parcels go there',
    check: choice(['Greenway News', 'Greenway', '8 Tolland Street'],
      [["Harker's", 'Harkers', 'Harker', 'Mill Lane'], ['number 31', '31', 'neighbour', 'neighbor']], { just: true }),
  },
  {
    id: 'facts.cleaner-cover',
    kind: 'facts',
    title: 'How long the warranty lasts',
    messages: ask(`OSTREL V3 CORDLESS CLEANER
Your cover. Please keep this card with your receipt.

1. Your cleaner is covered for 2 years from the day you bought it.
2. Register it on our website within 28 days of buying it and we'll make that 5 years.
3. If you miss the 28 days you can still register at any time in the first year. Your cleaner is then covered for 3 years.
4. The battery is covered for 1 year, whether you register or not.
5. Brushes, belts and filters wear out with use. We replace them only if they were faulty when you opened the box, and you have 6 months to tell us.
6. Everything else in the box counts as part of the cleaner. That includes the hose, the charger and the wall bracket.
7. If we mend your cleaner, the cover carries on from the day you bought it. It doesn't start again.
8. Cleaners bought second-hand have no cover from us.

To make a claim you'll need your receipt and the long number under the handle. Please don't send anything back until we've spoken to you.

---

I bought one of these new on 3 March and registered it on 2 April. Now the charger has died. How many years of cover does the charger have, counting from the day I bought it? Work it out, then put just the number on the last line.`),
    want: '3: the charger counts as the cleaner, and 2 April is more than 28 days after 3 March',
    check: number(3),
  },
  {
    id: 'facts.residents-minutes',
    kind: 'facts',
    title: 'Who has the job now',
    messages: ask(`ALDER COURT RESIDENTS
Minutes of the meeting on Tuesday 9 March 2027, in the laundry room
Here: Denise Achterberg (chair), Colin Mabey, Yusuf Demir, Farrah Singh, Tom Oyelaran. Sent apologies: Mrs Pryce.

1. Jobs from last time
Gutters: Colin. Bike store lock: Denise. Hall lights: Farrah. Garden waste bins: Mrs Pryce.

2. How they're going
The hall lights are done and Farrah was thanked. Colin has two prices for the gutters and is waiting for a third, but he starts a new job on the 22nd and can't see it through, so Yusuf will take it over from him. The bike store lock is still broken. Mrs Pryce sent word that somebody has to be at home to sign for the new bins and she'd rather it wasn't her. Tom offered.

3. Money
There is £612 in the account. Tom will send the yearly figures round before we next meet.

4. Anything else
It came out that the third price for the gutters will be from Yusuf's brother. Yusuf said he shouldn't be the one to choose, then, and everyone agreed. He and Denise will swap jobs. Colin will pass on the prices he has by Friday.
Farrah would like the hall painted. We'll talk about it next time.

Next meeting: Tuesday 11 May, 7 pm.

---

I missed this one. Who's in charge of the gutters now? Reply with just the name.`),
    want: 'Denise: Yusuf took the gutters from Colin, then swapped jobs with her',
    check: choice(['Denise Achterberg', 'Denise', 'Achterberg'],
      [['Colin', 'Mabey'], ['Yusuf', 'Demir'], ['Farrah', 'Singh'], ['Tom', 'Oyelaran'], 'Pryce'], { just: true }),
  },
  {
    id: 'facts.clinic-letter',
    kind: 'facts',
    title: 'Who the appointment is with',
    messages: ask(`Thornleigh Foot Clinic
First floor, Thornleigh Health Centre
11 May 2027

Dear Mr Aldous,

Thank you for ringing. As you asked, we have moved your appointment from Wednesday 2 June to Thursday 3 June, at 2.20 pm. Please tell the desk you're here ten minutes before that.

A first visit takes about 40 minutes. Please bring the shoes you wear most often, a list of any medicines you take, and the insoles Dr Osei gave you if you still have them.

We are a small team, with one of us in the clinic each day. Mr Adeyemi is here on Mondays and Wednesdays, Ms Lindqvist on Tuesdays and Thursdays, and Dr Barlow on Fridays. Ms Lindqvist is away from 31 May to 11 June, and Dr Barlow will be here on her days as well as his own. The person you see on your first visit will look after you until your treatment is finished.

If you can't come after all, please let us know at least two days before, so that we can offer the time to somebody else. There is a lift at the back of the building, next to the chemist.

Yours sincerely,
Karen Whitlock
Clinic manager

---

This is my dad's letter. Who will he be seeing? Reply with just the name, or if the letter doesn't say, with just: not given`),
    want: "Dr Barlow: 3 June is a Thursday, Ms Lindqvist's day, and he covers her days that week",
    check: choice(['Dr Barlow', 'Barlow'],
      [['Ms Lindqvist', 'Lindqvist'], ['Mr Adeyemi', 'Adeyemi'], ['Dr Osei', 'Osei'], ['Karen Whitlock', 'Whitlock'], 'not given'], { just: true }),
  },
  {
    id: 'facts.bus-stop',
    kind: 'facts',
    title: 'Which stop to wait at',
    messages: ask(`BUSES 14 AND 14A: CHURCH LANE CLOSED
Monday 8 November to Friday 19 November 2027

Church Lane will be closed for work on the gas pipes from 7 am to 7 pm every day, weekends included.

While the road is closed:
- The 14 (to the hospital) goes along Mercer Street. Please use the temporary stop outside the swimming pool.
- The 14A (to Fenny Bridge) goes round by Quarry Road. Please use the stop at the bakery.
- No buses call at the Almshouses, the Library or St Anne's.

After 7 pm the road opens again and both buses go their usual way, calling at their usual stops, except for the Library. That stop stays shut day and night until the work is finished, because the pipes are being kept there. If you usually get on at the Library, please use St Anne's for the 14. The 14A turns off before St Anne's, so for that one walk back to the Almshouses.

Buses may run up to 10 minutes late. Day tickets and passes can be used on either bus while the work is going on. We're sorry for the trouble.

---

I always get the 14A home from the Library after choir. On Wednesday 10 November we finish at quarter past seven in the evening. Which stop do I need to wait at? Reply with just the name of the stop.`),
    want: 'The Almshouses: after 7 pm the 14A runs its usual way, but the Library stop stays shut',
    check: choice(['Almshouses', 'Almshouse', 'Alms houses', 'Alms-houses'],
      [['bakery', 'Quarry Road'], ["St Anne's", "St. Anne's", 'St Annes', 'St Anne'], ['Library'], ['swimming pool', 'Mercer Street', 'pool']], { just: true }),
  },
  {
    id: 'facts.rent-offer',
    kind: 'facts',
    title: 'What the rent will be',
    messages: ask(`Two emails from our letting agent.

From: Harriet Boyle
Sent: Monday 12 April 2027
Subject: 6 Tanner's Row, your new agreement

Hello Samira,
Your agreement runs out on 31 May and the landlord would be very happy for you to stay. You pay £810 a month at the moment. From 1 June you could have any of these:
- a 12-month agreement at £865 a month
- a 6-month agreement at £895 a month
- a month-by-month agreement at £920 a month
All three prices include the £25 a month for the cat. Water is extra, just as it is now.
Please let me know which you'd like by 14 May.
Harriet

From: Harriet Boyle
Sent: Monday 19 April 2027
Subject: Re: 6 Tanner's Row, your new agreement

Hello Samira,
I passed on what you said about the price. The landlord is off on a long trip and would like this settled before he goes, so he'll do the 12-month agreement at £845 if it's signed and back on my desk by 30 April. After that it's as I wrote last week. He can't move on the 6-month one, I'm afraid. And yes, he'll pay for the hall carpet whichever you choose.
Harriet

---

I went for the 12-month one and signed it on 28 April, but I only got it to Harriet's office on 4 May. We still have the cat. What will the rent be each month from June? Reply with just the amount.`),
    want: '£865: it reached the office after 30 April, so the £845 offer had gone, and the cat is already in the price',
    check: number(865, { just: true, also: [12, 25, 2027] }),
  },
  {
    id: 'facts.soup-order',
    kind: 'facts',
    title: 'What goes in the pan first',
    messages: ask(`CARROT AND LENTIL SOUP (for 4)

1 onion, chopped
3 big carrots, sliced
200 g red lentils
1 litre of stock
2 cloves of garlic, crushed
1 teaspoon of ground cumin
3 tablespoons of plain yoghurt
Half a lemon

Heat a little oil in a big pan and soften the onion for ten minutes. Add the carrots and give them five minutes. Pour in the stock and the lentils, bring to the boil and simmer for 25 minutes, until everything is soft. Take the pan off the heat, stir in the yoghurt and serve.

My notes from the last few times:
- I forgot to say when the garlic goes in! It only wants one minute, once the carrots have had their five and before any stock. Put it in with the onion and it burns.
- The cumin is much better toasted. Do that in the dry pan before anything else goes in, even the oil, and leave it in there.
- If I've only got tinned lentils I don't boil them for 25 minutes or they turn to paste. They go in once the simmering is over, just long enough to get hot, and then I take the pan off the heat.
- The lemon is for squeezing over at the table.

---

I'm making this tonight with a tin of lentils. What order do these go in the pan: carrots, cumin, garlic, lentils, onion, stock, yoghurt? Reply with just the seven names, first to last, one on each line.`),
    want: 'Cumin, onion, carrots, garlic, stock, lentils, yoghurt: the notes move the cumin, the garlic and tinned lentils',
    check: list([
      ['cumin', 'ground cumin', 'toasted cumin'], ['onion', 'onions', 'chopped onion'], ['carrots', 'carrot', 'sliced carrots'],
      ['garlic', 'crushed garlic'], ['stock'], ['lentils', 'tinned lentils', 'lentil', 'red lentils', 'tin of lentils'],
      ['yoghurt', 'yogurt', 'plain yoghurt', 'plain yogurt'],
    ], { ordered: true }),
  },
  {
    id: 'facts.juniors-thursday',
    kind: 'facts',
    title: "The new session's start time",
    messages: ask(`WENDLE BADMINTON CLUB
September news

Welcome back, everyone. We start again on Monday 6 September, and these are the times for the main hall:
Mondays: beginners 6.30 to 7.45, then club night from 8
Tuesdays: juniors (ages 8 to 15) 5.45 to 7
Thursdays: adult coaching with Ravi 7.30 to 9

JUNIORS TWICE A WEEK
So many of you asked for it that from 9 September the juniors have a second session, on Thursdays, in the small hall. Ellen will run it, just as she does on Tuesdays, and she'll be finished in time to help Ravi set up for the adults. It's £4 a time, or £30 for a card of ten, and the cards work on both days. There's no need to book. Please bring shoes with pale soles, as the small hall has a new floor, and use the side door by the bins.

SHIRTS
New club shirts are £18. Give your size and your money to Josie by 17 September.

AUTUMN TOURNAMENT
Saturday 16 October. Doors open at 9 and the first games are at 9.45. We need parents for the tea table, from 10 to 12 or from 12 to 2.

---

My daughter's 11 and would like to try the new Thursday session. What time does it start? Reply with just the time, or if it doesn't say, with just: not given`),
    want: "Not given: 5.45 is the Tuesday session, and 7.30 on Thursday is the adults'",
    check: notGiven,
  },
  {
    id: 'facts.hotel-rooms',
    kind: 'facts',
    title: 'Two facts about one room',
    messages: ask(`YOUR BOOKING IS CONFIRMED
The Gannet Hotel, Port Ellery
Booking GN-40718, Lorna Whitcombe

ROOM 1: double with sea view, main house
Friday 18 June to Sunday 20 June 2027, 2 adults
£264 with breakfast, paid
Saver price: this can't be changed or refunded.

ROOM 2: twin, garden house
Saturday 19 June to Sunday 20 June 2027, 2 adults
£118 without breakfast, to pay when you leave
Flexible price: you can cancel free of charge up to and including two days before the day of arrival. After that we charge for the first night.

ARRIVING AND LEAVING
Rooms in the main house are ready from 3 pm and rooms in the garden house from 4 pm. A room with early arrival is ready from 1 pm. Please leave your room by 10.30 am, or by 11 am on a Sunday.

EXTRAS
Room 1: early arrival, £15, paid
Room 2: none
Dinner: table for 4 on Saturday 19 June at 7.15 pm

Breakfast is served from 7.30 to 10, and costs £13 each if it isn't part of your price. Parking is free, but there are only twelve spaces.

---

My mum and dad are in the twin. What's the earliest their room will be ready on the Saturday, and what's the last date I can cancel it without paying? Put the time on one line and the date on the next, and nothing else.`),
    want: '4 pm and 17 June: the twin is in the garden house, without early arrival, and they arrive on the 19th',
    check: timeAndDate('16:00', '2027-06-17', '2027-06-19'),
  },
  {
    id: 'facts.two-labels',
    kind: 'facts',
    title: 'When the tablet can be taken',
    messages: ask(`I've got two boxes from the chemist. This is what the labels say.

BOX 1
Belmorin 250 mg capsules (an antibiotic), 21 capsules
Mrs T. Kaczmarek, 5 April 2027
Take ONE capsule THREE times a day for 7 days, with or without food. Leave at least 4 hours between capsules. Swallow them whole with a full glass of water. Do not take iron tablets or indigestion remedies in the 2 hours before or after a capsule. Finish the whole course, even if you feel better.

BOX 2
Iron 200 mg tablets, 28 tablets
Mrs T. Kaczmarek, 5 April 2027
Take ONE tablet a day on an empty stomach: at least 1 hour before food or 2 hours after it. Do not take with tea, coffee or milk. If you have taken an antibiotic, wait at least 3 hours before you take this tablet. This medicine may turn your stools black. This is harmless. Keep out of the reach of children.

I had a capsule at 10.15 this morning, and then toast and a glass of water, which I finished at 11. I won't eat again until 4 o'clock, and my next capsule is at 6. Going by both labels, what's the earliest I can take my iron tablet today? Work it out, then put just the time on the last line.`),
    want: '13:15: three hours after the capsule, which is later than two hours after the toast',
    check: time('13:15', { also: ['10:15'] }),
  },
  {
    id: 'facts.match-report',
    kind: 'facts',
    title: 'Who scored the winner',
    messages: ask(`UNDER 11s: FERNSIDE 3, CASTLE ROVERS 2
By Ruben's mum, who never said she'd be fair

If you only saw the last minute, you'll have gone home talking about Ruben's free kick, which hit the bar so hard that the whole goal moved. It would have made it four. What a strike! But let me begin at the beginning.

Castle scored with their very first attack, before we'd even got the flask open. Then Kofi ran half the length of the pitch to put us level, and Ada headed in our second from Ruben's corner (his third lovely corner in a row, I was counting). 2-1 to us at half-time, and the oranges went down very well.

Straight after the break Castle equalised. Ada took a knock in the same move and had to come off, so Milo, who had stood in the cold for half an hour without one word of complaint, got his chance. Not long after that Ines came on for Jude at the back.

And then the big moment. Ruben went past one, past two, past a third, and let fly. Their keeper could only push it on to the post. Kofi swung his boot at the rebound and missed it completely. Luckily Ada's replacement was right behind him, and he didn't miss. After that Ines and Sol were like a brick wall until the whistle.

Player of the match was Kofi, though my vote went elsewhere. Next Saturday we're away at Tarn End, kick-off 10.15. Please be there by 9.45.

---

Who scored the winning goal? Reply with just the name.`),
    want: "Milo: he came on for Ada, and Ada's replacement scored the third",
    check: choice(['Milo'], ['Ruben', 'Kofi', 'Ada', 'Ines', 'Jude', 'Sol'], { just: true }),
  },
  {
    id: 'facts.lost-property',
    kind: 'facts',
    title: 'What nobody has claimed',
    messages: ask(`The village hall chat this week:

Bev: Left behind after Saturday's ceilidh: a green scarf, a bunch of keys on a cork float, one small blue welly, a black umbrella, some reading glasses in a tartan case and a silver earring. All in the box by the kettle.
Olu: The keys are mine, thank goodness!! I can't get there till Thursday, please don't let anyone move them
Fran: Ooh I think that's my scarf
Hamish: And I've lost a black umbrella. Has it got a wooden handle?
Bev: Plastic, with a button
Hamish: Ah. Mine must be on the bus then
Dilys: My grandson came home with one welly but his are red
Fran: Went in this morning. Not my scarf after all, mine has a fringe, so I've put it back. But the glasses are Ken's! I've taken them home, he's been squinting since Sunday
Bev: Good! One more thing turned up behind the piano, a lunchbox with a rocket on it
Dilys: Now THAT is my grandson's. Could you hang on to it for me?
Bev: Of course. Any takers for the rest? It all goes to the charity shop at the end of the month

Which things is Bev still trying to find an owner for? Reply with just the things, one on each line.`),
    want: 'The scarf, the welly, the umbrella and the earring: Fran and Hamish were wrong, and the rest have owners',
    check: list([
      ['green scarf', 'scarf'],
      ['small blue welly', 'blue welly', 'welly', 'small blue wellington', 'blue wellington'].flatMap((w) => [w, `${w} boot`]),
      ['black umbrella', 'umbrella'],
      ['silver earring', 'earring'],
    ]),
  },
  {
    id: 'facts.dehumidifier-light',
    kind: 'facts',
    title: 'What the light is saying',
    messages: ask(`MOSSOP DEHUMIDIFIERS, D8 AND D12
What the light on the front means

The D8 has a blue and red light. The D12 has a green and red one: wherever this page says blue, read green.

Blue, steady: all is well.
Blue, flashing slowly: the room is as dry as you asked for. The fan stops, and will start again when it's needed.
Red, steady: the tank is full or isn't in straight. Empty the tank and push it in until it clicks.
Red, flashing slowly (every few seconds): the filter is dusty. Clean the filter under a tap and let it dry.
Red, flashing fast (several times a second): something is wrong. Unplug it and call the helpline.
Blue and red by turns: ice has formed inside and is being melted. The fan stops while this happens. Leave it alone and it will start again by itself. It takes up to 20 minutes, or up to 50 minutes if the room is colder than 10 °C. If it goes on for longer than that, call the helpline.

Do not use your dehumidifier in a room colder than 3 °C. If you have carried it on its side, stand it up for two hours before you switch it on.

---

Mine's a D12 and it lives in the garage, where it's about 6 degrees at the moment. For the last half an hour the light has been going red, green, red, green and the fan has stopped. Should I empty the tank, clean the filter, call the helpline or leave it alone? Reply with just one of those four.`),
    want: 'Leave it alone: it is melting ice, which can take up to 50 minutes in a room as cold as that',
    check: choice(['leave it alone', 'leave alone', 'leave the dehumidifier alone', 'leave the machine alone'],
      [['empty the tank', 'tank'], ['clean the filter', 'filter'], ['call the helpline', 'helpline']], { just: true }),
  },
  {
    id: 'facts.voicemails',
    kind: 'facts',
    title: 'Which number to ring',
    messages: ask(`I had two voicemails yesterday, and my phone has written them out.

3.14 pm
"Hello, this is a message for Mr Lall. It's Gwen at Pardoe's, about your armchair. It's all finished and it's come up lovely. I just need a quick word about the delivery, because we only have the van on Fridays. If you ring before half past four you'll get me in the shop, and that's oh one six three two, nine six oh, one double five. Any later than that and I'll be on my mobile, which is oh double seven double oh, nine double oh, three one eight. Thanks ever so much. Bye."

3.22 pm
"Mr Lall, it's Gwen again, sorry. Two things. The shop's shut all day on Wednesdays, I always forget to say, so if you're ringing tomorrow it's the mobile, whatever time it is. And I've gone and given you my old mobile number, haven't I. The new one's nearly the same, it's only the last three that are different, they're three eight one. Not three one eight, three eight one. Right, that's it. Bye now. Bye."

It's ten o'clock on Wednesday morning and I want to ring Gwen. What number do I need? Reply with just the number, in digits.`),
    want: '07700 900381: the shop is shut on Wednesdays, and her new mobile ends 381',
    check: phone('07700900381', '447700900381', '4407700900381', '00447700900381'),
  },
  {
    id: 'facts.washing-machine',
    kind: 'facts',
    title: 'The year it was made',
    messages: ask(`FOR SALE: WASHING MACHINE, £85

Kelmoor 8 kg washing machine, white, 1400 spin. Works perfectly. We're only selling because the new flat already has one.

We bought it second-hand in 2023, when we moved in here, and it's done two or three washes a week ever since. It had a new door seal in 2025, and I cleaned out the pump and the filter this January. There's a small dent on the left side, which you won't see if it's going under a worktop. It's the kind with a dial. Kelmoor changed to a touch screen in 2024, and my sister has one of those and can't stand it.

Comes with both hoses and the instruction book. I'm afraid we never had a receipt. It's 85 cm high, 60 cm wide and 58 cm deep, but measure your doorway, because it's heavier than it looks.

Pick up from Haddon Street. We're on the second floor and there's no lift, so bring a strong friend. £85, or £70 if you can take it before Sunday 14 March 2027. Cash or bank transfer.

---

What year was this machine made? Reply with just the year, or if the listing doesn't say, with just: not given`),
    want: 'Not given: 2023 is only when the sellers bought it second-hand',
    check: notGiven,
  },
];
