// test/proof.mjs: the page in headless Chrome with the film as its camera. Measures how far each lamp is from where it
// should be, in the camera's pixels, twice: by the place the page worked out, and by the pixels it drew. Fails past LIMITS.
//
//   npm i --no-save playwright && node test/film.mjs film.y4m && node test/proof.mjs film.y4m [folder for screenshots]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BASE } from '../src/gfx/shape.js';
import { serve } from './serve.mjs';
import { COUNT, H, HOST, PLAN, STAMP, truth, W } from './film.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [film, shots] = process.argv.slice(2), site = await serve(Number(HOST.split(':')[1]));
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.resolve(film)}`, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 693 }, deviceScaleFactor: 1 })).newPage(), wrong = [];
page.on('pageerror', (e) => wrong.push(e.message));
page.on('console', (m) => m.type() === 'error' && wrong.push(m.text()));
await page.addInitScript(({ stamp, want }) => {
  window.pictures = {};
  const seen = (window.seen = new Map()), slow = +new URLSearchParams(location.search).get('every') || 1;
  let fb = null, card = 0;
  window.gogglesProbe = ({ gl, eye, watcher, shown, fit, view, paint, track, took }) => {
    if (!fb) {
      fb = gl.createFramebuffer();
      // the graphics card's share of the time, which here is this machine's processor: taking the picture in and reading from it
      for (const k of ['take', 'look', 'start', 'done']) { const f = eye[k]; eye[k] = (...a) => { const t = performance.now(); try { return f.apply(eye, a); } finally { card += performance.now() - t; } }; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, eye.pic, 0);
    const row = new Uint8Array(stamp * 16 * 4);
    gl.readPixels(0, stamp >> 1, stamp * 16, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    let i = 0;
    for (let b = 0; b < 16; b++) if (row[(b * stamp + (stamp >> 1)) * 4] > 127) i |= 1 << b;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = { i, track, took, card, read: watcher.readMs, codes: shown.map((s) => ({ name: s.node.name, x: s.c.x, y: s.c.y, size: s.c.size, up: s.c.up, state: s.c.state, alpha: s.c.alpha, H: s.c.H, px: s.px / fit.scale })) };
    // what was drawn: the picture with the front lamp and without; the foot's lower edge is where they start to differ
    const s = shown[shown.length - 1];
    if (s && s.look.alpha === 1 && i % slow === 0) {
      const n = Math.ceil(s.px * 2.2), grab = () => { const p = new Uint8Array(4 * n * n); gl.readPixels(Math.round(s.at[0]) - (n >> 1), view[1] - Math.round(s.at[1]) - (n >> 1), n, n, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
      const w = grab(); paint(shown.slice(0, -1)); const o = grab(); paint();
      // the middle of the foot, from its two sides, in the rows below the code's middle where no light from the glass falls,
      // as places on the screen
      const x0 = Math.round(s.at[0]) - (n >> 1), y0 = view[1] - Math.round(s.at[1]) - (n >> 1), mids = [];
      for (let y = Math.round(n * 0.36); y < n * 0.46; y++) {
        let a = -1, b = -1;
        for (let x = 0; x < n; x++) { const e = (y * n + x) * 4; if (Math.abs(w[e] - o[e]) + Math.abs(w[e + 1] - o[e + 1]) + Math.abs(w[e + 2] - o[e + 2]) > 40) { if (a < 0) a = x; b = x; } }
        if (a > 0 && b < n - 1) mids.push([(a + b + 1) / 2 + x0, view[1] - (y + y0) - 0.5]);
      }
      // and its lower edge, straight below the middle of the code
      let low = 0;
      for (const x = n >> 1; low < n; low++) { const e = (low * n + x) * 4; if (Math.abs(w[e] - o[e]) + Math.abs(w[e + 1] - o[e + 1]) + Math.abs(w[e + 2] - o[e + 2]) > 40) break; }
      out.drawn = mids.length > 4 ? { name: s.node.name, view, mids, low: view[1] - (low + y0), px: s.px } : null;
    }
    // a picture of the page taken from outside comes a moment late, which in a film with cuts is another shot
    const w = want.find((v) => i >= v && i < v + 5);
    if (w && !window.pictures[w]) { paint(); window.pictures[w] = gl.canvas.toDataURL('image/png'); }
    card = 0;
    if (!seen.has(i)) seen.set(i, []);
    seen.get(i).push(out);
  };
}, { stamp: STAMP, want: shots ? PLAN.map((s) => s.first + Math.round(s.count * (s.hand ? 0.55 : 0.8))) : [] });
await page.goto(`http://${HOST}/`);
const t0 = Date.now();
for (let last = 0; ;) {
  await page.waitForTimeout(150);
  const n = await page.evaluate(() => window.seen.size);
  if (n >= last + 50) { last = n; console.error(`${n} of ${COUNT}, ${Math.round((Date.now() - t0) / 1000)} s`); }
  if (n >= COUNT * 0.98 || Date.now() - t0 > 420_000) break;
}
const seen = new Map(await page.evaluate(() => [...window.seen]));
for (const [i, url] of Object.entries(await page.evaluate(() => window.pictures))) fs.writeFileSync(path.join(shots, `${PLAN.find((s) => i < s.first + s.count).what.replace(/[^a-z0-9.]+/gi, '-')}.png`), Buffer.from(url.split(',')[1], 'base64'));
if (process.env.KEEP) fs.writeFileSync(process.env.KEEP, JSON.stringify([...seen]));
await browser.close(); site.close();

const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; }, f = (v, d = 2) => (Number.isNaN(v) ? '–' : v.toFixed(d));
console.log(`${seen.size} of ${COUNT} pictures looked at\n`);
console.log('| Shot | In view | Locked | Middle, px: median | 95% | worst | Top of the lamp: 95% | worst |\n| --- | --- | --- | --- | --- | --- | --- | --- |');
const all = { mid: [], top: [], inView: 0, locked: 0, held: [] };
for (const s of PLAN) {
  const mid = [], top = [];
  let inView = 0, locked = 0, wrongOne = 0;
  // the first third of a second after a cut is the reader's: it has to find them again
  for (let i = s.first + 10; i < s.first + s.count; i++) {
    const looks = seen.get(i);
    if (!looks) continue;
    const T = truth(i), covered = s.hand && (i - s.first) / 30 >= s.hand[0] && (i - s.first) / 30 < s.hand[1] + 0.35;
    for (const o of looks) for (const t of T) {
      if (!covered && t.corners.every(([x, y]) => x > 12 && y > 12 && x < W - 12 && y < H - 12)) { inView++; if (o.codes.some((c) => c.name === t.name && c.state === 'locked')) locked++; }
      const c = o.codes.find((k) => k.name === t.name);
      if (!c) continue;
      if (c.state !== 'locked') { if (c.alpha > 0.3) all.held.push(Math.hypot(c.x - t.x, c.y - t.y) / t.size); continue; }
      const e = Math.hypot(c.x - t.x, c.y - t.y), h = 4;
      if (e > t.size / 2) wrongOne++;
      mid.push(e); top.push(Math.hypot(c.x + c.up[0] * c.size * h - t.x - t.up[0] * t.size * h, c.y + c.up[1] * c.size * h - t.y - t.up[1] * t.size * h));
    }
  }
  all.mid.push(...mid); all.top.push(...top); all.inView += inView; all.locked += locked;
  console.log(`| ${s.what} | ${inView} | ${f((100 * locked) / inView, 1)}% | ${f(q(mid, 0.5))} | ${f(q(mid, 0.95))} | ${f(q(mid, 1))} | ${f(q(top, 0.95))} | ${f(q(top, 1))} |${wrongOne ? ` ${wrongOne} on another code` : ''}`);
}
console.log(`| **All** | | | ${f(q(all.mid, 0.5))} | ${f(q(all.mid, 0.95))} | ${f(q(all.mid, 1))} | ${f(q(all.top, 0.95))} | ${f(q(all.top, 1))} |`);
const flat = [...seen.values()].flat(), side = [], down = [];
// a lamp's own axis and foot, where the film says they are on a screen this size: nothing here comes from the page but the pixels
for (const [i, looks] of seen) for (const { drawn: d } of looks) {
  if (!d) continue;
  const t = truth(i).find((v) => v.name === d.name), scale = Math.max(d.view[0] / W, d.view[1] / H), x = (v) => (v - (d.view[0] - W * scale) / 2) / scale, y = (v) => (v - (d.view[1] - H * scale) / 2) / scale;
  if (looks.some((o) => o.codes.some((c) => c.name === d.name && c.state !== 'locked'))) continue;
  const off = d.mids.map(([a, b]) => x(a) - t.x - (t.up[0] / t.up[1]) * (y(b) - t.y)).sort((a, b) => a - b);
  side.push(Math.abs(off[off.length >> 1]));
  down.push(y(d.low) - t.y + (BASE.lo * d.px) / scale);
}
console.log(`\nDrawn, from the pixels, against the film: to the side median ${f(q(side, 0.5))} px, 95% ${f(q(side, 0.95))} px, ${side.length} pictures; its foot, median ${f(q(down, 0.5))} px too low`);
console.log(`A lamp whose code isn't seen, against where that is: median ${f(q(all.held, 0.5))} code widths, 95% ${f(q(all.held, 0.95))}, worst ${f(q(all.held, 1))}, ${all.held.length} pictures`);
const ms = (k) => { const a = flat.slice(5).map(k); return `median ${f(q(a, 0.5), 1)} ms, 95% ${f(q(a, 0.95), 1)} ms`; };
console.log(`Following the codes, the page's own work: ${ms((o) => o.track - o.card)}`);
console.log(`Taking the picture in and reading from it, on ${process.env.GPU || 'a processor playing graphics card'}: ${ms((o) => o.card)}`);
console.log(`The whole frame, lamps drawn: ${ms((o) => o.took)}. The reader, off to the side: ${ms((o) => o.read)}`);
if (wrong.length) { console.log('\nErrors on the page:\n' + [...new Set(wrong)].join('\n')); process.exitCode = 1; }
const LIMITS = { 'locked, %': [(100 * all.locked) / all.inView, 95, 100], 'middle, 95%, px': [q(all.mid, 0.95), 0, 0.3], 'top, 95%, px': [q(all.top, 0.95), 0, 3], 'drawn, 95%, px': [q(side, 0.95), 0, 2.5], 'foot, median, px': [q(down, 0.5), -1.5, 1.5] };
for (const [what, [v, least, most]] of Object.entries(LIMITS)) if (!(v >= least && v <= most)) { console.log(`\nTOO FAR: ${what} is ${f(v)}, not ${least} to ${most}`); process.exitCode = 1; }
