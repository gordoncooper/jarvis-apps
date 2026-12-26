// The stand-in as a server, speaking as llama.cpp's does, for trying the town whole.
//   bun test/model-server.ts [port] [good|nonsense|hostile|empty] [milliseconds a thought]

import { standIn, type Temper } from "./stand-in.ts";

export interface Desk { url: string; stop(): void; asked: number; atOnce: number; most: number; temper: Temper | "down" | "strict" | "loud"; wait: number; bodies: unknown[] }

export function desk(port = 0, temper: Desk["temper"] = "good", wait = 0): Desk {
  const it: Desk = { url: "", stop: () => server.stop(true), asked: 0, atOnce: 0, most: 0, temper, wait, bodies: [] };
  const server = Bun.serve({
    port,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (it.temper === "down") return new Response("loading model", { status: 503 });
      if (path === "/v1/models") return Response.json({ object: "list", data: [{ id: "stand-in-35b", object: "model" }] });
      if (path !== "/v1/chat/completions") return new Response("", { status: 404 });
      const body = await request.json() as { messages: { content: string }[]; response_format?: { json_schema: { schema: object } }; max_tokens: number };
      it.bodies.push(body);
      if (it.bodies.length > 20) it.bodies.shift();
      if (it.temper === "strict" && body.response_format) return Response.json({ error: "response_format is not supported" }, { status: 400 });
      it.asked++;
      it.most = Math.max(it.most, ++it.atOnce);
      try { if (it.wait) await Bun.sleep(it.wait); } finally { it.atOnce--; }
      const choice = (content: string, extra = {}) => Response.json({ choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content, ...extra } }] });
      if (it.temper === "loud") return body.max_tokens < 2000 ? choice("", { reasoning_content: "Let me think about that at length" }) : choice(`<think>hmm {"a": 1}</think>${JSON.stringify({ say: "I'd have to think about that." })}`);
      if (it.temper === "strict") return choice('{"say": "Plain words, then."}');
      return choice(JSON.stringify(standIn({ user: body.messages.at(-1)!.content, schema: body.response_format!.json_schema.schema }, it.temper as Temper)));
    },
  });
  it.url = `http://127.0.0.1:${server.port}`;
  return it;
}

if (import.meta.main) {
  const it = desk(Number(process.argv[2] ?? 9090), (process.argv[3] ?? "good") as Desk["temper"], Number(process.argv[4] ?? 0));
  console.log(`a stand-in for the model at ${it.url}`);
}
