import { expect, test } from "bun:test";
import { relative } from "node:path";
import { docx, decode, numbering } from "../src/extract.ts";
import { readHtml } from "../src/html.ts";
import { Outline, clean, split, typeOf } from "../src/pieces.ts";
import { LIBRARY, walk } from "./stage.ts";

test("pieces in order are the whole text again, and none is too long", async () => {
  for (const path of walk(LIBRARY)) {
    const type = typeOf(path) ?? "text", text = clean(await Bun.file(path).text()), pieces = split(text, type);
    expect({ path: relative(LIBRARY, path), same: pieces.map((p) => p.text).join("") === text }).toEqual({ path: relative(LIBRARY, path), same: true });
    expect(Math.max(...pieces.map((p) => p.text.length))).toBeLessThan(1700);
    let line = 1;
    if (type === "code") for (const p of pieces) { expect(p.loc).toBe(line); line += p.text.split("\n").length - 1; }
  }
});

test("a piece knows the headings it stands under", () => {
  const pieces = split("# Boat\nAll about her.\n\n## Engine\nOil every 100 hours.\n\n### Filter\nPart 90155.\n\n## Sails\nTwo reefs.\n", "markdown");
  expect(pieces.map((p) => p.trail)).toEqual(["Boat", "Boat › Engine", "Boat › Engine › Filter", "Boat › Sails"]);
  expect(split("```\n# not a heading\n```\n\nText.\n", "markdown")[0]!.trail).toBe("");
  expect(split("6 HEATING\n\n6.3 When the reading is low\nFill it to 1.2 bar.\n", "text").at(-1)!.trail).toBe("6 HEATING › 6.3 When the reading is low");
  expect(split("export async function flushPending() {\n  return 1;\n}\n", "code")[0]!.trail).toBe("flushPending");
});

test("no text makes it slow, and none is cut through a character", () => {
  const from = performance.now();
  for (const text of ["#".repeat(2_000_000), "🧭".repeat(300_000), "- ".repeat(500_000), "# a\n".repeat(300_000), "a. ".repeat(400_000), "\n".repeat(1_000_000)]) {
    const pieces = split(text, "markdown");
    expect(pieces.map((p) => p.text).join("") === text).toBe(true);
    expect(pieces.every((p) => p.text.isWellFormed())).toBe(true);
  }
  expect(performance.now() - from).toBeLessThan(4000);
});

test("the outline is at most 44 rows of what's there", () => {
  const outline = new Outline();
  outline.add("# Title\n\nshort\n" + "x".repeat(200) + "\n");
  expect(outline.toString()).toBe("h 0992 ");
  expect([outline.total]).toEqual([7]);
  outline.add("line\n".repeat(50_000));
  expect(outline.toString().length).toBe(44);
});

test("a page's words, without what's around them", () => {
  const { title, text } = readHtml(`<!doctype html><title>Fixing a leak | The Plain Page</title><nav><a href=/>Home</a></nav><div class="cookie-banner">We use cookies</div>
    <main><h1>Fixing a leak</h1><p>Turn it off&nbsp;first &amp; wait.<p>Then<br>tighten <b>the</b> nut.<ul><li>Spanner<li>Tape</ul>
    <table><tr><th>Size<th>Price<tr><td>15 mm<td>2.40</table><pre>if (a &lt; b) {\n  go();\n}</pre><p hidden>Secret</p><script>track("x")</script><!-- not this --></main><footer>All rights reserved</footer>`);
  expect(title).toBe("Fixing a leak");
  expect(text).toBe("# Fixing a leak\n\nTurn it off first & wait.\n\nThen tighten the nut.\n\n- Spanner\n- Tape\n\n| Size | Price |\n|---|---|\n| 15 mm | 2.40 |\n\n```\nif (a < b) {\n  go();\n}\n```");
});

test("a page's tables keep their columns, their heads and their rows, and one that only lays out a page is no table", () => {
  const table = (rows: string) => readHtml(`<p>Before.<table>${rows}</table><p>After.`).text.split("\n\n").slice(1, -1).join("\n\n");
  expect(table("<tr><th>Berth<th>Dogs<tr><td>North<td>allowed<tr><td>East<td><tr><td>South<td><p>forbidden</p>")).toBe("| Berth | Dogs |\n|---|---|\n| North | allowed |\n| East |  |\n| South | forbidden |");
  expect(table("<tr><th>Model<th>Volts<th>Fuse<tr><td rowspan=2>LV 450<td>230<td>10 A<tr><td>110<td>20 A<tr><td colspan=2>LV 470<td>16 A")).toBe("| Model | Volts | Fuse |\n|---|---|---|\n| LV 450 | 230 | 10 A |\n| LV 450 | 110 | 20 A |\n| LV 470 |  | 16 A |");
  expect(table("<tr><td>Gate<td>4471<tr><td>Alarm<td>99|20")).toBe("|  |  |\n|---|---|\n| Gate | 4471 |\n| Alarm | 99\\|20 |");
  expect(table("<tr><td>Menu<td><h2>Body</h2><p>One.<table><tr><td>x<td>y</table><p>Two.<tr><td>foot<td>note")).toBe("Menu\n\n## Body\n\nOne.\n\n|  |  |\n|---|---|\n| x | y |\n\nTwo.\n\n|  |  |\n|---|---|\n| foot | note |");
  expect(readHtml("<table><tr><td class=linenos><pre>1\n2</pre><td><pre>def stop():\n  pass</pre></table>").text).toBe("```\ndef stop():\n  pass\n```");
  expect(readHtml("<ul><li>In winter never:<ul><li>open the hatch</ul><li>Else yes</ul>").text).toBe("- In winter never:\n  - open the hatch\n- Else yes");
});

test("a Word file's tables and lists", () => {
  const cell = (text: string, what = "", bold = false) => `<w:tc><w:tcPr>${what}</w:tcPr><w:p><w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t>${text}</w:t></w:r></w:p></w:tc>`;
  expect(docx(`<w:tbl><w:tr>${cell("Model", "", true)}${cell("Volts", "", true)}${cell("Fuse", "", true)}</w:tr><w:tr>${cell("LV 450", '<w:vMerge w:val="restart"/>')}${cell("230")}${cell("10 A")}</w:tr><w:tr>${cell("", "<w:vMerge/>")}<w:tc><w:p/></w:tc>${cell("20 A")}</w:tr><w:tr>${cell("LV 470", '<w:gridSpan w:val="2"/>')}${cell("16 A")}</w:tr></w:tbl>`))
    .toBe("| Model | Volts | Fuse |\n|---|---|---|\n| LV 450 | 230 | 10 A |\n| LV 450 |  | 20 A |\n| LV 470 |  | 16 A |");
  const item = (text: string, deep: number) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${deep}"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
  expect(docx(item("In winter never:", 0) + item("open the hatch", 1))).toBe("- In winter never:\n  - open the hatch");
});

test("a Word file's text, without what a tracked change took out", () => {
  const p = (text: string, style = "") => `<w:p>${style && `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
  expect(docx(`<w:body>${p("Rules", "Heading1")}${p("Keep ")}<w:p><w:r><w:t>The bar is </w:t></w:r><w:del><w:r><w:delText>open</w:delText></w:r></w:del><w:ins><w:r><w:t>closed &amp; locked</w:t></w:r></w:ins></w:p><w:tbl><w:tr><w:tc>${p("Key")}</w:tc><w:tc>${p("Hook 2")}</w:tc></w:tr></w:tbl></w:body>`))
    .toBe("# Rules\n\nKeep\n\nThe bar is closed & locked\n\n|  |  |\n|---|---|\n| Key | Hook 2 |");
});

test("bytes in any of the usual ways of writing text", () => {
  expect(decode(new Uint8Array([0xff, 0xfe, 0x41, 0, 0xe9, 0]))).toBe("Aé");
  expect(decode(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x20, 0x61]))).toBe("café a");
  expect(decode(new TextEncoder().encode("Straße"))).toBe("Straße");
  expect(() => decode(new Uint8Array([0x89, 0x50, 0, 0, 0, 1, 2, 3]))).toThrow("isn't text");
});

test("a contract's clauses keep their numbers", () => {
  const level = (at: number, format: string, text: string) => `<w:lvl w:ilvl="${at}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/></w:lvl>`;
  const numbers = numbering(`<w:abstractNum w:abstractNumId="7">${level(0, "decimal", "%1.")}${level(1, "decimal", "%1.%2")}${level(2, "lowerLetter", "(%3)")}</w:abstractNum><w:abstractNum w:abstractNumId="8">${level(0, "bullet", "·")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num>`,
    `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>`);
  const p = (text: string, at = -1, list = 1, style = "") => `<w:p><w:pPr>${style && `<w:pStyle w:val="${style}"/>`}${at < 0 ? "" : `<w:numPr><w:ilvl w:val="${at}"/><w:numId w:val="${list}"/></w:numPr>`}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
  expect(docx([p("The lease", -1, 1, "Heading1"), p("It begins in June.", 1), p("It ends when", 1), p("the tenant leaves; or", 2), p("the roof falls in.", 2), p("The rent", -1, 1, "Heading1"), p("Due on the first.", 1), p("Cash", 0, 2), p("Card", 0, 2), p("Nothing else.")].join(""), numbers))
    .toBe("# 1. The lease\n\n1.1 It begins in June.\n\n1.2 It ends when\n\n(a) the tenant leaves; or\n\n(b) the roof falls in.\n\n# 2. The rent\n\n2.1 Due on the first.\n- Cash\n- Card\n\nNothing else.");
});
