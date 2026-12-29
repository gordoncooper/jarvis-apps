// Switchboard: a queue in front of the model servers, by the rules in README.md. A chat's answer passes through
// as it comes. A background answer is held until it is whole: once a caller has read half an answer, its job
// can't run again.

import { appAt, learn } from "./callers.ts";
import { again, Call, forChats, heldUntil, hold, isAway, join, type Lane, leave, room, type Turn, use, waiting } from "./queue.ts";
import { about, keepLooking, lost, pick, type Server, servers, under } from "./servers.ts";

const PAGE = Number(process.env.PORT ?? 8080);
const PING_MS = Number(process.env.PING_MS ?? 15_000);
const HOLD_BYTES = Number(process.env.HOLD_BYTES ?? 128e6); // well inside the pod's memory, with room for chats

// What takes a slot in llama-server. The rest (/v1/models, /props, /health) doesn't wait.
const TAKES_A_SLOT = /\/(completions?|responses|messages|infill|embeddings?|rerank(ing)?|audio\/\w+|tts|systemone)$/;

// These belong to one connection, not to the call. X-Conversation-Id is llama-server's own: with it, a
// call keeps its slot after its connection closes, and closing it is how Switchboard stops a call.
const NOT_PASSED = ["connection", "keep-alive", "transfer-encoding", "upgrade", "host", "x-conversation-id"];

type Ask = (server: Server, body: ArrayBuffer | undefined, signal: AbortSignal) => Promise<Response>;
type Send = (server: Server, signal: AbortSignal) => Promise<Response>;
type Answer = { status: number; headers: Headers; body: Uint8Array<ArrayBuffer> };

// ── What comes back ──

// Some failures arrive as an answer, or in the middle of one that then ends as if it were whole: a router says
// so when its model died or won't load, and a server when it was told to stop.
class Broken extends Error {
  constructor(readonly code: string, readonly words: Uint8Array) {
    super(code);
  }
}

function broken(text: string, server: Server): string {
  if (/^proxy error: |"message":"model name=/m.test(text)) return "its model is gone";
  if (!/"type":"unavailable_error"/.test(text)) return "";
  return server.list.length ? "its model is gone" : "it takes no calls";
}

// Asks until a server answers: once, and once more each time the job gave way or its server went away.
async function begin(call: Call, send: Send): Promise<{ turn: Turn; answer: Response }> {
  for (;;) {
    const { turn } = call;
    await turn.begins.promise;
    let answer: Response | undefined;
    try {
      turn.stop.signal.throwIfAborted(); // its caller left while it waited
      answer = await send(turn.server!, turn.stop.signal);
      if (answer.status < 400) return { turn, answer };
      const words = await answer.bytes();
      const why = broken(latin1(words), turn.server!);
      answer = new Response(words, answer);
      if (!why) return { turn, answer };
      throw new Broken(why, words);
    } catch (error) {
      if (again(call, turn, isGone(error))) continue;
      if (error instanceof Broken && error.code === "it takes no calls") return { turn, answer: answer! };
      throw error;
    }
  }
}

// The answer as it comes, counted: one event is about one token. The model's own count, at the end, is exact.
async function* pieces(call: Call, turn: Turn, answer: Response) {
  for await (const chunk of answer.body ?? []) {
    const text = latin1(chunk);
    const why = answer.ok && broken(text, turn.server!);
    if (why) throw new Broken(why, chunk);
    if (call.streams) turn.tokens += text.match(/^data: \{(?!.*"prompt_progress")/gm)?.length ?? 0;
    if (turn.tokens) (turn.firstToken ||= Date.now()), (turn.begun = true);
    turn.tail = (turn.tail + text).slice(-2048);
    yield chunk;
  }
}

function answered({ lane, arrived }: Call, { server, tail, tokens, firstToken }: Turn, status: number) {
  if (status >= 400) return;
  const last = (name: string) => [...tail.matchAll(new RegExp(`"(?:${name})":\\s*([\\d.]+)`, "g"))].at(-1)?.[1];
  const count = Number(last("predicted_n|completion_tokens|output_tokens") ?? tokens);
  use[lane].answered++;
  use[lane].tokens += count;
  // Of the latest answers, for the page. A short one says little of the speed.
  const speed = Number(last("predicted_per_second") ?? (firstToken && ((tokens - 1) * 1000) / (Date.now() - firstToken)));
  if (count > 10 && speed) server!.speeds = [...server!.speeds, speed].slice(-20);
  if (firstToken && lane === "chat") server!.waits = [...server!.waits, firstToken - arrived].slice(-20);
}

// ── The lanes ──

async function chat(call: Call, send: Send): Promise<Response> {
  const first = await begin(call, send);
  call.streams = isStream(first.answer);
  first.turn.begun = !call.streams;
  // Reads on even if the caller doesn't: a caller that stops reading must not hold the slot.
  const relay = new ReadableStream({
    async start(out) {
      try {
        for (let { turn, answer } = first; ; { turn, answer } = await begin(call, send)) {
          if (call.streams && !isStream(answer)) {
            out.enqueue(lateError(await answer.bytes())); // the first server had begun a stream, and this one refuses
            break;
          }
          try {
            for await (const chunk of pieces(call, turn, answer)) out.enqueue(chunk);
            answered(call, turn, answer.status);
            break;
          } catch (error) {
            if (again(call, turn, isGone(error))) continue;
            if (!(error instanceof Broken) || error.code !== "it takes no calls") throw error;
            out.enqueue(error.words);
            break;
          }
        }
        out.close();
      } catch (error) {
        out.error(error);
      } finally {
        leave(call);
      }
    },
    cancel: () => hangUp(call), // or the next piece would find no caller, which looks like a server that broke off
  });
  return new Response(relay, { status: first.answer.status, headers: passed(first.answer.headers) });
}

async function background(call: Call, send: Send): Promise<Response> {
  const answer = whole(call, send).catch(noAnswer).finally(() => leave(call));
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

async function whole(call: Call, send: Send): Promise<Answer> {
  for (;;) {
    const { turn, answer } = await begin(call, send);
    try {
      const chunks: Uint8Array[] = [];
      for await (const chunk of pieces(call, turn, answer)) chunks.push(chunk);
      answered(call, turn, answer.status);
      return { status: answer.status, headers: passed(answer.headers), body: Buffer.concat(chunks) };
    } catch (error) {
      if (!again(call, turn, isGone(error))) throw error;
    }
  }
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

// ── HTTP ──

async function handle(lane: Lane, req: Request, address: string): Promise<Response> {
  const { pathname, search } = new URL(req.url, "http://switchboard"); // HTTP/1.0 names no host
  const headers = passed(req.headers);
  if (!headers.has("accept-encoding")) headers.set("accept-encoding", "identity"); // or Bun asks for gzip
  // Its own connection, no time limit and no unpacking: closing it is what frees the slot.
  const options = { method: req.method, redirect: "manual", keepalive: false, timeout: false, decompress: false };
  const ask: Ask = async (server, body, signal) => {
    const own = new Headers(headers);
    const query = body ? search : about(server.picked, search);
    return fetch(server.url + pathname + query, { ...options, headers: own, body: body && (await under(server, body, own)), signal } as RequestInit);
  };

  // A router loads, unloads, fetches and deletes models behind the same port. That's for the page alone.
  if (/%|\/models\//.test(pathname) || (pathname.endsWith("/models") && /^(POST|DELETE)$/.test(req.method))) {
    const no = refusal(403, "Only Switchboard's page changes the model.");
    return new Response(no.body, no);
  }
  if (req.method !== "POST" || !TAKES_A_SLOT.test(pathname)) return straight(lane, req, pathname, ask);

  const bytes = Number(req.headers.get("content-length") ?? 0);
  const call = new Call(lane, req.headers.get("user-agent")?.split(" ")[0] ?? "", address, pathname, bytes);
  room.held += bytes;
  req.signal.addEventListener("abort", () => hangUp(call));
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
    if (lane !== "chat") call.streams = wantsStream(body);
    join(call);
    const send: Send = (server, signal) => ask(server, body, signal);
    return await (lane === "chat" ? chat(call, send) : background(call, send));
  } catch (error) {
    leave(call);
    throw error;
  }
}

function hangUp(call: Call) {
  if (leave(call)) use[call.lane].hungUp++;
}

// What takes no slot doesn't wait. It goes where the lane's next call would.
async function straight(lane: Lane, req: Request, pathname: string, ask: Ask): Promise<Response> {
  const body = req.body ? await req.arrayBuffer() : undefined;
  for (;;) {
    const server = lane === "chat" ? forChats() : servers.find((each) => each.lane === lane)!;
    // The picked model alone, as many a caller takes the first of a router's list. A job that will wait for a
    // server that's away gets the name it needs first.
    const known = isAway(server) ? lane !== "chat" && servers.length > 1 && server.model : server.picked;
    if (known && /^(\/v1)?\/models$/.test(pathname))
      return Response.json({ object: "list", data: [server.list.find(({ id }) => id === known) ?? { id: known, object: "model" }] });
    try {
      const answer = await ask(server, body, req.signal);
      return new Response(answer.body, { status: answer.status, headers: passed(answer.headers) });
    } catch (error) {
      if (lane !== "chat" || servers.length === 1 || !isGone(error)) throw error;
      lost(server, true);
      if (forChats() === server) throw error;
    }
  }
}

// Nothing, for a background call there's no room to hold. One sent in chunks names no length, so it is
// counted as it comes.
async function read(req: Request, call: Call): Promise<ArrayBuffer | undefined> {
  const full = () => call.lane !== "chat" && room.held > HOLD_BYTES;
  if (full()) return;
  if (call.bytes) return req.arrayBuffer();
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  try {
    for await (const piece of req.body ?? []) {
      pieces.push(piece);
      room.held += piece.byteLength;
      call.bytes += piece.byteLength;
      if (full()) return;
    }
    return Bun.concatArrayBuffers(pieces);
  } finally {
    // Frees them now. Left to the garbage collector, a burst holds several times what is counted.
    for (const { buffer } of pieces) buffer.transfer(0);
  }
}

const latin1 = (bytes: Uint8Array | ArrayBuffer) => (bytes instanceof ArrayBuffer ? Buffer.from(bytes) : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)).toString("latin1");
const isStream = (answer: Response) => answer.headers.get("content-type")?.startsWith("text/event-stream") ?? false;

function passed(from: Headers): Headers {
  const headers = new Headers(from);
  for (const name of NOT_PASSED) headers.delete(name);
  return headers;
}

function wantsStream(body: ArrayBuffer): boolean {
  try {
    return JSON.parse(latin1(body)).stream === true; // half the memory of UTF-8
  } catch {
    return false; // not JSON: the model says what's wrong with it, or it's a form
  }
}

// In the shape of llama-server's own.
function refusal(status: number, message: string): Answer {
  const type = ({ 403: "permission_error", 503: "unavailable_error" } as Record<number, string>)[status] ?? "server_error";
  const headers = new Headers({ "content-type": "application/json" });
  return { status, headers, body: Buffer.from(JSON.stringify({ error: { code: status, message, type } })) };
}

// 503 says "not now", so a caller asks again. 502 says the model took this call and dropped it, which it may
// do every time.
const why = (error: any) => String(error?.code ?? error);
const isGone = (error: any) => /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|it stopped answering|it takes no calls)$/.test(why(error));

function noAnswer(error: any): Answer {
  return isGone(error)
    ? refusal(503, `The model server can't be reached (${why(error)}). It may be off, or starting up.`)
    : refusal(502, `The model server closed the connection before its answer was whole (${why(error)}).`);
}

const serve = (port: number, lane: Lane) =>
  Bun.serve({
    port,
    idleTimeout: 0, // a caller may wait as long as it likes
    development: false,
    fetch: (req, server) => handle(lane, req, server.requestIP(req)?.address.replace("::ffff:", "") ?? ""),
    error: (error) => {
      const answer = noAnswer(error);
      return new Response(answer.body, answer);
    },
  });
const chats = serve(PAGE + 1, "chat");
serve(PAGE + 2, "background");
serve(PAGE + 3, servers.at(-1)!.lane); // with no second server, its lane is the background's
keepLooking();

// ── The page ──

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
const seen = ({ turn, over, dropped, ...call }: Call) => {
  const { started, firstToken, tokens } = turn;
  return { ...call, app: appAt(call.address), started, firstToken, tokens };
};

function state() {
  learn();
  return {
    now: Date.now(),
    since,
    heldUntil,
    servers: servers.map(({ name, lane, state, model, list, before, changing, since, took, load, failed, slots, kept, running, speeds, waits }) => ({
      name, lane, state, model, models: list.map(({ id }) => id), before, changing, since, took, share: load?.share ?? 0, failed,
      slots, kept: kept.length, running: running.map(seen), speed: middle(speeds), firstWord: middle(waits),
    })),
    waiting: { chat: waiting.chat.map(seen), background: waiting.background.map(seen), second: waiting.second.map(seen) },
    use,
  };
}
const since = Date.now();

// The page has no login. This only keeps another site's page from asking through a browser that can reach it.
const fromPage = (act: (asked: any) => boolean) => async (req: Request) => {
  const origin = req.headers.get("origin");
  if (origin && origin.replace(/^https?:\/\//, "") !== req.headers.get("host")) return new Response("Not from there.", { status: 403 });
  const asked = await req.json().catch(() => ({}));
  return act(asked) ? Response.json(state()) : new Response("There's no such thing.", { status: 400 });
};

Bun.serve({
  port: PAGE,
  development: false,
  routes: {
    "/": () => new Response(Bun.file(`${import.meta.dir}/page.html`)),
    "/jost.woff2": () => new Response(Bun.file(`${import.meta.dir}/jost.woff2`)),
    "/healthz": () => new Response("ok\n"),
    "/state": () => Response.json(state()),
    "/pick": {
      POST: fromPage(({ server, model }) => {
        const at = servers.find(({ name }) => name === server);
        if (!at?.list.some(({ id }) => id === model)) return false;
        pick(at, model);
        return true;
      }),
    },
    "/hold": {
      POST: fromPage(({ until }) => {
        if (!(until >= 0 && until < Date.now() + 48 * 3600_000)) return false;
        hold(until);
        return true;
      }),
    },
  },
});

// As PID 1, nothing else ends it. The chats it has are answered first, in the 30 s a pod gets to stop.
process.on("SIGTERM", async () => {
  await chats.stop();
  process.exit(0);
});
