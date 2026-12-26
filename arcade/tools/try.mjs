// Try one game the way the arcade does, and look at it.
//   node tools/try.mjs <game.js> [--shots <dir>] [--reel <file without ending>] [--secs 12] [--script <steps.mjs>] [--pilot <pilot.js>]
// --pilot adds a player of your own in place of the random robot: function pilot(input, dt) that sets input.tap, input.hold,
// input.dx, input.dy, input.x, input.y or input.swipe, and can read the game's own variables. The shipped games are filmed with one.
// Prints the check's problems and the robot's report. --shots saves pictures of the title card and of
// the robot playing, on a phone and on a big screen. --script default-exports async ({ page, box }) => {}
// to play it by hand: `page` is Playwright's, `box` is the game's rectangle.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = createRequire('/opt/node22/lib/node_modules/')('playwright');
}

const args = process.argv.slice(2),
  opt = (n) => {
    const i = args.indexOf(`--${n}`);
    return i < 0 ? null : args.splice(i, 2)[1];
  };
const shots = opt('shots'),
  reel = opt('reel'),
  secs = Number(opt('secs') ?? 12),
  script = opt('script'),
  pilot = opt('pilot'),
  file = path.resolve(args[0]);
const port = 20000 + Math.floor(Math.random() * 20000),
  base = `http://localhost:${port}`;
const server = spawn(process.env.BUN ?? 'bun', [path.join(import.meta.dirname, 'bench.ts'), String(port)], {
  stdio: ['ignore', 'inherit', 'inherit'],
});
const browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
try {
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(base);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const seen = await (await fetch(`${base}/check?file=${encodeURIComponent(file)}`)).json();
  console.log(
    'check:',
    seen.problems.length ? JSON.stringify(seen.problems, null, 1) : 'ok',
    JSON.stringify({ ...seen.settings, colors: undefined }),
  );
  if (seen.problems.length) bad = 1;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }),
    errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const steer = (p) =>
    pilot
      ? p.evaluate((f) => {
          window.pilot = f;
        }, path.resolve(pilot))
      : null;
  await page.goto(base);
  await steer(page);
  if (!bad) {
    const t = Date.now(),
      report = await page.evaluate(([f]) => open_(f, 'trial', { budget: 60000 }), [file]);
    console.log('robot:', JSON.stringify({ ...report, colors: undefined }), `in ${Date.now() - t} ms`);
    if (!report.ok) bad = 1;
    const film = await page.evaluate(() => window.reel);
    if (film && reel) {
      const { jpeg, ...info } = film;
      mkdirSync(path.dirname(reel), { recursive: true });
      writeFileSync(`${reel}.jpg`, Buffer.from(jpeg.split(',')[1], 'base64'));
      writeFileSync(`${reel}.json`, JSON.stringify(info) + '\n');
    }
  }
  if (shots) {
    mkdirSync(shots, { recursive: true });
    const wide = seen.settings.view === 'wide',
      square = seen.settings.view === 'square';
    for (const [name, w, h] of [
      ['phone', 390, 844],
      ['big', wide ? 1600 : square ? 900 : 506, 900],
    ]) {
      const p = name === 'phone' ? page : await browser.newPage({ viewport: { width: w, height: h } });
      if (p !== page) {
        p.on('pageerror', (e) => errors.push(e.message));
        await p.goto(base);
        await steer(p);
      }
      await p.evaluate(([f]) => open_(f, 'play', {}), [file]);
      await p.waitForTimeout(700);
      await p.screenshot({ path: `${shots}/${name}-title.png` });
      if (script && name === 'phone') {
        await p.touchscreen.tap(195, 500);
        await (
          await import(path.resolve(script))
        ).default({ page: p, box: { x: 0, y: 0, width: w, height: h }, shot: (n) => p.screenshot({ path: `${shots}/${n}.png` }) });
      }
      await p.evaluate(([f]) => open_(f, 'demo', { rivals: [{ name: 'Mia', score: 5 }] }), [file]);
      let i = 0;
      for (const at of [1.5, 4, 8, secs]) {
        await p.waitForTimeout((at - i) * 1000);
        i = at;
        await p.screenshot({ path: `${shots}/${name}-${at}s.png` });
      }
      console.log(`${name}:`, JSON.stringify(await p.evaluate(() => said.filter((m) => m.t !== 'score').slice(-6))));
    }
  }
  if (errors.length) console.log('page errors:', [...new Set(errors)].slice(0, 8));
} finally {
  await browser.close();
  server.kill();
}
process.exit(bad);
