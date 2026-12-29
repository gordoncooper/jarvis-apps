/** The shelves: what's here, then what could be. */

import { ago } from './cluster.js';
import { cover } from './cover.js';
import { h } from './dom.js';
import { matches } from './books.js';
import { fit } from './entry.js';
import { newer } from './shelf.js';

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const STATES = { running: 'Running', idle: 'Not running', updating: 'Updating', starting: 'Starting', waiting: 'Waiting', paused: 'Paused', trouble: 'Needs a look' };

export const count = (number, one, many = `${one}s`) => `${NUMBERS[number] ?? number} ${number === 1 ? one : many}`;
export const stateMark = (state, words = STATES[state]) => h('span', { class: `state state-${state}` }, words);
export const updateMark = (copy, app) => app?.version && copy.version && newer(app.version, copy.version) && h('span', { class: 'update' }, `${app.version} is out`);

export function openButton(web, page, words = 'Open', kind = 'button') {
  if (page.isHere(web.host)) return h('span', { class: 'here' }, 'You\'re here');
  const nowhere = page.sample && ((event) => page.say(event, 'This one is made up: there\'s nothing to open.'));
  return h('a', { class: kind, href: page.addressOf(web.host), onclick: nowhere }, words);
}

function shelfOf(items) {
  return h('ul', { class: 'shelf' }, items);
}

function book(each, page, ...below) {
  const address = `#/${each.name}`;
  return h('li', { class: 'book' },
    h('a', { class: 'book-cover', href: address, tabindex: -1, 'aria-hidden': 'true' }, cover(each, { copies: each.copies.length })),
    h('div', { class: 'board' }),
    h('div', { class: 'caption' },
      h('h3', {}, h('a', { href: address }, each.title)),
      each.tagline && h('p', { class: 'tagline' }, each.tagline)),
    below);
}

function standing(each, page) {
  const how = (copy) => [h('p', { class: 'status' }, stateMark(copy.health.state), updateMark(copy, each.shelf)), copy.webs[0] && openButton(copy.webs[0], page)];
  const [only, another] = each.copies;
  return book(each, page, another ? h('ul', { class: 'copies' }, each.copies.map((copy) => h('li', {}, h('a', { href: `#/${each.name}/${copy.name}` }, copy.name), how(copy)))) : how(only));
}

function waiting(each, page) {
  const { ready, says, first } = fit(each.shelf, page.env, page.shelf.apps);
  // Where that app is here already, what's missing is another copy of it, by name.
  const fresh = first && !page.env.apps.some((app) => app.folder === first.folder);
  return book(each, page, h('p', { class: 'status' }, h('span', { class: ready ? 'fits' : 'lacks' }, fresh ? `Needs ${page.titleOf(first.folder)} first` : says)));
}

/** What's wrong with GitHub's side, for someone who only sees half the page. */
export function shelfProblem({ problem, apps, at }, address) {
  if (!problem) return null;
  const [what, then] = {
    silent: ['GitHub isn\'t answering.', 'This browser reads your apps repository there itself, so check that it has the internet.'],
    limit: ['GitHub has asked this address to wait.', `It answers 60 questions an hour without a login${problem.until ? `, and starts again at ${new Date(problem.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}.`],
    missing: ['GitHub shows nobody this repository.', `It has no public one at ${address}. Your cluster reads it without a login, and so does this page.`],
    elsewhere: ['Your apps repository isn\'t on GitHub.', `It's on ${problem.host}, and this page only knows how to read GitHub's.`],
    unknown: ['Your cluster hasn\'t said where its apps come from.', 'It was last read before its first app arrived. Look again in a few minutes.'],
    part: ['GitHub didn\'t send everything.', 'Look again for the rest.'],
  }[problem.kind];
  const minutes = Math.round((Date.now() - at) / 60000);
  const shown = !apps.length ? 'What\'s here still shows; what you could add doesn\'t.' : minutes > 0 ? `What you could add is as it was ${ago(minutes)} ago.` : '';
  return h('div', { class: 'notice', role: 'status' }, h('strong', {}, what), ' ', then, ' ', shown);
}

export function home(page) {
  const { env, shelf, books } = page;
  const here = books.filter((each) => each.copies.length);
  const look = env.apps.filter((app) => app.health.state === 'trouble');
  const kinds = [...new Set(books.map((each) => each.category).filter(Boolean))].sort();
  const rooms = h('div', { class: 'rooms' });

  const draw = () => {
    const found = (told) => books.filter((each) => (!page.kind || each.category === page.kind) && matches(each, page.looked, told(each)));
    // A README may name other apps, so its words count only where no app's own do.
    const shown = [found(() => ''), found((each) => each.about)].find((some) => some.length) ?? [];
    const [first, second] = [shown.filter((each) => each.copies.length), shown.filter((each) => !each.copies.length)];
    const narrowed = page.kind || page.looked.trim();
    second.sort((a, b) => fit(b.shelf, env, shelf.apps).ready - fit(a.shelf, env, shelf.apps).ready);
    rooms.replaceChildren(...[
      (first.length || !narrowed) && h('section', { 'aria-labelledby': 'here' }, h('h2', { id: 'here' }, 'On your cluster'), shelfOf(first.map((each) => standing(each, page)))),
      (second.length || !narrowed) && h('section', { 'aria-labelledby': 'could' }, h('h2', { id: 'could' }, 'You could add'), shelfProblem(shelf, env.repository),
        second.length ? shelfOf(second.map((each) => waiting(each, page))) : !shelf.problem && h('p', { class: 'empty' }, shelf.waiting ? 'Asking GitHub what your apps repository has…' : 'Everything in your apps repository is already here.')),
      narrowed && !first.length && !second.length && h('p', { class: 'empty', role: 'status' }, 'Nothing by that name. ', h('button', { class: 'plain', onclick: () => { page.looked = ''; page.kind = ''; page.draw(); } }, 'Show everything')),
    ].filter(Boolean));
  };
  const chips = h('div', { class: 'kinds', role: 'group', 'aria-label': 'Kinds of apps' }, ['', ...kinds].map((kind) => h('button', {
    'aria-pressed': String(page.kind === kind),
    onclick: (event) => {
      page.kind = kind;
      for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip === event.currentTarget));
      draw();
    },
  }, kind || 'All')));
  draw();
  /** With one app left, Enter presses its Open. One without, or with several, shows its page. */
  const enter = ({ key }) => {
    const [only, another] = rooms.querySelectorAll('.book');
    if (key !== 'Enter' || !only || another) return;
    const [open, more] = only.querySelectorAll('.button');
    (open && !more ? open : only.querySelector('a')).click();
  };

  return [
    h('div', { class: 'lead' },
      h('h1', { tabindex: -1 }, `${count(here.length, 'app')} here.`,
        look.length > 0 && [' ', h('a', { href: `#/${look[0].folder}/${look[0].name}` }, `${count(look.length, 'needs', 'need')} a look.`)]),
      h('label', { class: 'search' }, h('span', { class: 'unseen' }, 'Search the apps'),
        h('input', { type: 'search', 'data-key': 'search', placeholder: 'Search', value: page.looked, autocomplete: 'off', spellcheck: 'false', onkeydown: enter, oninput: (event) => { page.looked = event.target.value; draw(); } }))),
    chips, rooms,
  ];
}
