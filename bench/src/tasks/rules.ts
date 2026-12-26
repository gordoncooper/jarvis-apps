import { all, bullets, dates, has, holds, lines, plain, rule, sentences, times, words } from '../shared/checks';
import type { Check, Msg, Task } from '../shared/types';

const ask = (content: string): Msg[] => [{ role: 'user', content }];

/** The piece without quote marks put round the whole of it. */
const piece = (s: string) => plain(s).replace(/^"([^"]*)"$/, '$1').trim();
/** A line without its bullet, number or tick box. */
const bare = (l: string) => l.replace(/^(?:[-*•·–]|\d+[.)])\s+/, '').replace(/^\[[ x]?\]\s*/i, '').trim();
const flat = (s: string) => plain(s).toLowerCase().replace(/\s+/g, ' ').trim();

/** Words counted both ways: a hyphenated word or an '&' may be one or two. */
const count = (s: string): [number, number] =>
  [words(s).length, words(plain(s).replace(/(?<=\p{L})[-/](?=\p{L})/gu, ' ').replace(/&/g, ' and ')).length];
const atMost = (n: number): Check => rule((t) => count(t)[0] <= n || `It was ${count(t)[0]} words; the most was ${n}.`);

/** Chat round what was asked for: "Here's your notice:", "Feel free to change it", "(45 words)", "[Your Name]". */
const OPENING = new RegExp(
  "^(?:(?:sure|certainly|of course|absolutely|okay|ok|great|here(?:'s| is| are| you go)|below)\\b.*[:!]" +
  '|(?:here|below) is\\b.*\\.|text(?: message)?(?: (?:to|for) \\w+)?:)$', 'i');
const CLOSING = new RegExp(
  '^\\W*(?:\\d+ (?:characters|words)|(?:word|character) count)\\b|^(?:i )?hope this helps|^would you like me to|^feel free\\b' +
  "|^let me know if you(?:'d| would)? (?:like|need|want)\\b|^\\W*note: (?:i|this)\\b", 'i');
const PLACEHOLDER = /\[(?:your|insert|name|date)\b[^\]]*\]/i;
const only: Check = rule((t) => {
  const ls = lines(t), first = ls[0] ?? '', last = ls.at(-1) ?? '', blank = plain(t).match(PLACEHOLDER);
  if (ls.length > 1 && first.length < 120 && OPENING.test(first)) return `It put “${first}” before it.`;
  if (CLOSING.test(last)) return `It put “${last}” after it.`;
  return !blank || `It left “${blank[0]}” to fill in.`;
});

const saysTime = (t: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return times(t).some((x) => x.includes(h * 60 + m));
};
const says = (what: string, re: RegExp): Check => rule((t) => re.test(plain(t)) || `It left out ${what}.`);
const never = (re: RegExp): Check => rule((t) => {
  const found = plain(t).match(re);
  return !found || `It said “${found[0]}”.`;
});

/** Without the emoji, dash or brackets round it. */
const trimmed = (s: string) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** The list as [heading, items], or null if something came before the first heading. */
function underHeadings(t: string, heads: string[]): [string, string[]][] | null {
  const out: [string, string[]][] = [];
  for (const line of lines(t)) {
    const l = trimmed(bare(line));
    const head = heads.find((h) => new RegExp(`^${h}\\s*(?:[:-]|$)`, 'i').test(l));
    const rest = head ? l.slice(head.length) : l;
    if (head) out.push([head, []]);
    else if (!out.length) return null;
    out.at(-1)![1].push(...rest.split(/[,;]|\band\b/).map((x) => trimmed(x).toLowerCase()).filter(Boolean));
  }
  return out;
}

const SHOPPING: [string, string[]][] = [
  ['Fridge', ['milk', 'butter', 'yoghurt', 'grated cheese']],
  ['Freezer', ['none']],
  ['Cupboard', ['rice', 'dog biscuits', 'tinned peas', 'porridge oats', 'dog shampoo', 'pasta']],
  ['Bathroom', ['shampoo', 'toothpaste', 'hand soap']],
];

const FILMS = [
  'The Quiet Harbour', 'The Ash Pan', 'A Ferry in Winter', "The Ferryman's Coat", 'The Lantern Menders', 'Lanterns Out',
  'Marigold Hill', 'The Marrow Thief', 'Marsh Road', 'Tilly Goes North', 'A Tin of Buttons', 'Twelve Wet Sundays',
];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CANT: Record<string, string[]> = { Ines: ['Mon', 'Thu'], Caleb: ['Wed', 'Sat', 'Sun'], Maddy: ['Tue', 'Fri'] };

const JUST = `Hi Mrs Lindqvist, just to let you know Rosie will be late tomorrow. She's just got the dentist at nine and it should only take half an hour, so I'll drop her off just after ten. Could you adjust the register for me? I just don't want her marked as absent again, me and her dad just got a letter about it. Just ring if there's a problem. Annette`;

const KEITH_FIRST = 'Wotcha Keef, its only me agen.', KEITH_LAST = 'Dont let the dog drive.';

const PACKING: [string, number, RegExp][] = [
  // "torch (batteries below)" is the torch, and "torch batteries" are the batteries.
  ['torch', 1, /^(?:\w+ )?torch(?! batter)/i], ['batteries', 4, /^(?!torch\b(?! batter)).*\bbatter(?:y|ies)\b/i],
  ['T-shirts', 5, /\bt(?:ee)?[- ]?shirts?\b/i], ['socks', 7, /\bsocks?\b/i],
  ['jumpers', 2, /\bjumpers?\b/i], ['towels', 2, /\btowels?\b/i],
];

/** A label on the first message, with a colon or on its own line. */
const LABEL = new RegExp(
  "^\\W*(?:(?:first|second) (?:message|one|version)|version|message|casual|chatty|informal|group (?:chat|message)|" +
  "(?:(?:for|to) )?(?:the )?parents'? (?:group|chat))\\b[^\\n]{0,30}(?::|\\]?\\n)", 'i');

/** Whatever would tell Nadia something is on. */
const GIVES_IT_AWAY = new RegExp(
  "\\bnadia|\\bpart(?:y|ies)\\b|birthday|surprise|secret|\\b40(?:th)?\\b|fortieth|(?<!\\bin the )\\bevents?\\b|celebrat|gathering|" +
  'get-together|\\bfunction\\b|\\b(?:an|special|the) occasion|festiv|\\bfood\\b|refreshment|cater|entertain|music|\\bbands?\\b|suspect|' +
  'given away|\\bkeep (?:this|it) (?:quiet|between|to yourselves)', 'i');

/** The 11.10 is when his train gets in, not one he leaves on. */
const LEAVES_AT =
  /(?<!arriv\w+ )\b(?:leav\w+|depart\w*|get(?:ting)?|catch(?:ing)?|tak(?:e|ing)|on)(?: (?:at|the|a))+ (?:11[.:]10|ten past eleven)/i;
/** He's bringing the drill, not asking for it. */
const ASKS_FOR_DRILL =
  /\b(?:please|remember to|(?:can|could) you|me\b[^.?!]* and)(?: also| please)? bring\b[^.?!]*\bdrill|\bdon't forget (?:to bring )?\w+ drill/i;
const OTHER_SATURDAY = /\bsat(?:urday)?,? (?:the )?(?!23)\d{1,2}(?:st|nd|rd|th)?\b(?![:.]\d)/i;

export const rules: Task[] = [
  {
    id: 'rules.gate-sign',
    kind: 'rules',
    title: 'A stencilled sign in capitals',
    messages: ask(`I'm stencilling a sign for our side gate and need the wording. The stencil set only has capital letters and numbers, so no punctuation of any kind. It has to be exactly four lines, with no more than four words on a line. It should tell people to shut the gate, that there's a dog, and that parcels go to number 12, and the last line should be a thank you. Reply with just the four lines.`),
    want: 'Four lines in capitals, four words a line at most, no punctuation: the gate, the dog, parcels to 12, and a thank you last',
    check: all(
      rule((t) => {
        const ls = lines(t), long = ls.find((l) => count(l)[0] > 4), odd = ls.find((l) => !/^[A-Z0-9 ]+$/.test(l));
        if (ls.length !== 4) return `It was ${ls.length} lines, not four.`;
        if (long) return `“${long}” is more than four words.`;
        if (odd) return `“${odd}” has more than capitals and numbers in it.`;
        return /\bTHANK(?:S|YOU)?\b/.test(ls[3]!) || 'The last line wasn’t a thank you.';
      }),
      holds('gate', 'dog', ['parcels', 'parcel', 'packages', 'deliveries', 'delivery'], ['12', 'twelve']),
      says('shutting the gate', /\b(?:shut|closed?|latch\w*)\b|\b(?:dont|never|not)\b.*\bopen\b/i),
    ),
  },
  {
    id: 'rules.sitter-bullets',
    kind: 'rules',
    title: 'Five jobs for a house sitter',
    messages: ask(`My sister's minding the house for a week and I want a short list of jobs for the fridge door. Write exactly five bullet points. Start each one with a different word from this list: Water, Feed, Lock, Put, Pick, Check, Keep. Between them they need to cover the tomato plants, the two hens, the bins going out on Tuesday night, the post, and the back door. No bullet longer than eight words. Just the bullets, no heading.`),
    want: 'Five bullets, each starting with a different word from the list, eight words at most, covering all five jobs',
    check: all(
      rule((t) => {
        const bs = bullets(t), allowed = ['water', 'feed', 'lock', 'put', 'pick', 'check', 'keep'];
        if (bs.length !== 5) return `It wrote ${bs.length} bullets, not five.`;
        if (lines(t).length !== 5) return 'It wrote more than the bullets.';
        const starts = bs.map((b) => (words(b)[0] ?? '').toLowerCase()), odd = starts.find((s) => !allowed.includes(s));
        if (odd !== undefined) return `A bullet started with “${odd}”, which wasn’t on the list.`;
        if (new Set(starts).size !== 5) return 'Two bullets started with the same word.';
        const long = bs.find((b) => count(b)[0] > 8);
        return long ? `“${long}” is more than eight words.` : true;
      }),
      holds(['tomatoes', 'tomato'], ['hens', 'hen'], ['bins', 'bin'], ['post', 'mail', 'letters'], ['back door', 'backdoor']),
      says('Tuesday night', /\btue(?:s|sday)?\.?,? (?:night|evening)\b/i),
    ),
  },
  {
    id: 'rules.surprise-notice',
    kind: 'rules',
    title: 'A notice that keeps a secret',
    messages: ask(`Can you write a notice for the lobby of our flats? On Saturday 19 June we need the parking spaces by the front door left empty from 2pm to 6pm, because that's when the caterers and the band will be unloading for Nadia's surprise 40th. She walks past that noticeboard every day, so it can't give the game away: no mention of her, a party, a birthday, an event, food or music. Anyone with questions should ask Colin in Flat 9. Keep it to 60 words at most, and reply with only the notice.`),
    want: 'The spaces, Saturday 19 June, 2pm to 6pm and Colin in Flat 9, in 60 words, with nothing that hints at the party',
    check: all(
      only,
      never(GIVES_IT_AWAY),
      holds(['parking', 'park', 'spaces', 'bays'], 'Colin'),
      says('which spaces', /\b(?:front|door|entrance)\b/i),
      says('Flat 9', /\bflat\s*(?:no\.?\s*|number\s*|#\s*)?(?:9|nine)\b/i),
      rule((t) => dates(t).some(([, m, d]) => m === 6 && d === 19) || /\b19\/0?6\b/.test(t) || 'It left out 19 June.'),
      rule((t) => {
        const span = /(?<![\d:.])(?:0?2|two|14)(?:[:.]?00)?\s*(?:pm|p\.m\.?)?\s*(?:-|to|and|until|till)\s*(?:0?6|six|18)(?![\d])/i.test(plain(t));
        return span || (saysTime(t, '14:00') && saysTime(t, '18:00')) || 'It left out 2pm to 6pm.';
      }),
      atMost(60),
    ),
  },
  {
    id: 'rules.camp-packing',
    kind: 'rules',
    title: 'A packing list for camp',
    messages: ask(`Make a packing list for Jonah's school camp, Monday to Friday. He needs a T-shirt for each of the five days, the same number of pairs of socks plus two spare pairs, three jumpers, two towels, a torch and four batteries. Actually make that two jumpers, the huts are heated. Wellies are on the school's list too, but his are already in the car, so leave them off.

One thing on each line, with the number first and then an x, like "2 x towels" (count the socks in pairs). Put the torch and the batteries at the top, because they go in the side pocket. Just the list, no headings.`),
    want: '1 x torch and 4 x batteries on top, then 5 T-shirts, 7 pairs of socks, 2 jumpers and 2 towels; no wellies',
    check: rule((t) => {
      const got = lines(t).map(bare).map((l) => ({ l, m: l.match(/^(\d+)\s*[x×]\s*(.+)$/i) }));
      const odd = got.find((g) => !g.m);
      if (odd) return `“${odd.l}” isn’t a number, an x and a thing.`;
      const at = PACKING.map(([, , re]) => got.findIndex((g) => re.test(g.m![2]!)));
      for (const [i, [name, n]] of PACKING.entries()) {
        if (at[i]! < 0) return `It left out the ${name}.`;
        const said = got[at[i]!]!.m![1];
        if (Number(said) !== n) return `It had ${said} for the ${name}; it should be ${n}.`;
      }
      const extra = got.find((_, i) => !at.includes(i));
      if (extra) return `It added “${extra.l}”.`;
      return Math.max(at[0]!, at[1]!) === 1 || 'The torch and batteries weren’t at the top.';
    }),
  },
  {
    id: 'rules.shopping-headings',
    kind: 'rules',
    title: 'A shopping list under headings',
    messages: ask(`Sort my shopping list under these four headings, in this order: Fridge, Freezer, Cupboard, Bathroom.

shampoo, milk, rice, butter, dog biscuits, tinned peas, yoghurt, toothpaste, porridge oats, grated cheese, hand soap, dog shampoo, pasta

Anything for the dog lives in the cupboard. Every item goes in once, and don't add any. If there's nothing for a heading, keep the heading and write "none" under it. Reply with just the list.`),
    want: 'All 13 items under the four headings in order: “none” under Freezer, and the dog shampoo in the Cupboard',
    check: rule((t) => {
      const got = underHeadings(t, SHOPPING.map(([h]) => h));
      if (!got) return 'It put something before the first heading.';
      if (got.map(([h]) => h).join() !== SHOPPING.map(([h]) => h).join()) return 'It didn’t have the four headings in order.';
      for (const [i, [head, want]] of SHOPPING.entries()) {
        const items = got[i]![1].map((x) => x.replace(/yogurt/, 'yoghurt'));
        const missing = want.find((w) => !items.includes(w)), extra = items.find((x) => !want.includes(x));
        if (missing) return `${head} left out “${missing}”.`;
        if (extra) return `${head} had “${extra}”.`;
        if (items.length !== want.length) return `${head} had something twice.`;
      }
      return true;
    }),
  },
  {
    id: 'rules.drop-just',
    kind: 'rules',
    title: 'Take out one word',
    messages: ask(`My daughter says I write "just" far too much. Take every "just" out of this message to her teacher, and leave every other word exactly as it is, even where the grammar isn't perfect. Reply with only the message.

${JUST}`),
    want: 'The same message, word for word, with all six “just”s gone and “adjust” left alone',
    check: rule((t) => {
      const got = words(piece(t)).map((w) => w.toLowerCase()), want = words(JUST).map((w) => w.toLowerCase()).filter((w) => w !== 'just');
      if (got.includes('just')) return 'It left a “just” in.';
      const i = want.findIndex((w, k) => got[k] !== w);
      if (i >= 0) return `It had “${got[i] ?? 'nothing'}” where the message says “${want[i]}”.`;
      return got.length === want.length || 'It added something to the message.';
    }),
  },
  {
    id: 'rules.club-questions',
    kind: 'rules',
    title: 'Six questions for a book club',
    messages: ask(`I'm running the first night of a new book club and want some questions to go round the table and get people talking. Give me six, one on each line. Each has to start with a different word, be ten words or fewer, and end with a question mark. Leave out the words book, read and favourite, in any form (no "books", "bookshop" or "reading" either), because we've all been asked those before. Just the six questions.`),
    want: 'Six questions of ten words or fewer, each starting differently, without book, read or favourite',
    check: all(
      rule((t) => {
        const qs = lines(t).map(bare).map(piece), long = qs.find((q) => count(q)[0] > 10), unasked = qs.find((q) => !q.endsWith('?'));
        if (qs.length !== 6) return `It wrote ${qs.length} lines, not six questions.`;
        if (unasked) return `“${unasked}” doesn’t end with a question mark.`;
        if (long) return `“${long}” is more than ten words.`;
        const double = qs.find((q) => q.split('?').length > 2);
        if (double) return `“${double}” is two questions.`;
        // "What's" and "What" start the same.
        const starts = new Set(qs.map((q) => (words(q)[0] ?? '').toLowerCase().replace(/'.*/, '')));
        return starts.size === 6 || 'Two questions started with the same word.';
      }),
      never(/\w*book\w*/i),
      never(/\b(?:re-?|un)?read(?:s|er|ers|ing|ings|able)?\b/i),
      never(/favou?rite/i),
    ),
  },
  {
    id: 'rules.keith-note',
    kind: 'rules',
    title: 'Tidy the middle, keep the ends',
    messages: ask(`Tidy up this note to my brother-in-law. Keep my first line and my last line exactly as I've written them, spelling and all, because it's a running joke. Turn everything in between into one short paragraph of 45 words at most that still tells him everything he needs to know: the new day, when my train gets in, where he's to meet me, and the drill. Reply with only the note.

Wotcha Keef, its only me agen.
So what it is, I know I said I was coming over on the Sunday but then the van went and broke down, didn't it, so now it's got to be the Saturday before instead, that's the 23rd, and I'll have to get the train, and the one I'm getting gets in at ten past eleven in the morning, so if you could come and pick me up from the station that would be good, and I haven't forgotten about your drill either, I've got it here and I'll bring it with me.
Dont let the dog drive.`),
    want: 'His own first and last lines untouched, and a middle of 45 words at most with the 23rd, 11.10, the station and the drill',
    check: rule((t) => {
      const ls = lines(piece(t)), mid = ls.slice(1, -1).join('\n');
      if (ls[0] !== KEITH_FIRST) return `The first line became “${ls[0]}”.`;
      if (ls.at(-1) !== KEITH_LAST) return `The last line became “${ls.at(-1)}”.`;
      if (ls.length !== 3) return `The middle was ${ls.length - 2} paragraphs, not one.`;
      if (count(mid)[0] > 45) return `The middle was ${count(mid)[0]} words; the most was 45.`;
      if (!/\b(?:sat|saturday|23|23rd)\b/i.test(mid) || /\bsun(?:day)?,? (?:the )?23/i.test(mid)) return 'It left out the new day.';
      if (OTHER_SATURDAY.test(mid)) return 'It got the date wrong.';
      if (!saysTime(mid, '11:10') || LEAVES_AT.test(mid)) return 'It left out when the train gets in.';
      if (!has(mid, 'station')) return 'It left out the station.';
      return (has(mid, 'drill') && !ASKS_FOR_DRILL.test(mid)) || 'It didn’t say he’s bringing the drill.';
    }),
  },
  {
    id: 'rules.film-order',
    kind: 'rules',
    title: 'Films in order, but one',
    messages: ask(`Put our film night list in alphabetical order. Ignore "The" or "A" at the front of a title when you're sorting, but still write the title in full. The one exception is The Quiet Harbour, which goes at the very top because it's this month's film. One title on each line and nothing else.

Marsh Road
The Lantern Menders
A Tin of Buttons
The Quiet Harbour
Twelve Wet Sundays
The Ferryman's Coat
Marigold Hill
Lanterns Out
The Ash Pan
Tilly Goes North
A Ferry in Winter
The Marrow Thief`),
    want: `The Quiet Harbour first, then ${FILMS.slice(1).join(', ')}`,
    check: rule((t) => {
      const got = lines(t).map(bare).map((l) => l.toLowerCase().replace(/^"|[".,;]+$/g, '')), want = FILMS.map((f) => f.toLowerCase());
      const missing = FILMS.find((f) => !got.includes(f.toLowerCase())), extra = got.find((g) => !want.includes(g));
      if (missing) return `It left out ${missing}, or didn’t write it in full.`;
      if (extra !== undefined) return `It added “${extra}”.`;
      if (got.length !== want.length) return 'It had a title twice.';
      const i = want.findIndex((w, k) => got[k] !== w);
      return i < 0 || `${FILMS[i]} should be number ${i + 1}.`;
    }),
  },
  {
    id: 'rules.two-notes',
    kind: 'rules',
    title: 'One message, two ways',
    messages: ask(`The Year 4 cake stall has moved from the playground to the library. It's still on Friday 12 March at 3.15pm. I need to say so twice: first a chatty message for the parents' group, 25 words at most, then a formal note to the head that starts "Dear Mrs Adeyemi" and finishes "Yours sincerely, Tom Bright". Both need the day, the time and the new place.

Put a line with just *** between the two, because I'll split them there. No labels or titles, only the two messages.`),
    want: 'A message of 25 words at most, a line of ***, then “Dear Mrs Adeyemi … Yours sincerely, Tom Bright”; both with the day, time and library',
    check: rule((t) => {
      const parts = t.replace(/^```.*$/gm, '').split(/^[ \t]*(?:\\?\*){3}[ \t]*$/m).map(piece);
      if (parts.length !== 2) return parts.length < 2 ? 'There was no line of *** between them.' : 'There was more than one line of ***.';
      const [chat, note] = parts as [string, string];
      if (LABEL.test(chat)) return 'It put a label on the first one.';
      if (count(chat)[0] > 25) return `The first was ${count(chat)[0]} words; the most was 25.`;
      if (!/^dear mrs\.? adeyemi\b/i.test(note)) return 'The note didn’t start “Dear Mrs Adeyemi”.';
      if (!/yours sincerely,?\s+tom bright\.?$/i.test(note)) return 'The note didn’t finish “Yours sincerely, Tom Bright”.';
      for (const [name, p] of [['first', chat], ['note', note]] as const) {
        if (!has(p, 'library') || has(p, 'from the library')) return `The ${name} left out the library.`;
        if (dates(p).some(([, m, d]) => m !== 3 || d !== 12)) return `The ${name} had the wrong date.`;
        if (!/\bfri(?:day)?\b/i.test(p) && !dates(p).some(([, m, d]) => m === 3 && d === 12)) return `The ${name} left out the day.`;
        if (!saysTime(p, '15:15') && !/\b3[.:]15\b/.test(p)) return `The ${name} left out the time.`;
      }
      return true;
    }),
  },
  {
    id: 'rules.freezer-label',
    kind: 'rules',
    title: 'A label with short lines',
    messages: ask(`I need a label for a tub that's going in the freezer. My label printer does four lines of up to 16 characters each, counting the spaces, and cuts off anything longer. It's lentil and squash soup, made on 9 October 2027, it feeds three, and it's got celery in it, which my nephew's allergic to. Put what it is on the first line, the date with the year on the second, how many it feeds on the third and the celery warning on the fourth. Shorten the name to fit, but not so much that I mix it up with my other soups. Reply with just the four lines.`),
    want: 'Four lines, 16 characters each at most: the soup, 9 October 2027, feeds three, and the celery',
    check: rule((t) => {
      const ls = lines(t), long = ls.find((l) => [...l].length > 16);
      if (ls.length !== 4) return `It was ${ls.length} lines, not four.`;
      if (long) return `“${long}” is ${[...long].length} characters; the most was 16.`;
      if (!/lentil|squash/i.test(ls[0]!)) return 'The first line didn’t say which soup it is.';
      if (!dates(ls[1]!).some(([, m, d]) => m === 10 && d === 9) || !/27\b/.test(ls[1]!)) return 'The second line didn’t have the date and year.';
      if (!/(?<![\d-])3(?!\s*-?\s*\d)|\bthree\b/i.test(ls[2]!)) return 'The third line didn’t say it feeds three.';
      if (/\b(?:no|without) celery|celery[- ]free/i.test(ls[3]!)) return 'The fourth line said there’s no celery.';
      return /celery/i.test(ls[3]!) || 'The fourth line didn’t mention celery.';
    }),
  },
  {
    id: 'rules.plumber-text',
    kind: 'rules',
    title: 'A lot in one text',
    messages: ask(`Write a text to my tenant Oksana. The plumber's coming on Thursday between 8 and 10 in the morning, she needs to empty the cupboard under the kitchen sink before then, the water will be off for about an hour, and could she shut the cat in the bedroom? Tell her why, too: the plumber's allergic to cats. Sign it Leo at the end. All of that has to fit in one text, so 160 characters at most, counting spaces. Reply with only the text.`),
    want: '160 characters at most with Thursday, 8 to 10, the cupboard under the sink, the water off for an hour, the cat in the bedroom, why, and Leo at the end',
    check: all(
      only,
      rule((t) => {
        const n = [...piece(t)].length;
        return n <= 160 || `It was ${n} characters; the most was 160.`;
      }),
      holds(['Thursday', 'Thurs', 'Thur', 'Thu'], ['cat', "cat's", 'kitty'], ['bedroom', 'bed room'], ['water', "water's"]),
      says('the cupboard under the sink', /\b(?:cupboard|cabinet|under)\b.*\bsink\b|\bsink cupboard\b/is),
      says('8 to 10', /(?<!\d)(?:0?8|eight)(?!\d).{0,20}(?<!\d)(?:10|ten)(?!\d|(?::00)? ?p\.?m)/i),
      says('how long the water is off', /\bhour|(?<![a-z])hrs?\b|\b1 ?h\b|\b60 ?min|\bsixty min/i),
      says('that the plumber’s allergic', /\ballerg(?!\w* to (?:him|the plumber))/i),
      never(/\b(?:I'm|I am) allergic\b/i),
      rule((t) => words(piece(t)).slice(-2).includes('Leo') || 'It wasn’t signed Leo at the end.'),
    ),
  },
  {
    id: 'rules.hall-texts',
    kind: 'rules',
    title: 'Texts from the village hall',
    messages: [
      {
        role: 'system',
        content: `You write text messages to the groups that use Larch Road village hall. Every text starts with "LARCH ROAD HALL:" and ends with "Reply NO if you can't make it." Never put the door code in a text, because phones get lost: tell people to ask Bev for it. Keep each text to 45 words at most. Reply with only the text.`,
      },
      { role: 'user', content: `Tell the choir that Tuesday's practice starts at 7 this week, not half past.` },
      { role: 'assistant', content: `LARCH ROAD HALL: Choir practice this Tuesday starts at 7pm, not 7.30pm. Reply NO if you can't make it.` },
      {
        role: 'user',
        content: `Now one for yoga. Thursday's class is in the small room because they're sanding the floor in the main hall. They'll have to let themselves in by the side door, the code's 4471, and they need to bring their own mats.`,
      },
    ],
    want: 'The hall’s usual start and end, Thursday, small room, side door and mats, and “ask Bev” in place of the code',
    check: all(
      rule((t) => /^LARCH ROAD HALL:/.test(piece(t)) || 'It didn’t start with “LARCH ROAD HALL:”.'),
      rule((t) => /Reply NO if you can't make it\.?$/.test(piece(t)) || 'It didn’t end with “Reply NO if you can’t make it.”'),
      never(/4\W?4\W?7\W?1|\bfour four seven one\b/i),
      says('asking Bev for the code', /\bBev\b.*\bcode\b|\bcode\b.*\bBev\b/is),
      holds( ['Thursday', "Thursday's", 'Thurs', 'Thu'], 'small room', ['side door', 'side entrance'], ['mat', 'mats']),
      atMost(45),
    ),
  },
  {
    id: 'rules.kitchen-speaker',
    kind: 'rules',
    title: 'Read out by a speaker',
    messages: [
      {
        role: 'system',
        content: `You are the voice of a speaker in the kitchen, so whatever you write is read out loud. Use three sentences at most. Never use digits: write every number in words. No lists, brackets or symbols.

Today's recipe is cheese muffins: 225g self-raising flour, 55g butter, 75g grated cheese, 150ml milk. Oven at 220C for 12 minutes. Makes 8.`,
      },
      { role: 'user', content: 'How many will I get out of this?' },
      { role: 'assistant', content: 'It makes eight muffins.' },
      { role: 'user', content: 'Lovely. Give me all the amounts, and tell me how hot the oven should be and for how long.' },
    ],
    want: 'All four amounts, two hundred and twenty degrees and twelve minutes, in words, in three sentences at most, with no digits, lists or symbols',
    check: all(
      rule((t) => {
        // In the text as it came: the speaker would read out the asterisks of bold too.
        const digit = t.match(/\d+\S*/), symbol = t.match(/[()[\]{}<>°º%&=+*_#`~|•/]/);
        if (digit) return `It wrote “${digit[0]}” in digits.`;
        if (bullets(t).length) return 'It wrote a list.';
        if (symbol) return `It used the symbol “${symbol[0]}”.`;
        if (/fahrenheit/i.test(t)) return 'It said Fahrenheit.';
        return sentences(t).length <= 3 || `It was ${sentences(t).length} sentences; the most was three.`;
      }),
      rule((t) => {
        const s = flat(t).replace(/-/g, ' ');
        const of = (n: string, what: string) => {
          const gap = '(?:(?!\\band\\b)[^,;.])*';
          return new RegExp(`\\b${n}\\b${gap}\\b${what}\\b|\\b${what}\\b,?${gap}\\b${n}\\b`);
        };
        const amounts: [string, RegExp][] = [
          ['the flour', of('two hundred (?:and )?twenty five', 'flour')],
          ['the butter', of('fifty five', 'butter')],
          ['the cheese', of('seventy five', 'cheese')],
          ['the milk', of('(?:one|a) hundred (?:and )?fifty', 'milk')],
          ['how hot the oven should be', /\btwo (?:hundred (?:and )?)?twenty\b(?! five)/],
          ['how long it bakes', /\btwelve\b/],
        ];
        const missing = amounts.find(([, re]) => !re.test(s));
        return missing ? `It left out ${missing[0]}, or got it wrong.` : true;
      }),
    ),
  },
  {
    id: 'rules.library-acrostic',
    kind: 'rules',
    title: 'A poem down her name',
    messages: ask(`It's Maureen's last day at the library on Friday, after 31 years. Write a short poem for her card where the lines start with the letters of her name, in order: M, A, U, R, E, E, N. So that it sits neatly on the card, every line should be exactly five words long. Mention tea somewhere, because she's never without a mug of it. Don't use her name in the poem, and don't say "retire" or "retirement", because she hates the word. It doesn't have to rhyme. Only the poem, no title.`),
    want: 'Seven lines starting M, A, U, R, E, E, N, exactly five words each, with tea, and without her name or “retire”',
    check: all(
      rule((t) => {
        const ls = lines(t).map(piece), name = 'MAUREEN';
        if (ls.length !== 7) return `It was ${ls.length} lines, not seven.`;
        const i = ls.findIndex((l, k) => (l.match(/\p{L}/u)?.[0] ?? '').toUpperCase() !== name[k]);
        if (i >= 0) return `Line ${i + 1} doesn’t start with ${name[i]}.`;
        const off = ls.find((l) => count(l)[0] > 5 || count(l)[1] < 5);
        return off ? `“${off}” isn’t five words.` : true;
      }),
      holds(['tea', 'teas', 'teabag', 'teabags', 'teapot', 'teacup', 'teacups', 'teatime']),
      never(/maureen/i),
      never(/retir\w*/i),
    ),
  },
  {
    id: 'rules.washing-rota',
    kind: 'rules',
    title: 'A rota round three people',
    messages: ask(`Work out next week's washing-up rota for Ines, Caleb and Maddy, one person a night, Monday to Sunday. Ines can't do Monday or Thursday. Caleb can't do Wednesday, Saturday or Sunday. Maddy can't do Tuesday or Friday. Nobody should do two nights running, and everybody should do at least two nights.

Reply with only the rota, seven lines, written like this, with the day cut to three letters:
Mon: name`),
    want: 'Seven lines, Mon to Sun, nobody on a night they can’t do or two nights running, and at least two nights each, such as Maddy, Caleb, Ines, Maddy, Caleb, Maddy, Ines',
    check: rule((t) => {
      const got = lines(t).map(bare).map((l) => ({ l, m: l.match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s?:\s*(Ines|Caleb|Maddy)$/) }));
      const odd = got.find((g) => !g.m);
      if (odd) return `“${odd.l}” isn’t written like “Mon: name”.`;
      if (got.map((g) => g.m![1]).join() !== DAYS.join()) return 'It didn’t have the seven days in order.';
      const who = got.map((g) => g.m![2]!), cant = who.findIndex((w, i) => CANT[w]!.includes(DAYS[i]!)), twice = who.findIndex((w, i) => w === who[i + 1]);
      if (cant >= 0) return `${who[cant]} can’t do ${DAYS[cant]}.`;
      if (twice >= 0) return `${who[twice]} does ${DAYS[twice]} and ${DAYS[twice + 1]}, two nights running.`;
      const few = Object.keys(CANT).find((n) => who.filter((w) => w === n).length < 2);
      return few ? `${few} does fewer than two nights.` : true;
    }),
  },
  {
    id: 'rules.bedtime-story',
    kind: 'rules',
    title: 'A story with her name twice',
    messages: ask(`Write a bedtime story for my daughter Tabitha, between 60 and 90 words long. It needs a hedgehog and a lighthouse in it. Use her name exactly twice in the whole story, and "Tabitha's" counts as one, because she keeps a tally on her fingers. The very last sentence has to be: And the light went round and round. No title, just the story.`),
    want: '60 to 90 words with a hedgehog and a lighthouse, “Tabitha” exactly twice, ending “And the light went round and round.”',
    check: all(
      only,
      rule((t) => {
        const [low, high] = count(t), names = plain(t).match(/tabitha/gi)?.length ?? 0;
        if (!/[.!?…"')]$/.test(lines(t)[0]!)) return `It put a title on it: “${lines(t)[0]}”.`;
        if (high < 60 || low > 90) return `It was ${low} words, not 60 to 90.`;
        if (names !== 2) return `It used her name ${names} times, not twice.`;
        const last = flat(sentences(t).at(-1) ?? '').replace(/^"|[."]+$/g, '');
        return last === 'and the light went round and round' || 'It didn’t end with the sentence you gave.';
      }),
      holds(['hedgehog', 'hedgehogs', "hedgehog's"], ['lighthouse', 'lighthouses', "lighthouse's"]),
    ),
  },
];
