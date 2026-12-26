// Follows someone to every outdoor spot in turn and takes a picture at each, to see that no tree,
// roof or sign stands in front of them. Run it after moving a tree or a house, and look.
//   node test/spots.mjs <folder> [place ...]      a minute for ten spots; needs Bun, and Playwright

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const town = join(dirname(fileURLToPath(import.meta.url)), "..");
const [shots, ...only] = process.argv.slice(2);
if (!shots) throw new Error("where should the pictures go?");
mkdirSync(shots, { recursive: true });

const bun = (...args) => { const got = spawnSync("bun", args, { cwd: town, encoding: "utf8" }); if (got.status) throw new Error(got.stderr); return got.stdout; };
const www = mkdtempSync(join(tmpdir(), "town-"));
bun("src/build.ts", www);
const spots = JSON.parse(bun("-e", 'import { PLACES, SPOTS, spotAt } from "./src/town/map.ts"; console.log(JSON.stringify(PLACES.flatMap((p) => SPOTS[p.id].filter((s) => !s.inside).map((s, i) => ({ ...spotAt(p, s), pose: s.pose, place: p.id, i })))))'))
  .filter((s) => !only.length || only.includes(s.place));

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer((request, reply) => {
  const path = new URL(request.url, "http://x").pathname;
  try { const body = readFileSync(join(www, path === "/" ? "index.html" : path)); reply.writeHead(200, { "content-type": types[extname(path) || ".html"] }).end(body); } catch { reply.writeHead(404).end(); }
}).listen(0);
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/?source=sample&seed=3&days=5&t=12:00&quiet`);
  await page.waitForFunction(() => window.town?.state.heard && window.town.scene.ready(), null, { timeout: 120_000 });
  await page.addStyleTag({ content: ".slips, .folded { display: none }" });
  await page.evaluate(() => window.town.choose("zdenka"));
  for (const spot of spots) {
    // Stood there by hand, whatever the town says she's doing.
    await page.evaluate((s) => {
      const { people } = window.town.state;
      const seen = { ...people.zdenka, ...s, inside: false, go: null, kind: "rest", label: s.place };
      Object.defineProperty(people, "zdenka", { configurable: true, enumerable: true, get: () => seen, set: () => {} });
      let now = performance.now();
      for (let i = 0; i < 40; i++) window.town.step((now += 100));
    }, spot);
    await page.screenshot({ path: join(shots, `${spot.place}-${spot.i}.png`), clip: { x: 150, y: 120, width: 400, height: 420 } });
  }
  console.log(`${spots.length} spots in ${shots}`);
} finally {
  await browser.close();
  server.close();
  rmSync(www, { recursive: true, force: true });
}
