import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { readCluster } from '../src/cluster.js';
import { books, matches, titleOf } from '../src/books.js';
import { dice } from '../src/cover.js';
import { firstSentence, firstWords, webAddress } from '../src/readme.js';
import * as sample from '../src/sample.js';
import { readShelf } from '../src/shelf.js';
import { fit } from '../src/entry.js';
import { app, cluster } from './made.mjs';

test('an app without a catalog is titled by its folder and told by its README', () => {
  const env = readCluster(cluster(app('gpu-meter'), app('gpu-meter-2', { folder: 'gpu-meter' })));
  const readme = '# gpu-meter\n\n![badge](x)\n\nPrints the [card](y) it got (with `nvidia-smi`, v1.2). Then it\nsleeps.\n\nMore.';
  const [book] = books(env, [{ name: 'gpu-meter', version: 'v1.0.0', spec: { network: { ports: [{ name: 'a' }] }, volumes: [] }, readme, title: '', tagline: '', category: '', icon: '' }]);
  assert.deepEqual([book.title, book.tagline, book.about, book.category, book.copies.map((copy) => copy.name)], ['GPU meter', 'Prints the card it got.', 'Then it sleeps.', 'Serves other apps', ['gpu-meter', 'gpu-meter-2']]);
  assert.deepEqual(['CARD got', 'meter-2', 'serves', 'sleeps card', 'chess'].map((looked) => matches(book, looked)), [true, true, true, false, false]);
  assert.ok(matches(book, 'sleeps card', book.about));
});

test('an app that left the repository is still on the shelf while it runs', () => {
  const [book] = books(readCluster(cluster(app('old-friend'))), []);
  assert.deepEqual([book.title, book.shelf, book.copies.length], ['Old friend', null, 1]);
});

test('a README\'s first words skip its title, and a sentence ends at a stop, not at a version', () => {
  assert.equal(firstWords('# a\n<!-- no -->\n\n**Bold** `code`\nand *more*\n\nnext'), 'Bold code and *more*');
  assert.deepEqual([firstWords(''), firstWords('# only a title')], ['', '']);
  assert.equal(firstSentence('Runs v1.2 of it. Then more.'), 'Runs v1.2 of it.');
  assert.equal(titleOf('old-lan-tv'), 'Old LAN TV');
});

test('a README\'s links lead to the web or nowhere', () => {
  const base = 'https://github.com/a/b/tree/x/v1.0.0/x';
  assert.deepEqual(['https://x.example/y', '../z/', '#more', 'javascript:alert(1)', 'data:text/html,x', 'http://['].map((target) => webAddress(target, base)),
    ['https://x.example/y', 'https://github.com/a/b/tree/x/v1.0.0/z/', `${base}/#more`, '', '', '']);
});

test('no shape of README keeps the page from opening', () => {
  // In a process of its own, since what this guards against never comes back.
  const read = (text) => spawnSync(process.execPath, ['--input-type=module', '-e', `
    globalThis.document = { createElement: (tag) => ({ tag, addEventListener() {}, setAttribute() {}, append(...kids) { this.kids = kids; } }) };
    const { markdown } = await import(${JSON.stringify(new URL('../src/readme.js', import.meta.url).href)});
    const words = (node) => (typeof node === 'string' ? node : \`<\${node.tag}>\${(node.kids ?? []).map(words).join('')}\`);
    console.log(markdown(${JSON.stringify(text)}, 'https://x.example/').map(words).join(''));`], { timeout: 10_000, encoding: 'utf8' }).stdout.trim();
  assert.equal(read('# chess\r\n\r\nChess.\r\n\r\n- a\r\n- b\r\n'), '<p>Chess.<ul><li><p>a<li><p>b');
  const many = Array.from({ length: 60 }, (_, index) => `\`w${index}\``).join(', ');
  assert.match(read(`One of [${many}, …].`), /^<p>One of \[<code>w0, <code>w1, /);
  assert.equal(read('See [`a` and `b`](/c).\n\n| x |\n| - |\n| y |\n\n1. one\n   - two\n'), '<p>See <a><code>a and <code>b.<div><table><thead><tr><th>x<tbody><tr><td>y<ol><li><p>one<ul><li><p>two');
});

test('a name always rolls the same dice, and another name others', () => {
  const rolls = (name) => { const roll = dice(name); return [roll(), roll(), roll()]; };
  assert.deepEqual(rolls('chess'), rolls('chess'));
  assert.notDeepEqual(rolls('chess'), rolls('chest'));
  assert.ok(rolls('chess').every((roll) => roll >= 0 && roll < 1));
});

test('the sample shows every state the page has', async () => {
  const env = readCluster(sample.cluster());
  const { apps: shelf } = await readShelf(env.repository, sample.github());
  const all = books(env, shelf);
  assert.ok(all.some((book) => book.copies.length > 1), 'copies');
  assert.ok(env.apps.some((each) => each.health.state === 'trouble'), 'an app in trouble');
  assert.ok(env.cards.some((card) => card.heldBy) && env.cards.some((card) => !card.heldBy), 'a taken and a free card');
  const says = new Set(all.filter((book) => !book.copies.length).map((book) => fit(book.shelf, env, shelf).says));
  for (const each of ['Ready to add', 'Needs voice-booth-songs first', 'Needs an app for “photos”; none here', 'Needs a 24 GB card; none here', 'Needs a 16 GB card; it\'s taken', 'Not released yet']) assert.ok(says.has(each), each);
});
