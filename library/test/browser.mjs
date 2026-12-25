/**
 * The main flow in a headless Chromium, on the sample, under the headers deploy/library.yaml sends:
 *   node library/test/browser.mjs [<folder for screenshots>]
 * It needs Playwright, so CI doesn't run it.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.mjs': 'application/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const policy = /Content-Security-Policy "([^"]+)"/.exec(await readFile(new URL('../deploy/library.yaml', import.meta.url), 'utf8'))[1];
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  const body = await readFile(new URL(`../src${path === '/' ? '/index.html' : path}`, import.meta.url)).catch(() => null);
  response.writeHead(body ? 200 : 502, { 'Content-Type': types[extname(path)] ?? 'text/html', 'Content-Security-Policy': policy }).end(body);
}).listen(0, '127.0.0.1');
await new Promise((done) => { server.once('listening', done); });
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();

async function visit(name, { width = 1280, height = 900, dark = false, address = '?source=sample' }, act) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const wrong = [];
  page.on('pageerror', (error) => wrong.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/502/.test(message.text())) wrong.push(message.text()); });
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
  await shoot('copies');
  await page.goto(`${base}?source=sample#/field-notes`);
  await page.getByText('The new release also asks to:').waitFor();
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

await visit('no cluster-read behind the page', { address: '' }, async (page, shoot) => {
  await page.getByText('- provide cluster cluster-read:http').waitFor();
  await shoot('unread');
});

await browser.close();
server.close();
