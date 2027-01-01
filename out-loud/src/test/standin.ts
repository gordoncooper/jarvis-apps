// Stands in for the model, the voice and cluster-read, with the delays real ones have. It knows the recordings in
// clips/ by their sound, so a word clipped off the front of a turn goes missing here too.
import { readdirSync, readFileSync } from "node:fs";
import { unwav, wav } from "../src/server/sound.ts";

const CLIPS = `${import.meta.dir}/clips`;
const texts: Record<string, string> = Object.fromEntries(Object.entries<[string, string]>(JSON.parse(readFileSync(`${CLIPS}/said.json`, "utf8"))).map(([name, [, text]]) => [name, text]));

// ---- knowing a recording again: loudness in eight bands, 20 ms at a time

const HOP = 320, BANDS = [[1, 3], [3, 5], [5, 8], [8, 12], [12, 18], [18, 27], [27, 40], [40, 64]];
const cos = Array.from({ length: 64 }, (_, k) => Float32Array.from({ length: 256 }, (_, n) => Math.cos((2 * Math.PI * k * n) / 256) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / 256))));
const sin = Array.from({ length: 64 }, (_, k) => Float32Array.from({ length: 256 }, (_, n) => Math.sin((2 * Math.PI * k * n) / 256) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / 256))));
function features(pcm: Int16Array): Float32Array[] {
  const out: Float32Array[] = [];
  for (let at = 0; at + 256 <= pcm.length; at += HOP) {
    const power = new Float32Array(64), row = new Float32Array(8);
    for (let k = 1; k < 64; k++) { let re = 0, im = 0; for (let n = 0; n < 256; n++) { const x = pcm[at + n] / 32768; re += x * cos[k][n]; im += x * sin[k][n]; } power[k] = re * re + im * im; }
    BANDS.forEach(([from, to], b) => { let sum = 0; for (let k = from; k < to; k++) sum += power[k]; row[b] = Math.log(sum + 0.02); });
    out.push(row);
  }
  return out;
}
const all = readdirSync(CLIPS).filter((file) => file.endsWith(".wav") && texts[file.slice(0, -4)]).map((file) => ({ name: file.slice(0, -4), text: texts[file.slice(0, -4)], rows: features(unwav(readFileSync(`${CLIPS}/${file}`)).pcm) }));

let known = all;                  // or only those a test uses, which is quicker
const bare = (text: string) => text.toLowerCase().match(/[a-z']+/g) ?? [], THEIRS = new Set(["news", "tv-rain", "tv-letter", "tv-football", "shoes", "sister"].flatMap((name) => bare(texts[name])));       // said to nobody, or to somebody else

function alike(a: Float32Array[], from: number, b: Float32Array[], start: number, count: number): number {
  let both = 0, one = 0, other = 0;
  for (let band = 0; band < 8; band++) {
    let ma = 0, mb = 0;
    for (let i = 0; i < count; i++) { ma += a[from + i][band] / count; mb += b[start + i][band] / count; }
    for (let i = 0; i < count; i++) { const x = a[from + i][band] - ma, y = b[start + i][band] - mb; both += x * y; one += x * x; other += y * y; }
  }
  // Quiet is like quiet: what's loud in the recording has to be loud here.
  let loud = 0, matched = 0;
  for (let i = 0; i < count; i++) if (isLoud(b[start + i])) { loud++; if (isLoud(a[from + i])) matched++; }
  return loud < 6 || matched < loud * 0.7 ? 0 : both / Math.sqrt(one * other + 1e-9);
}
const isLoud = (row: Float32Array) => row.reduce((a, b) => a + b, 0) > -22;
export function recognise(pcm: Int16Array): string {
  const rows = features(pcm), found: { at: number; text: string }[] = [];
  const free = new Uint8Array(rows.length).fill(1);
  for (;;) {
    let best = { score: 0, at: 0, from: 0, count: 0, clip: known[0] };
    for (const clip of known) for (let at = -20; at < rows.length - 8; at++) {
      const start = Math.max(0, -at), from = Math.max(0, at), count = Math.min(clip.rows.length - start, rows.length - from);
      if (count < Math.min(14, clip.rows.length * 0.8) || free.subarray(from, from + count).includes(0)) continue;
      const score = alike(rows, from, clip.rows, start, count) * Math.min(1, 0.75 + count / 200);
      if (score > best.score) best = { score, at: from, from: start, count, clip };
    }
    if (best.score < (best.count < 40 ? 0.78 : 0.62)) break;
    const { clip, at, from, count } = best, words = clip.text.split(" "), whole = clip.text.length;
    let letters = 0;
    const kept = words.filter((word) => { const begins = letters / whole, ends = (letters + word.length) / whole; letters += word.length + 1; return begins * clip.rows.length >= from - 5 && ends * clip.rows.length <= from + count + 5; });
    if (kept.length) found.push({ at, text: kept.join(" ") });
    free.fill(0, at, at + count);
  }
  return found.sort((a, b) => a.at - b.at).map((each) => each.text).join(" ");
}

// ---- the three servers in one

export interface Paces {
  hear: number;                 // ms to write a turn down
  first: number;                // ms to the model's first word
  words: number;                // words a second after that
  speak: number;                // seconds of work per second of speech
  stream: number;               // seconds to its first sound, if it sends speech while it makes it; 0: all of a piece at once
  breaks: number;               // so many of the next pieces break off in the middle of a word
  how: string;                  // "error" (it says so behind the sound) or "end" (it just stops)
  mute: string[];               // voices that make no sound
  voices: string[];             // what it lists, as "<model> <voice>"
  off: string[];                // "model", "waking", "voice", "hear", "speak", "stall", "part" (it never says that only part was for it), "cluster"
}
// Parakeet on a card, a 35B model on another, and Kokoro on a CPU (LocalAI's was timed at half a second per second).
export const PACES: Paces = { hear: 120, first: 220, words: 45, speak: 0.45, stream: 0, breaks: 0, how: "error", mute: [], voices: [], off: [] };

const speech = unwav(readFileSync(`${CLIPS}/answer.wav`)).pcm;
// Where a word begins after a pause in it, so that no two pieces need to sound the same.
const WORDS = [0, 55_760, 84_400, 109_040, 143_920];
// The middle of a word, near there.
const loudAt = (pcm: Int16Array, near: number) => { let at = Math.floor(near); while (Math.abs(pcm[at]) < 4000) at++; return at + 1; };
export function standin(paces: Paces = structuredClone(PACES), port = 0) {
  const log: { what: string; at: number; [more: string]: unknown }[] = [], note = (what: string, more = {}) => { log.push({ what, at: performance.now(), ...more }); };
  const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => { const timer = setTimeout(resolve, ms); signal.addEventListener("abort", () => { clearTimeout(timer); reject(new Error("gone")); }); });
  let answers: (string | { tool: string; args: object })[] = [];
  const reply = (said: string): string | { tool: string; args: object } => {
    if (answers.length) return answers.shift()!;
    // However it was cut, it's nothing but words of theirs.
    const parts = said.replace(/^\[.*?\] /, "").split(/(?<=[.?!])\s+/), theirs = parts.filter((part) => bare(part).every((word) => THEIRS.has(word)));
    if (theirs.length === parts.length) return "[pass]";
    if (theirs.length && !paces.off.includes("part")) { const answer = reply(`${said.match(/^\[.*?\] /)?.[0] ?? ""}${parts.filter((part) => !theirs.includes(part)).join(" ")}`); return typeof answer === "string" ? `[part] ${answer}` : answer; }
    if (/machine/i.test(said)) return { tool: "look_at_machines", args: {} };
    if (/time is it/i.test(said)) return `It's ${said.match(/^\[(\d+:\d\d)/)?.[1] ?? "late"}.`;
    if (/egg/i.test(said)) return "About six minutes, from when the water's properly boiling. Then put it straight into cold water, or it keeps cooking.";
    if (/lights/i.test(said)) return "I can't see the lights from here, only the machines.";
    if (/leaves off\?/i.test(said)) return "Yes, take the yellow ones off, and water them in the morning instead.";
    if (/fish/i.test(said)) return "About twelve minutes, for fish.";
    if (/chicken\?/i.test(said)) return "An hour and a half, for a big one. Then let it rest for ten minutes before you cut it, or the juice runs out.";
    if (/butter/i.test(said)) return "About a hundred and ten grams.";
    if (/cold recipe/i.test(said)) return "Try a gazpacho. It takes ten minutes, and nothing gets hot.";
    if (/friends/i.test(said)) return "I'd roast a big tray of vegetables with chickpeas, and do a chicken beside it. Everything goes in at once, so you're free until it's done.";
    return "Right you are. I don't know much more about that one, but ask me something else and I'll try.";
  };
  const server = Bun.serve({
    port, idleTimeout: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url), { signal } = request, off = (what: string) => paces.off.includes(what);
      if (pathname === "/pace") { Object.assign(paces, PACES, { off: [] }, await request.json()); return new Response("ok"); }
      if (pathname === "/knows") { const names = (await request.json()) as string[]; known = all.filter(({ name }) => names.includes(name)); return new Response("ok"); }
      // Those recordings are heard as other words: some that nobody has recorded yet.
      if (pathname === "/hears") { const other = (await request.json()) as Record<string, string>; known = known.map((clip) => ({ ...clip, text: other[clip.name] ?? clip.text })); return new Response("ok"); }
      if (pathname === "/say") { answers = (await request.json()) as typeof answers; return new Response("ok"); }
      if (pathname === "/log") return Response.json(log.splice(0));
      if (pathname === "/health") return off("waking") ? new Response("loading", { status: 503 }) : new Response("ok");
      if (pathname === "/v1/models") return off(request.headers.get("host")!.startsWith("model") ? "model" : "voice") || (off("model") && off("voice")) ? new Response("gone", { status: 502 }) : Response.json({ data: [{ id: "stand-in" }] });
      try {
        if (pathname === "/v1/audio/transcriptions") {
          if (off("voice") || off("hear")) return new Response("no", { status: 500 });
          const file = (await request.formData()).get("file") as Blob, { pcm } = unwav(new Uint8Array(await file.arrayBuffer()));
          const began = performance.now(), text = recognise(pcm), worked = performance.now() - began;
          note("hear", { text, ms: Math.round(pcm.length / 16) });
          await sleep(Math.max(0, paces.hear - worked), signal);
          return Response.json({ text });
        }
        if (pathname === "/v1/audio/speech" || pathname === "/whole") {
          if (off("voice") || off("speak")) return new Response("no", { status: 500 });
          const { input, model, voice, params } = (await request.json()) as { input: string; model: string; voice?: string; params?: { max_new_tokens?: string } }, seconds = Math.max(0.4, input.length / 15);
          if (pathname !== "/whole") note("speak", { text: input, model, voice, limit: Number(params?.max_new_tokens) / 12.5 });
          if (off("stall")) await sleep(1e9, signal);
          // Speech of about the right length, after the quiet a real voice begins with, and with its sound dying away.
          const quiet = 0.25 * 16000, pcm = new Int16Array(quiet + seconds * 16000), from = WORDS[Number(Bun.hash(input)) % WORDS.length];
          for (let i = quiet; i < pcm.length; i++) pcm[i] = speech[(from + i - quiet) % speech.length] * Math.min(1, (pcm.length - i) / 800);
          const breaks = paces.breaks > 0 && paces.breaks--, whole = !breaks && !paces.mute.includes(voice ?? "");
          if (pathname === "/whole") return new Response(wav(pcm, 16000) as BodyInit);
          if (!paces.stream && whole) { await sleep(seconds * paces.speak * 1000, signal); return new Response(wav(pcm, 16000) as BodyInit, { headers: { "content-type": "audio/wav" } }); }
          const bytes = wav(pcm, 16000), until = whole ? bytes.length : breaks ? 44 + 2 * loudAt(pcm, pcm.length / 2) : 44;
          bytes.fill(255, 4, 8); bytes.fill(255, 40, 44);
          return new Response(new ReadableStream({
            // Twice as much each time, as real ones do, up to two thirds of a second.
            async start(out) {
              try {
                out.enqueue(bytes.slice(0, 44)); await sleep(paces.stream * 1000, signal);
                for (let at = 44, long = 0.08; at < until; long = Math.min(0.64, long * 2)) { const to = Math.min(until, at + long * 32000); await sleep((to - at) / 32 * paces.speak, signal); out.enqueue(bytes.slice(at, to)); at = to; }
                if (!whole && paces.how === "error") out.enqueue(new TextEncoder().encode('{"error":{"message":"the engine is gone"}}'));
                out.close();
              } catch { try { out.close(); } catch { /* they had gone */ } }
            },
          }), { headers: { "content-type": "audio/wav" } });
        }
        if (pathname === "/v1/audio/voices" && paces.voices.length) {
          const list = Map.groupBy(paces.voices.map((each) => each.split(" ")), ([model]) => model);
          return Response.json({ data: [...list].map(([model, voices]) => ({ model, voices: voices.map(([, name]) => ({ name })) })) });
        }
        if (pathname === "/v1/chat/completions") {
          if (off("model")) return new Response("no", { status: 502 });
          if (off("waking")) return Response.json({ error: { message: "Loading model" } }, { status: 503 });
          const { messages, tools } = (await request.json()) as { messages: { role: string; content: string }[]; tools?: unknown[] };
          const last = messages.at(-1)!, id = log.length;
          note("think", { id, messages, tools: tools?.map((tool: any) => tool.function.name) ?? [], letters: JSON.stringify({ messages, tools }).length });
          const answer = last.role === "tool" ? (/keeps crashing/.test(last.content) ? "Four of five are up. One app keeps crashing." : "All five machines are up, and nothing's failing. The busiest is node3, at 61%, mostly from last night's backups.") : reply(last.content);
          const encoder = new TextEncoder(), event = (delta: object) => encoder.encode(`data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\n`);
          return new Response(new ReadableStream({
            async start(out) {
              signal.addEventListener("abort", () => note("dropped", { id }));
              try {
                await sleep(paces.first, signal);
                if (typeof answer !== "string") out.enqueue(event({ tool_calls: [{ index: 0, id: "call1", function: { name: answer.tool, arguments: JSON.stringify(answer.args) } }] }));
                else for (const word of answer.match(/\S+\s*/g)!) { out.enqueue(event({ content: word })); await sleep(1000 / paces.words, signal); }
                out.enqueue(encoder.encode("data: [DONE]\n\n")); out.close(); note("thought", { id });
              } catch { try { out.close(); } catch { /* they had gone */ } }
            },
          }), { headers: { "content-type": "text/event-stream" } });
        }
        if (pathname === "/cluster" || pathname === "/stats") return off("cluster") ? new Response("no", { status: 503 }) : Response.json(CLUSTER[pathname.slice(1) as "cluster" | "stats"]);
      } catch { return new Response(null, { status: 499 }); }
      return new Response("no such place", { status: 404 });
    },
  });
  return { server, paces, log, says: (...list: typeof answers) => { answers = list; } };
}

// ---- a made-up home of five machines

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const pod = (namespace: string, name: string, node: string, more: { labels?: Record<string, string>; ready?: boolean; waiting?: string; restarts?: number } = {}) => ({
  kind: "Pod", metadata: { namespace, name, labels: more.labels, creationTimestamp: ago(600) }, spec: { nodeName: node },
  status: { phase: "Running", startTime: ago(600), conditions: [{ type: "Ready", status: more.ready === false ? "False" : "True" }], containerStatuses: [{ restartCount: more.restarts ?? 0, state: more.waiting ? { waiting: { reason: more.waiting } } : { running: {} } }] },
});
const card = (node: string, product: string, memory: string) => ({ kind: "ResourceSlice", spec: { nodeName: node, devices: [{ name: "gpu-0", attributes: { type: { string: "gpu" }, productName: { string: product } }, capacity: { memory: { value: memory } } }] } });
const node = (ip: string, cpu: number, memory: number, disk: number, ready = true) => ({ ip, ready, cores: 8, memBytes: 32e9, cpuUsageNanoCores: cpu * 8e7, memWorkingSetBytes: memory * 32e7, fsUsedBytes: disk * 1e10, fsCapacityBytes: 1e12 });
export const CLUSTER = {
  cluster: { items: [
    pod("app-notes", "notes-7c9f8d6b5-x2k4p", "node1"), pod("app-model", "model-0", "node2"), pod("kube-system", "coredns-5d78c9869d-abcde", "node1", { labels: { "k8s-app": "coredns" } }), pod("platform-backups", "restic-29712345-q8z7w", "node3", { labels: { app: "backups" } }),
    card("node2", "RTX 4070", "12Gi"), card("node4", "RTX 3060", "12288Mi"), { kind: "ResourceClaim", metadata: { namespace: "app-model", name: "model-0-gpu" }, status: { allocation: { devices: { results: [{ pool: "node2", device: "gpu-0" }] } } } },
    { kind: "App", metadata: { name: "notes" } }, { kind: "App", metadata: { name: "model" } }, { kind: "Kustomization", metadata: { name: "features" }, spec: {}, status: { conditions: [{ type: "Ready", status: "True" }] } },
  ] as object[] },
  stats: { nodes: { node1: node("10.0.0.1", 12, 41, 22), node2: node("10.0.0.2", 18, 63, 35), node3: node("10.0.0.3", 61, 38, 48), node4: node("10.0.0.4", 4, 17, 12), node5: node("10.0.0.5", 7, 29, 19) }, pods: { "app-notes/notes-7c9f8d6b5-x2k4p": { cpuUsageNanoCores: 2e7, memWorkingSetBytes: 9e7 }, "app-model/model-0": { cpuUsageNanoCores: 11e8, memWorkingSetBytes: 9.4e9 }, "platform-backups/restic-29712345-q8z7w": { cpuUsageNanoCores: 39e8, memWorkingSetBytes: 8e8 } } },
};

if (import.meta.main) { const { server } = standin(undefined, Number(process.env.PORT ?? 9000)); console.log(`stand-in on ${server.port}`); }
