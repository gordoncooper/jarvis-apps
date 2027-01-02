// A text as the page draws it, on a stand-in for the browser's document that only knows what stands in what.
import { expect, spyOn, test } from "bun:test";

class Node {
  className = ""; children: (Node | string)[] = []; attributes: Record<string, string> = {};
  constructor(readonly tagName: string) {}
  append(...some: (Node | string)[]) { this.children.push(...some); }
  setAttribute(name: string, value: string) { this.attributes[name] = String(value); }
  get lastElementChild() { return this.children.findLast((c) => c instanceof Node) as Node; }
  /** As HTML, short: what it is, a list's first number, a box's state and line. */
  toString(): string {
    const { start, type, checked, disabled } = this.attributes, tag = this.tagName.toLowerCase(), at = this.attributes["data-at"], line = this.attributes["data-line"];
    if (type === "checkbox") return `[${checked === undefined ? " " : "x"}${disabled === undefined ? "" : " off"} ${at}: ${line}]`;
    return /^(?:span|label|p|li)$/.test(tag) && tag !== "li" ? this.children.join("") : `<${tag}${start ? ` ${start}` : ""}>${this.children.join("")}</${tag}>`;
  }
}
Object.assign(globalThis, { Node, location: { search: "" }, matchMedia: () => ({ matches: false }), document: { createElement: (name: string) => new Node(name.toUpperCase()), getElementById: () => null } });
const { blocks } = await import("../src/public/text.js"), { count, when } = await import("../src/public/core.js");
const drawn = (text: string, more: object = {}) => blocks(text, { type: "markdown", keep: true, ...more }).map((b: any) => String(b.el)).join("").replaceAll("<div></div>", "");

test("numbers after a list of points stay numbers, and points after numbers points, however deep", () => {
  for (const [text, html] of [
    ["- Tea\n- Milk\n1. Boil\n2. Pour", "<ul><li>Tea</li><li>Milk</li></ul><ol 1><li>Boil</li><li>Pour</li></ol>"],
    ["- Tea\n- Milk\n\n3. Boil\n4. Pour", "<ul><li>Tea</li><li>Milk</li></ul><ol 3><li>Boil</li><li>Pour</li></ol>"],
    ["1. Boil\n- Tea", "<ol 1><li>Boil</li></ol><ul><li>Tea</li></ul>"],
    ["- Tea\n  - Green\n  1. Boil\n- Milk", "<ul><li>Tea<ul><li>Green</li></ul><ol 1><li>Boil</li></ol></li><li>Milk</li></ul>"],
    ["- Tea\n  1. Boil\n  2. Pour\n- Milk", "<ul><li>Tea<ol 1><li>Boil</li><li>Pour</li></ol></li><li>Milk</li></ul>"],
  ]) expect([text, drawn(text!)]).toEqual([text, html]);
});

test("a box knows its own line in the whole document, wherever that's cut, and only a note's own can be ticked", () => {
  const text = "Saturday\n\n- [ ] Milk\n- [x] Eggs\n  - [ ] Brown\n\n> 1. [ ] Ask Joe\n\n- [] no\n- [ ]";
  expect(drawn(text)).toBe("Saturday<ul><li>[  2: - [ ] Milk]Milk</li><li>[x 3: - [x] Eggs]Eggs<ul><li>[  4:   - [ ] Brown]Brown</li></ul></li></ul><blockquote><ol 1><li>[  6: > 1. [ ] Ask Joe]Ask Joe</li></ol></blockquote><ul><li>[] no</li><li>[ ]</li></ul>");
  expect(drawn("- [ ] Milk", { keep: false })).toBe("<ul><li>[  off 0: - [ ] Milk]Milk</li></ul>");
  // From the middle of a long one, and with a passage lit that ends within the line.
  expect(drawn("- [ ] Milk, two bottles", { line: 40, cuts: [0, 12] })).toContain("[  40: - [ ] Milk, two bottles]");
});

test("figures and dates are written as they are where the browser is set to, in the page's English", () => {
  const set = spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
  const says = (locale: string) => { set.mockReturnValue({ locale } as Intl.ResolvedDateTimeFormatOptions); return [when(Date.UTC(2019, 10, 14, 12)), count(4120, "note")]; };
  expect(says("en-US")).toEqual(["on November 14, 2019", "4,120 notes"]);
  expect(says("en-GB")).toEqual(["on 14 November 2019", "4,120 notes"]);
  expect(says("de-DE")).toEqual(["on 14 November 2019", "4.120 notes"]);
  set.mockRestore();
});
