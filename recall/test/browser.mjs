// The main flow as someone would go through it, in a headless browser, against the real server with stand-ins around it:
//   node browser.mjs [folder for screenshots]        BUN=<path to bun> where it isn't on the PATH
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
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

const browser = await chromium.launch(), errors = [], expected = []; // what the browser itself reports of answers the steps bring about
let failed = 0;
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, WIDE = { viewport: { width: 1360, height: 860 } };
const open = async (url, options = WIDE) => {
  const page = await (await browser.newContext({ deviceScaleFactor: 2, ...options })).newPage();
  page.on("console", (m) => m.type() === "error" && !expected.some((e) => e.test(m.text())) && errors.push(`${url}: ${m.text()}`));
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

await step("a folder: every file in it, whatever folder it's in, but not what's hidden", async () => {
  const folder = mkdtempSync(join(tmpdir(), "recall-folder-")), page = await open(`${empty.url}/#add`, WIDE);
  // More than a hundred in one place, since that's how many the browser gives at a time, and more than a hundred that can't be read.
  for (const [path, text] of [["Papers/bandicoot.md", "# Bandicoot\n\nIt digs."], ["Papers/2024/potoroo.md", "# Potoroo\n\nIt hops."], ["Papers/.obsidian/hidden.md", "# Hidden\n\nNobody asked for the thylacine."], ["Papers/.DS_Store", "thylacine"], ...Array.from({ length: 110 }, (_, i) => [`Papers/a few pictures/${i}.png`, `\x89PNG\r\n\x1a\n\0\0\0${i}`]), ...Array.from({ length: 130 }, (_, i) => [`Papers/days/day ${i + 1}.md`, `# Day ${i + 1}\n\nSeen: bettong number ${i + 1}.`])]) { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), text); }
  mkdirSync(join(folder, "Nothing/.hidden"), { recursive: true });
  const devtools = await page.context().newCDPSession(page), docs = async () => (await (await fetch(`${empty.url}/api/state`)).json()).docs, before = await docs();
  const drop = async (name) => { for (const type of ["dragEnter", "dragOver", "drop"]) await devtools.send("Input.dispatchDragEvent", { type, x: 400, y: 300, data: { items: [], files: [join(folder, name)], dragOperationsMask: 1 } }); };
  await drop("Papers");
  await page.locator("#rows li", { hasText: "Read. You can find it already." }).nth(59).waitFor({ timeout: 30_000 });
  await shot(page, "folder");
  if ((await docs()) !== before + 242) throw new Error(`${(await docs()) - before} files came in`);
  for (const [word, n] of [["potoroo", 1], ["bandicoot", 1], ["thylacine", 0]]) {
    const last = (await (await fetch(`${empty.url}/api/find?q=${word}`)).text()).trim().split("\n").at(-1);
    if (JSON.parse(last).results.length !== n) throw new Error(`${word}: ${last}`);
  }
  await drop("Nothing");
  await sees(page, "There's no file in that folder.");
  rmSync(folder, { recursive: true });
});
await step("a file the browser can't open doesn't look like Recall being away", async () => {
  const page = await open(`${empty.url}/#add`, WIDE);
  await page.evaluate(() => { const data = new DataTransfer(), file = new File(["x"], "gone.md"); Object.defineProperty(file, "slice", { value: () => ({ arrayBuffer: () => Promise.reject(new DOMException("gone", "NotFoundError")) }) }); data.items.add(file); const e = new ClipboardEvent("paste", { clipboardData: data, cancelable: true, bubbles: true }); Object.defineProperty(e, "clipboardData", { value: { files: [file], getData: () => "" } }); document.getElementById("paste").dispatchEvent(e); });
  await sees(page, "Your browser couldn't open this one, so it isn't in.");
  if (await page.getByText("Recall isn't answering").count()) throw new Error("it says that Recall is away");
});
await step("a text the embeddings server won't take is said under Sources", async () => {
  await fetch(`${empty.url}/api/note`, { method: "POST", body: JSON.stringify({ text: "The numbat eats termites." }) });
  const page = await open(`${empty.url}/#sources`, WIDE);
  await sees(page, "The embeddings server couldn't take 1 passage, so it's found by its words only.");
  await shot(page, "refused");
});
await step("nothing that's typed is lost: the server away, a file sent meanwhile, a picture that comes with the words", async () => {
  const page = await open(empty.url, WIDE), away = (route) => route.abort();
  expected.push(/ERR_FAILED/);
  await page.goto(`${empty.url}/#add`);
  await page.locator("#paste").fill("Wombat\nThe wombat's key is with Ottilie.");
  await page.route("**/api/**", away);
  await page.getByRole("button", { name: "Keep this note" }).click();
  await sees(page, "What you wrote is kept here, and is sent when it's back.");
  await page.unroute("**/api/**", away);
  await page.locator("#v-doc:not([hidden])", { hasText: "with Ottilie" }).waitFor({ timeout: 15_000 });
  // A file is sent while a note is begun: the note stays where it is.
  await page.goto(`${empty.url}/#add`);
  await page.locator("#pick").setInputFiles([{ name: "slow.md", mimeType: "text/markdown", buffer: Buffer.from(`# Slow\n\n${"It takes its time. ".repeat(200_000)}`) }]);
  await page.locator("#paste").pressSequentially("A note I'm still wri", { delay: 15 });
  await sees(page, "You can find it already.");
  if ((await page.locator("#paste").inputValue()) !== "A note I'm still wri") throw new Error("the note is gone");
  // Words copied with a picture of themselves are words.
  const taken = await page.locator("#paste").evaluate((box) => { const data = new DataTransfer(); data.setData("text/plain", "words"); data.items.add(new File(["x"], "image.png", { type: "image/png" })); const e = new ClipboardEvent("paste", { clipboardData: data, cancelable: true, bubbles: true }); box.dispatchEvent(e); return e.defaultPrevented; });
  if (taken) throw new Error("the words were dropped for the picture");
  await page.locator("#paste").fill("");
});
await step("two people change one note, and nobody's words go in silence", async () => {
  const { id } = await (await fetch(`${empty.url}/api/note`, { method: "POST", body: JSON.stringify({ text: "Gate\n\nThe gate code is 4471." }) })).json();
  const page = await open(`${empty.url}/#doc=${id}&edit`, WIDE);
  expected.push(/409/);
  await page.locator("#note").fill("Gate\n\nThe gate code is 1111.");
  await fetch(`${empty.url}/api/note/${id}`, { method: "POST", body: JSON.stringify({ text: "Gate\n\nThe gate code is 9920." }) });
  await page.getByRole("button", { name: "Save" }).click();
  await sees(page, "This note was changed somewhere else since you opened it.");
  await shot(page, "changed-elsewhere");
  await page.getByRole("button", { name: "Keep mine as a new note" }).click();
  await page.locator("#text", { hasText: "1111" }).waitFor();
  const { text } = await (await fetch(`${empty.url}/api/doc/${id}`)).json();
  if (!text.map((p) => p.text).join("").includes("9920")) throw new Error("the other one's words are gone");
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
await step("Ask: no word from the model for a while, and then the answer", async () => {
  await night.locator("#a").fill("How many tucks does nylon need, please?");
  await night.getByRole("button", { name: "Ask" }).click();
  await sees(night, /Reading the \d+ passages/);
  await sees(night, "No word from the model yet. It may still be reading, or waiting its turn behind another chat.");
  await shot(night, "ask-waiting");
  await night.locator(".ans mark", { hasText: "Nylon and polyester are slippery and need five." }).waitFor();
  await sees(night, /comes from/);
  if (await night.getByText("No word from the model yet").count()) throw new Error("it still says that it's waiting");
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
await step("from Find to Ask: what's typed replaces the words that came along", async () => {
  await wide.goto(`${full.url}/#q=boiler`);
  await first(wide).waitFor();
  await wide.getByRole("link", { name: "Ask" }).click();
  await wide.locator("#v-ask:not([hidden])").waitFor();
  await wide.keyboard.type("how do I top it up?");
  if ((await wide.locator("#a").inputValue()) !== "how do I top it up?") throw new Error(await wide.locator("#a").inputValue());
});
await step("nothing found says so", async () => { await wide.goto(`${full.url}/#q=zymurgy`); await sees(wide, "Nothing in here about"); await shot(wide, "nothing"); });

// The page alone, as any file server gives it: no API answers.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const files = createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try { const body = readFileSync(join(here, "../src", path.endsWith("/") ? `${path}index.html` : path)); res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html" }).end(body); } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((done) => files.once("listening", done));
const sample = await open(`http://127.0.0.1:${files.address().port}/public/?source=sample`, PHONE);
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
