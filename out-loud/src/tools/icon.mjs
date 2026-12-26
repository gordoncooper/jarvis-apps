// Draws src/page/icon.png, which phones want for a Home Screen, from src/icon.svg. Needs playwright (NODE_PATH) and ffmpeg.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright'), at = path => new URL(`../src/${path}`, import.meta.url).pathname;
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 512, height: 512 } });
// A phone rounds the corners itself, so they're filled.
await page.setContent(`<style>body { margin: 0; background: #141d1a } svg { display: block; width: 512px }</style>${readFileSync(at('icon.svg'), 'utf8')}`);
const drawn = await page.screenshot(); await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', '-', '-vf', 'split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=dither=none', '-frames:v', '1', at('page/icon.png')], { input: drawn });
