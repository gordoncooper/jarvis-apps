// server.ts as it runs in the pod: what it serves, and who it talks to.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { unwav } from "../src/server/sound.ts";
import { createLibrary } from "./library.ts";
import { standin } from "./standin.ts";

const freePort = () => { const it = Bun.serve({ port: 0, fetch: () => new Response() }), { port } = it; void it.stop(true); return port; };
const { server: behind, paces, log, says } = standin(), library = createLibrary().start(), PORT = freePort(), at = `http://127.0.0.1:${PORT}`;
const app = Bun.spawn([process.execPath, `${import.meta.dir}/../src/server.ts`], { env: { ...process.env, PORT: String(PORT), MODEL: `model.localhost:${behind.port}`, VOICE: `voice.localhost:${behind.port}`, CLUSTER: `127.0.0.1:${behind.port}`, KNOWLEDGE: new URL(library.at).host, NAMESPACE: "app-out-loud" }, stdout: "ignore" });
beforeAll(async () => { for (let i = 0; i < 100; i++) { try { if ((await fetch(`${at}/healthz`)).ok) return; } catch { await Bun.sleep(30); } } throw new Error("it never came up"); });
afterAll(() => { app.kill(); library.stop(); void behind.stop(true); });

test("every file the page asks for is there, small, and fetched again only when it changed", async () => {
  const page = await (await fetch(at)).text(), files = [...page.matchAll(/(?:src|href)="([^"#]+)"/g)].map((match) => match[1]);
  expect(files.length).toBeGreaterThan(4);
  for (const file of [...files, "vad.bin", "ear-worklet.js", "ear-worker.js", "sample.json", "sound/hello.mp3"]) {
    const answer = await fetch(`${at}/${file}`); expect([file, answer.status]).toEqual([file, 200]);
    expect((await fetch(`${at}/${file}`, { headers: { "if-none-match": answer.headers.get("etag")! } })).status).toBe(304);
  }
  expect((await fetch(`${at}/main.js`)).headers.get("content-type")).toStartWith("text/javascript");
  for (const path of ["/server.ts", "/../server.ts", "/%2e%2e/server.ts", "/server/say.ts", "/nothing"]) expect((await fetch(at + path)).status).toBe(404);
});
test("the browser is held to this server", async () => {
  const rules = (await fetch(at)).headers.get("content-security-policy")!;
  expect(rules).toContain("default-src 'none'"); expect(rules).not.toMatch(/https?:|\*|unsafe/);
});
test("another site can't open a conversation", async () => {
  const upgrade = { connection: "upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==" };
  expect((await fetch(`${at}/talk`, { headers: { ...upgrade, origin: "https://elsewhere.example" } })).status).toBe(403);
});
test("a page is told what's missing, and when it's back", async () => {
  const socket = new WebSocket(`ws://127.0.0.1:${PORT}/talk`), said: any[] = [];
  socket.onmessage = ({ data }) => said.push(JSON.parse(data));
  const next = async (n: number) => { for (let i = 0; i < 400 && said.length < n; i++) await Bun.sleep(40); return said[n - 1]?.needs; };
  expect(await next(1)).toEqual({ model: "ok", voice: "ok", cluster: true, knowledge: true }); expect(said[0].library).toBe("Almanac");
  // It's told which page the server has now, and knows which one it is.
  expect(said[0].edition).toMatch(/^\w{6,}$/); expect(await (await fetch(at)).text()).toContain(`data-edition="${said[0].edition}"`);
  paces.off = ["waking"]; expect(await next(2)).toMatchObject({ model: "waking" });
  // Which app it is, and who it thinks with, it has found out for itself, and can say without the model.
  socket.send(JSON.stringify({ t: "hello", tz: "UTC", quiet: true, voice: "" })); socket.send(JSON.stringify({ t: "say", id: 1, text: "Why can't you think?" })); for (let i = 0; i < 100 && !said.some(({ t }) => t === "end"); i++) await Bun.sleep(20); expect(said.filter(({ t }) => t === "piece").map(({ text }) => text).join(" ")).toBe("I think with queue, on node3. It looks well from here, and still it doesn't answer me."); said.splice(2);
  for (const t of ["pause", "resume", "commit", "drop", "stop", "cut", "say", "open"]) { socket.send(JSON.stringify({ t })); socket.send(JSON.stringify({ t, id: 1e400 })); } socket.send("null"); socket.send("[]");
  socket.send("not json"); socket.send(JSON.stringify({ t: "constructor" })); socket.send(new Uint8Array(3));
  paces.off = []; expect(await next(3)).toMatchObject({ model: "ok" });
  socket.close();
}, 30_000);
test("what it runs on goes with which of it doesn't answer just now", async () => {
  const open = async () => { const socket = new WebSocket(`ws://127.0.0.1:${PORT}/talk`), said: any[] = []; socket.onmessage = ({ data }) => { if (typeof data === "string") said.push(JSON.parse(data)); }; const until = async (t: string) => { for (let i = 0; i < 200 && !said.some((each) => each.t === t); i++) await Bun.sleep(20); return said.find((each) => each.t === t); }; return { socket, until }; };
  paces.off = ["voice"]; let it = await open(); while ((await it.until("needs")).needs.voice !== "down") { it.socket.close(); it = await open(); }
  log.length = 0; says({ tool: "look_at_machines", args: { about: "yourself" } }); it.socket.send(JSON.stringify({ t: "say", id: 1, text: "What are you running on?" })); await it.until("end"); paces.off = []; it.socket.close();
  expect((log.findLast(({ what }) => what === "think") as any).messages.at(-1).content).toContain("You hear and speak with larynx v1.2.0, running on node4. It isn't answering you right now.");
});
test("a page gets each fixed line in the voice it wants, and nothing else is spoken for it, or while someone waits", async () => {
  const line = (say: string, voice = "") => fetch(`${at}/line?${new URLSearchParams({ voice, say })}`), sound = async (answer: Response) => unwav(new Uint8Array(await answer.arrayBuffer()));
  Object.assign(paces, { speak: 0.05, stream: 0.02 }); const look = await line("Let me look."); expect(look.headers.get("content-type")).toBe("audio/wav"); expect(look.headers.get("date")).toBeTruthy(); expect((await sound(look)).pcm.length / 16000).toBeWithin(0.7, 1);
  expect((await line("Good evening.")).status).toBe(404); expect((await line("Let me look.", "speak-one gone")).status).toBe(502);
  // A slow one is waited for, past the ten seconds that a server gives a request on its own.
  Object.assign(paces, { speak: 9 }); const slow = line("Hello. I\u2019m listening."); await Bun.sleep(300); expect((await line("Let me look.")).status).toBe(503); expect((await sound(await slow)).pcm.length).toBeGreaterThan(16000); Object.assign(paces, { speak: 0.45, stream: 0 });
}, 30_000);
