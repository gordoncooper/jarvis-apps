// The page in a headless browser, on a real Switchboard with a stand-in model behind it:
//   bun switchboard/src/test/page.ts [folder for screenshots]      needs Playwright and its Chromium
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";
import { Model } from "./model.ts";

const PORT = 18090;
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

const model = new Model();
const env = { ...process.env, MODEL: `127.0.0.1:${model.port}`, PORT: `${PORT}`, KEEP_MS: "2500", LOOK_MS: "200" };
const switchboard = Bun.spawn([process.execPath, `${import.meta.dir}/../src/server.ts`], { env, stdout: "ignore", stderr: "ignore" });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
const broken: string[] = [];
page.on("pageerror", (error) => broken.push(error.message));

const call = (lane: number, say: string, tokens: number, agent: string) =>
  fetch(`http://127.0.0.1:${PORT + lane}/v1/chat/completions`, { method: "POST", headers: { "user-agent": agent }, body: JSON.stringify({ say, tokens, every: 40, stream: true }) }).then((res) => res.text());
const says = (selector: string, text: string) => page.locator(selector, { hasText: text }).first().waitFor({ timeout: 8000 });
const shot = async (name: string, on: Page = page) => {
  await on.waitForTimeout(500); // the move between lines
  const spill = await on.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.equal(spill, 0, `${name} scrolls sideways`);
  if (shots) await on.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  console.log("ok", name);
};

await page.goto(`http://127.0.0.1:${PORT}/`);
await says("#now", "All quiet.");
await says("#model", "stand-in is ready");
await says("#lines", "free");
await shot("1-quiet");

const job = call(2, "job", 110, "my-jobs/1.4");
await says("#now", "Answering a background job.");
await says(".background .on", "Held until it's whole.");
assert.equal(await page.locator("#cords rect").count(), 3, "one cord, plugged in");

const chat = call(1, "chat", 90, "my-chat/2.1 (tablet)");
await says("#now", "Answering a chat. A background job waits.");
await says(".chat .on", "a second");
await says(".background .waiting", "Next up. Chats go first. Gave way once, and will run again.");
const second = call(1, "second", 40, "<img src=x onerror=alert(1)>");
await says(".chat .waiting", "Next up. Every line is on another chat.");
await says(".chat .waiting b", "<img");
await shot("2-a-job-gave-way");

await Promise.all([chat, second]);
await says("#lines", "kept for a chat");
await says(".background .waiting", "A line is kept a moment for the next chat.");
await shot("3-kept");
await says(".background .on", "Held until it's whole.");
await job;
await says("#now", "All quiet.");
const plate = (await page.locator(".background .use").innerText()).replace(/\s+/g, " ");
assert.match(plate, /^Answered 1 [\d ]*Tokens 110 [\d ]*Time on a line 0 hours 0 minutes [\dhm ]*Gave way 1 [\d ]*Time lost 0 hours 0 minutes [\dhm ]*Hung up 0 [\d ]*Turned away 0 [\d ]*$/);
assert.match(await page.locator(".chat .use").innerText(), /Answered\s+2\s[\s\S]*Tokens\s+130\s/);

model.loading = true;
await says("#now", "The model is loading.");
await shot("4-loading");
model.close();
await says("#now", "The model is off, or still loading.");
await shot("5-down");
switchboard.kill();
await says("#now", "Switchboard isn't answering this page.");

for (const [name, width, height] of [["6-sample", 1280, 860], ["7-sample-phone", 390, 844], ["8-sample-small-phone", 320, 640]] as const) {
  const sample = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  sample.on("pageerror", (error) => broken.push(error.message));
  await sample.goto(`file://${import.meta.dir}/../src/page.html?source=sample`);
  await sample.locator(".on").first().waitFor();
  await shot(name, sample);
  await sample.waitForTimeout(12_000); // long enough for a chat to arrive and a job to give way
  await sample.close();
}

assert.deepEqual(broken, []);
await browser.close();
console.log("the page holds");
process.exit(0);
