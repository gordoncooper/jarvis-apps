/** Reads the cluster and the apps repository, and draws the page the address names. */

import { ago, readCluster } from './cluster.js';
import { books, titleOf } from './books.js';
import { bookPage } from './book.js';
import { h } from './dom.js';
import { home } from './home.js';
import { kept, shelf } from './shelf.js';

const MINUTE = 60_000;
// cluster-read calls itself stale after this long.
const OLD = 15 * MINUTE;
// GitHub answers one address 60 API calls an hour without a login. A page nobody touches takes one of them.
const ASK_AGAIN = 60 * MINUTE;
// The same page when GitHub's last answer didn't come, or not all of it.
const RETRY = 10 * MINUTE;

const query = new URLSearchParams(location.search);
const made = query.get('source') === 'sample' ? await import('./sample.js') : null;
const mood = query.get('show') ?? '';
const main = document.querySelector('main');
const foot = document.querySelector('footer');
const said = document.querySelector('#said');

const page = {
  env: null, shelf: { apps: [], at: 0, problem: null, waiting: true }, books: [], kind: '', looked: '', sample: Boolean(made),
  // What someone has answered and opened outlives every new drawing of the page, until the tab closes.
  answers: new Map(), open: new Set(),
  answersFor: (name) => {
    const found = page.answers.get(name);
    if (found && !page.env.apps.some((app) => app.name === found.wrote)) return found;
    page.answers.set(name, {});
    return page.answers.get(name);
  },
  isHere: (host) => host === (made ? 'library.apps.home.lan' : location.hostname),
  // Every app shares this page's door, whatever number that has.
  addressOf: (host) => `https://${host}${location.protocol === 'https:' && location.port ? `:${location.port}` : ''}`,
  linkTo: (name) => { const app = page.env.apps.find((each) => each.name === name); return `#/${app ? `${app.folder}/${name}` : name}`; },
  titleOf: (name) => page.books.find((book) => book.name === name)?.title ?? titleOf(name),
  say: (event, words) => { event?.preventDefault(); said.textContent = words; said.classList.add('saying'); clearTimeout(page.hush); page.hush = setTimeout(() => said.classList.remove('saying'), 3000); },
  draw,
};

class ClusterError extends Error {}

/** The cluster as cluster-read has it. What can go wrong: `starting`, `broken` (an answer cut short), or nothing there at all. */
async function readApi(again) {
  if (made) {
    if (mood === 'dark') throw new ClusterError('');
    return readCluster(made.cluster());
  }
  const answer = await fetch(`/api/cluster${again ? '?refresh=1' : ''}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!answer?.ok) throw new ClusterError(answer?.status === 503 ? 'starting' : '');
  try {
    return readCluster(await answer.json());
  } catch (problem) {
    console.warn(problem);
    throw new ClusterError('broken');
  }
}

const scrolled = new Map();
let drawn = '';

/** What tells one control of the page from another across two drawings of it. */
const mark = (element) => element.dataset.key ?? element.getAttribute('href') ?? element.textContent;
const CONTROLS = 'a, button, input, select, summary';

function draw(moved = false) {
  const [, name = '', copy = ''] = /^#\/([^/]*)\/?([^/]*)/.exec(location.hash) ?? [];
  const book = page.books.find((each) => each.name === name);
  if (moved) scrolled.set(drawn, scrollY);
  drawn = `${name}/${copy}`;
  const held = !moved && main.contains(document.activeElement) && document.activeElement.matches(CONTROLS) ? document.activeElement : null;
  const caret = held?.matches('input:not([type=number], [type=checkbox])') ? held.selectionStart : null;
  main.replaceChildren(...[aged(),
    ...(book ? bookPage(book, copy, page) : name && page.shelf.waiting ? [h('p', { class: 'empty', role: 'status' }, 'Looking for it…')] : home(page))].filter(Boolean));
  if (held) {
    const now = [...main.querySelectorAll(CONTROLS)].find((each) => mark(each) === mark(held));
    now?.focus({ preventScroll: true });
    if (caret !== null) now?.setSelectionRange(caret, caret);
  }
  document.title = book ? `${book.title} · Library` : 'Library';
  foot.replaceChildren(...footer());
  if (moved) {
    scrollTo(0, book ? 0 : scrolled.get(drawn) ?? 0);
    main.querySelector('h1')?.focus({ preventScroll: true });
  }
}

const minutesSince = (time) => Math.max(0, Math.round((Date.now() - time) / MINUTE));

/** Says that what's shown is old, when it is: a state nobody has read for a while may be wrong by now. */
function aged() {
  if (!page.lost && Date.now() - page.env.at < OLD) return null;
  return h('div', { class: 'notice aged', role: 'status' }, h('strong', {}, page.lost ? 'Your cluster isn\'t answering.' : 'Your cluster hasn\'t been read for a while.'),
    ` This is how it was ${ago(minutesSince(page.env.at))} ago.`);
}

function footer() {
  const { env, shelf: { at } } = page;
  const when = (time) => (minutesSince(time) ? `${ago(minutesSince(time))} ago` : 'just now');
  const repository = env.repository.replace(/^https:\/\//, '');
  return [
    h('p', {}, `Your cluster${env.env ? `, ${env.env},` : ''} as it was ${when(env.at)}. `, at > 0 && [`Apps from ${repository}, read ${when(at)}. `], h('button', { class: 'plain', onclick: () => load(true) }, 'Look again')),
    made && h('p', {}, 'Everything here is made up. See it with ', ...[['', 'all well'], ['silent', 'GitHub silent'], ['limit', 'GitHub busy'], ['missing', 'no such repository'], ['dark', 'the cluster unread']]
      .flatMap(([show, words], index) => [index ? ', ' : '', show === mood ? h('strong', {}, words) : h('a', { href: `?source=sample${show && `&show=${show}`}` }, words)]), '.'),
  ].filter(Boolean);
}

const UNREAD = {
  starting: ['Your cluster is still being read.', () => [h('p', {}, 'cluster-read has just started. This page tries again by itself.')]],
  broken: ['Your cluster\'s answer broke off.', () => [h('p', {}, 'It started to arrive and didn\'t finish, which may pass by itself.')]],
  '': ['The Library can\'t see your cluster.', () => [
    h('p', {}, 'It reads it through cluster-read, which your cluster has to have on and give to it. In your cluster\'s own repository:'),
    h('ol', { class: 'steps' },
      h('li', {}, h('p', {}, 'List it under ', h('code', {}, 'features'), ' in ', h('code', {}, 'values/switches.yaml')), h('div', { class: 'command' }, h('code', { tabindex: 0 }, '- cluster-read'))),
      h('li', {}, h('p', {}, 'Give it to the Library, under its ', h('code', {}, 'grants'), ' in ', h('code', {}, 'values/apps.yaml')), h('div', { class: 'command' }, h('code', { tabindex: 0 }, '- provide cluster cluster-read:http'))),
      h('li', {}, h('p', {}, 'Render, commit and push'))),
    h('p', {}, 'If both are there, cluster-read itself may be down.')]],
};

/** The page when there's nothing to show yet. */
function unread(why) {
  const [title, body] = UNREAD[why];
  main.replaceChildren(h('div', { class: 'lead' }, h('h1', { tabindex: -1 }, title)),
    h('div', { class: 'reading' }, body(), why !== 'starting' && h('p', {}, h('button', { onclick: () => load() }, 'Try again'))));
  if (made) {
    page.env ??= { repository: '', env: '', at: Date.now() };
    foot.replaceChildren(...footer());
  }
  if (why === 'starting') setTimeout(() => load(), 5000);
}

/** What a reading of the cluster says, to tell whether the next one says anything else. */
const gist = (env) => JSON.stringify({ ...env, at: 0 }, (key, value) => (value instanceof Map || value instanceof Set ? [...value] : value));

let turn = 0;
let busy = 0;

/** Reads both sides and draws them. again: someone asked, so nothing kept will do. quiet: nobody did, so nothing is said. */
async function load(again, quiet) {
  busy += 1;
  try {
    await read(again, quiet);
  } finally {
    busy -= 1;
  }
}

async function read(again = false, quiet = false) {
  turn += 1;
  const mine = turn;
  const seen = Boolean(page.env?.apps);
  if (seen && !quiet) page.say(null, 'Looking again…');
  page.readAt = Date.now();
  let env;
  try {
    env = await readApi(again);
  } catch (problem) {
    if (!(problem instanceof ClusterError)) throw problem;
    if (mine !== turn) return;
    if (!seen) {
      unread(problem.message);
      return;
    }
    page.lost = true;
    draw();
    if (!quiet) page.say(null, 'Your cluster didn\'t answer.');
    return;
  }
  if (mine !== turn) return;
  // Drawing the page again shuts a list someone has open, so a reading that says nothing new doesn't.
  const news = !quiet || page.lost || Date.now() - page.env.at >= OLD || gist(env) !== gist(page.env);
  Object.assign(page, { env, lost: false });
  const show = () => { page.books = books(page.env, page.shelf.apps); draw(); };
  if (!seen) {
    // What the last visit read stands there at once, so nothing moves when GitHub answers.
    const last = made ? null : kept(env.repository);
    if (last) page.shelf = { apps: last.apps, at: last.at, problem: null, waiting: true };
    show();
  }
  if (quiet && Date.now() - page.askedAt < (page.shelf.problem ? RETRY : ASK_AGAIN)) {
    if (news) show();
    else foot.replaceChildren(...footer());
    return;
  }
  page.askedAt = Date.now();
  const found = await shelf(env.repository, made
    ? { fetcher: made.github(mood), store: null, again }
    : { fetcher: (url) => fetch(url, { signal: AbortSignal.timeout(15_000), referrerPolicy: 'no-referrer' }), again });
  if (mine !== turn) return;
  page.shelf = found;
  show();
  if (seen && !quiet) page.say(null, found.problem ? 'Your cluster is up to date; GitHub isn\'t.' : 'Up to date.');
}

/** Keeps a page that's left open honest: read again once it's old, and at once when someone comes back to it. */
function tick() {
  if (document.hidden || busy || !page.env?.apps) return;
  if (!page.lost && Date.now() - page.readAt < page.env.every) {
    foot.replaceChildren(...footer());
    return;
  }
  if (Date.now() - page.env.at >= OLD) draw();
  load(false, true);
}

addEventListener('hashchange', () => { if (page.env?.apps) draw(true); });
document.addEventListener('visibilitychange', tick);
addEventListener('pageshow', tick);
setInterval(tick, MINUTE);
load();
