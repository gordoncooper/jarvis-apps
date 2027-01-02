// The main flow as someone would go through it, in a headless browser, against the real server with stand-ins around it:
//   node browser.mjs [folder for screenshots]        BUN=<path to bun> where it isn't on the PATH
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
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
const first = (page) => page.locator("#found > li").first();
const press = (page, name, options) => page.getByRole("button", { name, ...options }).filter({ visible: true }).first().click();
const follow = (page, name, options) => page.getByRole("link", { name, ...options }).filter({ visible: true }).first().click();
/** The shelf beside Save. */
const onto = (page, shelf) => page.locator("#shelf").selectOption(String(shelf));
const cards = (page) => page.locator("#things .card h3").allInnerTexts();
/** Where they are and how far down. */
const place = (page) => page.evaluate(() => [location.hash, Math.round(scrollY)]);
const ask = async (at, path, body, method = body ? "POST" : "GET") => (await fetch(`${at.url}/api/${path}`, { method, body: body && JSON.stringify(body) })).json();
const door = async (at, name, args = {}) => (await (await fetch(at.house, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result.structuredContent;
/** What the app `planner` does at the door where it may write: serve.ts says whose the address is. */
const planner = (at, name, args) => new Promise((done, fail) => { const req = request(at.write, { method: "POST", localAddress: "127.0.0.11" }, (res) => { let said = ""; res.on("data", (part) => { said += part; }); res.on("end", () => done(JSON.parse(said).result.content[0].text)); }); req.on("error", fail); req.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })); });
const wrong = (words) => { throw new Error(typeof words === "string" ? words : JSON.stringify(words)); };

const empty = await serve("empty"), full = await serve();

// --- The first things in it ------------------------------------------------------------------------------------------------

const phone = await open(empty.url, PHONE);
await step("the first minute: a note, on a shelf that says who reads it, and it's there on the front page", async () => {
  await sees(phone, "Nothing in here yet"); await sees(phone, /No password yet/);
  await shot(phone, "first-minute");
  await follow(phone, "Write a note");
  if (!(await phone.locator("#v-write .solid").isDisabled())) wrong("nothing can be saved");
  await phone.locator("#note").fill("Spare key\nThe spare key for the boathouse is under the second cleat on the slipway.");
  // One is chosen already, the one only they read, and each says whose it is.
  const shelves = await phone.locator("#shelf option").allInnerTexts();
  if ((await phone.locator("#shelf").inputValue()) !== "0" || !/^Mine \(only you, but there's no password yet\)$/.test(shelves[0]) || !/^The house \(everyone at home, and the apps that talk to them\)$/.test(shelves[2])) wrong(shelves);
  await onto(phone, 2);
  await shot(phone, "a-new-note");
  await press(phone, "Save");
  await sees(phone, "Saved to The house.");
  await phone.locator("#v-doc h1", { hasText: "Spare key" }).waitFor();
  if (await phone.locator("#text").getByText(/^Spare key/).count()) wrong("the title is said twice");
  await phone.locator("#v-doc .back").click();
  await phone.locator(".card", { hasText: "second cleat" }).getByText("The house").waitFor();
  await shot(phone, "the-first-thing");
  await phone.locator("#q").pressSequentially("boath");
  await first(phone).getByText("second cleat").waitFor();
  if ((await first(phone).locator("mark").first().innerText()) !== "boathouse") wrong("the word isn't marked");
});
await step("a repository by its address: one thing in the list, and its files on a page of its own", async () => {
  await follow(phone, "Add"); await follow(phone, "Web page");
  await phone.locator("#link").fill("https://github.com/example/tidepool");
  await onto(phone, 1);
  await phone.keyboard.press("Enter");
  await phone.locator("#v-docs h1", { hasText: "example/tidepool" }).waitFor();
  await phone.locator("#docs li", { hasText: "agent/tidepool_agent/buffer.py" }).waitFor();
  await shot(phone, "a-repository");
  await phone.locator("#docs-find").fill("sensors.md"); await phone.waitForTimeout(400);
  if ((await phone.locator("#docs li").count()) !== 1) wrong("its name finds more than one");
  await follow(phone, "My apps"); await phone.locator("#things .card").first().waitFor();
  if (JSON.stringify(await cards(phone)) !== '["example/tidepool"]') wrong(await cards(phone));
  await phone.goto(`${empty.url}/#q=MAX_WAITING_BATCHES`);
  await first(phone).getByText("readingQueue.ts").first().waitFor();
  // The original opens at the same spot.
  await phone.goto(`${empty.url}/#q=previous+air+pressure`); await phone.locator(".hit > a", { hasText: "pressure_tide.py" }).click(); await phone.locator("#v-doc .lit").first().waitFor();
  const line = await phone.locator("#v-doc .bar a[target]").first().getAttribute("href"); if (!/pressure_tide\.py#L31$/.test(line)) wrong(line);
});
await step("files: one that's read, and one that says why it can't be", async () => {
  await phone.goto(`${empty.url}/#add&as=files`);
  await phone.locator("#pick").setInputFiles([{ name: "quokka.md", mimeType: "text/markdown", buffer: Buffer.from("# Quokkas\n\nThey smile a great deal.") }, { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nnot really") }]);
  await shot(phone, "files-to-add");
  await press(phone, "Save 2 files");
  await sees(phone, "It's damaged, and nothing in it can be read.");
  await phone.locator("#added li", { hasText: "Quokkas" }).getByText("Saved to Mine").waitFor();
  await shot(phone, "added");
  // Those that couldn't be read are found again from the settings.
  await phone.goto(`${empty.url}/#settings`); await follow(phone, "Files on Mine"); await phone.locator("#docs li").first().getByText("It's damaged").waitFor();
  await phone.goto(`${empty.url}/#add&as=files`);
});
await step("one more file, and it opens", async () => {
  await phone.locator("#pick").setInputFiles([{ name: "wallaby.txt", mimeType: "text/plain", buffer: Buffer.from("The wallaby is by the fence.") }]);
  await press(phone, "Save", { exact: true });
  await phone.locator("#v-doc #text", { hasText: "by the fence" }).waitFor();
});
await step("a folder: every file in it, whatever folder it's in, but not what's hidden", async () => {
  const folder = mkdtempSync(join(tmpdir(), "recall-folder-")), page = await open(`${empty.url}/#shelf=1`, WIDE);
  // More than a hundred in one place, since that's how many the browser gives at a time, and more than a hundred that aren't taken.
  for (const [path, text] of [["Papers/bandicoot.md", "# Bandicoot\n\nIt digs."], ["Papers/2024/potoroo.md", "# Potoroo\n\nIt hops."], ["Papers/.obsidian/hidden.md", "# Hidden\n\nNobody asked for the thylacine."], ["Papers/.DS_Store", "thylacine"], ...Array.from({ length: 110 }, (_, i) => [`Papers/a few pictures/${i}.png`, `\x89PNG\r\n\x1a\n\0\0\0${i}`]), ...Array.from({ length: 130 }, (_, i) => [`Papers/days/day ${i + 1}.md`, `# Day ${i + 1}\n\nSeen: bettong number ${i + 1}.`])]) { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), text, /png$/.test(path) ? "latin1" : "utf8"); }
  mkdirSync(join(folder, "Nothing/.hidden"), { recursive: true });
  const devtools = await page.context().newCDPSession(page), docs = async () => (await ask(empty, "state")).docs, before = await docs();
  const drop = async (name) => { for (const type of ["dragEnter", "dragOver", "drop"]) { if (type === "drop") await shot(page, "let-go"); await devtools.send("Input.dispatchDragEvent", { type, x: 700, y: 400, data: { items: [], files: [join(folder, name)], dragOperationsMask: 1 } }); } };
  await page.locator("#things .card").first().waitFor();
  await drop("Papers");
  // Let go over a shelf, that's the one that's chosen.
  await page.locator("#v-write .solid", { hasText: "Save 242 files" }).waitFor();
  if ((await page.locator("#shelf").inputValue()) !== "1") wrong("another shelf is chosen");
  await page.keyboard.press("Control+Enter");
  await page.locator("#added li", { hasText: "Saved to My apps" }).nth(59).waitFor({ timeout: 30_000 });
  await shot(page, "folder");
  for (let i = 0; i < 50 && (await docs()) !== before + 132; i++) await page.waitForTimeout(100);
  if ((await docs()) !== before + 132) wrong(`${(await docs()) - before} files came in`);
  await page.locator("#added li", { hasText: "Not saved. Recall can't read pictures." }).nth(109).waitFor();
  for (const [word, n] of [["potoroo", 1], ["bandicoot", 1], ["thylacine", 0]]) {
    const last = (await (await fetch(`${empty.url}/api/find?q=${word}`)).text()).trim().split("\n").at(-1);
    if (JSON.parse(last).results.length !== n) wrong(`${word}: ${last}`);
  }
  await drop("Nothing");
  await sees(page, "There's no file in that folder.");
  rmSync(folder, { recursive: true });
});
await step("a file the browser can't open doesn't look like Recall being away", async () => {
  const page = await open(`${empty.url}/#add`, WIDE);
  await page.locator("#note").waitFor();
  await page.evaluate(() => { const file = new File(["x"], "gone.md"); Object.defineProperty(file, "slice", { value: () => ({ arrayBuffer: () => Promise.reject(new DOMException("gone", "NotFoundError")) }) }); const e = new ClipboardEvent("paste", { clipboardData: new DataTransfer(), cancelable: true, bubbles: true }); Object.defineProperty(e, "clipboardData", { value: { files: [file], getData: () => "" } }); document.getElementById("note").dispatchEvent(e); });
  await sees(page, "gone.md");
  await page.locator("#v-write .solid").click();
  await sees(page, "Your browser couldn't open this one, so it isn't in.");
  if (await page.getByText("Recall isn't answering").count()) wrong("it says that Recall is away");
});
await step("a text the embeddings server won't take is said under Settings", async () => {
  await ask(empty, "note", { text: "The numbat eats termites." });
  await sees(await open(`${empty.url}/#settings`, WIDE), "The embeddings server couldn't take 1 passage, so it's found by its words only.");
});
await step("nothing that's typed is lost: the server away, a page left and come back to, Cancel, a picture that comes with the words", async () => {
  const page = await open(`${empty.url}/#add`, WIDE), away = (route) => route.abort();
  expected.push(/ERR_FAILED/);
  await page.locator("#note").fill("Wombat\nThe wombat's key is with Ottilie.");
  await page.route("**/api/**", away);
  await page.keyboard.press("Control+Enter");
  await sees(page, "What you wrote is kept here, and is sent when it's back.");
  await page.unroute("**/api/**", away);
  await page.locator("#v-doc:not([hidden])", { hasText: "with Ottilie" }).waitFor({ timeout: 15_000 });
  await follow(page, "Add"); await page.locator("#note").fill("A note I'm still wri");
  await follow(page, /^Mine/); await page.locator("#v-list h1", { hasText: "Mine" }).waitFor();
  await follow(page, "Add");
  if ((await page.locator("#note").inputValue()) !== "A note I'm still wri") wrong("the note is gone");
  // Words copied with a picture of themselves are words.
  if (await page.locator("#note").evaluate((box) => { const data = new DataTransfer(); data.setData("text/plain", "words"); data.items.add(new File(["x"], "image.png", { type: "image/png" })); const e = new ClipboardEvent("paste", { clipboardData: data, cancelable: true, bubbles: true }); box.dispatchEvent(e); return e.defaultPrevented; })) wrong("the words were dropped for the picture");
  await page.keyboard.press("Escape"); await sees(page, "Throw away what you wrote?"); await shot(page, "throw-away");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await press(page, "Cancel"); await press(page, "Throw away");
  await page.locator("#v-list h1", { hasText: "Mine" }).waitFor();
  await follow(page, "Add"); await page.locator("#v-write:not([hidden]) #note").waitFor(); if (await page.locator("#note").inputValue()) wrong("it's still there");
});
await step("a save that goes through later goes to its own shelf, and leaves people where they are", async () => {
  const { id } = await ask(empty, "note", { text: "Payslip\n\nThe salary is 4,120.", shelf: 0 }), page = await open(`${empty.url}/#doc=${id}&edit`, WIDE), away = (route) => route.abort();
  await page.locator("#note").fill("Payslip\n\nThe salary is 4,500."); await page.route("**/api/note/**", away); await press(page, "Save");
  await sees(page, "What you wrote is kept here, and is sent when it's back.");
  await follow(page, /^The house/); await page.locator("#v-list h1", { hasText: "The house" }).waitFor(); await follow(page, "Add"); await page.locator("#v-write .tabs").waitFor();
  await page.unroute("**/api/note/**", away); await sees(page, "Saved.");
  const { shelf, text } = await ask(empty, `doc/${id}`); if (shelf !== 0 || !text[0].text.includes("4,500")) wrong([shelf, text]);
  if (!/^#add/.test((await place(page))[0])) wrong("they were taken somewhere else");
  // The shelf that's chosen is still chosen after a reload.
  await onto(page, 1); await page.reload(); await page.locator("#note").waitFor(); if ((await page.locator("#shelf").inputValue()) !== "1") wrong("the shelf is forgotten");
});
await step("the shelf belongs to what's begun: a note, an address and files keep theirs, and an empty form follows the one that's open", async () => {
  const page = await open(`${empty.url}/#shelf=0`, WIDE), add = async (shelf) => { await follow(page, new RegExp(`^${shelf}`)); await page.locator("#v-list h1", { hasText: shelf }).waitFor(); await follow(page, "Add"); await page.locator("#v-write:not([hidden]) .tabs").waitFor(); }, tab = async (name) => { await follow(page, name); await page.locator(".tabs [aria-current]", { hasText: name }).waitFor(); }, on = async (shelf, what) => { if ((await page.locator("#shelf").inputValue()) !== shelf) wrong(`${what} is on ${await page.locator("#shelf").inputValue()}`); };
  await add("Mine"); await page.locator("#note").fill("The present is behind the boiler.");
  await add("The house"); if ((await page.locator("#note").inputValue()) !== "The present is behind the boiler.") wrong("the words are gone"); await on("0", "the note");
  await page.reload(); await page.locator("#note").waitFor(); await on("0", "the note after a reload");
  await add("My apps"); await tab("Web page"); await on("0", "a page beside it"); await add("My apps"); await page.locator("#note").fill(""); await add("The house"); await on("2", "an empty note");
  await tab("Web page"); await onto(page, 1); await page.locator("#link").fill("example.org/a-doctor"); await add("The house"); await tab("Web page"); await on("1", "the address"); await page.locator("#link").fill("");
  await add("Mine"); await tab("Files"); await page.locator("#pick").setInputFiles([{ name: "payslip.txt", mimeType: "text/plain", buffer: Buffer.from("4,120") }]); await add("The house"); await tab("Files"); await sees(page, "payslip.txt"); await on("0", "the file");
  await page.getByRole("button", { name: "Leave out payslip.txt" }).click(); await add("The house"); await tab("Files"); await on("2", "no file");
  // And where a note that's there is being changed.
  const { id } = await ask(empty, "note", { text: "Doctor\n\nTuesday.", shelf: 2 });
  await page.goto(`${empty.url}/#doc=${id}`); await follow(page, "Edit"); await page.locator("#note").fill("Doctor\n\nTuesday, about the knee."); await onto(page, 0); await follow(page, /^The house/); await page.locator("#v-list:not([hidden])").waitFor();
  await page.goto(`${empty.url}/#doc=${id}&edit`); await sees(page, "This is what you wrote and didn't save."); await on("0", "the changed note"); await press(page, "Cancel"); await press(page, "Throw away");
});
await step("two people change one note, and nobody's words go in silence", async () => {
  const { id } = await ask(empty, "note", { text: "Gate\n\nThe gate code is 4471." }), page = await open(`${empty.url}/#doc=${id}`, WIDE);
  expected.push(/409/);
  await follow(page, "Edit");
  await page.locator("#note").fill("Gate\n\nThe gate code is 1111.");
  await ask(empty, `note/${id}`, { text: "Gate\n\nThe gate code is 9920." });
  await press(page, "Save");
  await sees(page, "This note was changed somewhere else since you opened it.");
  await shot(page, "changed-elsewhere");
  await press(page, "Keep mine as a new note");
  await page.locator("#text", { hasText: "1111" }).waitFor();
  if (!(await ask(empty, `doc/${id}`)).text.map((p) => p.text).join("").includes("9920")) wrong("the other one's words are gone");
});

// --- Labels, ticks, and what comes back ------------------------------------------------------------------------------------

const act = async (page, name) => { await press(page, /^More for/); await page.locator(".menu .list:not([hidden])").getByRole("button", { name, exact: true }).click(); };
const label = async (page, name) => { await press(page, "Add a label"); await page.locator(".labels:not([hidden]) input").fill(name); await page.keyboard.press("Enter"); await page.locator("section:not([hidden]) .onit .tag", { hasText: name }).waitFor(); };
const only = async (page, name) => { await page.getByRole("button", { name: /^Label/ }).filter({ visible: true }).click(); await page.locator(".labels:not([hidden]) .item", { hasText: name }).first().click(); };
for (const [where, size] of [["a desk", WIDE], ["a phone", PHONE], ["a small phone", { ...PHONE, viewport: { width: 320, height: 640 }, colorScheme: "dark" }]]) await step(`on ${where}, a label: made by typing it, chosen beside the kinds and in the search, taken off, and removed once nothing has it`, async () => {
  const page = await open(`${empty.url}/#add`, size), name = `garden ${where.length}`, said = where.replaceAll(" ", "-");
  await page.locator("#note").fill(`Compost ${where}\n\nThe compost wants turning.`); await label(page, name); await onto(page, 2); await shot(page, `labels-add-${said}`); await press(page, "Save");
  await page.locator("#v-doc .onit .tag", { hasText: name }).waitFor(); await label(page, "worms and soil");  await shot(page, `labels-on-a-note-${said}`);
  await page.goto(`${empty.url}/#all`); await page.locator(".card").first().waitFor(); await only(page, name);
  await page.locator(".card").nth(1).waitFor({ state: "detached" }); if (JSON.stringify(await cards(page)) !== JSON.stringify([`Compost ${where}`])) wrong(await cards(page));
  await shot(page, `labels-chosen-${said}`);
  await page.locator("#q").fill("compost"); await first(page).waitFor(); await page.waitForTimeout(600); await only(page, name); await page.waitForTimeout(400);
  if ((await page.locator("#found > li").count()) !== 1) wrong("the search doesn't keep to it"); await shot(page, `labels-search-${said}`);
  await first(page).locator("a").first().click(); await page.locator("#v-doc .onit").waitFor();
  await page.getByRole("button", { name: `Take off ${name}` }).click(); await page.locator("#v-doc .onit .tag", { hasText: name }).waitFor({ state: "detached" });
  await press(page, "Add a label"); const row = page.locator(".labels:not([hidden]) .lrow", { hasText: name }); await row.getByText("no association").waitFor(); await shot(page, `labels-unused-${said}`);
  await row.getByRole("button", { name: `Remove the label ${name}` }).click(); await row.waitFor({ state: "detached" });
  if ((await ask(empty, "labels")).labels.some((l) => l.name === name)) wrong("it's still there");
});
await step("one label for all that's dropped in at once, and for an address", async () => {
  const page = await open(`${empty.url}/#add&as=files`);
  await page.locator("#pick").setInputFiles(Array.from({ length: 12 }, (_, i) => ({ name: `manual ${i}.md`, mimeType: "text/markdown", buffer: Buffer.from(`# Manual ${i}\n\nOf a kettle.`) })));
  await label(page, "manuals"); await press(page, "Save 12 files"); await page.locator("#added li", { hasText: "Saved to Mine" }).nth(11).waitFor();
  if ((await ask(empty, "things?label=manuals")).things.length !== 12) wrong("some have none");
  await follow(page, "Web page"); if (await page.locator("#v-write .onit .tag").count()) wrong("the label of the last ones is still there");
  await page.locator("#link").fill("https://github.com/example/tidepool"); await label(page, "code"); await onto(page, 0); await press(page, "Save"); await page.locator("#docs-head .onit .tag", { hasText: "code" }).waitFor();
});
await step("a box is ticked where it's read, and whoever else has the note open sees it at once, where they are", async () => {
  const items = Array.from({ length: 60 }, (_, i) => `- [ ] Thing ${i}`), { id } = await ask(empty, "note", { text: `Packing\n\n${items.join("\n")}\n\n1. Shoes\n2. Hat`, shelf: 2 }), one = await open(`${empty.url}/#doc=${id}`), two = await open(`${empty.url}/#doc=${id}`, PHONE), box = (page, i) => page.locator(".todo", { hasText: new RegExp(`^Thing ${i}$`) }).locator("input");
  await box(two, 40).waitFor(); await box(two, 40).scrollIntoViewIfNeeded(); await box(two, 41).focus(); const at = await two.evaluate(() => scrollY);
  await box(one, 2).check(); const from = Date.now(); await two.waitForFunction(() => document.querySelectorAll(".todo.done").length === 1); if (Date.now() - from > 1000) wrong(`it took ${Date.now() - from} ms`);
  if ((await two.evaluate(() => scrollY)) !== at || (await two.evaluate(() => document.activeElement.dataset.line)) !== "- [ ] Thing 41") wrong("they're somewhere else in it");
  await two.keyboard.press("Space"); await one.waitForFunction(() => document.querySelectorAll(".todo.done").length === 2); await box(one, 2).uncheck(); await shot(one, "ticked");
  // Someone else writes in it too: what they wrote shows, and no tick is lost.
  const text = (await ask(empty, `doc/${id}`)).text.map((p) => p.text).join(""); if (!text.includes("- [x] Thing 41") || !text.includes("- [ ] Thing 2\n")) wrong(text);
  await ask(empty, `note/${id}`, { text: text.replace("- [ ] Thing 0\n", "- [ ] Sunscreen\n- [ ] Thing 0\n") }); await one.locator(".todo", { hasText: "Sunscreen" }).waitFor(); await box(one, 59).check(); await two.waitForFunction(() => document.querySelectorAll(".todo.done").length === 2);
  if ((await ask(empty, `doc/${id}/versions`)).versions.length !== 1) wrong("a tick makes a version");
  // And a line that's gone by the time it's ticked says so.
  await one.route("**/api/state**", (route) => route.abort()); expected.push(/409|ERR_FAILED/); await ask(empty, `note/${id}`, { text: text.replace("- [ ] Thing 7\n", "") }); await box(one, 7).click(); await sees(one, "This note was changed somewhere else since you opened it."); await box(one, 7).waitFor({ state: "detached" });
});
await step("a list without a title is named for what's on it, and all of it shows", async () => {
  const page = await open(`${empty.url}/#add`); await page.locator("#note").fill("- Milk\n- Eggs\n- Bread\n- Tea"); await press(page, "Save");
  await page.locator("#v-doc h1", { hasText: "Milk, Eggs, Bread" }).waitFor(); const items = await page.locator("#text li").allInnerTexts(); if (items.join() !== "Milk,Eggs,Bread,Tea") wrong(items);
});
await step("an earlier version is looked at and brought back, and what stood there is one now", async () => {
  const { id } = await ask(empty, "note", { text: "Gate\n\nThe code is 4471.", shelf: 2 }), page = await open(`${empty.url}/#doc=${id}`);
  await act(page, "Earlier versions"); await sees(page, "Nothing yet. Once this note changes, what it said before stands here."); await press(page, "Close");
  await ask(empty, `note/${id}`, { text: "Gate\n\nThe code is 9920." }); await ask(empty, `note/${id}`, { text: "Gate\n\nThe code is 1111." }); await page.locator("#text", { hasText: "1111" }).waitFor();
  await act(page, "Earlier versions"); await page.locator(".vers .item").nth(1).click(); await page.locator(".old", { hasText: "4471" }).waitFor(); await shot(page, "earlier-versions");
  // Changed while they look: they hear of it, and it isn't undone.
  await ask(empty, `note/${id}`, { text: "Gate\n\nThe code is 2222." }); await press(page, "Bring it back"); await sees(page, "This note was changed somewhere else since you opened it."); await page.locator(".old", { hasText: "1111" }).waitFor();
  await page.locator(".vers .item").nth(2).click(); await press(page, "Bring it back"); await page.locator("#text", { hasText: "4471" }).waitFor(); await sees(page, /^That's how it reads again/);
  if (!(await ask(empty, `doc/${id}/versions`)).versions.some((v) => v.text.includes("2222"))) wrong("what it said is lost");
});
expected.push(/404/); // an open note asks for itself as it's removed
for (const [where, size] of [["a desk", WIDE], ["a phone", PHONE]]) await step(`on ${where}, what's removed comes back with Undo or from Settings, and goes for good with the cross`, async () => {
  const { id } = await ask(empty, "note", { text: `Shed ${where}\n\nThe padlock is 0000.`, shelf: 2 }), page = await open(`${empty.url}/#shelf=2`, size), card = page.locator(".card", { hasText: `Shed ${where}` });
  const opened = async () => { await card.locator("> a").click(); await page.locator("#v-doc:not([hidden]) h1", { hasText: `Shed ${where}` }).waitFor(); };
  await opened(); await act(page, "Remove"); await sees(page, "Removed. It's in Settings for 30 days."); await card.waitFor({ state: "detached" }); await shot(page, `removed-${where.replaceAll(" ", "-")}`);
  await press(page, "Undo"); await sees(page, "It's back."); await card.waitFor();
  await opened(); await act(page, "Remove"); await sees(page, "Removed. It's in Settings for 30 days."); await page.goto(`${empty.url}/#settings`);
  const row = page.locator("#removed li", { hasText: `Shed ${where}` }); await row.waitFor(); await shot(page, `recently-removed-${where.replaceAll(" ", "-")}`); await row.getByRole("button", { name: "Bring it back" }).click(); await sees(page, "It's back."); await row.waitFor({ state: "detached" });
  await ask(empty, `doc/${id}`, undefined, "DELETE"); await row.waitFor(); await row.getByRole("button", { name: /for good$/ }).click(); await sees(page, "Gone for good."); await row.waitFor({ state: "detached" });
});

// --- An app that writes ------------------------------------------------------------------------------------------------------

for (const [where, size] of [["a desk", WIDE], ["a phone", PHONE], ["a small phone", { ...PHONE, viewport: { width: 320, height: 640 }, colorScheme: "dark" }]]) await step(`on ${where}, an app's note beside a person's: its label with the plug, put on and taken off, and what it changed brought back`, async () => {
  const said = where.replaceAll(" ", "-"), name = `Packing ${where}`, id = /id (\d+)/.exec(await planner(empty, "save", { text: `# ${name}\n\n- [ ] Passports\n- [ ] Walking shoes` }))[1], own = (await ask(empty, "note", { text: `Shopping ${where}\n\n- [ ] Milk`, shelf: 2, labels: ["planner", "constructor"] })).id;
  const page = await open(`${empty.url}/#all`, size), card = (title) => page.locator(".card", { hasText: title }), tag = (plug) => page.locator("#v-doc .onit .tag", { hasText: "planner", [plug ? "has" : "hasNot"]: page.locator(".plug") });
  await card(name).locator(".tag", { hasText: "planner" }).locator(".plug").waitFor(); await card(`Shopping ${where}`).locator(".tag", { hasText: "planner" }).waitFor();
  if (await card(`Shopping ${where}`).locator(".plug").count()) wrong("a name that was typed has a plug"); await shot(page, `app-cards-${said}`);
  // Nothing it can change till its label is put on, beside the one of theirs that's called the same.
  if (!(await planner(empty, "change", { id: String(own), new: "- [ ] Eggs" })).startsWith("Nothing was changed")) wrong("it changed what it may not");
  await card(`Shopping ${where}`).locator("> a").click(); await tag(false).waitFor(); await press(page, "Add a label"); await page.locator(".labels:not([hidden]) input").fill("plan");
  const row = page.locator(".labels:not([hidden]) .lrow", { hasText: "an app, it may change this" }); await row.locator(".plug").waitFor(); const { height: line } = await row.locator("span", { has: page.locator(".plug") }).first().boundingBox(); if (line > 30) wrong(`its name is broken, ${line} high`); await shot(page, `app-label-to-put-on-${said}`); await row.getByRole("button").first().click();
  await sees(page, "planner may change this from now on."); await tag(true).waitFor(); await tag(false).waitFor(); await shot(page, `app-label-on-${said}`);
  await planner(empty, "change", { id: String(own), old: "- [ ] Milk", new: "- [ ] Oat milk" }); await page.locator("#text", { hasText: "Oat milk" }).waitFor();
  await planner(empty, "change", { id: String(own), new: "- [ ] Eggs" }); await page.locator("#text", { hasText: "Eggs" }).waitFor();
  await act(page, "Earlier versions"); const old = page.locator(".vers .item"); await old.first().getByText(/^by planner/).waitFor(); await old.nth(1).getByText(/^by a person/).waitFor(); await old.nth(1).click(); await page.locator(".old", { hasText: "- [ ] Milk" }).waitFor(); await shot(page, `app-versions-${said}`);
  await press(page, "Bring it back"); await page.locator("#text", { hasText: /^Milk$/ }).waitFor();
  await tag(true).getByRole("button").click(); await sees(page, "planner can't change this any more."); await tag(true).waitFor({ state: "detached" }); await tag(false).waitFor();
  if (!(await planner(empty, "change", { id: String(own), new: "- [ ] Eggs" })).startsWith("Nothing was changed")) wrong("it still changes it");
  // On Mine its label changes nothing, and that's said.
  const diary = (await ask(empty, "note", { text: `Diary ${where}`, shelf: 0 })).id; await page.goto(`${empty.url}/#doc=${diary}`); await page.locator("#v-doc h1", { hasText: "Diary" }).waitFor(); await press(page, "Add a label"); await page.locator(".labels:not([hidden]) input").fill("planner"); await page.locator(".labels:not([hidden]) .lrow", { has: page.locator(".plug") }).getByRole("button").first().click(); await sees(page, "planner can't read what's on Mine, so it can't change this while it's here."); await page.goto(`${empty.url}/#doc=${own}`); await page.locator("#v-doc h1", { hasText: "Shopping" }).waitFor();
  // The button that undoes is one word, however narrow the page.
  await act(page, "Remove"); const undo = page.locator("#word button"); await undo.waitFor(); const { height } = await undo.boundingBox(); if (height > 40) wrong(`Undo is ${height} high`); await shot(page, `app-undo-${said}`);
  for (const each of [id, diary]) await ask(empty, `doc/${each}`, undefined, "DELETE");
});
await step("a label goes with all that has it: asked first, back with Undo or from Settings, each as one", async () => {
  const text = async (i) => planner(empty, "save", { text: `Idea ${i}\n\nA long walk.`, labels: ["ideas"] }); for (let i = 0; i < 3; i++) await text(i);
  await ask(empty, "add", { address: "https://github.com/example/tidepool", shelf: 1, labels: ["App:planner"] });
  const page = await open(`${empty.url}/#label=App:planner`), ideas = page.locator(".card", { hasText: "A long walk." }); await ideas.nth(2).waitFor(); await page.locator(".chosen .plug").waitFor();
  const away = async () => { await page.getByRole("button", { name: "Label: planner" }).click(); await page.getByRole("button", { name: "Remove it and all that has it" }).click(); };
  await away(); await sees(page, "3 notes can come back, from Settings, for 30 days. 1 repository can't, and would have to be added again by address."); await shot(page, "app-remove-all");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click(); await ideas.nth(2).waitFor();
  await away(); await press(page, "Remove 4 things"); await sees(page, "Removed. It's in Settings for 30 days."); await ideas.first().waitFor({ state: "detached" }); if ((await ask(empty, "labels")).labels.some((l) => l.name === "App:planner")) wrong("the label is still there");
  await press(page, "Undo"); await sees(page, "It's back."); await ideas.nth(2).waitFor();
  await ask(empty, "label?all=1&name=App:planner", undefined, "DELETE"); await ideas.first().waitFor({ state: "detached" });
  await page.goto(`${empty.url}/#settings`); const row = page.locator("#removed li", { hasText: "planner" }); await row.getByText("with 3 things that had it").waitFor(); await shot(page, "app-recently-removed");
  await row.getByRole("button", { name: "Bring it back" }).click(); await row.waitFor({ state: "detached" }); if ((await ask(empty, "things?label=App:planner")).things.length !== 3) wrong("some are missing");
});

// --- A large library ---------------------------------------------------------------------------------------------------------

const wide = await open(full.url);
await step("the front page: everything, the newest first, one kind of it, more as they scroll, and Back to the same place", async () => {
  await wide.locator(".card").nth(59).waitFor();
  await shot(wide, "everything");
  if ((await wide.locator("#places a").first().innerText()).replace(/\s+/g, " ") !== "Everything 102") wrong(await wide.locator("#places a").first().innerText());
  await wide.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await wide.locator(".card").nth(101).waitFor();
  await wide.locator(".card").nth(90).scrollIntoViewIfNeeded();
  const before = await place(wide), title = await wide.locator(".card h3").nth(90).innerText();
  await wide.locator(".card > a").nth(90).click();
  await wide.locator("#v-doc h1", { hasText: title }).waitFor();
  await wide.locator("#v-doc .back").click(); await wide.locator(".card").nth(90).waitFor(); await wide.waitForTimeout(150);
  if (JSON.stringify(await place(wide)) !== JSON.stringify(before)) wrong([before, await place(wide)]);
  // Also from Everything itself to somewhere else and back, and the other way round.
  for (const [there, back] of [["My apps", /^Everything/], ["Everything", /^My apps/]]) {
    await wide.evaluate(() => scrollTo(0, 700)); const at = await place(wide);
    await follow(wide, new RegExp(`^${there}`)); await wide.locator("#v-list h1", { hasText: there }).waitFor(); await wide.waitForTimeout(150); if ((await place(wide))[1] !== 0) wrong("it doesn't begin at the top");
    await wide.goBack(); await wide.locator("#places [aria-current]", { hasText: back }).waitFor(); await wide.waitForTimeout(200);
    if (JSON.stringify(await place(wide)) !== JSON.stringify(at)) wrong([there, at, await place(wide)]);
    await follow(wide, new RegExp(`^${there}`)); await wide.waitForTimeout(200);
  }
  await press(wide, /^Web pages/); await wide.waitForTimeout(300);
  if ((await wide.locator(".card").count()) !== 22 || (await wide.locator(".tile.page").count()) < 22) wrong(await wide.locator(".card").count());
  await shot(wide, "web-pages");
});
await step("results as you type, what a match lacks, and more places in one document", async () => {
  await wide.goto(full.url); await wide.locator("#q").pressSequentially("boiler pressure", { delay: 30 });
  await first(wide).locator("mark").first().waitFor();
  await wide.waitForTimeout(700);
  await sees(wide, "Without “boiler”");
  await shot(wide, "results");
  await wide.locator(".hit > .link").first().click();
  await wide.locator(".hit li a").first().waitFor();
  // However many letters were typed, and however fast, none is lost and it's one step back.
  await wide.goBack(); await wide.locator("#v-list:not([hidden]) .card").first().waitFor();
  await wide.locator("#q").evaluate((box) => { box.focus(); for (const letter of "marmalade") { box.value += letter; box.dispatchEvent(new InputEvent("input")); } });
  await first(wide).getByText("marmalade").first().waitFor(); if ((await wide.locator("#q").inputValue()) !== "marmalade") wrong(await wide.locator("#q").inputValue());
  await wide.goBack(); await wide.locator("#v-list:not([hidden]) .card").first().waitFor(); await wide.goForward(); await first(wide).waitFor();
});
await step("typed at once, on a slow machine, before there's anything to see: not a letter is lost", async () => {
  for (const [hash, text, enter] of [["", "boiler pressure"], ["#shelf=1", "marmalade"], ["#settings", "ferry"], ["", "How many tucks does nylon need?", true]]) {
    const page = await open("about:blank"), devtools = await page.context().newCDPSession(page);
    await devtools.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    // The server is as slow, so some letters come before it said anything, and some while the first list is on its way.
    await page.route(/api\/(state$|things)/, async (route) => { await new Promise((go) => setTimeout(go, 300)); await route.continue(); });
    await page.goto(`${full.url}/${hash}`, { waitUntil: "commit" }); await page.locator("#q").focus(); await page.keyboard.type(text, { delay: 40 });
    if (enter) { await page.keyboard.press("Enter"); await page.locator("#answer mark").waitFor(); await page.context().close(); continue; }
    await first(page).locator("mark").first().waitFor({ timeout: 30_000 }); await page.waitForTimeout(1200);
    if ((await page.locator("#q").inputValue()) !== text || (await place(page))[0] !== `#q=${text.replace(" ", "+")}`) wrong([hash, await page.locator("#q").inputValue(), await place(page)]);
    await page.goBack(); await page.locator(hash === "#settings" ? "#v-settings:not([hidden])" : "#v-list:not([hidden]) .card").first().waitFor(); await page.context().close();
  }
});
await step("arrow keys and Enter, opened at the spot, from place to place, and back to the same result", async () => {
  await wide.locator("#q").focus();
  for (const key of ["ArrowDown", "ArrowDown", "ArrowDown", "Enter"]) await wide.keyboard.press(key);
  await wide.waitForURL(/#doc=/);
  const lit = wide.locator(".lit mark").first(), seen = async () => { await lit.waitFor(); await wide.waitForTimeout(500); const { y } = await lit.boundingBox(); if (y < 124 || y > 860) wrong(`the passage is off the screen, at ${y}`); };
  await seen(); await shot(wide, "opened-at-the-spot");
  const at = await wide.locator("#stn").innerText();
  await press(wide, "Next match"); await seen();
  if ((await wide.locator("#stn").innerText()) === at) wrong("it stands still");
  await wide.keyboard.press("p"); await seen();
  await follow(wide, "Back"); await first(wide).waitFor(); await wide.waitForTimeout(200);
  if (!(await wide.locator(".hit").nth(2).evaluate((li) => li.contains(document.activeElement)))) wrong("the keyboard is somewhere else");
});
await step("a long document is as long as its scrollbar says, and its end is one key away", async () => {
  const page = await open(empty.url, WIDE), long = Array.from({ length: 6000 }, (_, i) => `Line ${i + 1} of the long one. ${"It goes on about nothing in particular. ".repeat(3)}`).join("\n\n");
  const { id } = await (await fetch(`${empty.url}/api/file?name=long.txt&shelf=0`, { method: "POST", body: long })).json();
  await page.goto(`${empty.url}/#doc=${id}`); await page.locator("#text", { hasText: "Line 40 of" }).waitFor({ timeout: 30_000 });
  await page.keyboard.press("End"); await page.locator("#text", { hasText: "Line 6000 of" }).waitFor();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 2)); await page.waitForTimeout(600);
  const middle = await page.evaluate(() => Number(/Line (\d+)/.exec(document.elementFromPoint(700, 450).textContent)?.[1]));
  if (!(middle > 2000 && middle < 4000)) wrong(`halfway down stands line ${middle}`);
});
await step("by meaning, with none of the words; and nothing found says so", async () => {
  await wide.goto(`${full.url}/#q=daughter`); await wide.locator(".hit", { hasText: "Pip" }).getByText("Found by its meaning").first().waitFor();
  await wide.goto(`${full.url}/#q=zymurgy`); await sees(wide, "Nothing about “zymurgy”"); await shot(wide, "nothing");
  await follow(wide, "Write a note about it"); if ((await wide.locator("#note").inputValue()) !== "zymurgy") wrong("the word is lost"); await wide.locator("#note").fill("");
});
const night = await open(full.url, { ...PHONE, colorScheme: "dark" });
const question = async (words) => { await night.locator("#q").fill(words); await night.keyboard.press("Enter"); };
await step("a question: the library's own sentence in its place, and nothing the model made up", async () => {
  await question("How many tucks does nylon need?");
  await night.locator("#answer mark", { hasText: "Nylon and polyester are slippery and need five." }).waitFor();
  await sees(night, "Word for word from what's in here.");
  if (await night.locator("#answer").getByText("licence").count()) wrong("it shows what's in no passage");
  await shot(night, "ask");
  // One kind of it, one of those opened, and back to the same.
  await press(night, /^Files/); await night.waitForTimeout(300); const some = await night.locator(".hit").count();
  await night.locator(".hit > a").first().click(); await night.locator("#v-doc h1").waitFor(); await night.goBack(); await night.locator("#answer mark").waitFor(); await night.waitForTimeout(600);
  if ((await night.locator(".hit").count()) !== some || !/Files/.test(await night.locator("#kinds [aria-pressed=true]").innerText())) wrong("it's another list");
  await question("What are the adult subs for the 2026 season?");
  await night.locator("#answer mark", { hasText: "Agreed adult £92, family £150, junior £20, no increase for juniors." }).waitFor();
  // Words that aren't a question can be asked too.
  await question("adult subs 2024"); await night.waitForTimeout(400); if (await night.locator("#answer li").count()) wrong("it asked by itself");
  await press(night, /^Get an answer/); await sees(night, "It isn't in here."); await shot(night, "not-in-here");
});
await step("no word from the model for a while, and then the answer", async () => {
  await question("How many tucks does nylon need, please?");
  await sees(night, /Reading the \d+ passages/);
  await sees(night, "No word from the model yet. It may still be reading, or waiting its turn behind another chat.");
  await night.locator("#answer mark", { hasText: "Nylon and polyester are slippery and need five." }).waitFor();
  await sees(night, "Word for word from what's in here.");
  if (await night.getByText("No word from the model yet").count()) wrong("it still says that it's waiting");
});
await step("a page moved from its card: nothing happens till the shelf is chosen and Move is pressed. Undone, and removed", async () => {
  await wide.goto(`${full.url}/#shelf=1&kind=page`);
  const card = wide.locator(".card", { hasText: "eye splice" }), doing = async (name) => { await card.hover(); await card.getByRole("button", { name: /^More for/ }).click(); await card.getByRole("button", { name, exact: true }).click(); };
  await doing("Move");
  const dialog = wide.getByRole("dialog"); await shot(wide, "move");
  if (!(await dialog.getByRole("button", { name: "Move" }).isDisabled())) wrong("it moves to where it is");
  await dialog.getByText("Everyone at home, and the apps that talk to them").click(); await dialog.getByRole("button", { name: "Move to The house" }).click();
  await sees(wide, "Moved to The house."); await card.waitFor({ state: "detached" });
  await press(wide, "Undo"); await sees(wide, "Moved back to My apps."); await card.waitFor();
  await doing("Remove"); await dialog.getByRole("button", { name: "Remove" }).click(); await sees(wide, "Removed."); await card.waitFor({ state: "detached" });
});
await step("links from 0.2.0 lead somewhere sensible", async () => {
  expected.push(/404/);
  const { sources } = await ask(full, "state"), id = (kind) => sources.find((s) => s.kind === kind && s.docs).id;
  for (const [old, view, words] of [["#shelves", "list", "Everything"], ["#ask", "find", ""], ["#add&on=2", "write", ""], [`#docs=${id("notes")}`, "list", "My apps"], [`#docs=${id("page")}`, "doc", ""], [`#q=&source=${id("repo")}`, "find", ""], ["#doc=999", "doc", "It isn't in here"], ["#nonsense", "list", "Everything"]]) {
    await wide.goto("about:blank"); await wide.goto(`${full.url}/${old}`); await wide.locator(`#v-${view}:not([hidden]) h1`, { hasText: words }).first().waitFor({ state: "attached" });
  }
});
await step("on a phone and a desk, in every view, the shelves and Add are there and nothing runs off the side", async () => {
  const { things } = await ask(full, "things"), repo = (await ask(full, "things?kind=repo")).things[0].source;
  for (const size of [PHONE, { ...PHONE, viewport: { width: 320, height: 640 } }, WIDE, { viewport: { width: 800, height: 700 } }]) {
    const page = await open(full.url, size);
    for (const hash of ["", "#shelf=2", "#q=boiler", "#label=nobody", `#doc=${things[0].id}`, `#doc=${things.at(-1).id}`, `#docs=${repo}`, "#add", "#add&as=link", "#add&as=files", "#settings"]) {
      await page.goto("about:blank"); await page.goto(`${full.url}/${hash}`); await page.locator("#places a").first().waitFor(); await page.waitForTimeout(250);
      const [there, over] = await page.evaluate(() => [[...document.querySelectorAll("#places a, #to-add")].filter((a) => { const { top, bottom, width } = a.getBoundingClientRect(); return width && top >= 0 && bottom <= innerHeight; }).length, document.documentElement.scrollWidth - screen.width]);
      if (there !== 5 || over > 0) wrong([size.viewport.width, hash, there, over]);
    }
  }
});

// --- Who can read what -------------------------------------------------------------------------------------------------------

const home = await serve("empty"), desk = await open(home.url), hand = await open(home.url, PHONE), notes = {};
for (const [name, shelf, text] of [["bins", 2, "Bins\n\nThe bins go out on Tuesday."], ["pay", 0, "Payslip\n\nThe salary went up to 4,120."], ["work", 1, "Server\n\nThe rack is behind the door."]]) notes[name] = (await ask(home, "note", { text, shelf })).id;
expected.push(/403/); // from here on some things aren't there for everyone
await step("with no password it says who can read it all, and one tap leads to setting one", async () => {
  await sees(desk, "No password yet"); await sees(hand, "No password yet, so anyone on your network can read this.");
  await follow(desk, /^Mine/); await sees(desk, "For what only you should read.");
  await hand.goto(`${home.url}/#doc=${notes.pay}`); await sees(hand, "The salary went up");
  await follow(desk, /^No password yet/);
  await desk.locator("#password").fill("eucalyptus"); await desk.keyboard.press("Enter");
  await sees(desk, /^This device is signed in, so it shows everything/); await shot(desk, "signed-in");
  await follow(desk, /^Mine/); await desk.locator(".card", { hasText: "Payslip" }).waitFor();
  if (await desk.locator("#no-password").isVisible()) wrong("it still says there's none");
});
await step("the other device is shut out at once, from what it was looking at too", async () => {
  await sees(hand, "It isn't in here");
  if (await hand.getByText("salary").filter({ visible: true }).count()) wrong("it still shows it");
  for (const hash of ["", "#shelf=0", "#shelf=2"]) { await hand.goto(`${home.url}/${hash}`); await hand.locator(".card", { hasText: "Bins" }).waitFor(); if (JSON.stringify(await cards(hand)) !== '["Bins"]') wrong(await cards(hand)); }
  if ((await hand.locator("#places a").allInnerTexts()).join().trim() !== "The house") wrong("it shows more than The house");
  await shot(hand, "the-house-phone");
  await hand.goto(`${home.url}/#q=salary`); await sees(hand, "Nothing about “salary”");
});
await step("someone who isn't signed in puts something on The house, and nobody asks them for a shelf", async () => {
  await follow(hand, "Add");
  await hand.locator("#note").fill("Plumber\n\nPriya, she knows the boiler.");
  if (await hand.locator("#shelf").count()) wrong("it asks for a shelf");
  await shot(hand, "add-to-the-house");
  await press(hand, "Save");
  await hand.locator("#text", { hasText: "knows the boiler" }).waitFor();
  await press(hand, /^More for/); if (await hand.getByRole("button", { name: "Move", exact: true }).filter({ visible: true }).count()) wrong("it can be moved");
});
await step("moved while someone else reads it, and back with Undo", async () => {
  await hand.goto(`${home.url}/#doc=${notes.bins}`); await sees(hand, "The bins go out on Tuesday.");
  await desk.goto(`${home.url}/#doc=${notes.bins}`); await shot(desk, "a-note");
  await press(desk, "Move", { exact: true }); await desk.getByRole("dialog").getByText("Only you").click(); const from = Date.now(); await press(desk, "Move to Mine");
  await sees(desk, "Moved to Mine."); await desk.locator("#v-doc .meta", { hasText: "Mine" }).waitFor();
  await sees(hand, "It isn't in here");
  if (Date.now() - from > 1500) wrong(`it took ${Date.now() - from} ms`);
  await shot(desk, "moved");
  if ((await door(home, "search", { query: "bins" })).passages.length) wrong("the house's door still has it");
  await press(desk, "Undo"); await sees(desk, "Moved back to The house.");
  await hand.goto(`${home.url}/#q=bins`); await first(hand).getByText("Tuesday").waitFor();
});
await step("signed out, nobody reads the name of a label on Mine, what a note said there, or what was removed there", async () => {
  const mine = (path, body, method = "POST") => desk.evaluate(([path, body, method]) => fetch(`api/${path}`, { method, body: body && JSON.stringify(body) }).then((r) => r.json()), [path, body, method]);
  await mine("label", { doc: notes.pay, name: "lawyer", on: true }); await mine("label", { doc: notes.bins, name: "chores", on: true });
  const { id } = await mine("note", { text: "Present\n\nA kite for Joe.", shelf: 0 }); await mine(`note/${id}`, { text: "Joe\n\nHis birthday is on Friday." }); await mine(`doc/${id}`, { shelf: 2 });
  await hand.goto(`${home.url}/#shelf=2`); await hand.locator(".card", { hasText: "birthday" }).waitFor(); await hand.getByRole("button", { name: "Label", exact: true }).click(); await hand.locator(".labels:not([hidden]) .item").first().waitFor();
  if ((await hand.locator(".labels:not([hidden]) .item").allInnerTexts()).join().replace(/\s+/g, " ") !== "chores 1") wrong(await hand.locator(".labels:not([hidden]) .item").allInnerTexts()); await shot(hand, "labels-signed-out"); await hand.keyboard.press("Escape");
  await hand.locator(".card > a", { hasText: "birthday" }).click(); await hand.locator("#v-doc:not([hidden]) h1", { hasText: "Joe" }).waitFor(); await act(hand, "Earlier versions"); await sees(hand, /^Nothing yet/); await press(hand, "Close");
  await desk.goto(`${home.url}/#doc=${id}`); await act(desk, "Earlier versions"); await desk.locator(".old", { hasText: "A kite for Joe" }).waitFor(); await press(desk, "Close");
  // What they remove themselves they can undo, without being sent to settings they don't have.
  await act(hand, "Remove"); await sees(hand, /^Removed\.$/); await press(hand, "Undo"); await sees(hand, "It's back."); await hand.locator(".card", { hasText: "birthday" }).waitFor(); await mine(`doc/${id}`, undefined, "DELETE");
  await desk.evaluate((id) => fetch(`api/label`, { method: "POST", body: JSON.stringify({ doc: id, name: "chores", on: false }) }), notes.bins);
});
await step("the shelf changed beside Save moves it", async () => {
  await desk.goto(`${home.url}/#doc=${notes.work}`); await follow(desk, "Edit"); await onto(desk, 0); await press(desk, "Save");
  await sees(desk, "Moved to Mine."); if ((await desk.evaluate((id) => fetch(`api/doc/${id}`).then((r) => r.json()), notes.work)).shelf !== 0) wrong("it's where it was");
});
await step("wrong password, right password, and signing out", async () => {
  await hand.goto(home.url); await follow(hand, "Sign in");
  await hand.locator("#password").fill("wombat"); await press(hand, "Show");
  await shot(hand, "sign-in-phone");
  await hand.locator("#v-settings .solid").click(); await sees(hand, "That isn't the password.");
  await hand.locator("#password").fill("eucalyptus"); await hand.locator("#v-settings .solid").click();
  await sees(hand, "Signed in. You'll stay signed in on this device."); await hand.locator(".card", { hasText: "Payslip" }).waitFor();
  await hand.goto(`${home.url}/#q=salary`); await first(hand).getByText("went up").waitFor();
  await hand.reload(); await first(hand).getByText("went up").waitFor();
  await shot(hand, "results-phone");
  await hand.locator(".top .gear").click(); await press(hand, "Sign out"); await sees(hand, "Signed out. This device shows The house now.");
  await hand.locator("#v-list h1", { hasText: "The house" }).waitFor();
});
await step("signing out asks about what isn't saved, and then nothing of it is left for whoever comes next", async () => {
  const add = async () => { await follow(desk, "Add"); await desk.locator("#v-write:not([hidden]) #note").waitFor(); }, begin = async () => { await follow(desk, /^Mine/); await desk.locator("#v-list h1", { hasText: "Mine" }).waitFor(); await add(); await desk.locator("#note").fill("The present is behind the boiler."); }, left = () => desk.evaluate(() => Object.entries(sessionStorage).join());
  await desk.goto(`${home.url}/#doc=${notes.pay}&edit`); await desk.locator("#note").fill("Payslip\n\nIt went up again."); await begin();
  await follow(desk, "Settings"); await press(desk, "Sign out"); await sees(desk, "Throw away what isn't saved?"); await shot(desk, "sign-out");
  await desk.getByRole("dialog").getByRole("button", { name: "Cancel" }).click(); await add(); if (!(await desk.locator("#note").inputValue())) wrong("it's gone without a yes");
  await follow(desk, "Settings"); await press(desk, "Sign out"); await desk.getByRole("dialog").getByRole("button", { name: "Sign out" }).click(); await sees(desk, "Signed out. This device shows The house now.");
  await add();
  if (await desk.locator("#note").inputValue() || await left()) wrong([await desk.locator("#note").inputValue(), await left()]);
  if (await desk.getByText(/present|Payslip/).count()) wrong("it still stands somewhere in the page");
  // What's begun as a guest is still there once signed in, and with nothing unsaved it doesn't ask.
  await desk.locator("#note").fill("The plumber is Priya."); const enter = async () => { await follow(desk, "Sign in"); await desk.locator("#password").fill("eucalyptus"); await desk.keyboard.press("Enter"); await sees(desk, "Signed in."); };
  await enter(); await add(); if ((await desk.locator("#note").inputValue()) !== "The plumber is Priya." || (await desk.locator("#shelf").inputValue()) !== "2") wrong("the guest's words are gone"); await desk.locator("#note").fill("");
  await follow(desk, "Settings"); await press(desk, "Sign out"); await desk.locator("#v-list h1", { hasText: "The house" }).waitFor(); await enter();
  // Signed out from another device, by a new password there: hidden from whoever comes next, and back for the one who wrote it.
  await begin(); const cookie = (await desk.context().cookies()).map(({ name, value }) => `${name}=${value}`).join("; ");
  await fetch(`${home.url}/api/password`, { method: "POST", headers: { cookie }, body: JSON.stringify({ password: "banksia" }) });
  await sees(desk, "What you wrote comes back when you sign in again."); if (await desk.locator("#note").inputValue()) wrong("it shows what was written");
  await follow(desk, "Sign in"); await desk.locator("#password").fill("banksia"); await desk.keyboard.press("Enter"); await sees(desk, "Signed in."); await add();
  if ((await desk.locator("#note").inputValue()) !== "The present is behind the boiler." || (await desk.locator("#shelf").inputValue()) !== "0") wrong("the words are gone"); await desk.locator("#note").fill("");
});
await step("About this home: written by anyone at home, never too long, at the house's door at once, and read where it stands", async () => {
  await hand.goto(home.url); await follow(hand, "Write it");
  await hand.locator("#note").waitFor(); await shot(hand, "about-phone");
  await hand.locator("#note").fill("x".repeat(1507));
  await sees(hand, "7 characters too many");
  if (!(await hand.getByRole("button", { name: "Save" }).isDisabled())) wrong("it can be saved");
  await hand.locator("#note").fill("Ada likes to be called Captain. The cat is Ottoline.");
  await press(hand, "Save");
  await hand.locator("#house .say", { hasText: "Ada likes to be called Captain." }).waitFor();
  if ((await door(home, "about")).text !== "Ada likes to be called Captain. The cat is Ottoline.") wrong("the door doesn't have it");
  if ((await cards(hand)).length !== 2) wrong(await cards(hand));
});
await step("Remembered: a line comes in while it's looked at, is put right, and taken away", async () => {
  await sees(hand, /What you ask an app to remember comes here/);
  await door(home, "remember", { text: "The bins go out on Thursday.", heard: "remember the bins go out on Thursday" });
  await hand.locator("#house li", { hasText: "Thursday" }).click();
  await sees(hand, "What was heard: “remember the bins go out on Thursday”"); await shot(hand, "told-phone");
  await follow(hand, "Edit"); await hand.locator("#note").fill("The bins go out on Tuesday."); await hand.keyboard.press("Enter");
  await hand.locator("#v-doc h1", { hasText: "Tuesday." }).waitFor();
  if ((await door(home, "search", { query: "bins thursday" })).passages.some((p) => p.kind === "told" && /Thursday/.test(p.text))) wrong("the old one is still there");
  for (const day of ["Monday", "Friday", "Sunday"]) await door(home, "remember", { text: `Nobody comes on ${day}.` });
  await hand.locator("#places a").click(); await follow(hand, "See all 4"); await hand.locator("#docs li", { hasText: "Tuesday." }).click();
  await press(hand, /^More for/); await press(hand, "Remove"); await sees(hand, "Removed.");
  await hand.locator("#docs li").nth(2).waitFor(); if (await hand.locator("#docs li", { hasText: "Tuesday." }).count()) wrong("it's still there");
});

// The page alone, as any file server gives it: no API answers.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const files = createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try { const body = readFileSync(join(here, "../src", path.endsWith("/") ? `${path}index.html` : path)); res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html" }).end(body); } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((done) => files.once("listening", done));
const table = await open(`http://127.0.0.1:${files.address().port}/public/?source=sample#shelf=2`);
await step("?source=sample, with no server behind it: the house, a note, and what someone else would see", async () => {
  await sees(table, "Ada and Joe live here with Pip"); await sees(table, "The bins go out on Wednesday evening."); await shot(table, "sample-house");
  await follow(table, "Add"); await table.locator("#note").fill("Plumber\nPriya knows the boiler."); await table.keyboard.press("Control+Enter"); await sees(table, "Saved to The house.");
  await follow(table, "The house"); await table.locator(".card", { hasText: "Priya knows" }).waitFor();
  // One repository after another, each with its own files.
  for (const [name, file] of [["example/heating-watch", "docs/alerts.md"], ["example/slipway", "docs/restore.md"]]) { await follow(table, /^My apps/); await table.locator(".card > a", { hasText: name }).click(); await table.locator("#docs li", { hasText: file }).waitFor(); }
  await follow(table, "Settings"); await press(table, "Sign out"); await sees(table, "Signed out. This device shows The house now.");
  await table.locator("#q").fill("mooring"); await sees(table, "Nothing about “mooring”");
});
const sample = await open(`http://127.0.0.1:${files.address().port}/public/?source=sample`, PHONE);
await step("the sample on a phone: found, and opened at the spot", async () => {
  await sample.locator("#q").fill("boiler pressure");
  await first(sample).locator("mark").first().waitFor();
  await sample.waitForTimeout(500);
  await shot(sample, "sample-phone");
  await sample.locator(".hit > a", { hasText: "Harland" }).click();
  await sample.locator("#v-doc .lit mark").first().waitFor();
});

console.log(errors.length ? `console: ${errors.join("\n")}` : "nothing on the console");
await browser.close();
files.close();
for (const child of running) child.kill("SIGTERM");
process.exit(failed || errors.length ? 1 : 0);
