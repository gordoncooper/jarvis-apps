/**
 * The main flow in a headless Chromium, on the sample, and what a real cluster and GitHub can do to the page, under the
 * headers deploy/library.yaml sends:
 *   node library/src/test/browser.mjs [<folder for screenshots>]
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
const policy = /Content-Security-Policy "([^"]+)"/.exec(await readFile(new URL('../../deploy/library.yaml', import.meta.url), 'utf8'))[1];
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
  assert.equal(await page.locator('h1').textContent(), 'Nine apps here. One needs a look.');
  assert.deepEqual(await titles(page, 'here'), ['Assistant', 'Chess', 'Field notes', 'Library', 'Model server', 'Postbox', 'Recipe box', 'Turnstile', 'Weather']);
  assert.equal((await titles(page, 'could')).length, 8);
  await shoot('shelves');
  await page.getByRole('searchbox').fill('speech');
  assert.deepEqual([await titles(page, 'here'), await titles(page, 'could')], [[], ['Voice booth']]);
  await page.getByRole('searchbox').fill('nothing like it');
  await page.getByRole('button', { name: 'Show everything' }).click();
  await page.getByRole('button', { name: 'Talk & think' }).click();
  assert.deepEqual([await titles(page, 'here'), await titles(page, 'could')], [['Assistant', 'Model server', 'Turnstile'], ['Tutor', 'Voice booth']]);
});

for (const [width, height, dark] of [[360, 640, true], [1440, 900, false], [2200, 1200, true]]) {
  await visit(`shelves in line at ${width}`, { width, height, dark }, async (page) => {
    const { rows, covers, cut, copies } = await page.evaluate(() => {
      const box = (element) => element?.getBoundingClientRect();
      const all = [...document.querySelectorAll('.book')];
      const rows = Object.values(Object.groupBy(all, (book) => box(book).top)).map((row) => {
        const [states, opens] = ['.status', '.button'].map((part) => row.map((book) => box(book.querySelector(`:scope > ${part}`))).filter(Boolean));
        return { tops: [states, opens].map((parts) => parts.map(({ top }) => top)), gap: opens.length && opens[0].top - Math.max(...states.map(({ bottom }) => bottom)) };
      });
      return {
        rows,
        covers: all.filter((book) => box(book.querySelector('.cover-title')).top >= box(book.querySelector('.cover-pane')).top || (book.querySelector('.cover-icon') && getComputedStyle(book.querySelector('.cover-icon')).borderRadius === '0px')).length,
        cut: [...document.querySelectorAll('.tagline')].filter((words) => words.scrollHeight > words.clientHeight).length,
        // Each copy's parts as [left, top, right, bottom], one under another.
        copies: [...document.querySelectorAll('.copies li')].map((copy) => [...copy.children].map((part) => { const { left, top, right, bottom } = box(part); return { left, top, bottom, lines: part.getClientRects().length, out: right > box(copy).right }; })),
      };
    });
    assert.ok(rows.length > 1);
    for (const { tops, gap } of rows) assert.ok(tops.every((each) => new Set(each).size <= 1) && gap < 12, `not in line: ${JSON.stringify([tops, gap])}`);
    assert.deepEqual([covers, cut, copies.length], [0, 0, 2]);
    for (const parts of copies) {
      assert.ok(parts.every(({ left, lines, out }) => left === parts[0].left && lines === 1 && !out), JSON.stringify(parts));
      assert.ok(parts.every(({ top }, index) => !index || top >= parts[index - 1].bottom - 1), JSON.stringify(parts));
    }
  });
}

await visit('covers that stand out from the wall in the dark', { dark: true }, async (page) => {
  const { x, y, width, height } = await page.locator('.book', { hasText: 'Library' }).locator('.cover-front').boundingBox();
  const picture = (await page.screenshot({ clip: { x: Math.round(x + width) - 3, y: Math.round(y + height / 3), width: 12, height: 1 } })).toString('base64');
  const lights = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]));
    const canvas = new OffscreenCanvas(12, 1).getContext('2d');
    canvas.drawImage(bitmap, 0, 0);
    const { data: pixels } = canvas.getImageData(0, 0, 12, 1);
    return Array.from({ length: 12 }, (_, at) => [0.2126, 0.7152, 0.0722].reduce((sum, part, colour) => sum + part * (pixels[at * 4 + colour] / 255) ** 2.2, 0.05));
  }, picture);
  assert.ok(Math.max(...lights) / lights.at(-1) > 2, `${lights}`);
});

await visit('Enter in a search with one app left', {}, async (page) => {
  await page.getByRole('searchbox').fill('chess');
  await page.keyboard.press('Enter');
  await page.getByText('This one is made up').waitFor();
  await page.getByRole('searchbox').fill('speech');
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { level: 1, name: 'Voice booth' }).waitFor();
});

await visit('adding an app', {}, async (page, shoot) => {
  await page.getByRole('link', { name: 'Tutor' }).click();
  await page.getByRole('heading', { level: 1, name: 'Tutor' }).waitFor();
  assert.equal(await slip(page), '  tutor:\n    version: v0.2.2\n    grants:\n      - provide model turnstile:people');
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
  assert.match(await slip(page), /- gpu node4\n {6}- internet\n/);
  await page.getByLabel('Which graphics card').selectOption('node3');
  await page.getByRole('switch', { name: 'Allow' }).click();
  assert.match(await slip(page), /grants:\n {6}- gpu node3\n {4}values/);
});

await visit('starting from one of the maker\'s examples, on the way from the app that needs it', { address: '?source=sample#/karaoke' }, async (page, shoot) => {
  await page.getByText('offers one, as a copy named voice-booth-songs.').waitFor();
  await page.locator('.answer').getByRole('link', { name: 'Voice booth' }).click();
  await page.getByRole('heading', { level: 1, name: 'Voice booth' }).waitFor();
  assert.match(await slip(page), /^ {2}voice-booth-songs:\n {4}app: voice-booth\n {4}version: v1\.1\.0\n {4}resources:\n {6}cpu: '3'\n {6}memory: 10Gi\n {4}grants:\n {6}- gpu 12G\n {6}- internet\n {4}values:\n {6}voices:\n {8}- talk\n {8}- sing$/);
  await shoot('examples');
  const from = page.getByLabel('Start from one of its maker');
  assert.deepEqual(await from.locator('option').allTextContents(), ['voice-booth-speech', 'voice-booth-songs', 'None: just what it asks for']);
  await from.selectOption('voice-booth-speech');
  assert.match(await slip(page), /^ {2}voice-booth-speech:[^]*- gpu node4\n[^]*- talk$/);
  await page.getByLabel('Name this copy').fill('voice-booth-hall');
  await from.selectOption('');
  assert.match(await slip(page), /^ {2}voice-booth-hall:\n {4}app: voice-booth\n[^]*- internet$/);
});

await visit('two ways to one model, and a maker who doesn\'t say which', { address: '?source=sample#/assistant' }, async (page) => {
  await page.getByText('Add another copy').click();
  await page.getByText('turnstile passes on what llm serves. This app\'s maker doesn\'t say which of the two to ask, so pick one.').waitFor();
  assert.match(await slip(page), /grants:\n {6}- internet$/);
  assert.deepEqual(await page.locator('optgroup[label=Likely] option').allTextContents(), ['llm, its api', 'llm-small, its api', 'turnstile, its jobs', 'turnstile, its people']);
  await page.getByLabel('Where “model” comes from').selectOption('turnstile:people');
  assert.match(await slip(page), /- internet\n {6}- provide model turnstile:people$/);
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
  assert.equal(await page.getByText('Conversations stay on your own disk.').count(), 0, 'says what it is twice');
  await shoot('trouble-phone');
});

await visit('copies, and a newer release that asks for more', { address: '?source=sample#/llm/llm-small' }, async (page, shoot) => {
  await page.getByRole('heading', { name: 'v2.1.0 is out' }).waitFor();
  assert.deepEqual(await page.locator('.reading > section h2').allTextContents(), ['v2.1.0 is out', 'What it may do']);
  assert.equal(await page.locator('.opening .status').textContent(), 'Runningv2.0.0v2.1.0 is out');
  assert.equal(await page.locator('.ask', { hasText: 'Take up to 6 processor cores' }).locator('.answer').textContent(), 'Allowed');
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
    assert.equal((await titles(page, 'here')).length, 9);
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
    return route.fulfill({ status: found.status, body: await found.text(), headers: { 'access-control-allow-origin': '*' }, ...(/\.webp$/.test(url) && { contentType: 'image/webp' }) });
  });
  await more(page);
};
const again = async (page) => { await page.getByRole('button', { name: 'Look again' }).click(); await page.getByText('Up to date.').waitFor(); };

await visit('a README with CRLF line ends', { address: '#/chess', before: real((url) => (url.endsWith('/chess/README.md') ? '# chess\r\n\r\nChess.\r\n\r\n- a\r\n- b\r\n' : undefined)) }, async (page) => {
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
  assert.match(mine, /grants:\n {6}- gpu node2\n {4}values/);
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
  answer = gives({ ...sample.cluster(), items: JSON.parse(JSON.stringify(sample.cluster().items).replaceAll('postbox', 'voice-booth-speech').replaceAll('"app_folder":"voice-booth-speech"', '"app_folder":"voice-booth"')) });
  await again(page);
  await page.getByText('Add another copy').click();
  assert.match(await slip(page), /voice-booth-songs:[^]*- internet\n/);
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

const PICTURE = Buffer.from('UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoCAAIAAgA0JaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=', 'base64');
const pictured = sample.github;
await visit('a picture an app keeps of itself, and one that never comes', { address: '#/chess', before: real((url) => (/(chess|tutor)\/picture\.webp$/.test(url) ? (url.includes('chess') ? PICTURE : 'lost') : undefined), async (page) => {
  await page.route(/\/git\/trees\//, async (route) => {
    const { tree } = JSON.parse(await (await pictured()('https://api.github.com/repos/example/home-apps/git/trees/HEAD')).text());
    await route.fulfill({ body: JSON.stringify({ tree: [...tree, ...['chess', 'tutor'].map((name) => ({ path: `${name}/picture.webp`, type: 'blob' }))] }), headers: { 'access-control-allow-origin': '*' } });
  });
}) }, async (page) => {
  await page.getByAltText('Chess, as its maker shows it').waitFor();
  assert.equal(await page.getByAltText('Chess, as its maker shows it').evaluate(async (image) => { await image.decode(); return image.naturalWidth; }), 2);
  // It's square, so as wide as the page it would be taller than the screen.
  const [picture, asks] = await Promise.all([page.locator('.picture').boundingBox(), page.getByRole('heading', { name: 'What it may do' }).boundingBox()]);
  assert.ok(picture.height < 900 * 0.85 && picture.y < asks.y, JSON.stringify([picture, asks]));
  await page.goto(`${base}#/tutor`);
  await page.getByRole('heading', { level: 1, name: 'Tutor' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('.picture'));
  await again(page);
  assert.equal(await page.locator('.picture').count(), 0);
});

await visit('a page on the wall for an afternoon, which reads the cluster and leaves GitHub be', { address: '#/tutor', before: real(undefined, (page) => page.clock.install()) }, async (page) => {
  await page.getByText('Its maker\'s notes').waitFor();
  const asked = { cluster: 0, github: 0 };
  let still = sample.cluster();
  answer = (response) => { asked.cluster += 1; gives(still)(response); };
  page.on('request', (request) => { asked.github += request.url().includes('/git/trees/'); });
  const pass = async (minutes) => {
    for (let gone = 0; gone < minutes; gone += 1) {
      still = { ...still, ttlSeconds: 60, fetchedAt: new Date(await page.evaluate(() => Date.now())).toISOString() };
      await page.clock.runFor(60_000);
      await page.waitForTimeout(15);
    }
  };
  await pass(6);
  const { cluster } = asked;
  await page.evaluate(() => { document.querySelector('.adding').dataset.same = 'yes'; });
  await pass(50);
  assert.ok(asked.cluster - cluster > 40, `${asked.cluster - cluster} readings of the cluster`);
  assert.equal(await page.locator('[data-same]').count(), 1, 'drawn again for nothing new');
  assert.equal(asked.github, 0);
  still = JSON.parse(JSON.stringify(still).replaceAll('CrashLoopBackOff', 'ImagePullBackOff'));
  await pass(1);
  assert.equal(await page.locator('[data-same]').count(), 0);
  await pass(180);
  assert.ok(asked.github >= 2 && asked.github <= 4, `${asked.github} questions to GitHub`);
});

await visit('a tab left open for a day', { address: '', before: real(undefined, (page) => page.clock.install()) }, async (page) => {
  await page.getByRole('link', { name: 'Tutor' }).waitFor();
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
