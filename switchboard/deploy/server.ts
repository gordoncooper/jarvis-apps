// Switchboard: one queue in front of the model server, so a chat never waits behind a background job.
//
//   1. As many calls run at once as the model server has slots.
//   2. A free slot goes to the first in line, and the chat line goes first.
//   3. When a chat finds every slot taken, the newest background job gives way: it is stopped, goes
//      back to the front of its line, and later runs again from its start.
//   4. A slot that a chat leaves is kept for the next chat for a few seconds, so a chat that calls
//      tools doesn't stop a background job at every step.
//   5. A caller that hangs up stops its call.
//
// A chat's answer passes through as it comes. A background answer is held until it is whole: once a
// caller has read half an answer, its job can't run again.

const MODEL = `http://${process.env.MODEL ?? "model.invalid"}`;
const PAGE = Number(process.env.PORT ?? 8080);
const PORT = { chat: PAGE + 1, background: PAGE + 2 };
const KEEP_MS = Number(process.env.KEEP_MS ?? 5_000);
const PING_MS = Number(process.env.PING_MS ?? 15_000);
const LOOK_MS = Number(process.env.LOOK_MS ?? 5_000);

// What takes a slot in llama-server. The rest (/v1/models, /props, /health) goes straight through.
const TAKES_A_SLOT = /\/(completions?|responses|messages|infill|embeddings?|rerank(ing)?|audio\/\w+|tts|systemone)$/;

// These belong to one connection, not to the call. X-Conversation-Id is llama-server's own: with it,
// a call keeps its slot after its connection closes, and rules 3 and 5 rest on closing it.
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
  turn = Promise.withResolvers<void>();
  stop = new AbortController();
  constructor(
    readonly lane: Lane,
    readonly client: string,
    readonly address: string,
    readonly path: string,
    readonly bytes: number,
    readonly streams: boolean,
  ) {}
}

// ── The queue ──

let slots = 1;
const running: Call[] = []; // the newest last
const waiting: Record<Lane, Call[]> = { chat: [], background: [] };
const kept: Timer[] = []; // one for each slot kept for the next chat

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
  chat: { answered: 0, hungUp: 0, gaveWay: 0, tokens: 0, busyMs: 0 },
  background: { answered: 0, hungUp: 0, gaveWay: 0, tokens: 0, busyMs: 0 },
};

// While an answer streams, one event is about one token. The model's own count, at the end, is exact.
function count(call: Call, chunk: Uint8Array) {
  const text = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength).toString("latin1");
  if (call.streams) call.tokens += text.match(/^data: \{(?!.*"prompt_progress")/gm)?.length ?? 0;
  if (call.tokens) call.firstToken ||= Date.now();
  call.tail = (call.tail + text).slice(-2048);
}

function answered(call: Call) {
  const counts = [...call.tail.matchAll(/"(?:predicted_n|completion_tokens|output_tokens)":\s*(\d+)/g)];
  use[call.lane].answered++;
  use[call.lane].tokens += Number(counts.at(-1)?.[1] ?? call.tokens);
}

// ── The two lanes ──

async function chat(call: Call, ask: Ask): Promise<Response> {
  await call.turn.promise;
  const answer = await ask(call.stop.signal).catch((error) => {
    leave(call);
    throw error;
  });
  // Reads on even if the caller doesn't: a caller that stops reading must not hold the slot.
  const relay = new ReadableStream({
    async start(out) {
      try {
        for await (const chunk of answer.body ?? []) {
          count(call, chunk);
          out.enqueue(chunk);
        }
        answered(call);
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
  const answer = whole(call, ask).catch(unreachable).finally(() => leave(call));
  const soon = call.streams ? await Promise.race([answer, Bun.sleep(PING_MS)]) : await answer;
  if (soon) return new Response(soon.body, soon);
  // Not yet: start the stream now, and keep it alive with comments, as llama-server does.
  async function* held() {
    let done: Answer | void = undefined;
    while (!done) {
      yield ":\n\n";
      done = await Promise.race([answer, Bun.sleep(PING_MS)]);
    }
    // Status 200 has gone out by now, so an error goes the way llama-server sends one mid-stream.
    const text = Buffer.from(done.body).toString();
    yield done.status < 400 ? done.body : `event: error\ndata: ${text.replaceAll("\n", "\ndata: ")}\n\n`;
  }
  return new Response(held() as any, { headers: { "content-type": "text/event-stream" } });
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
      answered(call);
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
  const body = req.body ? await req.arrayBuffer() : undefined;
  // Its own connection, no time limit and no unpacking: closing it is what frees the slot.
  const options = { method: req.method, headers, body, redirect: "manual", keepalive: false, timeout: false, decompress: false };
  const ask: Ask = (signal) => fetch(MODEL + pathname + search, { ...options, signal } as RequestInit);

  if (req.method !== "POST" || !TAKES_A_SLOT.test(pathname)) {
    const answer = await ask(req.signal);
    return new Response(answer.body, { status: answer.status, headers: passed(answer.headers) });
  }
  req.signal.throwIfAborted();
  const client = req.headers.get("user-agent")?.split(" ")[0] ?? "";
  const call = new Call(lane, client, address, pathname, body?.byteLength ?? 0, streams(body));
  req.signal.addEventListener("abort", () => {
    if (leave(call)) use[lane].hungUp++;
  });
  join(call);
  return lane === "chat" ? chat(call, ask) : background(call, ask);
}

function passed(from: Headers): Headers {
  const headers = new Headers(from);
  for (const name of NOT_PASSED) headers.delete(name);
  return headers;
}

function streams(body?: ArrayBuffer): boolean {
  try {
    return JSON.parse(Buffer.from(body!).toString()).stream === true;
  } catch {
    return false; // not JSON: the model says what's wrong with it, or it's a form
  }
}

// The model gave no answer to pass on, so one in the shape of llama-server's own.
function unreachable(error: any): Answer {
  const message = `The model server can't be reached, or closed the connection (${error?.code ?? error}).`;
  return {
    status: 503,
    headers: new Headers({ "content-type": "application/json" }),
    body: Buffer.from(JSON.stringify({ error: { code: 503, message, type: "unavailable_error" } })),
  };
}

for (const lane of ["chat", "background"] as const)
  Bun.serve({
    port: PORT[lane],
    idleTimeout: 0, // a caller may wait as long as it likes
    development: false,
    fetch: (req, server) => handle(lane, req, server.requestIP(req)?.address ?? ""),
    error: (error) => {
      const answer = unreachable(error);
      return new Response(answer.body, answer);
    },
  });

// ── The page ──

let model = { state: "down", name: "" };
let missed = 0;

// A model server with no /props still answers calls: one at a time.
async function look() {
  try {
    const res = await fetch(`${MODEL}/props`, { signal: AbortSignal.timeout(LOOK_MS) });
    const props: any = await res.json().catch(() => ({}));
    model = { state: res.status === 503 ? "loading" : "ready", name: props.model_alias ?? "" };
    if (model.state === "ready") slots = props.total_slots ?? 1;
    missed = 0;
  } catch {
    model = { state: "down", name: "" };
    // A machine that loses power closes no connection, and its calls would hold their slots for good.
    if (++missed >= 3) for (const call of [...running]) call.stop.abort();
  }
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

process.on("SIGTERM", () => process.exit(0)); // as PID 1, nothing else ends it
