/** What the page is made of, with as much of a document as making it takes. How it looks is browser.mjs's to say. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { bookPage } from '../src/book.js';
import { books } from '../src/books.js';
import { readCluster } from '../src/cluster.js';
import { cover } from '../src/cover.js';
import { home } from '../src/home.js';
import * as sample from '../src/sample.js';
import { readShelf } from '../src/shelf.js';
import { app, cluster } from './made.mjs';

const pressed = [];
const element = (tag) => ({
  tag, className: '', kids: [], said: {}, heard: {}, style: { setProperty(name, value) { this[name] = value; } },
  setAttribute(name, value) { this.said[name] = value; },
  addEventListener(name, act) { this.heard[name] = act; },
  append(...kids) { this.kids.push(...kids); },
  replaceChildren(...kids) { this.kids = kids; },
  querySelectorAll(asked) {
    return this.kids.filter((kid) => kid.kids).flatMap((kid) => [...(asked === kid.tag || kid.className.split(' ').includes(asked.slice(1)) ? [kid] : []), ...kid.querySelectorAll(asked)]);
  },
  querySelector(asked) { return this.querySelectorAll(asked)[0] ?? null; },
  click() { pressed.push(this.said.href); },
});
globalThis.document = { createElement: element, createElementNS: (_, tag) => element(tag) };
const words = (node) => (node.kids ? node.kids.map(words).join('') : String(node));
const page = (env, apps) => ({ env, shelf: { apps, at: 0, problem: null }, books: books(env, apps), kind: '', looked: '', isHere: (host) => host.startsWith('library.'), addressOf: (host) => `https://${host}`, linkTo: (name) => `#/${name}`, titleOf: (name) => name });

test('every title stands at the top of its cover, and every app keeps the colours and the print it had in 0.1', () => {
  const covers = ['darkroom', 'karaoke', 'llm', 'postbox', 'recipe-box', 'sketch', 'stargazer', 'jukebox', 'turnstile', 'weather'].map((name) => cover({ name, title: name }));
  for (const each of covers) {
    assert.equal(each.className, 'cover');
    assert.deepEqual(each.kids[0].kids.map((part) => part.className), ['cover-title', 'cover-pane']);
  }
  const print = (node) => [node.tag, node.said, node.kids.filter((kid) => kid.kids).map(print)];
  const looks = covers.map((each) => [each.style['--ground'], each.style['--letters'], print(each.querySelector('.cover-pane'))]);
  assert.equal(createHash('sha1').update(JSON.stringify(looks)).digest('hex'), '01e2c03c2208b2203b48450decb7fce5ff327bca');
});

test('Enter in the search opens the one app left, or shows its page where there\'s nothing to open at once', async () => {
  const made = sample.cluster();
  const env = readCluster({ ...made, items: [...made.items, ...app('recipe-box-guests', { folder: 'recipe-box', spec: { network: { web: [{ service: 'web', port: 80 }] }, volumes: [] } })] });
  const [{ kids: [, search] }] = home(page(env, (await readShelf(env.repository, sample.github())).apps));
  const input = search.querySelector('input');
  const enter = (looked, key = 'Enter') => {
    pressed.length = 0;
    input.heard.input({ target: { value: looked } });
    input.heard.keydown({ key });
    return [...pressed];
  };
  assert.deepEqual(enter('chess'), ['https://chess.apps.home.lan']);
  assert.deepEqual(enter('recipes'), ['#/recipe-box'], 'two copies with a page each');
  assert.deepEqual(enter('gadgets'), ['#/postbox'], 'no page of its own');
  assert.deepEqual(enter('library'), ['#/library'], 'here already');
  assert.deepEqual(enter('speech'), ['#/voice-booth'], 'not on the cluster');
  assert.deepEqual(enter('turnstile'), ['#/turnstile'], 'the README of Tutor names it too');
  assert.deepEqual(enter('half-remembered'), ['https://field-notes.apps.home.lan'], 'a word only its README has');
  assert.deepEqual([enter(''), enter('nothing like it'), enter('chess', 's')], [[], [], []]);
});

test('an app\'s page says what the env caps it at beside what it asks for, and nothing where an older core doesn\'t tell', () => {
  const said = (hard) => {
    const env = readCluster(cluster(app('big', { spec: { resources: { cpu: '2', memory: '4Gi' }, volumes: [] }, more: hard ? [{ kind: 'ResourceQuota', metadata: { name: 'env-quota' }, spec: { hard } }] : [] })));
    const [, article] = bookPage(books(env, [])[0], '', page(env, []));
    return article.querySelectorAll('.ask').map((ask) => ask.kids.map(words));
  };
  const asked = 'Reserve 2 processor cores and 4 GiB of memoryFor all its parts together. It may use more of the processor while no other app needs it.';
  assert.deepEqual(said({ 'requests.cpu': '2', 'limits.memory': '4096Mi' }), [[asked, 'Allowed']]);
  assert.deepEqual(said({ 'requests.cpu': '6', 'limits.cpu': '9', 'limits.memory': '4Gi', 'requests.memory': '1Gi' }), [[asked, 'Up to 6 processor cores and 4 GiB of memory']]);
  assert.deepEqual(said({ 'requests.cpu': '6', 'limits.memory': '2Gi' }), [[asked, 'Only 6 processor cores and 2 GiB of memory']]);
  assert.deepEqual(said(null), [[asked, '']]);
});
