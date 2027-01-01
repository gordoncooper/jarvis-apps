// Jarvis out loud: serves the page, and holds one conversation per open page over a WebSocket.
import { LINES } from "./page/lines.js";
import { createAloud } from "./server/aloud.ts";
import { createCluster } from "./server/cluster.ts";
import { createConversation } from "./server/conversation.ts";
import { createHouse } from "./server/house.ts";
import type { Me } from "./server/itself.ts";
import { createModel } from "./server/model.ts";
import { say } from "./server/say.ts";
import { gather, type Sound, wav } from "./server/sound.ts";
import { createTools } from "./server/tools.ts";
import { createVoice } from "./server/voice.ts";

// Where a need is, as host:port; one the env doesn't provide is a name in .invalid, or empty.
const need = (name: string) => { const at = process.env[name]; return at && !/\.invalid(:|$)/.test(at) ? `http://${at}` : null; };
const at = { model: need("MODEL"), voice: need("VOICE"), cluster: need("CLUSTER"), knowledge: need("KNOWLEDGE") };
const voice = at.voice ? createVoice(at.voice) : null, model = at.model ? createModel(at.model) : null;
const house = at.knowledge ? createHouse(at.knowledge) : null;
const aloud = createAloud();
// What it can tell of itself beyond what the cluster shows: which of its needs don't answer, and the model it was given.
const me: Me = { namespace: process.env.NAMESPACE ?? "", out: () => [...(["model", "voice"] as const).filter((need) => /waking|down/.test(needs[need])), ...(house?.away ? ["knowledge" as const] : [])], model: () => model?.name ?? "" };
const tools = createTools({ cluster: at.cluster ? createCluster(at.cluster, me) : null });

// ---- the page

const PAGE = `${import.meta.dir}/page`;
const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", svg: "image/svg+xml", png: "image/png", mp3: "audio/mpeg", woff2: "font/woff2", bin: "application/octet-stream", webmanifest: "application/manifest+json" };
const files = new Map<string, { headers: Record<string, string>; body: Uint8Array; small: Uint8Array | null }>();
const paths = ["../icon.svg", ...new Bun.Glob("**/*").scanSync(PAGE)].sort(), bytes = (path: string) => Bun.file(`${PAGE}/${path}`).bytes();
// The page knows which one it is, so one that stays open for months can tell when there's a newer.
let version = 0n; for (const path of paths) version = Bun.hash(await bytes(path), version) as bigint;
const edition = version.toString(36);
for (const path of paths) {
  const body = path === "index.html" ? new TextEncoder().encode((await Bun.file(`${PAGE}/${path}`).text()).replace('data-edition=""', `data-edition="${edition}"`)) : await bytes(path), kind = path.split(".").at(-1)!;
  files.set(`/${path === "index.html" ? "" : path.replace("../", "")}`, {
    body, small: /^(html|js|css|json|svg|bin)$/.test(kind) ? Bun.gzipSync(body, { level: 9 }) : null,
    headers: { "content-type": TYPES[kind] ?? "application/octet-stream", etag: `"${Bun.hash(body).toString(36)}"`, "cache-control": "no-cache" },
  });
}
// The browser is told to hold the page to what the README says: nothing it loads or sends leaves this server.
const RULES = {
  "content-security-policy": "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  "permissions-policy": "microphone=(self), screen-wake-lock=(self), camera=(), geolocation=()", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
};
function page(request: Request, path: string): Response {
  const file = files.get(path);
  if (!file) return new Response("Not found", { status: 404 });
  if (request.headers.get("if-none-match") === file.headers.etag) return new Response(null, { status: 304, headers: { ...file.headers, ...RULES } });
  const small = file.small && /\bgzip\b/.test(request.headers.get("accept-encoding") ?? "");
  return new Response((small ? file.small : file.body) as BodyInit, { headers: { ...file.headers, ...RULES, vary: "accept-encoding", ...(small ? { "content-encoding": "gzip" } : {}) } });
}

// One of its fixed lines in one of the voices, for a page to keep.
async function line(request: Request, query: URLSearchParams): Promise<Response> {
  const text = query.get("say") ?? "";
  if (!voice || !Object.values(LINES).includes(text)) return new Response("Not one of its lines", { status: 404 });
  // Whoever is waiting for an answer goes first.
  if (voice.busy) return new Response("Busy", { status: 503 });
  try {
    const { rate, pcm } = await gather(voice.speak(say(text), { voice: query.get("voice") ?? "", signal: request.signal, strictly: true }));
    return new Response(wav(pcm, rate) as BodyInit, { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
  } catch { return new Response("Not a sound", { status: 502 }); }
}

// ---- is everything it needs there?

type State = "ok" | "waking" | "down" | "none";
const needs: Record<"model" | "voice", State> & { cluster: boolean; knowledge: boolean } = { model: model ? "ok" : "none", voice: voice ? "ok" : "none", cluster: Boolean(at.cluster), knowledge: Boolean(at.knowledge) };
const misses = { model: 0, voice: 0 };
const check = async () => {
  const [m, v] = await Promise.all([model?.up(), voice?.up(), voice?.list(), house?.meet()]);
  const now = { model: m ?? "none", voice: !voice ? "none" : v ? "ok" : "down" } as Record<"model" | "voice", State>;
  // A busy server can miss one question; two in a row is trouble.
  for (const key of ["model", "voice"] as const) if (now[key] !== "down" || needs[key] === "down" || ++misses[key] > 1) { needs[key] = now[key]; misses[key] = 0; }
};

const state = () => ({ t: "needs", needs, edition, voices: voice?.speakers ?? [], library: house?.title ?? "" });

// ---- conversations

interface Socket { talk: ReturnType<typeof createConversation> | null; heard: number }
const open = new Set<Bun.ServerWebSocket<Socket>>(), GONE = 35_000;
const server = Bun.serve<Socket>({
  port: Number(process.env.PORT ?? 8080),
  async fetch(request, server) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === "/healthz") return new Response("ok\n");
    if (pathname === "/talk") {
      // Another site open in the same browser may not talk to it.
      const origin = request.headers.get("origin");
      if (origin && origin.replace(/^https?:\/\//, "") !== request.headers.get("host")) return new Response("Not from there", { status: 403 });
      return server.upgrade(request, { data: { talk: null, heard: performance.now() } }) ? (undefined as unknown as Response) : new Response("A WebSocket goes here", { status: 426 });
    }
    // Nobody waits for it, so a slow voice gets its time.
    if (pathname === "/line" && request.method === "GET") { server.timeout(request, 120); return line(request, searchParams); }
    return request.method === "GET" || request.method === "HEAD" ? page(request, pathname) : new Response(null, { status: 405 });
  },
  websocket: {
    // What's sent to a page counts as life on its line, so a page that's gone is told by the pings it doesn't answer.
    idleTimeout: 0, sendPings: false, maxPayloadLength: 1 << 20, perMessageDeflate: false,
    async open(socket) {
      const send = (message: Record<string, unknown>, sound?: Sound | null) => {
        socket.sendText(JSON.stringify(sound ? { ...message, rate: sound.rate } : message));
        if (sound) socket.sendBinary(new Uint8Array(sound.pcm.buffer, sound.pcm.byteOffset, sound.pcm.byteLength));
      };
      open.add(socket);
      socket.data.talk = createConversation({ voice, model, tools, house, send, aloud });
      socket.subscribe("needs");
      await check();
      if (socket.readyState === WebSocket.OPEN) send(state());
    },
    pong(socket) { socket.data.heard = performance.now(); },
    message(socket, message) {
      socket.data.heard = performance.now();
      if (typeof message !== "string") return socket.data.talk?.sound(new Int16Array(message.buffer.slice(message.byteOffset, message.byteOffset + (message.byteLength & ~1))));
      try { socket.data.talk?.message(JSON.parse(message)); } catch (error) { console.error("bad message:", (error as Error).name); }
    },
    close(socket) { open.delete(socket); socket.data.talk?.close(); },
  },
});
// While someone is there, notice what comes and goes. It also tells the page that this server is still here.
setInterval(async () => {
  for (const socket of open) if (performance.now() - socket.data.heard > GONE) { open.delete(socket); socket.terminate(); } else socket.ping();
  if (!server.subscriberCount("needs")) return;
  await check(); server.publish("needs", JSON.stringify(state()));
}, 10_000);
process.on("SIGTERM", () => { void server.stop(true); process.exit(0); });
console.log(`listening on ${server.port}: model ${at.model ?? "none"}, voice ${at.voice ?? "none"}, cluster ${at.cluster ?? "none"}, knowledge ${at.knowledge ?? "none"}`);
