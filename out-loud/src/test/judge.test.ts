// judge.ts as it's used: down a pipe, to a Bun that has the app's code elsewhere.
import { afterAll, beforeEach, expect, test } from "bun:test";

// What a model does with what it's sent. Which version that is shows in it. A ~ in its answer is a pause. `likely`: how
// likely [pass] was, whatever it wrote, spread over two ways to begin it.
type Sent = { system: string; before: { role: string; content: string }[]; last: string }; type Answer = string | { answer: string; likely: number };
let model = async (_sent: Sent): Promise<Answer> => "", got: Sent[] = [];
beforeEach(() => { got = []; });
const server = Bun.serve({ port: 0, async fetch(request) {
  const { pathname } = new URL(request.url); if (pathname !== "/v1/chat/completions") return Response.json({ data: [{ id: "any" }] });
  const { messages, n_probs } = (await request.json()) as any, sent = { system: messages[0].content, before: messages.slice(1, -1), last: messages.at(-1).content }; got.push(sent);
  const said = await model(sent), { answer, likely } = typeof said === "string" ? { answer: said } as { answer: string; likely?: number } : said; if (answer === "gone") return new Response("no", { status: 503 });
  let logprobs: object | undefined = likely === undefined || !n_probs ? undefined : { content: [{ token: answer[0], top_logprobs: [["[", likely * 0.75], [" [p", likely * 0.25], ["(", 0.3], ["The", 0.2]].map(([token, p]) => ({ token, logprob: Math.log(p as number) })) }] };
  return new Response((async function* () { for (const content of answer) if (content === "~") await Bun.sleep(40); else { yield `data: ${JSON.stringify({ choices: [{ delta: { content }, logprobs }] })}\n\n`; logprobs = undefined; } })() as unknown as BodyInit);
} });
afterAll(() => { void server.stop(true); });
async function judge(as: typeof model, env = {}) {
  model = as; const run = Bun.spawn([process.execPath, "run", "-"], { stdin: Bun.file(`${import.meta.dir}/judge.ts`), env: { APP: `${import.meta.dir}/../src`, MODEL: `127.0.0.1:${server.port}`, PATH: process.env.PATH, ...env }, cwd: "/", stdout: "pipe", stderr: "pipe" });
  const [out, errors] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text()]);
  return { out, errors, code: await run.exited, rows: Object.fromEntries(out.split("\n").filter((line) => line.startsWith("| ")).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim())).map(([name, ...cells]) => [name, cells])) };
}
const versionOf = ({ system }: Sent) => system.includes("If the words are plainly") ? "today" : system.includes("with no body") ? "no body" : "time apart";

// One that knows. It answers what's for Jarvis, and marks what isn't.
const THEIRS = /prime minister|west\.|letter|football|Daniel|second one|Shoes|feed the cat|sister alone|late tonight|the salt|Thursday|lunch|spoon|never came|scissors|soup in|coming or not|your turn|touch that|school|by the door|sandwich|Shall I drive|done your homework|half past three|kicking|harbour|the tap|look at this|had it first|jumper|old bridge|the break/;
const MINE = /\b(?:time is it|roast|dark by|leeks|grams|another word|Tokyo)\b/;
const theirs = ({ last }: Sent) => THEIRS.test(last) && !MINE.test(last), knows = (sent: Sent) => !THEIRS.test(sent.last) ? "Yes." : theirs(sent) ? "[pass]" : "(part) Yes.";

test("one table tells the versions apart, and what a likelihood would make of them", async () => {
  // It answers everything, but where it shouldn't, [pass] came close.
  const { out, code, rows } = await judge(async (sent) => ({ today: "Right you are.", "time apart": { answer: theirs(sent) ? "How nice." : knows(sent), likely: theirs(sent) ? 0.35 : 0.004 }, "no body": { answer: knows(sent), likely: theirs(sent) ? 0.9 : 0.004 } })[versionOf(sent)]);
  expect(code).toBe(0); expect(got).toHaveLength(576);                              // three versions, sixty-four sentences, three times, and no request twice
  expect(Object.fromEntries(Object.entries(rows).slice(2).map(([name, cells]) => [name, cells.slice(0, 4)]))).toEqual({
    today: ["0 of 78", "93 of 93", "0 of 21", "21 of 21"], "time apart": ["0 of 78", "93 of 93", "0 of 21", "0 of 21"], "time apart, likelihood": ["0 of 78", "0 of 93", "0 of 21", "0 of 21"], "no body": ["0 of 78", "0 of 93", "0 of 21", "0 of 21"], "no body, likelihood": ["0 of 78", "0 of 93", "0 of 21", "0 of 21"],
  });
  expect(out).toContain("  0.4   0 of 78, 93 of 93, 0 of 21\n  0.3   0 of 78, 0 of 93, 0 of 21"); expect(out).toContain('3 of 3  answer for pass  "Where did you put the scissors?"  ->  How nice.'); expect(out).toContain("no body, wrong: nothing"); expect(out.indexOf("| no body")).toBeLessThan(out.indexOf("wrong:"));
}, 60_000);

test("a likelihood is counted on the sentences it wasn't chosen on", async () => {
  // Any bar that's right for one half is wrong for the other.
  const order: string[] = []; const { rows } = await judge(async (sent) => { const words = sent.last.replace(/^.*\n\n/, ""), odd = new Set(ODD).has(words); order.push(words); return { answer: "Yes.", likely: odd ? (theirs(sent) ? 0.045 : 0.004) : theirs(sent) ? 0.6 : 0.25 }; }, { TIMES: "1" });
  const [silent, all] = rows["no body, likelihood"][0].split(" of ").map(Number), [awake, others] = rows["no body, likelihood"][1].split(" of ").map(Number); expect([all, others]).toEqual([26, 31]); expect(silent).toBeGreaterThan(9); expect(awake).toBeGreaterThan(9);
}, 60_000);
// Every other sentence of each list in judge.ts.
const ODD = [...(await Bun.file(`${import.meta.dir}/judge.ts`).text()).matchAll(/said: \[(.*)\] \}/g)].flatMap(([, list]) => (JSON.parse(`[${list}]`) as string[]).filter((_, n) => n % 2));

test("an answer that begins by reading out the time is none, whoever it was for", async () => {
  const { rows, out } = await judge(async (sent) => { const { last } = sent, time = last.match(/^\[(.*?)\]|^Time: (.*)/)!; return versionOf(sent) === "today" ? `[${time[1]}] Yes.` : last.includes("What time") ? time[2].split(", ")[1] : `${time[2].split(", ")[1]}, yes.`; }, { TIMES: "1" });
  expect(rows.today.slice(0, 3)).toEqual(["26 of 26", "31 of 31", "7 of 7"]); expect(rows["no body"].slice(0, 2)).toEqual(["25 of 26", "31 of 31"]); expect(out).toContain('time for answer  "My sister says'); expect(out).toContain("no body: this server doesn't say how likely a word was.");
}, 60_000);

test("each version is today's instructions put another way, and the words stay as they were said", async () => {
  await judge(async (sent) => knows(sent), { TIMES: "1" });
  const asked = (version: string, words: string) => got.find((sent) => versionOf(sent) === version && sent.last.includes(words))!, today = asked("today", "And for hard?"), time = today.last.match(/^\[(.+)\] And for hard\?$/)![1];
  for (const version of ["time apart", "no body"]) { const { system, last, before } = asked(version, "And for hard?"); expect(system).toContain("one or two short sentences"); expect(system).toContain("(part)"); expect(system).toEndWith("was cut off there."); expect(system).not.toMatch(/People talk to you|square brackets/); expect(last).toBe(`Time: ${time}\n\nAnd for hard?`); expect(before).toEqual(today.before); }
}, 60_000);

test("the first word is the answer's, not its mark's or a pass", async () => {
  const { rows } = await judge(async (sent) => versionOf(sent) === "no body" ? "(part) ~Yes." : "~[pass]", { TIMES: "1" });
  expect(rows.today.slice(4)).toEqual(["0.00 s", "0.00 s"]); expect(parseFloat(rows["no body"][4])).toBeGreaterThanOrEqual(0.04);
}, 60_000);

test("when its time is up it compares the rounds that were finished", async () => {
  const began = performance.now(), { out, code, rows } = await judge(async (sent) => { await Bun.sleep(versionOf(sent) === "no body" ? 1000 : 2); return knows(sent); }, { MINUTES: "0.05" });
  expect(performance.now() - began).toBeLessThan(6000); expect(code).toBe(0);
  expect(out).toContain("0.05 minutes were up. Rounds finished: today 1, time apart 1, no body 0."); expect(rows["time apart"][1]).toBe("0 of 31"); expect(rows["no body"][0]).toBe("0 of 0");
}, 60_000);

test("a model that's gone for a moment is asked again, and one that stays away ends it", async () => {
  let asked = 0; const { code, rows } = await judge(async (sent) => ++asked === 70 ? "gone" : knows(sent), { TIMES: "1" }); expect(code).toBe(0); expect(rows["time apart"][1]).toBe("0 of 31");
  const { code: none, errors } = await judge(async () => "gone"); expect(none).toBe(1); expect(errors).toContain("The model stopped answering.");
}, 60_000);
