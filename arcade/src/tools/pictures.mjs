// Makes the two pictures that are drawn from something else here:
//   src/web/icon.png   src/icon.svg at 180 pixels, for an iPhone's home screen
//   ../picture.webp    the shelf with its sample games, for the README
//   node tools/pictures.mjs        needs Playwright, and Bun on the path (or BUN=<bun>)
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
const playwright = createRequire(import.meta.url)('playwright');

const app = path.join(import.meta.dirname, '..'),
  data = mkdtempSync(path.join(tmpdir(), 'arcade-')),
  port = 20000 + Math.floor(Math.random() * 20000),
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn(process.env.BUN ?? 'bun', [path.join(app, 'src/server.ts')], {
  env: { ...process.env, PORT: port, DATA_DIR: data },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const browser = await playwright.chromium.launch();
try {
  const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
  // An iPhone rounds the corners itself, so they're filled.
  await icon.setContent(
    `<body style="margin:0;background:#F3B93A">${readFileSync(path.join(app, 'src/icon.svg'), 'utf8').replace('<svg ', '<svg width="180" height="180" style="display:block" ')}`,
  );
  await icon.screenshot({ path: path.join(app, 'src/web/icon.png') });

  for (let i = 0; i < 100; i++)
    if (
      await fetch(`http://localhost:${port}/healthz`).then(
        (r) => r.ok,
        () => wait(50),
      )
    )
      break;
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(`http://localhost:${port}/?source=sample`);
  await wait(3500); // the cabinets light up one by one
  const shot = (await page.screenshot()).toString('base64');
  const webp = await browser.newPage().then((p) =>
    p.evaluate(async (png) => {
      const pic = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()),
        c = Object.assign(document.createElement('canvas'), { width: 1400, height: 787 }),
        x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(pic, 0, 0, c.width, c.height);
      return c.toDataURL('image/webp', 0.86).split(',')[1];
    }, shot),
  );
  writeFileSync(path.join(app, '../picture.webp'), Buffer.from(webp, 'base64'));
} finally {
  await browser.close();
  server.kill();
  await wait(200);
  rmSync(data, { recursive: true, force: true });
}
