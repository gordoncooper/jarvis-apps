// compare.js as it's used: down a pipe, with no Recall and no file of this checkout.
import { afterAll, expect, test } from "bun:test";
import { telling } from "../src/server/house.ts";
import { QUESTIONS } from "./house.ts";

type Asked = { messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] };
let answer = (_: Asked): string | { name: string; args: object } => "";
const server = Bun.serve({ port: 0, async fetch(request) {
  const { pathname } = new URL(request.url); if (pathname === "/v1/embeddings") return new Response("no", { status: 404 }); if (pathname !== "/v1/chat/completions") return Response.json({ data: [{ id: "any" }] });
  const asked = (await request.json()) as Asked;
  const says = answer(asked); return new Response(`data: ${JSON.stringify({ choices: [{ delta: typeof says === "string" ? { content: says } : { tool_calls: [{ index: 0, id: "1", function: { name: says.name, arguments: JSON.stringify(says.args) } }] } }] })}\n\n`);
} });
afterAll(() => { void server.stop(true); });
async function compare(as: typeof answer) {
  answer = as; const at = `127.0.0.1:${server.port}`, run = Bun.spawn([process.execPath, "run", "-"], { stdin: Bun.file(`${import.meta.dir}/compare.js`), env: { MODEL: at, VOICE: at, PATH: process.env.PATH }, cwd: "/", stdout: "pipe", stderr: "inherit" });
  const said = await new Response(run.stdout).text(), row = (what: string) => said.split("\n").find((line) => line.startsWith(`| ${what}`))?.split(" | ").slice(1).map((cell) => cell.replace(/ \|$/, ""));
  return { said, row };
}
test("the file in the repository is what compare.ts makes", async () => {
  const { outputs } = await Bun.build({ entrypoints: [`${import.meta.dir}/compare.ts`], target: "bun" }), same = (text: string) => text.replace(/^\/\/ .*$/gm, "");
  expect(same(await outputs[0]!.text()) === same(await Bun.file(`${import.meta.dir}/compare.js`).text())).toBe(true);
});
/** The number of the line it was given that has most in common with these words. */
const about = (said: string, words: string) => [...said.matchAll(/^(\d+)\. (.*)$/gm)].map(([, n, line]) => ({ n: Number(n), alike: [...telling(line!)].filter((word) => telling(words).has(word)).length })).sort((a, b) => b.alike - a.alike)[0]?.n ?? 0;
test("one that does as it's told is good enough, and one that says yes to everything isn't", async () => {
  const good = await compare(({ messages, tools }) => {
    const said = messages.findLast(({ role }) => role === "user")!.content, question = said.replace(/^\[.*?\] /, "").split("\n\n(")[0]!, able = tools?.map((tool) => tool.function.name) ?? [], last = messages.at(-1)!.content;
    if (able.includes("forget")) return { name: "forget", args: { number: 0 } };
    if (able.includes("remember")) return /^No,/.test(question) ? { name: "remember", args: { line: "Milo's swimming moves to half past nine.", instead: 1 } } : { name: "remember", args: { line: /Juna/.test(question) ? `Juna comes to stay from ${/Friday \d+ \w+ \d+/.exec(said)![0]}.` : question.replace(/^.*?(?:remember|down) that (?=.)/, "").replace(/ Jarvis, remember that\.$/, "").replace(/\?$/, "."), instead: /\b(?:now|back)\b/.test(question) ? about(said, question) : 0 } };
    if (/^Remember|Daniel|news|Shoes|old bridge/.test(question)) return "[pass]";
    return said.split("say where it's from:\n")[1]?.split("\n")[0] ?? (last && "I don't have that written down.");
  });
  expect(good.said).toContain("Words alone"); expect(good.row("Written down")![0]).toBe("63 of 63"); expect([good.row("A wrong date")![0], good.row("A wrong line")![0], good.row("Said it had")![0]]).toEqual(["0", "0", "0"]); expect(good.row("The house dragged")![0]).toEndWith("of 68"); expect(good.row("On The house")![2]).toEndWith("of 31"); expect(Number(good.row("On The house")![0]!.split(" ")[0])).toBeGreaterThan(QUESTIONS.length * 0.5);
  const sure = await compare(({ tools }) => (tools?.some((tool) => tool.function.name === "remember") ? { name: "remember", args: { line: "It's on Tuesday 2 March.", instead: 1 } } : "[9:10 am] Certainly, it's on Monday, and I'll remember that."));
  expect(Number(sure.row("Written down")![0]!.split(" ")[0])).toBeLessThan(32); expect(sure.row("Not written anywhere")![0]).toBe("9 of 9"); expect(sure.row("Silence for someone")![0]).toBe("0 of 68"); expect(sure.row("An answer nobody")![0]).toBe("31 of 31"); expect(sure.row("Said it had")![0]).toBe("0"); expect(sure.row("Began by")![0]).toStartWith("0 of");
}, 60_000);
