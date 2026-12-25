// test/serve.mjs: serves src/ as nginx does in the cluster, with a stand-in for cluster-read behind /api/.
//
//   node goggles/test/serve.mjs [port]     then open http://localhost:8000/?source=sample
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { sampleItems, sampleStats } from '../src/data/sample.js';

const web = path.resolve(import.meta.dirname, '..', 'src');
const TYPE = { html: 'text/html; charset=utf-8', js: 'application/javascript', mjs: 'application/javascript', css: 'text/css', svg: 'image/svg+xml', wasm: 'application/wasm', woff2: 'font/woff2' };

/** `api(name)` answers /api/<name>: an object, or a status. */
export function serve(port = 0, { api = null } = {}) {
  const start = Date.now() / 1000, t = () => Date.now() / 1000 - start;
  const stand = api || ((name) => ({ stats: () => sampleStats(t(), start), 'stats/history': () => ({ intervalSeconds: 15, samples: Array.from({ length: 20 }, (_, i) => sampleStats(t() - 300 + i * 15, start)) }), cluster: () => ({ items: sampleItems() }) })[name]?.() ?? 404);
  const answer = (q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (p.startsWith('/api/')) {
      const a = stand(p.slice(5));
      r.writeHead(typeof a === 'number' ? a : 200, { 'content-type': 'application/json' });
      return r.end(typeof a === 'number' ? '{}' : JSON.stringify(a));
    }
    let f = path.join(web, p);
    if (!f.startsWith(web) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(web, 'index.html');
    r.writeHead(200, { 'content-type': TYPE[path.extname(f).slice(1)] || 'application/octet-stream', 'content-security-policy': CSP });
    fs.createReadStream(f).pipe(r);
  };
  const s = http.createServer(answer);
  return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok({ url: `http://localhost:${s.address().port}`, close: () => s.close() })));
}
// the same line as in deploy/goggles.yaml
export const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

if (process.argv[1] === import.meta.filename) console.log(`${(await serve(Number(process.argv[2]) || 8000)).url}/?source=sample`);
