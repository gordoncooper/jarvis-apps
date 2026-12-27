import { afterAll, beforeAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VERSION } from "../src/config.ts";
import { makeHostileFiles, pdfForm, pdfOf } from "./hostile.ts";
import { start, type Recall } from "./stage.ts";

// What becomes of a file, from dropping it in to finding a word of it. hostile-run.ts has many more of them.
let recall: Recall;
const folder = mkdtempSync(join(tmpdir(), "recall-read-"));
beforeAll(async () => { recall = await start(); });
afterAll(async () => { await recall.stop(); rmSync(folder, { recursive: true }); });
const put = async (name: string, body: Blob, to = recall) => { const { id } = await to.ask(`/api/file?name=${encodeURIComponent(name)}`, body); await to.settle(); return to.ask(`/api/doc/${id}`); };
const finds = async (q: string) => (await recall.find(q)).results.filter((r: any) => !r.missing.length).length;

test("good ones are read, and the rest say why not", async () => {
  const files = await makeHostileFiles(folder, ["some-pages-without-text.pdf", "drawing.pdf", "random.pdf", "password.pdf", "truncated.docx", "good.docx", "empty.md", "lines-60mb.txt", "bomb.docx"]);
  const became = new Map<string, any>();
  for (const f of files) {
    const doc = await put(f.name, Bun.file(f.path));
    became.set(f.name, doc);
    for (const word of f.expect === "refused" ? [] : [f.needle, ...(f.needles ?? [])]) if (word) expect([f.name, word, await finds(word)]).toEqual([f.name, word, 1]);
    for (const word of f.decoys ?? []) expect([f.name, word, await finds(word)]).toEqual([f.name, word, 0]);
  }
  const says = (name: string) => { const { state, problem, note } = became.get(name); return `${state}: ${problem}${note}`; };
  expect(says("some-pages-without-text.pdf")).toBe("ready: No text on pages 5, 11, 17, 23, 29, 35: they're pictures.");
  expect(says("drawing.pdf")).toStartWith("failed: It's a picture of a page, with no text in it.");
  expect(says("random.pdf")).toBe("failed: It's named .pdf, but it isn't a PDF.");
  expect(says("password.pdf")).toStartWith("failed: It's locked with a password.");
  expect(says("truncated.docx")).toBe("failed: It's named .docx, but it isn't a whole Word file.");
  expect(says("good.docx")).toBe("ready: ");
  expect(says("empty.md")).toBe("failed: The file is empty.");
  expect(says("lines-60mb.txt")).toBe("ready: Only the first 16 MB of 60 MB was read.");
  expect(says("bomb.docx")).toStartWith("ready: Only the first part was read");
}, 120_000);

test("a PDF without what's printed on every page, but with what only looks like it", async () => {
  const pages = Array.from({ length: 6 }, (_, i) => `Harland 24i manual\nRoom ${[3, 14, 9, 21, 2, 8][i]}\nThe wombat of page ${i + 1} sleeps here.\nIt wakes at ${i + 5}.\nAnd so on.\nHobbs & Co, page ${i + 1} of 6`);
  const { id, bytes, title } = await put("rooms.pdf", new Blob([pdfOf(pages)]));
  const text = (await recall.ask(`/api/doc/${id}`)).text.map((p: any) => p.text).join("");
  expect([title, bytes > 1000, text.match(/Harland/g).length, text.match(/Hobbs/g).length, text.match(/Room \d+/g).length]).toEqual(["rooms.pdf", true, 2, 2, 6]);
  // A room at the very top changes from page to page, and not as the pages do, so it stays.
  const top = await put("tops.pdf", new Blob([pdfOf(pages.map((p) => p.split("\n").slice(1).join("\n")))]));
  expect(top.text.map((p: any) => p.text).join("").match(/Room \d+/g)).toHaveLength(6);
}, 30_000);

test("a form comes in with what was filled in, each answer after its question", async () => {
  const form = pdfForm([["Name:", 60, 740], ["Date:", 300, 740], ["I was at home", 80, 700], ["The door was locked", 80, 675], ["Signed below.", 60, 500]],
    [["text", "Ottilie Brandvold", 100, 740], ["text", "3 May 2026", 335, 740], ["box", "Yes", 60, 700], ["box", "Off", 60, 675], ["typed", "Policy 7781 typed on", 60, 600]]);
  const { id } = await put("claim.pdf", new Blob([form]));
  const text = (await recall.ask(`/api/doc/${id}`)).text.map((p: any) => p.text).join("").replace(/\s+/g, " ").trim();
  expect(text).toBe("Name: Ottilie Brandvold Date: 3 May 2026 ☑ I was at home ☐ The door was locked Policy 7781 typed on Signed below.");
  expect(await finds("Brandvold")).toBe(1);
});

test("a letter from before UTF-8 keeps its accents, and one nobody can be sure of says so", async () => {
  const old = await put("brief.txt", new Blob([Buffer.from("Hiermit kündige ich fristgemäß. Mit freundlichen Grüßen aus München, Änne Öörlund", "latin1")]));
  expect([old.text[0].text, old.note, await finds("München")]).toEqual(["Hiermit kündige ich fristgemäß. Mit freundlichen Grüßen aus München, Änne Öörlund", "", 1]);
  const cyrillic = await put("pismo.txt", new Blob([Uint8Array.from("Привет, ключи у соседа.", (c) => { const n = c.codePointAt(0)!; return n > 1000 ? n - 848 : n; })]));
  expect(cyrillic.note).toContain("Some letters may be wrong");
});

test("a page keeps the sections whose headings only sound like clutter", async () => {
  const doc = await put("guide.html", new Blob([`<title>Guide</title><main><h1>Guide</h1><p>${"The workshop is behind the hall. ".repeat(12)}</p><section id="sharing-the-workshop"><h2>Sharing the workshop</h2><p>The lathe is shared by two at most.</p></section><section id="social-evenings"><h2>Social evenings</h2><p>Every second Friday.</p></section><div class="cookie-banner"><p>We use cookies.</p></div></main>`]));
  const text = doc.text.map((p: any) => p.text).join("");
  expect(["lathe", "second Friday", "cookies"].map((w) => text.includes(w))).toEqual([true, true, false]);
});

test("one that takes too long is stopped, and what broke Recall three times isn't tried again", async () => {
  const quick = await start({ RECALL_CHILD_MS: "400" });
  try {
    const [book] = await makeHostileFiles(folder, ["5000-pages.pdf"]);
    const doc = await put("book.pdf", Bun.file(book!.path), quick);
    expect(`${doc.problem}${doc.note}`).toMatch(/took too long/);
    // Taken out while it's being read, it's in nobody's way.
    const { id } = await quick.ask("/api/file?name=again.pdf", Bun.file(book!.path));
    await quick.ask(`/api/doc/${id}`, undefined, "DELETE");
    expect((await put("small.txt", new Blob(["The numbat."]), quick)).state).toBe("ready");
    for (let i = 0; i < 40 && (await quick.ask(`/api/docs?source=${(await quick.source("files")).id}`)).total > 2; i++) await Bun.sleep(50);
    expect((await quick.ask(`/api/docs?source=${(await quick.source("files")).id}`)).total).toBe(2);
    await quick.stop();
    const db = new Database(join(quick.data, "recall.db"));
    db.query("UPDATE docs SET state = 'reading', tries = 3, problem = '', note = '' WHERE id = ?").run(doc.id);
    db.close();
    const again = await start({}, quick.data);
    try { await again.settle(); expect((await again.ask(`/api/doc/${doc.id}`)).problem).toContain("broke down three times"); } finally { await again.stop(); }
  } finally { await quick.stop(); }
}, 60_000);

test("the page keeps to itself, and the version is one", async () => {
  const { headers } = await fetch(recall.url);
  expect([headers.get("content-security-policy")?.startsWith("default-src 'none'; script-src 'self';"), headers.get("x-frame-options")]).toEqual([true, "DENY"]);
  expect((await Bun.file(join(import.meta.dir, "../../VERSION")).text()).trim()).toBe(VERSION);
});
