// The main flow as someone would go through it, in a headless browser, against the real server with stand-ins around it:
//   node browser.mjs [folder for screenshots]        BUN=<path to bun> where it isn't on the PATH
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url)), shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const running = [];
const serve = (...args) => new Promise((done) => {
  const child = spawn(process.env.BUN ?? "bun", [join(here, "serve.ts"), ...args], { stdio: ["ignore", "pipe", "inherit"] });
  running.push(child);
  let out = "";
  child.stdout.on("data", (part) => { out += part; const line = out.split("\n").find((l) => l.startsWith("{") && l.endsWith("}")); if (line) done(JSON.parse(line)); });
});

const browser = await chromium.launch(), errors = [];
let failed = 0;
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, WIDE = { viewport: { width: 1360, height: 860 } };
const open = async (url, options = WIDE) => {
  const page = await (await browser.newContext({ deviceScaleFactor: 2, ...options })).newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`${url}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${url}: ${e}`));
  await page.goto(url);
  return page;
};
const shot = (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });
const step = async (name, run) => { const from = performance.now(); try { await run(); console.log(`ok    ${name} (${Math.round(performance.now() - from)} ms)`); } catch (error) { failed++; console.log(`WRONG ${name}\n      ${String(error.message).split("\n").slice(0, 4).join("\n      ")}`); } };
const sees = (page, text) => page.getByText(text).filter({ visible: true }).first().waitFor({ timeout: 15_000 });
const first = (page) => page.locator("#list li").first();

const empty = await serve("empty"), full = await serve();

const phone = await open(empty.url, PHONE);
await step("the first minute: write one thing, and it's found by the first letters of it", async () => {
  await sees(phone, "Put one thing in");
  await shot(phone, "first-minute");
  await phone.locator("#paste").fill("Spare key\nThe spare key for the boathouse is under the second cleat on the slipway.");
  await phone.getByRole("button", { name: "Keep this note" }).click();
  await phone.locator("#q").waitFor();
  await phone.locator("#q").pressSequentially("boath");
  await first(phone).getByText("second cleat").waitFor();
  if ((await first(phone).locator("mark").first().innerText()) !== "boathouse") throw new Error("the word isn't marked");
});
await step("a repository by its address, searched as soon as it's read", async () => {
  await phone.getByRole("link", { name: "Add" }).click();
  await phone.locator("#paste").fill("https://github.com/example/tidepool");
  await sees(phone, "A public repository");
  await phone.getByRole("button", { name: "Read this repository" }).click();
  await sees(phone, /files|documents/);
  await phone.goto(`${empty.url}/#q=MAX_WAITING_BATCHES`);
  await first(phone).getByText("readingQueue.ts").first().waitFor();
});
await step("files: one that's read, and one that says why it can't be", async () => {
  await phone.goto(`${empty.url}/#add`);
  await phone.locator("#pick").setInputFiles([{ name: "quokka.md", mimeType: "text/markdown", buffer: Buffer.from("# Quokkas\n\nThey smile a great deal.") }, { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nnot really") }]);
  await sees(phone, "It's damaged, and nothing in it can be read.");
  await sees(phone, "You can find it already.");
  await shot(phone, "added");
});

const wide = await open(full.url);
await step("results as you type, the row's reason, and more places in one document", async () => {
  await wide.locator("#q").pressSequentially("boiler pressure", { delay: 30 });
  await first(wide).locator("mark").first().waitFor();
  await wide.waitForTimeout(700);
  await sees(wide, /Both words/);
  await shot(wide, "results");
  await wide.locator(".fold").first().click();
  await wide.locator(".more a").first().waitFor();
});
await step("arrow keys, Enter, and the document opens with the passage lit", async () => {
  await wide.locator("#q").focus();
  await wide.keyboard.press("ArrowDown"); await wide.keyboard.press("ArrowDown"); await wide.keyboard.press("Enter");
  await wide.waitForURL(/#doc=/);
  await wide.locator("#v-doc mark").first().waitFor();
  const { y } = await wide.locator("#v-doc mark").first().boundingBox();
  if (y < 0 || y > 860) throw new Error(`the passage is off the screen, at ${y}`);
  await wide.waitForTimeout(500);
  await shot(wide, "reader");
  await wide.goBack();
  await first(wide).waitFor();
});
await step("by meaning, with none of the words", async () => {
  await wide.goto(`${full.url}/#q=daughter`);
  await wide.locator("#list li.lm", { hasText: "Pip" }).first().waitFor();
});
const night = await open(full.url, { ...PHONE, colorScheme: "dark" });
await step("Ask: the library's own sentence in its place, and nothing the model made up", async () => {
  await night.getByRole("link", { name: "Ask" }).click();
  await night.locator("#a").fill("How many tucks does nylon need?");
  await night.getByRole("button", { name: "Ask" }).click();
  await night.locator(".ans mark", { hasText: "Nylon and polyester are slippery and need five." }).waitFor();
  await sees(night, /comes from/);
  if (await night.getByText("licence").count()) throw new Error("it shows what's in no passage");
  await shot(night, "ask");
  await night.locator("#a").fill("What are the adult subs for the 2026 season?");
  await night.getByRole("button", { name: "Ask" }).click();
  await night.locator(".ans mark", { hasText: "Agreed adult £92, family £150, junior £20, no increase for juniors." }).waitFor();
});
await step("Ask: it isn't in here", async () => {
  await night.locator("#a").fill("What were the adult subs in 2024?");
  await night.getByRole("button", { name: "Ask" }).click();
  await sees(night, "It isn't in here");
  await shot(night, "not-in-here");
});
await step("sources: the switch for other apps, and removing one", async () => {
  await wide.goto(`${full.url}/#sources`);
  await sees(wide, "example/tidepool");
  await shot(wide, "sources");
  const page = wide.locator("#pages li", { hasText: "eye splice" }).first();
  await page.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: /remove|sure|yes/i }).first().click();
  await page.waitFor({ state: "detached" });
});
await step("nothing found says so", async () => { await wide.goto(`${full.url}/#q=zymurgy`); await sees(wide, "Nothing in here about"); await shot(wide, "nothing"); });

// The page alone, as any file server gives it: no API answers.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const files = createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try { const body = readFileSync(join(here, "../src/public", path === "/" ? "index.html" : path)); res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html" }).end(body); } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((done) => files.once("listening", done));
const sample = await open(`http://127.0.0.1:${files.address().port}/?source=sample`, PHONE);
await step("?source=sample, with no server behind it", async () => {
  await sample.locator("#q").fill("boiler pressure");
  await first(sample).locator("mark").first().waitFor();
  await sample.waitForTimeout(500);
  await shot(sample, "sample-phone");
  await first(sample).locator("h3 a").click();
  await sample.locator("#v-doc mark").first().waitFor();
});

console.log(errors.length ? `console: ${errors.join("\n")}` : "nothing on the console");
await browser.close();
files.close();
for (const child of running) child.kill("SIGTERM");
process.exit(failed || errors.length ? 1 : 0);
