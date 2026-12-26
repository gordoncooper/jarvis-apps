// What 100,000 pieces cost: bun scale.ts <folder for the archives> [pieces]
// The archives are fetched into it the first time (archives.ts). Any other .tar.gz there counts too.
// Each archive is added as a repository, as GitHub would give it. Someone searches the whole time, as they type; then the
// meaning is filled in by a stand-in with 1,024 numbers a piece, and they search on. Prints times and memory.
// RECALL_URL points it at a server that already runs, told to use the addresses this prints first (WAIT=1).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { archives } from "./archives.ts";
import { embeddings } from "./stand-ins.ts";
import { start } from "./stage.ts";

const [folder, want = "100000"] = process.argv.slice(2);
if (!folder) throw new Error("scale.ts <folder for the archives> [pieces]");
await archives(folder);
const found = readdirSync(folder).filter((f) => f.endsWith(".tar.gz")).sort((a, b) => statSync(join(folder, a)).size - statSync(join(folder, b)).size);
const github = Bun.serve({ port: Number(process.env.GITHUB_PORT || 0), hostname: "127.0.0.1", idleTimeout: 200, fetch: (req) => new Response(Bun.file(join(folder, new URL(req.url).pathname.split("/")[2] + ".tar.gz"))) });
const meaning = embeddings({ dims: 1024 });
meaning.up = false;
if (process.env.WAIT) { console.log(`RECALL_TEST_HOSTS=127.0.0.1:${github.port} RECALL_TEST_GITHUB=http://127.0.0.1:${github.port} RECALL_EMBEDDINGS=${meaning.host}`); for await (const _ of console) break; }
const recall = process.env.RECALL_URL
  ? { ask: async (path: string, body?: unknown) => (await fetch(process.env.RECALL_URL + path, body ? { method: "POST", body: JSON.stringify(body) } : {})).json() as any, child: null, data: "", stop: async () => {}, url: process.env.RECALL_URL }
  : await start({ RECALL_TEST_HOSTS: `127.0.0.1:${github.port}`, RECALL_TEST_GITHUB: `http://127.0.0.1:${github.port}`, RECALL_EMBEDDINGS: meaning.host });

const queries = ["how to restore a database from a backup", "connection timeout", "queryset filter", "symbolic integration of polynomials", "TypeError unsupported operand", "salt minion key", "sparse matrix multiplication performance", "deprecated since version", "render a template with context", "what does the retry option do", "numpy array dtype", "configuration file location", "the", "ansible playbook variables precedence", "legend position outside plot", "get_or_create", "time zone conversion", "e"];
/** Every search as it was typed: each a few letters longer than the last. */
async function search(rounds: number): Promise<{ words: number[]; all: number[]; took: number[] }> {
  const words: number[] = [], all: number[] = [], took: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const q = queries[i % queries.length], cut = q.slice(0, Math.max(1, Math.ceil(q.length * (0.4 + 0.2 * (i % 4)))));
    const from = performance.now(), res = await fetch(`${recall.url}/api/find?typing=1&q=${encodeURIComponent(cut)}`);
    let first = 0, text = "";
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) { first ||= performance.now() - from; text += new TextDecoder().decode(part); }
    words.push(first); all.push(performance.now() - from); took.push(JSON.parse(text.trim().split("\n").at(-1)!).ms);
  }
  return { words, all, took };
}
const at = (list: number[], p: number) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))]);
const said = (name: string, r: { words: number[]; all: number[] }) => console.log(`${name.padEnd(44)} first results ${at(r.words, 0.5)} ms, 95% within ${at(r.words, 0.95)}, slowest ${at(r.words, 1)}; complete ${at(r.all, 0.5)}, ${at(r.all, 0.95)}, ${at(r.all, 1)}`);
const memory = () => (recall.child ? Math.round(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${recall.child.pid}/status`, "utf8"))![1]) / 1024) : 0);

let from = performance.now(), state: any;
for (const f of found) {
  await recall.ask("/api/add", { address: `https://github.com/example/${f.slice(0, -7)}` });
  const busy = { words: [] as number[], all: [] as number[] };
  for (;;) {
    const r = await search(4); busy.words.push(...r.words); busy.all.push(...r.all);
    state = await recall.ask("/api/state");
    if (state.sources.every((s: any) => s.state === "ready" || s.state === "failed")) break;
    await Bun.sleep(100);
  }
  const s = state.sources.find((x: any) => x.key === `example/${f.slice(0, -7)}`);
  said(`${state.pieces.toLocaleString("en").padStart(8)} pieces, while reading ${f.slice(0, -7)}`, busy);
  if (s.problem || s.note) console.log(`         ${s.problem || s.note}`);
  if (state.pieces >= Number(want)) break;
}
const read = (performance.now() - from) / 1000;
console.log(`read ${state.docs.toLocaleString("en")} files, ${state.pieces.toLocaleString("en")} pieces in ${Math.round(read)} s; ${memory()} MB`);
said("words alone, at rest", await search(120));
meaning.up = true; from = performance.now();
const busy = { words: [] as number[], all: [] as number[] };
for (;;) { const r = await search(4); busy.words.push(...r.words); busy.all.push(...r.all); state = await recall.ask("/api/state"); if (!state.unlearned) break; await Bun.sleep(300); }
console.log(`learned in ${Math.round((performance.now() - from) / 1000)} s from a stand-in; ${memory()} MB`);
said("while learning", busy);
const rest = await search(200);
said("words and meaning, at rest", rest);
console.log(`of which finding itself ${at(rest.took, 0.5)} ms, 95% within ${at(rest.took, 0.95)}; ${memory()} MB`);
if (recall.data) console.log(`on disk ${Math.round(statSync(join(recall.data, "recall.db")).size / 1048576)} MB; data ${recall.data}`);
if (!process.env.KEEP) await recall.stop();
github.stop(true); meaning.stop();
process.exit(0);
