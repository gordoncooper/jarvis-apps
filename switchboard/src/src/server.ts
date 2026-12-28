// Switchboard: one queue in front of the model server, by the rules in README.md. A chat's answer passes
// through as it comes. A background answer is held until it is whole: once a caller has read half an
// answer, its job can't run again.

const MODEL = `http://${process.env.MODEL ?? "model.invalid"}`;
const PAGE = Number(process.env.PORT ?? 8080);
const PORT = { chat: PAGE + 1, background: PAGE + 2 };
const KEEP_MS = Number(process.env.KEEP_MS ?? 5_000);
const PING_MS = Number(process.env.PING_MS ?? 15_000);
const LOOK_MS = Number(process.env.LOOK_MS ?? 5_000);
const HOLD_BYTES = Number(process.env.HOLD_BYTES ?? 128e6); // well inside the pod's memory, with room for chats

// What takes a slot in llama-server. The rest (/v1/models, /props, /health) goes straight through.
const TAKES_A_SLOT = /\/(completions?|responses|messages|infill|embeddings?|rerank(ing)?|audio\/\w+|tts|systemone)$/;

// These belong to one connection, not to the call. X-Conversation-Id is llama-server's own: with it, a
// call keeps its slot after its connection closes, and closing it is how Switchboard stops a call.
const NOT_PASSED = ["connection", "keep-alive", "transfer-encoding", "upgrade", "host", "x-conversation-id"];

type Lane = "chat" | "background";
type Ask = (signal: AbortSignal) => Promise<Response>;
type Answer = { status: number; headers: Headers; body: Uint8Array<ArrayBuffer> };

class Call {
  static last = 0;
  id = ++Call.last;
  arrived = Date.now();
  started = 0; // 0 while it waits
  firstToken = 0;
  tokens = 0;
  tail = ""; // the end of the answer, where the model puts its own count
  gaveWay = 0;
  streams = false;
  turn = Promise.withResolvers<void>();
  stop = new AbortController();
  constructor(
    readonly lane: Lane,
    readonly client: string,
    readonly address: string,
    readonly path: string,
    public bytes: number,
  ) {}
}

// ── The queue ──

let slots = 1;
const running: Call[] = []; // the newest last
const waiting: Record<Lane, Call[]> = { chat: [], background: [] };
const kept: Timer[] = []; // one for each slot kept for the next chat
let held = 0; // the bytes of every call here

function join(call: Call) {
  waiting[call.lane].push(call);
  fill();
}

function fill() {
  for (;;) {
    const lane = waiting.chat.length ? "chat" : "background";
    if (!waiting[lane].length) return;
    if (running.length + (lane === "chat" ? 0 : kept.length) < slots) {
      const call = waiting[lane].shift()!;
      if (lane === "chat") clearTimeout(kept.shift());
      call.started = Date.now();
      running.push(call);
      call.turn.resolve();
      continue;
    }
    const job = lane === "chat" && running.findLast((call) => call.lane === "background");
    if (!job) return;
    giveWay(job);
  }
}

function giveWay(job: Call) {
  takeOut(job);
  waiting.background.unshift(job);
  use.background.gaveWay++;
  use.background.gaveWayMs += Date.now() - job.started;
  const { stop } = job;
  Object.assign(job, { started: 0, firstToken: 0, tokens: 0, tail: "", gaveWay: job.gaveWay + 1 });
  job.turn = Promise.withResolvers<void>();
  job.stop = new AbortController();
  stop.abort("gave way");
}

// The call is over: answered, failed or hung up. False if it was over already.
function leave(call: Call): boolean {
  if (call.lane === "chat" && running.includes(call)) keepSlot();
  const wasHere = takeOut(call);
  held -= call.bytes;
  call.bytes = 0;
  call.stop.abort();
  call.turn.resolve(); // if it still waits, it goes on to ask, and that fails: its stop is set
  fill();
  return wasHere;
}

function keepSlot() {
  const timer = setTimeout(() => {
    kept.splice(kept.indexOf(timer), 1);
    fill();
  }, KEEP_MS);
  kept.push(timer);
}

function takeOut(call: Call): boolean {
  for (const line of [running, waiting.chat, waiting.background]) {
    const at = line.indexOf(call);
    if (at < 0) continue;
    line.splice(at, 1);
    if (line === running) use[call.lane].busyMs += Date.now() - call.started;
    return true;
  }
  return false;
}

// ── What each lane has used since Switchboard started ──

const since = Date.now();
const use = {
  chat: { answered: 0, hungUp: 0, gaveWay: 0, turnedAway: 0, tokens: 0, busyMs: 0 },
  background: { answered: 0, hungUp: 0, gaveWay: 0, turnedAway: 0, tokens: 0, busyMs: 0, gaveWayMs: 0 },
};

// While an answer streams, one event is about one token. The model's own count, at the end, is exact.
function count(call: Call, chunk: Uint8Array) {
  const text = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString("latin1");
  if (call.streams) call.tokens += text.match(/^data: \{(?!.*"prompt_progress")/gm)?.length ?? 0;
  if (call.tokens) call.firstToken ||= Date.now();
  call.tail = (call.tail + text).slice(-2048);
}

function answered(call: Call, status: number) {
  if (status >= 400) return;
  const counts = [...call.tail.matchAll(/"(?:predicted_n|completion_tokens|output_tokens)":\s*(\d+)/g)];
  use[call.lane].answered++;
  use[call.lane].tokens += Number(counts.at(-1)?.[1] ?? call.tokens);
}

// ── The two lanes ──

async function chat(call: Call, ask: Ask): Promise<Response> {
  await call.turn.promise;
  const answer = await ask(call.stop.signal);
  call.streams = answer.headers.get("content-type")?.startsWith("text/event-stream") ?? false;
  // Reads on even if the caller doesn't: a caller that stops reading must not hold the slot.
  const relay = new ReadableStream({
    async start(out) {
      try {
        for await (const chunk of answer.body ?? []) {
          count(call, chunk);
          out.enqueue(chunk);
        }
        answered(call, answer.status);
        out.close();
      } catch (error) {
        out.error(error);
      } finally {
        leave(call);
      }
    },
  });
  return new Response(relay, { status: answer.status, headers: passed(answer.headers) });
}

async function background(call: Call, ask: Ask): Promise<Response> {
  const answer = whole(call, ask).catch(noAnswer).finally(() => leave(call));
  const soon = call.streams ? await Promise.race([answer, Bun.sleep(PING_MS)]) : await answer;
  if (soon) return new Response(soon.body, soon);
  // Not yet: start the stream now, and keep it alive with comments, as llama-server does.
  async function* held() {
    let done: Answer | void = undefined;
    while (!done) {
      yield ":\n\n";
      done = await Promise.race([answer, Bun.sleep(PING_MS)]);
    }
    yield done.status < 400 ? done.body : lateError(done.body);
  }
  return new Response(held() as any, { headers: { "content-type": "text/event-stream" } });
}

// Status 200 has gone out by now, so the error follows as an event. OpenAI's clients look for `error` in
// it, and Anthropic's for `type` too.
function lateError(body: Uint8Array): string {
  const text = Buffer.from(body).toString();
  let error: unknown;
  try {
    error = JSON.parse(text).error;
  } catch {}
  return `event: error\ndata: ${JSON.stringify({ error: error ?? { message: text, type: "api_error" }, type: "error" })}\n\n`;
}

// Asks until an answer comes back whole: once, and once more each time the job gave way.
async function whole(call: Call, ask: Ask): Promise<Answer> {
  for (;;) {
    const { turn, stop } = call;
    await turn.promise;
    try {
      const { status, headers, body } = await ask(stop.signal);
      const chunks: Uint8Array[] = [];
      for await (const chunk of body ?? []) {
        count(call, chunk);
        chunks.push(chunk);
      }
      answered(call, status);
      return { status, headers: passed(headers), body: Buffer.concat(chunks) };
    } catch (error) {
      if (stop.signal.reason !== "gave way") throw error;
    }
  }
}

// ── HTTP ──

async function handle(lane: Lane, req: Request, address: string): Promise<Response> {
  const { pathname, search } = new URL(req.url, MODEL); // HTTP/1.0 names no host
  const headers = passed(req.headers);
  if (!headers.has("accept-encoding")) headers.set("accept-encoding", "identity"); // or Bun asks for gzip
  // Its own connection, no time limit and no unpacking: closing it is what frees the slot.
  const options = { method: req.method, headers, redirect: "manual", keepalive: false, timeout: false, decompress: false };
  const ask = (body: ArrayBuffer | undefined, signal: AbortSignal) =>
    fetch(MODEL + pathname + search, { ...options, body, signal } as RequestInit);

  if (req.method !== "POST" || !TAKES_A_SLOT.test(pathname)) {
    const answer = await ask(req.body ? await req.arrayBuffer() : undefined, req.signal);
    return new Response(answer.body, { status: answer.status, headers: passed(answer.headers) });
  }

  const bytes = Number(req.headers.get("content-length") ?? 0);
  const call = new Call(lane, req.headers.get("user-agent")?.split(" ")[0] ?? "", address, pathname, bytes);
  held += bytes;
  req.signal.addEventListener("abort", () => {
    if (leave(call)) use[lane].hungUp++;
  });
  try {
    const body = await read(req, call);
    req.signal.throwIfAborted();
    if (!body) {
      leave(call);
      use[lane].turnedAway++;
      const full = refusal(503, "Switchboard holds as many background calls as it has room for. Ask again soon.");
      full.headers.set("retry-after", "30");
      return new Response(full.body, full);
    }
    if (lane === "background") call.streams = wantsStream(body);
    join(call);
    const send: Ask = (signal) => ask(body, signal);
    return await (lane === "chat" ? chat(call, send) : background(call, send));
  } catch (error) {
    leave(call);
    throw error;
  }
}

// Nothing, for a background call there's no room to hold. One sent in chunks names no length, so it is
// counted as it comes.
async function read(req: Request, call: Call): Promise<ArrayBuffer | undefined> {
  const full = () => call.lane === "background" && held > HOLD_BYTES;
  if (full()) return;
  if (call.bytes) return req.arrayBuffer();
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  try {
    for await (const piece of req.body ?? []) {
      pieces.push(piece);
      held += piece.byteLength;
      call.bytes += piece.byteLength;
      if (full()) return;
    }
    return Bun.concatArrayBuffers(pieces);
  } finally {
    // Frees them now. Left to the garbage collector, a burst holds several times what is counted.
    for (const { buffer } of pieces) buffer.transfer(0);
  }
}

function passed(from: Headers): Headers {
  const headers = new Headers(from);
  for (const name of NOT_PASSED) headers.delete(name);
  return headers;
}

function wantsStream(body: ArrayBuffer): boolean {
  try {
    return JSON.parse(Buffer.from(body).toString("latin1")).stream === true; // half the memory of UTF-8
  } catch {
    return false; // not JSON: the model says what's wrong with it, or it's a form
  }
}

// In the shape of llama-server's own.
function refusal(status: number, message: string): Answer {
  const type = status === 503 ? "unavailable_error" : "server_error";
  const headers = new Headers({ "content-type": "application/json" });
  return { status, headers, body: Buffer.from(JSON.stringify({ error: { code: status, message, type } })) };
}

// 503 says "not now", so a caller asks again. 502 says the model took this call and dropped it, which it may
// do every time.
const NOT_THERE = /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|it stopped answering)$/;

function noAnswer(error: any): Answer {
  const why = String(error?.code ?? error);
  return NOT_THERE.test(why)
    ? refusal(503, `The model server can't be reached (${why}). It may be off, or starting up.`)
    : refusal(502, `The model server closed the connection before its answer was whole (${why}).`);
}

const serve = (lane: Lane) =>
  Bun.serve({
    port: PORT[lane],
    idleTimeout: 0, // a caller may wait as long as it likes
    development: false,
    fetch: (req, server) => handle(lane, req, server.requestIP(req)?.address ?? ""),
    error: (error) => {
      const answer = noAnswer(error);
      return new Response(answer.body, answer);
    },
  });
const chats = serve("chat");
serve("background");

// ── The page ──

let model = { state: "down", name: "" };
let missed = 0;

// /health tells whether the server is alive, even while a sleeping model wakes. /props waits for that, and
// has the slots. A model server without it still answers calls: one at a time.
async function look() {
  const ask = (path: string) => fetch(MODEL + path, { signal: AbortSignal.timeout(LOOK_MS) });
  try {
    model.state = (await ask("/health")).status === 503 ? "loading" : "ready";
    missed = 0;
  } catch {
    model.state = "down";
    // A machine that loses power closes no connection, and its calls would hold their slots for good.
    if (++missed >= 3) for (const call of [...running]) call.stop.abort("it stopped answering");
  }
  if (model.state === "ready")
    try {
      const props: any = await (await ask("/props")).json().catch(() => ({}));
      model.name = props.model_alias ?? "";
      slots = props.total_slots ?? 1;
    } catch {} // no answer yet: the slots are as they were
  fill();
}
look();
setInterval(look, LOOK_MS);

const show = ({ tail, turn, stop, ...call }: Call) => call;

Bun.serve({
  port: PAGE,
  development: false,
  routes: {
    "/": () => new Response(Bun.file(`${import.meta.dir}/page.html`)),
    "/jost.woff2": () => new Response(Bun.file(`${import.meta.dir}/jost.woff2`)),
    "/healthz": () => new Response("ok\n"),
    "/state": () =>
      Response.json({
        now: Date.now(),
        since,
        model,
        slots,
        kept: kept.length,
        running: running.map(show),
        waiting: { chat: waiting.chat.map(show), background: waiting.background.map(show) },
        use,
      }),
  },
});

// As PID 1, nothing else ends it. The chats it has are answered first, in the 30 s a pod gets to stop.
process.on("SIGTERM", async () => {
  await chats.stop();
  process.exit(0);
});
