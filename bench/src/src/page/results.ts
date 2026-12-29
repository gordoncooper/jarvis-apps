// What a comparison looks like: the verdict on the level, each kind of job, and how long you'd wait.
import { outward, plural, seconds, shownGap, TYPICAL_WORDS, type Comparison, type KindRow, type Pace, type Side } from '../shared/compare';
import { list, valuesFor } from '../shared/names';
import type { RunInfo } from '../shared/state';
import { KIND_NAMES, type Size, type Turn } from '../shared/types';
import { calm, choose, day, h, put, wide } from './dom';
import { reach, Rig, scaleOver, steelRule, tag, vial, type Lane, type Who } from './level';

const WHO: Who[] = ['a', 'b'];
const minus = (n: number) => (n < 0 ? `−${-n}` : String(n));
const signed = (n: number) => (n > 0 ? `+${n}` : minus(n));

export const count = (n: number) => ['never', 'once', 'twice', ...'three four five six seven eight nine ten'.split(' ').map((w) => `${w} times`)][n] ?? `${n} times`;

/** Draw once it has a width, and again whenever that changes. */
export function sized<E extends HTMLElement>(host: E, draw: (width: number) => void): E {
  let last = 0;
  new ResizeObserver(() => {
    const w = host.clientWidth;
    if (w > 0 && w !== last) { last = w; draw(w); }
  }).observe(host);
  return host;
}

/** "Kestrel is ahead by 13, somewhere between 6 and 20", from the leader's side. */
function aheadBy(c: Comparison): string {
  const n = shownGap(c), r = outward(c.overall!), who: Who = n > 0 || (n === 0 && r.high >= -r.low) ? 'b' : 'a', name = c[who].name;
  const [low, high] = who === 'b' ? [r.low, r.high] : [-r.high, -r.low];
  if (n === 0) return `They’re level, but ${name} could be anything from ${-low} behind to ${high} ahead.`;
  return `${name} is ahead by ${Math.abs(n)}, somewhere between ${low >= 0 ? `${low} and ${high}` : `${-low} behind and ${high} ahead`}.`;
}

export function verdict(c: Comparison, runs: RunInfo[]): HTMLElement {
  const v = c.verdict, early = v.call === 'early', info = (s: Side) => runs.find((r) => r.id === s.id);
  const role = (s: Side) => ({ baseline: 'the one you run', candidate: 'the newcomer', none: `measured ${day(info(s)?.started ?? 0)}` })[info(s)?.now ?? 'none'];
  const foot = (who: Who) => h(`div.foot.${who}`, tag(who, 36, true), h('span.n', early ? '–' : Math.round(c[who].right!)), h('span.w', h('b', c[who].name), role(c[who])));
  const host = h('div.rig'), rig = new Rig(host, { a: c.a.name, b: c.b.name }, early);
  const to = early ? null : { a: c.a.right!, b: c.b.right!, low: c.overall!.low, high: c.overall!.high };
  let first = true;
  sized(host, () => {
    if (!to) return rig.build(null);
    rig.settle(to, !first || calm());
    first = false;
  });
  const clear = !early && c.overall!.says !== 'close', run = v.run && c[v.run], yours = run && info(run)?.now === 'baseline';
  const least = Math.min(c.a.passes.least, c.b.passes.least), most = Math.max(c.a.passes.most, c.b.passes.most), often = least === most ? count(most) : `from ${count(least)} to ${count(most)}`;
  return h('section.verdict', { 'aria-labelledby': 'say' },
    h('div.wrap.say', h('h1', { id: 'say' }, v.headline), v.action && h('p.action', v.action), h('p', v.why)),
    host,
    h('div.plate', h('div.wrap.feet', foot('a'), h('p.unit', 'right answers', h('br'), 'in 100'), foot('b'))),
    h('div.wrap.cap',
      !early && h('p', h('b', aheadBy(c)), ' ', clear
        ? 'The bubble is that range. It’s clear of the two lines, so luck is unlikely to be the reason.'
        : 'The bubble is that range. It touches the two lines, so the lead could be nothing.'),
      v.notes.map((n) => h('p.note', n)),
      yours ? h('p', `${run.name} is the one you run, so there’s nothing to change.`)
        : v.values && h('a.btn', { href: '#values' }, `How to switch to ${run!.name}`),
      !early && h('p.small', `Each was asked the same ${plural(c.shared, 'question')}, ${often}. A range made this way misses the truth less than 1 time in 20.`)));
}

/** One model measured, and nothing yet to hold it against. */
export function alone(c: Comparison): HTMLElement {
  const { a } = c, wait = c.speed.answer.a, host = h('div.rig'), rig = new Rig(host, { a: a.name, b: 'The next one' }, true);
  sized(host, () => rig.build(null));
  return h('section.first', { 'aria-labelledby': 'ah' }, h('div.wrap', h('div.left', h('h1', { id: 'ah' }, `${a.name} got ${Math.round(a.right!)} in 100 right`),
    h('p.b', wait ? `A typical answer takes about ${seconds(wait)} seconds. ` : '', 'That says little on its own. Put another model on this server, or give it a server of its own, and measure it: Bench compares the two and says which to run.'))),
  host, h('div.plate'));
}

// ---------------------------------------------------------------- kinds

export function kinds(c: Comparison): HTMLElement {
  const says = (k: KindRow) => (k.blind || !k.gap ? 'none' : k.gap.says);
  const of = (w: string) => c.kinds.filter((k) => says(k) === w);
  const better = WHO.filter((w) => of(w).length).map((w) => `${c[w].name} is better at ${list(of(w).map((k) => KIND_NAMES[k.kind].name.toLowerCase()))}`);
  const scale = reach(50, c.kinds.flatMap((k) => (k.gap && !k.blind ? [k.gap] : [])));
  const row = (k: KindRow) => {
    const { name, about } = KIND_NAMES[k.kind], shut = k.blind ? (k.blind === 'both' ? 'Neither is said to see pictures' : c[k.blind].model.vision === false ? `${c[k.blind].name} can’t see pictures` : `${c[k.blind].name} may not see pictures`) : 'Not measured';
    const r = k.gap && outward(k.gap), measured = says(k) !== 'none', n = (x: number | null) => (x === null ? '' : String(Math.round(x)));
    const gap = Math.round(k.b ?? 0) - Math.round(k.a ?? 0), glass = h('span.v', { 'aria-hidden': 'true' });
    sized(glass, (w) => put(glass, vial(w, { scale, step: 20, minor: 10, range: measured ? { low: k.gap!.low, high: k.gap!.high } : null, shut, r: wide() ? 14 : 13 })));
    const spoken = measured
      ? `${name}: ${c.a.name} ${n(k.a)}, ${c.b.name} ${n(k.b)}, from ${plural(k.tasks, 'question')}. ${says(k) === 'close' ? 'Too close to call' : `${c[says(k) as Who].name} is better`}: ${c.b.name} is between ${minus(r!.low)} and ${minus(r!.high)} ahead.`
      : `${name}: not measured. ${shut}.`;
    return h('li.row', h('span.sr', spoken),
      h('span.nm', { 'aria-hidden': 'true', title: about }, name),
      h('span.gap', { 'aria-hidden': 'true' }, measured && [h('b', signed(gap)), `, ${minus(r!.low)} to ${minus(r!.high)}`]),
      h('span.s', { 'aria-hidden': 'true' }, n(k.a)), glass, h('span.s.b', { 'aria-hidden': 'true' }, n(k.b)));
  };
  const over = h('div.v');
  sized(over, (w) => put(over, scaleOver(w, scale, wide() ? 14 : 13)));
  const group = (title: string, ks: KindRow[]) => ks.length > 0 && h('div.grp', h('h3', title), h('ul', ks.map(row)));
  return h('section.kinds.enamel', { 'aria-labelledby': 'kh' }, h('div.wrap',
    h('div.top',
      h('h2', { id: 'kh' }, better.length ? list(better) : 'No one kind of job settles it'),
      h('p.lede', `With so few questions of each kind, only a very big gap can show. Each bubble is how far ahead ${c.b.name} could be, in right answers in 100: if it touches the two lines, the gap could be nothing.`)),
    h('div.scale', { 'aria-hidden': 'true' }, tag('a', 28, true), h('div', h('div.ends', h('span', 'ahead'), h('span', 'ahead')), over), tag('b', 28, true), h('span.lead', 'Gap, and its range')),
    group(`${c.a.name} is better`, of('a')), group(`${c.b.name} is better`, of('b')), group('Too close to call', of('close')), group('Not measured', of('none'))));
}

// ---------------------------------------------------------------- speed

/** The same words for both, TYPICAL_WORDS of them, so that only the waiting differs. */
export const REPLAY = ('Yes, and it keeps well if you’re quick about it. The thing to watch is how long the rice sits warm, so cool it within the hour: spread it thin on a ' +
  'cold tray, then pack it flat in bags with the air pressed out. It keeps well for about a month. When you want it, tip it straight ' +
  'from the bag into a pan with a splash of water, put a lid on, and stir now and then until it steams all the way through. Eat it at once, and don’t heat the ' +
  'same portion twice. If it was left out overnight, let it go. Write the date on each bag, because they all look the same by spring.').split(' ');
const LENGTH: Record<Size, string> = { short: 'one line', middling: 'a page pasted in', long: 'ten pages pasted in' };
const shown = (s: number) => (s < 9.95 ? s.toFixed(1) : String(Math.round(s)));

function speedTitle(c: Comparison): string {
  const { says, a, b } = c.speed.answer;
  if (says === 'same') return 'You’d wait about as long for either';
  if (says === 'unsure') return 'Too close to call on speed';
  const part = says === 'a' ? a! / b! : b! / a!;
  return `${c[says].name} answers in ${part < 0.4 ? 'well under half the time' : part < 0.58 ? 'about half the time' : part < 0.72 ? 'about two thirds of the time' : 'a bit less time'}`;
}

export function speed(c: Comparison): HTMLElement | null {
  const { rows, words, notes } = c.speed;
  if (!words.a || !words.b) return null;
  let turn: Turn = 'new', size: Size = 'middling', frame = 0;
  const at = () => rows.find((x) => x.turn === turn && x.size === size)!;
  const lanes = (): Record<Who, Lane | null> => {
    const r = at(), lane = (w: Who): Lane | null => {
      const first = r.first[w], rate = r.words[w];
      return first === null || rate === null ? null : { first, thinks: r.thinks[w] > 0.3 ? Math.min(r.thinks[w], first) : 0, total: first + TYPICAL_WORDS / rate };
    };
    return { a: lane('a'), b: lane('b') };
  };
  const figures = { a: h('span.fig'), b: h('span.fig') }, rule = h('div', { 'aria-hidden': 'true' }), button = h('button.btn', { type: 'button', onclick: () => play() }, 'Play it at real speed');
  const sheets = { a: { state: h('p.st'), said: h('div.said') }, b: { state: h('p.st'), said: h('div.said') } };
  let move = (_: number) => {};
  const show = (t: number) => {
    const now = lanes();
    move(t);
    for (const w of WHO) {
      const l = now[w], { state, said } = sheets[w];
      if (!l) { state.textContent = 'Not timed'; said.textContent = ''; continue; }
      const n = Math.max(0, Math.min(TYPICAL_WORDS, Math.floor((t - l.first) * at().words[w]! + 1e-6)));
      state.textContent = t < l.first - l.thinks ? `Waiting, ${t.toFixed(1)} s` : t < l.first ? `Thinking, ${t.toFixed(1)} s` : t < l.total - 1e-6 ? `Answering, ${t.toFixed(1)} s` : `Done in ${shown(l.total)} s`;
      const text = REPLAY.slice(0, n).join(' ');
      if (said.textContent !== text) { said.textContent = text; said.scrollTop = said.scrollHeight; }
    }
  };
  const play = () => {
    cancelAnimationFrame(frame);
    button.textContent = 'Start again';
    const t0 = performance.now(), l = lanes(), last = Math.max(l.a?.total ?? 0, l.b?.total ?? 0);
    const go = (now: number) => {
      const t = Math.max(0, (now - t0) / 1000);
      show(Math.min(t, last));
      if (t < last) frame = requestAnimationFrame(go); else button.textContent = 'Play it again';
    };
    frame = requestAnimationFrame(go);
  };
  const draw = () => {
    cancelAnimationFrame(frame);
    const now = lanes(), w = rule.clientWidth;
    if (w) { const r = steelRule(w, now); move = r.move; put(rule, r.svg); }
    for (const x of WHO) put(figures[x], now[x] ? ['First word at ', h('b', `${shown(now[x]!.first)} s`), ', then ', h('b', Math.round(at().words[x]!)), ' words a second'] : 'Not timed at this length');
    show(Math.min(...[now.a?.total, now.b?.total].filter((x) => x !== undefined)));
    button.textContent = 'Play it at real speed';
  };
  sized(rule, draw);
  const lengthOf = document.createTextNode(LENGTH[size]);
  const cell = (p: Pace, w: Who, say: (x: number) => string) => h(`td${p.says === w ? '.quick' : ''}`, p[w] === null ? '–' : say(p[w]!));
  const who = (w: Who) => h('div.sheet', h('div.who', tag(w, 24), c[w].name), sheets[w].state, sheets[w].said);
  const heads = () => WHO.map((w) => h('th', { scope: 'col' }, h('span.sr', c[w].name), tag(w, 24)));
  return h('section.speed', { 'aria-labelledby': 'sh' }, h('div.wrap',
    h('div.left',
      h('h2', { id: 'sh' }, speedTitle(c)),
      h('div.controls',
        h('div', h('span.field', 'You send'), choose<Turn>('You send', [['new', 'A new question'], ['then', 'A follow-up']], turn, (v) => { turn = v; draw(); if (!calm()) play(); })),
        h('div', h('span.field', 'How long it is'), choose<Size>('How long it is', [['short', 'Short'], ['middling', 'Middling'], ['long', 'Long']], size, (v) => { size = v; lengthOf.textContent = LENGTH[v]; draw(); if (!calm()) play(); })),
        button)),
    h('div.right',
      h('div.lane', tag('a', 26), figures.a), rule, h('div.lane.b', tag('b', 26), figures.b),
      h('p.asked', 'The same answer at each one’s pace, after a question with ', lengthOf, '.'),
      h('div.sheets', who('a'), who('b')),
      h('table.waits',
        h('thead', h('tr', h('td'), h('th', { scope: 'colgroup', colspan: 2 }, 'Seconds to the first word'), h('th', { scope: 'colgroup', colspan: 2 }, 'Words a second')), h('tr', h('td'), heads(), heads())),
        h('tbody', rows.map((r) => h('tr', h('th', { scope: 'row' }, `${r.turn === 'new' ? 'New' : 'Follow-up'}, ${r.size}`),
          WHO.map((w) => cell(r.first, w, shown)), WHO.map((w) => cell(r.words, w, (x) => String(Math.round(x)))))))),
      h('p.small', 'Bold where one is clearly quicker. Each was timed on the server it runs on, with its card and settings. ', notes.join(' ')))));
}

// ---------------------------------------------------------------- values

export function values(c: Comparison): HTMLElement | null {
  const runs = WHO.map((w) => ({ w, yaml: valuesFor(c[w].model, c[w === 'a' ? 'b' : 'a'].model) })).filter((x) => x.yaml);
  if (!runs.length) return null;
  const pick = c.verdict.run, first = runs.find((r) => r.w === pick) ?? runs.at(-1)!;
  const code = h('pre', { tabindex: '0' }), copy = h('button.btn.pale', { type: 'button' }, 'Copy');
  const title = h('h2', { id: 'vh' });
  const show = (w: Who) => { title.textContent = `To run ${c[w].name}`; code.textContent = runs.find((r) => r.w === w)!.yaml; copy.textContent = 'Copy'; };
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code.textContent!); copy.textContent = 'Copied'; } catch {
      getSelection()!.selectAllChildren(code);
      copy.textContent = 'Selected: copy it now';
    }
  });
  show(first.w);
  return h('section.values', { id: 'values', 'aria-labelledby': 'vh' }, h('div.wrap',
    h('div.left', title,
      h('p.b', 'These go in the ', h('code', 'llama-cpp'), ' entry in your env’s ', h('code', 'values/apps.yaml'), '. If it has ', h('code', 'values:'), ' already, change these lines inside it: of two, only the last counts. If the entry has a ', h('code', 'models:'), ' list, ', h('code', 'LLAMA_ARG_HF_REPO'), ' is refused beside it: the model goes into the list instead, as ', h('code', 'llama-cpp'), '’s README shows.'),
      h('p.b', h('code', 'LLAMA_ARG_CTX_SIZE'), ' is the room for a chat that it was measured with. It fits a card with as much free memory, and the same other settings. For a smaller one, leave that line out and the server works out what fits.')),
    h('div.right', runs.length > 1 && choose<Who>('Which model', runs.map((r) => [r.w, c[r.w].name]), first.w, show), h('div.code', code, copy))));
}
