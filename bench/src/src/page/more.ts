// Every question with both answers, your own tasks, and the runs that are kept.
import { plural, type Comparison } from '../shared/compare';
import { quantOf } from '../shared/names';
import { ownCheck } from '../shared/own';
import type { Api, Detail, Line, State } from '../shared/state';
import { KIND_NAMES, KINDS } from '../shared/types';
import { choose, day, drawn, h, prose, put } from './dom';
import { tag, type Who } from './level';
import { press } from './run';

/** How many of the widest splits to show at first, half of them from each side. */
const FEW = 10;

const WHO: Who[] = ['b', 'a'];

/** A mark for each go: filled is right, hollow is wrong; round and square as everywhere else. */
const pips = (who: Who, goes: boolean[]) => {
  const one = (ok: boolean, i: number) => who === 'a' ? `<circle cx="${i * 17 + 8}" cy="8" r="6" ${paint(ok, who)}/>` : `<rect x="${i * 17 + 2}" y="2" width="12" height="12" ${paint(ok, who)}/>`;
  return drawn(`<svg class="pips" width="${Math.max(1, goes.length) * 17}" height="16" aria-hidden="true">${goes.length ? goes.map(one).join('') : '<path d="M2 8h12" stroke="#5c7065" stroke-width="2"/>'}</svg>`);
};
const paint = (ok: boolean, who: Who) => (ok ? `fill="${who === 'a' ? '#2459b8' : '#ee6a1e'}" stroke="#16241f" stroke-width="1.2"` : 'fill="none" stroke="#16241f" stroke-width="1.6"');
const share = (x: boolean[]) => (x.length ? x.filter(Boolean).length / x.length : NaN);

export function lines(c: Comparison, all: Line[], api: Api): HTMLElement {
  const shown = h('div.lines'), names = { a: c.a.name, b: c.b.name };
  const differ = all.filter((l) => l.a.length && l.b.length && share(l.a) !== share(l.b));
  const detail = (d: Detail) => h('div.detail',
    h('div.q', h('h3', 'The question'), h('div.ask', d.prompt), d.image && h('img', { src: `/images/${d.image}`, alt: 'The picture that goes with the question', loading: 'lazy' }), h('h3', 'A right answer'), h('p', d.line.want)),
    (['a', 'b'] as Who[]).map((w) => h('div.goes', h('h3', tag(w, 22), names[w]), !d[w].length && h('p.small', 'Not asked.'), d[w].map((g) => h('div.go',
      h('p.mark', h(`b${g.ok ? '.ok' : '.no'}`, g.ok ? 'Right' : 'Wrong'), g.ok ? '' : `: ${g.why.replace(/^\p{Lu}(?=\p{Ll})/u, (x) => x.toLowerCase())}`, h('span.small', ` ${g.seconds.toFixed(1)} s${g.thought ? ', after thinking' : ''}`)),
      g.calls.length > 0 && h('pre', g.calls.join('\n')), g.text.trim() && prose(g.text.length > 6000 ? `${g.text.slice(0, 6000)}…` : g.text))))));
  const row = (l: Line) => {
    const body = h('div.open', { hidden: true }), says = (w: Who) => (l[w].length ? `${names[w]} ${l[w].filter(Boolean).length} of ${l[w].length}` : `${names[w]} not asked`);
    const button = h('button.line', { type: 'button', 'aria-expanded': 'false', onclick: async () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      body.hidden = !open;
      if (open && !body.hasChildNodes()) {
        put(body, h('p.small', 'Fetching both answers…'));
        try { put(body, detail(await api.detail(c.a.id, c.b.id, l.hash))); } catch (e) { put(body, h('p.oops', (e as Error).message)); }
      }
    } }, h('span.title', l.title), h('span.sr', `. ${says('a')}, ${says('b')}.`), pips('a', l.a), pips('b', l.b));
    return h('li', button, body);
  };
  const byKind = (of: Line[]) => KINDS.filter((k) => of.some((l) => l.kind === k)).map((k) => [h('h3', KIND_NAMES[k].name), h('ul', of.filter((l) => l.kind === k).map(row))]);
  const apart = (l: Line) => Math.abs(share(l.a) - share(l.b));
  differ.sort((p, q) => apart(q) - apart(p));
  const side = (w: Who) => differ.filter((l) => (w === 'a') === share(l.a) > share(l.b)), few = [...side('b').slice(0, FEW / 2), ...side('a').slice(0, FEW / 2)];
  const list = (which: 'differ' | 'all') => {
    if (which === 'all') return put(shown, byKind(all));
    if (!differ.length) return put(shown, h('p.b', 'They got the same ones right.'));
    const rest = differ.length - few.length;
    put(shown, WHO.map((w) => { const of = few.filter((l) => side(w).includes(l)); return of.length > 0 && [h('h3', `Where ${names[w]} did better`), h('ul', of.map(row))]; }), rest > 0 && h('button.btn.pale.little', { type: 'button', onclick: () => put(shown, byKind(differ)) }, `Show the other ${rest}`));
  };
  list('differ');
  return h('section.every', { 'aria-labelledby': 'eh' }, h('div.wrap',
    h('div.left', h('h2', { id: 'eh' }, 'See for yourself'),
      h('p.b', 'Every answer is kept. A filled mark is right, a hollow one wrong, one for each time it was asked. Open a question to read what both said.'),
      choose<'differ' | 'all'>('Which questions', [['differ', `They differ on ${differ.length}`], ['all', `All ${all.length}`]], 'differ', list)),
    h('div.right', shown)));
}

/** The form is drawn once, and only the list beneath it changes, so that nothing you've typed is lost. */
export function own(api: Api, changed: (s: State) => void): { el: HTMLElement; update: (s: State) => void } {
  const area = (rows: number, id: string) => h('textarea', { id, rows, spellcheck: 'false' });
  const prompt = area(5, 'own-prompt'), holds = area(3, 'own-holds'), lacks = area(2, 'own-lacks'), tryIt = area(3, 'own-try'), said = h('p.small', { role: 'status' }), mine = h('ul.mine');
  const split = (t: HTMLTextAreaElement) => t.value.split('\n').map((l) => l.trim()).filter(Boolean);
  const test = () => {
    const t = { holds: split(holds), lacks: split(lacks) };
    if (!tryIt.value.trim()) said.textContent = 'No model is asked: this only runs your check.';
    else if (!t.holds.length && !t.lacks.length) said.textContent = 'Say what a right answer holds first.';
    else { const m = ownCheck(t)({ text: tryIt.value, calls: [] }); said.textContent = m.ok ? 'That would be marked right.' : `That would be marked wrong. ${m.why}`; }
  };
  for (const t of [holds, lacks, tryIt]) t.addEventListener('input', test);
  test();
  const add = async () => {
    changed(await api.addOwn({ prompt: prompt.value, holds: split(holds), lacks: split(lacks) }));
    for (const t of [prompt, holds, lacks, tryIt]) t.value = '';
    test();
  };
  const field = (label: string, hint: string, el: HTMLElement) => h('div', h('label.field', { for: el.id }, h('b', label), ` ${hint}`), el);
  let shown = '';
  const update = (s: State) => {
    if (shown === (shown = JSON.stringify(s.own))) return;
    put(mine, s.own.map((t) => h('li', h('span', h('b', t.prompt.length > 90 ? `${t.prompt.slice(0, 89)}…` : t.prompt), h('br'), [...t.holds, ...t.lacks.map((x) => `not ${x}`)].join(', ')),
      press('Remove', async () => changed(await api.dropOwn(t.id)), '.pale.little'))));
  };
  return { update, el: h('section.own', { 'aria-labelledby': 'oh' }, h('div.wrap',
    h('div.left', h('h2', { id: 'oh' }, 'Your own tasks'),
      h('p.b', 'Paste something you’d really ask, and what a right answer has to hold. It counts like any other question once both have been asked it.'), mine),
    h('div.right.form',
      field('The prompt', '', prompt), field('A right answer holds', 'one thing a line, or two ways to say it as navy | dark blue', holds), field('and doesn’t say', 'one a line, if anything', lacks),
      field('Try your check', 'type an answer to see how it would be marked', tryIt), said, press('Add this task', add)))) };
}

export function runs(s: State, pair: [number, number] | null, choosePair: (a: number, b: number) => void): HTMLElement | null {
  if (!s.runs.length) return null;
  const about = (r: State['runs'][number]) => [r.model.params && `${size(r.model.params)} parameters`, quantOf(r.model), r.model.context && `room for ${r.model.context.toLocaleString('en-GB')} tokens`,
    r.model.vision ? 'can see pictures' : '', `${plural(r.answered, 'answer')} kept`].filter(Boolean).join(', ');
  const now = pair ? [...pair] : [];
  const select = (label: string, i: 0 | 1) => h('label', h('span.field', label), h('select', { onchange: (e: Event) => {
    now[i] = Number((e.target as HTMLSelectElement).value);
    if (now[0] !== now[1]) choosePair(now[0]!, now[1]!);
  } }, s.runs.map((r) => h('option', { value: r.id, selected: r.id === now[i] }, `${r.name}, ${day(r.started)}`))));
  return h('section.runs', { id: 'runs', 'aria-labelledby': 'uh' }, h('div.wrap',
    h('div.left', h('h2', { id: 'uh' }, 'Every run is kept'),
      h('p.b', s.runs.length > 1 ? 'Compare any two, however long ago they were.' : 'Measure another model, on this server or a second one, and the two are compared here.'),
      s.runs.length > 1 && pair && h('div.which', select('Compare', 0), select('with', 1))),
    h('ul.right.kept', s.runs.map((r) => h('li', h('b', r.name), h('span', day(r.started)), h('span.small', about(r)))))));
}
const size = (n: number) => (n >= 1e9 ? `${+(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} billion` : `${Math.round(n / 1e6)} million`);
