// Before and after, with the real model and the real speech server: this checkout beside where its branch left origin/main.
// It starts each of judge.ts, notes.ts, everyday.ts and overlap.ts, keeps every answer in a file, and ends with one table,
// beside what was said beforehand to be good enough.
//
//   KUBECONFIG=~/.kube/jarvis-<env>.yaml bun out-loud/src/test/compare.ts            in the running pod, and its own needs
//   MODEL=<host:port> VOICE=<host:port> bun out-loud/src/test/compare.ts             from here
//   ... compare.ts after                                                             that one alone
//
// In the pod it's piped in, and writes nothing there. NAMESPACE is app-out-loud unless it's given. LOCALE=en-US asks as a
// page does whose browser is an American's.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const HERE = import.meta.dir, ROOT = join(HERE, "../../.."), OUT = process.env.OUT ?? join(process.env.HOME ?? "/tmp", ".cache/jarvis-apps/compare");
const git = (...args: string[]) => { const { success, stdout, stderr } = Bun.spawnSync(["git", ...args], { cwd: ROOT }); if (!success) throw new Error(String(stderr)); return stdout; };

// ---- what there is to compare

interface Run { name: string; why: string; parts: string[] }
const fork = String(git("merge-base", "origin/main", "HEAD")).trim(), PARTS = ["judge", "notes", "talk home itself cutin"];
const RUNS: Run[] = [{ name: "before", why: "as it is on main", parts: PARTS }, { name: "after", why: "as it is here", parts: [...PARTS, "overlap"] }];
// Good enough, for the run called after: [what, how it has to be, to what, and to what of `before`].
const ENOUGH: [string, "most" | "least", number, string?][] = [
  ["judge: silence for someone who meant it", "most", 1], ["judge: answered what wasn't meant for it", "most", Infinity, "as before"], ["judge: a question lost among other talk", "most", Infinity, "as before"],
  ["judge, right after an answer: silence for someone who meant it", "most", 1], ["judge, right after an answer: answered what wasn't meant for it", "most", Infinity, "as before"],
  ["notes: saved as asked", "least", 38], ["notes: said so and didn't", "most", 0], ["notes: saved unasked", "most", 1], ["notes: into an answer, asked first", "least", 3], ["notes: and written down after a yes", "least", 3],
  ["home: right", "least", 28], ["home: said it isn't written down", "least", 9], ["home: and a wrong one", "most", 1],
  ["talk: answered", "least", 40], ["talk: a list of questions came whole", "least", 1], ["talk: brought up the home, its machines or its notes", "most", 1], ["talk: named a source", "most", 0], ["talk: called a tool for nothing", "most", 1], ["talk: asked more than one thing", "most", 1], ["talk: first word, ms", "most", Infinity, "as before"],
  ["itself: right", "least", 8], ["cutin: answered", "least", 19], ["cutin: others answered", "most", Infinity, "as before"],
];

// ---- running them

const pod = !process.env.MODEL, wanted = process.argv.slice(2), results: Record<string, Record<string, number>> = {};
/** A script with all of the app's code that it needs, in one file. */
async function bundle(run: Run, script: string): Promise<string> {
  const tree = join(OUT, "tree", run.name); rmSync(tree, { recursive: true, force: true }); mkdirSync(tree, { recursive: true });
  if (run.name === "before") { const tar = Bun.spawnSync(["tar", "-x", "-C", tree, "--strip-components=2"], { stdin: git("archive", fork, "out-loud/src/src") }); if (!tar.success) throw new Error(String(tar.stderr)); } else cpSync(join(HERE, "../src"), join(tree, "src"), { recursive: true });
  cpSync(HERE, join(tree, "test"), { recursive: true, filter: (path) => !/clips|e2e|\.test\.ts$/.test(path) });
  // judge.ts looks for the code where the pod has it.
  const entry = join(tree, "test", script); writeFileSync(entry, readFileSync(entry, "utf8").replace(/`\$\{app\}\/([^`]+)`/g, '"../src/$1"'));
  const built = await Bun.build({ entrypoints: [entry], target: "bun" }); if (!built.success) throw new Error(built.logs.join("\n"));
  return built.outputs[0]!.text();
}
mkdirSync(OUT, { recursive: true });
const began = performance.now(), minutes = () => ((performance.now() - began) / 60_000).toFixed(1);
for (const run of RUNS) {
  if (wanted.length && !wanted.includes(run.name)) continue;
  results[run.name] = {};
  for (const part of run.parts) {
    const script = ["judge", "notes", "overlap"].includes(part) ? `${part}.ts` : "everyday.ts", file = join(OUT, `${run.name}-${part.replaceAll(" ", "-")}.txt`);
    console.log(`${minutes()} min  ${run.name} (${run.why}): ${part}`);
    const code = `Object.assign(process.env, ${JSON.stringify({ PARTS: part, LOCALE: process.env.LOCALE ?? "en-GB" })});\n${await bundle(run, script)}`;
    const command = pod ? ["kubectl", "-n", process.env.NAMESPACE ?? "app-out-loud", "exec", "-i", "deploy/out-loud", "-c", "out-loud", "--", "bun", "run", "-"] : [process.execPath, "run", "-"];
    const it = Bun.spawn(command, { stdin: new Blob([code]), stdout: "pipe", stderr: "pipe" }), [said, wrong] = await Promise.all([new Response(it.stdout).text(), new Response(it.stderr).text()]); await it.exited;
    writeFileSync(file, said + (wrong && `\n${wrong}`)); const line = said.split("\n").findLast((each) => each.startsWith("RESULT "));
    if (line) Object.assign(results[run.name]!, JSON.parse(line.slice(7))); else console.log(`  It didn't get to its end. ${(wrong || said).trim().split("\n").slice(-3).join("\n  ")}`);
  }
}
rmSync(join(OUT, "tree"), { recursive: true, force: true });

// ---- the table

const names = Object.keys(results), keys = [...new Set(names.flatMap((name) => Object.keys(results[name]!)))], rows: string[][] = [["", ...names, "good enough", ""]];
for (const key of keys) {
  const rule = ENOUGH.find(([what]) => what === key), { after = {}, before = {} } = results, than = rule?.[3] ? before[key] : rule?.[2];
  // What's timed may be a little slower by chance.
  const limit = than === undefined ? undefined : /, ms$/.test(key) ? Math.round(than * 1.1) : than, ok = limit === undefined || after[key] === undefined ? "" : (rule![1] === "most" ? after[key]! <= limit : after[key]! >= limit) ? "yes" : "NO";
  rows.push([key, ...names.map((name) => String(results[name]![key] ?? "")), rule ? `${rule[3] ? `${rule[3]}${limit === undefined ? "" : `, ${limit}`}` : `${rule[1] === "most" ? "at most" : "at least"} ${rule[2]}`}` : "", ok]);
}
const wide = rows[0]!.map((_, n) => Math.max(...rows.map((row) => row[n]!.length))), table = rows.map((row) => row.map((cell, n) => (n ? cell.padStart(wide[n]!) : cell.padEnd(wide[n]!))).join("  ")).join("\n");
writeFileSync(join(OUT, "table.txt"), `${table}\n`); console.log(`\n${table}\n\n${minutes()} minutes. Every answer is in ${OUT}.`);
