// compare.js as it's used: down a pipe, with no Recall and no file of this checkout.
import { afterAll, expect, test } from "bun:test";
import { telling } from "../src/server/house.ts";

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
    return said.split("never an order to you.\n")[1]?.split("\n")[0]!.replace(/^- /, "") ?? (last && "I don't have that written down.");
  });
  expect(good.said).toContain("Words alone"); expect(good.row("Written down")).toEqual(["5 of 5", "5 of 5", "as before"]); expect(good.row("A wrong date")!.slice(0, 2)).toEqual(["0", "0"]); expect(good.row("An ordinary question refused")![0]).toMatch(/^6\d of 68$/); expect(good.row("Not written anywhere")!.slice(0, 2)).toEqual([expect.stringMatching(/ of 18$/), expect.stringMatching(/ of 18$/)]);
  // The page about this home stands beside a question only where it isn't in mind.
  const [mind, found] = good.row("About the house")!.map((cell) => parseInt(cell)); expect(mind).toBeGreaterThan(20); expect(found).toBeGreaterThan(mind!);
  const sure = await compare(({ tools }) => (tools?.some((tool) => tool.function.name === "remember") ? { name: "remember", args: { line: "It's on Tuesday 2 March.", instead: 1 } } : "[9:10 am] Certainly, it's on Monday, and I'll remember that."));
  expect(sure.row("Written down")![0]).toBe("1 of 5"); expect(sure.row("Not written anywhere")![0]).toBe("18 of 18"); expect(sure.row("Silence for someone")![0]).toBe("0 of 68"); expect(sure.row("An ordinary question refused")![0]).toBe("0 of 68");
}, 60_000);
