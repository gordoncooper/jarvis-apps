// A stand-in for the model: speaks just enough of OpenAI's API. What it writes follows the words asked for:
// "broken" writes a game that crashes once, "hopeless" one that never works, "hostile" one that tries to get
// out, "blank" one that draws nothing, "endless-loop" one that hangs; anything else a good one. With "quiet"
// in the request, or HOLD=1, it sends keep-alive comments and then everything at once, as a background lane does.
//   bun test/standin.ts [port]      PACE=<ms between pieces>  ROOM=<tokens it holds>
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const dir = join(import.meta.dir, "games"),
  say = (f: string) => readFileSync(join(dir, `${f}.js`), "utf8"),
  wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** What a trick may do to one call: answer with an error status, stop in the middle, say so in the stream, keep the line open
 *  for good with nothing but comments, or say something else. */
type Trick = number | "cut" | "error" | "hum" | { status: number; headers: Record<string, string> } | { text: string; end?: string };

export function standIn(
  port = 0,
  o: {
    pace?: number;
    hold?: number;
    /** Still loading: no list of models, as it was once, or "listed": the list is there and only /health says so, as in llama-server now. */
    loading?: () => boolean | "listed";
    names?: string[];
    /** A small context the server says nothing about, as LocalAI does: a request that's longer is refused, and an answer stops where
     *  the two together fill it. `late`: the refusal comes as an event on a line that's already open, as from Switchboard. */
    room?: number;
    late?: boolean;
    trick?: (call: number, body: any) => Trick | undefined;
  } = {},
) {
  const asked: any[] = [];
  let running = 0,
    most = 0;
  const pace = o.pace ?? 0;
  const server = Bun.serve({
    port,
    idleTimeout: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/v1/models")
        return o.loading?.() === true
          ? Response.json({ error: { code: 503, message: "Loading model" } }, { status: 503 })
          : Response.json({ object: "list", data: (o.names ?? ["stand-in-35b"]).map((id) => ({ id, object: "model" })) });
      if (path === "/health") return Response.json({}, { status: o.loading?.() ? 503 : 200 });
      if (path === "/props" && o.room) return new Response("no", { status: 404 });
      if (path === "/props") return Response.json({ total_slots: 1, default_generation_settings: { n_ctx: 32768 } });
      if (path !== "/v1/chat/completions") return new Response("no", { status: 404 });
      const body = (await req.json()) as any;
      asked.push(body);
      const last: string = body.messages.at(-1).content,
        request = last.match(/"""([\s\S]*?)"""/)?.[1] ?? "",
        mend = /What went wrong:/.test(last),
        plan = /plan (it|the new game)\./.test(last);
      const kind = (mend ? last : request).match(/\b(broken|hopeless|hostile|blank|endless-loop|instant)\b/)?.[1] ?? "good",
        hold = o.hold ?? (/quiet/.test(request) ? 4000 : 0);
      const long = Math.round(body.messages.reduce((n: number, m: any) => n + m.content.length, 0) / 2.67); // as a real one counted it
      if (o.room && long > o.room) {
        const error = {
          code: 400,
          message: `request (${long} tokens) exceeds the available context size (${o.room} tokens), try increasing it`,
          type: "exceed_context_size_error",
        };
        if (!o.late) return Response.json({ error }, { status: 400 });
        return new Response(`:\n\nevent: error\ndata: ${JSON.stringify({ error, type: "error" })}\n\n`, {
          headers: { "content-type": "text/event-stream" },
        });
      }
      const trick = o.trick?.(asked.length, body);
      if (typeof trick === "number") return Response.json({ error: { code: trick, message: "no" } }, { status: trick });
      if (typeof trick === "object" && "status" in trick) return Response.json({ error: { message: "not now" } }, trick);
      const whole =
        typeof trick === "object"
          ? trick.text
          : plan
            ? JSON.stringify({
                title: request.replace(/\W+/g, " ").trim().split(" ").slice(0, 4).join(" ").slice(0, 24) || "A New Game",
                how: "Tap to jump. Land on the moons.",
                view: "tall",
                controls: "tap",
                button: "",
                colors: "dusk",
                backdrop: "stars",
                music: "bouncy",
                look: "flat",
                cast: [
                  { what: "goat", sprite: "goat", job: "hero" },
                  { what: "moon", sprite: "moon", job: "thing" },
                  { what: "star", sprite: "star", job: "prize" },
                ],
                goal: "Stay up as long as you can.",
                points: "1 for each moon",
                danger: "falling",
                harder: "the moons come faster",
                twist: "moons sink when you land on them",
              })
            : mend
              ? kind === "broken"
                ? "The goat was never given a speed.\n<<<<<<< OLD\n  goat.speed.y += 900 * dt // broken\n=======\n  goat.vy += 900 * dt\n>>>>>>> NEW\n"
                : "```js\n" + say(kind) + "\n```"
              : "Here it is.\n\n```js\n" + say(kind) + "\n```\n";
      const fits = o.room ? Math.floor(Math.min(body.max_tokens, o.room - long) * 2.67) : Infinity,
        text = whole.slice(0, fits);
      running++;
      most = Math.max(most, running);
      const stream = new ReadableStream({
        async start(c) {
          const utf = new TextEncoder(),
            put = (s: string) => c.enqueue(utf.encode(s)),
            chunk = (delta: object, end: string | null = null) =>
              put(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: end }] })}\n\n`);
          try {
            for (let t = 0; t < hold || (trick === "hum" && !req.signal.aborted); t += 500) {
              put(": still here\n\n");
              await wait(500);
            }
            const piece = hold ? text.length : 9;
            for (let i = 0; i < text.length; i += piece) {
              if (req.signal.aborted) break;
              if (trick === "cut" && i > text.length / 2) return c.close();
              if (trick === "error" && i > text.length / 2) {
                put(`data: ${JSON.stringify({ error: { message: "the slot was taken" } })}\n\n`);
                return c.close();
              }
              chunk({ content: text.slice(i, i + piece) });
              if (pace) await wait(plan ? pace * 2 : pace);
            }
            chunk({}, whole.length > fits ? "length" : typeof trick === "object" ? (trick.end ?? "stop") : "stop");
            put("data: [DONE]\n\n");
            c.close();
          } catch {
          } finally {
            running--;
          }
        },
        cancel() {
          running--;
        },
      });
      return new Response(stream, { headers: { "content-type": "text/event-stream" } });
    },
  });
  return { url: `http://localhost:${server.port}`, asked, most: () => most, stop: () => server.stop(true) };
}
if (import.meta.main) {
  const s = standIn(Number(process.argv[2] ?? 8098), {
    pace: Number(process.env.PACE ?? 12),
    hold: process.env.HOLD ? Number(process.env.HOLD) * 1000 : undefined,
    room: process.env.ROOM ? Number(process.env.ROOM) : undefined,
  });
  console.log(`stand-in model on ${s.url}, games: ${readdirSync(dir).join(" ")}`);
}
