import { bag, json as answer, mentions, plain, text, type Leaf } from '../shared/checks';
import type { Task } from '../shared/types';

/** These characters and no others: for a date, a number kept as text, or a line to copy, whose form the task sets. */
const exact = (want: string): Leaf => (v) => (typeof v === 'string' && v.normalize('NFC') === want) || `“${want}”`;
/** A name in any capitals, but without the "the" that `text` forgives. */
const bare = (...ways: string[]): Leaf => (v) => (text(...ways)(v) === true && !/^the\b/i.test(String(v))) || `“${ways[0]}”`;
/** She rang about a piano that's for sale: it isn't hers. */
const HER_PIANO = /(?:^|\b(?:she|catrin)(?:'s| is| wants to)? )(?:wants to )?sell(?:ing)?\b|\bher (?:\w+ )?piano\b/i;
const whyTheyRang: Leaf = (v) =>
  (mentions(['piano'], 100)(v) === true && !HER_PIANO.test(plain(String(v)))) || 'a few words on the piano for sale';

const user = (content: string) => ({ role: 'user' as const, content });
const system = (content: string) => ({ role: 'system' as const, content });

export const json: Task[] = [
  {
    id: 'json.recipe',
    kind: 'json',
    title: 'Ingredients from a recipe',
    messages: [user(`Can you turn this into JSON for my recipe app? It wants an array, in the order things first come up, each one like {"amount": 2, "unit": "tsp", "name": "paprika"}.

The unit is "g", "ml", "tsp" or "tbsp", or null for things you just count. The amount is a number, so a half is 0.5. If the recipe doesn't give an amount, amount and unit are both null. The name is the ingredient on its own, without how it's cut or prepared; capitals don't matter. Anything used more than once goes in once, with its amounts added together. Only the JSON, please.

Courgette loaf

Heat the oven to 180°C. Grate two courgettes and squeeze them dry. Mix 275 g of self-raising flour with half a teaspoon of mustard powder and a little salt. Whisk 3 eggs with 120 ml of milk and four tablespoons of olive oil, then stir in the courgettes, 100 g of grated cheddar and the flour mix. Scrape it all into a tin, scatter another 25 g of cheddar on top and bake for 50 minutes. I used to put walnuts in but nobody ate them, so I've stopped.`)],
    want: 'Eight ingredients in order, with cheddar once at 125 g, salt with no amount, and no walnuts',
    check: answer([
      { amount: 2, unit: null, name: text('courgettes', 'courgette') },
      { amount: 275, unit: 'g', name: text('self-raising flour', 'self raising flour') },
      { amount: 0.5, unit: 'tsp', name: text('mustard powder') },
      { amount: null, unit: null, name: text('salt') },
      { amount: 3, unit: null, name: text('eggs', 'egg') },
      { amount: 120, unit: 'ml', name: text('milk') },
      { amount: 4, unit: 'tbsp', name: text('olive oil') },
      { amount: 125, unit: 'g', name: text('cheddar', 'cheddar cheese') },
    ]),
  },
  {
    id: 'json.shopping',
    kind: 'json',
    title: 'Shopping list from a chat',
    messages: [
      system(`You keep the shopping list for a shared house. Read the chat and reply with only JSON: what is still to buy after the last message, in the shape {"to_buy": [{"item": "tea", "quantity": 2}]}. "item" is the product on its own ("tea", not "boxes of tea"). "quantity" is a whole number, or 1 if nobody says how many.`),
      user(`Ines: we need milk, two cartons, and a loaf of bread
Marek: and 3 tins of chickpeas, kitchen roll, 4 lemons
Ines: found a tin of chickpeas at the back of the cupboard, so get one less
Marek: better make it 3 cartons of milk, my sister's here till Monday
Ines: scrap the kitchen roll, there's a pack under the stairs. Do we have foil?
Marek: loads
Ines: ok. A bag of rice then, and double the lemons, I'm making cordial
Marek: I've just picked up the bread on my way home`),
    ],
    want: 'Milk 3, chickpeas 2, lemons 8 and rice 1: the kitchen roll was scrapped, the bread is bought and there is foil',
    check: answer({
      to_buy: bag(
        { item: text('milk'), quantity: 3 },
        { item: text('chickpeas', 'chickpea', 'tinned chickpeas', 'canned chickpeas'), quantity: 2 },
        { item: text('lemons', 'lemon'), quantity: 8 },
        { item: text('rice'), quantity: 1 },
      ),
    }),
  },
  {
    id: 'json.first-aid',
    kind: 'json',
    title: 'Calendar entry from an email',
    messages: [
      system(`Turn the email into one calendar entry. Reply with only a JSON object that has exactly these keys:

{"title": "Dentist", "date": "2027-01-31", "start": "09:00", "end": "09:30", "all_day": false, "place": "12 High Street", "bring": ["passport"], "link": "https://..."}

Dates are YYYY-MM-DD and times are 24-hour HH:MM. "start" is when the event itself begins, not when people can arrive. Use null for anything the email doesn't give, and [] if there is nothing to bring.`),
      user(`From: Marguerite Obi
To: Cawdale volunteers
Sent: Monday 22 February 2027, 08:12
Subject: First aid evening

Dear all,

This Thursday's first aid evening is off, as the hall floor is being varnished. We'll hold it exactly a week later instead, upstairs at Cawdale Library. Doors open at 6.45pm, we start at quarter past seven, and it will last an hour and three quarters.

Please bring a cushion to kneel on and a pen. Tea is provided. Linus is putting the slides online and will send round the link once they're up.

See you there,
Marguerite`),
    ],
    want: 'Thursday 4 March 2027, 19:15 to 21:00 at Cawdale Library, with a cushion and a pen, and no link yet',
    check: answer({
      title: mentions([['first aid', 'first-aid']], 100),
      date: exact('2027-03-04'),
      start: exact('19:15'),
      end: exact('21:00'),
      all_day: false,
      place: mentions(['Cawdale Library'], 100),
      bring: bag(mentions(['cushion'], 40), text('pen')),
      link: null,
    }),
  },
  {
    id: 'json.receipt',
    kind: 'json',
    title: 'A till receipt in pence',
    messages: [user(`Can you put this receipt into JSON for our spending tracker? Money goes in as whole pence, so £2.50 is 250. This is the shape:

{"shop": "...", "date": "YYYY-MM-DD", "items": [{"name": "...", "quantity": 1, "each": 250}], "discount": 50, "total": 200}

"each" is the price of one. Keep the names as they're printed, though capitals don't matter, and only put in what I actually bought. Just the JSON, nothing else.

MARROWBY HARDWARE
14/05/2027   10:42   TILL 3

SANDPAPER MEDIUM  2 @ 1.35      2.70
PAINTBRUSH 50MM                 4.20
MASKING TAPE                    1.95
VOID PAINTBRUSH 50MM           -4.20
PAINTBRUSH 75MM                 5.60
WOOD FILLER  X3                 6.45

SUBTOTAL                       16.70
MEMBER 10% OFF                 -1.67
TOTAL                          15.03
CASH                           20.00
CHANGE                          4.97`)],
    want: 'Four items in whole pence, wood filler at 215 each, no 50 mm paintbrush, 167 off and a total of 1503',
    check: answer({
      shop: text('Marrowby Hardware'),
      date: exact('2027-05-14'),
      items: bag(
        { name: text('Sandpaper medium'), quantity: 2, each: 135 },
        { name: text('Masking tape'), quantity: 1, each: 195 },
        { name: text('Paintbrush 75mm', 'Paintbrush 75 mm'), quantity: 1, each: 560 },
        { name: text('Wood filler'), quantity: 3, each: 215 },
      ),
      discount: 167,
      total: 1503,
    }),
  },
  {
    id: 'json.voicemail',
    kind: 'json',
    title: 'Contact from a voicemail',
    messages: [
      system(`You turn voicemail transcripts into contacts. Reply with only a JSON object with these keys: "first_name", "last_name", "phone", "email", "call_after", "about". "phone" is the number to ring them on, as text with digits only. "call_after" is the earliest time they want a call, 24-hour, like "09:00". "about" is a few words on why they rang. Use null for anything they don't give.`),
      user(`Hi, um, this is Catrin with a C, Catrin Pugh-Lyle, that's P, U, G, H, hyphen, L, Y, L, E. I'm ringing about the upright piano you've got for sale. My number's oh double seven double oh, nine double oh, one four two. Oh, no, hang on, that's the work phone and I hand it back on Friday. Use my own one, it's oh double seven double oh, nine double oh, double three eight. My husband Emrys might pick up. Any time after half past four in the afternoon is fine. You can email as well but I hardly ever look at it, so do ring. Thanks, bye.`),
    ],
    want: 'Catrin Pugh-Lyle on 07700900338, her own phone, after 16:30 about the piano; she gives no email address',
    check: answer({
      first_name: exact('Catrin'),
      last_name: exact('Pugh-Lyle'),
      phone: exact('07700900338'),
      email: null,
      call_after: exact('16:30'),
      about: whyTheyRang,
    }),
  },
  {
    id: 'json.rota',
    kind: 'json',
    title: 'Who is on, day by day',
    messages: [user(`Can you turn next week's community fridge rota into JSON? One object with all seven days as keys, in lower case, and a list of the people on that day, like {"monday": ["Sam", "Jo"]}. If nobody's on, the list is empty. Reply with the JSON and nothing else.

Asha: Mon, Wed, Fri
Colm: Tue, Thu
Dilys: every day but Monday and Sunday
Ebo: the weekend

Since I wrote that, Asha has swapped her Wednesday for Colm's Tuesday. Ebo can't do the Sunday after all and there isn't anyone else for it. And Fenna is going to help out on Saturday as well.`)],
    want: 'Asha on Monday, Tuesday and Friday, Colm on Wednesday and Thursday, three people on Saturday and an empty Sunday',
    check: answer({
      monday: bag('Asha'),
      tuesday: bag('Asha', 'Dilys'),
      wednesday: bag('Colm', 'Dilys'),
      thursday: bag('Colm', 'Dilys'),
      friday: bag('Asha', 'Dilys'),
      saturday: bag('Dilys', 'Ebo', 'Fenna'),
      sunday: [],
    }),
  },
  {
    id: 'json.packing',
    kind: 'json',
    title: 'Bags packed inside bags',
    messages: [user(`I'm moving our packing list into an app that takes JSON. Every bag is {"name": "...", "items": ["..."], "bags": [...]}, where "bags" holds any bags packed inside it, in the same shape. Boxes and cases count as bags too. Both lists are always there, even with nothing in them. Give me an array of the bags that aren't inside another one. Write the names the way I have, but without "the" or "my"; capitals don't matter. Just the JSON.

The blue suitcase has walking boots, jumpers and the washbag. In the washbag are toothbrushes, sun cream and the pill box, which has travel tablets and plasters in it. The laundry bag goes in the suitcase too, empty for now.

My rucksack is for the train: tickets, a flask and the pencil case, which has pens and playing cards in it.

Two changes. I'd rather have the plasters loose in the rucksack. And the pill box had better go in the pencil case, so the tablets are handy.`)],
    want: 'Suitcase and rucksack at the top, the pill box (tablets only) in the pencil case in the rucksack, and plasters loose there',
    check: answer(bag(
      {
        name: bare('blue suitcase', 'suitcase'),
        items: bag('walking boots', 'jumpers'),
        bags: bag(
          { name: bare('washbag'), items: bag('toothbrushes', 'sun cream'), bags: [] },
          { name: bare('laundry bag'), items: [], bags: [] },
        ),
      },
      {
        name: bare('rucksack'),
        items: bag('tickets', 'flask', 'plasters'),
        bags: [{
          name: bare('pencil case'),
          items: bag('pens', 'playing cards'),
          bags: [{ name: bare('pill box'), items: [text('travel tablets', 'tablets')], bags: [] }],
        }],
      },
    )),
  },
  {
    id: 'json.reviews',
    kind: 'json',
    title: 'Campsite reviews as a table',
    messages: [user(`Please put these campsite reviews into JSON for our committee, as a table in this shape:

{"columns": ["name", "nights", "rating", "would_return"], "rows": [["Pat", 2, 4, true]]}

One row for each review, in the same order. "nights" is a number. "rating" is their verdict on this stay as a whole: superb is 5, good is 4, okay is 3, poor is 2 and dreadful is 1. "would_return" is true or false. Use null where they don't say or haven't decided. Only the JSON.

Oona: Two nights in the bell tent. The website calls the place superb; we'd call it good. See you again in the autumn!

Teodor: Arrived Friday, left Monday. The showers were dreadful the first morning but they were fixed by lunch, and all in all it was a superb stay. We've already booked for next June.

Mrs Achterberg: My sister had told me it was good. One night was plenty. Poor from start to finish, and they won't be seeing me again.

Jamal: Stayed five nights. Last year was good, this year only okay. Can't decide whether we'd come back.

Wren: Stopped for one night on the way north. There was an owl in the trees! We got in at midnight and left at six, so that's all I can tell you.`)],
    want: 'Oona 2, 4, true; Teodor 3, 5, true; Mrs Achterberg 1, 2, false; Jamal 5, 3, null; Wren 1, null, null',
    check: answer({
      columns: ['name', 'nights', 'rating', 'would_return'],
      rows: [
        ['Oona', 2, 4, true],
        ['Teodor', 3, 5, true],
        [text('Mrs Achterberg', 'Mrs. Achterberg', 'Achterberg'), 1, 2, false],
        ['Jamal', 5, 3, null],
        ['Wren', 1, null, null],
      ],
    }),
  },
  {
    id: 'json.address',
    kind: 'json',
    title: 'A change of address form',
    messages: [
      system(`You fill in the change of address form from a customer's letter. Reply with only the JSON, with every key there:

{"customer_number": "...", "name": "...", "moving_date": "YYYY-MM-DD", "old": {"flat": "12B", "street": "5 Mill Road", "town": "...", "postcode": "..."}, "new": {"flat": "...", "street": "...", "town": "...", "postcode": "..."}, "phone": "...", "paper_bills": true}

Everything is text except "paper_bills", which is true or false. Use null for anything the letter doesn't give.`),
      user(`Dear Bramble Water,

My customer number is 00418827. We're moving house on the last Saturday of April 2027, from Flat 3, 18 Tanner Row, Wexcombe, to 7 Osier Lane. It's only round the corner, so still in Wexcombe, but the postcode there is ZX4 7QP. My mobile number isn't changing.

While I'm writing, please could you stop emailing the bills and send them through the post again?

Yours sincerely,
Hanneke Vold`),
    ],
    want: 'Moving on 2027-04-24, 00418827 kept as text, and null for the old postcode, the new flat and the phone',
    check: answer({
      customer_number: exact('00418827'),
      name: text('Hanneke Vold', 'Ms Hanneke Vold', 'Mrs Hanneke Vold'),
      moving_date: exact('2027-04-24'),
      old: { flat: text('3', 'Flat 3'), street: '18 Tanner Row', town: 'Wexcombe', postcode: null },
      new: { flat: null, street: '7 Osier Lane', town: 'Wexcombe', postcode: 'ZX4 7QP' },
      phone: null,
      paper_bills: true,
    }),
  },
  {
    id: 'json.family',
    kind: 'json',
    title: 'Three generations, nested',
    messages: [user(`I'm putting our family into a tree program that reads JSON. Each person is {"name": "Ann", "born": 1950, "children": []}, and children are people in the same shape, oldest first. First names only. "born" is a number, or null if I haven't told you enough to know it. Start with Maud, and only include her and her own descendants. Send just the JSON.

Gran is Maud, born in 1941. She had three: Peter in 1966, Ruth two years after him, and Colin, the baby of the family, though I'd have to look up his year. Ruth married Derek, who already had a boy called Marcus, born in 1989. Together Ruth and Derek had Kit in 1999 and Isla four years before that. Peter has twins, Owen and Bethan, born in 1993; Bethan is the elder by ten minutes. Colin has one daughter, Saffi, who came along eight years after Kit.`)],
    want: 'Maud, then Peter (Bethan, Owen), Ruth 1968 (Isla 1995, Kit 1999) and Colin with no year (Saffi 2007); no Derek or Marcus',
    check: answer({
      name: 'Maud',
      born: 1941,
      children: [
        { name: 'Peter', born: 1966, children: [{ name: 'Bethan', born: 1993, children: [] }, { name: 'Owen', born: 1993, children: [] }] },
        { name: 'Ruth', born: 1968, children: [{ name: 'Isla', born: 1995, children: [] }, { name: 'Kit', born: 1999, children: [] }] },
        { name: 'Colin', born: null, children: [{ name: 'Saffi', born: 2007, children: [] }] },
      ],
    }),
  },
  {
    id: 'json.signups',
    kind: 'json',
    title: 'Sorted sign-ups, each person once',
    messages: [user(`This is the sign-up sheet for the village quiz. Some people put themselves down more than once, and some wrote their surname first with a comma. Could I have it as JSON, like {"total": 2, "names": ["Jo Abbott", "Al Baker"]}? Everybody once, first name then surname with normal capitals, in alphabetical order of surname and then first name. "total" is how many people there are. Nothing but the JSON.

Ngozi Okafor
tom baptiste
Lena Marsh
Harun Yildiz
Okafor, Chidi
Grace Lindqvist
Ross Keane
Tom Baptiste
LENA MARSH
Lind, Marsha
Marsh, Adam
Petra Novak
Yildiz, Harun
Grace Linden
Rosalind Keane
Lindqvist, Grace
okafor, ngozi
Ivo Novak
Keane, Ross`)],
    want: '13 people, from Tom Baptiste to Harun Yildiz, sorted by surname: Lind, Linden, then Lindqvist',
    check: answer({
      total: 13,
      names: [
        'Tom Baptiste', 'Rosalind Keane', 'Ross Keane', 'Marsha Lind', 'Grace Linden', 'Grace Lindqvist', 'Adam Marsh',
        'Lena Marsh', 'Ivo Novak', 'Petra Novak', 'Chidi Okafor', 'Ngozi Okafor', 'Harun Yildiz',
      ].map(exact),
    }),
  },
  {
    id: 'json.messages',
    kind: 'json',
    title: 'Messages copied character for character',
    messages: [user(String.raw`Turn this chat export into JSON: an array with one object per message, like {"time": "08:30", "from": "Ali", "text": "Morning"}. When a program reads the JSON back, each text has to be exactly what was typed, down to the last character. Only the JSON, please.

[09:14] Nora: the photos are in D:\family\new\tents 📸
[09:15] Idris: it says "can't find that folder" 😕
[09:17] Nora: odd. Copy this bit, quotes and all: "D:\family\new\tents\"
[09:20] Idris: that's got it, thanks 👍`)],
    want: 'Four messages, with every quotation mark, backslash and emoji still there once the JSON is read back',
    check: answer([
      { time: exact('09:14'), from: exact('Nora'), text: exact(String.raw`the photos are in D:\family\new\tents 📸`) },
      { time: exact('09:15'), from: exact('Idris'), text: exact(`it says "can't find that folder" 😕`) },
      { time: exact('09:17'), from: exact('Nora'), text: exact(String.raw`odd. Copy this bit, quotes and all: "D:\family\new\tents\"`) },
      { time: exact('09:20'), from: exact('Idris'), text: exact(`that's got it, thanks 👍`) },
    ]),
  },
  {
    id: 'json.heating',
    kind: 'json',
    title: 'A few changes to settings',
    messages: [user(`These are the settings for our heating:

{
  "home": "Ferncliff",
  "recieve_alerts": true,
  "heating": {
    "target": 19.5,
    "times": [
      {"on": "06:30", "off": "08:00"},
      {"on": "17:00", "off": "22:30"}
    ]
  },
  "rooms": {
    "lounge": {"target": 20, "sensor": "L-04"},
    "nursery": {"target": 18.5, "sensor": "N-11"},
    "study": {"target": 17, "sensor": null}
  },
  "holiday": null,
  "updated": "2027-01-08"
}

Please make the nursery a degree warmer and have the evening heating go off an hour earlier. The study is a bedroom now, so call it "bedroom" but keep its settings. And we're away from 12 to 19 February 2027, so holiday should be an object with "from" and "to", dates written like the one that's there. Everything else has to stay exactly as it is, because the app is fussy. Send back the whole thing as JSON and nothing else.`)],
    want: 'Nursery 19.5, evening off at 21:30, study now bedroom, holiday 12 to 19 February, and all else as it was, odd spelling too',
    check: answer({
      home: exact('Ferncliff'),
      recieve_alerts: true,
      heating: {
        target: 19.5,
        times: [{ on: exact('06:30'), off: exact('08:00') }, { on: exact('17:00'), off: exact('21:30') }],
      },
      rooms: {
        lounge: { target: 20, sensor: exact('L-04') },
        nursery: { target: 19.5, sensor: exact('N-11') },
        bedroom: { target: 17, sensor: null },
      },
      holiday: { from: exact('2027-02-12'), to: exact('2027-02-19') },
      updated: exact('2027-01-08'),
    }),
  },
  {
    id: 'json.timesheet',
    kind: 'json',
    title: 'A timesheet in minutes',
    messages: [user(`Our garden charity wants timesheets as JSON, like this:

{"name": "...", "days": [{"date": "YYYY-MM-DD", "minutes": 90}], "total_minutes": 90}

Minutes are whole numbers, and days with no work are left out. Could you do this one for me? Just the JSON.

Bram Oduya, week starting Monday 28 June 2027
Mon: an hour and a quarter
Tue: 1.2 hours
Wed: off, dentist
Thu: 13:50 to 16:05, less 20 minutes for a late lunch
Fri: three lots of 25 minutes
Sat: 2h 5m`)],
    want: '75, 72, 115, 75 and 125 minutes on 28 and 29 June and 1, 2 and 3 July, 462 in all',
    check: answer({
      name: 'Bram Oduya',
      days: [
        { date: exact('2027-06-28'), minutes: 75 },
        { date: exact('2027-06-29'), minutes: 72 },
        { date: exact('2027-07-01'), minutes: 115 },
        { date: exact('2027-07-02'), minutes: 75 },
        { date: exact('2027-07-03'), minutes: 125 },
      ],
      total_minutes: 462,
    }),
  },
  {
    id: 'json.parcels',
    kind: 'json',
    title: 'What is still to arrive',
    messages: [user(`Below is what I ordered for the garden room and what has turned up since. Give me whatever hasn't arrived as JSON for the shop's claim form, like {"missing": [{"item": "cushion", "quantity": 2}]}, where quantity is how many are still to come. Only the JSON, as I'm pasting it straight in.

Ordered on 2 April:
4 folding chairs
1 round table
6 wall hooks
2 outdoor lamps
1 rug
3 large plant pots

Parcel 1, 7 April: round table, 2 folding chairs, 4 wall hooks, 1 outdoor lamp

Email from the shop, 8 April: "Sorry, your rug is out of stock and one of your large plant pots is on back order. We'll send them as soon as we can."

Parcel 2, 12 April: 3 large plant pots, 2 folding chairs, 1 outdoor lamp

Parcel 3, 20 April: rug, 2 wall hooks`)],
    want: 'An empty list, {"missing": []}: the three parcels add up to everything ordered',
    check: answer({ missing: [] }),
  },
];
