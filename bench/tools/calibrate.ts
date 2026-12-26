// How often Bench's rules are wrong, tried on made-up models whose true gap is known.
//   bun tools/calibrate.ts [trials]
// A task has a difficulty and each model a leaning on it, so some tasks are always right, some never, and the two models
// agree on more than chance would have. Every trial draws new tasks: the range has to hold for tasks like these, not only these.
import { coinToss, gapOver, mayBeBetter, quicker, type Gap } from '../src/shared/stats';

const TRIALS = Number(Bun.argv[2] ?? 20_000);

/** Mulberry32: the same draws every time. */
export function dice(seed: number) {
  const next = () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const bell = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, bell };
}

export interface World { a: number; b: number; hard: number; alike: number }
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
/** One task's chances for the two models. */
function task(w: World, d: ReturnType<typeof dice>): [number, number] {
  const shared = Math.sqrt(w.alike) * d.bell(), own = Math.sqrt(1 - w.alike);
  return [logistic(w.a + w.hard * (shared + own * d.bell())), logistic(w.b + w.hard * (shared + own * d.bell()))];
}
/** The gap over all the tasks there could be. */
export function truth(w: World): number {
  if (w.a === w.b) return 0;
  const d = dice(99);
  let sum = 0;
  for (let i = 0; i < 200_000; i++) { const [p, q] = task(w, d); sum += q - p; }
  return (100 * sum) / 200_000;
}
const go = (p: number, passes: number, d: ReturnType<typeof dice>) => Array.from({ length: passes }, () => d.next() < p);

export function tryOut(w: World, tasks: number, passes: number, trials: number, oneKind = false, seed = 1) {
  const real = truth(w), d = dice(seed);
  let held = 0, called = 0, wrong = 0, again = 0, against = 0, width = 0;
  for (let i = 0; i < trials; i++) {
    const chances = Array.from({ length: tasks }, () => task(w, d));
    const run = (): Gap => gapOver(chances.map(([p, q]) => ({ a: go(p, passes, d), b: go(q, passes, d) })), { oneKind })!;
    const g = run();
    held += Number(g.low <= real && real <= g.high);
    width += (g.high - g.low) / 2;
    if (g.says === 'close') continue;
    called++;
    wrong += Number(real === 0 || (g.says === 'b') !== real > 0);
    const second = run();
    again += Number((second.gap > 0) === (g.says === 'b'));
    against += Number(second.says !== 'close' && second.says !== g.says);
  }
  return { real, held: held / trials, called: called / trials, wrong: wrong / trials, again: called ? again / called : NaN, against: called ? against / called : NaN, width: width / trials };
}

if (import.meta.main) {
  const pc = (x: number) => (Number.isNaN(x) ? '    –' : `${(100 * x).toFixed(1).padStart(5)}`), row = (...x: string[]) => console.log(x.join('  '));
  const worlds: [string, World][] = [
    ['equal, middling', { a: 1, b: 1, hard: 2.5, alike: 0.75 }], ['equal, near perfect', { a: 6.5, b: 6.5, hard: 2.5, alike: 0.75 }], ['equal, poor', { a: -1.5, b: -1.5, hard: 2.5, alike: 0.75 }],
    ['equal, agree on almost all', { a: 1, b: 1, hard: 8, alike: 0.99 }], ['equal, little in common', { a: 1, b: 1, hard: 3, alike: 0.2 }],
    ['5 apart', { a: 1, b: 1.45, hard: 2.5, alike: 0.75 }], ['10 apart', { a: 1, b: 1.98, hard: 2.5, alike: 0.75 }], ['15 apart', { a: 1, b: 2.58, hard: 2.5, alike: 0.75 }], ['20 apart', { a: 1, b: 3.3, hard: 2.5, alike: 0.75 }],
  ];
  for (const passes of [1, 3]) {
    console.log(`\nAll 113 tasks, ${passes === 1 ? 'one pass' : 'three passes'}. Percent of ${TRIALS} trials.`);
    row('world'.padEnd(27), 'true gap', 'range holds it', 'winner called', 'false winner', 'leads again', 'reversed', 'half-width');
    for (const [name, w] of worlds) {
      const r = tryOut(w, 113, passes, TRIALS);
      row(name.padEnd(27), r.real.toFixed(1).padStart(8), pc(r.held).padStart(14), pc(r.called).padStart(13), pc(r.wrong).padStart(12), pc(r.again).padStart(11), pc(r.against).padStart(8), r.width.toFixed(1).padStart(10));
    }
  }

  console.log('\nWhat it says when the better one, b, is slower. Percent of trials.');
  row('world'.padEnd(27), 'goes', 'run b', 'b if you can wait', 'run a, it’s quicker');
  for (const [name, w] of worlds.filter(([n]) => n === 'equal, middling' || n.endsWith('apart'))) for (const passes of [1, 3]) {
    const d = dice(11), said = { better: 0, trade: 0, quicker: 0 };
    for (let i = 0; i < TRIALS; i++) {
      const g = gapOver(Array.from({ length: 113 }, () => task(w, d)).map(([p, q]) => ({ a: go(p, passes, d), b: go(q, passes, d) })))!;
      said[g.says === 'b' ? 'better' : g.says === 'close' && mayBeBetter(g) === 'b' ? 'trade' : 'quicker']++;
    }
    row(name.padEnd(27), String(passes).padStart(4), pc(said.better / TRIALS), pc(said.trade / TRIALS).padStart(17), pc(said.quicker / TRIALS).padStart(19));
  }

  // Looking after each pass, and at eight kinds at once.
  const d = dice(5), equal = worlds[0]![1];
  let peeked = 0, kinds = 0;
  for (let i = 0; i < TRIALS; i++) {
    const chances = Array.from({ length: 113 }, () => task(equal, d)), all = chances.map(([p, q]) => ({ a: go(p, 3, d), b: go(q, 3, d) }));
    peeked += Number([1, 2, 3].some((n) => gapOver(all.map((t) => ({ a: t.a.slice(0, n), b: t.b.slice(0, n) })))!.says !== 'close'));
    kinds += Number(Array.from({ length: 8 }, (_, k) => all.slice(k * 14, k * 14 + 14)).some((of) => gapOver(of, { oneKind: true })!.says !== 'close'));
  }
  console.log(`\nEqual models, a false winner in any of three looks: ${pc(peeked / TRIALS)}%. Any of eight kinds wrongly marked: ${pc(kinds / TRIALS)}%.`);

  console.log('\nSpeed: six timings a cell, six cells, 5% noise, now and then one held up to twice as long.');
  for (const ratio of [1, 1.05, 1.2, 1.5]) {
    let any = 0, right = 0, cells = 0;
    for (let i = 0; i < TRIALS / 4; i++) {
      const side = (x: number) => Array.from({ length: 6 }, () => x * Math.exp(0.05 * d.bell()) * (d.next() < 0.05 ? 2 : 1));
      const says = quicker([0.4, 1, 6, 0.3, 0.4, 0.5].map((s) => ({ a: side(s), b: side(s * ratio) })));
      any += Number(says.some((x) => x === 'b' || (ratio === 1 && x === 'a')));
      right += says.filter((x) => x === 'a').length;
      cells += 6;
    }
    console.log(`  ${ratio === 1 ? 'the same' : `${Math.round((ratio - 1) * 100)}% slower`}: called ${pc(right / cells)}% of cells, a wrong call on ${pc(any / (TRIALS / 4))}% of pages`);
  }
  console.log('\nThe same speed, but every timing varies by nature, as thinking does: a wrong call on this many pages.');
  for (const spread of [0.1, 0.2, 0.3, 0.5, 0.8]) {
    let any = 0;
    const side = (x: number) => Array.from({ length: 6 }, () => x * Math.exp(spread * d.bell()));
    for (let i = 0; i < TRIALS / 4; i++) any += Number(quicker([0.4, 1, 6, 0.3, 0.4, 0.5].map((s) => ({ a: side(s), b: side(s) }))).some((x) => x === 'a' || x === 'b'));
    console.log(`  by ${Math.round(100 * spread)}%: ${pc(any / (TRIALS / 4))}%`);
  }
  const need = (n: number) => { let k = Math.ceil(n / 2); while (coinToss(k, n) > 0.05) k++; return k; };
  console.log(`\nTaste: a winner needs ${[8, 12, 16].map((n) => `${need(n)} of ${n}`).join(', ')}.`);
}
