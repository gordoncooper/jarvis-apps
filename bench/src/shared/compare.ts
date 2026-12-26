// Two runs side by side: the verdict in words, and everything the page draws. The server and the sample use the same code.
import { changes, list, namesOf, valuesFor } from './names';
import { coinToss, gapOver, quicker, quickerOver, mayBeBetter, share, usual, type Cell, type Gap, type Quicker } from './stats';
import { KINDS, SIZES, type Kind, type ModelFacts, type Size, type Turn } from './types';

export interface Timing {
  size: Size; turn: Turn;
  /** Seconds to the first word, and how many of those went on thinking. */
  first: number; thinking: number;
  /** Words a second after that; 0 when nobody can say. */
  pace: number;
  /** A follow-up for which the server read most of the chat again. */
  reread: boolean;
  clock: 'felt' | 'server';
}
/** One run, as much of it as a comparison needs. */
export interface RunData {
  id: number;
  model: ModelFacts;
  /** By task: whether each go was right. */
  marks: Record<string, boolean[]>;
  /** Wrong for a reason that isn't the answer: it didn't fit, ran out of room, or the server refused to take the question. */
  tooLong: number; cutShort: number; refused: number;
  timings: Timing[];
  /** Lengths that were too long for its server. */
  noRoom: Size[];
}
export interface TaskInfo { hash: string; kind: Kind }
/** Picks so far, `left` to judge now, and `of` in a whole run. */
export interface Tally { a: number; b: number; neither: number; left: number; of: number }

export interface Side { id: number; name: string; model: ModelFacts; right: number | null; passes: { least: number; most: number } }
export interface KindRow { kind: Kind; a: number | null; b: number | null; tasks: number; gap: Gap | null; blind: 'a' | 'b' | 'both' | null }
export interface Pace { a: number | null; b: number | null; says: Quicker }
export interface SpeedRow { turn: Turn; size: Size; first: Pace; thinks: { a: number; b: number }; words: Pace }
/** Called once every pair has been judged, not each time it leans one way. */
export interface Taste extends Tally { says: 'a' | 'b' | 'close'; low: number; high: number }

export interface Comparison {
  a: Side; b: Side;
  overall: Gap | null;
  /** Tasks both were asked, of those a full pass asks both. */
  shared: number; of: number;
  kinds: KindRow[];
  speed: { rows: SpeedRow[]; words: Pace; answer: Pace; notes: string[] };
  taste: Taste;
  verdict: Verdict;
}
export interface Verdict {
  /**
   * better: right more often. quicker: too close on answers, so the quicker one. trade: too close, but the slower one may
   * well be better, so it's yours to weigh. close: nothing between them. early: too little asked.
   */
  call: 'better' | 'quicker' | 'trade' | 'close' | 'early';
  run: 'a' | 'b' | null;
  headline: string;
  /** What to do, where the headline doesn't say. */
  action: string;
  why: string;
  /** What to know before acting on it. */
  notes: string[];
  /** What to paste to run it. */
  values: string | null;
}

/** A typical answer: the wait for the first word of a middling question, then this many words. */
export const TYPICAL_WORDS = 120;
/** A difference in waiting that a person feels, in seconds. */
const FELT = 0.15;
/** Fewer tasks than this in common say too little to call anything. */
export const ENOUGH = 40;

const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
const inHundred = (marks: boolean[][]) => (marks.length ? 100 * mean(marks.map((m) => mean(m.map(Number)))) : null);
const round = Math.round;
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
/** A range rounded outwards, so that the words never claim more than the bubble. */
export const outward = (g: { low: number; high: number }) => ({ low: Math.floor(g.low + 1e-9), high: Math.ceil(g.high - 1e-9) });
/** The gap between the two scores as they're shown, so that a reader's subtraction comes out. */
export const shownGap = (c: Pick<Comparison, 'a' | 'b'>) => round(c.b.right!) - round(c.a.right!);

/** 0.4, 3½, 14: as a person would say it. */
export const seconds = (s: number) => {
  if (s >= 9.75) return String(round(s));
  if (s < 2) return s.toFixed(1).replace(/\.0$/, '');
  const halves = round(s * 2);
  return `${halves >> 1}${halves % 2 ? '½' : ''}`;
};
/** "about 7½ seconds, not 4½", or with a decimal where rounding would make them the same. */
const against = (one: number, other: number) => {
  const say = seconds(one) === seconds(other) ? (s: number) => s.toFixed(1) : seconds;
  return `about ${say(one)} ${say(one) === '1' ? 'second' : 'seconds'}, not ${say(other)}`;
};

/** `named` is what each run is called wherever else the page names it. */
export function compare(a: RunData, b: RunData, tasks: TaskInfo[], picks: Tally, named = namesOf(a.id === b.id ? [a] : [a, b])): Comparison {
  const both = tasks.filter((t) => a.marks[t.hash]?.length && b.marks[t.hash]?.length);
  const pair = (t: TaskInfo) => ({ a: a.marks[t.hash]!, b: b.marks[t.hash]! });
  const side = (r: RunData): Side => {
    const often = both.map((t) => r.marks[t.hash]!.length);
    return {
      id: r.id, name: named.get(r.id)!, model: r.model, right: inHundred(both.map((t) => r.marks[t.hash]!)),
      passes: { least: Math.min(...often, Infinity), most: Math.max(...often, 0) },
    };
  };
  const A = side(a), B = side(b), overall = gapOver(both.map(pair));

  const kinds: KindRow[] = KINDS.map((kind) => {
    const of = both.filter((t) => t.kind === kind), any = tasks.some((t) => t.kind === kind);
    const blind: KindRow['blind'] = kind === 'image' && any ? (!a.model.vision && !b.model.vision ? 'both' : !a.model.vision ? 'a' : !b.model.vision ? 'b' : null) : null;
    const alone = (r: RunData) => inHundred(tasks.filter((t) => t.kind === kind && r.marks[t.hash]?.length).map((t) => r.marks[t.hash]!));
    return {
      kind, tasks: of.length, blind, gap: gapOver(of.map(pair), { oneKind: true }),
      a: blind === 'b' ? alone(a) : inHundred(of.map((t) => a.marks[t.hash]!)), b: blind === 'a' ? alone(b) : inHundred(of.map((t) => b.marks[t.hash]!)),
    };
  }).filter((k) => k.tasks || k.blind);

  const counted = picks.a + picks.b, range = share(picks.b, counted), judged = counted + picks.neither >= picks.of;
  const taste: Taste = { ...picks, low: range.low, high: range.high, says: judged && counted && coinToss(picks.b, counted) <= 0.05 ? (picks.b > picks.a ? 'b' : 'a') : 'close' };
  const c = {
    a: A, b: B, overall, kinds, taste, speed: speeds(a, b, A.name, B.name),
    shared: both.length, of: tasks.filter((t) => t.kind !== 'image' || (a.model.vision && b.model.vision)).length,
  };
  return { ...c, verdict: judge(c, a, b) };
}

function speeds(a: RunData, b: RunData, nameA: string, nameB: string): Comparison['speed'] {
  const spots = (['new', 'then'] as Turn[]).flatMap((turn) => SIZES.map((size) => ({ turn, size })));
  const at = (r: RunData, s: { turn: Turn; size: Size }) => r.timings.filter((t) => t.turn === s.turn && t.size === s.size);
  const cells = (value: (t: Timing) => number, of: (t: Timing) => boolean = () => true): Cell[] =>
    spots.map((s) => ({ a: at(a, s).filter(of).map(value), b: at(b, s).filter(of).map(value) }));
  const timed = (t: Timing) => t.pace > 0, upside = (x: number | null) => (x === null ? null : 1 / x);
  const whole = (r: RunData) => at(r, { turn: 'new', size: 'middling' }).filter(timed).map((t) => t.first + TYPICAL_WORDS / t.pace), answers = { a: whole(a), b: whole(b) };
  const firsts = cells((t) => t.first), perWord = cells((t) => 1 / t.pace, timed), waits = quicker([...firsts, answers], FELT), wordSays = quicker(perWord), over = quickerOver(perWord);
  const thought = (r: RunData, s: (typeof spots)[number]) => { const x = at(r, s).map((t) => t.thinking); return x.length ? mean(x) : 0; };
  return {
    rows: spots.map((s, i) => ({
      ...s, first: { a: usual(firsts[i]!.a), b: usual(firsts[i]!.b), says: waits[i]! }, thinks: { a: thought(a, s), b: thought(b, s) },
      words: { a: upside(usual(perWord[i]!.a)), b: upside(usual(perWord[i]!.b)), says: wordSays[i]! },
    })),
    words: { a: upside(over.a), b: upside(over.b), says: over.says },
    answer: { a: usual(answers.a), b: usual(answers.b), says: waits.at(-1)! },
    notes: a.id === b.id ? timingNotes(a, nameA) : [...timingNotes(a, nameA), ...timingNotes(b, nameB)],
  };
}

/** What a reader should know about how one model was timed. */
function timingNotes(r: RunData, name: string): string[] {
  const later = r.timings.filter((t) => t.turn === 'then' && t.size !== 'short'), held = r.timings.filter((t) => t.clock === 'server');
  return [
    ...(later.length && later.filter((t) => t.reread).length > later.length / 2 ? [`${name} reads the whole chat again at every follow-up.`] : []),
    ...(held.length > r.timings.length / 2 ? [`Something in front of ${name}’s server holds each answer until it’s whole, so these are the server’s own times.`] : []),
    ...(r.noRoom.length ? [`The ${r.noRoom.at(-1)} question didn’t fit ${name} as its server is set up.`] : []),
  ];
}

/** Right answers decide. Only when those are too close does speed, and only a difference that a person would feel. */
function judge(c: Omit<Comparison, 'verdict'>, a: RunData, b: RunData): Verdict {
  const { a: A, b: B, overall } = c, quick = c.speed.answer, name = { a: A.name, b: B.name };
  if (!overall || overall.tasks < ENOUGH) {
    return {
      call: 'early', run: null, headline: 'Too early to say.', action: '', values: null, notes: [],
      why: `Both have answered ${overall?.tasks ?? 0} of the same questions. It takes at least ${ENOUGH} to tell them apart.`,
    };
  }
  const other = (x: 'a' | 'b') => (x === 'a' ? 'b' : 'a'), got = (x: 'a' | 'b') => round((x === 'a' ? A : B).right!);
  const faster = quick.says === 'a' || quick.says === 'b' ? quick.says : null;
  const typical = (x: 'a' | 'b') => `a typical answer takes ${against(quick[x]!, quick[other(x)]!)}.`;
  const notes: string[] = [];
  let v: Pick<Verdict, 'call' | 'run' | 'headline' | 'action' | 'why'>;
  if (overall.says !== 'close') {
    const w = overall.says, l = other(w);
    const wait = faster === l ? ` You’ll wait longer: ${typical(w)}` : faster === w ? ` It’s quicker too: ${typical(w)}`
      : quick.says === 'same' ? ' You’ll wait about as long for either.' : quick.a && quick.b ? ' Their speeds are too close to call.' : '';
    v = { call: 'better', run: w, headline: `Run ${name[w]}.`, action: '', why: `It got ${got(w)} in 100 right; ${name[l]} got ${got(l)}.${wait}` };
  } else {
    const maybe = mayBeBetter(overall), headline = 'Too close to call.', more = maybe && Math.min(A.passes.least, B.passes.least) < 3 ? ' Asking each question three times would narrow it.' : '';
    const scores = maybe && maybe !== faster ? `${name[maybe]} may be the better one: it got ${got(maybe)} in 100 right and ${name[other(maybe)]} got ${got(other(maybe))}, which could also be luck.`
      : got('a') === got('b') ? `Each got ${got('a')} in 100 right.` : `${name.a} got ${got('a')} in 100 right and ${name.b} got ${got('b')}, but another run could turn that round.`;
    v = !faster ? { call: 'close', run: null, headline, action: maybe ? 'No clear reason to change.' : 'No reason to change.', why: `${scores}${quick.says === 'same' ? ' You’d wait about as long for either.' : ''}${more}` }
      : maybe === other(faster) ? { call: 'trade', run: null, headline, action: `Run ${name[maybe]} if you can wait, ${name[faster]} if you can’t.`, why: `${scores} With ${name[faster]}, ${typical(faster)}${more}` }
        : { call: 'quicker', run: faster, headline, action: `Run ${name[faster]}: it’s quicker.`, why: `${scores} With ${name[faster]}, ${typical(faster)}` };
  }
  const blind = c.kinds.find((k) => k.kind === 'image')?.blind;
  if (blind === 'a' || blind === 'b')
    notes.push(`${(blind === 'a' ? A : B).model.vision === false ? `${name[blind]} can’t read pictures` : `${name[blind]}’s server doesn’t say it can read pictures`}, and ${name[other(blind)]} can. Questions with pictures are left out of both scores.`);
  if (c.taste.says !== 'close' && v.run && c.taste.says !== v.run)
    notes.push(`Your own picks went the other way: ${name[c.taste.says]}, ${c.taste[c.taste.says]} times out of ${c.taste.a + c.taste.b}.`);
  for (const [x, r] of [['a', a], ['b', b]] as const) {
    if (r.tooLong) notes.push(`${plural(r.tooLong, 'question was', 'questions were')} too long for ${name[x]} as its server is set up${r.model.context ? `, with room for ${r.model.context} tokens` : ''}. Wrong, then.`);
    if (r.refused) notes.push(`${name[x]}’s server refused ${plural(r.refused, 'question')}. Wrong, then.`);
    if (r.cutShort > 0.05 * Object.values(r.marks).flat().length) notes.push(`${name[x]} ran out of room ${plural(r.cutShort, 'time')}, mostly while thinking. Wrong, then.`);
  }
  if (c.shared < c.of) notes.push(`This rests on ${c.shared} of ${c.of} questions: the ones both have answered.`);
  const apart = A.id !== B.id && A.model.id === B.model.id ? changes(A.model, B.model) : [];
  if (apart.length) notes.push(`They’re the same model, set up differently. ${name.b} has ${list(apart)}.`);
  return { ...v, notes, values: v.run ? valuesFor((v.run === 'a' ? A : B).model, (v.run === 'a' ? B : A).model) : null };
}
