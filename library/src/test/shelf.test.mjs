import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newer, readShelf, shelf } from '../src/shelf.js';
import { github } from './made.mjs';

const APPS = 'https://github.com/someone/apps';
const file = (name, spec = 'volumes: []', version = 'v1') => `apiVersion: hosting.jarvis.io/${version}\nkind: App\nmetadata: {name: ${name}}\nspec: {${spec}}\n`;
const store = (kept = {}) => ({ kept, getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } });

test('an app is read at the release its VERSION names, with one call to GitHub\'s API', async () => {
  const hub = github({ 'chess/app.yaml': file('chess'), 'chess/VERSION': '1.2.0\n', 'chess/README.md': '# chess\n\nA game.', 'ci/check': '', 'README.md': '',
    'chess/catalog.yaml': 'title: Chess\ntagline: For two.\ncategory: Play\nextras: [voice]\n', 'chess/icon.svg': '<svg xmlns="x"/>', 'chess/picture.webp': 'RIFF' }, ['chess/v1.2.0', 'chess/v1.1.0']);
  const { apps: [{ hash, ...chess }] } = await readShelf(APPS, hub);
  assert.match(hash, /^[0-9a-f]{40}$/);
  assert.deepEqual([chess], [{ name: 'chess', version: 'v1.2.0', spec: { volumes: [] }, readme: '# chess\n\nA game.', title: 'Chess', tagline: 'For two.', category: 'Play', extras: ['voice'],
    icon: '<svg xmlns="x"/>', picture: 'https://raw.githubusercontent.com/someone/apps/refs/tags/chess/v1.2.0/chess/picture.webp', url: 'https://github.com/someone/apps/tree/chess/v1.2.0/chess' }]);
  assert.equal(hub.asked.filter((url) => url.startsWith('https://api.github.com/')).length, 1);
  assert.ok(hub.asked.includes('https://raw.githubusercontent.com/someone/apps/refs/tags/chess/v1.2.0/chess/app.yaml'));
});

test('an app file reads the same at v1alpha1, which an env may hold beside v1 until core drops it', async () => {
  const spec = 'network: {web: [{service: w, port: 80}], needs: [model]}, volumes: []';
  const { apps: [now, before] } = await readShelf(APPS, github({ 'a/app.yaml': file('a', spec), 'b/app.yaml': file('b', spec, 'v1alpha1') }, ['a/v1.0.0', 'b/v1.0.0']));
  assert.deepEqual(before.spec, now.spec);
  assert.deepEqual(before.spec.network.needs, ['model']);
});

test('a repository with no VERSION files, or one ahead of its tags, gives the newest release there is', async () => {
  const hub = github({ 'a/app.yaml': file('a'), 'b/app.yaml': file('b'), 'b/VERSION': '3.0.0', 'c/app.yaml': file('c'), 'c/VERSION': '0.1.0' }, ['a/v0.9.0', 'a/v0.10.0', 'a/v0.2.0', 'b/v2.0.0', 'ab/v9.0.0']);
  assert.deepEqual((await readShelf(APPS, hub)).apps.map(({ name, version }) => [name, version]), [['a', 'v0.10.0'], ['b', 'v2.0.0'], ['c', '']]);
  assert.equal(hub.asked.filter((url) => url.endsWith('/matching-refs/tags')).length, 1);
});

test('an app says of itself in its catalog.yaml, and an icon may sit where its page serves it', async () => {
  const { apps } = await readShelf(APPS, github({ 'a/app.yaml': file('a'), 'a/catalog.yaml': 'tagline: its own',
    'a/src/src/icon.svg': '<svg/>', 'b/app.yaml': file('b'), 'c/app.yaml': file('c'), 'c/icon.svg': 'not a picture', 'c/catalog.yaml': ': no yaml' }));
  assert.deepEqual(apps.map(({ name, tagline, icon }) => [name, tagline, icon]), [['a', 'its own', '<svg/>'], ['b', '', ''], ['c', '', '']]);
});

test('a tagline comes whole, however long, and where an earlier release of this app kept half of it too', async () => {
  const tagline = `One place to find anything you've written or saved, ${'on this shelf or the next, '.repeat(6)}at home.`;
  const files = { 'a/app.yaml': file('a'), 'a/VERSION': '1.0.0', 'a/catalog.yaml': `tagline: "${tagline}"` };
  const visit = async (kept) => (await shelf(APPS, { fetcher: github(files, ['a/v1.0.0']), store: kept, now: 1000 })).apps[0].tagline;
  const now = store();
  assert.equal(await visit(now), tagline);
  assert.equal(await visit(store({ [`library.shelf.1 ${APPS}`]: Object.values(now.kept)[0].replace(tagline, tagline.slice(0, 140)) })), tagline);
});

test('an app file nobody can read leaves the rest of the shelf standing', async () => {
  const { apps } = await readShelf(APPS, github({ 'a/app.yaml': 'spec: [', 'b/app.yaml': file('b') }));
  assert.deepEqual(apps.map(({ name, spec }) => [name, spec]), [['a', null], ['b', { volumes: [] }]]);
});

test('each way GitHub can fail has its own name', async () => {
  const said = async (address, hub) => (await shelf(address, { fetcher: hub, store: store() })).problem;
  assert.equal((await said(APPS, async () => { throw new TypeError('Failed to fetch'); })).kind, 'silent');
  assert.equal((await said(APPS, github({}, [], { status: 500 }))).kind, 'silent');
  assert.equal((await said(APPS, github({}, [], { status: 404 }))).kind, 'missing');
  const limit = await said(APPS, github({}, [], { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1767268800' } }));
  assert.deepEqual([limit.kind, limit.until], ['limit', 1767268800000]);
  const elsewhere = await said('https://git.home.lan/me/apps', async () => assert.fail('asked anyway'));
  assert.deepEqual([elsewhere.kind, elsewhere.host], ['elsewhere', 'git.home.lan']);
  assert.equal((await said('', async () => assert.fail('asked anyway'))).kind, 'unknown');
});

test('GitHub is asked again after ten minutes or when told to, and what it said last stands in when it can\'t answer', async () => {
  const kept = store();
  const hub = github({ 'a/app.yaml': file('a') });
  const visit = async (fetcher, now, again) => { const { apps, at, problem } = await shelf(APPS, { fetcher, store: kept, now, again }); return [apps.map((app) => app.name), at, problem?.kind ?? null, fetcher.asked.length]; };
  assert.deepEqual(await visit(hub, 1000), [['a'], 1000, null, 3]);
  assert.deepEqual(await visit(hub, 60_000), [['a'], 1000, null, 3]);
  assert.deepEqual(await visit(hub, 60_000, true), [['a'], 60_000, null, 6]);
  assert.deepEqual(await visit(github({}, [], { status: 500 }), 1e9), [['a'], 60_000, 'silent', 2]);
  assert.deepEqual(await visit(github({}, [], { lost: () => true }), 1e9), [['a'], 60_000, 'silent', 2]);
});

test('an app whose folder hasn\'t changed isn\'t asked for again, unless its release may still be on its way', async () => {
  const files = { 'a/app.yaml': file('a'), 'a/VERSION': '1.0.0\n', 'a/README.md': 'a', 'a/catalog.yaml': 'title: A', 'b/app.yaml': file('b'), 'b/VERSION': '1.0.0\n', 'b/catalog.yaml': 'title: B' };
  const kept = store();
  const visit = async (more, tags, options) => {
    const hub = github({ ...files, ...more }, tags, options);
    const { apps } = await shelf(APPS, { fetcher: hub, store: kept, again: true });
    return [apps.map(({ version, title }) => `${title} ${version}`), hub.asked.length];
  };
  const tags = ['a/v1.0.0', 'b/v1.0.0'];
  assert.deepEqual(await visit({}, tags), [['A v1.0.0', 'B v1.0.0'], 8]);
  assert.deepEqual(await visit({}, tags), [['A v1.0.0', 'B v1.0.0'], 1]);
  // b moves on, and its tag comes some minutes after its folder.
  const next = { 'b/VERSION': '1.1.0\n' };
  assert.deepEqual(await visit(next, tags), [['A v1.0.0', 'B v1.0.0'], 6]);
  // GitHub still hands out b's old VERSION when the folder is new: the old release isn't taken for the new folder's.
  assert.deepEqual(await visit(next, [...tags, 'b/v1.1.0'], { old: files }), [['A v1.0.0', 'B v1.0.0'], 4]);
  assert.deepEqual(await visit(next, [...tags, 'b/v1.1.0']), [['A v1.0.0', 'B v1.1.0'], 4]);
  assert.deepEqual(await visit(next, [...tags, 'b/v1.1.0']), [['A v1.0.0', 'B v1.1.0'], 1]);
});

test('one lost file costs its own app at most, and what an earlier visit read stands in for it', async () => {
  const files = { 'a/app.yaml': file('a'), 'a/VERSION': '1.0.0', 'a/README.md': 'about a', 'a/icon.svg': '<svg/>', 'b/app.yaml': file('b'), 'b/VERSION': '1.0.0', 'b/README.md': 'about b' };
  const tags = ['a/v1.0.0', 'b/v1.0.0'];
  const visit = async (kept, lost, more = {}) => { const { apps, problem } = await shelf(APPS, { fetcher: github({ ...files, ...more }, tags, { lost }), store: kept, again: true }); return [apps.map(({ name, readme, icon, lost: gone }) => [name, gone ? 'lost' : readme, icon ?? '']), problem?.kind ?? null]; };
  const all = [['a', 'about a', '<svg/>'], ['b', 'about b', '']];
  const none = () => false;
  const icon = (url) => url.endsWith('icon.svg');
  const readme = (url) => url.endsWith('/a/README.md');
  assert.deepEqual(await visit(store(), none), [all, null]);
  assert.deepEqual(await visit(store(), icon), [[['a', 'about a', ''], all[1]], null]);
  assert.deepEqual(await visit(store(), readme), [[['a', 'lost', ''], all[1]], 'part']);
  const kept = store();
  await visit(kept, none);
  const touched = { 'a/notes.txt': 'more' };
  assert.deepEqual([await visit(kept, icon, touched), await visit(kept, readme, touched)], [[all, null], [all, 'part']]);
  // A file that comes the second time was never lost, and one that didn't come is asked for at the next visit.
  let once = true;
  assert.deepEqual(await visit(store(), (url) => icon(url) && once && !(once = false)), [all, null]);
  const again = github(files, tags);
  await shelf(APPS, { fetcher: again, store: kept });
  assert.ok(again.asked.length > 0);
});

test('a browser that keeps nothing for a site reads the shelf all the same', async () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
  try {
    assert.deepEqual((await shelf(APPS, { fetcher: github({ 'a/app.yaml': file('a') }) })).apps.map((app) => app.name), ['a']);
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage;
  }
});

test('releases compare by number', () => {
  assert.deepEqual([newer('v0.10.0', 'v0.9.9'), newer('v1.0.0', 'v1.0.0'), newer('v1.0.0', 'v1.0.1')], [true, false, false]);
});
