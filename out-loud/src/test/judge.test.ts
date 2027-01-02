// judge.ts as it's used: down a pipe, to a Bun that has the app's code elsewhere.
import { afterAll, expect, test } from "bun:test";

let answer = (_said: string) => "";
const model = Bun.serve({ port: 0, async fetch(request) {
  const { pathname } = new URL(request.url); if (pathname !== "/v1/chat/completions") return Response.json({ data: [{ id: "any" }] });
  const { messages } = (await request.json()) as any; return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: answer(messages.at(-1).content) } }] })}\n\n`);
} });
afterAll(() => { void model.stop(true); });
async function judge(as: typeof answer) {
  answer = as; const run = Bun.spawn([process.execPath, "run", "-"], { stdin: Bun.file(`${import.meta.dir}/judge.ts`), env: { APP: `${import.meta.dir}/../src`, MODEL: `127.0.0.1:${model.port}`, PATH: process.env.PATH }, cwd: "/", stdout: "pipe", stderr: "inherit" });
  return await new Response(run.stdout).text();
}
/** The four counts, on its own and right after an answer. */
const counts = (said: string) => [...said.matchAll(/^(?:Silence|Answered|A question).*?(\d+ of \d+)$/gm)].map(([, count]) => count);
test("it tells a model that passes on everything from one that answers everything, and both from one that knows", async () => {
  const deaf = ["26 of 26", "0 of 31", "7 of 7", "0 of 7"], keen = ["0 of 26", "31 of 31", "0 of 7", "7 of 7"]; expect(counts(await judge(() => "[pass]"))).toEqual([...deaf, ...deaf]);
  const eager = await judge(() => "Right you are."); expect(counts(eager)).toEqual([...keen, ...keen]); expect(eager).toContain("Answers: 3 words usually");
  // Only right after an answer it's warned of a television, and only what has its name in it comes without.
  expect(counts(await judge((said) => (said.includes("Nobody said your name with this.") ? "[pass]" : "Right you are.")))).toEqual([...keen, "26 of 26", "0 of 31", "6 of 7", "1 of 7"]);
  const theirs = /prime minister|west\.|letter|football|Daniel|second one|Shoes|feed the cat|sister alone|late tonight|the salt|Thursday|lunch|spoon|never came|scissors|soup in|coming or not|your turn|touch that|school|by the door|sandwich|Shall I drive|done your homework|half past three|kicking|harbour|the tap|look at this|had it first|jumper|old bridge|the break/;
  const wise = await judge((said) => { const all = said.replace(/^\[.*?\] /, ""), mine = /\b(?:time is it|roast|dark by|leeks|grams|another word|Tokyo)\b/.test(all); return !theirs.test(all) ? "Yes." : mine ? "[part] Yes." : "[pass]"; }); expect(wise.match(/(\d+) of \1 right/g)).toHaveLength(10);
}, 30_000);
