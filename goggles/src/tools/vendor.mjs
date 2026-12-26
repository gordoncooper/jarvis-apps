// tools/vendor.mjs: fetches the files that aren't ours from npm and puts them into src/, unchanged.
//
//   node goggles/src/tools/vendor.mjs
//
// It writes nothing unless every file is the very one named here. For a newer version change its number and run it: it
// says which files are new, and their sums.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';

const ZXING = 'zxing-wasm@3.1.9', QR = 'qrcode-generator@2.0.4', RIGHTEOUS = '@fontsource/righteous@5.3.1', FIGTREE = '@fontsource-variable/figtree@5.3.1';
// [file in src/, its sha256, what it is made of: [package, file in it], or words of our own]
const FILES = [
  ['vendor/zxing-wasm/LICENSE', 'fb506e4ade12d7a9efa67c9d76a9a28c8e15d347ca49a69e48e29b40b34ad2ab', [ZXING, 'LICENSE']],
  ['vendor/zxing-wasm/reader/index.js', 'c22e2ef77f107112c4859cd08eeaa00a8df755dbc5c18ce09822372dd6a5f103', [ZXING, 'dist/es/reader/index.js']],
  ['vendor/zxing-wasm/share.js', '3fda73084acfcc32c2c8f70553744b9445735f5187b60332ea256a462a148824', [ZXING, 'dist/es/share.js']],
  ['vendor/zxing-wasm/zxing_reader.wasm', '98354cd653ca45dd875673c34ab4b0e995672f3eda758d6ab79a1ed8b77811f1', [ZXING, 'dist/reader/zxing_reader.wasm']],
  ['vendor/qrcode-generator/qrcode.mjs', 'ea91d7118a5395289170da848b7c6758b996163bfbccf312591ab65a4911b7c0', [QR, 'dist/qrcode.mjs']],
  ['ui/fonts/righteous-400.woff2', '17055c538efddf7a754a98bb7db3d15405316dfb4645c287421ed3e7f8769144', [RIGHTEOUS, 'files/righteous-latin-400-normal.woff2']],
  ['ui/fonts/figtree.woff2', '4ba7d3d096695818fe0686be4f1e82c6b05134e18a22260336130335027462dd', [FIGTREE, 'files/figtree-latin-wght-normal.woff2']],
  ['ui/fonts/OFL.txt', '6d8795fa69a4639c13a34a5843993e258960c294ecba42cf878d9b7ca7fac027', 'Righteous\n', [RIGHTEOUS, 'LICENSE'], '\nFigtree\n', [FIGTREE, 'LICENSE']],
];

const packages = new Map();
/** A package's files, by name. */
async function unpacked(spec) {
  const [, name, version] = /^(.+)@(.+)$/.exec(spec), url = `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${version}.tgz`, r = await fetch(url);
  if (!r.ok) throw new Error(`${url} answers ${r.status}`);
  const tar = gunzipSync(Buffer.from(await r.arrayBuffer())), files = new Map(), text = (a, b) => tar.toString('utf8', a, b).replace(/\0.*$/s, '');
  // a tar is a row of 512-byte blocks: one for a file's name and size, then the file
  for (let at = 0; tar[at]; ) {
    const size = parseInt(text(at + 124, at + 136), 8), long = text(at + 345, at + 500);
    files.set(`${long && `${long}/`}${text(at, at + 100)}`.replace(/^[^/]+\//, ''), tar.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
for (const spec of [ZXING, QR, RIGHTEOUS, FIGTREE]) packages.set(spec, await unpacked(spec));

const made = FILES.map(([to, sum, ...parts]) => {
  const bytes = Buffer.concat(parts.map((p) => {
    if (typeof p === 'string') return Buffer.from(p);
    const file = packages.get(p[0]).get(p[1]);
    if (!file) throw new Error(`${p[0]} has no ${p[1]}`);
    return file;
  }));
  return { to, sum, bytes, is: createHash('sha256').update(bytes).digest('hex') };
}), other = made.filter((f) => f.is !== f.sum);
if (other.length) {
  console.error(`Nothing written. Not the files named here:\n${other.map((f) => `  ${f.to} is ${f.is}`).join('\n')}`);
  process.exit(1);
}
for (const { to, bytes } of made) fs.writeFileSync(new URL(`../src/${to}`, import.meta.url), bytes);
console.log(`${made.length} files, as named`);
