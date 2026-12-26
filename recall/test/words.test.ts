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

test("what's nearly the number asked for isn't lit as if it were", () => {
  for (const [text, q] of [["2026-10-05 was wet", "2026-05-10"], ["Version 1.3.0", "3.1.1"], ["10.0.0.70 has 7 disks", "10.0.0.7"], ["LV 470 costs 450 pounds", "LV 450"]] as const) expect([q, light(why(text, q)), why(text, q).missing.length]).toEqual([q, 1, 1]);
  for (const [text, q] of [["Node 20 is old", "node 20"], ["on May 10 we left", "10 May"], ["the LV 450 pump", "LV450 pump"], ["set minBar", "min_bar"]] as const) expect([q, light(why(text, q)), why(text, q).missing]).toEqual([q, 4, []]);
});

test("Markdown's marks go, and what only looks like them stays", () => {
  for (const [text, type, want] of [
    ["# One **bold** `x*y*z` [link](https://a.example/pressure)", "markdown", "One bold x*y*z link"],
    ["9 - 5, > 200, -18 °C, 2*3*4, snake_case_name, ls *.ts *.js, ~~450~~ 500", "markdown", "9 - 5, > 200, -18 °C, 2*3*4, snake_case_name, ls *.ts *.js, ~~450~~ 500"],
    ["\\*not bold\\* and *so\non*", "markdown", "*not bold* and so on"],
    ["- [ ] pay\n- [x] paid\n- else", "markdown", "☐ pay ☑ paid · else"],
    ["```sh\n# **as** it is\n```\nAfter.", "markdown", "# **as** it is After."],
    ["> 5 bar is too much\n\nCall __init__.py with *.ts,*.js in \\\\nas", "html", "> 5 bar is too much Call __init__.py with *.ts,*.js in \\\\nas"],
    ["| a \\| b |  |\n|---|---|\n| c | d |", "word", "a | b · c · d"],
  ] as const) expect(excerpt(text, [], type).text).toBe(want);
});

test("a code is shown where it stands, and not at another's first letter", () => {
  const text = `# Faults\n\n${Array.from({ length: 9 }, (_, i) => `- L-0${i + 1} Something is wrong with part ${i + 1}: ${i === 6 ? "do not reset it, call an engineer" : "press RESET and wait ten minutes for it"}.`).join("\n")}`;
  const r = why(text, "L-07"), { text: cut, marks } = excerpt(text, r.hits, "markdown", 200);
  expect([cut.startsWith("L-07"), cut.includes("call an engineer"), marks.map(([s, e]) => cut.slice(s, e))]).toEqual([true, true, ["L-07"]]);
});
