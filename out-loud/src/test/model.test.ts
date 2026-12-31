// What comes down the line from the model and the voice, in every shape it comes in.
import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createModel, createUnthink, createUntool, type Delta } from "../src/server/model.ts";
import { createVoice } from "../src/server/voice.ts";
import { gather, unwav, wav } from "../src/server/sound.ts";
import { createEcho, SAME } from "../src/page/echo.js";

const MODELS: { id: string; status?: { value: string } }[] = [{ id: "asleep", status: { value: "unloaded" } }, { id: "awake", status: { value: "loaded" } }]; let models = MODELS;
let answers: (request: Request, path: string) => Response | Promise<Response> = () => new Response();
const server = Bun.serve({ port: 0, fetch: (request) => { const { pathname } = new URL(request.url); return pathname === "/v1/models" ? Response.json({ data: models }) : answers(request, pathname); } });
afterAll(() => { void server.stop(true); });
const at = `http://127.0.0.1:${server.port}`, never = new AbortController().signal;
const data = (delta: object) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
async function think(chunks: string[]) {
  let asked: any;
  answers = async (request) => { asked = await request.json(); return new Response(new ReadableStream({ async start(out) { for (const chunk of chunks) { out.enqueue(new TextEncoder().encode(chunk)); await Bun.sleep(1); } out.close(); } })); };
  const out: any[] = []; for await (const delta of createModel(at).think([{ role: "user", content: "hello" }], [], never)) out.push(delta);
  return { asked, text: out.map((delta) => delta.text ?? "").join(""), calls: out.filter((delta) => delta.call).map((delta) => delta.call) };
}

test("words come through however the line cuts them, and nothing else does", async () => {
  const whole = `: keep-alive\n\n${data({ role: "assistant", content: null })}${data({ reasoning_content: "hmm" })}${data({ content: "Ten past " })}: keep-alive\r\n\r\n${data({ content: "nine, café." })}data: [DONE]\n\n`;
  for (const size of [1, 7, 50, 10_000]) { const { text } = await think(whole.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!); expect(text).toBe("Ten past nine, café."); }
});
test("it asks the loaded model, for an answer without thinking out loud", async () => { expect((await think([data({ content: "Hi." })])).asked).toMatchObject({ model: "awake", stream: true, max_tokens: 1024, chat_template_kwargs: { enable_thinking: false } }); });
test("where it has to call a tool, the server is told so, and only then", async () => {
  let asked: any; answers = async (request) => { asked = await request.json(); return new Response(data({ content: "Hi." })); };
  for (const [tools, must, choice] of [[[{}], true, "required"], [[{}], false, undefined], [[], true, undefined]] as const) { for await (const _ of createModel(at).think([{ role: "user", content: "hello" }], [...tools], never, must)); expect(asked.tool_choice).toBe(choice); }
});
test("it never asks one that's named for another job, and knows when the model was swapped", async () => {
  const asked: string[] = [], model = createModel(at), ask = async () => { for await (const _ of model.think([{ role: "user", content: "hello" }], [], never)); return asked.at(-1); };
  answers = async (request, path) => { if (path === "/health") return new Response("ok"); asked.push(((await request.json()) as any).model); return new Response(data({ content: "Hi." })); };
  try {
    models = [{ id: "embeddings" }, { id: "speak" }, { id: "chat" }, { id: "transcribe" }, { id: "picture" }]; expect(await ask()).toBe("chat");
    models = [{ id: "another" }]; expect(await model.up()).toBe("ok"); expect(await ask()).toBe("another");
    models = [{ id: "speak" }]; expect(await model.up()).toBe("down"); await expect(ask()).rejects.toMatchObject({ why: "nomodel" });
  } finally { models = MODELS; }
});
test("a tool call in fragments is one call", async () => {
  const { calls } = await think([data({ tool_calls: [{ index: 0, id: "a", function: { name: "look_at_machines", arguments: "" } }] }), data({ tool_calls: [{ index: 0, function: { arguments: '{"about":' } }] }), data({ tool_calls: [{ index: 0, function: { arguments: '"node3"}' } }, { index: 1, id: "b", function: { name: "time_elsewhere", arguments: "{}" } }] })]);
  expect(calls).toEqual([{ id: "a", name: "look_at_machines", args: '{"about":"node3"}' }, { id: "b", name: "time_elsewhere", args: "{}" }]);
});
test("why it can't answer: loading, broken, or gone", async () => {
  const why = async (address: string) => { try { for await (const _ of createModel(address).think([], [], never)); } catch (error) { return (error as any).why; } };
  answers = () => Response.json({ error: { message: "Loading model", type: "unavailable_error", code: 503 } }, { status: 503 }); expect(await why(at)).toBe("waking"); expect(await createModel(at).up()).toBe("waking");
  // Switchboard, with no model behind it.
  answers = () => Response.json({ error: { message: "The model server can't be reached, or closed the connection (ConnectionRefused).", type: "unavailable_error", code: 503 } }, { status: 503 }); expect(await why(at)).toBe("nomodel"); expect(await createModel(at).up()).toBe("down");
  answers = () => new Response("no", { status: 500 }); expect(await why(at)).toBe("nomodel");
  answers = () => new Response('data: {"error":{"message":"out of memory"}}\n\n'); expect(await why(at)).toBe("nomodel"); expect(await why("http://127.0.0.1:1")).toBe("nomodel");
});
test("one that only thinks is no use, and says why", async () => {
  for (const only of [data({ reasoning_content: "Hmm, let me see." }), data({ content: "<think>Hmm, let me" }), data({ content: "<think>Hmm.</think>" })]) expect(think([only, "data: [DONE]\n\n"])).rejects.toMatchObject({ why: "nomodel", message: expect.stringContaining("thinking off") });
});
test("thinking is left out, wherever its marks are cut", () => {
  const text = "<think>First, the pan.\n</think>Warm the pan <b>first</b>. 3 < 4.";
  for (let size = 1; size < text.length; size++) { const unthink = createUnthink(); expect(text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!.map(unthink).join("")).toBe("Warm the pan <b>first</b>. 3 < 4."); }
});

const tone = (ms: number, rate = 24000) => Int16Array.from({ length: (ms * rate) / 1000 }, (_, i) => 9000 * Math.sin(i / 9));
test("speech is asked for by name, and loses the quiet around it", async () => {
  const quiet = new Int16Array(24000 * 0.3), sound = new Int16Array([...quiet, ...tone(500), ...quiet]); let asked: any;
  answers = async (request, path) => { asked = [path, await request.json()]; return new Response(wav(sound, 24000) as BodyInit); };
  const { rate, pcm } = await createVoice(at).speak("Hello.", never); expect(asked).toEqual(["/v1/audio/speech", { model: "speak", input: "Hello.", response_format: "wav", stream: true }]);
  expect(rate).toBe(24000); expect(pcm.length / 24).toBeWithin(500, 580);
  expect(trim({ rate: 24000, pcm: new Int16Array(100) }).pcm.length).toBeLessThanOrEqual(100);
});
test("a turn is sent as a file, for the model named transcribe", async () => {
  let got: any; answers = async (request) => { const form = await request.formData(); got = [form.get("model"), unwav(new Uint8Array(await (form.get("file") as Blob).arrayBuffer()))]; return Response.json({ text: " Hello. " }); };
  expect(await createVoice(at).listen(tone(100, 16000), never)).toBe("Hello."); expect(got[0]).toBe("transcribe"); expect(got[1]).toEqual({ rate: 16000, pcm: tone(100, 16000) });
  answers = () => new Response("Secret words, said aloud."); await expect(createVoice(at).listen(tone(100), never)).rejects.toThrow("isn't JSON");
  answers = () => new Response("no", { status: 500 }); expect(createVoice(at).listen(tone(100), never)).rejects.toThrow("voice said 500");
});
test("a WAV that was streamed, with no length in its header, is read to its end", () => {
  for (const length of [0, 0xffffffff]) { const bytes = wav(tone(100), 24000); new DataView(bytes.buffer).setUint32(40, length, true); expect(unwav(bytes).pcm.length).toBe(2400); }
  expect(() => unwav(new Uint8Array(100))).toThrow("not a WAV file");
});

test("a copy of the speaker is an echo, another voice isn't, and neither is anything at first", () => {
  const syllables = (seed: number) => (slice: number) => 0.005 + Math.max(0, Math.sin(slice / (9 + seed)) + Math.sin(slice / (23 - seed * 2) + seed)) * 0.1;
  const run = (heard: (slice: number) => number, played: (slice: number) => number) => { const echo = createEcho(), out: number[] = []; for (let n = 0; n < 400; n += 4) out.push(echo.frame(Float32Array.from([0, 1, 2, 3], (i) => heard(n + i)), Float32Array.from([0, 1, 2, 3], (i) => played(n + i)))); return out; };
  const own = syllables(0), late = (slice: number) => 0.2 * own(slice - 14), echoed = run(late, own);
  expect(Math.max(...echoed.slice(0, 14))).toBe(0); expect(Math.min(...echoed.slice(50))).toBeGreaterThan(SAME);
  expect(Math.max(...run(syllables(4), own).slice(50))).toBeLessThan(SAME); expect(Math.max(...run(own, () => 0))).toBe(0);
});
test("two real voices at once are no echo, however long they go on, and a real echo is soon one", () => {
  const slices = (name: string) => { const { pcm } = unwav(readFileSync(`${import.meta.dir}/clips/${name}.wav`)); return Array.from({ length: pcm.length >> 7 }, (_, i) => Math.hypot(...pcm.subarray(i * 128, i * 128 + 128)) / Math.sqrt(128) / 32768); };
  const jarvis = [...slices("answer"), ...Array(30).fill(0)], own = (slice: number) => jarvis[slice % jarvis.length];
  // How far the frames that look alike ever get ahead of those that don't: 32 of them, a second, is what turns.js asks for.
  const ahead = (heard: (slice: number) => number) => { const echo = createEcho(); let most = 0, now = 0; for (let n = 0; n < 125 * 40; n += 4) { const mic = [0, 1, 2, 3].map((i) => heard(n + i)), alike = echo.frame(Float32Array.from(mic), Float32Array.from([0, 1, 2, 3], (i) => own(n + i))); if (Math.max(...mic) > 0.02) most = Math.max(most, (now = Math.max(0, now + (alike >= SAME ? 1 : -1)))); } return most; };
  for (const name of ["news", "long", "tv-letter", "tv-rain", "time"]) { const theirs = [...slices(name), ...Array(44).fill(0.002)]; for (const from of [0, 211]) expect([name, ahead((slice) => theirs[(slice + from) % theirs.length]) < 20]).toEqual([name, true]); }
  const news = slices("news"); for (const [loud, others] of [[0.6, 0], [0.2, 0], [0.4, 0.3]]) expect(ahead((slice) => Math.hypot(slice < 11 ? 0 : loud * own(slice - 11), others * news[slice % news.length], 0.002))).toBeGreaterThan(100);
});

test("raw tool-call markup in streamed text never leaks as speech and is recovered as calls", async () => {
  const xml = "<tool_call>\n<function=look_at_machines>\n<parameter=about>apps</parameter>\n</function>\n</tool_call>";
  const json = '<tool_call>{"name":"time_elsewhere","arguments":{"zone":"Asia/Tokyo"}}</tool_call>';
  const bare = "<function=look_at_machines></function>";

  for (const [sample, expected] of [
    [xml, { name: "look_at_machines", args: '{"about":"apps"}', raw: true }],
    [json, { name: "time_elsewhere", args: '{"zone":"Asia/Tokyo"}', raw: true }],
    [bare, { name: "look_at_machines", args: "{}", raw: true }],
  ] as const) {
    const u = createUntool();
    let out = "";
    for (let i = 0; i < sample.length; i += 3) out += u.push(sample.slice(i, i + 3));
    const end = u.end();
    expect(out + end.text).toBe("");
    expect(end.sawCall).toBe(true);
    expect(end.calls).toEqual([{ id: "", ...expected }]);
  }

  // Malformed/unclosed tool call never leaks text and signals sawCall
  const bad = createUntool();
  expect(bad.push("Sure. <tool_call><function=broken")).toBe("Sure. ");
  const badEnd = bad.end();
  expect(badEnd.text).toBe("");
  expect(badEnd.calls).toEqual([]);
  expect(badEnd.sawCall).toBe(true);

  // Normal angle brackets pass through untouched
  const normal = createUntool();
  const prose = normal.push("Two < five and x <") + normal.end().text;
  expect(prose).toBe("Two < five and x <");

  // End-to-end SSE stream through createModel()
  const chunks = ["<tool_", "call><function=look_at_machines><parameter=about>", "backups</parameter></function></tool_call>"];
  const srv = Bun.serve({
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/v1/models") return Response.json({ data: [{ id: "qwen" }] });
      return new Response(chunks.map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join("") + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
    },
  });
  try {
    const got: Delta[] = [];
    for await (const d of createModel(`http://127.0.0.1:${srv.port}`).think([{ role: "user", content: "Are backups okay?" }], [], never)) got.push(d);
    expect(got).toEqual([{ call: { id: "", name: "look_at_machines", args: '{"about":"backups"}', raw: true } }]);
  } finally { srv.stop(true); }
});
