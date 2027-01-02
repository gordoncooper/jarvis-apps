import { Database } from "bun:sqlite";
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Model, firstJson } from "../src/server/model.ts";
import { Records } from "../src/server/store.ts";
import { DAY } from "../src/town/clock.ts";
import { IDS } from "../src/town/folk.ts";
import { Runner, type Thinker } from "../src/town/runner.ts";
import { Town } from "../src/town/town.ts";
import type { Live } from "../src/town/view.ts";
import { live } from "./live.ts";
import { desk } from "./model-server.ts";
import { standIn } from "./stand-in.ts";

const dirs: string[] = [];
const dir = (): string => { const d = mkdtempSync(join(tmpdir(), "town-")); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const ask = { system: "s", user: "u", schema: { type: "object", properties: { say: { type: "string" } } }, tokens: 100 };

// ---------------------------------------------------------------- the model's manners

test("a server that refuses the extras is asked again without them, and isn't sent them again", async () => {
  const d = desk(0, "strict");
  const model = new Model(d.url);
  expect(await model.ask(ask, new AbortController().signal)).toEqual({ say: "Plain words, then." });
  expect(await model.ask(ask, new AbortController().signal)).toEqual({ say: "Plain words, then." });
  expect(d.bodies.length).toBe(3);
  expect(model.name()).toBe("stand-in-35b");
  d.stop();
});

test.each(["reasoning_content", "reasoning"])("a model that thinks its allowance away is given more room, where its server calls that %s", async (thinking) => {
  const d = desk(0, "loud");
  d.thinking = thinking;
  expect(await new Model(d.url).ask(ask, new AbortController().signal)).toEqual({ say: "I'd have to think about that." });
  d.stop();
});

test("one stray refusal doesn't cost a good server its schema", async () => {
  const d = desk(0, "good");
  const model = new Model(d.url);
  const real = globalThis.fetch;
  let once = true;
  globalThis.fetch = ((url: string, init?: RequestInit) => (once && url.endsWith("/completions") ? (once = false, Promise.resolve(new Response("no such thing", { status: 404 }))) : real(url, init))) as typeof fetch;
  try {
    await expect(model.ask(ask, new AbortController().signal)).rejects.toThrow("404");
    await model.ask(ask, new AbortController().signal);
  } finally { globalThis.fetch = real; }
  expect((d.bodies.at(-1) as { response_format?: unknown }).response_format).toBeDefined();
  d.stop();
});

test("a reply that never ends is hung up on, and a pathological one is read quickly", async () => {
  let stopped = false;
  const server = Bun.serve({ port: 0, fetch: (request) => (request.url.endsWith("/models") ? Response.json({ data: [{ id: "x" }] }) : new Response(new ReadableStream({
    async pull(c) { c.enqueue(new Uint8Array(8192).fill(123)); await Bun.sleep(1); }, cancel() { stopped = true; },
  }))) });
  await expect(new Model(`http://127.0.0.1:${server.port}`).ask(ask, new AbortController().signal)).rejects.toThrow("too long");
  await Bun.sleep(50);
  expect(stopped).toBe(true);
  server.stop(true);
  const began = performance.now();
  expect(firstJson("{".repeat(65_000))).toBeNull();
  expect(performance.now() - began).toBeLessThan(250);
});

test("of the models a server lists, it asks the one that talks", async () => {
  const d = desk();
  d.models = ["transcribe", "picture", "some-35b", "speak", "embeddings"];
  const model = new Model(d.url);
  await model.ask(ask, new AbortController().signal);
  expect(model.name()).toBe("some-35b");
  d.models = ["speak", "embeddings"];
  await expect(new Model(d.url).ask(ask, new AbortController().signal)).rejects.toThrow("no model that talks");
  d.stop();
});

test("an answer comes as a stream: hanging up is noticed at once, and one cut off isn't taken for whole", async () => {
  const d = desk(0, "good", 3000);
  const stop = new AbortController();
  const asked = new Model(d.url).ask(ask, stop.signal).catch((error: unknown) => error);
  await Bun.sleep(400);
  expect([d.atOnce, d.left]).toEqual([1, 0]);
  stop.abort();
  expect(await asked).toBeInstanceOf(Error);
  await Bun.sleep(100);
  expect([d.atOnce, d.left]).toEqual([0, 1]);
  d.wait = 0;
  d.temper = "cut";
  await expect(new Model(d.url).ask(ask, new AbortController().signal)).rejects.toThrow("cut off");
  d.stop();
  // What a queue in front says to a caller it has kept waiting, when the model's server refuses or goes away.
  const sorry = Bun.serve({ port: 0, fetch: (request) => (request.url.endsWith("/models") ? Response.json({ data: [{ id: "x" }] }) : new Response(': waiting\n\nevent: error\ndata: {"error":{"message":"Loading model"},"type":"error"}\n\n', { headers: { "Content-Type": "text/event-stream" } })) });
  await expect(new Model(`http://127.0.0.1:${sorry.port}`).ask(ask, new AbortController().signal)).rejects.toThrow("Loading model");
  sorry.stop(true);
});

// ---------------------------------------------------------------- visitors

/** A town with someone awake to talk to, and a mind for it that does as it's told. */
function visited(own: Partial<Thinker>, talk?: Partial<Thinker>): { runner: Runner; who: string } {
  const { town } = live(Town.begin(31), 1.3, null);
  const mind = (it: Partial<Thinker>): Thinker => ({ name: () => "stand-in", ask: () => Promise.resolve({ say: "Mind the step." }), ...it });
  const runner = new Runner(town, new Records(dir()), mind(own), () => undefined, undefined, talk && mind(talk));
  runner.patience = 80;
  return { runner, who: IDS.find((id) => ["work", "rest", "eat"].includes(town.live(id).doing.kind))! };
}
const hangs: Thinker["ask"] = (_, signal) => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("stopped"))));

test("a visitor waits so long and no longer, whoever was before them, and then gets a line written for it", async () => {
  const { runner, who } = visited({ ask: hangs });
  const others = IDS.filter((id) => id !== who && ["work", "rest", "eat"].includes(runner.town.live(id).doing.kind)).slice(0, 2);
  const began = performance.now();
  const said = await Promise.all([who, ...others].map((id) => runner.say(id, "Good morning.")));
  expect(performance.now() - began).toBeLessThan(400);
  for (const it of said) expect(it.say!.length).toBeGreaterThan(3);
  expect(runner.town.verdicts.visitor).toMatchObject({ kept: 0, none: 3 });
});

test("with a line of their own, visitors are answered on it while the town's thoughts can't get through", async () => {
  let asked = 0;
  const { runner, who } = visited({ ask: () => Promise.reject(new Error("503")) }, { ask: () => { asked++; return Promise.resolve({ say: "Mind the step." }); } });
  runner.watchers = 1;
  for (let i = 0; i < 4000; i++) { runner.step(0.5); await Promise.resolve(); await Promise.resolve(); }
  expect(runner.mind().state).toBe("away");
  const awake = IDS.find((id) => ["work", "rest", "eat"].includes(runner.town.live(id).doing.kind)) ?? who;
  expect(await runner.say(awake, "Good morning.")).toEqual({ say: "Mind the step." });
  expect(asked).toBe(1);
  // When that line is down, one visitor finds out and the next isn't made to.
  const down = visited({}, { ask: () => { asked++; return hangs({} as never, AbortSignal.timeout(80)); } });
  await down.runner.say(down.who, "Good morning.");
  const next = IDS.find((id) => id !== down.who && ["work", "rest", "eat"].includes(down.runner.town.live(id).doing.kind))!;
  const began = performance.now();
  expect((await down.runner.say(next, "Good morning.")).say!.length).toBeGreaterThan(3);
  expect(performance.now() - began).toBeLessThan(40);
  expect(asked).toBe(2);
});

// ---------------------------------------------------------------- pace

/** A runner on a clock of its own, with a mind that takes `seconds` to answer. */
function run(seconds: number, how: "answers" | "fails" | "hangs" = "answers"): { runner: Runner; go(minutes: number): Promise<void>; seen: Live[]; at: { ms: number }; most: () => number } {
  const at = { ms: 1e9 };
  let now = 0;
  let most = 0;
  const waiting: { at: number; done: () => void }[] = [];
  const thinker: Thinker = {
    name: () => "stand-in",
    ask: (a, signal) => new Promise((resolve, reject) => {
      most = Math.max(most, ++now);
      const end = () => { now--; };
      signal.addEventListener("abort", () => { end(); reject(new Error("stopped")); }, { once: true });
      if (how !== "hangs") waiting.push({ at: at.ms + seconds * 1000, done: () => { if (signal.aborted) return; end(); if (how === "fails") reject(new Error("503")); else resolve(standIn(a)); } });
    }),
  };
  const { town } = live(Town.begin(31), 1.3, null);
  const seen: Live[] = [];
  const store = new Records(dir());
  const runner = new Runner(town, store, thinker, (l) => seen.push(l), () => at.ms);
  runner.watchers = 1;
  return {
    runner, seen, at, most: () => most,
    async go(minutes) {
      for (let i = 0; i < minutes * 60 * 2; i++) {
        at.ms += 500;
        for (const w of waiting.filter((x) => x.at <= at.ms)) { waiting.splice(waiting.indexOf(w), 1); w.done(); }
        await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        runner.step(0.5);
      }
    },
  };
}

test("one thought at a time, and the clock bends to how long each takes", async () => {
  const quick = run(2);
  const slow = run(70);
  const [a, b] = [quick.runner.town.t, slow.runner.town.t];
  await quick.go(60);
  await slow.go(60);
  expect(quick.most()).toBe(1);
  expect(slow.most()).toBe(1);
  expect(quick.runner.tally.missed).toBe(0);
  const [fast, bent] = [quick.runner.town.t - a, slow.runner.town.t - b];
  expect(fast).toBeGreaterThan(500);
  expect(bent).toBeLessThan(fast * 0.9);
  expect(bent).toBeGreaterThan(120);
  expect(slow.runner.town.s.thoughts.length).toBeLessThan(14);
}, 30_000);

test("a model that's down or hangs costs the town a pause, not its life", async () => {
  for (const how of ["fails", "hangs"] as const) {
    const r = run(1, how);
    const from = r.runner.town.t;
    await r.go(90);
    expect(r.seen.some((l) => l.mind?.state === "away")).toBe(true);
    expect(r.runner.town.t - from).toBeGreaterThan(500);
    expect(r.runner.tally.asked).toBeLessThan(24);
  }
}, 30_000);

test("with nobody watching the town lives a quarter as fast, and still lives", async () => {
  const r = run(2);
  r.runner.watchers = 0;
  const from = r.runner.town.t;
  await r.go(60);
  expect(r.runner.town.t - from).toBeGreaterThan(100);
  expect(r.runner.town.t - from).toBeLessThan(260);
}, 30_000);

test("what happened before anyone looked isn't news, and each noon the log says how the model did", async () => {
  const town = Town.begin(31, true);
  while (town.t < 2 * DAY + 440) { for (const th of town.s.thoughts) if (!town.answers.has(th.id)) town.answers.set(th.id, null); town.tick(); }
  town.verdicts = {};
  const news: number[] = [];
  const lines: string[] = [];
  const from = town.t;
  let n = 0;
  const mind: Thinker = { name: () => "stand-in", ask: (a) => Promise.resolve(n++ % 3 ? standIn(a) : standIn(a, "hostile")) };
  const runner = new Runner(town, new Records(dir()), mind, (l) => news.push(...(l.news ?? []).map((x) => x.t)));
  runner.note = (line) => lines.push(line);
  runner.watchers = 1;
  runner.save();
  for (let i = 0; i < 2 * 60 * 60 * 4; i++) { runner.step(0.5); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); }
  expect(news.length).toBeGreaterThan(5);
  expect(Math.min(...news)).toBeGreaterThanOrEqual(from);
  expect(town.day).toBeGreaterThan(2);
  expect(lines.length).toBe(town.day - 2 + (town.minute >= 720 ? 1 : 0));
  expect(lines[1]).toMatch(/^the model's answers, day 4: .*talk \d+ kept.*dropped \(.+\)/);
  const { talk, diary, story } = town.verdicts;
  for (const v of [talk, diary, story]) { expect(v!.kept).toBeGreaterThan(0); expect(v!.dropped).toBeGreaterThan(0); expect(v!.last!.length).toBeGreaterThan(8); }
  expect(JSON.stringify(runner.about())).toContain('"last"');
}, 30_000);

// ---------------------------------------------------------------- the records

test("a week's records are small, trifles go in time, and papers stay", () => {
  const store = new Records(dir());
  const life = live(Town.begin(4), 7, "good");
  store.save(life.out, life.town.s);
  expect(store.load()).toEqual(life.town.s);
  expect(store.paper(3)?.no).toBe(3);
  expect(store.papers(99, 40).length).toBe(6);
  expect(store.diary("femke", 3).length).toBe(3);
  expect(store.row(5)?.day).toBe(5);
  expect(store.weighty(0, 50).some((f) => f.secret)).toBe(false);
  store.close();
});

test("a torn database gives way to the newest sound copy, and only three copies are kept", () => {
  const d = dir();
  const store = new Records(d);
  const life = live(Town.begin(4), 2, null);
  store.save(life.out, life.town.s);
  for (let i = 1; i <= 5; i++) store.copy(i);
  store.close();
  expect(readdirSync(join(d, "copies")).sort()).toEqual([3, 4, 5].map((n) => `town-${String(n).padStart(14, "0")}.db`));
  truncateSync(join(d, "town.db"), 9000);
  writeFileSync(join(d, "copies", "town-00000000000005.db"), "not a database at all");
  const lines: string[] = [];
  const again = new Records(d, (l) => lines.push(l));
  expect(again.load()).toEqual(life.town.s);
  expect(lines[0]).toContain("town-00000000000004.db");
  expect(existsSync(join(d, "town.db.torn"))).toBe(true);
  again.close();
});

test("a record that's gone, emptied, or damaged where SQLite can't tell gives way to a whole copy too", () => {
  const inState = (bytes: Buffer) => { const at = bytes.indexOf('"people"'); expect(at).toBeGreaterThan(0); return at; };
  const spoil: [string, (path: string) => void][] = [
    ["missing", (path) => rmSync(path)],
    ["missing", (path) => writeFileSync(path, "")],
    ["damaged", (path) => { const bytes = readFileSync(path); bytes.fill(0, inState(bytes) + 400, inState(bytes) + 402); writeFileSync(path, bytes); }],
    // Still good JSON, and still not what was written.
    ["damaged", (path) => { const bytes = readFileSync(path); bytes.write('"peoplf"', inState(bytes)); writeFileSync(path, bytes); }],
  ];
  for (const [how, spoilt] of spoil) {
    const d = dir();
    const store = new Records(d);
    const life = live(Town.begin(4), 1.2, null);
    store.save(life.out, life.town.s);
    for (let i = 1; i <= 3; i++) store.copy(i);
    store.close();
    spoilt(join(d, "town.db"));
    writeFileSync(join(d, "copies", "town-00000000000003.db"), "");
    const lines: string[] = [];
    const again = new Records(d, (l) => lines.push(l));
    expect(lines.length).toBe(1);
    expect(lines[0]).toContain(how);
    expect(lines[0]).toContain("town-00000000000002.db");
    expect(again.load()).toEqual(life.town.s);
    expect(again.paper(1)).not.toBeNull();
    again.close();
  }
});

test("records a later version wrote are left alone, and so are its copies", () => {
  const spoil: ((db: Database) => void)[] = [
    (db) => db.run("PRAGMA user_version = 2"),
    (db) => { db.run("UPDATE town SET state = replace(state, '\"v\":1', '\"v\":2')"); db.run("DELETE FROM notes WHERE name = 'sum'"); },
  ];
  for (const change of spoil) for (const lost of [false, true]) {
    const d = dir();
    const store = new Records(d);
    const life = live(Town.begin(4), 1.2, null);
    store.save(life.out, life.town.s);
    for (let i = 1; i <= 3; i++) store.copy(i);
    store.close();
    const files = ["town.db", ...[1, 2, 3].map((n) => join("copies", `town-${String(n).padStart(14, "0")}.db`))];
    for (const file of files) { const db = new Database(join(d, file)); change(db); db.close(); }
    if (lost) rmSync(join(d, "town.db"));
    const before = files.map((file) => (existsSync(join(d, file)) ? Bun.hash(readFileSync(join(d, file))) : null));
    const lines: string[] = [];
    expect(() => new Records(d, (l) => lines.push(l))).toThrow("a later version of Town wrote these records");
    expect(files.map((file) => (existsSync(join(d, file)) ? Bun.hash(readFileSync(join(d, file))) : null))).toEqual(before);
    expect(lines).toEqual([]);
    expect(existsSync(join(d, "town.db.torn"))).toBe(false);
  }
});

test("a new town starts only where there's nothing whole to go on from, and one bad paper doesn't hide the rest", () => {
  const d = dir();
  const lines: string[] = [];
  const store = new Records(d, (l) => lines.push(l));
  expect(store.load()).toBeNull();
  expect(() => store.copy(1)).toThrow();
  const life = live(Town.begin(4), 4.2, null);
  store.save(life.out, life.town.s);
  store.close();
  const raw = new Database(join(d, "town.db"));
  raw.run("UPDATE papers SET json = substr(json, 40) WHERE no = 2");
  raw.close();
  const again = new Records(d, (l) => lines.push(l));
  expect(again.papers(99, 40).map((p) => p.no)).toEqual([4, 3, 1]);
  expect(again.paper(2)).toBeNull();
  again.close();
  expect(lines).toEqual([]);
  writeFileSync(join(d, "town.db"), "gone");
  expect(new Records(d, (l) => lines.push(l)).load()).toBeNull();
  expect(lines.length).toBe(1);
  expect(lines[0]).toContain("no whole copy");
});

test("a town cut off in the middle of a save is still there", async () => {
  for (let i = 0; i < 14; i++) {
    const d = dir();
    const proc = Bun.spawn([process.execPath, join(import.meta.dir, "save-forever.ts"), d], { stdout: "pipe" });
    const reader = proc.stdout.getReader();
    await reader.read();
    await Bun.sleep(3 + i * 1.7);
    proc.kill("SIGKILL");
    await proc.exited;
    const lines: string[] = [];
    const store = new Records(d, (l) => lines.push(l));
    expect(lines).toEqual([]);
    expect(store.load()?.t).toBe(240 + 2 * DAY);
    store.close();
  }
}, 60_000);

test("a save that fails is tried again, and nothing in between is lost", () => {
  const { town } = live(Town.begin(31), 1.3, null);
  const store = new Records(dir());
  const real = store.save.bind(store);
  let full = true;
  store.save = (out, state) => { if (full) throw new Error("database or disk is full"); real(out, state); };
  const runner = new Runner(town, store, null, () => undefined);
  const faults: string[] = [];
  runner.fault = (e) => faults.push(String(e));
  runner.watchers = 1;
  const t = town.t;
  for (let i = 0; i < 2 * 60 * 60; i++) runner.step(0.5);
  expect(town.t - t).toBeGreaterThan(500);
  expect(faults.length).toBe(1);
  const waiting = town.out.facts.length;
  expect(waiting).toBeGreaterThan(5);
  full = false;
  runner.save();
  expect(town.out.facts.length).toBe(0);
  expect(store.weighty(0, 500).length).toBeGreaterThan(3);
});

// ---------------------------------------------------------------- the whole of it

test("the server: a page, a live town, a word with someone, a restart that forgets nothing", async () => {
  const d = desk(0, "good", 5);
  const data = dir();
  const www = dir();
  writeFileSync(join(www, "index.html"), "<!doctype html><title>x</title>");
  const start = async () => {
    const proc = Bun.spawn([process.execPath, "--smol", join(import.meta.dir, "../src/server.ts")], { env: { ...process.env, PORT: "0", DATA: data, WWW: www, MODEL_URL: d.url, SEED: "6", BEAT_MS: "50" }, stdout: "pipe", stderr: "inherit" });
    let text = "";
    const reader = proc.stdout.getReader();
    while (!/listening on (\d+)/.test(text)) { const { value, done } = await reader.read(); if (done) throw new Error(`it stopped: ${text}`); text += new TextDecoder().decode(value); }
    return { proc, base: `http://127.0.0.1:${/listening on (\d+)/.exec(text)![1]}`, text };
  };
  const one = await start();
  const { base } = one;
  expect((await fetch(`${base}/healthz`)).status).toBe(200);
  const home = await fetch(base);
  expect(home.headers.get("Content-Security-Policy")).toContain("default-src 'self'");
  for (const bad of ["/../server.ts", "/%2e%2e/server.ts", "/etc/passwd", "/api/card/__proto__", "/api/card/constructor", "/api/paper/9999", "/api/paper/x", "/api/nothing"]) expect((await fetch(base + bad)).status).toBe(404);

  const messages: Live[] = [];
  const ws = new WebSocket(`${base.replace("http", "ws")}/live`);
  await new Promise<void>((resolve) => { ws.onmessage = (e) => { messages.push(JSON.parse(String(e.data)) as Live); if (messages.length > 5) resolve(); }; });
  expect(Object.keys(messages[0]!.people!).length).toBe(16);
  expect(messages[0]!.t).toBeGreaterThan(2 * DAY);
  expect(messages.at(-1)!.t).toBeGreaterThan(messages[0]!.t);

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers });
  const awake = Object.entries(messages[0]!.people!).find(([, p]) => p.kind !== "sleep" && p.kind !== "talk" && p.kind !== "ill")![0];
  const said = await (await post("/api/say", { who: awake, text: "Good morning. How are you?" })).json() as { say: string };
  expect(said.say.length).toBeGreaterThan(5);
  expect((await (await fetch(`${base}/api/card/${awake}`)).json() as { chat: unknown[] }).chat.length).toBe(2);
  expect((await post("/api/say", "{nope")).status).toBe(400);
  expect((await post("/api/say", "x".repeat(9000))).status).toBe(413);
  expect((await post("/api/drop", { kind: "whale" }, { Origin: "https://elsewhere.example" })).status).toBe(403);
  expect(await (await post("/api/drop", { kind: "whale" })).json()).toMatchObject({ said: expect.stringContaining("whale") });
  expect(await (await post("/api/pace", { pace: "brisk" })).json()).toEqual({});
  await Bun.sleep(1500);
  const before = await (await fetch(`${base}/api/town`)).json() as Live;
  const paper = await (await fetch(`${base}/api/paper/1`)).json();
  ws.close();
  one.proc.kill("SIGTERM");
  expect(await one.proc.exited).toBe(0);

  const two = await start();
  expect(two.text).toContain("the town goes on from day 3");
  const after = await (await fetch(`${two.base}/api/town`)).json() as Live;
  expect(after.pace).toBe("brisk");
  expect(Math.abs(after.t - before.t)).toBeLessThan(4);
  expect(await (await fetch(`${two.base}/api/paper/1`)).json()).toEqual(paper);
  expect(d.most).toBe(1);
  two.proc.kill("SIGKILL");
  await two.proc.exited;
  // Cut off without warning, it still wakes.
  const three = await start();
  expect((await fetch(`${three.base}/healthz`)).status).toBe(200);
  three.proc.kill("SIGTERM");
  await three.proc.exited;
  // A later version's records: one line, a stop, and nothing touched.
  const db = new Database(join(data, "town.db"));
  db.run("PRAGMA user_version = 9");
  db.close();
  const four = Bun.spawnSync([process.execPath, "--smol", join(import.meta.dir, "../src/server.ts")], { env: { ...process.env, PORT: "0", DATA: data, WWW: www }, stdout: "pipe", stderr: "pipe" });
  expect(four.exitCode).toBe(1);
  expect(four.stderr.toString()).toBe("");
  expect(four.stdout.toString().trim().split("\n").length).toBe(1);
  expect(four.stdout.toString()).toContain("a later version of Town wrote these records");
  d.stop();
}, 60_000);

test("the page is built from this source alone, with nothing fetched from elsewhere", async () => {
  const { buildPage } = await import("../src/build.ts");
  const out = dir();
  const names = await buildPage(out);
  expect(names).toContain("index.html");
  const html = readFileSync(join(out, "index.html"), "utf8");
  for (const ref of html.matchAll(/(?:src|href)="([^"]+)"/g)) expect(names).toContain(ref[1]!);
  for (const name of names.filter((n) => /\.(js|css)$/.test(n))) expect(readFileSync(join(out, name), "utf8").match(/(?:import|src|url)\s*\(?["']?https?:\/\/[^"')]+/)?.[0]).toBeUndefined();
});
