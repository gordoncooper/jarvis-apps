// test/reach.mjs: how often a code is read, by distance and angle, at the size /tags prints it, through the widest lens a
// main camera has. ui/codes.js takes the print size from this.   node goggles/src/test/reach.mjs
import fs from 'node:fs';
import { readCodes } from '../src/track/reader.js';
import { codeOf, codeText, squareFor } from '../src/ui/codes.js';
import { prepareZXingModule } from '../src/vendor/zxing-wasm/reader/index.js';
import { draw, lookAt, luma, room } from './scene.mjs';

const wasm = fs.readFileSync(new URL('../src/vendor/zxing-wasm/zxing_reader.wasm', import.meta.url));
prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) } });
const W = 560, H = 640, TRIES = 8, FAR = [0.6, 1, 1.5, 2, 2.3], mm = Math.ceil(squareFor() * 10) / 10, size = (codeOf(codeText('node1', 'goggles.apps.home.lan')).n * mm) / 1000;
const surfaces = room(['node1'], { size }).filter((s) => s.kind === 'tag' || s.ss === 2);
console.log(`${mm} mm a square\n\n| From the side, from above | ${FAR.map((d) => `${d} m`).join(' | ')} |\n| --- |${' --- |'.repeat(FAR.length)}`);
for (const [yaw, pitch] of [[0, 5], [30, 10], [45, 8], [-45, 20], [60, 5], [0, 45], [10, 50], [0, 60]]) {
  const row = FAR.map(async (dist) => {
    let ok = 0;
    for (let i = 0; i < TRIES; i++) {
      const cam = lookAt([0, 0, 0], { dist, yaw: yaw + i - 4, pitch, roll: i * 2 - 8, f: 0.69 * 1920, off: [((i % 3) - 1) * 0.05, 0] });
      if ((await readCodes(luma(draw(surfaces, [cam], { W, H, noise: 0.016, blur: 0.9, seed: i + 1 })), W, H)).length) ok++;
    }
    return `${Math.round((100 * ok) / TRIES)}%`;
  });
  console.log(`| ${yaw}°, ${pitch}° | ${(await Promise.all(row)).join(' | ')} |`);
}
