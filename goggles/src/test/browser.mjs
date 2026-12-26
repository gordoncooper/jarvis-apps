// test/browser.mjs: the main ways through the page, in headless Chrome, under the CSP the app ships.
//
//   npm i --no-save playwright && node goggles/src/test/browser.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { sampleItems, sampleStats } from '../src/data/sample.js';
import { readCodes } from '../src/track/reader.js';
import { prepareZXingModule } from '../src/vendor/zxing-wasm/reader/index.js';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright'), shots = process.argv[2];
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const wasm = fs.readFileSync(new URL('../src/vendor/zxing-wasm/zxing_reader.wasm', import.meta.url));
prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) } });
let failed = 0;

/** A camera, and a page that can be hidden, both in our hands. */
const FAKE = () => {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), tracks = (window.tracks = []), locks = (window.locks = []);
  setInterval(() => c.getContext('2d').fillRect(0, 0, 64, 64), 50);
  navigator.mediaDevices.getUserMedia = async () => { await new Promise((ok) => setTimeout(ok, location.hash === '#slow' ? 3000 : 300)); const s = c.captureStream(20); tracks.push(...s.getTracks()); return s; };
  Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { const l = { on: true, async release() { this.on = false; } }; locks.push(l); return l; } } });
  let hidden = false;
  Object.defineProperty(document, 'hidden', { get: () => hidden });
  window.hide = (v) => { hidden = v; document.dispatchEvent(new Event('visibilitychange')); };
};

async function way(name, { url = '/', api, size = [390, 844], init, dpr = 1, block, expect }, walk) {
  const site = await serve(0, { api }), wrong = [], page = await (await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dpr, hasTouch: true })).newPage();
  page.on('pageerror', (e) => wrong.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/status of (404|50\d)/.test(m.text()) && !expect?.test(m.text()) && wrong.push(m.text()));
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && !r.url().startsWith(site.url)) wrong.push(`asked ${r.url()}`); });
  await page.addInitScript(() => { window.gogglesProbe = (o) => { window.last = o; }; });
  if (init) await page.addInitScript(init);
  if (block) await page.route(block, (r) => r.abort());
  try {
    await page.goto(site.url + url);
    await walk({ page, see: (text, timeout = 15_000) => page.getByText(text, { exact: false }).first().waitFor({ timeout }), shot: async (n) => shots && page.screenshot({ path: path.join(shots, `${n}.png`) }), lamps: (n) => page.waitForFunction((k) => window.last?.shown.filter((s) => s.look.on > 0.95 || s.node.state === 'silent').length >= k, n, { timeout: 60_000 }) });
    assert.deepEqual(wrong, []);
    console.log(`ok   ${name}`);
  } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); await page.screenshot({ path: `/tmp/goggles-fail-${failed}.png` }).catch(() => {}); }
  await page.context().close();
  site.close();
}
/** Where a pod's blob is on the screen now. */
const blob = (page, app) => page.evaluate((a) => {
  const c = document.getElementById('view'), k = c.clientWidth / c.width;
  for (const s of window.last.shown) { const p = s.node.pods.find((q) => q.app === a), b = p && s.look.blobs.find((q) => q.key === p.key); if (b) { const [ux, uy] = s.c.up; return [(s.at[0] + (-uy * b.x + ux * b.y) * s.px) * k, (s.at[1] + (ux * b.x + uy * b.y) * s.px) * k]; } }
  return null;
}, app);

await way('the sample: codes are read, lamps light, a tap names a pod', { url: '/?source=sample', dpr: 2 }, async ({ page, lamps, see, shot }) => {
  await lamps(2);
  await page.waitForTimeout(2500);
  await shot('sample');
  await page.touchscreen.tap(...(await blob(page, 'model')));
  await see('Holds the GPU');
  assert.match(await page.locator('.sheet').innerText(), /model[\s\S]*app-model[\s\S]*Memory[\s\S]*GiB, \d+% of node4[\s\S]*of 8 cores[\s\S]*Restarts\s+0/);
  await page.waitForTimeout(500);
  await shot('pod');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.sheet').isVisible(), false);
  await page.getByRole('button', { name: 'List' }).click();
  await see('Not answering for');
  await page.getByRole('button', { name: 'Look at the shelf' }).click();
  await lamps(2);
});
await way('the sample, wide: the machine that stopped answering has no light', { url: '/?source=sample', size: [1280, 800] }, async ({ page, lamps, shot }) => {
  await lamps(5);
  await page.waitForTimeout(3000);
  await shot('shelf');
  assert.deepEqual(await page.evaluate(() => Object.fromEntries(window.last.shown.map((s) => [s.node.name, Math.round(s.look.on)]))), { node1: 1, node2: 1, node3: 1, node4: 1, node5: 0 });
});
await way("a phone's own camera app opens the machine's card, and no question about the camera", { url: '/?source=sample#node=node5' }, async ({ page, see, shot }) => {
  await see('What was last read');
  assert.equal(await page.locator('.card h2').first().innerText(), 'node5');
  assert.equal(await page.evaluate(() => document.getElementById('cam').srcObject), null);
  await page.waitForTimeout(1500);
  await shot('card');
});
await way('the list changes under a finger and keeps what it holds', { url: '/?source=sample#node=node1' }, async ({ page, see }) => {
  await see('All 8 pods');
  const pod = page.locator('.pod').nth(1), held = await pod.elementHandle();
  await pod.focus();
  await page.waitForTimeout(7000);                          // two new readings
  assert.ok(await held.evaluate((e) => e.isConnected && document.activeElement === e), 'the same element, still in focus');
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('.sheet').evaluate((e) => !e.hidden && document.activeElement === e));
  await page.keyboard.press('Escape');
  assert.ok(await held.evaluate((e) => document.activeElement === e), 'and back again');
});
await way('leaving for the list turns the camera and the wake lock off, also while it is being asked for', { init: FAKE }, async ({ page }) => {
  await page.waitForFunction(() => document.body.dataset.mode === 'on' && window.locks.length);
  await page.getByRole('button', { name: 'List' }).click();
  await page.getByRole('button', { name: 'Open the camera' }).click();
  await page.evaluate(() => { location.hash = '#node=node2'; });
  await page.waitForTimeout(1200);
  assert.deepEqual(await page.evaluate(() => [document.body.dataset.mode, window.tracks.map((t) => t.readyState), window.locks.map((l) => l.on)]), ['list', ['ended', 'ended'], [false]]);
});
await way('Back closes a card and stays in Goggles', { url: '/?source=sample#node=node1' }, async ({ page, see }) => {
  await see('All 8 pods');
  const sheet = page.locator('.sheet'), at = page.url();
  for (const close of [() => page.goBack(), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    await page.locator('.pod').nth(1).click();
    assert.ok(await sheet.isVisible());
    await close();
    await page.waitForTimeout(300);
    assert.deepEqual([await sheet.isVisible(), page.url(), await page.evaluate(() => history.state?.card ?? null)], [false, at, null]);
  }
});
await way('readings from an hour ago are old at once', { url: '/#node=node1', api: (() => { const t = Date.now() / 1000 - 4320; return (name) => ({ cluster: () => ({ items: sampleItems() }), stats: () => sampleStats(0, t), 'stats/history': () => ({ samples: [sampleStats(-15, t)] }) })[name]?.() ?? 404; })() }, async ({ see }) => {
  await see('No reading for 72 min', 5000);
  await see('cluster-read answers, but its last reading is from 72 min ago', 5000);
});
await way('behind another page for a minute, it lets go of the camera, and has it again when it comes back', { init: FAKE }, async ({ page }) => {
  await page.waitForFunction(() => document.body.dataset.mode === 'on');
  await page.clock.install();
  await page.evaluate(() => window.hide(true));
  await page.clock.runFor(50_000);
  assert.deepEqual(await page.evaluate(() => window.tracks.map((t) => t.readyState)), ['live']);
  await page.clock.runFor(15_000);
  assert.deepEqual(await page.evaluate(() => window.tracks.map((t) => t.readyState)), ['ended']);
  await page.evaluate(() => window.hide(false));
  await page.clock.runFor(1000);
  await page.waitForFunction(() => window.tracks.length === 2 && window.tracks[1].readyState === 'live');
});
await way('a list that is not renewed says so by the time the feed gives it', { api: (() => { const t = Date.now() / 1000, at = new Date((t - 200) * 1000).toISOString(); return (name) => ({ cluster: () => ({ fetchedAt: at, ttlSeconds: 60, items: sampleItems() }), stats: () => sampleStats(Date.now() / 1000 - t, t) })[name]?.() ?? 404; })() }, async ({ see }) => { await see('Ready, GPUs and the list of pods are from 3 min ago: cluster-read can’t renew them.'); });
await way('?timings says how the phone keeps up, and nothing else does', { url: '/?source=sample&timings', dpr: 2 }, async ({ page, lamps, shot }) => {
  await lamps(2);
  const line = page.locator('.timings');
  // a processor plays graphics card here, so the picture gets coarser while one looks on
  await page.waitForFunction(() => /^\d+ pictures\/s · page \d+ ms · reader \d+ ms · resolution (80|64|51)%$/.test(document.querySelector('.timings').textContent), null, { timeout: 60_000 });
  const box = await line.boundingBox();
  assert.ok(box.width <= 390 && box.height < 24, 'one line on a phone');
  await shot('timings');
  await page.getByRole('button', { name: 'List' }).click();
  await line.waitFor({ state: 'hidden' });
  await page.goto(page.url().replace('&timings', ''));
  await lamps(1);
  assert.equal(await line.count(), 0);
});
await way('back from the list, no lamp stands where one was before', { url: '/?source=sample' }, async ({ page, lamps }) => {
  await lamps(2);
  await page.getByRole('button', { name: 'List' }).click();
  await page.evaluate(() => { window.gogglesProbe = null; window.last.watcher.stop(); });     // from here on nothing is read
  await page.getByRole('button', { name: 'Look at the shelf' }).click();
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.last.watcher.tracker.list().length), 0);
});
await way("a code reader that doesn't load says so, and doesn't send anyone looking for codes", { url: '/#slow', init: FAKE, block: '**/zxing_reader.wasm', expect: /wasm|abort|instantiat|ERR_FAILED|fetch/i }, async ({ page, see }) => {
  await see('The code reader didn’t load');
  await page.waitForTimeout(2500);
  assert.equal(await page.locator('.tip').innerText(), 'The code reader didn’t load.Try again');
});
await way('an old code says its machine is gone', { url: '/#node=node9' }, async ({ see }) => { await see('There is no node9 in this cluster'); });
await way('no camera allowed: how to turn it on, and the list', { init: () => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; } }, async ({ page, see }) => {
  await see('The camera is off for this page');
  await see('node2');
  assert.ok(await page.getByRole('button', { name: 'Try again' }).isVisible());
});
await way("a page the browser doesn't trust: how to install the env's CA, and the list", { init: () => Object.defineProperty(navigator, 'mediaDevices', { value: undefined }) }, async ({ page, see, shot }) => {
  await see('This phone doesn’t trust this page yet');
  await see('Certificate Trust Settings');
  await see('node2');
  await page.waitForTimeout(800);
  await shot('untrusted');
});
await way('no cluster-read: says which grant is missing', { url: '/?', api: () => 502 }, async ({ see }) => { await see('Check that it’s on, and that Goggles has the grant “provide cluster cluster-read:http”'); });
await way('cluster-read is starting: says to wait', { api: () => 503 }, async ({ see }) => { await see('still taking its first look'); });
await way("cluster-read goes quiet: the lamps burn low, and say since when", { api: (() => { const t = Date.now() / 1000; return (name) => (name === 'cluster' ? { items: sampleItems() } : name === 'stats' ? sampleStats(0, t) : 404); })() }, async ({ see }) => { await see('Ready'); await see('No reading for', 80_000); });
await way('the codes, a page for each machine', { url: '/tags', size: [900, 1100] }, async ({ page, see, shot }) => {
  await see('5 machines, a page each');
  assert.equal(await page.locator('.tag').count(), 5);
  assert.match(await page.locator('.tag').first().innerText(), /119 mm wide, 4\.1 mm a square[\s\S]*to 2\sm, up to 45°/);
  await page.evaluate(() => document.fonts.ready);
  await shot('tags');
  /** What the page's own reader makes of the first sheet, and how wide its code is in mm. */
  const read = async () => {
    const png = (await page.locator('.tag .cut').first().screenshot()).toString('base64');
    const { w, h, grey } = await page.evaluate(async (b) => {
      const im = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(im.width, im.height).getContext('2d');
      c.drawImage(im, 0, 0);
      return { w: im.width, h: im.height, grey: [...c.getImageData(0, 0, im.width, im.height).data].filter((_, i) => i % 4 === 1) };
    }, png), [f] = await readCodes(Uint8Array.from(grey), w, h);
    return [f?.text, f && Math.round((Math.hypot(f.corners[1][0] - f.corners[0][0], f.corners[1][1] - f.corners[0][1]) / 96) * 25.4)];
  };
  assert.deepEqual(await read(), [`https://${new URL(page.url()).host}/#node=node1`, 119]);
  for (const format of ['Letter', 'A4']) assert.equal((await page.pdf({ format })).toString('latin1').match(/\/Type\s*\/Page\b/g).length, 5, `${format}: one page each`);
  await page.getByLabel('Read them from up to').selectOption('1');
  assert.match(await page.locator('.tag').first().innerText(), /78 mm wide, and tape[\s\S]*61 mm wide, 2\.1 mm a square[\s\S]*to 1\sm/);
  assert.equal((await read())[1], 61);
  await page.getByText('When a phone warns about this page').click();
  await see('Certificate Trust Settings');
});
await browser.close();
process.exitCode = failed ? 1 : 0;
