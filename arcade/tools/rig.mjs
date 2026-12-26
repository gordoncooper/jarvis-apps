// Plays a game as slowly as you can think, for someone who can't hold a phone: time stands still between steps, and each
// picture shows exactly where things are. Leave it running, and send it steps, parted by ';' or new lines.
//   node tools/rig.mjs 9000 [folder for pictures] &          needs Playwright, and Bun on the path (or BUN=<bun>)
//   curl --data-binary "open src/games/night-post.js; run 400; shot; tap 195 500; film 6 100" localhost:9000
// Steps:
//   open <game.js> [big]      on a phone, turned if the game is wide; or on a big screen, with a mouse
//   run <ms>                  let that much time pass
//   down|move <x> <y>, up     a finger
//   tap <x> <y>               down, 50 ms, up
//   drag <x> <y> <to x> <to y> [ms]                          it stays down: end with up
//   swipe <left|right|up|down>
//   key|keydown|keyup <Code>  such as ArrowLeft, Space
//   shot                      a picture
//   film <n> <ms>             n pictures, that far apart
// The answer says how much time has passed, which pictures were taken, and the last things the game said.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
const playwright = createRequire(import.meta.url)('playwright');

const port = Number(process.argv[2] ?? 9000),
  folder = path.resolve(process.argv[3] ?? path.join(tmpdir(), 'played')),
  FRAME = 1000 / 60;
mkdirSync(folder, { recursive: true });
const bench = spawn(process.env.BUN ?? 'bun', [path.join(import.meta.dirname, 'bench.ts'), String(port + 1)], { stdio: 'inherit' });
const browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
let page,
  line,
  shots = [],
  taken = 0,
  passed = 0;

const run = async (ms) => {
  passed += ms;
  for (let left = ms; left > 0; left -= FRAME) await page.clock.runFor(Math.min(FRAME, left));
};
const touch = (type, x, y) => line.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const shot = async () => {
  const file = path.join(folder, `${String(taken++).padStart(3, '0')}.png`);
  await page.screenshot({ path: file });
  shots.push(file);
};
async function open(file, big) {
  const game = path.resolve(file),
    seen = await (await fetch(`http://localhost:${port + 1}/check?file=${encodeURIComponent(game)}`)).json(),
    wide = seen.settings.view === 'wide',
    [width, height] = big ? (wide ? [960, 540] : [405, 720]) : wide ? [844, 390] : [390, 700];
  await page?.context().close();
  page = await (await browser.newContext({ viewport: { width, height }, hasTouch: !big, isMobile: !big })).newPage();
  line = await page.context().newCDPSession(page);
  await page.clock.install();
  await page.goto(`http://localhost:${port + 1}/?unlocked`); // the lock takes away the clock that's held here
  await page.clock.pauseAt(Date.now() + 5000);
  passed = 0;
  page.evaluate(([f]) => void open_(f, 'play', {}), [game]);
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(20);
    await page.clock.runFor(FRAME);
  }
  await page.evaluate(() => document.querySelector('iframe').focus());
}
const SWIPES = { left: [-80, 0], right: [80, 0], up: [0, -80], down: [0, 80] };
const steps = {
  open: (file, big) => open(file, big === 'big'),
  run: (ms) => run(+ms),
  down: (x, y) => touch('touchStart', +x, +y),
  move: (x, y) => touch('touchMove', +x, +y),
  up: () => touch('touchEnd'),
  tap: async (x, y) => {
    await touch('touchStart', +x, +y);
    await run(50);
    await touch('touchEnd');
  },
  drag: async (...a) => {
    const [x, y, u, v, ms = 200] = a.map(Number);
    await touch('touchStart', x, y);
    for (let i = 1; i <= 6; i++) {
      await run(ms / 6);
      await touch('touchMove', x + ((u - x) * i) / 6, y + ((v - y) * i) / 6);
    }
  },
  swipe: async (way) => {
    await steps.drag(200, 420, 200 + SWIPES[way][0], 420 + SWIPES[way][1], 50);
    await touch('touchEnd');
  },
  key: async (code) => {
    await page.keyboard.down(code);
    await run(50);
    await page.keyboard.up(code);
  },
  keydown: (code) => page.keyboard.down(code),
  keyup: (code) => page.keyboard.up(code),
  shot,
  film: async (n, ms) => {
    for (let i = 0; i < +n; i++) {
      await run(+ms);
      await shot();
    }
  },
};
http
  .createServer(async (req, res) => {
    let text = '';
    for await (const part of req) text += part;
    shots = [];
    try {
      for (const step of text.split(/[;\n]/).map((s) => s.trim().split(/\s+/)))
        if (step[0]) {
          if (!Object.hasOwn(steps, step[0])) throw new Error(`no step "${step[0]}"`);
          await steps[step[0]](...step.slice(1));
        }
      const said = await page.evaluate(() => window.said.slice(-3));
      res.end(`${JSON.stringify({ passed: Math.round(passed), shots, said })}\n`);
    } catch (e) {
      res.statusCode = 400;
      res.end(`${e.message}\n`);
    }
  })
  .listen(port, () => console.log(`send steps to localhost:${port}`));
for (const s of ['SIGINT', 'SIGTERM'])
  process.on(s, () => {
    bench.kill();
    browser.close().then(() => process.exit(0));
  });
