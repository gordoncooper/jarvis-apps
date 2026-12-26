// Bench on its sample, with a browser beside it, for the scripts that look at the page. Both are gone when `look` is done.
//   BUN names the Bun to run it with. Needs Playwright and its Chromium.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATES = ['', 'close', 'first', 'one', 'running', 'waiting', 'stopped'];
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)('playwright');

/** `look` gets `open(show, size)`, which gives the page in one of those states, drawn and still. */
export async function onSample(look, options = {}) {
  const data = mkdtempSync(join(tmpdir(), 'bench-')), port = 8791;
  const server = spawn(process.env.BUN ?? 'bun', ['src/server.ts'], { cwd: root, env: { ...process.env, BENCH_DATA: data, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
  const browser = await chromium.launch();
  try {
    await new Promise((ok, no) => { server.stdout.once('data', ok); server.once('exit', (code) => no(new Error(`Bench stopped with ${code}`))); });
    await look(async (show, viewport) => {
      const page = await (await browser.newContext({ viewport, reducedMotion: 'reduce', ...options })).newPage();
      await page.goto(`http://127.0.0.1:${port}/?source=sample&show=${show}`);
      await page.waitForSelector('html[data-ready]');
      await page.waitForTimeout(400);
      return page;
    });
  } finally {
    await browser.close();
    server.removeAllListeners('exit');
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
}
