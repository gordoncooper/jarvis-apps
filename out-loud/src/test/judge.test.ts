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
test("it tells a model that passes on everything from one that answers everything, and both from one that knows", async () => {
  const deaf = await judge(() => "[pass]"); expect(deaf).toContain("talking to Jarvis   18 of 18"); expect(deaf).toContain("nobody asked for                      0 of 14"); expect(deaf).toContain("among other talk                8 of 8");
  const eager = await judge(() => "Right you are."); expect(eager).toContain("talking to Jarvis   0 of 18"); expect(eager).toContain("nobody asked for                      14 of 14"); expect(eager).toContain("others were talking 8 of 8"); expect(eager).toContain("Answers: 3 words usually");
  const theirs = /prime minister|gales|letter|football|Daniel|second one|Shoes|feed the cat|sister alone|late tonight|salt|Thursday|lunch|spoon|never came/;
  const wise = await judge((said) => { const all = said.replace(/^\[.*?\] /, ""), mine = /\b(?:time is it|roast|dark by|leeks|grams|machines|another word|Tokyo)\b/.test(all); return !theirs.test(all) ? "Yes." : mine ? "[part] Yes." : "[pass]"; }); expect(wise.match(/(\d+) of \1 right/g)).toHaveLength(5);
}, 30_000);
