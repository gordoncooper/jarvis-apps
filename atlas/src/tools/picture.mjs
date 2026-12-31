// tools/picture.mjs: takes picture.webp, the Network elevation with the panels put away, from what ships
// (../../deploy/bundle/) on its sample cluster.
//
//   npm i --no-save playwright && node atlas/src/tools/picture.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const app = fileURLToPath(new URL('../..', import.meta.url)), site = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-'));
for (const [name, into] of [['app', site], ['models', path.join(site, 'drop-ins')]]) {
  fs.mkdirSync(into, { recursive: true });
  execFileSync('sh', ['-c', 'cat "$1"/deploy/bundle/"$2".part.* | tar -xz -C "$3"', 'sh', app, name, into]);
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const server = createServer((req, res) => {
  const file = new URL(req.url, 'http://x').pathname;
  try {
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'text/html' }).end(fs.readFileSync(path.join(site, file === '/' ? 'index.html' : file)));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25 })).newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/?source=sample&debug#network-combined`);
await page.waitForTimeout(12_000);          // the models load and the world stands up
await page.addStyleTag({ content: '[data-panel],[data-trim],[data-fold]{display:none!important}' });      // the world alone
await page.evaluate(() => {
  // From a little to the left and above, so the internet, the apps and the machines all stand in the frame.
  const { camera, orbit } = window.__atlas.stage, at = [1.15, 11.5, 3.53], far = 86, turn = -26 * Math.PI / 180, tilt = 64 * Math.PI / 180;
  orbit.set(camera.position.clone().set(at[0] + far * Math.sin(tilt) * Math.sin(turn), at[1] + far * Math.cos(tilt), at[2] + far * Math.sin(tilt) * Math.cos(turn)), camera.position.clone().set(...at));
});
await page.waitForTimeout(6000);
// Playwright has no WebP, and a browser does.
const png = (await page.screenshot()).toString('base64');
await page.goto('about:blank');
const webp = await page.evaluate(async (b64) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), canvas = new OffscreenCanvas(image.width, image.height);
  canvas.getContext('2d').drawImage(image, 0, 0);
  return [...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.86 })).arrayBuffer())];
}, png);
fs.writeFileSync(path.join(app, 'picture.webp'), Buffer.from(webp));
await browser.close();
server.close();
fs.rmSync(site, { recursive: true, force: true });
