// Switchboard under load, on a stand-in model. Run by hand, on a quiet machine: bun switchboard/src/test/load.ts
//   the delay it adds to each token · bodies sent in pieces, byte for byte · random callers, and every slot free
//   after them, also while the model is changed over and over and dies · its memory in a burst of large jobs, against
//   what the pod has
import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { Model } from "./model.ts";

const PORT = 18280;
const lanes = { chat: PORT + 1, background: PORT + 2 };
const POD_MIB = 512; // deploy/switchboard.yaml
let failed = 0;

function check(what: string, good: boolean, detail: string) {
  console.log(good ? "OK  " : "FAIL", `${what}: ${detail}`);
  if (!good) failed++;
}

/** Runs `work` against a fresh Switchboard and stand-in: a router, if it's told which models it has. */
async function fresh(slots: number, work: (model: Model, pid: number) => Promise<void>, list: string[] = [], second?: Model) {
  const model = new Model();
  model.slots = slots;
  if (list.length) model.route(...list);
  const switchboard = Bun.spawn([process.execPath, `${import.meta.dir}/../src/server.ts`], {
    env: { ...process.env, MODEL: `127.0.0.1:${model.port}`, SECOND: second ? `127.0.0.1:${second.port}` : "", PORT: `${PORT}`, KEEP_MS: "30", LOOK_MS: "500" },
    stdout: "ignore",
    stderr: "ignore",
  });
  while ((await state().catch(() => null))?.slots !== slots) await Bun.sleep(50);
  await work(model, switchboard.pid);
  switchboard.kill("SIGKILL");
  model.close();
  await switchboard.exited;
}

const state = () => fetch(`http://127.0.0.1:${PORT}/state`).then((res) => res.json()).then((all: any) => ({ ...all, ...all.servers[0] }));
const call = (port: number, body: object) => fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: "POST", body: JSON.stringify(body) });
const any = (below: number) => Math.floor(Math.random() * below);
const pick = <T>(...list: T[]) => list[any(list.length)]!;

async function empty(): Promise<boolean> {
  for (const end = Date.now() + 5000; Date.now() < end; await Bun.sleep(50)) {
    const { running, waiting, kept } = await state();
    if (running.length + waiting.chat.length + waiting.background.length + kept === 0) return true;
  }
  return false;
}

/** How late each token arrives, in ms, sorted. */
async function late(port: number, streams: number): Promise<number[]> {
  const all: number[] = [];
  const read = async () => {
    const res = await call(port, { say: "t", tokens: 1000, every: 10, stream: true });
    for await (const chunk of res.body!)
      for (const [, at] of Buffer.from(chunk).toString().matchAll(/"at":([\d.]+)/g)) all.push(performance.timeOrigin + performance.now() - Number(at));
  };
  await Promise.all(Array.from({ length: streams }, read));
  return all.sort((a, b) => a - b);
}

async function delay(model: Model) {
  await late(lanes.chat, 1); // warms both up
  for (const streams of [1, 4]) {
    const direct = await late(model.port, streams);
    const through = await late(lanes.chat, streams);
    const at = (list: number[], share: number) => list[Math.floor((list.length - 1) * share)]!.toFixed(2);
    const added = Number(at(through, 0.5)) - Number(at(direct, 0.5));
    check(`${streams} stream${streams > 1 ? "s" : ""}, a token every 10 ms`, added < 5 && Number(at(through, 0.99)) < 5,
      `adds ${added.toFixed(2)} ms (median ${at(through, 0.5)}, 99th percentile ${at(through, 0.99)}, worst ${at(through, 1)}; direct ${at(direct, 0.5)}, ${at(direct, 0.99)}, ${at(direct, 1)})`);
  }
}

/** One caller on a raw socket. It sends its body whole or in pieces, and may leave at any moment. */
function caller(port: number, body: Buffer, { pieces = 0, leaves = -1 }): Promise<string> {
  return new Promise((done) => {
    let got = "";
    const socket = connect(port, "127.0.0.1");
    socket.on("data", (data) => (got += data)).on("close", () => done(got)).on("error", () => done(got));
    const head = `POST /v1/chat/completions HTTP/1.1\r\nhost: x\r\nconnection: close\r\n`;
    if (leaves >= 0) setTimeout(() => (any(2) ? socket.destroy() : socket.resetAndDestroy()), leaves);
    if (!pieces) return void socket.write(Buffer.concat([Buffer.from(`${head}content-length: ${body.length}\r\n\r\n`), body]));
    socket.write(`${head}transfer-encoding: chunked\r\n\r\n`);
    (async () => {
      for (let at = 0; at < body.length && !socket.destroyed; ) {
        const piece = body.subarray(at, (at += 1 + any(pieces)));
        socket.write(Buffer.concat([Buffer.from(`${piece.length.toString(16)}\r\n`), piece, Buffer.from("\r\n")]));
        if (!any(6)) await Bun.sleep(any(2));
      }
      if (!socket.destroyed) socket.write("0\r\n\r\n");
    })();
  });
}

async function many(count: number, atOnce: number, one: (i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => { while (next < count) await one(next++); }));
}

async function inPieces(model: Model) {
  const sent = new Map<string, number | bigint>();
  let answered = 0;
  await many(1500, 24, async (i) => {
    const size = pick(10, 3000, 70_000, 700_000);
    const body = Buffer.from(JSON.stringify({ say: `n${i}`, tokens: 1, every: 0, fill: Buffer.alloc(size, `é${Math.random()}`).toString() }));
    sent.set(`n${i}`, Bun.hash(body));
    const got = await caller(pick(lanes.chat, lanes.background, lanes.background), body, { pieces: pick(900, 20_000, 200_000) });
    if (got.startsWith("HTTP/1.1 200")) answered++;
  });
  const changed = model.requests.filter(({ body }) => Bun.hash(Buffer.from(body)) !== sent.get(JSON.parse(body).say)).length;
  check("1,500 bodies sent in pieces", answered === 1500 && changed === 0, `${answered} answered, ${changed} changed on the way`);
}

async function randomCallers(model: Model) {
  let whole = 0, broken = 0, left = 0, most = 0, waited = 0, over = false;
  const watch = (async () => {
    for (; !over; await Bun.sleep(10)) {
      const { running, waiting } = await state();
      most = Math.max(most, running.length);
      if (waiting.chat.length && running.some((call: any) => call.lane === "background")) waited++;
    }
  })();
  await many(2000, 48, async (i) => {
    const lane = pick("chat", "background", "background") as keyof typeof lanes;
    const stream = Math.random() < 0.5, leaves = Math.random() < 0.45 ? any(pick(3, 30, 300)) : -1;
    const body = Buffer.from(JSON.stringify({ say: `${lane}-${stream ? "streams" : "whole"}-${i}`, tokens: pick(1, 2, 5, 20, 40), every: pick(0, 1, 5), read: pick(0, 0, 10, 50), stream }));
    const got = await caller(lanes[lane], body, { leaves });
    if (leaves >= 0) left++;
    else if (got.startsWith("HTTP/1.1 200") && got.includes(stream ? "[DONE]" : '"completion_tokens"')) whole++;
    else broken++;
  });
  over = true;
  await watch;
  const free = await empty();
  const stopped = model.log.filter((line) => line.startsWith("stop chat-whole")).length; // for nothing but its caller leaving
  check("2,000 random callers", !broken && stopped > 5 && free && most <= model.slots && !waited,
    `${left} left early, and ${stopped} of their chats that don't stream were stopped at the model; ${whole} answered whole, ${broken} not; at most ${most} at once on ${model.slots} slots; ${waited} looks found a chat waiting behind a job; ${free ? "nobody left on a line after" : "SOMEONE IS STILL ON A LINE"}`);
}

/** Nobody may notice: models come, go, die and fail to load, once with a second server and once without. */
async function changes(model: Model) {
  const names = ["Alpha", "Beta", "Broken"];
  Object.assign(model, { unloadable: "Broken", loadMs: 60 });
  let over = false, picks = 0, deaths = 0;
  const people = (async () => {
    for (; !over; await Bun.sleep(any(1200))) {
      if (any(3)) picks++, await fetch(`http://127.0.0.1:${PORT}/pick`, { method: "POST", body: JSON.stringify({ server: "main", model: pick(...names) }) });
      else if (model.loaded) deaths++, model.crash();
    }
  })();
  const got: string[] = [];
  await many(1500, 24, async (i) => {
    const stream = Math.random() < 0.7;
    const body = Buffer.from(JSON.stringify({ say: `n${i}`, tokens: pick(1, 3, 10), every: pick(1, 5), read: pick(0, 10, 50), stream }));
    got.push(`${stream ? "streams" : "whole"} ${await caller(pick(lanes.chat, lanes.background), body, {})}`);
    await Bun.sleep(any(60));
  });
  over = true;
  await people;
  const whole = got.filter((text) => text.includes(text.startsWith("streams") ? "[DONE]" : '"completion_tokens"')).length;
  const twice = got.filter((text) => /"content":"n\d+0 "[^]*"content":"n\d+0 "/.test(text)).length;
  const cut = got.filter((text) => text.startsWith("streams") && text.includes('"content"') && !text.includes("[DONE]")).length;
  const refused = got.filter((text) => / HTTP\/1.1 502/.test(text) || text.includes("event: error")).length;
  check("1,500 callers through changes of model", twice === 0 && whole + cut + refused === 1500 && (await empty()),
    `${picks} picks and ${deaths} deaths; ${whole} answered whole, ${cut} cut off by a death while they were written, ${refused} told that their model died twice, ${twice} sent twice`);
}

const memory = (pid: number) => Number(/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))![1]) / 1024;

for (const [pieces, list] of [[0, []], [65_536, []], [0, ["Alpha*"]]] as [number, string[]][])
  await fresh(1, async (_, pid) => {
    const chat = call(lanes.chat, { say: "chat", tokens: 300, every: 20, stream: true }).then((res) => res.text()).catch(() => "cut");
    await Bun.sleep(300);
    const large = (bytes: number) => Buffer.from(JSON.stringify({ say: "large", tokens: 1, every: 1, image: "A".repeat(bytes) }));
    const jobs = Array.from({ length: 80 }, () => caller(lanes.background, large(5e6), { pieces }));
    await Bun.sleep(300);
    const chats = Array.from({ length: 4 }, () => caller(lanes.chat, large(20e6), { pieces }));
    const status = (list: string[], code: number) => list.filter((got) => got.startsWith(`HTTP/1.1 ${code}`)).length;
    const [talk, big, small] = await Promise.all([chat, Promise.all(chats), Promise.all(jobs)]);
    const peak = memory(pid);
    check(`80 jobs of 5 MB${pieces ? " in pieces" : ""}, and four chats of 20 MB${list.length ? ", each under another name" : ""}`, talk.includes("[DONE]") && status(big, 200) === 4 && status(small, 200) + status(small, 503) === 80 && peak < POD_MIB * 0.9,
      `the chat came through ${talk.includes("[DONE]") ? "whole" : "CUT"}; ${status(big, 200)} large chats answered; ${status(small, 200)} jobs answered, ${status(small, 503)} turned away; ${Math.round(peak)} MiB at most, of ${POD_MIB}`);
  }, list);
await fresh(4, delay);
await fresh(4, inPieces);
for (const slots of [1, 3]) await fresh(slots, randomCallers);
await fresh(3, randomCallers, ["Alpha*"]);
for (const second of [undefined, new Model("second")]) await fresh(2, changes, ["Alpha*", "Beta", "Broken"], second);
process.exit(failed ? 1 : 0);
