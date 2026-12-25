import { expect, test } from "bun:test";
import { eachWord, indexed, parse, stem } from "../src/public/words.js";
import { excerpt, light, matcher, read } from "../src/public/rank.js";

const words = (text: string) => { const out: string[] = []; eachWord(text, (w) => out.push(w)); return out; };
const why = (text: string, q: string, more: { title?: string; trail?: string } = {}) => { const query = parse(q); return read({ title: "", trail: "", ...more, text }, query, matcher(query)); };

test("an identifier is found whole, by its parts, and however it's joined", () => {
  for (const written of ["min_bar", "minBar", "min-bar", "MIN_BAR"]) expect(words(written)).toEqual(["min", "bar", "minbar"]);
  expect(words("parseHTTPResponse")).toEqual(["parse", "http", "response", "parsehttpresponse"]);
  expect(words("v3.1.1")).toEqual(["v3", "1", "1", "v3.1.1", "3.1.1"]);
  expect(words("LV460i E04")).toEqual(["lv", "460i", "lv460i", "e04"]);
  // Apart or together, a number and its unit are one word.
  for (const written of ["18mm", "18 mm", "18\u00a0mm"]) expect(words(written)).toEqual(["18", "mm", "18mm"]);
  expect(words("LV 450 in 2026, £1,250")).toEqual(["lv", "450", "lv450", "in", "2026", "1", "250", "1250"]);
});

test("accents, apostrophes and scripts without spaces", () => {
  expect(words("Müller’s don't l'eau Straße")).toEqual(["muller", "dont", "eau", "strasse"]);
  expect(words("避難場所")).toEqual(["避難", "難場", "場所", "所"]);
  expect(words("E04エラー")).toEqual(["e04", "エラ", "ラー", "ー"]);
});

test("every word's place is its own", () => {
  const text = "Set readBoilerPressure() to 1.5 bar; l'eau 避難場所 in Müller’s café.";
  eachWord(text, (w, s, e) => { expect(e).toBeGreaterThan(s); expect(e).toBeLessThanOrEqual(text.length); if (/^[a-z]+$/.test(w) && w !== "muller" && w !== "cafe") expect(text.slice(s, e).toLowerCase()).toBe(w); });
});

test("Porter's own examples", () => {
  const pairs = { caresses: "caress", ponies: "poni", cats: "cat", agreed: "agre", plastered: "plaster", motoring: "motor", hopping: "hop", filing: "file", happy: "happi", relational: "relat", digitizer: "digit", triplicate: "triplic", hopefulness: "hope", revival: "reviv", adjustable: "adjust", adoption: "adopt", rate: "rate", controlling: "control" };
  for (const [word, want] of Object.entries(pairs)) expect(stem(word)).toBe(want);
  expect(indexed("serviced")).toBe("serviced ~servic");
});

test("a question is its telling words, unless there are none", () => {
  expect(parse("what is the boiler's pressure").terms.map((t) => t.w)).toEqual(["boiler", "pressure"]);
  expect(parse("how to").terms.map((t) => t.w)).toEqual(["how", "to"]);
  expect(parse('the "spare key" hook').phrases).toEqual(["spare key"]);
  expect(parse("boiler pres", true).terms[1]!.prefix).toBe(true);
  expect(parse("boiler pres ", true).terms[1]!.prefix).toBe(false);
});

test("the light says what can be checked, and never more", () => {
  expect(light(why("The boiler pressure is low.", "boiler pressure"))).toBe(4);
  expect(light(why("The boiler shows its reading and the pressure is low.", "boiler pressure"))).toBe(3);
  expect(light(why("The boiler is new. It's quiet. The pressure is low.", "boiler pressure"))).toBe(2);
  expect(light(why("Only the pressure is here.", "boiler pressure gauge valve"))).toBeLessThan(2);
  const heading = why("Keep it at 1.2.", "boiler pressure", { trail: "Boiler › Pressure" });
  expect([heading.how, heading.missing]).toEqual(["heading", []]);
  expect(why("The boiler.", "boiler pressure").missing).toEqual(["pressure"]);
});

test("an excerpt shows the match, marks it, and stays within bounds", () => {
  const text = `${"Nothing to see here. ".repeat(60)}\nThe spare   key hangs\nbehind the door. ${"More of the same. ".repeat(40)}`;
  const { text: cut, marks } = excerpt(text, why(text, "spare key").hits, "text", 200);
  expect(marks.map(([s, e]) => cut.slice(s, e))).toEqual(["spare", "key"]);
  expect(cut.indexOf("spare")).toBeLessThan(120);
  expect(cut.length).toBeLessThanOrEqual(200);
  const code = "function a() {\n\treturn 1;\n}\n\nfunction flushPending() {\n\treturn 2;\n}\n", shown = excerpt(code, why(code, "flushPending").hits, "code");
  expect([shown.text.split("\n")[0], shown.line]).toEqual(["function flushPending() {", 4]);
});
