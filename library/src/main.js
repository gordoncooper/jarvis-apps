/** Reads the cluster and the apps repository, and draws the page the address names. */

import { ago, readCluster } from './cluster.js';
import { books, titleOf } from './books.js';
import { bookPage } from './book.js';
import { h } from './dom.js';
import { home } from './home.js';
import { shelf } from './shelf.js';

const query = new URLSearchParams(location.search);
const made = query.get('source') === 'sample' ? await import('./sample.js') : null;
const mood = query.get('show') ?? '';
const main = document.querySelector('main');
const foot = document.querySelector('footer');
const said = document.querySelector('#said');

const page = {
  env: null, shelf: { apps: [], at: 0, problem: null, waiting: true }, books: [], kind: '', looked: '', sample: Boolean(made),
  isHere: (host) => host === (made ? 'library.apps.home.lan' : location.hostname),
  // Every app shares this page's door, whatever number that has.
  addressOf: (host) => `https://${host}${location.protocol === 'https:' && location.port ? `:${location.port}` : ''}`,
  linkTo: (name) => { const app = page.env.apps.find((each) => each.name === name); return `#/${app ? `${app.folder}/${name}` : name}`; },
  titleOf: (name) => page.books.find((book) => book.name === name)?.title ?? titleOf(name),
  say: (event, words) => { event?.preventDefault(); said.textContent = words; said.classList.add('saying'); clearTimeout(page.hush); page.hush = setTimeout(() => said.classList.remove('saying'), 3000); },
  draw,
};

class ClusterError extends Error {}

async function readApi(again) {
  if (made) {
    if (mood === 'dark') throw new ClusterError('');
    return made.cluster();
  }
  const answer = await fetch(`/api/cluster${again ? '?refresh=1' : ''}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (answer?.ok) return answer.json();
  throw new ClusterError(answer?.status === 503 ? 'starting' : '');
}

const scrolled = new Map();
let drawn = '';

function draw(moved = false) {
  const [, name = '', copy = ''] = /^#\/([^/]*)\/?([^/]*)/.exec(location.hash) ?? [];
  const book = page.books.find((each) => each.name === name);
  if (moved) scrolled.set(drawn, scrollY);
  // Drawn again while someone types a search, when the apps repository answers.
  const typing = document.activeElement?.type === 'search';
  drawn = `${name}/${copy}`;
  main.replaceChildren(...(book ? bookPage(book, copy, page) : name && page.shelf.waiting ? [h('p', { class: 'empty', role: 'status' }, 'Looking for it…')] : home(page)).filter(Boolean));
  if (typing) main.querySelector('[type=search]')?.focus();
  document.title = book ? `${book.title} · Library` : 'Library';
  foot.replaceChildren(...footer());
  if (moved) {
    scrollTo(0, book ? 0 : scrolled.get(drawn) ?? 0);
    main.querySelector('h1')?.focus({ preventScroll: true });
  }
}

function footer() {
  const { env, shelf: { at } } = page;
  const minutes = (time) => Math.max(0, Math.round((Date.now() - time) / 60000));
  const when = (time) => (minutes(time) ? `${ago(minutes(time))} ago` : 'just now');
  const repository = env.repository.replace(/^https:\/\//, '');
  return [
    h('p', {}, `Your cluster${env.env ? `, ${env.env},` : ''} as it was ${when(env.at)}. `, at > 0 && [`Apps from ${repository}, read ${when(at)}. `], h('button', { class: 'plain', onclick: () => load(true) }, 'Look again')),
    made && h('p', {}, 'Everything here is made up. See it with ', ...[['', 'all well'], ['silent', 'GitHub silent'], ['limit', 'GitHub busy'], ['missing', 'no such repository'], ['dark', 'the cluster unread']]
      .flatMap(([show, words], index) => [index ? ', ' : '', show === mood ? h('strong', {}, words) : h('a', { href: `?source=sample${show && `&show=${show}`}` }, words)]), '.'),
  ].filter(Boolean);
}

function unread(starting) {
  main.replaceChildren(h('div', { class: 'lead' }, h('h1', { tabindex: -1 }, starting ? 'Your cluster is still being read.' : 'The Library can\'t see your cluster.')), h('div', { class: 'reading' }, ...(starting
    ? [h('p', {}, 'cluster-read has just started. This page tries again by itself.')]
    : [h('p', {}, 'It reads it through cluster-read, which your cluster has to have on and give to it. In your cluster\'s own repository:'),
      h('ol', { class: 'steps' },
        h('li', {}, h('p', {}, 'List it under ', h('code', {}, 'features'), ' in ', h('code', {}, 'values/switches.yaml')), h('div', { class: 'command' }, h('code', { tabindex: 0 }, '- cluster-read'))),
        h('li', {}, h('p', {}, 'Give it to the Library, under its ', h('code', {}, 'grants'), ' in ', h('code', {}, 'values/apps.yaml')), h('div', { class: 'command' }, h('code', { tabindex: 0 }, '- provide cluster cluster-read:http'))),
        h('li', {}, h('p', {}, 'Render, commit and push'))),
      h('p', {}, 'If both are there, cluster-read itself may be down.'), h('p', {}, h('button', { onclick: () => load() }, 'Try again'))])));
  if (made) {
    page.env ??= { repository: '', env: '', at: Date.now() };
    foot.replaceChildren(...footer());
  }
  if (starting) setTimeout(load, 5000);
}

async function load(again = false) {
  if (page.env?.apps) page.say(null, 'Looking again…');
  let payload;
  try {
    payload = await readApi(again);
  } catch (problem) {
    if (!(problem instanceof ClusterError)) throw problem;
    unread(problem.message === 'starting');
    return;
  }
  page.env = readCluster(payload);
  const show = () => { page.books = books(page.env, page.shelf.apps); draw(); };
  if (!again) show();
  page.shelf = await shelf(page.env.repository, made
    ? { fetcher: made.github(mood), store: null, again }
    : { fetcher: (url) => fetch(url, { signal: AbortSignal.timeout(15_000), referrerPolicy: 'no-referrer' }), again });
  show();
  if (again) page.say(null, page.shelf.problem ? 'Your cluster is up to date; GitHub isn\'t.' : 'Up to date.');
}

addEventListener('hashchange', () => { if (page.env?.apps) draw(true); });
load();
