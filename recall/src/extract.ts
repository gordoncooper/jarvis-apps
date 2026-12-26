// The child that reads what it's handed: a file, a page or a repository's archive, given as a path, never trusted.
// It has its own memory limit and is killed when it takes too long, so the worst file costs itself and nothing else.
// It writes one JSON line per thing found, so what was read before it stopped is kept.

import { createReadStream } from "node:fs";
import { createGunzip, createInflateRaw, createBrotliDecompress, createInflate } from "node:zlib";
import { MAX_PAGE, MAX_REPO_FILE, MAX_REPO_FILES, MAX_REPO_TEXT, MAX_TEXT, MAX_UNPACKED, Unreadable } from "./config.ts";
import { readHtml } from "./html.ts";
import { decoded } from "./net.ts";
import { clean, Outline, split, typeOf, type Piece, type Type } from "./pieces.ts";

export type Row = [text: string, trail: string, loc: number, at: number];
export type Line =
  | { doc: { key: string; title: string; type: Type; hash: string; bytes: number } }
  | { rows: Row[] }
  | { end: { outline: string; lines: number; note: string } }
  | { here: string[] }
  | { total: number }
  | { skipped: Record<string, number>; examples: Record<string, string[]>; note: string; again: boolean }
  | { problem: string };

const mb = (n: number) => `${Math.max(1, Math.round(n / 1048576))} MB`;

// --- Text -----------------------------------------------------------------------------------------------------------

let unsure = false;
/** Bytes to text: its byte order mark, else what it says it is, else UTF-8, else Latin-1. */
export function decode(bytes: Uint8Array, says = ""): string {
  unsure = false;
  const [a, b, c] = bytes;
  let label = a === 0xff && b === 0xfe ? "utf-16le" : a === 0xfe && b === 0xff ? "utf-16be" : a === 0xef && b === 0xbb && c === 0xbf ? "utf-8" : "";
  if (!label && says) try { label = new TextDecoder(says).encoding; } catch { /* a name nobody knows */ }
  if (!label.startsWith("utf-16") && odd(bytes) > 0.02) throw new Unreadable("This isn't text. Recall reads text, Markdown, web pages, PDF and Word (.docx).");
  if (label && !(label === "utf-8" && !says)) return new TextDecoder(label).decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { /* not all of it is UTF-8 */ }
  const loose = new TextDecoder("utf-8").decode(bytes);
  let broken = 0, good = 0, plain = 0;
  for (let i = 0; i < loose.length; i++) { const code = loose.charCodeAt(i); if (code === 0xfffd) broken++; else if (code > 127) good++; else if (code > 64) plain++; }
  // Letters that are whole show it's UTF-8 with some bytes broken. Where next to none are, it's Latin-1, from before that.
  if (good > broken || (broken * 4 < plain && !/\p{L}\ufffd|\ufffd\p{L}/u.test(loose))) return loose.replaceAll("\ufffd", " ");
  // In the languages it was made for, few letters have accents.
  const text = new TextDecoder("latin1").decode(bytes), some = text.slice(0, 200_000);
  unsure = (some.match(/[\u0080-\uffff]/g) ?? []).length > (some.match(/[a-z]/gi) ?? []).length * 0.4;
  return text;
}

/** How much of it no text would hold: control characters and zeros. */
function odd(bytes: Uint8Array): number {
  const n = Math.min(bytes.length, 262_144);
  let bad = 0;
  for (let i = 0; i < n; i++) if (bytes[i] < 9 || (bytes[i] > 13 && bytes[i] < 32 && bytes[i] !== 27)) bad++;
  return n ? bad / n : 0;
}

function mustRead(text: string): void {
  if (!/[\p{L}\p{N}]/u.test(text)) throw new Unreadable("There's no text in it.");
  const some = text.slice(0, 200_000), runs = some.match(/[\p{L}\p{N}+/=]{400,}/gu) ?? [];
  if (runs.reduce((sum, run) => sum + run.length, 0) > some.length * 0.8 && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Thai}]/u.test(some.slice(0, 2000)))
    throw new Unreadable("It's one long run of characters with no words in it.");
}

// --- Out ------------------------------------------------------------------------------------------------------------

const out = Bun.stdout.writer({ highWaterMark: 65536 });
async function say(line: Line): Promise<void> { out.write(JSON.stringify(line) + "\n"); await out.flush(); }

/** Sends one document as it's read, part by part, and stops at MAX_TEXT. */
class Doc {
  private outline = new Outline();
  private trail: string[] = [];
  private pieces = 0;
  private size = 0;
  note = "";
  constructor(private type: Type) {}
  get full() { return this.size >= MAX_TEXT; }
  async add(text: string, page?: number): Promise<void> {
    if (!text || this.full) return;
    if (this.size + text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT - this.size).toWellFormed();
    this.size += text.length;
    const rows: Piece[] = split(text, this.type, { page, trail: this.trail, at: this.outline.total, many: this.pieces });
    this.outline.add(text);
    this.pieces += rows.length;
    for (let i = 0; i < rows.length; i += 200) await say({ rows: rows.slice(i, i + 200).map((p) => [p.text, p.trail, p.loc, p.at]) });
  }
  async end(note = ""): Promise<void> { await say({ end: { outline: this.outline.toString(), lines: this.outline.total, note } }); }
}

/** The title a text gives itself: its first heading, else `name`. */
function titleOf(text: string, type: Type, name: string): string {
  if (type === "markdown" || type === "word") {
    const head = text.slice(0, 4000);
    const m = /^#{1,3}\s+(.+?)\s*#*$/m.exec(head) ?? /^(\S.{2,100})\n(?:={3,}|-{3,})\s*$/m.exec(head);
    if (m) return m[1].replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]*>|[*_`]+/g, "").trim().slice(0, 200) || name;
  }
  return name;
}

const base = (path: string) => path.slice(path.lastIndexOf("/") + 1) || path;

// --- One file or page -----------------------------------------------------------------------------------------------

async function file(path: string, name: string): Promise<void> {
  const disk = Bun.file(path);
  if (!disk.size) throw new Unreadable("The file is empty.");
  const head = await disk.slice(0, 1024).bytes();
  const starts = (s: string) => new TextDecoder("latin1").decode(head).includes(s);
  const type = typeOf(name);
  if (starts("%PDF-")) return pdf(await disk.bytes(), name);
  if (type === "pdf") throw new Unreadable("It's named .pdf, but it isn't a PDF.");
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Unreadable("It's an old Word file (.doc) or one locked with a password. Save it as .docx without a password and drop it in again.");
  if (head[0] === 0x50 && head[1] === 0x4b) {
    if (type === "word") return word(await disk.bytes(), name);
    throw new Unreadable(/\.(xlsx|pptx|odt|ods|odp|epub|pages|numbers|key)$/i.test(name) ? "Recall can't read this kind of document yet. Save it as PDF and drop it in again." : "It's an archive. Unpack it and drop in the files.");
  }
  if (type === "word") throw new Unreadable("It's named .docx, but it isn't a Word file, or part of it is missing.");
  await plain(await disk.slice(0, MAX_TEXT).bytes(), name, type ?? "text", disk.size);
}

async function plain(bytes: Uint8Array, name: string, type: Type, size = bytes.length, says = "", hash = "", note = ""): Promise<void> {
  const raw = decode(bytes, says);
  if (!note && unsure) note = "Some letters may be wrong: it doesn't say which alphabet it's written in.";
  const html = type === "html" ? readHtml(raw) : null;
  const text = clean(html ? html.text : raw);
  if (html && !/[\p{L}\p{N}]/u.test(text)) throw new Unreadable("There's no text in the page itself. It's probably put together by a script in a browser, which Recall doesn't run.");
  mustRead(text);
  hash ||= Bun.hash(text).toString(36);
  await say({ doc: { key: name, title: clean(html?.title || "") || titleOf(text, type, base(name)), type, hash, bytes: size } });
  const doc = new Doc(type);
  await doc.add(text);
  await doc.end(note || (size > bytes.length || doc.full ? `Only the first ${mb(Math.min(bytes.length, MAX_TEXT))} of ${mb(size)} was read.` : ""));
}

async function page(path: string, url: string, mime: string, packed: string): Promise<void> {
  let bytes: Uint8Array;
  let cut = false;
  if (packed && packed !== "identity") {
    const via = packed === "gzip" || packed === "x-gzip" ? createGunzip() : packed === "br" ? createBrotliDecompress() : packed === "deflate" ? createInflate() : null;
    if (!via) throw new Unreadable("The site packed the page in a way Recall doesn't know.");
    [bytes, cut] = await upTo(createReadStream(path).pipe(via), MAX_PAGE);
  } else bytes = await Bun.file(path).bytes();
  const start = new TextDecoder("latin1").decode(bytes.slice(0, 3000));
  const name = decoded(base(new URL(url).pathname)) || new URL(url).hostname;
  if (start.includes("%PDF-")) return pdf(bytes, name);
  const kind = mime.split(";")[0].trim().toLowerCase();
  const charset = /charset=["']?([\w-]+)/i.exec(mime)?.[1] ?? "";
  if (/^(image|audio|video|font)\//.test(kind) || (/^application\//.test(kind) && !/(xhtml|xml|json|javascript|yaml|markdown)/.test(kind))) throw new Unreadable(`That address gives a file${/^[a-z]+\/[\w.+-]{1,80}$/.test(kind) ? ` (${kind})` : ""}, not a page.`);
  const html = /html/.test(kind) || (!/^text\/(plain|markdown)/.test(kind) && /<(?:!doctype html|html|head|body)\b/i.test(start));
  await plain(bytes, name, html ? "html" : typeOf(name) ?? "text", bytes.length, charset || (html ? /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1] ?? "" : ""), "", cut ? "The page is damaged or very long, so only the first part was read." : "");
}

/** A stream's bytes, up to `most`, and whether there was more. What came before an error is kept. */
async function upTo(stream: AsyncIterable<Uint8Array> & { destroy(): unknown }, most: number): Promise<[Uint8Array, boolean]> {
  const parts: Uint8Array[] = [];
  let size = 0, cut = false;
  try {
    for await (const part of stream) {
      parts.push(part); size += part.length;
      if (size >= most) { cut = true; break; }
    }
  } catch { if (!size) throw new Unreadable("It's damaged, and nothing in it can be read."); cut = true; }
  stream.destroy();
  return [Buffer.concat(parts).subarray(0, most), cut];
}

// --- PDF ------------------------------------------------------------------------------------------------------------

async function pdf(data: Uint8Array, name: string): Promise<void> {
  const { getDocument } = await import("./vendor/pdfjs/pdfjs.mjs" as string);
  const about = { hash: Bun.hash(data).toString(36), bytes: data.length }; // the reader takes the bytes away
  let book;
  try {
    book = await getDocument({ data, isEvalSupported: false, useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
  } catch (error) {
    if ((error as Error).name === "PasswordException") throw new Unreadable("It's locked with a password. Save a copy without one and drop it in again.");
    throw new Unreadable("It's damaged, and nothing in it can be read.");
  }
  await say({ doc: { key: name, title: base(name), type: "pdf", ...about } });
  const doc = new Doc("pdf");
  const empty: number[] = [], broken: number[] = [], edges: Edges = new Map();
  let n = 0;
  for (n = 1; n <= book.numPages && !doc.full; n++) {
    let text = "";
    try {
      const page = await book.getPage(n);
      const content = await page.getTextContent();
      text = clean(layout(filled(content.items, await page.getAnnotations().catch(() => [])), n, edges));
      page.cleanup();
    } catch { broken.push(n); continue; }
    if (!/[\p{L}\p{N}]/u.test(text)) empty.push(n);
    else await doc.add(text + "\n\n", n);
  }
  const pages = (list: number[]) => `page${list.length > 1 ? "s" : ""} ${list.slice(0, 12).join(", ")}${list.length > 12 ? ` and ${list.length - 12} more` : ""}`;
  if (empty.length === book.numPages) throw new Unreadable(`It's ${book.numPages === 1 ? "a picture of a page" : `${book.numPages} pictures of pages`}, with no text in it. Run it through a scanner app that recognises text, then drop it in again.`);
  if (empty.length + broken.length >= book.numPages) throw new Unreadable("It's damaged, and nothing in it can be read.");
  const notes = [];
  if (n <= book.numPages) notes.push(`Only the first ${n - 1} of ${book.numPages} pages were read: it's very long.`);
  if (empty.length) notes.push(`No text on ${pages(empty)}: ${empty.length > 1 ? "they're pictures" : "it's a picture"}.`);
  if (((await book.getMetadata().catch(() => null))?.info as { IsXFAPresent?: boolean } | undefined)?.IsXFAPresent) notes.push("It's a kind of form that only Adobe's own reader shows in full, so what was filled in may be missing.");
  if (broken.length) notes.push(`Couldn't read ${pages(broken)}: damaged.`);
  await doc.end(notes.join(" "));
}

type Item = { str: string; transform: number[]; width: number; height: number };
type Edges = Map<string, { page: number; numbers: number[]; times: number }>;
type Mark = { subtype?: string; fieldType?: string; fieldValue?: unknown; password?: boolean; checkBox?: boolean; radioButton?: boolean; exportValue?: string; buttonValue?: string; contentsObj?: { str?: string }; rect?: number[]; hidden?: boolean; noView?: boolean };
/** A page's words with what was filled in or typed onto it, which isn't among them: a form's fields and boxes, and notes. */
function filled(items: Item[], marks: Mark[]): Item[] {
  const out = [...items];
  for (const m of marks) {
    const [x = 0, low = 0, , high = 0] = m.rect ?? [], tall = high - low;
    if (m.hidden || m.password) continue;
    let text = "";
    if (m.subtype === "Widget") {
      const value = [m.fieldValue ?? ""].flat().filter((v) => typeof v === "string").join(", ");
      if (m.checkBox || m.radioButton) text = value && value !== "Off" && (m.checkBox ? !m.exportValue || value === m.exportValue : value === m.buttonValue) ? "☑" : "☐";
      else if (m.fieldType === "Tx" || m.fieldType === "Ch") text = value;
    } else if (/^(?:FreeText|Text|Highlight|Underline|Squiggly|StrikeOut|Stamp)$/.test(m.subtype ?? "")) text = m.contentsObj?.str ?? "";
    text = text.replace(/\s*[\r\n]+\s*/g, " ").trim();
    if (text && !/^(?:Widget|FreeText)$/.test(m.subtype ?? "")) text = `(Note: ${text})`;
    if (!text) continue;
    // Its first line stands near the top of a tall field, and in the middle of a low one. It goes after the label on its
    // line, a box before its own, and where there's neither it has a line of its own.
    const y = tall > 28 ? high - 12 : low + tall * 0.3, box = /^[☑☐]$/.test(text), put = (at: number, level = y) => out.splice(at, 0, { str: text, transform: [11, 0, 0, 11, x, level], width: 0, height: 11 });
    let best = -1;
    out.forEach((i, n) => { const at = i.transform?.[4]; if (i.str?.trim() && Math.abs(i.transform[5] - y) < 9 && (box ? at > x && at - x < 45 && (best < 0 || at < out[best].transform[4]) : at <= x && (best < 0 || at >= out[best].transform[4]))) best = n; });
    if (best >= 0) put(box ? best : best + 1, out[best].transform[5]);
    else { const below = out.findIndex((i) => i.str?.trim() && i.transform[5] < y); put(below < 0 ? out.length : below); }
  }
  return out;
}

type Printed = { text: string; x: number; right: number; y: number; size: number };

/** A page's words as lines and paragraphs, as they stand on it. `edges` learns the headers and footers to leave out. */
function layout(items: Item[], page: number, edges: Edges): string {
  const lines: Printed[] = [];
  let now: Printed | null = null;
  for (const item of items) {
    if (!item.str) continue;
    const [, , c, d, x, y] = item.transform;
    const size = Math.hypot(c, d) || item.height || 10;
    if (now && Math.abs(y - now.y) < size * 0.5 && x > now.right - size * 1.5) {
      const gap = x - now.right;
      if (gap > size * 0.18 && !/\s$/.test(now.text) && !/^\s/.test(item.str)) now.text += gap > size * 2 ? "   " : " ";
      now.text += item.str;
      now.right = Math.max(now.right, x + item.width);
      now.size = Math.max(now.size, item.str.trim() ? size : 0);
    } else if (item.str.trim()) lines.push((now = { text: item.str, x, right: x + item.width, y, size }));
  }
  const usual = [...lines].map((l) => l.size).sort((a, b) => a - b)[lines.length >> 1];
  const edge = (line: Printed | undefined) => {
    if (!line || line.text.length > 120) return false;
    // The same words at the third page's edge, and every number in them either the same or counting the pages.
    const key = line.text.replace(/\d+/g, "#").trim(), numbers = (line.text.match(/\d+/g) ?? []).map(Number), had = edges.get(key);
    // A title set larger, Week 4 after Week 3, only looks like it.
    const counts = line.size <= usual * 1.14, same = had?.numbers.every((n, i) => n === numbers[i] || (counts && numbers[i] - n === page - had.page)), times = same ? had!.times + 1 : 1;
    if (had || edges.size < 5000) edges.set(key, { page, numbers, times });
    return times > 2;
  };
  if (lines.length > 3) {
    const foot = edge(lines.at(-1)), top = edge(lines[0]);
    if (foot) lines.pop();
    if (top) lines.shift();
  }
  if (!lines.length) return "";
  const right = [...lines].map((l) => l.right).sort((a, b) => a - b)[Math.floor(lines.length * 0.9)];
  let text = "", before: Printed | null = null;
  for (const line of lines) {
    const words = line.text.trim();
    const heading = line.size > usual * 1.14 && words.length < 100 && /\p{L}/u.test(words);
    if (before) {
      const drop = before.y - line.y;
      const wasHeading = before.size > usual * 1.14 && before.text.length < 100;
      if (heading && wasHeading && Math.abs(before.size - line.size) < 0.5 && drop > 0 && drop < line.size * 1.6) { text += " " + words; before = line; continue; }
      if (heading || wasHeading || drop > Math.max(line.size, before.size) * 1.75 || drop < -line.size) text += "\n\n";
      else if (before.right > right * 0.86 && !/^(?:[-•▪–*]|\d+[.)])\s/.test(words)) {
        if (/\p{Ll}[-‐]$/u.test(text) && /^\p{Ll}/u.test(words)) text = text.slice(0, -1);
        else text += " ";
      } else text += "\n";
    }
    text += (heading ? "## " : "") + words;
    before = line;
  }
  return text;
}

// --- Word -----------------------------------------------------------------------------------------------------------

async function word(zip: Uint8Array, name: string): Promise<void> {
  const damaged = "It's named .docx, but it isn't a whole Word file.";
  const parts = directory(zip);
  const main = parts?.get("word/document.xml");
  if (!main) throw new Unreadable(damaged);
  const [xml, cut] = await unzip(zip, main);
  const extra = async (name: string) => { const part = parts!.get(name); return part ? (await unzip(zip, part))[0].slice(0, 4_000_000) : ""; };
  let text = docx(xml, numbering(await extra("word/numbering.xml"), await extra("word/styles.xml")));
  for (const name of ["word/footnotes.xml", "word/endnotes.xml"]) if (!cut) { const notes = docx(await extra(name)).trim(); if (notes) text += "\n\n" + notes; }
  // What's printed at the top and foot of every page, once.
  const edges = new Set<string>();
  for (const name of [...parts!.keys()].filter((n) => /^word\/(?:header|footer)\d*\.xml$/.test(n)).slice(0, 12)) for (const line of docx(await extra(name)).split(/\n+/)) if (/\p{L}{2}/u.test(line) && line.length < 300) edges.add(line);
  if (edges.size) text += "\n\n" + [...edges].join("\n");
  text = clean(text);
  mustRead(text);
  await say({ doc: { key: name, title: titleOf(text, "word", base(name)), type: "word", hash: Bun.hash(zip).toString(36), bytes: zip.length } });
  const doc = new Doc("word");
  await doc.add(text);
  await doc.end(cut || doc.full ? "Only the first part was read: it's very long." : "");
}

type Entry = { at: number; packed: number; method: number };

/** A zip's directory, from its end. Names are only looked up, never used as paths. */
function directory(zip: Uint8Array): Map<string, Entry> | null {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.length);
  let end = zip.length - 22;
  while (end >= 0 && end > zip.length - 66_000 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) return null;
  const out = new Map<string, Entry>();
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < Math.min(view.getUint16(end + 10, true), 10_000) && at + 46 <= zip.length && view.getUint32(at, true) === 0x02014b50; i++) {
    const long = view.getUint16(at + 28, true);
    out.set(new TextDecoder().decode(zip.subarray(at + 46, at + 46 + long)), { at: view.getUint32(at + 42, true), packed: view.getUint32(at + 20, true), method: view.getUint16(at + 10, true) });
    at += 46 + long + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return out;
}

async function unzip(zip: Uint8Array, { at, packed, method }: Entry): Promise<[string, boolean]> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.length);
  if (at + 30 > zip.length || view.getUint32(at, true) !== 0x04034b50) throw new Unreadable("It's damaged, and nothing in it can be read.");
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const data = zip.subarray(start, start + packed);
  if (method === 0) return [new TextDecoder().decode(data), false];
  const inflate = createInflateRaw();
  inflate.end(data);
  const [bytes, cut] = await upTo(inflate, MAX_TEXT * 4);
  return [new TextDecoder().decode(bytes), cut];
}

type Level = { start: number; format: string; text: string };
/** How Word numbers its paragraphs: a list's levels by its number, and which list a style belongs to. */
export type Numbering = { lists: Map<string, { of: string; levels: Map<number, Level> }>; styles: Map<string, { list: string; level: number }> };
export function numbering(numbers: string, styles: string): Numbering {
  /** Every element of a name: its own attributes, and what's in it. */
  const each = (xml: string, name: string) => xml.split(new RegExp(`<w:${name}(?=[ >])`)).slice(1).map((part): [string, string] => { const to = part.indexOf(">") + 1; return [part.slice(0, to), part.slice(to).split(`</w:${name}>`, 1)[0]]; });
  const val = (xml: string, name: string) => xml.split(`<w:${name} `, 2)[1]?.match(/^[^>]*?w:val="([^"]*)"/)?.[1], id = (head: string, name: string) => head.match(new RegExp(`w:${name}="([^"]*)"`))?.[1] ?? "";
  const out: Numbering = { lists: new Map(), styles: new Map() }, kinds = new Map<string, Map<number, Level>>();
  for (const [head, body] of each(numbers, "abstractNum")) kinds.set(id(head, "abstractNumId"), new Map(each(body, "lvl").map(([at, inner]) => [Number(id(at, "ilvl")), { start: Number(val(inner, "start") ?? 1), format: val(inner, "numFmt") ?? "decimal", text: val(inner, "lvlText") ?? "" }])));
  for (const [head, body] of each(numbers, "num")) { const list = id(head, "numId"), of = val(body, "abstractNumId") ?? ""; out.lists.set(list, { of: body.includes("<w:startOverride") ? `${of}/${list}` : of, levels: kinds.get(of) ?? new Map() }); }
  for (const [head, body] of each(styles, "style")) { const list = val(body, "numId"); if (list) out.styles.set(id(head, "styleId"), { list, level: Number(val(body, "ilvl") ?? 0) }); }
  return out;
}
const ROMAN: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
/** A number as a list writes it. */
function written(n: number, format: string): string {
  if (/Letter$/.test(format)) { const s = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.min(5, Math.ceil(n / 26))); return /^upper/.test(format) ? s.toUpperCase() : s; }
  if (/Roman$/.test(format)) { let s = ""; for (const [v, r] of ROMAN) while (n >= v && s.length < 20) { s += r; n -= v; } return /^upper/.test(format) ? s.toUpperCase() : s; }
  return format === "decimalZero" && n < 10 ? `0${n}` : String(n);
}

/** Word's XML as Markdown: headings, lists, tables and text; what a tracked change took out stays out. */
export function docx(xml: string, numbers?: Numbering): string {
  let text = "", para = "", style = "", list = false, table = 0, gone = 0, keep = false, deep = -1, listed = "";
  const counts = new Map<string, number[]>();
  /** The number this paragraph has, as it's printed: 4.2 or (b). Empty where it has none, a dash for a mark. */
  const number = (): string => {
    const own = numbers?.styles.get(style), id = listed || own?.list || "", known = numbers?.lists.get(id), at = deep >= 0 ? deep : own?.level ?? 0, level = known?.levels.get(at);
    if (id === "0" || (!list && !own)) return "";
    if (!level || level.format === "none" && !level.text) return list ? "-" : "";
    const count = counts.get(known!.of) ?? [];
    counts.set(known!.of, count);
    for (let i = 0; i < at; i++) count[i] ??= known!.levels.get(i)?.start ?? 1;
    count[at] = (count[at] ?? level.start - 1) + 1;
    count.length = at + 1;
    return level.format === "bullet" ? "-" : level.text.replace(/%(\d)/g, (_, n) => written(count[Number(n) - 1] ?? 1, known!.levels.get(Number(n) - 1)?.format ?? "decimal")).trim();
  };
  // A table's rows, a cell that reaches down said again in each; the first is its head if it's marked or printed as one.
  let cells: string[] = [], above: string[] = [], first = true, span = 1, down = false, bold = new Set<number>(), head = false;
  const tag = /<(\/?)w:([A-Za-z]+)\b([^>]{0,2000})>|<[^>]*>|([^<]+)/g;
  const flush = () => {
    const body = para.replace(/[ \t]+/g, " ").trim();
    para = "";
    if (!body) return;
    if (cells.length) { cells.push(`${cells.pop()} ${body.replaceAll("|", "\\|")}`.trim()); return; }
    const level = /^(?:heading|berschrift|titre|t[ií]tulo)\s?([1-6])$/i.exec(style.replace(/^[^a-z]*/i, ""))?.[1] ?? (/^title$/i.test(style) ? "1" : "");
    const n = number(), mark = n === "-" && !level;
    text += (mark ? `\n${"  ".repeat(Math.max(0, deep))}- ` : "\n\n") + (level ? "#".repeat(Number(level)) + " " : "") + (n && n !== "-" ? `${n} ` : "") + body;
  };
  const row = () => {
    const line = (some: string[]) => `\n| ${some.join(" | ")} |`;
    if (cells.some(Boolean)) {
      const named = head || cells.every((c, i) => !c || bold.has(i)), rule = `\n|${"---|".repeat(cells.length)}`;
      text += !first ? line(cells) : named ? line(cells) + rule : line(cells.map(() => "")) + rule + line(cells);
      first = false; above = cells;
    }
    cells = []; bold = new Set(); head = false;
  };
  for (let m; (m = tag.exec(xml)) && text.length < MAX_TEXT; ) {
    if (m[4] !== undefined) { if (keep && !gone) para += m[4]; continue; }
    const name = m[2], open = m[1] !== "/", empty = m[3]?.endsWith("/");
    if (!name) continue;
    if (name === "t") keep = open && !empty;
    else if (name === "del" || name === "moveFrom") { if (!empty) gone = Math.max(0, gone + (open ? 1 : -1)); }
    else if (name === "p") { if (!open || empty) flush(); if (open) { style = ""; list = false; deep = -1; listed = ""; } }
    else if (name === "pStyle") style = /w:val="([^"]*)"/.exec(m[3])?.[1] ?? "";
    else if (name === "numPr") { if (open) list = true; }
    else if (name === "ilvl") deep = Math.min(8, Number(/w:val="(\d+)"/.exec(m[3])?.[1] ?? 0));
    else if (name === "numId") listed = /w:val="(\d+)"/.exec(m[3])?.[1] ?? "";
    else if (name === "tab") para += " ";
    else if (name === "br" || name === "cr") para += " ";
    else if (name === "tbl" && !empty) { table = Math.max(0, table + (open ? 1 : -1)); if (open && table === 1) { text += "\n"; first = true; above = []; } }
    // A table inside a cell is that cell's text.
    else if (table !== 1) continue;
    else if (name === "tr") row();
    else if (name === "tblHeader") head = true;
    else if (name === "vMerge") down = !/w:val="restart"/.test(m[3]);
    else if (name === "b" && cells.length && !/w:val="(?:0|false)"/.test(m[3])) bold.add(cells.length - 1);
    else if (name === "tc") {
      if (open) { cells.push(""); span = 1; down = false; continue; }
      if (down && cells.length && !cells.at(-1)) cells[cells.length - 1] = above[cells.length - 1] ?? "";
      while (span-- > 1) cells.push("");
    }
    else if (name === "gridSpan") span = Math.min(40, Number(/w:val="(\d+)"/.exec(m[3])?.[1] ?? 1));
  }
  flush(); row();
  return text.replace(/&(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[0-9a-f]{1,6});/gi, (e) => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" })[e.toLowerCase()] ?? point(e)).trim();
}
function point(entity: string): string {
  const code = /x/i.test(entity) ? parseInt(entity.slice(3), 16) : Number(entity.slice(2, -1));
  return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : "";
}

// --- A repository ---------------------------------------------------------------------------------------------------

type Entry2 = { name: string; size: number };

/** A tar.gz, one file at a time. `want` says how many bytes of each to give; links and anything odd are passed over. */
async function* untar(path: string, want: (entry: Entry2) => boolean): AsyncGenerator<{ name: string; bytes: Uint8Array }> {
  const stream = createReadStream(path).pipe(createGunzip({ chunkSize: 262_144 }));
  const chunks = stream[Symbol.asyncIterator]() as AsyncIterator<Uint8Array>;
  let have: Uint8Array = new Uint8Array(0), unpacked = 0;
  /** `n` bytes, or with `drop` only past them. */
  const take = async (n: number, drop = false): Promise<Uint8Array | null> => {
    const parts: Uint8Array[] = [];
    while (n > 0) {
      if (!have.length) {
        const next = await chunks.next();
        if (next.done) return null;
        unpacked += next.value.length;
        if (unpacked > MAX_UNPACKED) throw new Unreadable("too much");
        have = next.value;
      }
      const part = have.subarray(0, Math.min(n, have.length));
      if (!drop) parts.push(part);
      have = have.subarray(part.length);
      n -= part.length;
    }
    return parts.length === 1 ? parts[0] : Buffer.concat(parts);
  };
  let long = "";
  try {
    for (;;) {
      const head = await take(512);
      if (!head) throw new Unreadable("damaged"); // a whole one ends in zeros
      if (head.every((b) => b === 0)) return;
      const field = (from: number, to: number) => { const end = head.indexOf(0, from); return new TextDecoder().decode(head.subarray(from, end >= from && end < to ? end : to)); };
      const size = head[124] & 0x80 ? Infinity : parseInt(field(124, 136).trim() || "0", 8);
      if (!(size >= 0)) throw new Unreadable("damaged");
      const kind = String.fromCharCode(head[156]), pad = (512 - (size % 512)) % 512;
      if ((kind === "x" || kind === "L") && size < 1_000_000) {
        const body = await take(size + pad);
        if (!body) throw new Unreadable("damaged");
        const words = new TextDecoder().decode(body.subarray(0, size));
        long = kind === "L" ? words.replace(/\0+$/, "") : /(?:^|\n)\d+ path=([^\n]*)\n/.exec(words)?.[1] ?? long;
        continue;
      }
      const name = long || (field(345, 500) && field(257, 262) === "ustar" ? field(345, 500) + "/" : "") + field(0, 100);
      long = "";
      if ((kind === "0" || kind === "\0") && want({ name, size })) {
        const bytes = await take(size);
        if (!bytes) throw new Unreadable("damaged");
        yield { name, bytes };
        if (pad && !(await take(pad, true))) throw new Unreadable("damaged");
      } else if (size && !(await take(size + pad, true))) throw new Unreadable("damaged");
    }
  } finally { stream.destroy(); }
}

const NOT_OURS = /(?:^|\/)(?:node_modules|vendor|third_party|dist|\.git|__pycache__|\.venv|venv|\.yarn|bower_components)\//;
const LOCK = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|uv\.lock|poetry\.lock|pipfile\.lock|cargo\.lock|composer\.lock|gemfile\.lock|go\.sum|flake\.lock)$|\.lock$/i;

async function repo(path: string, under: string): Promise<void> {
  const skipped: Record<string, number> = {}, examples: Record<string, string[]> = {};
  let note = "", again = false;
  const skip = (why: string, name: string) => { skipped[why] = (skipped[why] ?? 0) + 1; if ((examples[why] ??= []).length < 5) examples[why].push(name.slice(0, 200)); return false; };
  /** The path inside the repository, or "" for one that can't be. */
  const inside = (name: string) => {
    const rest = clean(name).slice(name.indexOf("/") + 1);
    if (!name.includes("/") || !rest || rest.startsWith("/") || /(?:^|\/)\.\.(?:\/|$)/.test(name)) return "";
    return !under || rest === under || rest.startsWith(under + "/") ? rest : "";
  };
  const kindOdd = (name: string) => /(?:^|\/)\.\.(?:\/|$)|^\//.test(name);
  const wanted = (say: boolean) => ({ name, size }: Entry2) => {
    const key = inside(name);
    if (!key) return say && (kindOdd(name) ? skip("a name that leads out of the repository", name) : false);
    const no = (why: string) => (say ? skip(why, key) : false);
    if (NOT_OURS.test(key)) return no("other people's code kept inside it");
    if (LOCK.test(key)) return no("lock files");
    if (/\.(?:min\.(?:js|css)|map)$/i.test(key)) return no("made by a tool");
    const type = typeOf(key);
    if (!type) return no("not text");
    if (type === "pdf" || type === "word") return no("PDF and Word files (drop those in yourself)");
    if (!size) return no("empty");
    if (size > MAX_REPO_FILE) return no("over 1 MB");
    return true;
  };
  // Once to count, so there is a number to be read against, then once to read.
  let total = 0, bytes = 0, seen = false, all = false;
  const here: string[] = [];
  const count = wanted(true);
  try {
    for await (const _ of untar(path, (entry) => {
      if (inside(entry.name)) seen = true;
      if (count(entry)) { total++; bytes += entry.size; here.push(inside(entry.name)); }
      return false;
    })) { /* nothing is read yet */ }
    all = true;
  } catch (error) {
    if (!seen) throw new Unreadable("What came back isn't a repository's archive.");
    again = (error as Error).message !== "too much";
    note = !again ? "It unpacks to more than Recall takes, so the rest was left." : "The download was damaged, so part of it is missing.";
  }
  if (!seen) throw new Unreadable(under ? `There's nothing under ${under} in that repository.` : "What came back isn't a repository's archive.");
  if (!total) throw new Unreadable("There's no text or code in it that Recall reads.");
  if (total > MAX_REPO_FILES || bytes > MAX_REPO_TEXT) note = `It's very big: only the first ${Math.min(total, MAX_REPO_FILES).toLocaleString("en")} files or ${mb(MAX_REPO_TEXT)} were read. Add a folder of it instead, such as …/tree/main/docs.`;
  // Its whole list, so what was deleted there goes here too, whatever is left unread.
  if (all) for (let i = 0; i < here.length; i += 2000) await say({ here: here.slice(i, i + 2000) });
  await say({ total: Math.min(total, MAX_REPO_FILES) });
  let files = 0, read = 0;
  try {
    for await (const { name, bytes } of untar(path, wanted(false))) {
      if (files >= MAX_REPO_FILES || read >= MAX_REPO_TEXT) break;
      files++; read += bytes.length;
      const key = inside(name), type = typeOf(key)!;
      try {
        const long = bytes.length > 20_000 && bytes.length / (count10(bytes) + 1) > 500;
        if (long && type === "code") { skip("made by a tool", key); continue; }
        await plain(bytes, key, type, bytes.length, "", Bun.hash(bytes).toString(36));
      } catch (error) { if (!(error instanceof Unreadable)) throw error; skip("not text", key); }
    }
  } catch (error) { if (!files) throw error; if (!note) { note = "The download was damaged, so part of it is missing."; again = true; } }
  await say({ skipped, examples, note, again });
}

function count10(bytes: Uint8Array): number { let n = 0; for (const b of bytes) if (b === 10) n++; return n; }

// --- What was asked -------------------------------------------------------------------------------------------------

if (import.meta.main) {
  const [what, path, ...rest] = process.argv.slice(2);
  try {
    if (what === "file") await file(path, rest[0]);
    else if (what === "page") await page(path, rest[0], rest[1] ?? "", rest[2] ?? "");
    else if (what === "repo") await repo(path, rest[0] ?? "");
  } catch (error) {
    if (!(error instanceof Unreadable)) console.error(error);
    await say({ problem: error instanceof Unreadable ? error.message : "It's damaged, and nothing in it can be read." });
  }
  process.exit(0);
}
