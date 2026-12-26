// test/sweep.mjs: a hand that sweeps along a row of small boxes and stops, seen in 9, 15 or 30 pictures a second. Fails if
// a lamp stands on another machine's code. The boxes look alike and the wall is plain: the hardest shelf there is.
//
//   node goggles/test/sweep.mjs [how many of each]     about ten seconds a sweep; eight of each unless told
import fs from 'node:fs';
import { readCodes } from '../src/track/reader.js';
import { prepareZXingModule } from '../src/vendor/zxing-wasm/reader/index.js';
import { createEye } from './eye.mjs';
import { draw, lookAt, luma, project, rng, room } from './scene.mjs';

const wasm = fs.readFileSync(new URL('../src/vendor/zxing-wasm/zxing_reader.wasm', import.meta.url));
prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) } });
const W = 720, H = 640, F = 960, SIZE = 0.09, REST = 0.45, each = Number(process.argv[2]) || 8;
const plain = (surf) => { surf[0].at = () => [0.36, 0.35, 0.33]; return surf.filter((s) => !(s.kind === 'plate' && s.w === 0.25)); };

/** One sweep: two boxes on at 1 to 1.5 m/s on average, after a moment's rest. Returns each picture's lamps on a wrong machine. */
async function sweep(fps, seed) {
  const r = rng(seed), gap = 0.13 + 0.07 * r(), long = 2 * gap, takes = (1.4 * long) / (1 + 0.5 * r()), way = r() < 0.5 ? -1 : 1, dist = 0.85 + 0.4 * r(), start = -way * gap + (r() - 0.5) * gap, yaw = (r() - 0.5) * 24, pitch = 4 + 10 * r(), phase = r();
  const surf = plain(room(['node1', 'node2', 'node3', 'node4', 'node5', 'node6'], { size: SIZE, gap })), tags = surf.filter((s) => s.kind === 'tag'), eye = createEye(), late = Math.max(1, Math.round(fps * 0.12)), wrong = [];
  const cam = (t) => { const u = Math.min(1, Math.max(0, (t - REST) / takes)); return lookAt([start + way * long * u ** 3 * (10 - 15 * u + 6 * u * u), 0, 0], { dist, yaw, pitch, f: F, off: [0.002 * Math.sin(t * 9), 0.002 * Math.sin(t * 7)] }); };
  eye.tracker.know(tags.map((t) => ({ text: t.text, n: t.n, dark: t.bits })));
  for (let i = 0, reading = null; (i + phase) / fps < REST + takes + 0.8; i++) {
    const t = (i + phase) / fps, l = luma(draw(surf, [0.1, 0.3, 0.5, 0.7, 0.9].map((k) => cam(t + k / 100)), { W, H, seed: i + 1, noise: 0.016 })), lamps = eye.see(l, W, H, 1 / fps), c = cam(t + 0.005);
    if (reading && i >= reading.due) { eye.tracker.found(reading.list, reading.at); reading = null; }
    reading ||= { due: i + late, at: eye.tracker.frame, list: await readCodes(l, W, H) };
    const off = (lamp, tag) => { const [x, y] = project(c, W, H, tag.c); return Math.hypot(x - lamp.x, y - lamp.y); };
    for (const o of lamps) { const on = tags.reduce((a, b) => (off(o, b) < off(o, a) ? b : a)); if (on.text !== o.key && o.alpha > 0.3) wrong.push(`${o.key.split('=')[1]} on ${on.name}, ${o.state}, ${Math.round(o.alpha * 100)}% lit`); }
  }
  return wrong;
}

let bad = 0;
for (const fps of [9, 15, 30]) for (let k = 0; k < each; k++) {
  const wrong = await sweep(fps, fps * 1000 + k);
  if (wrong.length) { bad++; console.log(`${fps} pictures a second, sweep ${k + 1}: ${[...new Set(wrong)].join('; ')}`); }
}
console.log(`${3 * each} sweeps, a lamp on another machine in ${bad}`);
process.exitCode = bad ? 1 : 0;
