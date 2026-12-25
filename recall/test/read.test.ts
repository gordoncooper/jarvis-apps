import { afterAll, beforeAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { VERSION } from "../src/config.ts";
import { makeHostileFiles, pdfOf } from "./hostile.ts";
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

test("one that takes too long is stopped, and what broke Recall three times isn't tried again", async () => {
  const quick = await start({ RECALL_CHILD_MS: "400" });
  try {
    const [book] = await makeHostileFiles(folder, ["5000-pages.pdf"]);
    const doc = await put("book.pdf", Bun.file(book!.path), quick);
    expect(`${doc.problem}${doc.note}`).toMatch(/took too long/);
    await quick.stop();
    const db = new Database(join(quick.data, "recall.db"));
    db.run("UPDATE docs SET state = 'reading', tries = 3, problem = '', note = ''");
    db.close();
    const again = await start({}, quick.data);
    try { await again.settle(); expect((await again.ask(`/api/doc/${doc.id}`)).problem).toContain("broke down three times"); } finally { await again.stop(); }
  } finally { await quick.stop(); }
}, 60_000);

test("the page keeps to itself, and the version is one", async () => {
  const { headers } = await fetch(recall.url);
  expect([headers.get("content-security-policy")?.startsWith("default-src 'none'; script-src 'self';"), headers.get("x-frame-options")]).toEqual([true, "DENY"]);
  expect((await Bun.file(join(import.meta.dir, "../VERSION")).text()).trim()).toBe(VERSION);
});
