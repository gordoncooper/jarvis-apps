import { afterAll, beforeAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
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
  const files = await makeHostileFiles(folder, ["some-pages-without-text.pdf", "drawing.pdf", "random.pdf", "password.pdf", "truncated.docx", "good.docx", "lines-60mb.txt", "bomb.docx"]);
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
  expect(says("lines-60mb.txt")).toBe("ready: Only the first 16 MB of 60 MB was read.");
  expect(says("bomb.docx")).toStartWith("ready: Only the first part was read");
}, 120_000);

test("what Recall can't read by its kind is turned away at the door, and nothing of it is kept", async () => {
  const bytes = (start: string, size = 9000) => new Blob([Uint8Array.from({ length: size }, (_, i) => (i < start.length ? start.charCodeAt(i) : (i * 37) % 251))]), before = await recall.ask("/api/state"), send = async (name: string, body: Blob): Promise<string> => (await recall.ask(`/api/file?name=${encodeURIComponent(name)}`, body)).error;
  for (const [name, start, said] of [["cat.jpg", "\xff\xd8\xff\xe0", "pictures"], ["cat.png", "\x89PNG\r\n\x1a\n", "pictures"], ["cat.heic", "\0\0\0\x18ftypheic", "pictures"], ["cat.webp", "RIFF\x10\0\0\0WEBPVP8 ", "pictures"], ["scan.tif", "II*\0", "pictures"], ["cat.md", "GIF89a", "pictures"],
    ["talk.mp3", "ID3\x04\0", "sound or video"], ["talk.mp3", "\xff\xfb\x90", "sound or video"], ["talk.m4a", "\0\0\0\x20ftypM4A ", "sound or video"], ["talk.wav", "RIFF\x10\0\0\0WAVEfmt ", "sound or video"], ["trip.mov", "\0\0\0\x14ftypqt  ", "sound or video"], ["trip.webm", "\x1aE\xdf\xa3", "sound or video"],
    ["all.zip", "PK\x03\x04", "It's an archive."], ["all.tar.gz", "\x1f\x8b\x08", "It's an archive."], ["all.7z", "7z\xbc\xaf\x27\x1c", "It's an archive."], ["old.doc", "\xd0\xcf\x11\xe0", "It's an old Word file"], ["sums.xls", "\xd0\xcf\x11\xe0", "this kind of document yet. Save it as PDF"], ["sums.xlsx", "PK\x03\x04", "this kind of document yet. Save it as PDF"], ["font.ttf", "\0\x01\0\0", "this kind of file"]] as const) {
    const error = await send(name, bytes(start));
    expect([name, error?.startsWith("Not saved. "), error?.includes(said)]).toEqual([name, true, true]);
  }
  expect([await send("nothing.md", new Blob([])), await send("film.mp4", bytes("\0\0\0\x18ftypmp42", 3_000_000))]).toEqual(["Not saved. The file is empty.", "Not saved. Recall can't read sound or video."]);
  // Nothing of them is there, in the library or on the disk.
  const after = await recall.ask("/api/state");
  expect([after.docs, readdirSync(join(recall.data, "parts")), readdirSync(join(recall.data, "files")).length]).toEqual([before.docs, [], new Set((new Database(join(recall.data, "recall.db"), { readonly: true }).query("SELECT file FROM docs WHERE file <> ''").all() as { file: string }[]).map((d) => d.file)).size]);
  // And a text that only begins like one of them is a text.
  for (const [name, text] of [["pk.txt", "PK Fire is the numbat's best move."], ["id3.txt", "ID3 tags, explained by a bandicoot."], ["bm.txt", "BM, as the potoroo says."], ["utf16.txt", "\ufeffThe bettong writes in UTF-16."]] as const) {
    const body = name === "utf16.txt" ? new Blob([Uint8Array.from(Buffer.from(text, "utf16le"))]) : new Blob([text]);
    expect([name, (await put(name, body)).state]).toEqual([name, "ready"]);
  }
});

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
