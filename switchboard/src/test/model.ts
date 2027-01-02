// A stand-in for llama-server: a fixed number of slots, its own first come, first served line behind
// them, slow streams, and a slot that frees a moment after its connection closes. A call's body says
// how it goes: {say, tokens, every (ms per token), read (ms before the first), pad (bytes per token), stream, fail, cut
// (after its first token), drop (before any answer), return_progress (while it reads)}.
//
// With a list, it's llama-server's router: one of the models is loaded, and a call that names another has it swap
// once nobody is on the line. llama.py checks that the real one does the same.

export class Model {
  slots = 1;
  loading = false;
  /** Asleep, and loading again: /props waits, and /health doesn't. */
  waking = false;
  /** Power lost: nothing answers, and no connection closes. */
  dark = false;
  /** The router's, by the alphabet. The one marked * is loaded at the start. */
  list: string[] = [];
  loaded = "";
  private first = "";
  loadMs = 60;
  /** What can't be loaded, and what takes the whole server down with it. */
  unloadable = "";
  fatal = "";
  refuses: string[] = [];
  /** The status it refuses every call with. */
  fails = 0;
  /** What happened, in order: "start a", "end a", "stop a", "load M". */
  log: string[] = [];
  requests: { path: string; headers: Headers; body: string }[] = [];
  private busy = 0;
  private line: (() => void)[] = [];
  private failed = new Set<string>();
  private lost = new AbortController();
  private lastWords = "";
  private swap = Promise.resolve(true);
  private coming = { model: "", value: 0 };
  private server: Bun.Server<undefined>;
  port: number;

  constructor(readonly name = "stand-in", port = 0) {
    this.server = Bun.serve({ port, idleTimeout: 0, development: false, fetch: (req) => this.answer(req), error: () => new Response("cut", { status: 500 }) });
    this.port = this.server.port!;
  }

  route(...list: string[]) {
    this.list = list.map((name) => name.replace("*", ""));
    this.first = this.loaded = list.find((name) => name.endsWith("*"))!.replace("*", "");
  }

  /** The process ends, and with it every connection. */
  close = () => this.server.stop(true);

  /** A router's model dies. The router stays up, and says so in the answers it was passing on. */
  crash() {
    this.failed.add(this.loaded);
    this.loaded = "";
    this.end("proxy error: Failed to read connection");
  }

  /** Told to stop, a server ends its answers with an error, and takes no more. */
  stop() {
    this.loading = true;
    this.end(`{"error":{"code":503,"message":"server is shutting down","type":"unavailable_error"}}`);
  }

  private end(words: string) {
    this.lastWords = words;
    this.lost.abort();
    this.lost = new AbortController();
  }

  /** `gone` is a caller that hung up before its model began to load, for whom the router doesn't. */
  private async swapTo(name: string, gone: AbortSignal): Promise<boolean> {
    while (this.busy && this.loaded !== name && !gone.aborted) await Bun.sleep(5);
    if (this.loaded === name) return true;
    if (gone.aborted) return false;
    this.log.push(`load ${name}`);
    this.loaded = "";
    for (const value of [0, 0.25, 0.5, 0.75]) (this.coming = { model: name, value }), await Bun.sleep(this.loadMs / 4);
    if (name === this.fatal) return this.close(), false;
    if (this.unloadable.includes(name)) return this.failed.add(name), false;
    this.loaded = name;
    return true;
  }

  private error = (code: number, message: string, type: string) => Response.json({ error: { code, message, type } }, { status: code });

  /** The router's own answers, or nothing once the call can go on to the model. */
  private async routed(req: Request, path: string, query: URLSearchParams, text: string): Promise<Response | undefined> {
    if (path.endsWith("/models"))
      return Response.json({
        object: "list",
        data: [...this.list].sort().map((id) => ({
          id,
          object: "model",
          status: { value: this.loaded === id ? "loaded" : "unloaded", failed: this.failed.has(id) || undefined, preset: `[${id}]\n${id === this.first ? "load-on-startup = true\n" : ""}` },
        })),
      });
    if (path === "/models/sse") {
      const events = async function* (this: Model) {
        for (;; await Bun.sleep(10)) {
          const { model, value } = this.coming;
          yield `data: ${JSON.stringify({ model, event: "status_change", data: { status: "loading", progress: { stages: ["text_model"], current: "text_model", value } } })}\n\n`;
        }
      }.bind(this);
      return new Response(events() as any, { headers: { "content-type": "text/event-stream" } });
    }
    if (path === "/health") return;
    let name = query.get("model");
    if (req.method === "POST") {
      const type = req.headers.get("content-type") ?? "";
      name = type.startsWith("multipart/") ? ((await new Response(text, { headers: { "content-type": type } }).formData()).get("model") as string) : JSON.parse(text).model;
    } else if (path === "/props" && !name) return Response.json({ role: "router", model_alias: "llama-server" });
    if (!name) return this.error(400, "model name is missing from the request", "invalid_request_error");
    if (!this.list.includes(name)) return this.error(400, `model '${name}' not found`, "invalid_request_error");
    if (query.get("autoload") === "false" && this.loaded !== name) return this.error(400, "model is not loaded", "invalid_request_error");
    const swap = this.swap.then(() => this.swapTo(name, req.signal));
    this.swap = swap;
    if (!(await swap)) return this.error(500, `model name=${name} failed to load`, "server_error");
  }

  private async answer(req: Request): Promise<Response> {
    const { pathname: path, search, searchParams } = new URL(req.url);
    if (this.dark) return new Promise(() => {});
    if (this.loading) return this.error(503, "Loading model", "unavailable_error");
    const text = req.body ? await req.text() : "";
    if (req.method !== "GET") this.requests.push({ path: path + search, headers: req.headers, body: text });
    if (this.list.length) {
      const own = await this.routed(req, path, searchParams, text);
      if (own) return own;
    }
    if (this.waking && path === "/props") return new Promise(() => {});
    if (path === "/moved") return new Response(null, { status: 307, headers: { location: "/v1/models" } });
    if (path === "/props") return Response.json({ total_slots: this.slots, model_alias: this.loaded || this.name, chat_template_caps: { reasoning_effort_rejected: this.refuses } });
    if (req.method === "GET") return Response.json({ object: "list", data: [{ id: this.name }] });
    if (path === "/tokenize") return Response.json({ tokens: [] });

    const body = text.startsWith("{") ? JSON.parse(text) : { say: "a form" };
    const call = { say: "x", tokens: 3, every: 10, read: 0, pad: 0, stream: false, fail: 0, cut: false, drop: false, return_progress: false, ...body };
    call.fail ||= this.fails;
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
    const { signal } = this.lost;

    const tokens = async function* (this: Model) {
      let how = "stop";
      try {
        if (call.stream) yield ":\n\n"; // the headers go out before the first token
        for (let ms = 0; ms < call.read && !gone && !signal.aborted; ms += 10) {
          await Bun.sleep(10);
          if (call.return_progress) yield `data: {"choices":[{"delta":{}}],"prompt_progress":{"total":${call.read},"processed":${ms}}}\n\n`;
        }
        for (let i = 0; i < call.tokens && !gone && !signal.aborted; i++) {
          await Bun.sleep(call.every);
          if (this.dark) await new Promise(() => {});
          if (call.cut && i === 1) throw null; // Bun prints an Error, and not this
          if (!signal.aborted) yield `data: {"choices":[{"delta":{"content":"${call.say}${i} "}}],"at":${performance.timeOrigin + performance.now()},"pad":"${".".repeat(call.pad)}"}\n\n`;
        }
        if (!gone && !signal.aborted) how = "end";
      } finally {
        if (how === "stop") await Bun.sleep(30);
        free(how);
      }
      if (signal.aborted) yield this.lastWords.startsWith("{") && call.stream ? `data: ${this.lastWords}\n\n` : this.lastWords;
      else yield `data: {"choices":[],"timings":{"predicted_n":${call.tokens}}}\n\ndata: [DONE]\n\n`;
    }.bind(this);
    if (call.fail) {
      free("end");
      return this.error(call.fail, "the request exceeds the available context size", "invalid_request_error");
    }
    if (call.stream) return new Response(tokens() as any, { headers: { "content-type": "text/event-stream" } });
    let words = "", last = "";
    for await (const event of tokens()) words += (last = event).match(/"content":"(.*?)"/)?.[1] ?? "";
    if (signal.aborted) return new Response(last, { status: last.startsWith("{") ? 503 : 500 });
    return Response.json({ model: this.loaded || this.name, choices: [{ message: { content: words } }], usage: { completion_tokens: call.tokens } });
  }
}
