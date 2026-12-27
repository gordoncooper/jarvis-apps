// Thirty town days as the server lives them, records and hourly copy included, against a stand-in:
// how long it takes, what it costs, how big it gets, and whether it comes out the same twice.
//   bun --smol test/proof.ts [days] [seed]

import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Records } from "../src/server/store.ts";
import { PROMPT_LIMIT, askFor } from "../src/town/think.ts";
import { Town, type Out } from "../src/town/town.ts";
import { standIn } from "./stand-in.ts";

const days = Number(process.argv[2] ?? 30);
const seed = Number(process.argv[3] ?? 41);

function live(): { mark: string; seconds: number; cpu: number; bytes: number; state: number; longest: number; answer: number; asks: number; peak: number } {
  const dir = mkdtempSync(join(tmpdir(), "town-proof-"));
  const records = new Records(dir);
  const town = Town.begin(seed, true);
  const hash = new Bun.CryptoHasher("sha256");
  const from = performance.now();
  const cpu = process.cpuUsage();
  let [longest, answer, asks, peak] = [0, 0, 0, 0];
  const empty = (): Out => ({ facts: [], talks: [], papers: [], diaries: [], days: [] });
  while (town.t < days * 1440) {
    for (const th of town.s.thoughts) if (!town.answers.has(th.id)) {
      const ask = askFor(town, th);
      longest = Math.max(longest, ask.system.length + ask.user.length);
      answer = Math.max(answer, ask.tokens);
      asks++;
      town.answers.set(th.id, standIn(ask));
    }
    if (!town.tick()) throw new Error("the clock stuck");
    if (town.t % 60 === 0) { hash.update(JSON.stringify(town.out)); records.save(town.out, town.s); town.out = empty(); }
    if (town.t % 1440 === 0) { records.copy(town.t); peak = Math.max(peak, process.memoryUsage().rss); }
  }
  const spent = process.cpuUsage(cpu);
  const it = { mark: hash.digest("hex").slice(0, 16), seconds: (performance.now() - from) / 1000, cpu: (spent.user + spent.system) / 1e6, bytes: statSync(join(dir, "town.db")).size, state: JSON.stringify(town.s).length, longest, answer, asks, peak };
  records.close();
  rmSync(dir, { recursive: true, force: true });
  return it;
}

const a = live();
const b = live();
const row = (what: string, value: string) => console.log(`| ${what} | ${value} |`);
row(`${days} town days, seed ${seed}`, `${a.seconds.toFixed(1)} s, ${a.cpu.toFixed(1)} s of processor`);
row("Memory at its highest", `${(Math.max(a.peak, b.peak) / 2 ** 20).toFixed(0)} MB`);
row("Database", `${(a.bytes / 2 ** 20).toFixed(1)} MB, of which the town as it stands is ${(a.state / 1024).toFixed(0)} KB`);
row("Requests a town day", (a.asks / days).toFixed(1));
row("Longest prompt", `${a.longest} characters, about ${Math.ceil(a.longest / 4)} tokens (the limit is ${PROMPT_LIMIT}); answers at most ${a.answer} tokens`);
row("The same twice", a.mark === b.mark ? `yes, ${a.mark}` : `NO: ${a.mark} and ${b.mark}`);
if (a.mark !== b.mark) process.exit(1);
