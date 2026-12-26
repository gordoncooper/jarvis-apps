// Copies what the page needs from npm, at the versions package.json names, into the source that
// ships: the pod can't fetch. Nothing is changed on the way, so the bytes can be compared.
//   npm ci && bun tools/vendor.ts            copy, after raising a version in package.json
//   npm ci && bun tools/vendor.ts --check    write nothing; fail where the two differ

import { join } from "node:path";

const town = join(import.meta.dir, "..");
const font = (name: string, ...cuts: string[]): [string, string][] => [
  ...cuts.map((cut): [string, string] => [`@fontsource/${name}/files/${name}-latin-${cut}.woff2`, `fonts/${name}-latin-${cut}.woff2`]),
  [`@fontsource/${name}/LICENSE`, `fonts/${name}.OFL.txt`],
];
const FILES: [from: string, to: string][] = [
  ...["build/three.module.js", "build/three.core.js", "LICENSE"].map((file): [string, string] => [`three/${file}`, `vendor/three/${file.replace("build/", "")}`]),
  ...font("bevan", "400-normal"), ...font("league-gothic", "400-normal"), ...font("vollkorn", "400-normal", "400-italic", "700-normal"),
];

let off = 0;
for (const [from, to] of FILES) {
  const [theirs, ours] = [Bun.file(join(town, "node_modules", from)), Bun.file(join(town, "src/web", to))];
  if (await ours.exists() && Buffer.from(await theirs.bytes()).equals(Buffer.from(await ours.bytes()))) continue;
  off++;
  if (process.argv.includes("--check")) console.error(`${to} isn't npm's ${from}`); else { await Bun.write(ours, theirs); console.log(`${to} from ${from}`); }
}
console.log(off ? `${off} of ${FILES.length} differed` : `all ${FILES.length} are npm's, byte for byte`);
if (off && process.argv.includes("--check")) process.exit(1);
