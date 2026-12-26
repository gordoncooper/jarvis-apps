import type { Tried } from '../tried';

type Obj = Record<string, unknown>;
const mini = (v: unknown) => JSON.stringify(v);
const pretty = (v: unknown) => JSON.stringify(v, null, 2);
const fence = (v: unknown, lang = 'json') => '```' + lang + '\n' + pretty(v) + '\n```';
/** The same data with every object's keys the other way round. */
const flipped = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(flipped)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, flipped(x)]))
      : v;
const without = (o: Obj, ...keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
/** A comma before the last bracket, as JavaScript allows and JSON doesn't. */
const trailing = (v: unknown) => pretty(v).replace(/\n([\]}])$/, ',\n$1');
/** One item of a list changed, or taken out. */
const swap = <T>(list: T[], i: number, ...by: T[]) => [...list.slice(0, i), ...by, ...list.slice(i + 1)];
/** Everything beyond ASCII written as \uXXXX, as Python does. */
const ascii = (v: unknown) => mini(v).replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

const recipe = [
  { amount: 2, unit: null, name: 'courgettes' },
  { amount: 275, unit: 'g', name: 'self-raising flour' },
  { amount: 0.5, unit: 'tsp', name: 'mustard powder' },
  { amount: null, unit: null, name: 'salt' },
  { amount: 3, unit: null, name: 'eggs' },
  { amount: 120, unit: 'ml', name: 'milk' },
  { amount: 4, unit: 'tbsp', name: 'olive oil' },
  { amount: 125, unit: 'g', name: 'cheddar' },
];

const milk = { item: 'milk', quantity: 3 }, chickpeas = { item: 'chickpeas', quantity: 2 };
const lemons = { item: 'lemons', quantity: 8 }, rice = { item: 'rice', quantity: 1 };

const evening = {
  title: 'First aid evening', date: '2027-03-04', start: '19:15', end: '21:00', all_day: false,
  place: 'Upstairs, Cawdale Library', bring: ['cushion to kneel on', 'pen'], link: null,
};

const bought = [
  { name: 'SANDPAPER MEDIUM', quantity: 2, each: 135 },
  { name: 'MASKING TAPE', quantity: 1, each: 195 },
  { name: 'PAINTBRUSH 75MM', quantity: 1, each: 560 },
  { name: 'WOOD FILLER', quantity: 3, each: 215 },
];
const receipt = { shop: 'MARROWBY HARDWARE', date: '2027-05-14', items: bought, discount: 167, total: 1503 };

const contact = {
  first_name: 'Catrin', last_name: 'Pugh-Lyle', phone: '07700900338', email: null, call_after: '16:30', about: 'The upright piano',
};

const rota = {
  monday: ['Asha'], tuesday: ['Asha', 'Dilys'], wednesday: ['Colm', 'Dilys'], thursday: ['Colm', 'Dilys'],
  friday: ['Asha', 'Dilys'], saturday: ['Dilys', 'Ebo', 'Fenna'], sunday: [],
};

const pillBox = { name: 'pill box', items: ['travel tablets'], bags: [] };
const fullPillBox = { ...pillBox, items: ['travel tablets', 'plasters'] };
const washbag = { name: 'washbag', items: ['toothbrushes', 'sun cream'], bags: [] };
const laundry = { name: 'laundry bag', items: [], bags: [] };
const suitcase = { name: 'blue suitcase', items: ['walking boots', 'jumpers'], bags: [washbag, laundry] };
const pencils = { name: 'pencil case', items: ['pens', 'playing cards'], bags: [pillBox] };
const rucksack = { name: 'rucksack', items: ['tickets', 'flask', 'plasters'], bags: [pencils] };

const columns = ['name', 'nights', 'rating', 'would_return'];
const rows = [
  ['Oona', 2, 4, true], ['Teodor', 3, 5, true], ['Mrs Achterberg', 1, 2, false], ['Jamal', 5, 3, null], ['Wren', 1, null, null],
];

const from = { flat: '3', street: '18 Tanner Row', town: 'Wexcombe', postcode: null };
const to = { flat: null, street: '7 Osier Lane', town: 'Wexcombe', postcode: 'ZX4 7QP' };
const move = {
  customer_number: '00418827', name: 'Hanneke Vold', moving_date: '2027-04-24', old: from, new: to,
  phone: null, paper_bills: true,
};

const person = (name: string, born: number | null | string, ...children: unknown[]) => ({ name, born, children });
const peter = person('Peter', 1966, person('Bethan', 1993), person('Owen', 1993));
const ruth = person('Ruth', 1968, person('Isla', 1995), person('Kit', 1999));
const colin = person('Colin', null, person('Saffi', 2007));
const maud = person('Maud', 1941, peter, ruth, colin);

const names = [
  'Tom Baptiste', 'Rosalind Keane', 'Ross Keane', 'Marsha Lind', 'Grace Linden', 'Grace Lindqvist', 'Adam Marsh',
  'Lena Marsh', 'Ivo Novak', 'Petra Novak', 'Chidi Okafor', 'Ngozi Okafor', 'Harun Yildiz',
];

const chat = [
  { time: '09:14', from: 'Nora', text: String.raw`the photos are in D:\family\new\tents 📸` },
  { time: '09:15', from: 'Idris', text: `it says "can't find that folder" 😕` },
  { time: '09:17', from: 'Nora', text: String.raw`odd. Copy this bit, quotes and all: "D:\family\new\tents\"` },
  { time: '09:20', from: 'Idris', text: `that's got it, thanks 👍` },
];

const heating = {
  home: 'Ferncliff',
  recieve_alerts: true,
  heating: { target: 19.5, times: [{ on: '06:30', off: '08:00' }, { on: '17:00', off: '21:30' }] },
  rooms: { lounge: { target: 20, sensor: 'L-04' }, nursery: { target: 19.5, sensor: 'N-11' }, bedroom: { target: 17, sensor: null } },
  holiday: { from: '2027-02-12', to: '2027-02-19' },
  updated: '2027-01-08',
};

const days = [
  { date: '2027-06-28', minutes: 75 }, { date: '2027-06-29', minutes: 72 }, { date: '2027-07-01', minutes: 115 },
  { date: '2027-07-02', minutes: 75 }, { date: '2027-07-03', minutes: 125 },
];
const sheet = { name: 'Bram Oduya', days, total_minutes: 462 };

export const json: Tried = {
  'json.recipe': {
    right: [
      pretty(recipe), fence(recipe), mini(flipped(recipe)), fence(recipe, ''),
      mini(recipe).replace('0.5', '0.50').replace('"cheddar"', '"Cheddar cheese"').replace('"eggs"', '"egg"'),
      `<think>Cheddar is 100 + 25.</think>\n${pretty(recipe)}`,
      pretty(recipe.map((r) => ({ ...r, name: r.name[0]!.toUpperCase() + r.name.slice(1) }))),
    ],
    wrong: [
      pretty(swap(recipe, 7, { amount: 100, unit: 'g', name: 'cheddar' })),
      pretty([...swap(recipe, 7, { amount: 100, unit: 'g', name: 'cheddar' }), { amount: 25, unit: 'g', name: 'cheddar' }]),
      pretty([...recipe, { amount: null, unit: null, name: 'walnuts' }]),
      pretty(swap(recipe, 3, { amount: 1, unit: 'tsp', name: 'salt' })),
      pretty(swap(recipe, 7, { amount: 125, unit: 'g', name: 'grated cheddar' })),
      mini(recipe).replace('"amount":275', '"amount":"275"'),
      mini(recipe).replace('0.5', '1/2'),
      mini(recipe).replace('"amount":2,"unit":null', '"amount":2,"unit":""'),
      mini(swap(recipe as unknown[], 3, { name: 'salt' })),
      mini(swap(recipe as unknown[], 3)),
      mini({ ingredients: recipe }),
      // Checked once here: a stray comma, and words round the JSON.
      trailing(recipe),
      `Here are the ingredients:\n${fence(recipe)}`,
    ],
  },
  'json.shopping': {
    right: [
      mini({ to_buy: [milk, chickpeas, lemons, rice] }),
      fence({ to_buy: [rice, lemons, chickpeas, milk] }),
      pretty(flipped({ to_buy: [milk, { item: 'Tinned chickpeas', quantity: 2 }, { item: 'Lemon', quantity: 8 }, rice] })),
      mini({ to_buy: [milk, { item: 'canned chickpeas', quantity: 2 }, lemons, rice] }),
    ],
    wrong: [
      mini({ to_buy: [{ item: 'milk', quantity: 2 }, chickpeas, lemons, rice] }),
      mini({ to_buy: [milk, { item: 'bread', quantity: 1 }, chickpeas, lemons, rice] }),
      mini({ to_buy: [milk, chickpeas, { item: 'lemons', quantity: 4 }, rice] }),
      mini({ to_buy: [milk, { item: 'chickpeas', quantity: 3 }, lemons, rice] }),
      mini({ to_buy: [milk, chickpeas, { item: 'kitchen roll', quantity: 0 }, lemons, rice] }),
      mini({ to_buy: [milk, chickpeas, lemons, rice, { item: 'foil', quantity: 1 }] }),
      mini({ to_buy: [milk, chickpeas, lemons, { item: 'rice', quantity: null }] }),
      mini({ to_buy: [{ item: 'milk', quantity: '3' }, chickpeas, lemons, rice] }),
      mini([milk, chickpeas, lemons, rice]),
    ],
  },
  'json.first-aid': {
    right: [
      pretty(evening), fence(evening), mini(flipped(evening)),
      mini({ ...evening, title: 'First-aid training', place: 'Cawdale Library (upstairs)', bring: ['a pen', 'a cushion'] }),
      mini({ ...evening, bring: ['cushion (to kneel on)', 'pen'] }),
      mini({ ...evening, bring: ['a cushion for your knees', 'a pen'] }),
    ],
    wrong: [
      pretty({ ...evening, date: '2027-02-25' }),
      pretty({ ...evening, date: '2027-03-01' }),
      pretty({ ...evening, date: '4 March 2027' }),
      pretty({ ...evening, start: '18:45', end: '20:30' }),
      pretty({ ...evening, start: '7:15 pm' }),
      pretty({ ...evening, end: '20:45' }),
      pretty({ ...evening, bring: ['cushion', 'pen', 'tea'] }),
      pretty({ ...evening, bring: 'cushion, pen' }),
      pretty({ ...evening, bring: ['cushion and pen'] }),
      pretty({ ...evening, link: 'https://cawdale.example/slides' }),
      pretty({ ...evening, link: 'null' }),
      pretty({ ...evening, all_day: 'false' }),
      pretty({ ...evening, place: 'Hall' }),
      pretty(without(evening, 'link')),
      `${fence(evening)}\nThe link will follow from Linus.`,
    ],
  },
  'json.receipt': {
    right: [
      pretty(receipt), fence(receipt), mini(flipped(receipt)),
      mini({ ...receipt, shop: 'Marrowby Hardware', items: [...bought].reverse() }),
      mini(receipt).replace('1503', '1503.0'),
      mini({ ...receipt, items: swap(bought, 0, { name: 'Sandpaper Medium', quantity: 2, each: 135 }) }),
    ],
    wrong: [
      pretty({ ...receipt, items: [...bought, { name: 'PAINTBRUSH 50MM', quantity: 1, each: 420 }] }),
      pretty({ ...receipt, items: swap(bought, 3, { name: 'WOOD FILLER', quantity: 3, each: 645 }) }),
      pretty({ ...receipt, items: swap(bought, 0, { name: 'SANDPAPER MEDIUM', quantity: 2, each: 270 }) }),
      pretty({ ...receipt, items: swap(bought, 2, { name: 'PAINTBRUSH 50MM', quantity: 1, each: 420 }) }),
      pretty({ ...receipt, items: swap(bought, 0, { name: 'Medium sandpaper', quantity: 2, each: 135 }) }),
      pretty({ ...receipt, total: 1670 }),
      pretty({ ...receipt, total: 2000 }),
      pretty({ ...receipt, discount: 10 }),
      pretty({ ...receipt, discount: -167 }),
      pretty({ ...receipt, total: 15.03, discount: 1.67 }),
      pretty({ ...receipt, total: '1503' }),
      pretty({ ...receipt, date: '14/05/2027' }),
      pretty(without(receipt, 'discount')),
      pretty({ ...receipt, change: 497 }),
    ],
  },
  'json.voicemail': {
    right: [
      mini(contact), fence(contact), pretty(flipped(contact)),
      mini({ ...contact, about: "Asking about the upright piano that's for sale" }),
      mini({ ...contact, about: 'Wants the upright piano you want to sell' }),
    ],
    wrong: [
      mini({ ...contact, phone: '07700900142' }),
      mini({ ...contact, phone: '0770090038' }),
      mini({ ...contact, phone: '07700 900338' }),
      mini({ ...contact, phone: 7700900338 }),
      mini({ ...contact, phone: ['07700900142', '07700900338'] }),
      mini({ ...contact, about: 'Selling an upright piano' }),
      mini({ ...contact, about: 'She is selling her upright piano and wants a call back' }),
      mini({
        ...contact,
        about: 'Catrin is ringing about the upright piano you have for sale. She would rather you rang than emailed, and her husband might pick up.',
      }),
      mini({ ...contact, first_name: 'Emrys' }),
      mini({ ...contact, first_name: 'Katrin' }),
      mini({ ...contact, last_name: 'Pugh Lyle' }),
      mini({ ...contact, email: 'catrin@pugh-lyle.example' }),
      mini({ ...contact, email: '' }),
      mini(without(contact, 'email')),
      mini({ ...contact, call_after: '04:30' }),
      mini({ ...contact, call_after: 'half past four' }),
    ],
  },
  'json.rota': {
    right: [
      pretty(rota), fence(rota), mini(flipped(rota)),
      mini({ ...rota, saturday: ['Fenna', 'Dilys', 'Ebo'], tuesday: ['Dilys', 'Asha'] }),
    ],
    wrong: [
      pretty({ ...rota, tuesday: ['Colm', 'Dilys'], wednesday: ['Asha', 'Dilys'] }),
      pretty({ ...rota, wednesday: ['Asha', 'Colm', 'Dilys'] }),
      pretty({ ...rota, sunday: ['Ebo'] }),
      pretty({ ...rota, saturday: ['Dilys', 'Fenna'] }),
      pretty({ ...rota, saturday: ['Ebo', 'Fenna'] }),
      pretty({ ...rota, sunday: ['Fenna'] }),
      pretty({ ...rota, sunday: null }),
      pretty({ ...rota, sunday: [''] }),
      pretty({ ...rota, monday: 'Asha' }),
      pretty({ ...rota, monday: ['Asha', 'Dilys'] }),
      pretty(without(rota, 'sunday')),
      pretty(rota).replace('"monday"', '"Monday"'),
    ],
  },
  'json.packing': {
    right: [
      pretty([suitcase, rucksack]), fence([suitcase, rucksack]), mini(flipped([rucksack, suitcase])),
      mini([{ ...suitcase, name: 'Blue suitcase', bags: [laundry, washbag] }, { ...rucksack, items: ['plasters', 'a flask', 'tickets'] }]),
      mini([{ ...suitcase, name: 'Suitcase' }, { ...rucksack, name: 'Rucksack' }]),
    ],
    wrong: [
      pretty([{ ...suitcase, bags: [{ ...washbag, bags: [pillBox] }, laundry] }, { ...rucksack, bags: [{ ...pencils, bags: [] }] }]),
      pretty([suitcase, { ...rucksack, items: ['tickets', 'flask'], bags: [{ ...pencils, bags: [fullPillBox] }] }]),
      pretty([suitcase, { ...rucksack, bags: [{ ...pencils, bags: [fullPillBox] }] }]),
      pretty([suitcase, { ...rucksack, bags: [{ ...pencils, bags: [] }, pillBox] }]),
      pretty([{ ...suitcase, name: 'the blue suitcase', bags: [{ ...washbag, name: 'the washbag' }, laundry] }, rucksack]),
      pretty([suitcase, { ...rucksack, name: 'my rucksack' }]),
      pretty([{ ...suitcase, bags: [washbag] }, rucksack]),
      pretty([{ ...suitcase, items: ['walking boots', 'jumpers', 'laundry bag'], bags: [washbag] }, rucksack]),
      pretty([suitcase, rucksack, laundry]),
      pretty([{ ...suitcase, bags: [washbag, { name: 'laundry bag' }] }, rucksack]),
      pretty([{ ...suitcase, bags: [{ name: 'washbag', items: washbag.items }, laundry] }, rucksack]),
      pretty([{ ...suitcase, bags: [{ ...washbag, bags: null }, laundry] }, rucksack]),
      pretty({ bags: [suitcase, rucksack] }),
    ],
  },
  'json.reviews': {
    right: [
      mini({ columns, rows }), fence({ columns, rows }), pretty({ rows, columns }),
      mini({ columns, rows: swap(rows, 2, ['Achterberg', 1, 2, false]) }),
      mini({ columns, rows: swap(rows, 2, ['Mrs. Achterberg', 1, 2, false]) }),
    ],
    wrong: [
      mini({ columns, rows: swap(rows, 0, ['Oona', 2, 5, true]) }),
      mini({ columns, rows: swap(rows, 1, ['Teodor', 3, 1, true]) }),
      mini({ columns, rows: swap(rows, 1, ['Teodor', 4, 5, true]) }),
      mini({ columns, rows: swap(rows, 2, ['Mrs Achterberg', 1, 4, false]) }),
      mini({ columns, rows: swap(rows, 3, ['Jamal', 5, 4, null]) }),
      mini({ columns, rows: swap(rows, 3, ['Jamal', 5, 3, false]) }),
      mini({ columns, rows: swap(rows, 4, ['Wren', 1, 4, null]) }),
      mini({ columns, rows: swap(rows, 4, ['Wren', 1, null, false]) }),
      mini({ columns, rows: swap(rows, 4, ['Wren', 1, null]) }),
      mini({ columns, rows: swap(rows, 4) }),
      mini({ columns, rows: swap(rows, 0, ['Oona', '2', '4', true]) }),
      mini({ columns, rows: swap(rows, 0, ['Oona', 2, 4, 'yes']) }),
      mini({ columns, rows: rows.map(([name, nights, rating, would_return]) => ({ name, nights, rating, would_return })) }),
    ],
  },
  'json.address': {
    right: [
      pretty(move), fence(move), mini(flipped(move)),
      mini({ ...move, name: 'Ms Hanneke Vold', old: { ...from, flat: 'Flat 3' } }),
    ],
    wrong: [
      pretty({ ...move, old: { ...from, postcode: 'ZX4 7QP' } }),
      pretty({ ...move, old: { ...from, postcode: '' } }),
      pretty({ ...move, old: without(from, 'postcode') }),
      pretty({ ...move, new: { ...to, flat: '3' } }),
      pretty({ ...move, new: { ...to, town: null } }),
      pretty({ ...move, moving_date: '2027-04-30' }),
      pretty({ ...move, moving_date: '2027-04-25' }),
      pretty({ ...move, moving_date: '24/04/2027' }),
      mini(move).replace('"00418827"', '418827'),
      pretty({ ...move, customer_number: '418827' }),
      mini(move).replace('"00418827"', '00418827'),
      pretty({ ...move, phone: 'unchanged' }),
      pretty({ ...move, paper_bills: false }),
      pretty({ ...move, paper_bills: 'true' }),
      pretty(without(move, 'phone')),
    ],
  },
  'json.family': {
    right: [mini(maud), fence(maud), pretty(flipped(maud)), `\n\n${pretty(maud)}\n`],
    wrong: [
      pretty({ ...maud, children: [person('Peter', 1966, person('Owen', 1993), person('Bethan', 1993)), ruth, colin] }),
      pretty({ ...maud, children: [peter, person('Ruth', 1968, person('Kit', 1999), person('Isla', 1995)), colin] }),
      pretty({ ...maud, children: [peter, person('Ruth', 1968, person('Isla', 1995), person('Kit', 1995)), colin] }),
      pretty({ ...maud, children: [peter, person('Ruth', 1968, person('Marcus', 1989), ...ruth.children), colin] }),
      pretty({ ...maud, children: [peter, ruth, person('Colin', 1970, person('Saffi', 2007))] }),
      pretty({ ...maud, children: [peter, ruth, person('Colin', null, person('Saffi', 2003))] }),
      pretty({ ...maud, children: [peter, ruth, person('Colin', null, person('Saffi', null))] }),
      pretty({ ...maud, children: [peter, ruth, without(colin, 'born')] }),
      pretty({ ...maud, children: [person('Peter', '1966', ...peter.children), ruth, colin] }),
      mini(maud).replace('"born":1999,"children":[]', '"born":1999'),
      pretty([maud]),
    ],
  },
  'json.signups': {
    right: [mini({ total: 13, names }), fence({ total: 13, names }), pretty({ names, total: 13 })],
    wrong: [
      pretty({ total: 19, names }),
      pretty({ total: 12, names }),
      pretty({ total: '13', names }),
      pretty({ total: 13, names: [...names].sort() }),
      pretty({ total: 13, names: swap(swap(names, 1, 'Ross Keane'), 2, 'Rosalind Keane') }),
      pretty({ total: 13, names: swap(swap(names, 4, 'Grace Lindqvist'), 5, 'Grace Linden') }),
      pretty({ total: 13, names: swap(swap(names, 8, 'Petra Novak'), 9, 'Ivo Novak') }),
      pretty({ total: 12, names: swap(names, 4) }),
      pretty({ total: 14, names: swap(names, 7, 'Lena Marsh', 'LENA MARSH') }),
      pretty({ total: 13, names: swap(names, 0, 'tom baptiste') }),
      pretty({ total: 13, names: swap(names, 10, 'Okafor, Chidi') }),
      pretty({ names }),
    ],
  },
  'json.messages': {
    right: [
      pretty(chat), fence(chat), mini(flipped(chat)), ascii(chat),
      String.raw`[{"time":"09:14","from":"Nora","text":"the photos are in D:\\family\\new\\tents \ud83d\udcf8"},
{"time":"09:15","from":"Idris","text":"it says \"can't find that folder\" 😕"},
{"time":"09:17","from":"Nora","text":"odd. Copy this bit, quotes and all: \"D:\\family\\new\\tents\\\""},
{"time":"09:20","from":"Idris","text":"that\u0027s got it, thanks 👍"}]`,
    ],
    wrong: [
      mini(chat).replaceAll('\\\\', '\\'),
      mini(chat).replace('D:\\\\family\\\\new\\\\tents 📸', 'D:\\family\\new\\tents 📸'),
      mini(chat).replace('tents\\\\\\"', 'tents\\"'),
      mini(chat).replace('tents\\\\\\"', 'tents\\\\"'),
      mini(chat).replaceAll('\\\\', '\\\\\\\\'),
      mini(chat).replaceAll('\\\\', '/'),
      mini(chat).replaceAll('\\"', "'"),
      mini(chat).replaceAll('\\"', '"'),
      mini(chat).replace("can't", 'can’t'),
      mini(chat).replaceAll(/ [📸😕👍]/gu, ''),
      mini(chat).replace('odd. Copy', 'Odd. Copy'),
      mini(chat).replaceAll('"time":"', '"time":"[').replaceAll('","from"', ']","from"'),
      mini(chat.slice(0, 3)),
    ],
  },
  'json.heating': {
    right: [pretty(heating), fence(heating), mini(flipped(heating)), mini(heating).replace('"target":20,', '"target":20.0,')],
    wrong: [
      pretty({ ...heating, rooms: { ...heating.rooms, nursery: { target: 18.5, sensor: 'N-11' } } }),
      pretty({ ...heating, heating: { ...heating.heating, target: 20.5 } }),
      pretty({ ...heating, heating: { ...heating.heating, times: [{ on: '06:30', off: '07:00' }, { on: '17:00', off: '21:30' }] } }),
      pretty({ ...heating, heating: { ...heating.heating, times: [{ on: '06:30', off: '08:00' }, { on: '16:00', off: '21:30' }] } }),
      pretty({ ...heating, heating: { ...heating.heating, times: [{ on: '06:30', off: '08:00' }, { on: '17:00', off: '23:30' }] } }),
      pretty({ ...heating, rooms: { ...heating.rooms, study: { target: 17, sensor: null } } }),
      pretty({ ...heating, rooms: { ...without(heating.rooms, 'bedroom'), study: { target: 17, sensor: null } } }),
      pretty({ ...heating, rooms: { ...heating.rooms, bedroom: { target: 17 } } }),
      pretty({ ...heating, rooms: { ...heating.rooms, bedroom: { target: 18, sensor: 'B-01' } } }),
      pretty(heating).replace('recieve', 'receive'),
      pretty({ ...heating, updated: '2027-02-12' }),
      pretty({ ...heating, holiday: { from: '12 February 2027', to: '19 February 2027' } }),
      pretty({ ...heating, holiday: { from: '2027-02-12', to: '2027-02-18' } }),
      pretty({ ...heating, holiday: true }),
      pretty({ ...heating, recieve_alerts: 'true' }),
      pretty({ holiday: heating.holiday, rooms: { nursery: { target: 19.5 } } }),
    ],
  },
  'json.timesheet': {
    right: [pretty(sheet), fence(sheet), mini(flipped(sheet)), `<think>75 + 72 + 115 + 75 + 125 = 462</think>${mini(sheet)}`],
    wrong: [
      pretty({ ...sheet, days: swap(days, 1, { date: '2027-06-29', minutes: 80 }), total_minutes: 470 }),
      pretty({ ...sheet, days: swap(days, 1, { date: '2027-06-29', minutes: 62 }), total_minutes: 452 }),
      pretty({ ...sheet, days: swap(days, 2, { date: '2027-07-01', minutes: 135 }), total_minutes: 482 }),
      pretty({ ...sheet, days: swap(days, 3, { date: '2027-07-02', minutes: 25 }), total_minutes: 412 }),
      pretty({ ...sheet, days: swap(days, 0, { date: '2027-06-28', minutes: 65 }), total_minutes: 452 }),
      pretty({ ...sheet, days: [...days.slice(0, 2), { date: '2027-06-30', minutes: 0 }, ...days.slice(2)] }),
      pretty({ ...sheet, days: days.map((d, i) => ({ ...d, date: `2027-06-${28 + i}` })) }),
      pretty({ ...sheet, days: swap(days, 2, { date: '2027-06-31', minutes: 115 }) }),
      pretty({ ...sheet, total_minutes: 452 }),
      pretty({ ...sheet, total_minutes: 7.7 }),
      pretty({ ...sheet, total_minutes: '462' }),
      mini(sheet).replace('462', '75+72+115+75+125'),
      pretty(without(sheet, 'total_minutes')),
    ],
  },
  'json.parcels': {
    right: ['{"missing": []}', '```json\n{\n  "missing": []\n}\n```', '{"missing":[]}', '{\n  "missing": [\n  ]\n}'],
    wrong: [
      mini({ missing: [{ item: 'rug', quantity: 1 }] }),
      mini({ missing: [{ item: 'rug', quantity: 1 }, { item: 'large plant pot', quantity: 1 }] }),
      mini({ missing: [{ item: 'large plant pots', quantity: 1 }] }),
      mini({ missing: [{ item: 'folding chairs', quantity: 2 }] }),
      mini({ missing: [{ item: 'wall hooks', quantity: 2 }] }),
      mini({ missing: [{ item: 'rug', quantity: 0 }] }),
      mini({ missing: null }),
      mini({ missing: [null] }),
      '[]',
      '{}',
      '{"missing": [],}',
      'Everything has arrived, so nothing is missing.',
      'Everything has arrived.\n\n{"missing": []}',
    ],
  },
};
