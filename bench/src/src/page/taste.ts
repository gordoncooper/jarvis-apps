// Blind taste: one request, two answers, no names.
import { plural, type Comparison } from '../shared/compare';
import type { Api, Blind, PickName } from '../shared/state';
import { choose, h, prose, put } from './dom';
import { pegs, vial } from './level';
import { count, sized } from './results';

export function taste(c: Comparison, api: Api, changed: () => void): HTMLElement | null {
  const { a, b, neither, left } = c.taste, total = a + b + neither + left;
  if (!total) return null;
  const place = h('div.right'), say = h('p.asked'), section = h('section.taste', { 'aria-labelledby': 'th' });
  let on: 'first' | 'second' = 'first', busy = false;
  const done = left === 0, whole = total >= c.taste.of;

  const show = (q: Blind | null) => {
    if (!q) return changed();
    put(say, 'You asked: ', h('q', q.prompt));
    const answer = (n: 'first' | 'second') => h('article.ans', { 'data-n': n }, h('h3', { tabindex: '-1' }, n === 'first' ? 'First answer' : 'Second answer'), prose(q[n]));
    const two = h('div.pair', { 'data-on': on = 'first' }, answer('first'), answer('second'));
    const turn = (n: typeof on) => { on = n; two.dataset.on = n; };
    // On a phone the two lie on top of each other, and a swipe or the switch turns them over.
    let from: [number, number] | null = null;
    two.addEventListener('touchstart', (e) => { from = [e.touches[0]!.clientX, e.touches[0]!.clientY]; }, { passive: true });
    two.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0]!, dx = from ? t.clientX - from[0] : 0, dy = from ? t.clientY - from[1] : 0;
      if (Math.abs(dx) < 50 || Math.abs(dx) < 2 * Math.abs(dy)) return;
      const n = dx < 0 ? 'second' : 'first';
      turn(n);
      flip.querySelector<HTMLInputElement>(`input[value=${n}]`)!.checked = true;
    }, { passive: true });
    const flip = h('div.flip', choose<'first' | 'second'>('Answer on show', [['first', 'First answer'], ['second', 'Second answer']], 'first', turn));
    const pick = (label: string, p: PickName) => h('button.btn.pale', { type: 'button', onclick: async () => {
      if (busy) return;
      busy = true;
      try {
        const next = await api.pick(c.a.id, c.b.id, q.hash, p);
        show(next);
        section.scrollIntoView({ block: 'start' });
        // Whoever picks with the keyboard goes on from the new pair, not from the top of the page.
        place.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
      } catch (e) { put(note, (e as Error).message); }
      busy = false;
    } }, label);
    const note = h('p.small', { role: 'status' }, `${plural(q.left, 'request')} to go. The names stay out of it until you’ve been through them all.`);
    put(place, two, flip, h('div.picks', h('h3', 'Which would you rather have got?'),
      h('div.three', pick('The first', 'first'), pick('Can’t choose', 'neither'), pick('The second', 'second')), note));
  };

  if (done && !whole) {
    put(section, h('div.wrap', h('div.left', h('h2', { id: 'th' }, 'You’ve judged all there are so far'),
      h('p.b', `That’s ${total} of ${c.taste.of}. The rest come once both models have answered them, and the names stay out of it until then.`))));
  } else if (done) {
    const says = c.taste.says, of = a + b, rail = h('div', { 'aria-hidden': 'true' }), glass = h('div.v', { 'aria-hidden': 'true' });
    sized(rail, (w) => put(rail, pegs(w, a, neither, b)));
    // The range of b's share of picks, as b's lead over a in 100.
    sized(glass, (w) => put(glass, vial(w, { scale: 100, step: 50, minor: 10, range: { low: 2 * c.taste.low - 100, high: 2 * c.taste.high - 100, says: says === 'close' ? null : says } })));
    put(section, h('div.wrap.full', h('div.left', h('h2', { id: 'th' }, says === 'close' ? 'Your picks are too close to call' : `You’d rather have ${c[says].name}`)),
      h('div.right.tally.enamel', rail, glass, h('p', `Without knowing whose was whose, you picked ${c.a.name} ${count(a)} and ${c.b.name} ${count(b)}` + (neither ? `, and couldn’t choose ${count(neither)}.` : '.')),
        h('p.small', says === 'close' ? `Out of ${of}, a split like that could be luck.` : `A split as lopsided as that comes up by luck less than 1 time in 20.`))));
  } else {
    put(section, h('div.wrap', h('div.left', h('h2', { id: 'th' }, 'Which answer do you like better?'),
      h('p.b', 'Some requests have no right answer. Read two, without names, and pick. Your picks are counted on their own, apart from the marks.'), say), place));
    api.blind(c.a.id, c.b.id).then(show, (e) => put(place, h('p.oops', e.message)));
  }
  return section;
}
