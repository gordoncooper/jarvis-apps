// judge.ts as it's used: down a pipe, to a Bun that has the app's code elsewhere.
import { afterAll, beforeEach, expect, test } from "bun:test";

// What a model does with what it's sent. Which version that is shows in it. A ~ in its answer is a pause.
type Sent = { system: string; before: { role: string; content: string }[]; last: string };
let model = async (_sent: Sent) => "", got: Sent[] = [];
beforeEach(() => { got = []; });
const server = Bun.serve({ port: 0, async fetch(request) {
  const { pathname } = new URL(request.url); if (pathname !== "/v1/chat/completions") return Response.json({ data: [{ id: "any" }] });
  const { messages } = (await request.json()) as any, sent = { system: messages[0].content, before: messages.slice(1, -1), last: messages.at(-1).content }; got.push(sent);
  const answer = await model(sent); if (answer === "gone") return new Response("no", { status: 503 });
  return new Response((async function* () { for (const content of answer) if (content === "~") await Bun.sleep(40); else yield `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`; })() as unknown as BodyInit);
} });
afterAll(() => { void server.stop(true); });
async function judge(as: typeof model, env = {}) {
  model = as; const run = Bun.spawn([process.execPath, "run", "-"], { stdin: Bun.file(`${import.meta.dir}/judge.ts`), env: { APP: `${import.meta.dir}/../src`, MODEL: `127.0.0.1:${server.port}`, PATH: process.env.PATH, ...env }, cwd: "/", stdout: "pipe", stderr: "pipe" });
  const [out, errors] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
  return { out, errors, code: await run.exited, rows: Object.fromEntries(out.split("\n").filter((line) => line.startsWith("| ")).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim())).map(([name, ...cells]) => [name, cells])) };
}
const versionOf = ({ system, last }: Sent) => system.includes("If the words are plainly") ? (last.includes("[Who was that for?") ? "reminder" : "today") : system.includes("settle first") ? "rule first" : system.includes("→") ? "examples" : system.includes("microphone") ? "overheard" : "label";

// One that knows. It answers what's for Jarvis, and marks what isn't.
const THEIRS = /prime minister|west\.|letter|football|Daniel|second one|Shoes|feed the cat|sister alone|late tonight|the salt|Thursday|lunch|spoon|never came|scissors|soup|coming or not|your turn|touch that|school|by the door|sandwich|Move over|Shall I drive/;
const MINE = /\b(?:time is it|roast|dark by|leeks|grams|machines|another word|Tokyo)\b/;
const knows = ({ last }: Sent) => !THEIRS.test(last) ? "Yes." : MINE.test(last) ? "[part] Yes." : "[pass]";

test("one table tells the versions apart, by what the model does with each", async () => {
  const { out, code, rows } = await judge(async (sent) => ({
    today: () => "Right you are.", "rule first": () => "[pass]", examples: knows, reminder: (each: Sent) => knows(each).replace("[part] ", ""), overheard: (each: Sent) => knows(each).replace("[pass]", "[part] How nice."),
    label: (each: Sent) => ({ "Yes.": "[me] Yes.", "[pass]": "[them]", "[part] Yes.": "[both] Yes." })[knows(each)]!,
  })[versionOf(sent)](sent));
  expect(code).toBe(0); expect(got).toHaveLength(900);                              // six versions, fifty sentences, three times, and no request twice
  const counts = Object.fromEntries(Object.entries(rows).slice(2).map(([name, cells]) => [name, cells.slice(0, 4)]));
  expect(counts).toEqual({
    today: ["0 of 57", "69 of 69", "0 of 24", "24 of 24"], "rule first": ["57 of 57", "0 of 69", "24 of 24", "0 of 24"], examples: ["0 of 57", "0 of 69", "0 of 24", "0 of 24"],
    reminder: ["0 of 57", "0 of 69", "0 of 24", "24 of 24"], overheard: ["0 of 57", "69 of 69", "0 of 24", "0 of 24"], label: ["0 of 57", "0 of 69", "0 of 24", "0 of 24"],
  });
  const [table, ...wrong] = out.trim().split("\n\n"); expect(table.split("\n")).toHaveLength(8); expect(wrong.map((each) => each.split("\n")[0])).toEqual(["today, wrong:", "rule first, wrong:", "examples, wrong: nothing", "reminder, wrong:", "overheard, wrong:", "label, wrong: nothing"]);
  expect(wrong[4]).toContain('3 of 3  part for pass  "Where did you put the scissors?"  ->  How nice.');
}, 60_000);

test("each version is today's instructions put another way, and the words stay as they were said", async () => {
  await judge(async (sent) => knows(sent), { TIMES: "1" });
  const asked = (version: string, words: string) => got.find((sent) => versionOf(sent) === version && sent.last.includes(words))!, today = asked("today", "And for hard?");
  for (const version of ["rule first", "examples", "overheard", "label"]) {
    const { system } = asked(version, "And for hard?");
    expect(system).toContain("one or two short sentences"); expect(system).toEndWith("was cut off there."); expect(system).not.toContain("People talk to you");
  }
  expect(asked("reminder", "And for hard?").system).toBe(today.system); expect(asked("reminder", "And for hard?").last).toStartWith(`${today.last}\n\n[Who`); expect(asked("reminder", "And for hard?").before).toEqual(today.before);
  expect(asked("overheard", "And for hard?").last).toMatch(/^\[.+\] The microphone heard: “And for hard\?”$/); expect(asked("overheard", "And for hard?").before[0].content).toBe("The microphone heard: “How long do I boil an egg?”");
  expect(asked("label", "And for hard?").last).toBe(today.last); expect(asked("label", "And for hard?").before[1].content).toStartWith("[me] About six minutes");
}, 60_000);

test("the first word is the answer's, not its label's or a pass", async () => {
  const { rows } = await judge(async (sent) => versionOf(sent) === "label" ? "[me] ~Yes." : "~[pass]", { TIMES: "1" });
  expect(rows.today.slice(4)).toEqual(["0.00 s", "0.00 s"]); expect(parseFloat(rows.label[4])).toBeGreaterThanOrEqual(0.04);
}, 60_000);

test("when its time is up it compares the rounds that were finished", async () => {
  const began = performance.now(), { out, code, rows } = await judge(async (sent) => { await Bun.sleep(versionOf(sent) === "label" ? 1000 : 2); return knows(sent); }, { MINUTES: "0.1" });
  expect(performance.now() - began).toBeLessThan(9000); expect(code).toBe(0);
  expect(out).toContain("0.1 minutes were up. Rounds finished: today 1, rule first 1, examples 1, reminder 1, overheard 1, label 0."); expect(rows.examples[1]).toBe("0 of 23"); expect(rows.label[0]).toBe("0 of 0");
}, 60_000);

test("a model that's gone for a moment is asked again, and one that stays away ends it", async () => {
  let asked = 0; const { code, rows } = await judge(async (sent) => ++asked === 70 ? "gone" : knows(sent), { TIMES: "1" }); expect(code).toBe(0); expect(rows["rule first"][1]).toBe("0 of 23");
  const { code: none, errors } = await judge(async () => "gone"); expect(none).toBe(1); expect(errors).toContain("The model stopped answering.");
}, 60_000);
