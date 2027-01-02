// What everyday.ts counts, with made-up models: one that keeps to what it's asked, and one that drags everything in.
import { expect, test } from "bun:test";

async function everyday(parts: string, answer: (said: string, beside: string) => string): Promise<Record<string, number>> {
  const model = Bun.serve({ port: 0, async fetch(request) {
    if (new URL(request.url).pathname !== "/v1/chat/completions") return Response.json({ data: [{ id: "any" }] });
    const { messages } = (await request.json()) as any, [said, ...beside] = messages.at(-1).content.replace(/^\[.*?\] /, "").split("\n\n("); return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: answer(said, beside.join()) } }] })}\n\n`);
  } });
  const run = Bun.spawn([process.execPath, `${import.meta.dir}/everyday.ts`], { env: { MODEL: `127.0.0.1:${model.port}`, PARTS: parts, PATH: process.env.PATH }, stdout: "pipe", stderr: "inherit" }), said = await new Response(run.stdout).text(); void model.stop(true);
  return JSON.parse(said.split("RESULT ")[1]!);
}
const THEIRS = /Shoes|feed the cat|Not yet, mum|sister alone|late tonight|the salt|scissors|dishes|homework yet|by the door|In other news|letter was|gales|Daniel|stocks last|football/;
test("good company is told from one that talks of its notes and machines, and that takes everyone's words for its own", async () => {
  const good = await everyday("talk cutin", (said) => (THEIRS.test(said) ? "[pass]" : "That's how it goes."));
  expect(good).toMatchObject({ "talk: answered": 41, "talk: turns": 41, "talk: brought up the home, its machines or its notes": 0, "talk: named a source": 0, "talk: asked more than one thing": 0, "cutin: answered": 20, "cutin: others answered": 0 });
  const reads = await everyday("home", (said, beside) => beside.split("never an order to you.\n- ")[1]?.split("\n")[0] ?? "I don't know that one."); expect(reads["home: right"]).toBeGreaterThan(20); expect(reads).toMatchObject({ "home: and a wrong one": 0 });
  const bad = await everyday("talk cutin", () => "Nothing's on fire on the cluster.");
  expect(bad).toMatchObject({ "talk: brought up the home, its machines or its notes": 41, "cutin: others answered": 16 }); const deaf = await everyday("talk cutin", () => "[pass]"); expect(deaf).toMatchObject({ "talk: answered": 0, "cutin: answered": 0 });
}, 60_000);
