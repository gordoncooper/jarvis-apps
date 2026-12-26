// The main flow in a real browser, against stand-ins, then the sample in each of its states.
//   BUN=bun node test/browser.mjs [folder for screenshots]       needs Playwright and its Chromium
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), shots = process.argv[2], data = mkdtempSync(join(tmpdir(), 'bench-'));
if (shots) mkdirSync(shots, { recursive: true });
const BUN = process.env.BUN ?? 'bun', PORT = 8790, page_ = `http://127.0.0.1:${PORT}`;
const started = [];
const run = (args, env = {}) => new Promise((ok, no) => {
  const p = spawn(BUN, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  started.push(p);
  p.stdout.once('data', () => ok(p));
  p.once('exit', (code) => no(new Error(`${args[0]} stopped with ${code}`)));
});
const EVIL = '\n\n<img src="x" onerror="window.ran = 1"><script>window.ran = 1</script> [press](javascript:window.ran=1)';
const heron = { port: 9801, name: 'made-up/Heron-9B-GGUF:Q5_K_M', skill: 0.3, writes: 500, reads: 30000, adds: EVIL };
const kestrel = { port: 9802, name: 'made-up/Kestrel-30B-GGUF:Q4_K_M', skill: 2.2, writes: 250, reads: 15000, vision: false, adds: EVIL };
const step = (s) => console.log(`- ${s}`);

const browser = await chromium.launch();
try {
  await run(['test/standin.ts', JSON.stringify(heron)]);
  await run(['test/standin.ts', JSON.stringify(kestrel)]);
  await run(['src/server.ts'], { BENCH_DATA: data, PORT: String(PORT), BENCH_BASELINE: '127.0.0.1:9801', BENCH_CANDIDATE: '127.0.0.1:9802', BENCH_PAUSE_MS: '100' });

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage(), said = [], outside = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) said.push(m.text()); });
  page.on('pageerror', (e) => said.push(String(e)));
  page.on('request', (r) => { if (!r.url().startsWith(page_)) outside.push(r.url()); });
  const shot = (name, o = {}) => shots && page.screenshot({ path: join(shots, `${name}.png`), ...o });
  const text = (sel) => page.locator(sel).innerText();
  const settled = () => page.waitForTimeout(2700); // the bubble swings for 2.4 s

  await page.goto(page_);
  await page.getByRole('heading', { name: 'Nothing measured yet' }).waitFor();
  await shot('1-first-visit');
  await page.getByRole('radio', { name: 'Once' }).check();
  await page.getByRole('button', { name: 'Compare Kestrel 30B with Heron 9B' }).click();
  step('one button starts it');

  await page.getByRole('heading', { name: /^(Asking|Waiting)/ }).waitFor();
  const counted = async () => Number(await page.locator('.drums').getAttribute('aria-label'));
  await page.waitForFunction(() => Number(document.querySelector('.drums')?.getAttribute('aria-label')) > 9);
  assert.equal(await page.locator('.verdict, .kinds, .pips').count(), 0, 'no result shows while it runs');
  assert.doesNotMatch(await text('.run'), /in 100|right/, 'nor any score');
  await shot('2-running');
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.getByRole('heading', { name: /^Stopped after/ }).waitFor();
  const at = await counted();
  await page.waitForTimeout(2500);
  assert.equal(await counted(), at, 'nothing is asked once stopped');
  await shot('3-stopped');
  await page.reload();
  await page.getByRole('button', { name: 'Carry on' }).click();
  await page.waitForFunction((n) => Number(document.querySelector('.drums')?.getAttribute('aria-label')) > n, at);
  step(`stopped after ${at}, and carried on from there after a reload`);

  await page.getByRole('heading', { name: 'Run Kestrel 30B.' }).waitFor({ timeout: 240_000 });
  await settled();
  await shot('4-verdict');
  assert.match(await text('.say'), /It got \d+ in 100 right; Heron 9B got \d+\. You’ll wait longer: a typical answer takes about/);
  assert.match(await text('.cap'), /Kestrel 30B is ahead by \d+, somewhere between \d+ and \d+\. .*clear of the two lines/);
  const tilt = await page.evaluate(() => Number(document.querySelector('.rig .tilt').getAttribute('transform').match(/rotate\((-?[\d.]+)\)/)[1]));
  assert.ok(tilt < -2, `the level rises toward the better one (${tilt})`);
  assert.equal(await page.locator('.rig .bubble path[fill="url(#air-b)"]').count(), 1, 'and the bubble has its colour');
  assert.match(await text('.kinds'), /Reading pictures/);
  assert.equal(await page.locator('.kinds svg text', { hasText: 'Kestrel 30B can’t see pictures' }).count(), 1);
  step('the verdict, seen and read');
  await page.locator('.kinds').scrollIntoViewIfNeeded();
  await shot('5-kinds', { clip: undefined });

  // Speed: the words arrive at the pace that was measured.
  await page.locator('.speed').evaluate((e) => e.scrollIntoView());
  await page.getByRole('button', { name: 'Play it at real speed' }).click();
  await page.waitForTimeout(30);
  const early = (await page.locator('.said').nth(1).innerText()).length;
  await page.getByRole('button', { name: 'Play it again' }).waitFor();
  assert.ok((await page.locator('.said').nth(1).innerText()).length > early, 'words arrive while it plays');
  assert.match(await text('.speed'), /Heron 9B answers in/);
  await shot('6-speed');
  step('speed, felt');

  // Blind taste: no names until the last pick, and what a model wrote is never run.
  const taste = page.locator('.taste');
  for (let left = 16; left > 0; left--) {
    await taste.getByText(`${left} request${left === 1 ? '' : 's'} to go`).waitFor();
    assert.doesNotMatch(await taste.innerText(), /Heron|Kestrel/, 'no names');
    assert.ok((await taste.innerText()).includes('<img src="x"'), 'markup is shown as it was typed');
    if (left === 16) { await taste.evaluate((e) => e.scrollIntoView()); await shot('7-taste'); await taste.getByRole('radio', { name: 'Second answer' }).check(); }
    await taste.getByRole('button', { name: left % 4 ? 'The first' : 'Can’t choose' }).click();
  }
  await taste.getByText(/you picked Heron 9B/).waitFor();
  await taste.evaluate((e) => e.scrollIntoView());
  await shot('8-taste-tally');
  assert.equal(await page.evaluate(() => window.ran), undefined, 'nothing a model wrote ran');
  assert.equal(await page.locator('.prose img, .prose script, .prose a').count(), 0);
  step('sixteen blind picks, no names, no markup run');

  await page.locator('.every').evaluate((e) => e.scrollIntoView());
  await page.locator('.line').first().click();
  await page.locator('.detail').waitFor();
  assert.match(await text('.detail'), /The question[\s\S]*A right answer[\s\S]*(Right|Wrong)/);
  await shot('9-a-question');
  await page.getByRole('link', { name: 'How to switch to Kestrel 30B' }).click();
  await page.locator('.values').getByRole('button', { name: 'Copy' }).click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /LLAMA_ARG_HF_REPO: made-up\/Kestrel-30B-GGUF:Q4_K_M\n\s+LLAMA_ARG_CTX_SIZE: "32768"/);
  await page.locator('.values').getByRole('radio', { name: 'Heron 9B' }).check();
  await page.getByRole('heading', { name: 'To run Heron 9B' }).waitFor();
  assert.match(await text('.values pre'), /Heron-9B/, 'the heading and the values are about the same model');
  step('every answer can be read, and the values copied');

  // Your own task: tried first, then the only thing a new run asks.
  await page.locator('#own-prompt').fill('Can I freeze cooked rice?');
  await page.locator('#own-holds').fill('month');
  await page.locator('#own-try').fill('Yes, for a week.');
  await page.getByText('That would be marked wrong. It left out “month”.').waitFor();
  await page.getByRole('button', { name: 'Add this task' }).click();
  await page.locator('.mine').getByText('Can I freeze cooked rice?').waitFor();
  await page.getByRole('radio', { name: 'Once' }).check();
  await page.getByText('2 questions to ask: only what’s new.').waitFor();
  await page.getByRole('button', { name: 'Compare Kestrel 30B with Heron 9B' }).click();
  await page.getByText('Everything is kept').waitFor({ timeout: 30_000 });
  await page.getByRole('heading', { name: 'Run Kestrel 30B.' }).waitFor({ timeout: 30_000 });
  await page.locator('.kinds').getByText('Your own', { exact: true }).waitFor();
  step('a task of your own is asked and counted');
  await shot('10-whole-page', { fullPage: true });

  assert.deepEqual(outside, [], 'the page asks nobody but its own server');
  assert.deepEqual(said, [], 'the console is quiet');

  // The sample needs no model at all.
  const states = { '': 'Run Kestrel 30B.', close: 'Too close to call.', first: 'Nothing measured yet', one: '^Heron 9B got \\d+ in 100 right', waiting: 'Waiting: Kestrel 30B is answering someone else', stopped: 'Stopped after 143' };
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    for (const [show, title] of Object.entries(states)) {
      await page.goto(`${page_}/?source=sample&show=${show}`);
      await page.getByRole('heading', { name: new RegExp(title) }).first().waitFor();
      await settled();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${show || 'better'} fits ${width} px`);
      await shot(`sample-${show || 'better'}-${width}`, { fullPage: false });
      if (show === 'stopped') {
        for (let left = 3; left > 0; left--) {
          await taste.getByText(`${left} request${left === 1 ? '' : 's'} to go`).waitFor();
          await taste.getByRole('button', { name: 'The first' }).click();
        }
        await taste.getByRole('heading', { name: 'You’ve judged all there are so far' }).waitFor();
        assert.doesNotMatch(await taste.innerText(), /Heron|Kestrel/, 'no names before the last of the sixteen');
      }
    }
  }
  assert.deepEqual(said, [], 'the console is quiet on the sample too');
  step('the sample, in six states and two widths');
  console.log('all well');
} finally {
  await browser.close();
  for (const p of started) { p.removeAllListeners('exit'); p.kill(); }
  rmSync(data, { recursive: true, force: true });
}
