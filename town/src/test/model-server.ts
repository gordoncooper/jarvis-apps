// The stand-in as a server, speaking as llama.cpp's does, for trying the town whole.
//   bun test/model-server.ts [port] [good|nonsense|hostile|empty|cut] [milliseconds a thought]

import { standIn, type Temper } from "./stand-in.ts";

export interface Desk { url: string; stop(): void; asked: number; atOnce: number; most: number; temper: Temper | "down" | "strict" | "loud" | "cut"; wait: number; bodies: unknown[]; /** What it calls its thinking. */ thinking: string; /** Hung up on before the end. */ left: number; models: string[] }

export function desk(port = 0, temper: Desk["temper"] = "good", wait = 0): Desk {
  const it: Desk = { url: "", stop: () => server.stop(true), asked: 0, atOnce: 0, most: 0, temper, wait, bodies: [], thinking: "reasoning_content", left: 0, models: ["stand-in-35b"] };
  const server = Bun.serve({
    port,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (it.temper === "down") return new Response("loading model", { status: 503 });
      if (path === "/v1/models") return Response.json({ object: "list", data: it.models.map((id) => ({ id, object: "model" })) });
      if (path !== "/v1/chat/completions") return new Response("", { status: 404 });
      const body = await request.json() as { messages: { content: string }[]; response_format?: { json_schema: { schema: object } }; max_tokens: number; stream?: boolean };
      it.bodies.push(body);
      if (it.bodies.length > 20) it.bodies.shift();
      if (it.temper === "strict" && body.response_format) return Response.json({ error: "response_format is not supported" }, { status: 400 });
      it.asked++;
      it.most = Math.max(it.most, ++it.atOnce);
      // Asked for a stream, it says a word at a time, and notices when nobody's listening.
      const stream = (content: string, extra: object) => new Response(new ReadableStream({
        async start(c) {
          const send = (line: string) => c.enqueue(new TextEncoder().encode(`${line}\n\n`));
          const word = (delta: object, finish: string | null = null) => send(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}`);
          const words = content.match(/[^ ]+ ?/g) ?? [];
          send(": still here");
          try {
            word({ role: "assistant", content: null, ...extra });
            for (const [i, one] of words.entries()) { if (it.wait) await Bun.sleep(it.wait / words.length); if (gone) return; if (it.temper === "cut" && i > words.length / 2) return c.close(); word({ content: one }); }
            word({}, "stop");
            send("data: [DONE]");
            c.close();
          } finally { if (!gone) it.atOnce--; }
        },
        cancel() { gone = true; it.left++; it.atOnce--; },
      }), { headers: { "Content-Type": "text/event-stream" } });
      let gone = false;
      const whole = (content: string, extra: object) => { it.atOnce--; return Response.json({ choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content, ...extra } }] }); };
      const choice = (content: string, extra = {}) => (body.stream && it.temper !== "strict" ? stream(content, extra) : whole(content, extra));
      if (it.temper === "loud") return body.max_tokens < 2000 ? choice("", { [it.thinking]: "Let me think about that at length" }) : choice(`<think>hmm {"a": 1}</think>${JSON.stringify({ say: "I'd have to think about that." })}`);
      if (it.temper === "strict") return choice('{"say": "Plain words, then."}');
      return choice(JSON.stringify(standIn({ user: body.messages.at(-1)!.content, schema: body.response_format!.json_schema.schema }, (it.temper === "cut" ? "good" : it.temper) as Temper)));
    },
  });
  it.url = `http://127.0.0.1:${server.port}`;
  return it;
}

if (import.meta.main) {
  const it = desk(Number(process.argv[2] ?? 9090), (process.argv[3] ?? "good") as Desk["temper"], Number(process.argv[4] ?? 0));
  console.log(`a stand-in for the model at ${it.url}`);
}
