// track/finder.worker.js: the reader, off the page's own thread. In { grey, w, h, at, known }; out { list, at, ms }.
import { prepareZXingModule } from '../vendor/zxing-wasm/reader/index.js';
import { readCodes } from './reader.js';

// left alone, zxing-wasm fetches its module from a CDN
prepareZXingModule({ overrides: { locateFile: () => new URL('../vendor/zxing-wasm/zxing_reader.wasm', import.meta.url).href }, fireImmediately: true }).then(() => self.postMessage({ ready: true }), (e) => self.postMessage({ error: String(e) }));

let turn = 0;
self.onmessage = async ({ data: { grey, w, h, at, known } }) => {
  const t = performance.now();
  try { self.postMessage({ list: await readCodes(grey, w, h, known, turn++), at, ms: performance.now() - t }); } catch (e) { self.postMessage({ list: [], at, error: String(e) }); }
};
