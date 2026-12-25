/**
 * The main flow in a headless Chromium, on the sample, and what a real cluster and GitHub can do to the page, under the
 * headers deploy/library.yaml sends:
 *   node library/test/browser.mjs [<folder for screenshots>]
 * It needs Playwright, so CI doesn't run it.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import * as sample from '../src/sample.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.mjs': 'application/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const policy = /Content-Security-Policy "([^"]+)"/.exec(await readFile(new URL('../deploy/library.yaml', import.meta.url), 'utf8'))[1];
// What stands behind /api/cluster: nothing, unless a visit says otherwise.
let answer = null;
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  if (path === '/api/cluster' && answer) {
    answer(response);
    return;
  }
  const body = await readFile(new URL(`../src${path === '/' ? '/index.html' : path}`, import.meta.url)).catch(() => null);
  response.writeHead(body ? 200 : 502, { 'Content-Type': types[extname(path)] ?? 'text/html', 'Content-Security-Policy': policy }).end(body);
}).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();

async function visit(name, { width = 1280, height = 900, dark = false, address = '?source=sample', before = async () => {} }, act) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const wrong = [];
  page.on('pageerror', (error) => wrong.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) wrong.push(message.text()); });
  await before(page);
  await page.goto(base + address);
  await page.locator('h1').waitFor();
  await act(page, (label) => shots && page.screenshot({ path: `${shots}/${label}.png`, fullPage: true }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: wider than the screen`);
  assert.deepEqual(wrong, [], name);
  await context.close();
  console.log(`ok  ${name}`);
}

const titles = (page, room) => page.locator(`section[aria-labelledby=${room}] h3`).allTextContents();
const slip = async (page) => (await page.locator('.slip pre').textContent()).replace(/^apps:\n {2}…\n/, '');

await visit('the shelves, a search, a kind of app', {}, async (page, shoot) => {
  assert.equal(await page.locator('h1').textContent(), 'Eight apps here. One needs a look.');
  assert.deepEqual(await titles(page, 'here'), ['Assistant', 'Chess', 'Field notes', 'Library', 'Model server', 'Postbox', 'Recipe box', 'Weather']);
  assert.equal((await titles(page, 'could')).length, 8);
  await shoot('shelves');
  await page.getByRole('searchbox').fill('speech');
  assert.deepEqual([await titles(page, 'here'), await titles(page, 'could')], [[], ['Voice booth']]);
  await page.getByRole('searchbox').fill('nothing like it');
  await page.getByRole('button', { name: 'Show everything' }).click();
  await page.getByRole('button', { name: 'Talk & think' }).click();
  assert.deepEqual([await titles(page, 'here'), await titles(page, 'could')], [['Assistant', 'Model server'], ['Tutor', 'Voice booth']]);
});

await visit('adding an app', {}, async (page, shoot) => {
  await page.getByRole('link', { name: 'Tutor' }).click();
  await page.getByRole('heading', { level: 1, name: 'Tutor' }).waitFor();
  assert.equal(await slip(page), '  tutor:\n    version: v0.2.2\n    grants:\n      - provide model llm:api');
  await page.getByLabel('Where “model” comes from').selectOption('llm-small:api');
  await page.getByRole('button', { name: 'Copy the entry' }).click();
  await page.locator('.stamped').waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '  tutor:\n    version: v0.2.2\n    grants:\n      - provide model llm-small:api\n');
  await page.waitForTimeout(250);
  await shoot('adding');
  await page.getByLabel('Where “model” comes from').selectOption('device');
  await page.getByText('Give it the device\'s address and port.').waitFor();
  await page.getByLabel('Address').fill('192.168.1.20');
  await page.getByLabel('Port', { exact: true }).fill('8080');
  assert.match(await slip(page), /provide model 192\.168\.1\.20\/32 8080\/TCP$/);
  await page.goBack();
  await page.getByRole('heading', { name: 'You could add' }).waitFor();
});

await visit('refusing the internet, choosing a card', { address: '?source=sample#/voice-booth' }, async (page) => {
  assert.match(await slip(page), /- gpu node4\n {6}- internet$/);
  await page.getByLabel('Which graphics card').selectOption('node3');
  await page.getByRole('switch', { name: 'Allow' }).click();
  assert.match(await slip(page), /grants:\n {6}- gpu node3$/);
});

await visit('another copy, and a number that is taken', { address: '?source=sample#/postbox' }, async (page) => {
  await page.getByText('Add another copy').click();
  assert.match(await slip(page), /^ {2}postbox-2:\n {4}app: postbox\n {4}version: v1\.0\.3\n {4}grants:\n {6}- lan-port mqtt 11883$/);
  await page.getByLabel('Number for “mqtt” on your network').fill('1883');
  await page.getByText('postbox already has 1883.').waitFor();
  await page.getByLabel('Name this copy').fill('elsewhere');
  await page.getByText('postbox-, then small letters, digits and dashes').waitFor();
});

await visit('an app that needs a look, on a phone in the dark', { width: 390, height: 844, dark: true }, async (page, shoot) => {
  await shoot('shelves-phone');
  await page.getByRole('link', { name: 'One needs a look.' }).click();
  await page.getByRole('heading', { name: 'It runs out of memory and is stopped.' }).waitFor();
  await shoot('trouble-phone');
});

await visit('copies, and a newer release that asks for more', { address: '?source=sample#/llm/llm-small' }, async (page, shoot) => {
  await page.getByRole('heading', { name: 'v2.1.0 is out' }).waitFor();
  assert.deepEqual(await page.locator('.box .command code').allTextContents(), ['version: v2.1.0', 'jarvis render --env home\njarvis validate --env home', 'jarvis up --env home']);
  await shoot('copies');
  await page.goto(`${base}?source=sample#/field-notes`);
  await page.getByText('The new release would also like to do this.').waitFor();
  assert.equal(await page.locator('.plain-list code').textContent(), '- internet');
});

await visit('an app that asks for a lot, on a phone', { width: 390, height: 844, address: '?source=sample#/darkroom' }, async (page, shoot) => {
  assert.equal(await page.locator('.risk').count(), 3);
  assert.match(await slip(page), /grants:\n {6}- root\n {6}- host-path$/);
  await shoot('powerful-phone');
});

for (const [show, says] of [['silent', /isn't answering/], ['limit', /asked this address to wait.*starts again at/], ['missing', /shows nobody this repository/]]) {
  await visit(`GitHub: ${show}`, { address: `?source=sample&show=${show}` }, async (page, shoot) => {
    assert.match(await page.locator('.notice').textContent(), says);
    assert.equal((await titles(page, 'here')).length, 8);
    if (show === 'silent') await shoot('github-silent');
  });
}

answer = null;
await visit('no cluster-read behind the page', { address: '' }, async (page, shoot) => {
  await page.getByText('- provide cluster cluster-read:http').waitFor();
  await shoot('unread');
});

/** The real path: the sample's cluster behind nginx's address, and its repository behind GitHub's, bent by what `bend` answers. */
const gives = (body = sample.cluster()) => (response) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
const real = (bend = () => undefined, more = async () => {}) => async (page) => {
  answer = gives();
  const hub = sample.github();
  await page.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, async (route) => {
    const url = route.request().url();
    const bent = bend(url);
    if (bent === 'lost') return route.abort('connectionreset');
    const found = bent === undefined ? await hub(url) : { status: 200, text: async () => bent };
    return route.fulfill({ status: found.status, body: await found.text(), headers: { 'access-control-allow-origin': '*' } });
  });
  await more(page);
};
const again = async (page) => { await page.getByRole('button', { name: 'Look again' }).click(); await page.getByText('Up to date.').waitFor(); };

await visit('a README with Windows line ends', { address: '#/chess', before: real((url) => (url.endsWith('/chess/README.md') ? '# chess\r\n\r\nChess.\r\n\r\n- a\r\n- b\r\n' : undefined)) }, async (page) => {
  await page.getByText('Its maker\'s notes').click();
  await page.locator('.readme li').first().waitFor();
  assert.deepEqual(await page.locator('.readme li').allTextContents(), ['a', 'b']);
});

await visit('an icon and a README that never come', { address: '', before: real((url) => (/tutor\/icon\.svg$|karaoke\/README\.md$/.test(url) ? 'lost' : undefined)) }, async (page) => {
  await page.getByText('GitHub didn\'t send everything.').waitFor();
  assert.equal((await titles(page, 'could')).length, 8);
  await page.goto(`${base}#/karaoke`);
  await page.getByText('GitHub didn\'t send all of its files just now.').waitFor();
});

const cut = (response) => { response.writeHead(200, { 'Content-Length': 9999 }); response.write('{"items":['); setTimeout(() => response.destroy(), 20); };
await visit('a cluster whose answer breaks off', { address: '', before: real(undefined, async () => { answer = cut; }) }, async (page) => {
  await page.getByRole('heading', { name: 'Your cluster\'s answer broke off.' }).waitFor();
  answer = gives();
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('heading', { name: 'You could add' }).waitFor();
});

await visit('answers that outlast another look, another page and a cluster that\'s away', { address: '#/voice-booth', before: real() }, async (page) => {
  await page.getByRole('switch', { name: 'Allow' }).click();
  await page.getByLabel('Which graphics card').selectOption('node2');
  const mine = await slip(page);
  assert.match(mine, /grants:\n {6}- gpu node2$/);
  await again(page);
  assert.equal(await slip(page), mine);
  await page.goto(`${base}#/chess`);
  await page.getByRole('heading', { level: 1, name: 'Chess' }).waitFor();
  await page.goBack();
  assert.equal(await slip(page), mine);
  answer = null;
  await page.getByRole('button', { name: 'Look again' }).click();
  await page.getByText('Your cluster isn\'t answering.').waitFor();
  assert.equal(await slip(page), mine);
  // Once it's on the cluster, the next copy starts afresh.
  answer = gives({ ...sample.cluster(), items: JSON.parse(JSON.stringify(sample.cluster().items).replaceAll('postbox', 'voice-booth')) });
  await again(page);
  await page.getByText('Add another copy').click();
  assert.match(await slip(page), /voice-booth-2:[^]*- internet$/);
});

await visit('typing while the page reads again', { address: '#/tutor', before: real() }, async (page) => {
  await page.getByLabel('Where “model” comes from').selectOption('device');
  await page.getByLabel('Address').fill('192.168.');
  await page.evaluate(() => [...document.querySelectorAll('footer button')].at(-1).click());
  await page.getByText('Up to date.').waitFor();
  await page.keyboard.type('1.20');
  assert.equal(await page.getByLabel('Address').inputValue(), '192.168.1.20');
});

await visit('a name and a number core would refuse can\'t be copied', { address: '#/postbox', before: real() }, async (page) => {
  await page.getByText('Add another copy').click();
  const copy = page.getByRole('button', { name: 'Copy the entry' });
  for (const [label, wrong, right] of [['Name this copy', 'postbox', 'postbox-garden'], ['Number for “mqtt” on your network', '1883', '2883']]) {
    await page.getByLabel(label).fill(wrong);
    assert.equal(await copy.isDisabled(), true, label);
    await page.getByLabel(label).fill(right);
    assert.equal(await copy.isDisabled(), false, label);
  }
});

await visit('a tab left open for a day', { address: '', before: real(undefined, (page) => page.clock.install()) }, async (page) => {
  await page.getByRole('heading', { name: 'You could add' }).waitFor();
  let reads = 0;
  answer = (response) => { reads += 1; gives(JSON.parse(JSON.stringify(sample.cluster()).replaceAll('CrashLoopBackOff', 'ImagePullBackOff')))(response); };
  await page.clock.fastForward('26:00:00');
  await page.getByRole('link', { name: 'One needs a look.' }).click();
  await page.getByRole('heading', { name: 'Its image can\'t be downloaded.' }).waitFor();
  assert.ok(reads > 0 && reads < 4, `${reads} reads`);
  answer = null;
  await page.clock.fastForward('26:00:00');
  await page.getByText('Your cluster isn\'t answering. This is how it was').waitFor();
});

await browser.close();
server.close();
