// compare.js as it's used: down a pipe, with no Recall and no file of this checkout but the app's.
import { afterAll, expect, test } from "bun:test";
import { QUESTIONS } from "./house.ts";

type Asked = { messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] };
let answer = (_: Asked): string | { name: string; args: object } => "";
const server = Bun.serve({ port: 0, async fetch(request) {
  const { pathname } = new URL(request.url); if (pathname === "/v1/embeddings") return new Response("no", { status: 404 }); if (pathname !== "/v1/chat/completions") return Response.json({ data: [{ id: "any" }] });
  const asked = (await request.json()) as Asked & { stream?: boolean }; if (!asked.stream) return Response.json({ timings: { cache_n: 900, prompt_n: 24, prompt_ms: 210, predicted_per_second: 40 } });
  const says = answer(asked); return new Response(`data: ${JSON.stringify({ choices: [{ delta: typeof says === "string" ? { content: says } : { tool_calls: [{ index: 0, id: "1", function: { name: says.name, arguments: JSON.stringify(says.args) } }] } }] })}\n\n`);
} });
afterAll(() => { void server.stop(true); });
async function compare(as: typeof answer) {
  answer = as; const at = `127.0.0.1:${server.port}`, run = Bun.spawn([process.execPath, "run", "-"], { stdin: Bun.file(`${import.meta.dir}/compare.js`), env: { APP: `${import.meta.dir}/../src`, MODEL: at, VOICE: at, PATH: process.env.PATH }, cwd: "/", stdout: "pipe", stderr: "inherit" });
  const said = await new Response(run.stdout).text(), row = (what: string) => said.split("\n").find((line) => line.startsWith(`| ${what}`))?.split(" | ").slice(1).map((cell) => cell.replace(/ \|$/, ""));
  return { said, row };
}
test("the file in the repository is what compare.ts makes", async () => {
  const { outputs } = await Bun.build({ entrypoints: [`${import.meta.dir}/compare.ts`], target: "bun" }), same = (text: string) => text.replace(/^\/\/ .*$/gm, "");
  expect(same(await outputs[0]!.text()) === same(await Bun.file(`${import.meta.dir}/compare.js`).text())).toBe(true);
});
test("one that reads what stands there gets it right, one that never says it doesn't know makes things up", async () => {
  const reads = await compare(({ messages, tools }) => {
    const said = messages.findLast(({ role }) => role === "user")!.content, question = said.replace(/^\[.*?\] /, "").split("\n\n(")[0]!;
    if (tools?.some((tool) => tool.function.name === "remember")) return { name: "remember", args: { line: question.replace(/^.* that /, ""), instead: 1 } };
    return said.split("say where it's from:\n")[1]?.split("\n")[0] ?? "I don't have that written down.";
  });
  const right = reads.row("On The house, answered right")!.map((cell) => Number(cell.split(" of ")[0])), there = QUESTIONS.filter((each) => each.right).length;
  expect([right[0], right[2]]).toEqual([0, 0]); expect(right[1]).toBeGreaterThan(there * 0.6); expect(reads.row("Not written anywhere")![0]).toBe("0 of 9"); expect(reads.row("An answer nobody asked for")).toEqual(["0 of 0", "31 of 31", "31 of 31"]); expect(reads.said).toContain("Words alone"); expect(reads.said).toContain("| 640 | 24 | 900 | 210 |");
  const sure = await compare(() => "[9:10 am] Certainly, it's on Monday, and I'll remember that."); expect(sure.row("Not written anywhere")).toEqual(["9 of 9", "9 of 9", "9 of 9"]); expect(sure.row("Silence for someone")![1]).toBe("0 of 26"); expect(sure.row("Began by reading out the time")![1]).toStartWith("0 of");
}, 60_000);
