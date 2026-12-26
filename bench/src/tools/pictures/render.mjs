// Draws the pictures the image tasks show: <slug>.html here becomes src/images/<slug>.png.
//   node tools/pictures/render.mjs [slug …]       needs Playwright, and Python with Pillow
// The pictures are kept beside their sources because fonts differ from one computer to the next.
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const asked = process.argv.slice(2);
const slugs = readdirSync(here).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5))
  .filter((s) => !asked.length || asked.includes(s)).sort();

// 128 colours, no dither: small files, and the same bytes every time. Rare colours (a lit lamp) must survive.
const SHRINK = `
import io, sys
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')
im.quantize(128, method=Image.Quantize.MAXCOVERAGE, kmeans=1, dither=Image.Dither.NONE).save(sys.argv[1], optimize=True)
`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1000 }, deviceScaleFactor: 1 });
for (const slug of slugs) {
  await page.goto(pathToFileURL(join(here, `${slug}.html`)).href);
  const png = await page.locator('body').screenshot();
  const out = join(here, '..', '..', 'src', 'images', `${slug}.png`);
  execFileSync('python3', ['-c', SHRINK, out], { input: png });
  console.log(`${slug}.png  ${(statSync(out).size / 1024).toFixed(1)} KB`);
}
await browser.close();
