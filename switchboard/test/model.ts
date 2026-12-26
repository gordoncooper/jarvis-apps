// A stand-in for llama-server: a fixed number of slots, its own first come, first served line behind
// them, slow streams, and a slot that frees a moment after its connection closes. A call's body says
// how it goes: {say, tokens, every (ms per token), read (ms before the first), pad (bytes per token), stream, fail, cut
// (after its first token), drop (before any answer), return_progress (while it reads)}.

export class Model {
  slots = 1;
  loading = false;
  /** Asleep, and loading again: /props waits, and /health doesn't. */
  waking = false;
  /** Power lost: nothing answers, and no connection closes. */
  dark = false;
  /** What happened, in order: "start a", "end a", "stop a". */
  log: string[] = [];
  requests: { path: string; headers: Headers; body: string }[] = [];
  private busy = 0;
  private line: (() => void)[] = [];
  private server = Bun.serve({ port: 0, idleTimeout: 0, development: false, fetch: (req) => this.answer(req), error: () => new Response("cut", { status: 500 }) });
  port = this.server.port!;

  close = () => this.server.stop(true);

  private async answer(req: Request): Promise<Response> {
    const { pathname: path, search } = new URL(req.url);
    if (this.dark) return new Promise(() => {});
    if (this.loading)
      return Response.json({ error: { message: "Loading model", type: "unavailable_error", code: 503 } }, { status: 503 });
    if (this.waking && path === "/props") return new Promise(() => {});
    if (path === "/moved") return new Response(null, { status: 307, headers: { location: "/v1/models" } });
    if (path === "/props") return Response.json({ total_slots: this.slots, model_alias: "stand-in" });
    if (req.method === "GET") return Response.json({ object: "list", data: [{ id: "stand-in" }] });

    const text = await req.text();
    this.requests.push({ path: path + search, headers: req.headers, body: text });
    const call = { say: "x", tokens: 3, every: 10, read: 0, pad: 0, stream: false, fail: 0, cut: false, drop: false, return_progress: false, ...JSON.parse(text) };
    if (call.drop) return this.server.stop(true), Response.error();
    let gone = false;
    req.signal.addEventListener("abort", () => (gone = true));

    if (this.busy >= this.slots) await new Promise<void>((go) => this.line.push(go));
    if (gone) return this.line.shift()?.(), Response.error();
    this.busy++;
    this.log.push(`start ${call.say}`);
    const free = (how: string) => {
      this.log.push(`${how} ${call.say}`);
      this.busy--;
      this.line.shift()?.();
    };

    const tokens = async function* (this: Model) {
      let how = "stop";
      try {
        for (let ms = 0; ms < call.read && !gone; ms += 10) {
          await Bun.sleep(10);
          if (call.return_progress) yield `data: {"choices":[{"delta":{}}],"prompt_progress":{"total":${call.read},"processed":${ms}}}\n\n`;
        }
        for (let i = 0; i < call.tokens && !gone; i++) {
          await Bun.sleep(call.every);
          if (this.dark) await new Promise(() => {});
          if (call.cut && i === 1) throw new Error("cut");
          yield `data: {"choices":[{"delta":{"content":"${call.say}${i} "}}],"at":${performance.timeOrigin + performance.now()},"pad":"${".".repeat(call.pad)}"}\n\n`;
        }
        if (!gone) how = "end";
      } finally {
        if (how === "stop") await Bun.sleep(30);
        free(how);
      }
      yield `data: {"choices":[],"timings":{"predicted_n":${call.tokens}}}\n\ndata: [DONE]\n\n`;
    }.bind(this);
    if (call.fail) {
      free("end");
      return Response.json({ error: { code: call.fail, message: "the request exceeds the available context size", type: "invalid_request_error" } }, { status: call.fail });
    }
    if (call.stream) return new Response(tokens() as any, { headers: { "content-type": "text/event-stream" } });
    let words = "";
    for await (const event of tokens()) words += event.match(/"content":"(.*?)"/)?.[1] ?? "";
    return Response.json({ choices: [{ message: { content: words } }], usage: { completion_tokens: call.tokens } });
  }
}
