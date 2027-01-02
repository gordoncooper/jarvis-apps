// Stand-ins for the env's `embeddings`, `model` and `cluster`, for tests that need an answer and not a good one.

const seedOf = (word: string) => { let h = 2166136261; for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619); return h >>> 0; };

// Words that belong together for a model worth the name, so Recall's own questions to it come out as they would there.
const TOGETHER = ["allergic cashews never", "daughter pip", "computer laptop", "turn boots", "vote numbers", "tied equal", "decides chair", "heating thermostat pipes", "left stays", "cheapest prices", "island ferry", "car vehicle", "retry backoff", "limit longest", "tap sink", "fix new", "measurements samples", "removing kept", "disk averages", "dog kennels", "leave pets", "insurance cover", "renew ends"].map((line) => line.split(" "));

/** Texts with the same words lie near each other; `groups` makes words in one line of it the same word. */
export function embeddings({ dims = 1024, delay = 0, salt = "", groups = [] as string[][] } = {}) {
  const same = new Map([...TOGETHER, ...groups].flatMap((g) => g.map((w) => [w, g[0]] as const)));
  const seen = { texts: 0, calls: 0, up: true, salt, dims, delay, most: 0, never: "" };
  const server = Bun.serve({
    port: 0, hostname: "127.0.0.1", idleTimeout: 200,
    async fetch(req) {
      if (!seen.up) return new Response("loading", { status: 503 });
      const { input } = (await req.json()) as { input: string | string[] };
      const texts = [input].flat();
      seen.texts += texts.length; seen.calls++;
      if (seen.delay) await Bun.sleep(seen.delay * texts.length);
      if (seen.most && texts.some((t) => t.length > seen.most)) return new Response("input is too large to process", { status: 400 });
      if (seen.never && texts.some((t) => t.includes(seen.never))) return new Response("input can't be read", { status: 400 });
      return Response.json({ object: "list", model: "embeddings", data: texts.map((text, index) => {
        const v = new Float32Array(seen.dims);
        for (const word of text.toLowerCase().match(/\p{L}+|\d+/gu) ?? []) {
          let h = seedOf(seen.salt + (same.get(word) ?? word));
          for (let i = 0; i < 24; i++) { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; v[h % seen.dims] += h & 65536 ? 1 : -1; }
        }
        return { object: "embedding", index, embedding: Array.from(v, (x) => x + 0.001) };
      }) });
    },
  });
  return Object.assign(seen, { host: `127.0.0.1:${server.port}`, stop: () => server.stop(true) });
}

export type Reply = { passage: number; quote: string };
/** A model that answers with whatever `reply` makes of the prompt: a list of items, or any text at all. It says nothing at all for `hold` ms first. */
export function model(reply: (prompt: string, body: any) => Reply[] | string, { delay = 0, wait = 0, hold = (_prompt: string): number => 0, refuse = false, error = false, stopped = "stop" } = {}) {
  const seen = { prompts: [] as string[], bodies: [] as any[] };
  const server = Bun.serve({
    port: 0, hostname: "127.0.0.1", idleTimeout: 200,
    async fetch(req) {
      if (new URL(req.url).pathname === "/v1/models") return Response.json({ data: [{ id: "embeddings" }, { id: "some-language-model" }] });
      const body = (await req.json()) as any;
      seen.bodies.push(body);
      if (refuse && body.response_format) return new Response("response_format isn't supported", { status: 400 });
      const prompt = body.messages.map((m: any) => m.content).join("\n\n");
      seen.prompts.push(prompt);
      await Bun.sleep(hold(prompt));
      const made = reply(prompt, body), text = typeof made === "string" ? made : JSON.stringify({ items: made });
      return new Response(new ReadableStream({
        async start(to) {
          const say = (s: string) => to.enqueue(new TextEncoder().encode(s));
          for (let waited = 0; waited < wait; waited += 200) { say(": waiting\n\n"); await Bun.sleep(200); }
          for (let i = 0; i < text.length; i += 7) { say(`data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(i, i + 7) } }] })}\n\n`); if (delay) await Bun.sleep(delay); }
          say(`data: ${JSON.stringify(error ? { error: { message: "out of memory" } } : { choices: [{ delta: {}, finish_reason: stopped }] })}\n\n`);
          say("data: [DONE]\n\n");
          to.close();
        },
      }), { headers: { "content-type": "text/event-stream" } });
    },
  });
  return Object.assign(seen, { host: `127.0.0.1:${server.port}`, stop: () => server.stop(true) });
}

export type Pod = { ns: string; ip: string; phase?: string; hostNetwork?: boolean };
/** What the cluster says of its pods, and of the folder each app runs. `fresh` are those it has only once it's told to look again, `up` whether it answers, and `asked` what was asked for. */
export function cluster(pods: Pod[], folders: Record<string, string> = {}) {
  const seen = { pods, folders, fresh: null as Pod[] | null, up: true, asked: [] as string[] };
  const server = Bun.serve({
    port: 0, hostname: "127.0.0.1",
    fetch(req) {
      const { pathname, search } = new URL(req.url);
      seen.asked.push(pathname + search);
      if (!seen.up) return new Response('{"error":"initial poll pending"}', { status: 503 });
      if (search === "?refresh=1" && seen.fresh) { seen.pods = seen.fresh; seen.fresh = null; }
      const body = JSON.stringify({ ttlSeconds: 60, items: [
        ...seen.pods.map(({ ns, ip, phase = "Running", hostNetwork }, i) => ({ apiVersion: "v1", kind: "Pod", metadata: { name: `pod-${i}`, namespace: ns }, spec: { hostNetwork }, status: { phase, podIP: ip, podIPs: [{ ip }] } })),
        ...Object.entries(seen.folders).map(([app, folder]) => ({ apiVersion: "source.toolkit.fluxcd.io/v1", kind: "GitRepository", metadata: { name: `app-${app}-file`, namespace: "flux-system" }, spec: { ref: { name: `refs/tags/${folder}/v1.2.3`, commit: "a".repeat(40) } } })),
      ] }), etag = `"${Bun.hash(body)}"`;
      return req.headers.get("if-none-match") === etag ? new Response(null, { status: 304, headers: { etag } }) : new Response(body, { headers: { etag, "content-type": "application/json" } });
    },
  });
  return Object.assign(seen, { host: `127.0.0.1:${server.port}`, stop: () => server.stop(true) });
}
