// test/cuts.mjs: the sweeps and sways of sweep.mjs as a film to the real page, one shelf after another. The reader then
// answers when it does, and the page has just seen the same machines standing differently. Fails if a lamp stands on
// another machine's code.
//
//   npm i --no-save playwright && node goggles/src/test/cuts.mjs [how many sweeps] [how many sways]
//
// Ten minutes on two cores for the 30 and 10 it takes unless told.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { framed, header, HOST, numbered, STAMP } from './film.mjs';
import { serve } from './serve.mjs';
import { H, hand, swaysOf, W } from './sweep.mjs';

const { chromium } = createRequire(import.meta.url)('playwright'), [sweeps = 30, sways = 10] = process.argv.slice(2).map(Number);
const site = await serve(Number(HOST.split(':')[1])), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'goggles-'));
let bad = 0;

async function play(fps, hands) {
  const film = path.join(dir, `${fps}.y4m`), list = hands.flatMap((h) => [null, ...Array.from({ length: h.count }, (_, i) => ({ h, i }))]), fd = fs.openSync(film, 'w');
  fs.writeSync(fd, header(W, H, fps));
  // one dark picture between two shelves: cut hard, a box could seem to stay where it was while its neighbours jump
  list.forEach((l, n) => fs.writeSync(fd, framed(l ? l.h.picture(l.i) : { W, H, rgb: new Uint8Array(W * H * 3) }, n)));
  fs.closeSync(fd);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${film}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 347 }, deviceScaleFactor: 1 })).newPage();
  await page.addInitScript(numbered, STAMP);
  await page.addInitScript(() => { window.seen = []; window.gogglesProbe = ({ gl, eye, shown }) => window.seen.push({ n: numberOf(gl, eye), lamps: shown.map(({ c, look }) => ({ key: c.key, x: c.x, y: c.y, alpha: look.alpha, state: c.state })) }); });
  await page.goto(`http://${HOST}/`);
  // twice through, for a slow machine misses some pictures
  await page.waitForTimeout((2.2 * list.length * 1000) / fps + 5000);
  const seen = await page.evaluate(() => window.seen), wrong = new Map();
  await browser.close();
  let lamps = 0;
  for (const { n, lamps: up } of seen) for (const o of list[n] ? up : []) {
    const { h, i } = list[n], on = h.astray(i, o);
    lamps++;
    if (on) wrong.set(h.what, [...(wrong.get(h.what) || []), `${o.key.split('=')[1]} on ${on}, ${o.state}, ${Math.round(o.alpha * 100)}% lit`]);
  }
  for (const [what, how] of wrong) console.log(`${what}: ${[...new Set(how)].join('; ')}`);
  console.log(`${new Set(seen.map((s) => s.n)).size} of ${list.length} pictures looked at, ${lamps} lamps; of ${hands.length}, a lamp on another machine in ${wrong.size}`);
  if (wrong.size || lamps < list.length) bad++;            // no lamps at all is no proof either
}
await play(9, Array.from({ length: sweeps }, (_, k) => hand(9, k, false, HOST)));
await play(7, swaysOf(sways).map((k) => hand(7, k, true, HOST)));
site.close();
fs.rmSync(dir, { recursive: true });
process.exitCode = bad ? 1 : 0;
