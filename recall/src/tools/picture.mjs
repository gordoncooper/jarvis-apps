// Takes recall/picture.webp, the one picture of it, for the README and the Library: node recall/src/tools/picture.mjs
// It's the page with its sample library, so nothing in it is anyone's. Needs Playwright.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url)), TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const files = createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try { res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html" }).end(readFileSync(join(here, "../src", path.endsWith("/") ? `${path}index.html` : path))); } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((done) => files.once("listening", done));
const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 })).newPage();
await page.goto(`http://127.0.0.1:${files.address().port}/public/?source=sample`);
await page.locator("#q").fill("boiler pressure");
await page.locator("#list li mark").first().waitFor();
await page.evaluate(() => { document.activeElement.blur(); return document.fonts.ready; });
await page.waitForTimeout(1000);
// The browser saves PNG; a canvas in it makes the WebP.
const png = (await page.screenshot()).toString("base64"), blank = await browser.newPage();
const webp = await blank.evaluate(async (png) => {
  const image = new Image();
  image.src = `data:image/png;base64,${png}`;
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
  canvas.getContext("2d").drawImage(image, 0, 0);
  return canvas.toDataURL("image/webp", 0.85).split(",")[1];
}, png);
// The app's folder is the one with app.yaml.
let app = here;
while (!existsSync(join(app, "app.yaml"))) app = dirname(app);
writeFileSync(join(app, "picture.webp"), Buffer.from(webp, "base64"));
await browser.close();
files.close();
