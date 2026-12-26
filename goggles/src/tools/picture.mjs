// tools/picture.mjs: takes picture.webp, the shelf with its lamps, from the sample in headless Chrome.
//
//   npm i --no-save playwright && node goggles/src/tools/picture.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from '../test/serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright'), site = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25 })).newPage();
await page.goto(`${site.url}/?source=sample`);
await page.waitForTimeout(16_000);          // the lamps come on, the wax rises, and the hint goes
const png = (await page.screenshot()).toString('base64');
// Playwright has no WebP, and a browser does
await page.goto('about:blank');
const webp = await page.evaluate(async (b64) => {
  const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), c = new OffscreenCanvas(im.width, im.height);
  c.getContext('2d').drawImage(im, 0, 0);
  return [...new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.85 })).arrayBuffer())];
}, png);
fs.writeFileSync(new URL('../../picture.webp', import.meta.url), Buffer.from(webp));
await browser.close(); site.close();
