// The page in a headless browser, on a real Switchboard with a stand-in model behind it:
//   bun switchboard/src/test/page.ts [folder for screenshots]      needs Playwright and its Chromium
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";
import { Model } from "./model.ts";

const PORT = 18090;
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });

const run = (more: Record<string, string>) =>
  Bun.spawn([process.execPath, `${import.meta.dir}/../src/server.ts`], { env: { ...process.env, PORT: `${PORT}`, KEEP_MS: "2500", LOOK_MS: "200", ...more }, stdout: "ignore", stderr: "ignore" });
let model = new Model();
let switchboard = run({ MODEL: `127.0.0.1:${model.port}` });
process.on("exit", () => switchboard.kill());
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
await says(".model h2", "stand-in");
await says(".lines", "free");
assert.equal(await page.locator("[data-change], .lane.second").count(), 0, "one server with one model has nothing to change, and no second lane");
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
await says(".lines", "kept for a chat");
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
await switchboard.exited;

// A router with a second server behind it, on a desk and on a phone.
const spare = new Model("other");
spare.route("Wren*");
const cluster = Bun.serve({ port: 0, fetch: () => Response.json({ items: [{ kind: "Pod", metadata: { namespace: "app-my-chat" }, spec: {}, status: { phase: "Running", podIP: "127.0.0.1" } }] }) });
for (const [on, width, height] of [["desk", 1280, 860], ["phone", 390, 844]] as const) {
  model = new Model();
  model.route("Albatross", "Heron*", "Magpie");
  Object.assign(model, { slots: 2, unloadable: "Albatross", loadMs: 2500 });
  switchboard = run({ MODEL: `127.0.0.1:${model.port}`, SECOND: `127.0.0.1:${spare.port}`, CLUSTER: `127.0.0.1:${cluster.port}`, KEEP_MS: "300" });
  await page.setViewportSize({ width, height });
  await says('[data-server="main"] h2', "Heron");
  await says('[data-server="second"] h2', "Wren");
  const talk = call(1, "talk", 160, "x/1"), work = call(2, "work", 150, "x/1"), own = call(3, "own", 200, "x/1");
  await says(".chat .on b", "my-chat");
  await says("#now", "Answering a chat and 2 background jobs.");
  await shot(`6-${on}-two-servers`);

  const change = async (name: string) => {
    await page.locator('[data-server="main"] [data-change]').click();
    assert(await page.locator("#change").isDisabled(), "the one that answers is no change");
    await page.locator("dialog label", { hasText: name }).click();
  };
  await change("Albatross");
  await says("#cost", "Until then Wren answers the chats");
  await shot(`7-${on}-picker`);
  await page.locator("#change").click();
  await says('[data-server="main"]', "It comes on once the answer on the line has ended.");
  await says(".background .waiting", "Waits for Albatross to load. Gave way once");
  await shot(`8-${on}-change`);
  await talk;
  await says('[data-server="main"]', "so far.");
  await page.locator(".bulbs").waitFor();
  const meanwhile = call(1, "meanwhile", 60, "x/1");
  await says("#now", "The main server is changing its model. Answering a chat.");
  await shot(`9-${on}-loading`);
  await says(".notice", "Albatross didn't load");
  await shot(`10-${on}-failed`);
  await says(".notice", "Heron answers again.");
  await page.locator(".notice button").click();
  await page.locator(".notice").waitFor({ state: "detached" });
  await change("Magpie");
  await page.locator("#change").click();
  await page.locator('[data-server="main"].ready h2', { hasText: "Magpie" }).waitFor();
  assert.match(await page.locator('[data-server="main"] .pace').innerText(), /tokens a second\s+–/, "the old model's speed isn't the new one's");
  await Promise.all([meanwhile, work, own, call(1, "quick", 20, "x/1")]);
  await page.waitForTimeout(1100);
  assert.match(await page.locator('[data-server="main"] .pace').innerText(), /tokens a second\s+\d+/);

  await page.locator("#hold").click();
  await says("#hold", "Background work is held");
  const held = call(2, "held", 20, "x/1");
  await says(".background .waiting", "Next up. Held until 6:00");
  await says("#now", "A background job is held.");
  await shot(`11-${on}-held`);
  await page.locator("#hold").click();
  await held;
  model.close();
  await says("#now", "The main server is away.");
  await shot(`12-${on}-away`);
  switchboard.kill();
  await switchboard.exited;
}

for (const [name, width, height] of [["13-sample", 1280, 860], ["14-sample-tablet", 820, 1100], ["15-sample-phone", 390, 844], ["16-sample-small-phone", 320, 640]] as const) {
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
