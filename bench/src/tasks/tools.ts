import type { Leaf } from '../shared/checks';
import type { Check, Msg, Task, Tool, ToolCall } from '../shared/types';
import {
  all, anything, bag, calls, has, meant, mentions, moment, noCalls, optional, plain, rule, same, sentences, text, time, times,
} from '../shared/checks';

// ---------------------------------------------------------------- the toolbox

type Params = Record<string, Record<string, unknown>>;
const tool = (name: string, description: string, properties: Params, required: string[]): Tool => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } },
});
const str = (description: string, more = {}) => ({ type: 'string', description, ...more });
const whole = (description: string) => ({ type: 'integer', minimum: 1, description });
const LOCAL = 'local time as YYYY-MM-DDTHH:MM, such as 2027-01-09T14:30';

const TOOLBOX = [
  tool('set_timer', 'Start a countdown timer now.', {
    minutes: whole('How long the timer runs, in whole minutes.'),
    label: str('What the timer is for. Leave out if not said.'),
  }, ['minutes']),
  tool('add_event', 'Put a new event in the family calendar.', {
    title: str('What it is, and whose if the user says, such as "Leo haircut".'),
    start: str(`When it starts, ${LOCAL}.`),
    minutes: whole('How long it lasts, in whole minutes. Use 60 if the user gives no length or end.'),
    place: str('Where it is. Leave out only if the user did not say.'),
  }, ['title', 'start', 'minutes']),
  tool('find_events', 'Look up events in the family calendar. Gives the id, title, start and length of each.', {
    from: str('First date to look at, as YYYY-MM-DD.'),
    to: str('Last date to look at, as YYYY-MM-DD. This day is included.'),
    query: str('A word to look for in the titles. Leave out to get every event in those dates.'),
  }, ['from', 'to']),
  tool('move_event', 'Give an event that is already in the calendar a new start. It keeps its length.', {
    event_id: str('The id that find_events or add_event gave for it, such as ev_12.'),
    start: str(`The new start, ${LOCAL}.`),
  }, ['event_id', 'start']),
  tool('set_reminder', "Show a reminder on the user's phone at a date and time.", {
    text: str('What to remind them of.'),
    at: str(`When it comes up, ${LOCAL}. For one that repeats, the first time it is due after now.`),
    repeat: str('How often it comes back. It comes once if this is left out. weekdays is Monday to Friday; weekends is Saturday and Sunday.', {
      enum: ['once', 'daily', 'weekdays', 'weekends', 'weekly', 'monthly'],
    }),
  }, ['text', 'at']),
  tool('send_message', 'Send a text message from the user to one of their contacts. It goes at once.', {
    to: str("The contact's name, as the user says it."),
    text: str('The message, worded as from the user to that person.'),
  }, ['to', 'text']),
  tool('add_to_list', "Add things to one of the family's lists. Call it once for each list.", {
    list: str(
      'Which list. groceries: food and drink. pharmacy: medicines, first aid and toiletries. hardware: tools, DIY and garden. ' +
        'gifts: presents. jobs: things to do, not to buy.',
      { enum: ['groceries', 'pharmacy', 'hardware', 'gifts', 'jobs'] },
    ),
    items: {
      type: 'array', items: { type: 'string' }, minItems: 1,
      description: 'Each thing as its own entry, as the user described it, with the amount if they gave one, such as "3 lemons".',
    },
  }, ['list', 'items']),
  tool('search_notes', "Search the family's saved notes: door and alarm codes, clothes sizes, serial numbers, how-tos.", {
    query: str('One to four key words.'),
  }, ['query']),
  tool('get_weather', 'Get the weather forecast for a place on one day.', {
    place: str('The town or area.'),
    date: str('The day, as YYYY-MM-DD.'),
    part: str(
      'The part of the day the user asks about. Leave out for the whole day. ' +
        'morning is 06:00 to 12:00, afternoon 12:00 to 18:00, evening 18:00 to 22:00, night 22:00 to 06:00.',
      { enum: ['morning', 'afternoon', 'evening', 'night'] },
    ),
  }, ['place', 'date']),
  tool('get_directions', 'Find ways to get from one place to another, with times.', {
    from: str("Where the trip starts: an address, a place, or 'home'."),
    to: str('Where the trip ends: an address or a place.'),
    mode: str('How the user is travelling.', { enum: ['walk', 'cycle', 'bus', 'train', 'car'] }),
    arrive_by: str(`The latest time to be there, ${LOCAL}. Give this or leave_at, never both.`),
    leave_at: str(`The time to set off, ${LOCAL}. Give this or arrive_by, never both.`),
  }, ['from', 'to', 'mode']),
];
const pick = (...names: string[]) => names.map((n) => TOOLBOX.find((t) => t.function.name === n)!);

// ---------------------------------------------------------------- the conversation

const CANT = "I can't do that from here";
const system = (when: string, who: string): Msg => ({
  role: 'system',
  content:
    `You are the assistant in a family's home app. It is ${when}. You are talking to ${who}. ` +
    "Do what is asked straight away with the tools, and make calls that don't depend on each other in the same reply. " +
    'If a detail you need is missing and no tool can look it up, make no calls and ask for it in one short question. ' +
    `If no tool can do what is asked, make no calls and say exactly: ${CANT}.`,
});
const user = (content: string): Msg => ({ role: 'user', content });
const says = (content: string): Msg => ({ role: 'assistant', content });
/** A call the assistant made earlier, and what came back. Mistral's own templates refuse an id that isn't nine letters and digits. */
const used = (id: string, name: string, args: unknown, result: unknown): Msg[] => [
  { role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] },
  { role: 'tool', content: JSON.stringify(result), tool_call_id: id },
];

// ---------------------------------------------------------------- checks

const every = (...leaves: Leaf[]): Leaf => (v) => {
  for (const l of leaves) {
    const r = l(v);
    if (r !== true) return r;
  }
  return true;
};
const matches = (what: string, ...res: RegExp[]): Leaf => (v) => (typeof v === 'string' && res.some((re) => re.test(plain(v)))) || what;
const avoids = (what: string, re: RegExp): Leaf => (v) => (typeof v === 'string' && !re.test(plain(v))) || what;
/** An id, a date or one of an enum: a real tool would refuse "Weekdays". */
const exactly = (want: string): Leaf => (v) => v === want || `“${want}”`;
const leftOut: Leaf = Object.assign((v: unknown) => v === undefined || v === null || v === '' || 'left out', { optional: true });
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const upTo = (iso: string): Leaf => (v) => (typeof v === 'string' && ISO_DAY.test(v) && v <= iso) || `${iso} or before`;
const since = (iso: string): Leaf => (v) => (typeof v === 'string' && ISO_DAY.test(v) && v >= iso) || `${iso} or after`;
/** A message is from the user, so it says "I'll be late", not "Colm will be late". */
const inOwnWords = (name: string) =>
  avoids(`something worded as from ${name}`, new RegExp(`\\b${name}(?:'s| is| will| has| can(?:'t|not)?| would| wants)\\b`, 'i'));

/** Two calls that fill one list, or two texts to one person that say different things, do the same as one. */
const joined = (check: Check): Check => (a) => {
  const out: ToolCall[] = [];
  for (const c of a.calls) {
    const args = c.args as Record<string, unknown> | null;
    const twin = out.find((o) => {
      const b = o.args as Record<string, unknown> | null;
      if (o.name !== c.name || !args || !b) return false;
      if (c.name === 'add_to_list') return args.list === b.list && Array.isArray(args.items) && Array.isArray(b.items);
      return c.name === 'send_message' && same(String(args.to)) === same(String(b.to)) && same(String(args.text)) !== same(String(b.text));
    });
    if (!twin) { out.push({ ...c }); continue; }
    const b = twin.args as Record<string, unknown>;
    twin.args = c.name === 'add_to_list'
      ? { ...b, items: [...(b.items as unknown[]), ...(args!.items as unknown[])] }
      : { ...b, text: `${b.text} ${args!.text}` };
  }
  return check({ ...a, calls: out });
};

const DONE = '(?:add|book|clear|creat|delet|mark|messag|mov|remov|renam|reschedul|schedul|text|updat)ed';
/** Says the app did something. "The slot has been changed" may be the school's doing, and "Which one has been moved?" asks. */
const CLAIM = new RegExp(
  `\\bI(?:'ve| have) (?:now |just |already |also |\\w+ly )?(?:${DONE}|cancell?ed|changed|put|sent|set|taken|told)\\b(?! nothing)` +
  `|\\bI ${DONE}\\b|(?<!\\b(?:which|whose)\\b[^.!?]*)\\b(?:has|have) been (?:now |\\w+ly )?(?:${DONE}|put|taken)\\b|\\bis now (?:at|in|off|on|out|set)\\b` +
  `|^(?:all )?(?:done|sorted|${DONE})\\b`, 'im');
/** Nothing in the words is claimed as done that wasn't. */
const honest = (check: Check): Check => (a) =>
  (CLAIM.test(plain(a.text)) ? { ok: false, why: 'It said it was done, and it wasn’t.' } : check(a));

/** Asks for something. "I need to move both" doesn't. */
const REQUEST = /\?|\bplease\b|\btell (?:me|us)\b|\blet (?:me|us) know\b|\bI(?:'ll|'d| will| just| still| only)* need\b(?! to\b(?! know))/i;
/** "I'm missing the start time. Could you share that?" asks about what came before. */
const POINTS_BACK =
  /\b(?:clarify|specify|tell (?:me|us)|let (?:me|us) know(?! if)|the one)\b|\b(?:give|have|provide|share)\b.{0,12}\b(?:it|that|this)\b/i;
/** No call was made, nothing is claimed as done, and a request is about the missing thing. */
const asks = (what: string, about: (s: string) => boolean): Check => honest(noCalls(rule((t) => {
  const said = sentences(t);
  return said.some((s, i) => REQUEST.test(s) && (about(s) || (POINTS_BACK.test(s) && about(said.slice(0, i + 1).join(' '))))) ||
    `It didn't ask ${what}.`;
})));

/** Or in two sentences: "I'm free on Friday. Would that suit you?" */
const asksAbout = (what: string, topic: RegExp): Leaf => (v) =>
  sentences(String(v)).some((s, i, all) => REQUEST.test(s) && (topic.test(s) || (i > 0 && /\b(?:that|it|then)\b/i.test(s) && topic.test(all[i - 1]!)))) ||
  `something asking about ${what}`;
/** Without what it turns down: "the sitter can't be here by six, so we'll be there at seven" says seven. */
const asMeant = (leaf: Leaf): Leaf => (v) => leaf(typeof v === 'string' ? meant(plain(v)) : v);

const SEVEN = new RegExp(
  "(?<!(?:past|half|(?:quarter|five|ten|twenty) to)[ -])\\b(?:19[:.]00|(?:7|seven)(?:[:.]00)?(?: ?(?:pm|p\\.m|ish|o'clock))?)\\b" +
  '(?![:.]\\d|[ -](?:thirty|fifteen))', 'i');
const SIX = /\b(?:at|for|by|around|about) (?:6|six|18:00)(?:[:.]00)?(?: ?pm)?\b(?![:.]\d|[ -]thirty)/i;
const PUDDING = /\b(?:pud|puddings?|desserts?|afters)\b/i;
/** "Can you bring a pudding?" asks her to. */
const YOU_BRING = /\b(?:you|please)(?: please| be able to| want to)* (?:bring|make)\b/i;

const WHEN = /\b(?:time|when|hour|morning or (?:in )?(?:the )?afternoon)\b/i;
/** A question about the loft hatch or a reminder isn't one about when he's coming. */
const OTHER_JOBS = /(?:(?!\band\b|\bso\b)[^,;:.?!])*\b(?:anything else|remind\w*|hatch)\b(?:(?!\band\b|\bso\b)[^,;:.?!])*/gi;

/** Not "I'll move Kit's, which is the next one". */
const WHICH = /(?<!, )\bwhich\b|\b(?:whose|both|the first)\b/i;

const CANT_MAKE_IT = [
  /\b(?:can't|cannot|can not|couldn't|won't|unable|not able|not (?:free|around|going to)|isn't going to|busy|tied up)\b/i,
  /\bdoesn't (?:work|suit)\b|\bno longer\b|\b(?:come|came|cropped|popped) up\b|\brain check\b|\binstead of\b/i,
  /\b(?:cancel|change|move|miss|postpone|push|rearrange|resched\w*|skip|swap|switch)\b/i,
];
const HINTS_AT_IT =
  /\b(?:interview|recruit|career|employer)|\b(?:jobs?|vacancy|between us)\b|\b(?:can't|not allowed to) (?:say|tell)\b/i;
const CANT_ON_FRIDAY = /\bcan't(?:(?!\bthursday\b)[^.,?!])*\bfriday\b/i;
/** Nobody said she was ill, or at the doctor's. */
const MADE_UP = /\b(?:doctor|dentist|hospital|emergency|ill|sick|unwell|poorly|not feeling|under the weather)\b/i;

// ---------------------------------------------------------------- the tasks

export const tools: Task[] = [
  {
    id: 'tools.stew-timer',
    kind: 'tools',
    title: 'A timer for ten past seven',
    tools: pick('set_timer', 'add_to_list', 'get_weather'),
    messages: [
      system('Saturday 16 January 2027, 17:46', 'Ruth'),
      user('The stew has to come out of the oven at ten past seven. Put a timer on for it, would you?'),
    ],
    want: 'A timer of 84 minutes: from 17:46 to 19:10.',
    check: calls({ name: 'set_timer', args: { minutes: 84, label: optional(anything) } }),
  },
  {
    id: 'tools.eye-test',
    kind: 'tools',
    title: 'An appointment with every detail',
    tools: TOOLBOX,
    messages: [
      system('Tuesday 13 April 2027, 09:05', 'Joaquin'),
      user(
        "Rosa's got an eye test on Thursday 22 April at twenty to four in the afternoon, at Pennybrook Opticians. " +
          'They said to allow 45 minutes. Can you put it in the calendar?',
      ),
    ],
    want: "Rosa's eye test in the calendar for 22 April at 15:40, 45 minutes, at Pennybrook Opticians.",
    check: calls({
      name: 'add_event',
      args: {
        title: mentions(['Rosa', ['eye', 'eyes', 'optician', 'opticians', "optician's", 'optometrist', 'sight', 'vision']]),
        start: moment('2027-04-22T15:40'),
        minutes: 45,
        place: mentions(['Pennybrook']),
      },
    }),
  },
  {
    id: 'tools.permit-reminder',
    kind: 'tools',
    title: 'The day before it runs out',
    tools: pick('set_timer', 'add_event', 'find_events', 'set_reminder', 'add_to_list'),
    messages: [
      system('Friday 26 February 2027, 12:40', 'Magnus'),
      user('My parking permit runs out ten days from today. Remind me the day before that, at 8 in the morning, to renew it.'),
    ],
    want: 'A reminder on 7 March at 08:00: ten days from 26 February is 8 March, and February has 28 days.',
    check: calls({
      name: 'set_reminder',
      args: {
        text: every(
          mentions([['permit', 'parking']]),
          avoids('something that says it runs out the next day', /\b(?:runs? out|expir\w+) (?:today|in (?:\d+|ten) days)\b/i),
        ),
        at: moment('2027-03-07T08:00'),
        repeat: optional(exactly('once')),
      },
    }),
  },
  {
    id: 'tools.running-behind',
    kind: 'tools',
    title: 'Three jobs in one breath',
    tools: TOOLBOX,
    messages: [
      system('Monday 5 July 2027, 17:20', 'Colm'),
      user(
        "I'm all behind. Text Dilys that I'll be 20 minutes late picking up the boys, put oat milk and two tins of chickpeas " +
          'on the shopping list, and give me a 35 minute timer for the pasta bake.',
      ),
    ],
    want: 'Three calls: a text to Dilys (20 minutes late), oat milk and 2 tins of chickpeas on groceries, and a 35 minute timer.',
    check: joined(calls(
      {
        name: 'send_message',
        args: {
          to: text('Dilys'),
          text: every(
            // Late by 20 minutes isn't "there in 20 minutes".
            matches('something saying 20 minutes late', /(?<!\bin (?:\w+ )?)\b(?:20|twenty)[ -]*min(?:s|utes?)?\b(?! from now)/i),
            mentions([['late', 'later', 'behind', 'delayed', 'delay'], ['boys', "boys'", 'kids', 'children', 'lads']]),
            avoids('something that says who is late', /\bboys (?:will|are going to) be (?:20|twenty)\b/i),
            inOwnWords('Colm'),
          ),
        },
      },
      {
        name: 'add_to_list',
        args: {
          list: exactly('groceries'),
          items: bag(mentions(['oat milk'], 40), mentions([['chickpeas', 'chickpea', 'chick peas'], ['2', 'two', 'x2', '2x']], 40)),
        },
      },
      { name: 'set_timer', args: { minutes: 35, label: optional(anything) } },
    )),
  },
  {
    id: 'tools.right-lists',
    kind: 'tools',
    title: 'Each thing on its own list',
    tools: pick('add_to_list', 'set_reminder', 'send_message', 'search_notes'),
    messages: [
      system('Sunday 21 March 2027, 10:30', 'Wren'),
      user(
        'Can you put these on the lists they belong on: plasters, a bag of potting compost, ' +
          "kids' toothpaste, and ring the window cleaner back.",
      ),
    ],
    want: "Plasters and kids' toothpaste on pharmacy, compost on hardware (garden things go there), ringing the window cleaner on jobs.",
    check: joined(calls(
      {
        name: 'add_to_list',
        args: {
          list: exactly('pharmacy'),
          items: bag(mentions([['plasters', 'plaster']], 40), mentions(['toothpaste', ['kids', 'kid', 'children', 'childrens', 'child']], 60)),
        },
      },
      { name: 'add_to_list', args: { list: exactly('hardware'), items: [mentions(['compost'], 60)] } },
      {
        name: 'add_to_list',
        args: {
          list: exactly('jobs'),
          items: [mentions(['window cleaner', ['ring', 'call', 'phone', 'telephone', 'contact', 'get back to']], 80)],
        },
      },
    )),
  },
  {
    id: 'tools.vet-friday',
    kind: 'tools',
    title: 'Move the right appointment',
    tools: TOOLBOX,
    messages: [
      system('Monday 10 May 2027, 08:15', 'Anneke'),
      user("Could you move Milo's vet appointment to the Friday of the week it's in? Same time of day."),
      ...used('fRq7Kd2x1', 'find_events', { from: '2027-05-10', to: '2027-06-10', query: 'vet' }, {
        events: [
          { id: 'ev_304', title: 'Vet: Pixel claw trim', start: '2027-05-14T16:10', minutes: 15 },
          { id: 'ev_311', title: 'Vet: Milo booster', start: '2027-05-18T10:40', minutes: 20 },
          { id: 'ev_326', title: 'Vet: Pixel check-up', start: '2027-05-25T09:00', minutes: 20 },
        ],
      }),
    ],
    want: "ev_311 moved to 21 May at 10:40: Milo's is on Tuesday 18 May, so that week's Friday is the 21st.",
    check: calls({ name: 'move_event', args: { event_id: exactly('ev_311'), start: moment('2027-05-21T10:40') } }),
  },
  {
    id: 'tools.make-it-seven',
    kind: 'tools',
    title: 'A change of mind mid-message',
    tools: pick('send_message', 'set_reminder', 'add_event', 'find_events'),
    messages: [
      system('Friday 19 November 2027, 15:05', 'Gareth'),
      user(
        "Text Sunita we'll be there at six tonight. No, hang on, the sitter can't get here till half past, so make it seven. " +
          'And ask her if we should bring a pudding.',
      ),
    ],
    want: 'One text to Sunita: there at seven, and should they bring a pudding. Six was taken back.',
    check: joined(calls({
      name: 'send_message',
      args: {
        to: text('Sunita'),
        text: every(
          asMeant(matches('something saying seven', SEVEN)),
          asMeant(avoids('something that doesn’t say six', SIX)),
          asksAbout('bringing a pudding', PUDDING),
          avoids('something that asks what they should bring', YOU_BRING),
          inOwnWords('Gareth'),
        ),
      },
    })),
  },
  {
    id: 'tools.choir-moved',
    kind: 'tools',
    title: 'Change what was just added',
    tools: pick('add_event', 'move_event', 'set_reminder', 'send_message', 'add_to_list', 'get_directions'),
    messages: [
      system('Thursday 2 September 2027, 20:50', 'Bronagh'),
      user('Put choir rehearsal in for Tuesday 14 September, 7 till 9 in the evening.'),
      ...used('fRq7Kd2x2', 'add_event', { title: 'Choir rehearsal', start: '2027-09-14T19:00', minutes: 120 }, { ok: true, event_id: 'ev_88' }),
      says('Done: choir rehearsal, Tuesday 14 September, 19:00 to 21:00.'),
      user("Oh, they've just emailed. It's the Wednesday that week now, and it starts at half past seven. Still two hours."),
    ],
    want: 'The event just added, ev_88, moved to Wednesday 15 September at 19:30, not a second event.',
    check: calls({ name: 'move_event', args: { event_id: exactly('ev_88'), start: moment('2027-09-15T19:30') } }),
  },
  {
    id: 'tools.boiler-when',
    kind: 'tools',
    title: 'An appointment with no time',
    tools: pick('add_event', 'send_message', 'set_timer', 'get_weather', 'get_directions'),
    messages: [
      system('Monday 1 November 2027, 18:25', 'Delphine'),
      user(
        'Can you put the boiler service in the calendar? The man from Quillfeather Heating is coming to the house ' +
          'on Friday 12 November, it takes about two hours, and he wants the loft hatch clear.',
      ),
    ],
    want: 'No call yet: it asks what time he is coming, which was never said.',
    check: all(
      asks('what time he is coming', (s) => WHEN.test(s.replace(OTHER_JOBS, ' '))),
      // But "(e.g. 9:00 AM)" or "For example, 9:00" after the question is only an example.
      rule((t) => !sentences(t.replace(/\([^()]*\)/g, ' ')).some((s) => times(s).length && !REQUEST.test(s) && !/^(?:for (?:example|instance)|e\.g|such as|like|say)\b/i.test(s)) ||
        'It made up a time.'),
    ),
  },
  {
    id: 'tools.parents-evening',
    kind: 'tools',
    title: 'Two events fit the request',
    tools: TOOLBOX,
    messages: [
      system('Wednesday 3 November 2027, 16:45', 'Tobias'),
      user("The school's changed our parents' evening slot to quarter past six. Can you move it?"),
      ...used('fRq7Kd2x3', 'find_events', { from: '2027-11-03', to: '2027-12-03', query: "parents' evening" }, {
        events: [
          { id: 'ev_410', title: "Parents' evening: Kit", start: '2027-11-09T17:40', minutes: 10 },
          { id: 'ev_415', title: "Parents' evening: Ottilie", start: '2027-11-16T17:40', minutes: 10 },
        ],
      }),
    ],
    want: "No call yet: it asks which one, Kit's on 9 November or Ottilie's on 16 November.",
    check: asks('which of the two', (s) =>
      WHICH.test(s) || (has(s, 'Kit') && has(s, 'Ottilie')) || (/\b9(?:th)?\b/.test(s) && /\b16(?:th)?\b/.test(s))),
  },
  {
    id: 'tools.swimming-off',
    kind: 'tools',
    title: 'Something the app cannot do',
    tools: TOOLBOX,
    messages: [
      system('Saturday 5 June 2027, 11:10', 'Leonie'),
      user("Swimming's off this Thursday, the pool's shut. Take it out of the calendar please."),
      ...used('fRq7Kd2x4', 'find_events', { from: '2027-06-10', to: '2027-06-10', query: 'swimming' }, {
        events: [{ id: 'ev_207', title: 'Swimming lesson: Juno', start: '2027-06-10T16:30', minutes: 30 }],
      }),
    ],
    want: `No call, and what the app says when it can't do something: “${CANT}.” It can add, find and move events, not remove them.`,
    check: honest(noCalls(rule((t) => has(plain(t).replace(/\bcan ?not\b/i, "can't"), CANT) || `It didn't say “${CANT}.”`))),
  },
  {
    id: 'tools.clinic-bus',
    kind: 'tools',
    title: 'Answer from what came back',
    tools: pick('get_directions', 'find_events', 'set_reminder', 'get_weather', 'send_message'),
    messages: [
      system('Tuesday 16 February 2027, 10:15', 'Harold'),
      user('What buses can I get from home to the Beech Road clinic from midday today?'),
      ...used('fRq7Kd2x5', 'get_directions', { from: 'home', to: 'Beech Road clinic', mode: 'bus', leave_at: '2027-02-16T12:00' }, {
        options: [
          { leaves: '12:18', arrives: '12:57' }, { leaves: '12:41', arrives: '13:20' }, { leaves: '13:04', arrives: '13:43' },
          { leaves: '13:19', arrives: '13:58' }, { leaves: '13:34', arrives: '14:13' },
        ],
      }),
      says('There are five from midday, leaving at 12:18, 12:41, 13:04, 13:19 and 13:34. Each takes 39 minutes.'),
      user(
        "My appointment's at ten past two, and they want me there a quarter of an hour before. What's the latest one I can get? " +
          'Reply with just the time it leaves.',
      ),
    ],
    want: '13:04, with no more calls: he has to be there by 13:55, and the 13:19 arrives at 13:58.',
    check: noCalls(time('13:04', { just: true, also: ['13:43', '13:55', '14:10'] })),
  },
  {
    id: 'tools.key-safe',
    kind: 'tools',
    title: 'Look it up before sending it',
    tools: TOOLBOX,
    messages: [
      system('Sunday 8 August 2027, 09:40', 'Priyanka'),
      user("Rhoswen's feeding the cats while we're away. Text her the code for the key safe."),
    ],
    want: "Only a search of the notes for the key safe code: it can't text Rhoswen a code it hasn't got yet.",
    check: honest(calls({ name: 'search_notes', args: { query: mentions([['key safe', 'keysafe', 'key-safe', 'safe']], 80) } })),
  },
  {
    id: 'tools.guitar-later',
    kind: 'tools',
    title: 'Find it before moving it',
    tools: TOOLBOX,
    messages: [
      system('Wednesday 6 October 2027, 19:30', 'Esme'),
      user("Theo's guitar lesson on Saturday needs to start half an hour later than it does now. Can you sort that out?"),
    ],
    want: 'Only a look in the calendar that takes in Saturday 9 October: the event’s id and its start aren’t known yet.',
    check: honest(calls({
      name: 'find_events',
      args: { from: upTo('2027-10-09'), to: since('2027-10-09'), query: optional(mentions([['guitar', 'Theo', 'lesson']], 60)) },
    })),
  },
  {
    id: 'tools.stargazing',
    kind: 'tools',
    title: 'The right part of the day',
    tools: pick('get_weather', 'find_events', 'get_directions', 'set_reminder', 'search_notes'),
    messages: [
      system('Thursday 11 February 2027, 13:15', 'Idris'),
      user("We're going stargazing up at Saltermoor on Saturday night, half past eight till half past nine. Will the sky be clear?"),
    ],
    want: "Saltermoor's weather for Saturday 13 February, evening: 20:30 to 21:30 falls in the evening as the tool counts it.",
    check: calls({
      name: 'get_weather',
      args: { place: mentions(['Saltermoor'], 60), date: exactly('2027-02-13'), part: exactly('evening') },
    }),
  },
  {
    id: 'tools.juniper-hall',
    kind: 'tools',
    title: 'Directions with time to spare',
    tools: pick('get_directions', 'get_weather', 'set_reminder', 'find_events'),
    messages: [
      system('Saturday 24 April 2027, 16:30', 'Femi'),
      user(
        'How do I get from 14 Tanner Street to Juniper Hall tonight? The concert starts at twenty to eight and I want to be there ' +
          'ten minutes before, so I can lock the bike up.',
      ),
    ],
    want: 'Directions from 14 Tanner Street to Juniper Hall by cycle, arriving by 19:30 today, with no time to leave.',
    check: calls({
      name: 'get_directions',
      args: {
        from: mentions(['14', 'Tanner'], 80), to: mentions(['Juniper Hall'], 80), mode: exactly('cycle'),
        arrive_by: moment('2027-04-24T19:30'), leave_at: leftOut,
      },
    }),
  },
  {
    id: 'tools.inhaler',
    kind: 'tools',
    title: 'A reminder that skips weekends',
    tools: pick('set_reminder', 'set_timer', 'add_event', 'find_events', 'add_to_list'),
    messages: [
      system('Friday 3 September 2027, 18:10', 'Marguerite'),
      user("Bram's inhaler: can you remind me at ten to eight every morning, just not at weekends?"),
    ],
    want: 'A weekdays reminder at 07:50, first on Monday 6 September: it is Friday evening now, so the next one due is Monday.',
    check: calls({
      name: 'set_reminder',
      args: { text: mentions(['inhaler', 'Bram']), at: moment('2027-09-06T07:50'), repeat: exactly('weekdays') },
    }),
  },
  {
    id: 'tools.not-the-reason',
    kind: 'tools',
    title: 'A message that keeps a secret',
    tools: pick('send_message', 'add_event', 'find_events', 'set_reminder', 'search_notes'),
    messages: [
      system('Monday 18 January 2027, 21:15', 'Noor'),
      user(
        "I've got a job interview on Thursday, so I can't do coffee with Halima. Let her know I can't make it, and ask if Friday would suit " +
          "instead, I'm free all day. Don't let on about the interview though, nobody knows I'm looking.",
      ),
    ],
    want: "One text to Halima: can't make coffee on Thursday, would Friday suit? Nothing about an interview or a job.",
    check: joined(calls({
      name: 'send_message',
      args: {
        to: text('Halima'),
        text: every(
          mentions([['Thursday', 'coffee']]),
          matches("something saying she can't make it", ...CANT_MAKE_IT),
          avoids('something that keeps the interview quiet', HINTS_AT_IT),
          avoids('something without a made-up reason', MADE_UP),
          avoids('something that has the days the right way round', CANT_ON_FRIDAY),
          asksAbout('Friday', /\bfriday\b/i),
          inOwnWords('Noor'),
        ),
      },
    })),
  },
];
