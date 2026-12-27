// The main flow in a headless browser, against the real server and a stand-in for the model, then
// the town by day, by night and in weather. Fails if a step doesn't do what it says.
//   node test/browser.mjs <folder for the pictures> [--picture]      needs Playwright and Bun on the PATH
// With --picture it also writes picture.webp, the one the README and the Library show.

import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const shots = process.argv[2];
if (!shots || shots.startsWith("--")) throw new Error("where should the pictures go?");
mkdirSync(shots, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), "town-browser-"));
const children = [];
const start = (args, env, ready) => new Promise((resolve, reject) => {
  const child = spawn("bun", args, { cwd: app, env: { ...process.env, ...env } });
  children.push(child);
  let text = "";
  const read = (data) => { text += data; const hit = ready.exec(text); if (hit) resolve(hit); };
  child.stdout.on("data", read);
  child.stderr.on("data", read);
  child.on("exit", (code) => reject(new Error(`${args[0]} stopped (${code}): ${text}`)));
});
let passed = 0;
const check = (what, ok) => { if (!ok) throw new Error(`failed: ${what}`); passed++; console.log(`ok  ${what}`); };

let browser;
try {
  await start(["src/build.ts", join(temp, "www")], {}, /the page: \d+ files/);
  const [, model] = await start(["test/model-server.ts", "0", "good", "700"], {}, /at (http:\S+)/);
  const serve = (port) => start(["--smol", "src/server.ts"], { PORT: port, DATA: join(temp, "data"), WWW: join(temp, "www"), MODEL_URL: model, SEED: "7" }, /listening on (\d+)/);
  const [, port] = await serve("0");
  const base = `http://127.0.0.1:${port}/`;
  browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const faults = [];
  const away = [];
  const open = async (query = "", { width = 1280, height = 800, phone = false, ratio = 1, seen } = {}) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio, isMobile: phone, hasTouch: phone });
    if (seen !== undefined) await context.addInitScript((day) => localStorage.setItem("town.day", String(day)), seen);
    const page = await context.newPage();
    page.on("pageerror", (e) => faults.push(String(e.stack ?? e)));
    page.on("console", (m) => { if (m.type() === "error") faults.push(m.text()); });
    page.on("request", (r) => { const { origin, protocol } = new URL(r.url()); if (protocol.startsWith("http") && origin !== new URL(base).origin) away.push(r.url()); });
    await page.goto(base + query);
    await page.waitForFunction(() => window.town?.state.heard && window.town.scene.ready(), null, { timeout: 120_000 });
    return page;
  };
  /** Lets the camera arrive: software drawing gives it few frames to do so. */
  const settle = async (page, frames = 40) => {
    await page.evaluate((n) => { let now = performance.now(); for (let i = 0; i < n; i++) window.town.step((now += 100)); }, frames);
    await page.waitForTimeout(300);
  };
  const image = async (page) => {
    if (!process.argv.includes("--picture")) return;
    const png = (await page.screenshot({ timeout: 120_000 })).toString("base64");
    const webp = await page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]), { resizeWidth: 1440, resizeHeight: 900, resizeQuality: "high" });
      const canvas = new OffscreenCanvas(1440, 900);
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/webp", quality: 0.82 })).arrayBuffer());
      return btoa(bytes.reduce((text, byte) => text + String.fromCharCode(byte), ""));
    }, png);
    writeFileSync(join(app, "../picture.webp"), Buffer.from(webp, "base64"));
  };
  const picture = async (page, name) => {
    await page.evaluate(() => { window.town.state.still = true; });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shots, `${name}.png`), timeout: 120_000 });
    await page.evaluate(() => { window.town.state.still = false; });
  };

  // ---------------------------------------------------------------- a first visit
  let page = await open();
  await page.locator(".greeting .start").first().waitFor();
  check("a first visit offers three people and why you'd care", await page.locator(".greeting .start").count() === 3);
  await page.locator(".greeting .start").first().click();
  await page.locator(".card h2").waitFor();
  const who = await page.evaluate(() => window.town.state.who);
  check("choosing one follows them and opens their card", await page.evaluate(() => window.town.state.following) && (await page.locator(".card .hook").innerText()).length > 20);
  await page.getByRole("tab", { name: "Diary" }).click();
  await page.locator(".entry").first().waitFor();
  check("their diary can be read", (await page.locator(".entry").first().innerText()).length > 40);
  await page.getByRole("tab", { name: "Others" }).click();
  await page.locator(".pane .tie").first().waitFor();
  check("who they like, and don't", await page.locator(".pane .tie").count() > 3);

  // Someone who's awake and not in the middle of something.
  await page.waitForFunction(() => Object.values(window.town.state.people).some((p) => ["work", "rest", "eat"].includes(p.kind)));
  await page.evaluate(() => window.town.choose(Object.entries(window.town.state.people).find(([, p]) => ["work", "rest", "eat"].includes(p.kind))[0]));
  await page.getByRole("tab", { name: "Talk" }).click();
  await page.locator(".card input").fill("Good morning. What's the news?");
  await page.getByRole("button", { name: "Say it" }).click();
  await page.locator(".chat .they").first().waitFor({ timeout: 20_000 });
  check("they stop and answer", (await page.locator(".chat .they").first().innerText()).length > 5);
  await page.keyboard.press("Escape");
  check("Escape puts the card away", await page.locator(".card").isHidden());

  await page.getByRole("button", { name: "Drop something in" }).click();
  await page.getByRole("button", { name: /Call a whale/ }).click();
  await page.locator(".tray .done").waitFor();
  check("a whale really comes", (await (await fetch(`${base}api/town`)).json()).going.some((g) => g.kind === "whale"));
  await page.keyboard.press("Escape");

  await page.locator(".folded").click();
  await page.locator(".sheet h1").waitFor();
  check("the paper opens, with stories", await page.locator(".story").count() >= 2);
  await page.locator(".story").filter({ hasNotText: "quiet day" }).last().getByRole("button", { name: "How we know" }).click();
  check("a story shows what it stands on", (await page.locator(".proof:visible .fact").first().innerText()).length > 30);
  await page.getByRole("button", { name: "All issues" }).click();
  await page.locator(".shelf .issue").first().waitFor();
  check("every past issue is there", await page.locator(".shelf .issue").count() === await page.evaluate(() => window.town.state.issue));
  await page.keyboard.press("Escape");
  await page.context().close();

  page = await open("", { seen: 0 });
  await page.locator(".greeting li").first().waitFor({ timeout: 20_000 });
  check("coming back after days away says what you missed", (await page.locator(".greeting h2").innerText()).includes("days have gone by here"));
  await page.context().close();

  // ---------------------------------------------------------------- an upgrade under an open page
  page = await open();
  await page.locator(".greeting .start").first().waitFor();
  await page.evaluate(() => window.town.choose("koldo"));
  const old = children.at(-1);
  old.removeAllListeners("exit");
  await new Promise((gone) => { old.on("exit", gone); old.kill("SIGTERM"); });
  appendFileSync(join(temp, "www", "index.html"), "<!-- a newer page -->\n");
  await serve(port);
  await page.waitForFunction(() => window.town.state.stale, null, { timeout: 40_000 });
  await page.evaluate(() => { window.before = true; window.town.state.touched = performance.now(); });
  await page.waitForTimeout(6000);
  check("an open page doesn't start afresh under someone's hands when the town is upgraded", await page.evaluate(() => window.before === true));
  await page.evaluate(() => { window.town.state.touched = -1e9; });
  await page.waitForFunction(() => window.before === undefined && window.town?.state.who === "koldo", null, { timeout: 60_000 });
  check("once nobody's using it, it does, and goes on following whoever it was", await page.evaluate(() => window.town.state.following && !window.town.state.stale));
  await page.context().close();
  // The browser's own word that the line was down for a moment.
  for (const line of faults.splice(0)) if (!/WebSocket connection|ERR_CONNECTION/.test(line)) faults.push(line);

  // ---------------------------------------------------------------- pictures, from the sample town
  const sample = (time, days, more = "") => `?source=sample&quiet&ratio=2&t=${time}&days=${days}${more}`;
  // A fine summer morning with a good many people out of doors.
  page = await open(sample("11:10", 18), { ratio: 2 });
  await settle(page);
  await picture(page, "day");
  await image(page);
  /** An ordinary frame, and the heaviest: the sun is moved on half an hour a frame, so that each one draws the shadows afresh. */
  const weigh = (page) => page.evaluate(() => {
    const { state, scene } = window.town;
    const [t, rate] = [state.t, state.rate];
    let now = performance.now();
    state.rate = 0;
    for (let i = 0; i < 4; i++) window.town.step((now += 17));
    const usual = { ...scene.stats() };
    const most = { ...usual };
    for (let i = 1; i <= 8; i++) { state.t = t + i * 30; window.town.step((now += 17)); const s = scene.stats(); if (s.triangles > most.triangles) { most.calls = s.calls; most.triangles = s.triangles; } }
    Object.assign(state, { t, rate });
    return { usual: { calls: usual.calls, triangles: usual.triangles }, most };
  });
  const far = await weigh(page);
  const cost = await (async () => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const ms = await page.evaluate(() => { const list = []; let now = performance.now(); for (let i = 0; i < 120; i++) { const t = performance.now(); window.town.step((now += 16.7)); list.push(performance.now() - t); } list.sort((a, b) => a - b); return { middle: list[60], worst: list[114] }; });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    return ms;
  })();
  console.log(`    whole town by day: ${far.usual.calls} draw calls, ${far.usual.triangles} triangles, and ${far.most.calls}, ${far.most.triangles} when the shadows are drawn afresh; script ${cost.middle.toFixed(1)} ms a frame, ${cost.worst.toFixed(1)} at the 95th percentile, on a processor slowed four times`);
  // Two people in the middle of a talk, close to, with the town held still at that moment.
  await page.evaluate(() => {
    const { link, state, choose } = window.town;
    link.runner.step = () => {};
    for (let i = 0; i < 900; i++) {
      const talk = link.town.s.talks.find((k) => k.lines.length > 3 && k.lines[0].at > link.town.t && !link.town.live(k.a).at.inside);
      if (talk) { choose(talk.a); state.rate = 0; state.t = talk.lines[1].at + 0.2; return; }
      link.skip(1);
    }
  });
  await page.waitForTimeout(800);
  await settle(page, 60);
  check("words are shown over the one who says them", await page.locator(".speech:visible").count() > 0);
  await picture(page, "talking");
  const near = await weigh(page);
  console.log(`    close to: ${near.usual.calls} draw calls, ${near.usual.triangles} triangles, and ${near.most.calls}, ${near.most.triangles} with the shadows`);
  check("it draws in under forty calls, with two hundred thousand triangles as a rule and never two hundred and fifty", [far, near].every((x) => x.most.calls < 40 && x.usual.triangles < 200_000 && x.most.triangles < 250_000));
  await page.evaluate(() => window.town.paper.show(window.town.state.issue));
  await page.locator(".sheet h1").waitFor();
  await picture(page, "paper");
  await page.context().close();

  page = await open(sample("22:20", 9), { ratio: 2 });
  await settle(page);
  await picture(page, "night");
  await page.context().close();
  page = await open(sample("21:20", 9), { ratio: 2 });
  await page.evaluate(() => window.town.openPlace("tavern"));
  await page.waitForTimeout(500);
  await settle(page, 45);
  await picture(page, "roof-off");
  await page.context().close();

  page = await open(sample("11:20", 9), { width: 390, height: 844, phone: true, ratio: 2 });
  await settle(page);
  await picture(page, "phone");
  await page.context().close();
  // Phones with a browser's own bars round the page: the shortest there are.
  for (const [width, height] of [[390, 664], [360, 660]]) {
    page = await open(sample("11:20", 9).replace("ratio=2", "ratio=1"), { width, height, phone: true });
    await page.evaluate(() => window.town.choose(Object.entries(window.town.state.people).find(([, p]) => ["work", "rest", "eat"].includes(p.kind))[0]));
    await page.getByRole("tab", { name: "Talk" }).click();
    for (const [i, text] of ["Good morning. How's the work?", "What do you make of Femke?"].entries()) {
      await page.locator(".card input").fill(text);
      await page.getByRole("button", { name: "Say it" }).click();
      await page.locator(".chat .they").nth(i).waitFor({ timeout: 20_000 });
    }
    await page.waitForTimeout(300);
    const read = await page.evaluate(() => {
      const [card, tabs] = [document.querySelector(".card"), document.querySelector(".tabs")].map((el) => el.getBoundingClientRect());
      return [...document.querySelectorAll(".chat > p, .say")].slice(-3).every((el) => { const r = el.getBoundingClientRect(); return r.top >= tabs.bottom - 1 && r.bottom <= card.bottom + 1; });
    });
    check(`on a phone of ${width} by ${height}, what you said and what they answered can both be read`, read);
    await page.context().close();
  }
  page = await open(sample("21:10", 45), { ratio: 2 });
  await page.evaluate(() => { const s = window.town.state.sky; Object.assign(s, { snow: 0.8, cloud: 0.8, rain: 0, wind: 0.2, fog: 0 }); });
  await settle(page, 60);
  await picture(page, "winter");

  check("nothing was asked of any other address", away.length === 0);
  if (faults.length) throw new Error(`the page complained:\n${faults.join("\n")}`);
  check("and the page never complained", true);
  console.log(`${passed} checks passed`);
} finally {
  await browser?.close();
  for (const child of children) { child.removeAllListeners("exit"); child.kill(); }
  rmSync(temp, { recursive: true, force: true });
}
