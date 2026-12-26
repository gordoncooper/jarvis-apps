// The checks: code that decides whether an answer is right. Nothing a model wrote is ever run.
// Each says why, in words a person can read. test/answers/ holds the answers that tried to fool them.
import type { Answer, Check, Mark, ToolCall } from './types';

const yes: Mark = { ok: true, why: 'Right.' };
const no = (why: string): Mark => ({ ok: false, why });
export const clip = (s: string, n = 80) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

// ---------------------------------------------------------------- reading what was said

/** Thinking some servers leave in the answer. Unclosed thinking means no answer came. */
export const withoutThinking = (s: string) =>
  s.replace(/^\s*<(think|thinking|reasoning)>[\s\S]*?(<\/\1>|$)/i, '').replace(/^[\s\S]*?<\/think>/i, '');

/** The words, without Markdown, HTML, LaTeX or fancy characters. Lines stay. */
export function plain(s: string): string {
  return withoutThinking(s)
    .replace(/[¼-¾⅐-⅞]/g, (f) => ` ${f.normalize('NFKC').replace('⁄', '/')}`)
    .replace(/(\p{L})(?:[²³]|\^\{?[23]\}?)/gu, '$1')
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"')
    // A dash between two words with no spaces still parts them: "ready—come" is two words, "well-known" is one.
    .replace(/(?<=\p{L})[\u2013\u2014](?=\p{L})/gu, ' - ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    // LaTeX
    .replace(/\{([,.:])\}/g, '$1').replace(/\\(?:text|mathrm|textbf|mathbf)\{([^{}]*)\}/g, '$1').replace(/\\boxed\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:begin|end)\{\w+\*?\}/g, ' ').replace(/\\[()[\],;! ]/g, ' ')
    .replace(/\\(?:times|cdot)/g, '×').replace(/\\pounds ?/g, '£').replace(/\\\$/g, '$')
    // HTML and Markdown
    .replace(/<\/?(?:sup|sub|b|i|em|strong)>/gi, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/^\s*>\s?/gm, '').replace(/^```\w*\s*$/gm, '')
    .replace(/\*\*|__|~~|`/g, '').replace(/(^|[\s(])([*_])(\S[^*_\n]*)\2(?![\p{L}\p{N}])/gu, '$1$3')
    .replace(/^\s*([-*_])\s*(\1\s*){2,}$/gm, '')
    .replace(/[ \t]+/g, ' ').trim();
}

/** The lines that say something: a rule, or the $$ round a formula, isn't one. */
export const lines = (s: string) => plain(s).split('\n').map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]/u.test(l));
export const words = (s: string) => plain(s).match(/[\p{L}\p{N}]+(?:['’.,:/-][\p{L}\p{N}]+)*/gu) ?? [];
export const paragraphs = (s: string) => plain(s).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** What starts a list line: -, *, •, 1., 1) or a), and a tick box after it. */
const BULLET = /^\s*(?:[-*•–+·◦▪●]|\d+[.)]|[a-z]\))\s+(?:\[[ x]?\]\s*)?/i;
export const bullets = (s: string) =>
  withoutThinking(s).split('\n').filter((l) => BULLET.test(l) && l.replace(BULLET, '').trim()).map((l) => plain(l.replace(BULLET, '')));

const WEEKDAY = '(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day';
/** Full stops that end no sentence. The second kind does end one if a capital follows, unless that's a day: "5 p.m. Friday". */
const NEVER_ENDS = /\b(Mr|Mrs|Ms|Dr|Prof|St|vs|approx|e\.g|i\.e|No(?=\.\s+\d))\.(?=\s+\S)/g;
const SELDOM_ENDS = new RegExp(
  `\\b(a\\.m|p\\.m|etc|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.(?=\\s+(?:[^\\s\\p{Lu}]|${WEEKDAY}))`, 'gu');
/** An initial, as in "J. Hall". In "vitamin C. It helps" the next word opens a sentence. */
const INITIAL = /\b(\p{Lu})\.(?=\s+(?!(?:It|We|The|This|That|Then|They|There|He|She|I|You|Please|If)\b)\S)/gu;
export const sentences = (s: string) =>
  plain(s).split('\n').map((l) => l.replace(BULLET, '')).join('\n')
    .replace(NEVER_ENDS, '$1\u0001').replace(SELDOM_ENDS, '$1\u0001').replace(INITIAL, '$1\u0001')
    .split(/(?<=[.!?]["')\]]*)\s+|\n+/).map((x) => x.replace(/\u0001/g, '.').trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));

/** Lower case, one space, no end punctuation or article: for comparing names and short phrases. */
export const same = (s: string) =>
  plain(String(s)).toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/\s+/g, ' ').replace(/^["'(\s]+|["').,;:!\s]+$/g, '');
export const isSame = (a: unknown, ...b: string[]) => typeof a === 'string' && b.some((x) => same(a) === same(x));

const literally = (p: string) => plain(p).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
/** A phrase as whole words, any case, and what must come `next`. */
const phrase = (p: string, next = '') => new RegExp(`(?<![\\p{L}\\p{N}])${literally(p)}(?![\\p{L}\\p{N}])${next}`, 'iu');
export const has = (s: string, p: string): boolean => phrase(p).test(plain(s));

const MONTH = 'Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|' +
  'Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';

const WORD_NUMBERS: Record<string, number> = {
  ...Object.fromEntries(('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen ' +
    'seventeen eighteen nineteen').split(' ').map((w, i) => [w, i])),
  ...Object.fromEntries('twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').map((w, i) => [w, 20 + i * 10])),
};
const NUMBER_WORD = `(?:${Object.keys(WORD_NUMBERS).join('|')})`;
const IN_WORDS = new RegExp(
  `\\b(?:a (?=hundred|thousand))?(?:${NUMBER_WORD}|hundred|thousand)(?:[- ](?:and )?(?:${NUMBER_WORD}|hundred|thousand))*\\b`, 'g');
/** "two hundred and sixty-five" is 265; "three four" stays two numbers. */
const wordsToDigits = (s: string) => s.replace(IN_WORDS, (run) => {
  const out: number[] = [];
  let total = 0, part = 0, last = 0;
  for (const w of run.split(/[- ]+/).filter((x) => x !== 'and' && x !== 'a')) {
    if (w === 'hundred') { part = (part || 1) * 100; last = 100; continue; }
    if (w === 'thousand') { total += (part || 1) * 1000; part = 0; last = 1000; continue; }
    const n = WORD_NUMBERS[w]!;
    // A ten joins a hundred, and a one joins a twenty too; anything else starts a new number.
    if (last && (last < 20 || last % 10 !== 0 || (n >= 10 && last < 100))) { out.push(total + part); total = 0; part = 0; }
    part += n;
    last = n || 1;
  }
  return [...out, total + part].join(' ; ');
});

/** Clock times and dates hold no amounts: the 1 in "£865 a month from 1 June" is no second answer. */
const CLOCK_OR_DATE = new RegExp('\\b\\d{1,2}(?:[:.]\\d{2})? ?[ap]\\.?m\\b|\\b\\d{1,2}:\\d{2}\\b' +
  `|\\b${DAY}(?: of)? (?:${MONTH})\\b(?: \\d{4})?|\\b(?:${MONTH}) (?:\\d{4}|${DAY}\\b(?:,? \\d{4})?)`, 'g');
/** "The one that must be true", "the 9-roll one", "no one": not the number. */
const ONE_THING = /(?<=\b(?:the|this|that|which|no)(?: [\w-]+)? )one\b|\bone(?= (?:that|which|is|who)\b)/g;
const FRACTION = String.raw`(?<![\p{L}\p{N}.])(-?)(?:(\d+) )?(\d+)\/(\d+)(?![\p{N}/])`;
/** 1,250.50 and 12 500, but not the 60 in BD60 or the 2 in m2, and "4 500 g bags" is four of them. */
const FIGURE = String.raw`(?<![\p{L}\p{N}]|(?<!\p{L})\.)(-?)` +
  String.raw`(\d{1,3}(?:,\d{3})+(?!\d)|\d{1,3}(?: \d{3})+(?!\d| ?(?:g|ml)\b)|\d+)(\.\d+)?`;
const NUMBER = new RegExp(`${FRACTION}|${FIGURE}`, 'gu');

/** Every number said, in digits or in words, that isn't part of a name, a date or a clock time. 1,250.50, 1 1/2 and -3 are one each. */
export function numbers(s: string): number[] {
  const t = wordsToDigits(plain(s).replace(CLOCK_OR_DATE, ' ').toLowerCase().replace(ONE_THING, ''))
    .replace(/(\d) and a half\b/g, '$1.5')
    .replace(/£(\d+) and (\d\d)p\b|\b(\d+) pounds?(?: and)? (\d\d)\b/g, (_, a, b, c, d) => `${a ?? c}.${b ?? d}`);
  const out: number[] = [];
  for (const m of t.matchAll(NUMBER)) {
    if (m[4]) {
      const v = Number(m[2] ?? 0) + Number(m[3]) / Number(m[4]);
      out.push(m[1] ? -v : v);
    } else {
      const v = Number(m[6]!.replace(/[, ]/g, '') + (m[7] ?? ''));
      out.push(m[5] && !/[\d\p{L}]$|\d\s$/u.test(t.slice(0, m.index)) ? -v : v);
    }
  }
  return out;
}

const HOUR_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
const MINUTES: Record<string, number> = { quarter: 15, half: 30, 'twenty-five': 25, 'twenty five': 25, twenty: 20, ten: 10, five: 5 };
/** "ten to four", "25 past 3", "10 minutes before 4". Not "10 to 4", which may be opening hours. */
const PAST_OR_TO = new RegExp(
  `\\b(${Object.keys(MINUTES).join('|')}|\\d{1,2} minutes?|\\d{1,2}(?= past))(?: minutes)?[- ](past|to|before) ` +
  `(\\d{1,2}|${HOUR_WORDS})\\b(?![:.]\\d)`, 'g');
/** "half one", which is half past, as it's said here. */
const HALF_ONE = new RegExp(`\\bhalf (?=(?:${HOUR_WORDS})\\b)`, 'g');
/** "eleven o'clock", "four in the afternoon". */
const HOUR_IN_WORDS = new RegExp(`\\b(?:${HOUR_WORDS})(?= (?:o'?clock|[ap]\\.?m|at night|in the (?:morning|afternoon|evening))\\b)`, 'g');
/** The 2 in "2-6 pm" and "2 to 6 pm". */
const FROM_TO = /\b(\d{1,2})(?=\s*(?:-|to|and|until|till)\s*(\d{1,2})(?:[:.]\d{2})?\s*([ap])\.?m\b)/g;
/** "Saturday at 11", but not "at 11 shops". */
const AT_HOUR = new RegExp(`\\b(at|by|until|till|before|after|from) (\\d{1,2}|${HOUR_WORDS})(?=\\s*(?:$|[,;)]|\\.(?!\\d)))`, 'gm');
const TIME = new RegExp(String.raw`(?<![\d:.])(\d{1,2})(?:[:.h](\d{2})(?::\d{2})?(?!\d))?(?:\s*(a\.?m\b\.?|p\.?m\b\.?|o'?clock))?` +
  String.raw`(?:\s+((?:in the|this) (?:morning|afternoon|evening)|at night|tonight))?`, 'g');
/** Every time of day said, as minutes after midnight. Without am or pm both readings are given. */
export function times(s: string): number[][] {
  const t = plain(s).toLowerCase().replace(/\bnoon\b|\bmidday\b/g, '12:00 pm').replace(/\bmidnight\b/g, '12:00 am')
    .replace(HALF_ONE, 'half past ')
    .replace(PAST_OR_TO, (_, m: string, way: string, h: string) => {
      const past = MINUTES[m] ?? parseInt(m), at = (WORD_NUMBERS[h] ?? Number(h)) * 60 + (way === 'past' ? past : -past);
      return `${Math.floor(at / 60) || 12}:${String(at % 60).padStart(2, '0')}`;
    })
    .replace(HOUR_IN_WORDS, (h) => String(WORD_NUMBERS[h]))
    .replace(/\b\d{1,2}\.\d{1,2}\.\d{2,4}\b/g, ' ')
    .replace(FROM_TO, (h, _, to, half) => (Number(h) < Number(to) ? `${h}${half}m` : h))
    .replace(AT_HOUR, (_, w, h) => `${w} ${WORD_NUMBERS[h] ?? h}:00`);
  const out: number[][] = [];
  for (const [, hh, mm, half, part] of t.matchAll(TIME)) {
    const h = Number(hh), min = Number(mm ?? 0);
    // "4 in the afternoon" is a time, but "a table for 4 tonight" isn't.
    if (h > 24 || min > 59 || (mm === undefined && !half && !/^(?:in|at)/.test(part ?? ''))) continue;
    const pm = half?.startsWith('p') || /afternoon|evening|night/.test(part ?? '');
    const am = half?.startsWith('a') || /morning/.test(part ?? '');
    if (pm && h <= 12) out.push([(h % 12) * 60 + min + 720]);
    else if (am && h <= 12) out.push([(h % 12) * 60 + min]);
    else if (h === 0 || h > 12 || hh!.startsWith('0')) out.push([(h % 24) * 60 + min]);
    else out.push([(h % 12) * 60 + min, (h % 12) * 60 + min + 720]);
  }
  return out;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthOf = (w: string) => MONTHS.findIndex((m) => m.toLowerCase().startsWith(w.slice(0, 3).toLowerCase())) + 1;
const YEAR_FIRST = /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/g;
const IN_FIGURES = /(?<![\d/.-])(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?![\d/-])/g;
const DAY_MONTH = new RegExp(`\\b${DAY}(?: of)?[- ](${MONTH})\\b\\.?,?(?:[- ](\\d{4}))?`, 'gi');
/** Not "June 4 pm" or "June 16:00": that's a time after a date. */
const MONTH_DAY = new RegExp(`\\b(${MONTH})\\.? (?:the )?${DAY}\\b(?!:| ?[ap]\\.?m\\b),?(?: (\\d{4}))?`, 'gi');
/** Every date said, as [year or 0, month, day]. 03/04 is read day first, as every task here writes it; 04/23 can only be April. */
export function dates(s: string): [number, number, number][] {
  const t = plain(s);
  const out: { at: number; d: [number, number, number] }[] = [];
  const add = (at: number, y: string | undefined, m: number, d: number) => {
    const year = y ? (y.length === 2 ? 2000 + Number(y) : Number(y)) : 0;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push({ at, d: [year, m, d] });
  };
  for (const m of t.matchAll(YEAR_FIRST)) add(m.index, m[1], Number(m[2]), Number(m[3]));
  for (const m of t.matchAll(DAY_MONTH)) add(m.index, m[3], monthOf(m[2]!), Number(m[1]));
  for (const m of t.matchAll(MONTH_DAY)) add(m.index, m[3], monthOf(m[1]!), Number(m[2]));
  for (const m of t.matchAll(IN_FIGURES)) {
    const [d, mon] = Number(m[2]) > 12 ? [Number(m[2]), Number(m[1])] : [Number(m[1]), Number(m[2])];
    add(m.index, m[3], mon, d);
  }
  return out.sort((a, b) => a.at - b.at).map((x) => x.d);
}

// ---------------------------------------------------------------- which part of the answer counts

const withoutLabel = (line: string) => line.replace(/^(?:final )?answer\s*(?:is)?\s*[:=-]\s*/i, '');
/** The last line said, which is where every task asks for the answer. */
export const lastLine = (a: Answer) => withoutLabel(lines(a.text).at(-1) ?? '');
/**
 * The line that holds the answer. Asked to "reply with just…" (`just`), a model that explains does so underneath:
 * a first line of a few words that `holds` an answer is the answer, right or wrong. Anywhere else it's the last line.
 */
export const answerLine = (a: Answer, just: boolean | undefined, holds: (line: string) => boolean) => {
  const first = withoutLabel(lines(a.text)[0] ?? ''), last = lastLine(a), n = words(first).length;
  return just && n <= 4 && n < words(last).length && holds(first) ? first : last;
};

/** What turns something down. But "not before 1", "can't until 1" and "not later than 1" all say 1. */
const NOT = String.raw`(?:\bnot(?! given)|n't|\bcannot|\bnever|\bno longer|\brather than|\binstead of|\bexcept)\b` +
  String.raw`(?![^,;:]*\b(?:before|until|(?:later|higher|more) than)\b)`;
const TO_CLAUSE_END = String.raw`(?:(?![,;:]|\.(?!\d)|\bbut\b|\bso\b| - ).|(?<=\d)[:,](?=\d))*`;
/** The line without what it turns down: "Priya, not Tom" says Priya, and "not Priya" says nobody. */
export const meant = (line: string) => line.replace(new RegExp(NOT + TO_CLAUSE_END, 'gi'), ' ').trim();

/** A choice between answers, which is no answer. */
const HEDGE = /\bor\b|\beither\b|\bmaybe\b|\bpossibly\b|\bnot sure\b|\bcould be\b/i;
/** A condition: "30 April, or 23 April if he takes medicine" and "30 April. If he takes medicine, 23 April". */
const CONDITION = /^.+\b(?:if|unless|though|perhaps)\b/i;
const BRACKET = /\([^()]*\)/g;
const REASON = new RegExp(String.raw`(?<=\S)(?:,? (?:as|because|since|while|when|who|which|after|before)\b` +
  String.raw`|, (?:covering|standing in)\b|,[^,]*\breplac(?:ing|ement)\b| - (?=\p{L})).*$`, 'iu');
/**
 * The line without remarks, which may name anything: "Dr Barlow (covering for Ms Lindqvist)" and "£865, because the £845
 * offer had ended". A line that hedges is kept whole, so that every answer it offers counts.
 */
const withoutRemarks = (line: string) =>
  (HEDGE.test(line) || CONDITION.test(line) ? line : line.replace(BRACKET, ' ').replace(REASON, '').trim());
/** What `read` finds in a line without its remarks and what it turns down, or with its remarks if that leaves nothing. */
export const saidIn = <T>(line: string, read: (s: string) => T[]): T[] => {
  const found = read(meant(withoutRemarks(line)));
  return found.length ? found : read(meant(line));
};
/** A sum ends in its answer: "£85.50 ÷ 9 = £9.50" says £9.50, and "£865 + £60 = £925" says £925. */
const afterSum = (line: string) => {
  const at = line.lastIndexOf('='), sum = line.slice(0, at), end = line.slice(at + 1);
  return at >= 0 && /\d/.test(sum) && /\d/.test(end) ? end : line;
};
/** What a line works out before its answer: "3.72, so 4 tins", "3.2 → 4", "6.67 rounded down to 6". */
const WORKING = /^.*(?:\bso\b|→|\bround\w*(?: up| down)? to\b)/i;

const near = (a: number, b: number, tol = 0) => Math.abs(a - b) <= tol + 1e-9 * Math.max(1, Math.abs(b));
const NOTHING = 'It gave no answer.';

// ---------------------------------------------------------------- checks for one answer on one line

interface One<T> {
  /** The task says "Reply with just…": see answerLine. */
  just?: boolean;
  /** What a right answer may say besides, such as the amounts in the question. */
  also?: T[];
}

/** What `number`, `time` and `date` share: the line says the right one and no other. */
function single<T>(a: Answer, just: boolean | undefined, k: {
  kind: string; want: string; read: (s: string) => T[]; right: (x: T) => boolean; also: (x: T) => boolean;
}): Mark {
  const line = answerLine(a, just, (l) => k.read(l).length > 0);
  if (!line) return no(NOTHING);
  const judge = (part: string): Mark => {
    const said = saidIn(part, (s) => k.read(afterSum(s))), others = said.filter((x) => !k.right(x));
    if (others.length === said.length) return no(`It ended “${clip(line)}”; the answer is ${k.want}.`);
    const unsure = HEDGE.test(part) || (CONDITION.test(part) && !k.right(said[0]!));
    if (others.every(k.also) && !(others.length && unsure)) return yes;
    return no(`It gave more than one ${k.kind}: “${clip(line)}”; the answer is ${k.want}.`);
  };
  const whole = judge(line);
  return !whole.ok && WORKING.test(line) && judge(line.replace(WORKING, '')).ok ? yes : whole;
}

/** This number and no other; `tol` is how far off it may be. */
export const number = (want: number, o: One<number> & { tol?: number } = {}): Check => (a) => single(a, o.just, {
  kind: 'number', want: String(want), read: numbers,
  right: (n) => near(n, want, o.tol),
  also: (n) => (o.also ?? []).some((x) => near(n, x)),
});

const showTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMinutes = (hhmm: string) => Number(hhmm.split(':')[0]) * 60 + Number(hhmm.split(':')[1]);
/** This time of day ('17:05') and no other. 5:05 without am or pm counts as either. */
export const time = (want: string, o: One<string> = {}): Check => (a) => single(a, o.just, {
  kind: 'time', want: showTime(toMinutes(want)), read: times,
  right: (t) => t.includes(toMinutes(want)),
  also: (t) => (o.also ?? []).some((x) => t.includes(toMinutes(x))),
});

/** This date ('2027-03-14') and no other. The year may be left out, not wrong. */
export const date = (want: string, o: One<string> = {}): Check => (a) => {
  const is = (x: [number, number, number], iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return x[1] === m && x[2] === d && (!x[0] || x[0] === y);
  };
  const [, m, d] = want.split('-').map(Number);
  return single(a, o.just, {
    kind: 'date', want: `${d} ${MONTHS[m! - 1]}`, read: dates,
    right: (x) => is(x, want),
    also: (x) => (o.also ?? []).some((k) => is(x, k)),
  });
};

/** Said straight after a name, these turn it down: "Priya won't". */
const TURNED_DOWN = String.raw`\s+(?:(?:is|was|does|did|has|wo|ca)n't|(?:is|was|does|did|has|will) not|cannot|(?:is )?no longer)\b`;
/** Names this one of the choices and none of the others. Each is a phrase, or several ways to say it. */
export const choice = (want: string | string[], others: (string | string[])[], o: { just?: boolean } = {}): Check => (a) => {
  const ways = [want].flat(), names = [ways, ...others.map((x) => [x].flat())];
  const named = (s: string) => names.filter((n) => n.some((w) => has(s, w)));
  const line = answerLine(a, o.just, (l) => named(l).length > 0);
  if (!line) return no(NOTHING);
  const said = saidIn(line, named).filter((n) => !n.some((w) => phrase(w, TURNED_DOWN).test(line)));
  if (!said.includes(ways)) return no(`It ended “${clip(line)}”; the answer is ${ways[0]}.`);
  const wrong = said.find((n) => n !== ways);
  return wrong ? no(`It also named ${wrong[0]}: “${clip(line)}”; the answer is ${ways[0]}.`) : yes;
};

const GUESS = new RegExp(String.raw`\b(?:but|though|probably|likely|perhaps|maybe|presumably|assum\w*|guess|must be|should be)\b` +
  String.raw`|\bsame (?:time )?as\b|\b(?:about|around|roughly|before) \d`, 'i');
/** It says "not given", as the task asked for when the text doesn't say, and offers no guess beside it. */
export const notGiven: Check = (a) => {
  const given = /(?:\bnot|n't) given\b/i, line = answerLine(a, true, (l) => given.test(l) || numbers(l).length > 0);
  if (!line) return no(NOTHING);
  const before = line.replace(BRACKET, ' ').split(given);
  if (before.length < 2) return no(`It ended “${clip(line)}”; the text doesn't say.`);
  return GUESS.test(line) || numbers(before[0]!).length ? no(`It guessed as well: “${clip(line)}”.`) : yes;
};

// ---------------------------------------------------------------- checks over the whole answer

/** The answer names every one of these; each is a phrase, or several ways to say it. */
export const holds = (...want: (string | string[])[]): Check => (a) => {
  if (!plain(a.text)) return no(NOTHING);
  const missing = want.map((w) => [w].flat()).find((w) => !w.some((x) => has(a.text, x)));
  return missing ? no(`It left out ${missing[0]}.`) : yes;
};
/** The answer says none of these. */
export const lacks = (...bad: string[]): Check => (a) => {
  if (!plain(a.text)) return no(NOTHING);
  const found = bad.find((b) => has(a.text, b));
  return found ? no(`It said “${found}”.`) : yes;
};
/** Talk round a list: a heading, or a sentence above or below it. */
const TALK = /[:!?]$|^\S+(?: \S+){2,}\.$/;
/** The answer is a list of exactly these, in any order (or this order), one a line or split by commas. A remark after one is fine. */
export const list = (want: (string | string[])[], o: { ordered?: boolean } = {}): Check => (a) => {
  const ls = lines(a.text), ways = want.map((w) => [w].flat()), known = (x: string) => ways.some((w) => isSame(x, ...w));
  if (!ls.length) return no(NOTHING);
  const isTalk = (l: string, next = '') => !known(l.replace(BULLET, '')) && (TALK.test(l) || (!BULLET.test(l) && BULLET.test(next)));
  while (ls.length > 1 && isTalk(ls[0]!, ls[1])) ls.shift();
  while (ls.length > 1 && isTalk(ls.at(-1)!)) ls.pop();
  // One line may open like a sentence: "You still need eggs, milk and flour."
  const opening = (x: string) => ways.flat().find((w) => same(x).endsWith(` ${same(w)}`)) ?? x;
  const split = (l: string) => l.replace(/^[^:]*:\s*/, '').split(/\s*[,;]\s*(?:(?:and|&)\s+)?|\s+(?:and|&|→)\s+/)
    .map((x, i) => (i || known(x) ? x : opening(x)));
  const unsure = ls.find((l) => HEDGE.test(l) && !known(l.replace(BULLET, '')));
  if (unsure) return no(`It wasn’t sure: “${clip(unsure)}”.`);
  // "🥬 One leek (large)" is a leek, and so is "Leeks: two" or "leeks with their tops on".
  const got = (ls.length === 1 ? split(ls[0]!) : ls)
    .map((x) => x.replace(BULLET, '').replace(/^[^\p{L}\p{N}]+/u, '').replace(BRACKET, ' '))
    .map((x) => same(same(x).replace(/^(?:one|single)\s+/, '')))
    .map((x) => (known(x) ? x : same(x.replace(/(?::|\s(?:with|-))\s.*$/, '')))).filter(Boolean);
  const missing = ways.find((w) => !got.some((g) => isSame(g, ...w)));
  if (missing) return no(`It left out ${missing[0]}.`);
  const extra = got.find((g) => !known(g));
  if (extra !== undefined) return no(`It added “${clip(extra)}”.`);
  if (got.length !== want.length) return no(`It listed ${got.length} things; there are ${want.length}.`);
  if (o.ordered && got.some((g, i) => !isSame(g, ...ways[i]!))) return no('It had them in the wrong order.');
  return yes;
};
/** A rule in code: true, or why not. */
export const rule = (fn: (text: string, a: Answer) => true | string): Check => (a) => {
  if (!plain(a.text)) return no(NOTHING);
  const r = fn(withoutThinking(a.text).trim(), a);
  return r === true ? yes : no(r);
};
/** Every check passes; the first that doesn't says why. */
export const all = (...checks: Check[]): Check => (a) => {
  for (const c of checks) {
    const m = c(a);
    if (!m.ok) return m;
  }
  return yes;
};

// ---------------------------------------------------------------- data: JSON answers and tool arguments

/** A leaf that decides for itself: true, or what was wanted. */
export type Leaf = ((v: unknown) => true | string) & { optional?: boolean; ordered?: boolean };
export type Shape = string | number | boolean | null | Leaf | Shape[] | { [k: string]: Shape };

/** One of these texts; case, articles and end punctuation don't matter. */
export const text = (...ways: string[]): Leaf => (v) => isSame(v, ...ways) || `“${ways[0]}”`;
/** Text that names all of these and is no longer than `max` characters. */
export const mentions = (ways: (string | string[])[], max = 400): Leaf => (v) =>
  (typeof v === 'string' && v.length <= max && ways.every((w) => [w].flat().some((x) => has(v, x)))) ||
  `something naming ${ways.map((w) => [w].flat()[0]).join(' and ')}`;
/** This time of day, in any usual way of writing it. */
export const clock = (hhmm: string): Leaf => (v) =>
  (typeof v === 'string' && times(v).length === 1 && times(v)[0]!.includes(toMinutes(hhmm))) || hhmm;
/** This date, in any usual way of writing it. */
export const day = (iso: string): Leaf => (v) =>
  (typeof v === 'string' && dates(v).length === 1 && date(iso)({ text: v, calls: [] }).ok) || iso;
/** This date and time together: 2027-01-15T18:30, with or without seconds or a zone. */
export const moment = (iso: string): Leaf => (v) => {
  const m = typeof v === 'string' ? v.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::00(?:\.0+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/) : null;
  return (!!m && `${m[1]}T${m[2]}` === iso) || iso;
};
export const anything: Leaf = () => true;
/** May be left out, null or empty; if it's there it must be right. */
export const optional = (s: Shape): Leaf => Object.assign((v: unknown) => {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return true as const;
  return differs(v, s, '') === null || show(s);
}, { optional: true });
/** The same items in any order. */
export const bag = (...items: Shape[]): Leaf => (v) => {
  if (!Array.isArray(v)) return 'a list';
  if (v.length !== items.length) return `${items.length} items`;
  const left = [...v];
  for (const it of items) {
    const i = left.findIndex((x) => differs(x, it, '') === null);
    if (i < 0) return `an item like ${show(it)}`;
    left.splice(i, 1);
  }
  return true;
};
const show = (v: unknown): string => {
  if (typeof v === 'function') { const r = (v as Leaf)(undefined); return r === true ? 'anything' : r; }
  if (Array.isArray(v)) return `[${v.map(show).join(', ')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).map(([k, x]) => `${k}: ${show(x)}`).join(', ')}}`;
  return JSON.stringify(v) ?? 'nothing';
};

/** Why `got` isn't `want`, or null. Keys must match exactly; numbers must be numbers, not text. */
export function differs(got: unknown, want: Shape, at: string): string | null {
  const here = at || 'it';
  if (typeof want === 'function') {
    const r = want(got);
    return r === true ? null : `${here} was ${clip(show(got), 60)}, not ${clip(r, 80)}`;
  }
  if (Array.isArray(want)) {
    if (!Array.isArray(got)) return `${here} wasn't a list`;
    if (got.length !== want.length) return `${here} had ${got.length} items, not ${want.length}`;
    for (let i = 0; i < want.length; i++) { const r = differs(got[i], want[i]!, `${at}[${i + 1}]`); if (r) return r; }
    return null;
  }
  if (want && typeof want === 'object') {
    if (!got || typeof got !== 'object' || Array.isArray(got)) return `${here} wasn't an object`;
    for (const k of Object.keys(want)) {
      const w = want[k]!, g = (got as Record<string, unknown>)[k];
      if (g === undefined && !(typeof w === 'function' && w.optional)) return `${at ? at + '.' : ''}${k} was missing`;
      const r = differs(g, w, at ? `${at}.${k}` : k);
      if (r) return r;
    }
    const extra = Object.keys(got).find((k) => !(k in want));
    return extra ? `${here === 'it' ? '' : here + ' '}had an extra “${extra}”`.trim() : null;
  }
  if (typeof want === 'string') return isSame(got, want) ? null : `${here} was ${clip(show(got), 60)}, not “${want}”`;
  const equal = typeof want === 'number' && typeof got === 'number' ? near(got, want) : got === want;
  return equal ? null : `${here} was ${clip(show(got), 60)}, not ${want}`;
}

/** The whole answer is JSON of this shape. A code fence around it is fine; words around it aren't. */
export const json = (want: Shape): Check => (a) => {
  const t = withoutThinking(a.text).trim();
  if (!t) return no(NOTHING);
  const body = t.match(/^```[a-z]*\s*\n([\s\S]*?)\n?```$/i)?.[1] ?? t;
  let v: unknown;
  try { v = JSON.parse(body); } catch { return no(/^[[{]/.test(body.trim()) ? 'It isn’t valid JSON.' : 'It wrote more than JSON.'); }
  const r = differs(v, want, '');
  return r ? no(`In the JSON, ${r}.`) : yes;
};

/** Exactly these tool calls, in any order. */
export const calls = (...want: { name: string; args: Shape }[]): Check => (a) => {
  if (!a.calls.length) return no(plain(a.text) ? `It answered in words: “${clip(plain(a.text).replace(/\s+/g, ' '))}”.` : NOTHING);
  const left: ToolCall[] = [...a.calls];
  for (const w of want) {
    const i = left.findIndex((c) => c.name === w.name && differs(c.args, w.args, '') === null);
    if (i >= 0) { left.splice(i, 1); continue; }
    const close = left.find((c) => c.name === w.name);
    return no(close ? `It called ${w.name}, but ${differs(close.args, w.args, '')}.` : `It never called ${w.name}.`);
  }
  return left.length ? no(`It also called ${left[0]!.name}.`) : yes;
};
/** No tool call: the right move is to answer or ask, and the words pass `then`. */
export const noCalls = (then: Check): Check => (a) =>
  (a.calls.length ? no(`It called ${a.calls[0]!.name} when it shouldn't have.`) : then(a));
