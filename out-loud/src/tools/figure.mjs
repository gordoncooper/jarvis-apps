// Draws the figure in each state for the README (picture.webp), and times it: node tools/figure.mjs [WIDTHxHEIGHT]
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { home, launch, sleep } from '../test/e2e/harness.mjs';

const STATES = ['asleep', 'ready', 'hearing', 'thinking', 'speaking', 'trouble'];
const [width, height] = (process.argv[2] ?? '800x1280').split('x').map(Number), out = new URL('../../picture.webp', import.meta.url).pathname;
const h = await home({ needs: [], port: 8700 }), browser = await launch();
// The page's own figure, moved by hand: each call is `seconds` of a state, with a voice in it, and draws the last frame.
const setup = async ({ w, h, scale = 1, fine = 1 }) => {
  const { createFigure } = await import('/figure.js'), canvas = document.createElement('canvas');
  document.body.replaceChildren(canvas); canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%'; canvas.width = w * scale; canvas.height = h * scale;
  const figure = createFigure(canvas); figure.resize(canvas.width, canvas.height);
  const gl = canvas.getContext('webgl2'), pixel = new Uint8Array(4), syllables = t => (0.25 + 0.75 * Math.max(0, Math.sin(t * 27 + 2 * Math.sin(t * 3)))) * (0.7 + 0.3 * Math.sin(t * 7));
  let t = 0;
  const frame = (state, dt, draw) => { t += dt; figure.frame(t, dt, { state, user: state === 'hearing' ? syllables(t) : 0, voice: state === 'speaking' ? syllables(t) : 0, draw, scale: fine }); };
  window.move = (state, seconds) => { for (let i = seconds * 30; i > 0; i--) frame(state, 1 / 30, i <= 1); };
  window.cost = state => {
    window.move(state, 2);
    const all = [], own = [];
    for (let i = 0; i < 12; i++) { const a = performance.now(); frame(state, 1 / 60, true); const b = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); own.push(b - a); all.push(performance.now() - a); }
    const at = (list, part) => +list.sort((a, b) => a - b)[Math.floor(list.length * part)].toFixed(1);
    return { frame: at(all, 0.5), worst: at(all, 0.95), script: at(own, 0.5) };
  };
};
try {
  const context = await browser.newContext({ viewport: { width: 520, height: 700 } }), page = await context.newPage(), files = [];
  await page.goto(h.url); await sleep(500); await page.evaluate(setup, { w: 520, h: 700, fine: 2 });
  // Thinking, at its tightest.
  for (const state of STATES) { await page.evaluate(([state, seconds]) => move(state, seconds), [state, state === 'thinking' ? 6.6 : 4.1]); const file = `/tmp/figure-${state}.png`; await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 520, height: 600 } }); files.push(file); }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap(file => ['-i', file]), '-filter_complex', 'xstack=inputs=6:layout=0_0|w0_0|w0+w1_0|0_h0|w0_h0|w0+w1_h0', '-c:v', 'libwebp', '-quality', '86', out]); files.forEach(file => rmSync(file));
  const large = await (await browser.newContext({ viewport: { width, height } })).newPage(); await large.goto(h.url); await sleep(500); await large.evaluate(setup, { w: width, h: height });
  console.log(`${width}x${height}, drawn without a graphics card`); for (const state of STATES) console.log(state.padEnd(9), JSON.stringify(await large.evaluate(state => cost(state), state)));
  const slow = await large.context().newCDPSession(large); await slow.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  console.log('the page\'s script at a sixth of the speed:', JSON.stringify(Object.fromEntries(await Promise.all(STATES.map(async state => [state, (await large.evaluate(state => cost(state), state)).script])))));
} finally { await browser.close(); h.close(); }
