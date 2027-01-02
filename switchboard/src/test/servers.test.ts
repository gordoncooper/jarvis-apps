// Switchboard in front of a router, and of two servers: a change of model, and a server that goes away.
import { afterEach, describe, expect, test } from "bun:test";
import { background, call, chat, KEEP_MS, lanes, logged, model, PORT, said, second, start, state, stop, switchboard, until, words } from "./setup.ts";

afterEach(stop);

const ROUTER = { list: ["Alpha", "Beta*", "Gamma"] }; // the default isn't the first by the alphabet
const TWO = { second: [] };
const page = (path: string, body: object, headers = {}) => fetch(`http://127.0.0.1:${PORT}${path}`, { method: "POST", body: JSON.stringify(body), headers });
const pick = (name: string, server = "main") => page("/pick", { server, model: name });
const listed = async (lane: keyof typeof lanes) => ((await (await fetch(`http://127.0.0.1:${lanes[lane]}/v1/models`)).json()) as any).data.map(({ id }: any) => id);
const starts = (log = model.log) => log.filter((line) => line.startsWith("start")).map((line) => line.slice(6));
const statuses = async (calls: Promise<Response>[]) => (await Promise.all(calls)).map((res) => res.status);

describe("a model's name", () => {
  test("every call goes out under the picked one, and is otherwise as it was sent", async () => {
    await start(ROUTER);
    for (const name of [undefined, "a-name-of-its-own", "Alpha"]) expect((await chat({ say: "é", model: name })).status).toBe(200);
    const sent = `{ "say": "x",  "model": "y", "seed": 12345678901234567890 `;
    await fetch(`http://127.0.0.1:${lanes.background}/v1/chat/completions`, { method: "POST", body: `${sent}}` });
    await fetch(`http://127.0.0.1:${lanes.chat}/tokenize`, { method: "POST", body: `{"content":"x"}` });
    expect(model.requests.map(({ body }) => JSON.parse(body))).toEqual([{ say: "é", model: "Beta" }, { say: "é", model: "Beta" }, { say: "é", model: "Beta" }, { say: "x", model: "Beta", seed: 12345678901234567890 }, { content: "x", model: "Beta" }]);
    expect(model.requests[3]!.body).toBe(`${sent},"model":"Beta"}`);
    expect(model.log.filter((line) => line.startsWith("load"))).toEqual([]);
  });

  test("a form gets it too, and its file arrives whole", async () => {
    await start(ROUTER);
    const form = new FormData();
    form.set("model", "a-name-of-its-own");
    form.set("file", new Blob([new Uint8Array([0, 255, 13, 10, 45, 45])]), "a.wav");
    expect((await fetch(`http://127.0.0.1:${lanes.chat}/v1/audio/transcriptions`, { method: "POST", body: form })).status).toBe(200);
    const { headers, body } = model.requests[0]!;
    expect((await new Response(body, { headers: { "content-type": headers.get("content-type")! } }).formData()).get("model")).toBe("Beta");
    expect(body).toContain("a.wav");
  });

  test("a lane lists the picked one alone, and asks about no other", async () => {
    await start(ROUTER);
    expect([await listed("chat"), await listed("background")]).toEqual([["Beta"], ["Beta"]]);
    expect(await (await fetch(`http://127.0.0.1:${lanes.chat}/models`)).json()).toEqual({ object: "list", data: [{ id: "Beta", object: "model", meta: null }] }); // with no `status`, which says "router"
    for (const query of ["", "?model=Alpha", "?model=Alpha&autoload=true"])
      expect(((await (await fetch(`http://127.0.0.1:${lanes.chat}/props${query}`)).json()) as any).model_alias).toBe("Beta");
    expect(model.log).toEqual([]);
  });

  test("one server with one model gets each call as it was sent, whatever name is in it", async () => {
    await start({});
    await chat({ say: "x", model: "a-name-of-its-own" });
    expect(model.requests[0]!.body).toBe(`{"say":"x","model":"a-name-of-its-own"}`);
  });
});

test("a thinking level the model refuses is left out, wherever it's written", async () => {
  await start({});
  model.refuses = ["minimal", "medium"];
  await until(async () => {
    model.requests = [];
    await chat({ say: "x", reasoning_effort: "medium" } as any);
    return !model.requests[0]!.body.includes("medium");
  });
  model.requests = [];
  const asked = [{ reasoning_effort: "minimal" }, { reasoning: { effort: "medium", summary: "auto" } }, { output_config: { effort: "medium" } }, { chat_template_kwargs: { reasoning_effort: "medium", x: 1 } }, { reasoning_effort: "high" }];
  for (const each of asked) await chat({ say: "x", ...each } as any);
  expect(model.requests.map(({ body }) => JSON.parse(body))).toEqual([{}, { reasoning: { summary: "auto" } }, { output_config: {} }, { chat_template_kwargs: { x: 1 } }, { reasoning_effort: "high" }].map((each) => ({ say: "x", ...each })) as any);
});

test("nothing on a lane reaches what loads, fetches or deletes a model", async () => {
  await start(ROUTER);
  const barred = [["POST", "/models/load"], ["POST", "/models/unload"], ["POST", "/models"], ["DELETE", "/models?model=Alpha"], ["POST", "/v1/models"], ["GET", "/models/sse"], ["POST", "/%6dodels/load"], ["POST", "//models/load"]];
  for (const port of Object.values(lanes)) for (const [method, path] of barred) expect([path, (await fetch(`http://127.0.0.1:${port}${path}`, { method, body: method === "POST" ? `{"model":"Alpha"}` : undefined })).status]).toEqual([path, 403]);
  expect(model.requests).toEqual([]);
});

describe("another model", () => {
  test("under load: the answer on the line ends, the job gives way, and everyone else is answered by the new one", async () => {
    await start({ ...ROUTER, slots: 2 });
    const talk = chat({ say: "talk", tokens: 40, stream: true }).then(said);
    const job = background({ say: "job", tokens: 30 });
    await logged("start talk"), await logged("start job");
    expect((await pick("Alpha")).status).toBe(200);
    expect(await state()).toMatchObject({ state: "loading", model: "Alpha", before: "Beta" });
    const others = [chat({ say: "c1" }), chat({ say: "c2" }), background({ say: "b2" })];
    expect((await talk).length).toBe(Array.from({ length: 40 }, (_, i) => `talk${i} `).join("").length);
    for (const res of await Promise.all([job, ...others])) expect(((await res.json()) as any).model).toBe("Alpha");
    const swap = model.log.indexOf("load Alpha");
    expect(model.log.slice(0, swap)).toEqual(["start talk", "start job", "stop job", "end talk"]);
    expect(starts(model.log.slice(swap)).slice(0, 2).sort()).toEqual(["c1", "c2"]);
    expect(await state()).toMatchObject({ state: "ready", model: "Alpha", use: { background: { gaveWay: 1, answered: 2 } } });
    expect(await listed("chat")).toEqual(["Alpha"]);
  });

  test("with a second server, chats go there meanwhile, and jobs wait", async () => {
    await start({ ...ROUTER, ...TWO });
    model.loadMs = 400;
    await pick("Alpha");
    const job = background({ say: "job" });
    expect(await words(chat({ say: "hi" }))).toBe("hi0 hi1 hi2 ");
    expect((await state()).state).toBe("loading");
    expect([starts(), starts(second!.log)]).toEqual([[], ["hi"]]);
    expect((await job).status).toBe(200);
    await chat({ say: "back" });
    expect(starts()).toEqual(["job", "back"]);
  });

  test("the page can say how much of it is in, and how long it took", async () => {
    await start(ROUTER);
    model.loadMs = 400;
    await pick("Alpha");
    await until(async () => (await state()).share >= 0.5);
    await until(async () => (await state()).state === "ready");
    expect((await state()).took).toBeWithin(350, 1500);
  });

  test("one that can't be loaded: the old one is back, nobody fails, and the page knows which it was", async () => {
    await start(ROUTER);
    model.unloadable = "Alpha";
    await pick("Alpha");
    expect(await statuses([chat({ say: "c" }), background({ say: "b" })])).toEqual([200, 200]);
    expect(model.log.filter((line) => line.startsWith("load"))).toEqual(["load Alpha", "load Beta"]);
    expect(await state()).toMatchObject({ state: "ready", model: "Beta", failed: { model: "Alpha" } });
    await pick("Gamma");
    await until(async () => (await state()).model === "Gamma" && (await state()).state === "ready");
    expect((await state()).failed).toBeUndefined();
  });

  test("one that takes the server down with it isn't tried again", async () => {
    await start({ ...ROUTER, ...TWO });
    const { port } = model;
    model.fatal = "Alpha";
    await pick("Alpha");
    await until(async () => (await state()).state === "down");
    expect((await chat({ say: "hi" })).status).toBe(200);
    const { Model } = await import("./model.ts");
    const again = new Model("again", port);
    again.route(...ROUTER.list);
    await until(async () => (await state()).state === "ready");
    expect(await state()).toMatchObject({ model: "Beta", failed: { model: "Alpha" } });
    expect(again.log).toEqual([]);
    again.close();
  });

  test("neither it nor the old one loads: callers are told, and it's tried again", async () => {
    await start(ROUTER);
    model.unloadable = "Alpha Beta";
    await pick("Alpha");
    const res = await chat({ say: "x" });
    expect([res.status, ((await res.json()) as any).error.type]).toEqual([502, "server_error"]);
    model.unloadable = "";
    await until(async () => (await state()).state === "ready");
    expect((await state()).model).toBe("Beta");
  });

  test("picking the old one again before the line is free changes nothing", async () => {
    await start(ROUTER);
    const talk = chat({ say: "talk", tokens: 30 });
    await logged("start talk");
    await pick("Alpha");
    await pick("Beta");
    expect(await statuses([talk, chat({ say: "next" })])).toEqual([200, 200]);
    expect(model.log.filter((line) => line.startsWith("load"))).toEqual([]);
  });

  test("a restart of Switchboard brings back the env's own", async () => {
    await start(ROUTER);
    await pick("Alpha");
    await until(async () => (await state()).state === "ready");
    switchboard.kill("SIGKILL");
    await switchboard.exited;
    const again = Bun.spawn([process.execPath, `${import.meta.dir}/../src/server.ts`], { env: { ...process.env, MODEL: `127.0.0.1:${model.port}`, PORT: `${PORT}`, LOOK_MS: "100" }, stderr: "ignore" });
    await until(async () => (await state()).state === "ready");
    expect((await state()).model).toBe("Beta");
    again.kill("SIGKILL");
    await again.exited;
  });

  test("only the page can pick, and only what the server has", async () => {
    await start(ROUTER);
    expect((await pick("Nobody")).status).toBe(400);
    expect((await pick("Alpha", "second")).status).toBe(400);
    expect((await page("/pick", { server: "main", model: "Alpha" }, { origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await page("/hold", { until: "soon" })).status).toBe(400);
    expect(await state()).toMatchObject({ model: "Beta", state: "ready", heldUntil: 0 });
  });
});

// How the main server goes away, by what it is: its process dies, its model does, or it's told to stop.
const WAYS = {
  "a server that dies": [{ ...TWO }, () => model.close()],
  "a router whose model dies": [{ ...ROUTER, ...TWO }, () => model.crash()],
  "a server told to stop": [{ ...TWO }, () => model.stop()],
} as const;

for (const [what, [how, happens]] of Object.entries(WAYS))
  describe(what, () => {
    for (const stream of [true, false])
      test(`while it reads: the second server answers the chat (stream: ${stream})`, async () => {
        await start(how as any);
        const reads = chat({ say: "c", read: 2000, stream });
        await logged("start c");
        await Bun.sleep(50);
        happens();
        await logged("start c", second);
        expect(second!.requests.length).toBe(1);
        const res = await reads;
        expect(res.status).toBe(200);
        expect(stream ? await said(res) : ((await res.json()) as any).choices[0].message.content).toBe("c0 c1 c2 ");
      });

    test("while it writes: the chat's answer ends there, and isn't sent again", async () => {
      await start(how as any);
      const res = await chat({ say: "c", tokens: 500, stream: true });
      await until(async () => (await state()).running[0]?.tokens > 3);
      happens();
      const text = await res.text().catch(() => "cut");
      expect(text === "cut" || text.includes('"unavailable_error"')).toBe(true);
      expect(text).not.toContain("proxy error");
      await chat({ say: "next" });
      expect(starts(second!.log)).toEqual(["next"]);
      expect((await state()).use.chat.answered).toBe(1);
    });
  });

describe("the main server is away", () => {
  test("a machine that goes dark: a chat nobody answered yet goes to the second, one half written ends", async () => {
    await start({ ...TWO, slots: 2 });
    const [half, unread] = [await chat({ say: "half", tokens: 500, stream: true }), chat({ say: "unread", read: 5000, stream: true })];
    await logged("start unread");
    await until(async () => (await state()).running[0]?.tokens > 3);
    model.dark = true;
    expect(await said(await unread)).toBe("unread0 unread1 unread2 ");
    await expect(half.text()).rejects.toThrow();
    expect(starts(second!.log)).toEqual(["unread"]);
  });

  test("chats that were in line, and new ones, go to the second at once. Jobs wait for the main one", async () => {
    await start(TWO);
    const busy = chat({ say: "busy", tokens: 500 }).catch(() => {});
    await logged("start busy");
    const inLine = [chat({ say: "c1" }), chat({ say: "c2" })];
    const job = background({ say: "job" });
    await until(async () => (await state()).waiting.background.length === 1);
    const { port } = model;
    model.close();
    expect(await statuses([...inLine, chat({ say: "c3" })])).toEqual([200, 200, 200]);
    await busy;
    expect(starts(second!.log).sort()).toEqual(["busy", "c1", "c2", "c3"]);
    expect(await listed("background")).toEqual(["stand-in"]); // a job that asks for the name first can still get in line
    expect((await state()).waiting.background.length).toBe(1);
    const { Model } = await import("./model.ts");
    const back = new Model("back", port);
    expect(await words(job)).toBe("job0 job1 job2 ");
    expect(back.log).toEqual(["start job", "end job"]);
    await chat({ say: "home" });
    expect(starts(back.log)).toEqual(["job", "home"]);
    back.close();
  });

  test("what takes no slot is answered by the second too", async () => {
    await start(TWO);
    model.close();
    for (const path of ["/v1/models", "/health", "/props"]) expect((await fetch(`http://127.0.0.1:${lanes.chat}${path}`)).status).toBe(200);
    expect(await listed("chat")).toEqual(["other"]);
  });

  test("with the second away too, a chat is told so at once", async () => {
    await start(TWO);
    model.close(), second!.close();
    expect((await chat({ say: "x" })).status).toBe(503);
    expect((await state()).running).toEqual([]);
  });

  test("the second refusing a chat that already hears comments arrives as an event", async () => {
    await start(TWO);
    second!.fails = 400;
    const res = await chat({ say: "c", read: 2000, stream: true });
    model.stop();
    expect(await res.text()).toMatch(/^(:\n\n)+event: error\ndata: \{"error":\{"code":400,/);
  });

  test("a call that brings the model down twice gets a 502", async () => {
    await start(TWO);
    second!.close();
    await until(async () => (await state()).servers[1].state === "down");
    const { Model } = await import("./model.ts");
    const { port } = model;
    const res = background({ say: "x", drop: true });
    await until(async () => (await state()).state === "down");
    const back = new Model("back", port);
    expect((await res).status).toBe(502);
    back.close();
  });
});

test("a chat whose caller hangs up isn't a server that broke off", async () => {
  await start(TWO);
  for (let i = 0; i < 30; i++) {
    const hangUp = new AbortController();
    const res = await chat({ say: `c${i}`, tokens: 500, every: 1, stream: true }, { signal: hangUp.signal });
    const reader = res.body!.getReader();
    for (let pieces = 0; pieces < i % 6; pieces++) await reader.read();
    i % 2 ? hangUp.abort() : await reader.cancel();
    await until(async () => (await state()).running.length === 0);
  }
  expect((await state()).state).toBe("ready");
  expect((await state()).use.chat).toMatchObject({ hungUp: 30, answered: 0 });
  expect(second!.log).toEqual([]);
});

describe("a router alone", () => {
  test("whose model dies while it reads loads it again, and answers", async () => {
    await start(ROUTER);
    const calls = [chat({ say: "c", read: 300, stream: true }), background({ say: "b" })];
    await logged("start c");
    model.crash();
    expect(await said(await calls[0]!)).toBe("c0 c1 c2 ");
    expect((await calls[1]!).status).toBe(200);
    expect(model.log.filter((line) => line.startsWith("load"))).toEqual(["load Beta"]);
  });

  test("that's away gets its callers a 503 at once", async () => {
    await start(ROUTER);
    model.close();
    expect(await statuses([chat({ say: "c" }), background({ say: "b" })])).toEqual([503, 503]);
  });
});

describe("the second server's own lane", () => {
  test("runs there, beside the main server's calls", async () => {
    await start(TWO);
    const all = [chat({ say: "c", tokens: 20 }), background({ say: "b" }), call("second", { say: "s" })];
    await Promise.all(all);
    expect([starts(), starts(second!.log)]).toEqual([["c", "b"], ["s"]]);
    expect((await state()).use).toMatchObject({ chat: { answered: 1 }, background: { answered: 1 }, second: { answered: 1 } });
  });

  test("gives way to a chat that comes while the main server is away", async () => {
    await start(TWO);
    const job = call("second", { say: "job", tokens: 40 });
    await logged("start job", second);
    model.close();
    expect((await chat({ say: "c" })).status).toBe(200);
    expect((await job).status).toBe(200);
    expect(second!.log).toEqual(["start job", "stop job", "start c", "end c", "start job", "end job"]);
  });

  test("waits while the second server is away, and chats don't notice", async () => {
    await start(TWO);
    const { port } = second!;
    second!.close();
    const job = call("second", { say: "job" });
    await until(async () => (await state()).waiting.second.length === 1);
    expect((await chat({ say: "c" })).status).toBe(200);
    const { Model } = await import("./model.ts");
    const back = new Model("back", port);
    expect((await job).status).toBe(200);
    back.close();
  });

  test("is the background's with no second server", async () => {
    await start({});
    const busy = chat({ say: "busy", tokens: 20 });
    await logged("start busy");
    const job = call("second", { say: "job" });
    await until(async () => (await state()).waiting.background.length === 1);
    expect(await statuses([busy, job])).toEqual([200, 200]);
    expect((await state()).use).toMatchObject({ background: { answered: 1 }, second: { answered: 0 } });
  });

  test("a model is picked for each server by itself", async () => {
    await start({ ...ROUTER, second: ["Delta*", "Epsilon"] });
    await pick("Epsilon", "second");
    await call("second", { say: "s" });
    expect([await listed("chat"), await listed("second")]).toEqual([["Beta"], ["Epsilon"]]);
    expect(JSON.parse(second!.requests[0]!.body).model).toBe("Epsilon");
  });
});

describe("holding background work", () => {
  test("stops it at once, and lets it run when a person says so", async () => {
    await start({ ...TWO, slots: 2 });
    const jobs = [background({ say: "b", tokens: 30 }), call("second", { say: "s", tokens: 30 })];
    await logged("start b"), await logged("start s", second);
    await page("/hold", { until: Date.now() + 60_000 });
    await logged("stop b"), await logged("stop s", second);
    expect((await chat({ say: "c" })).status).toBe(200);
    await Bun.sleep(2 * KEEP_MS);
    expect(await state()).toMatchObject({ running: [], waiting: { background: [{}], second: [{}] } });
    await page("/hold", { until: 0 });
    expect(await statuses(jobs)).toEqual([200, 200]);
  });

  test("ends by itself", async () => {
    await start({});
    await page("/hold", { until: Date.now() + 300 });
    const from = Date.now();
    expect((await background({ say: "b" })).status).toBe(200);
    expect(Date.now() - from).toBeWithin(250, 1500);
  });
});

test("a caller has its app's name, once cluster-read knows the pod", async () => {
  const pod = (namespace: string, podIP: string, more = {}) => ({ kind: "Pod", metadata: { namespace }, spec: {}, status: { phase: "Running", podIP }, ...more });
  let items: object[] = [pod("app-diary", "10.0.0.9"), pod("app-old", "127.0.0.1", { status: { phase: "Succeeded", podIP: "127.0.0.1" } }), pod("app-host", "127.0.0.1", { spec: { hostNetwork: true } }), pod("kube-system", "127.0.0.1")];
  const cluster = Bun.serve({ port: 0, fetch: () => Response.json({ items }) });
  await start({ cluster: cluster.port });
  const busy = chat({ say: "c", tokens: 60 });
  await logged("start c");
  await Bun.sleep(250);
  expect((await state()).running[0]).toMatchObject({ app: "", address: "127.0.0.1" });
  items = [pod("app-my-chat", "127.0.0.1"), ...items];
  await until(async () => (await state()).running[0]?.app === "my-chat");
  await busy;
  cluster.stop(true);
});

test("how fast it is, from the latest answers", async () => {
  await start({});
  for (let i = 0; i < 3; i++) await said(await chat({ say: "c", tokens: 20, read: 100, stream: true }));
  const { speed, firstWord } = await state();
  expect(speed).toBeWithin(50, 110); // a token every 10 ms, and what the clock adds
  expect(firstWord).toBeWithin(100, 300);
});
