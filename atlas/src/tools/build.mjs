// tools/build.mjs: src/ → what ships. Needs esbuild, gltfpack and three in node_modules (npm ci).
//
//   node tools/build.mjs              dist/app.tar.gz and dist/models.tar.gz; pack-jarvis-app.sh splits them
//   node tools/build.mjs --app-only   dist/app.tar.gz
//   node tools/build.mjs --artifact   pub/, the sample cluster as one page for a host that serves no .glb:
//                                     its models are base64 in JSON
//
// Models are meshopt-compressed with gltfpack (lossless geometry; node names and materials kept, so the
// manifests still bind).
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'src'), mods = path.join(root, 'node_modules');
const artifact = process.argv.includes('--artifact'), appOnly = process.argv.includes('--app-only');
const common = { bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true, legalComments: 'none', metafile: true, nodePaths: [mods], logLevel: 'warning', chunkNames: 'chunks/[name]-[hash]' };

/** The drop-in models: manifest + compressed model, or its base64 copies for a host that serves no .glb. */
function models(to, { glb, b64 }) {
  const gltfpack = path.join(mods, '.bin', 'gltfpack');
  const catalog = [];
  for (const id of fs.readdirSync(path.join(src, 'drop-ins')).sort()) {
    const from = path.join(src, 'drop-ins', id);
    if (!fs.statSync(from).isDirectory()) continue;
    const dir = path.join(to, 'drop-ins', id), packed = path.join(dir, 'model.glb');
    fs.mkdirSync(dir, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(from, 'manifest.json'), 'utf8'));
    fs.copyFileSync(path.join(from, 'manifest.json'), path.join(dir, 'manifest.json'));
    const ports = manifest.atlas?.ports || Object.keys(manifest.anchors || {}).filter((k) => /^(eth\d+|sfp\d+|port_\d+)$/.test(k));
    catalog.push({
      id: manifest.id || id,
      name: manifest.name || id,
      kind: manifest.atlas?.kind || (/^switch/.test(id) ? 'switch' : 'node'),
      ports,
      ...(manifest.atlas?.maxPortSpeed ? { maxPortSpeed: manifest.atlas.maxPortSpeed } : {}),
    });
    execFileSync(gltfpack, ['-i', path.join(from, 'model.glb'), '-o', packed, '-cc', '-kn', '-km', '-ke', '-noq'], { stdio: 'pipe' });
    if (b64) {
      const toB64 = (b) => JSON.stringify({ format: 'glb', encoding: 'base64', bytes: b.length, data: b.toString('base64') });
      fs.writeFileSync(path.join(dir, 'model.glb.b64.json'), toB64(fs.readFileSync(packed)));
      // where the WebAssembly decoder is blocked, assets.js falls back to the uncompressed model
      fs.writeFileSync(path.join(dir, 'model.raw.glb.b64.json'), toB64(fs.readFileSync(path.join(from, 'model.glb'))));
    }
    if (!glb) fs.rmSync(packed);
  }
  fs.writeFileSync(path.join(to, 'drop-ins', 'catalog.json'), JSON.stringify({ schema: 'dropin-catalog/1', models: catalog }, null, 2) + '\n');
}

/** The standalone page: index.html with the import map swapped for module preloads. */
async function app(out) {
  const r = await build({ ...common, entryPoints: [path.join(src, 'standalone.js')], outdir: out });
  await build({ entryPoints: [path.join(src, 'shell', 'atlas.css')], outfile: path.join(out, 'atlas.css'), bundle: true, loader: { '.woff2': 'file', '.avif': 'dataurl' }, assetNames: 'fonts/[name]', minify: true, logLevel: 'warning' });
  const boot = Object.entries(r.metafile.outputs).find(([f]) => f.endsWith('/standalone.js'))[1];
  const pre = boot.imports.filter((i) => i.kind === 'import-statement').map((i) => `<link rel="modulepreload" href="${path.relative(out, path.join(root, i.path))}">`).join('\n');
  const html = fs.readFileSync(path.join(src, 'index.html'), 'utf8')
    .replace(/<!--importmap-->[\s\S]*?<!--\/importmap-->\n?/, pre + '\n')
    .replace('href="shell/atlas.css"', 'href="atlas.css"');
  fs.writeFileSync(path.join(out, 'index.html'), html);
  fs.copyFileSync(path.join(src, 'icon.svg'), path.join(out, 'icon.svg'));
  return r;
}

const out = path.join(root, artifact ? 'pub' : 'dist');
fs.rmSync(out, { recursive: true, force: true });
let page;
if (artifact) {
  page = await app(out);
  models(out, { glb: false, b64: true });
} else {
  const web = path.join(out, 'web'), mod = path.join(out, 'mod');
  page = await app(web);
  // In a cluster Atlas reads the live feed; ?source=sample still shows the sample.
  const idx = path.join(web, 'index.html');
  fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replace('<div id="atlas"></div>', '<div id="atlas" data-default-source="/api"></div>'));
  const packed = { 'app.tar.gz': web };
  if (!appOnly) { models(mod, { glb: true, b64: false }); packed['models.tar.gz'] = path.join(mod, 'drop-ins'); }
  for (const [name, from] of Object.entries(packed)) {
    execFileSync('tar', ['-czf', path.join(out, name), '-C', from, '.']);
    console.log(`dist/${name}`.padEnd(48), (fs.statSync(path.join(out, name)).size / 1024).toFixed(1) + ' KB');
  }
}
for (const [f, o] of Object.entries(page.metafile.outputs)) console.log(path.relative(root, f).padEnd(48), (o.bytes / 1024).toFixed(1) + ' KB');
