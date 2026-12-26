// Puts every kind of question the town asks to a real llama-server, to see that it takes them. A
// model of random numbers will do (test/tiny-model.py): the answers mean nothing, but each has to
// come back whole and in the shape asked for, and hanging up has to free the server.
//
//   cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DLLAMA_BUILD_TESTS=OFF \
//     -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_OPENSSL=OFF <llama.cpp>
//   ninja -C build llama-server
//   build/bin/llama-server -m tiny.gguf --port 9090 -c 8192 -np 1 --jinja &
//   bun test/llama.ts http://127.0.0.1:9090

import { Model } from "../src/server/model.ts";
import type { MatterKind } from "../src/town/talks.ts";
import { askFor, listsFor, visitorAsk, type Ask } from "../src/town/think.ts";
import { Town } from "../src/town/town.ts";
import { live } from "./live.ts";

const model = new Model(process.argv[2] ?? "http://127.0.0.1:9090");
const never = new AbortController().signal;

const { town } = live(Town.begin(6), 3.4, null);
const asks: [string, Ask][] = [["visitor", visitorAsk(town, "wilmot", "Good morning. What's the news?")]];
const secret = Object.values(town.s.facts).find((f) => f.past === "oil")!;
for (const kind of ["small", "news", "secret", "truth", "quarrel", "apologise", "confront", "favour", "invite", "give", "confess", "propose", "part", "dun", "repay"] as MatterKind[]) {
  const m = { kind, a: "ewart", b: "wilmot", score: 1, fact: secret.id, coins: 12, about: "a bucket", thing: "a tin of biscuits", place: "tavern" as const, at: town.t + 300 };
  asks.push([`talk: ${kind}`, askFor(town, { id: 1, kind: "talk", who: ["ewart", "wilmot"], asked: 0, due: 0, about: { matter: m, lists: listsFor(town, m) } })]);
}
// The rest as they come up in two days.
const seen = new Set<string>();
live(town, 2, "good", (t) => { for (const th of t.s.thoughts) if (th.kind !== "talk" && !seen.has(th.kind)) { seen.add(th.kind); asks.push([th.kind, askFor(t, th)]); } });

let bad = 0;
for (const [what, ask] of asks) {
  const began = performance.now();
  const got = await model.ask(ask, never).catch((error: unknown) => String(error));
  const need = (ask.schema as { required: string[] }).required;
  const ok = typeof got === "object" && got !== null && need.every((key) => key in got);
  if (!ok) bad++;
  console.log(`${ok ? "ok " : "NO "} ${what.padEnd(16)} ${((performance.now() - began) / 1000).toFixed(1)} s${ok ? "" : `  ${JSON.stringify(got)}`}`);
}

const long = asks.find(([what]) => what === "talk: truth")![1];
for (const after of [200, 700, 1500]) {
  const stop = new AbortController();
  const cut = model.ask(long, stop.signal).catch(() => undefined);
  await Bun.sleep(after);
  stop.abort();
  await cut;
  const began = performance.now();
  await model.ask({ ...long, tokens: 1 }, never).catch(() => undefined);
  console.log(`    hung up after ${after} ms: the next one was done in ${((performance.now() - began) / 1000).toFixed(2)} s`);
}
console.log(`${asks.length - bad} of ${asks.length} answers came back whole, from ${model.name()}`);
if (bad) process.exit(1);
