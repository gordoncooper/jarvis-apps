// Switchboard in front of a stand-in model: bun test ./switchboard/src/test/
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Model } from "./model.ts";

const PORT = 18080;
const KEEP_MS = 150;
const PING_MS = 200;
const HOLD_BYTES = 4e6;
let model: Model;
let switchboard: Bun.Subprocess;

beforeEach(() => start({}));
afterEach(async () => {
  model.close();
  switchboard.kill("SIGKILL");
  await switchboard.exited;
});

async function start({ slots = 1, loading = false, keep = KEEP_MS }) {
  model = new Model();
  Object.assign(model, { slots, loading });
  const env = { ...process.env, MODEL: `127.0.0.1:${model.port}`, PORT: `${PORT}`, KEEP_MS: `${keep}`, PING_MS: `${PING_MS}`, HOLD_BYTES: `${HOLD_BYTES}`, LOOK_MS: "100" };
  switchboard = Bun.spawn([process.execPath, `${import.meta.dir}/../src/server.ts`], { env, stdout: "ignore", stderr: "ignore" });
  const wanted = loading ? "loading" : "ready";
  await until(async () => (await state()).model.state === wanted);
}
async function restart(how: Parameters<typeof start>[0]) {
  model.close();
  switchboard.kill("SIGKILL");
  await switchboard.exited;
  await start(how);
}

const state = () => fetch(`http://127.0.0.1:${PORT}/state`).then((res) => res.json() as any);
async function until(ok: () => unknown) {
  for (const end = Date.now() + 4000; Date.now() < end; await Bun.sleep(5)) if (await Promise.resolve(ok()).catch(() => false)) return;
  throw new Error(`never happened: ${ok}\n${model.log.join(", ")}`);
}
const logged = (line: string) => until(() => model.log.includes(line));

type Ask = { say: string; image?: string; tokens?: number; every?: number; read?: number; pad?: number; stream?: boolean; fail?: number; cut?: boolean; drop?: boolean; return_progress?: boolean };
const lanes = { chat: PORT + 1, background: PORT + 2 };
const call = (lane: keyof typeof lanes, body: Ask, init: RequestInit = {}) =>
  fetch(`http://127.0.0.1:${lanes[lane]}/v1/chat/completions`, { method: "POST", body: JSON.stringify(body), ...init });
const chat = (body: Ask, init?: RequestInit) => call("chat", body, init);
const background = (body: Ask, init?: RequestInit) => call("background", body, init);
const words = async (res: Promise<Response>) => ((await (await res).json()) as any).choices[0].message.content;

// Order

test("chat goes first, and each lane is first come, first served", async () => {
  const all = [chat({ say: "first", tokens: 20 })];
  await logged("start first");
  for (const say of ["b1", "b2"]) all.push(background({ say })), await until(async () => (await state()).waiting.background.at(-1)?.id === all.length);
  for (const say of ["c1", "c2"]) all.push(chat({ say })), await until(async () => (await state()).waiting.chat.at(-1)?.id === all.length);
  await Promise.all(all);
  expect(model.log.filter((line) => line.startsWith("start"))).toEqual(["first", "c1", "c2", "b1", "b2"].map((say) => `start ${say}`));
});

test("what takes no slot goes straight through while every slot is taken", async () => {
  const busy = chat({ say: "long", tokens: 50 });
  await logged("start long");
  for (const port of Object.values(lanes))
    for (const path of ["/v1/models", "/props", "/health"]) expect((await fetch(`http://127.0.0.1:${port}${path}`)).status).toBe(200);
  expect(model.log).toEqual(["start long"]);
  await busy;
});

// Giving way

test("a background job gives way to a chat, then runs again and answers whole", async () => {
  const job = background({ say: "job", tokens: 20 });
  await logged("start job");
  expect(await words(chat({ say: "hi" }))).toBe("hi0 hi1 hi2 ");
  expect(await words(job)).toBe(Array.from({ length: 20 }, (_, i) => `job${i} `).join(""));
  expect(model.log).toEqual(["start job", "stop job", "start hi", "end hi", "start job", "end job"]);
  expect((await state()).use.background).toMatchObject({ answered: 1, gaveWay: 1, tokens: 20 });
});

test("a job that gave way goes back to the front of its lane", async () => {
  const all = [background({ say: "b1", tokens: 20 })];
  await logged("start b1");
  all.push(background({ say: "b2" }));
  await until(async () => (await state()).waiting.background.length === 1);
  all.push(chat({ say: "c" }));
  await Promise.all(all);
  expect(model.log.filter((line) => line.startsWith("end"))).toEqual(["end c", "end b1", "end b2"]);
});

test("a chat never gives way", async () => {
  const all = [chat({ say: "c1", tokens: 20 })];
  await logged("start c1");
  all.push(chat({ say: "c2" }), background({ say: "b" }));
  await Promise.all(all);
  expect(model.log.filter((line) => line.startsWith("stop"))).toEqual([]);
});

test("a streaming background caller hears comments while it waits, then the whole answer at once", async () => {
  const busy = chat({ say: "long", tokens: 60 });
  await logged("start long");
  const text = await (await background({ say: "job", stream: true })).text();
  const [, comments, answer] = text.match(/^((?::\n\n)+)(.*)$/s)!;
  expect(comments!.length / 3).toBeGreaterThanOrEqual(2);
  expect(answer).toStartWith('data: {"choices":[{"delta":{"content":"job0 "');
  expect(answer).toEndWith("data: [DONE]\n\n");
  await busy;
});

test("the slot a chat leaves is kept for the next chat, then given to the background", async () => {
  const job = background({ say: "job", tokens: 30 });
  await logged("start job");
  for (const say of ["c1", "c2", "c3"]) await chat({ say }), await Bun.sleep(KEEP_MS / 3);
  await job;
  expect(model.log.filter((line) => line.endsWith("job"))).toEqual(["start job", "stop job", "start job", "end job"]);
  expect(model.log.indexOf("end c3")).toBeLessThan(model.log.lastIndexOf("start job"));
});

test("the next chat uses up the slot kept for it, so a job can have the other one", async () => {
  await restart({ slots: 2, keep: 2000 });
  await chat({ say: "c1", tokens: 1 });
  expect((await state()).kept).toBe(1);
  const next = chat({ say: "c2", tokens: 60 });
  await logged("start c2");
  expect((await state()).kept).toBe(0);
  await background({ say: "job", tokens: 1 });
  expect(model.log.indexOf("end job")).toBeLessThan(model.log.indexOf("end c2") >>> 0);
  await next;
});

test("a job that gave way starts its counts over", async () => {
  const job = background({ say: "job", tokens: 40, stream: true });
  await until(async () => (await state()).running[0]?.tokens > 5);
  const next = chat({ say: "hi", tokens: 20 });
  await until(async () => (await state()).waiting.background.length === 1);
  expect((await state()).waiting.background[0]).toMatchObject({ started: 0, firstToken: 0, tokens: 0, gaveWay: 1 });
  await Promise.all([job, next]);
});

test("a background job that gave way records lost time", async () => {
  const job = background({ say: "job", tokens: 60 });
  await logged("start job");
  await Bun.sleep(300);
  const next = chat({ say: "hi", tokens: 20 });
  await until(async () => (await state()).waiting.background.length === 1);
  const use = (await state()).use.background;
  expect(use.gaveWayMs).toBeGreaterThan(200);
  await Promise.all([job, next]);
});

test("a job that gave way twice counts lost time", async () => {
  // Background job needs 100 tokens (~4s at 40ms/token). Two interruptions
  // at ~0.2s and ~0.4s into the run leave plenty of time for completion.
  await restart({ keep: 50 }); // short keep window so the job resumes quickly
  const job = background({ say: "job", tokens: 100, every: 40, stream: true });
  await until(async () => (await state()).running[0]?.tokens > 5);
  // Send the first chat. It interrupts the job immediately.
  const chat1 = chat({ say: "hi", tokens: 20 });
  // Wait for the job to actually be in the waiting queue (gave way).
  await until(async () => (await state()).waiting.background.length === 1);
  // chat1 finishes, keepSlot reserves the slot for KEEP_MS (50ms).
  // Wait for the keep window to expire so the slot opens for the background job.
  await Bun.sleep(KEEP_MS + 10);
  // Wait for the job to actually be processing tokens (not just queued) so it can give way again.
  await until(async () => (await state()).running[0]?.tokens > 5);
  // The job is now running; send chat2 to trigger a second giveWay.
  const chat2 = chat({ say: "how", tokens: 20 });
  await Promise.all([job, chat1, chat2]);
  expect((await state()).use.background.gaveWay).toEqual(2);
  expect((await state()).use.background.gaveWayMs).toBeGreaterThan(0);
});

// Hanging up

for (const lane of ["chat", "background"] as const)
  for (const stream of [true, false])
    test(`a ${lane} caller that hangs up stops its call (stream: ${stream})`, async () => {
      const hangUp = new AbortController();
      const running = call(lane, { say: "gone", tokens: 500, stream }, { signal: hangUp.signal }).then((res) => res.text());
      await logged("start gone");
      const next = call(lane, { say: "next" });
      hangUp.abort();
      await expect(running).rejects.toThrow();
      expect(await words(next)).toBe("next0 next1 next2 ");
      expect(model.log).toEqual(["start gone", "stop gone", "start next", "end next"]);
      expect((await state()).use[lane]).toMatchObject({ hungUp: 1, answered: 1 });
    });

for (const lane of ["chat", "background"] as const)
  test(`a ${lane} caller that hangs up while it waits never reaches the model`, async () => {
    const busy = chat({ say: "long", tokens: 30 });
    await logged("start long");
    const hangUp = new AbortController();
    const waiting = call(lane, { say: "gone" }, { signal: hangUp.signal });
    await until(async () => (await state()).waiting[lane].length === 1);
    hangUp.abort();
    await expect(waiting).rejects.toThrow();
    await until(async () => (await state()).waiting[lane].length === 0);
    await busy;
    expect(await words(call(lane, { say: "next" }))).toBe("next0 next1 next2 ");
    expect(model.log).not.toContain("start gone");
  });

test("a caller that hangs up while the prompt is being read stops its call", async () => {
  const hangUp = new AbortController();
  const reading = chat({ say: "gone", read: 5000, stream: true }, { signal: hangUp.signal }).then((res) => res.text());
  await logged("start gone");
  hangUp.abort();
  await expect(reading).rejects.toThrow();
  await logged("stop gone");
});

test("a background caller that hangs up just as its job gives way harms nobody", async () => {
  for (let i = 0; i < 60; i++) {
    const hangUp = new AbortController();
    const job = background({ say: `b${i}`, tokens: 500 }, { signal: hangUp.signal }).catch(() => {});
    await logged(`start b${i}`);
    const next = chat({ say: `c${i}`, tokens: 1 });
    // The gap to hit is under a millisecond, so step through it finer than a timer can.
    for (const from = performance.now(); performance.now() - from < (i % 20) / 10; ) await new Promise(setImmediate);
    hangUp.abort();
    expect((await next).status).toBe(200);
    await job;
    await until(async () => (await state()).kept === 0);
  }
  expect(await state()).toMatchObject({ running: [], waiting: { chat: [], background: [] } });
}, 30_000);

test("a chat caller that stops reading doesn't hold the slot", async () => {
  const unread = await chat({ say: "unread", tokens: 200, every: 1, pad: 100_000, stream: true });
  await logged("end unread");
  expect(await words(chat({ say: "next" }))).toBe("next0 next1 next2 ");
  await unread.body!.cancel();
});

// Several slots

test("with several slots, only as many background jobs give way as chats need, the newest first", async () => {
  await restart({ slots: 3 });
  const all: Promise<Response>[] = [];
  for (const say of ["b1", "b2", "b3"]) all.push(background({ say, tokens: 40 })), await logged(`start ${say}`);
  all.push(chat({ say: "c1", tokens: 10 }), chat({ say: "c2", tokens: 10 }));
  await Promise.all(all);
  expect(model.log.filter((line) => line.startsWith("stop")).sort()).toEqual(["stop b2", "stop b3"]);
  const restarted = model.log.slice(model.log.indexOf("end c1")).filter((line) => line.startsWith("start b"));
  expect(restarted).toEqual(["start b2", "start b3"]);
});

test("a chat takes a free slot and stops nobody", async () => {
  await restart({ slots: 2 });
  const job = background({ say: "job", tokens: 20 });
  await logged("start job");
  await chat({ say: "hi" });
  await job;
  expect(model.log.filter((line) => line.startsWith("stop"))).toEqual([]);
});

// Memory

const large = (bytes: number) => ({ say: "large", tokens: 1, image: "A".repeat(bytes) });

test("past what it can hold, a background call is turned away and a chat never is", async () => {
  const busy = chat({ say: "long", tokens: 40 });
  await logged("start long");
  const calls = [background(large(1.5e6)), background(large(1.5e6))];
  await until(async () => (await state()).waiting.background.length === 2);
  const refused = await background(large(1.5e6));
  expect([refused.status, refused.headers.get("retry-after")]).toEqual([503, "30"]);
  expect((await state()).use).toMatchObject({ chat: { turnedAway: 0 }, background: { turnedAway: 1 } });
  calls.push(chat(large(6e6)));
  expect((await Promise.all([busy, ...calls])).map((res) => res.status)).toEqual([200, 200, 200, 200]);
  expect((await background(large(3.9e6))).status).toBe(200);
});

test("a call sent in chunks, with no length named, is held to the same", async () => {
  const chunked = (lane: keyof typeof lanes, bytes: number) => {
    const text = JSON.stringify(large(bytes));
    const body = new ReadableStream({
      async start(out) {
        for (let at = 0; at < text.length; at += 100_000) out.enqueue(Buffer.from(text.slice(at, at + 100_000))), await Bun.sleep(1);
        out.close();
      },
    });
    return fetch(`http://127.0.0.1:${lanes[lane]}/v1/chat/completions`, { method: "POST", body });
  };
  const busy = chat({ say: "long", tokens: 60 });
  await logged("start long");
  const waits = chunked("background", 3e6);
  await until(async () => (await state()).waiting.background[0]?.bytes > 3e6);
  const refused = await chunked("background", 1.5e6);
  expect([refused.status, refused.headers.get("retry-after")]).toEqual([503, "30"]);
  const all = await Promise.all([busy, waits, chunked("chat", 6e6)]);
  expect(all.map((res) => res.status)).toEqual([200, 200, 200]);
  expect(model.requests.map((each) => each.body.length > 3e6)).toEqual([false, true, true]);
  expect((await chunked("background", 3.9e6)).status).toBe(200);
});

test("a caller that hangs up while it sends gives its room back", async () => {
  const half = await Bun.connect({ hostname: "127.0.0.1", port: lanes.background, socket: { data() {} } });
  half.write("POST /v1/chat/completions HTTP/1.1\r\nhost: x\r\ncontent-length: 3900000\r\n\r\n{");
  await until(async () => (await background(large(1e6))).status === 503);
  half.end();
  await until(async () => (await background(large(3.9e6))).status === 200);
});

// The model's own answers, and none

test("a model still loading answers for itself, and its slots count once it's ready", async () => {
  await restart({ slots: 2, loading: true });
  for (const send of [background, chat]) {
    const res = await send({ say: "early", stream: true });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: { message: "Loading model", type: "unavailable_error", code: 503 } });
  }
  model.loading = false;
  await until(async () => (await state()).slots === 2);
  expect(await words(chat({ say: "now" }))).toBe("now0 now1 now2 ");
});

test("the model's errors arrive with their status and words", async () => {
  for (const send of [background, chat]) {
    const res = await send({ say: "bad", stream: true, fail: 400 });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: 400, message: "the request exceeds the available context size", type: "invalid_request_error" } });
  }
  expect((await state()).use).toMatchObject({ chat: { answered: 0 }, background: { answered: 0 } });
});

test("an error that comes after the first comment arrives as an event", async () => {
  const busy = chat({ say: "long", tokens: 40 });
  await logged("start long");
  const text = await (await background({ say: "bad", stream: true, fail: 400 })).text();
  expect(text).toEndWith('event: error\ndata: {"error":{"code":400,"message":"the request exceeds the available context size","type":"invalid_request_error"},"type":"error"}\n\n');
  await busy;
});

test("with the model down, a caller is told to come back later, and nothing is left behind", async () => {
  model.close();
  for (const send of [background, chat]) {
    const res = await send({ say: "x" });
    const { error } = (await res.json()) as any;
    expect([res.status, error.code, error.type, res.headers.get("retry-after")]).toEqual([503, 503, "unavailable_error", null]);
    expect(error.message).not.toMatch(/loading/i); // the model's own word, by which a caller knows it's on its way
  }
  await until(async () => (await state()).model.state === "down");
  expect(await state()).toMatchObject({ running: [], waiting: { chat: [], background: [] } });
  expect((await fetch(`http://127.0.0.1:${PORT}/healthz`)).status).toBe(200);
});

for (const lane of ["chat", "background"] as const)
  test(`a ${lane} call that the model takes and drops is a 502`, async () => {
    const res = await call(lane, { say: "x", drop: true });
    const { error } = (await res.json()) as any;
    expect([res.status, error.code, error.type]).toEqual([502, 502, "server_error"]);
  });

test("a chat that wakes a sleeping model waits for it", async () => {
  model.waking = true;
  const answer = words(chat({ say: "up", read: 1000 }));
  await Bun.sleep(800); // more than three looks that /props leaves without an answer
  expect((await state()).model.state).toBe("ready");
  model.waking = false;
  expect(await answer).toBe("up0 up1 up2 ");
});

test("a model whose machine loses power gives its slots back", async () => {
  const lost = chat({ say: "lost", tokens: 500, stream: true }).then((res) => res.text());
  await logged("start lost");
  model.dark = true;
  await expect(lost).rejects.toThrow();
  model.close();
  expect(await state()).toMatchObject({ running: [], use: { chat: { answered: 0 } } });
});

test("an answer the model cuts off is cut off for a chat, and an error for a background job", async () => {
  expect((await background({ say: "b", stream: true, cut: true })).status).toBe(502);
  await expect((await chat({ say: "c", stream: true, cut: true })).text()).rejects.toThrow();
  expect(await words(chat({ say: "next" }))).toBe("next0 next1 next2 ");
});

// What passes through

test("a call reaches the model as it was sent, but for what belongs to its connection", async () => {
  const body = JSON.stringify({ say: "é", tools: [{ type: "function" }], image: "A".repeat(3_000_000) });
  const headers = { authorization: "Bearer key", "x-custom": "1", "x-conversation-id": "abc", "accept-encoding": "br", "content-type": "application/json" };
  await (await fetch(`http://127.0.0.1:${lanes.chat}/v1/messages?beta=1`, { method: "POST", body, headers })).text();
  const [got] = model.requests;
  expect(got!.path).toBe("/v1/messages?beta=1");
  expect(got!.body === body).toBe(true);
  expect(Object.fromEntries(got!.headers)).toMatchObject({ authorization: "Bearer key", "x-custom": "1", "accept-encoding": "br" });
  expect(got!.headers.has("x-conversation-id")).toBe(false);
});

test("every call that takes a slot waits for one, whatever its path", async () => {
  const busy = chat({ say: "long", tokens: 60 });
  await logged("start long");
  const paths = ["/v1/completions", "/v1/responses", "/v1/messages", "/v1/embeddings", "/v1/audio/transcriptions", "/infill", "/rerank"];
  const calls = paths.map((path) => fetch(`http://127.0.0.1:${lanes.chat}${path}`, { method: "POST", body: JSON.stringify({ say: path }) }));
  await until(async () => (await state()).waiting.chat.length === paths.length);
  expect(model.log).toEqual(["start long"]);
  await Promise.all([busy, ...calls]);
});

test("tokens are counted while they stream", async () => {
  for (const send of [background, chat]) {
    const answer = send({ say: "t", tokens: 60, stream: true }).then((res) => res.text());
    await until(async () => (await state()).running[0]?.tokens > 5);
    expect(model.log.at(-1)).toBe("start t");
    await answer;
  }
});

test("a long silence between tokens doesn't end a stream", async () => {
  const text = await (await chat({ say: "slow", tokens: 2, every: 12_000, stream: true })).text();
  expect(text).toEndWith("data: [DONE]\n\n");
}, 30_000);

test("reading progress isn't counted as tokens", async () => {
  const answer = chat({ say: "t", read: 400, return_progress: true, stream: true }).then((res) => res.text());
  await until(async () => (await state()).running[0]?.streams);
  await Bun.sleep(150);
  expect((await state()).running[0]).toMatchObject({ tokens: 0, firstToken: 0 });
  await answer;
});

test("a lane's time on a line is counted", async () => {
  await chat({ say: "t", tokens: 20 });
  const { chat: used, background: unused } = (await state()).use;
  expect(used.busyMs).toBeWithin(200, 1500);
  expect(unused.busyMs).toBe(0);
});

test("a caller that names no encoding gets none", async () => {
  const body = JSON.stringify({ say: "raw", tokens: 1 });
  const socket = await Bun.connect({ hostname: "127.0.0.1", port: lanes.chat, socket: { data() {} } });
  socket.write(`POST /v1/chat/completions HTTP/1.1\r\nhost: x\r\ncontent-length: ${body.length}\r\n\r\n${body}`);
  await logged("end raw");
  expect(model.requests[0]!.headers.get("accept-encoding")).toBe("identity");
  socket.end();
});

test("a redirect is the caller's to follow", async () => {
  const res = await fetch(`http://127.0.0.1:${lanes.chat}/moved`, { redirect: "manual" });
  expect([res.status, res.headers.get("location")]).toEqual([307, "/v1/models"]);
});

// Stopping

test("told to stop, it answers the chats it has, drops the background, and takes no more", async () => {
  await restart({ slots: 2 });
  const running = chat({ say: "c1", tokens: 40, stream: true }).then((res) => res.text());
  await logged("start c1");
  const job = background({ say: "job", tokens: 500 });
  await logged("start job");
  const others = [chat({ say: "c2" }), chat({ say: "c3" })];
  await logged("start c2");
  switchboard.kill("SIGTERM");
  await expect(job).rejects.toThrow();
  await expect(until(() => chat({ say: "late" }).then(() => false, () => true))).resolves.toBeUndefined();
  expect(await running).toEndWith("data: [DONE]\n\n");
  expect((await Promise.all(others)).map((res) => res.status)).toEqual([200, 200]);
  expect(await switchboard.exited).toBe(0);
  expect(model.log).not.toContain("start late");
});

test("told to stop with nothing to answer, it stops at once", async () => {
  const from = performance.now();
  switchboard.kill("SIGTERM");
  expect(await switchboard.exited).toBe(0);
  expect(performance.now() - from).toBeLessThan(1000);
});
