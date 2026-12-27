// What chose WEIGHTS in find.ts: every question of questions.json, with each weight a little lower and higher.
//   KEEP=1 bun recall/src/test/score.ts <host:port of embeddings>    # says which folder the learned library is left in
//   bun recall/src/tools/tune.ts <that folder> <host:port of embeddings>
// Each line: how many right passages came first, in the first three and in the first ten, and the mean of 1/place.
// Nobody tunes on questions-holdout.json: score.ts says there whether a choice was more than luck.

import { join } from "node:path";

const [folder, address] = process.argv.slice(2);
if (!folder || !address) throw new Error("tune.ts <folder of a learned library> <host:port of embeddings>");
Object.assign(process.env, { RECALL_DATA: folder, RECALL_EMBEDDINGS: address });
const { Finder, WEIGHTS, load } = await import("../src/find.ts"), { STYLES, embed, meet } = await import("../src/embed.ts"), { open } = await import("../src/store.ts");

const db = open(32, true), finder = new Finder(db), scale = await meet();
await load(finder, db);
const pieces = db.query("SELECT id, doc, text FROM pieces ORDER BY doc, seq").all() as { id: number; doc: number; text: string }[], flat = (s: string) => s.replace(/\s+/g, " ").trim();
/** The passages a needle stands in, or both halves where it was cut in two. */
const holding = (needle: string) => {
  const whole = pieces.filter((p) => flat(p.text).includes(flat(needle)));
  return (whole.length ? whole : pieces.flatMap((p, i) => (pieces[i + 1]?.doc === p.doc && flat(p.text + pieces[i + 1].text).includes(flat(needle)) ? [p, pieces[i + 1]] : []))).map((p) => p.id);
};
const questions: { q: string; near: Float32Array; right: Set<number> }[] = [];
for (const { q, kind, needle, also = [] } of (await Bun.file(join(import.meta.dir, "../test/questions.json")).json()) as { q: string; kind: string; needle: string; also?: { needle: string }[] }[]) {
  if (kind === "none") continue;
  const right = new Set([needle, ...also.map((a) => a.needle)].flatMap(holding));
  if (!right.size) console.log(`not in this library: ${needle}`);
  questions.push({ q, near: (await embed([STYLES[scale.style](q)], 60_000))[0], right });
}

const used = { ...WEIGHTS };
function report(name: string, change: Partial<typeof WEIGHTS>): void {
  Object.assign(WEIGHTS, used, change);
  const places = questions.map(({ q, near, right }) => {
    const from = new Map<number, number>(); // three of one document at most, as other apps get them
    return finder.find({ q, near, level: 0 }).found.filter((f) => { const n = (from.get(f.doc) ?? 0) + 1; from.set(f.doc, n); return n <= 3; }).slice(0, 10).findIndex((f) => right.has(f.piece)) + 1;
  });
  const within = (n: number) => String(places.filter((p) => p && p <= n).length).padStart(5);
  console.log(`${name.padEnd(28)}${within(1)}${within(3)}${within(10)} of ${questions.length}   ${(places.reduce((sum, p) => sum + (p && 1 / p), 0) / questions.length).toFixed(3)}`);
}
report("as they are", {});
const TRIED = { power: [1, 1.3, 1.5, 2, 2.5], meaning: [0, 0.1, 0.2, 0.45, 0.6, 1], alone: [0.5, 0.7, 1.1, 1.3], code: [0.7, 0.8, 1] };
for (const [weight, values] of Object.entries(TRIED)) for (const value of values) report(`${weight} ${value}, not ${used[weight as keyof typeof used]}`, { [weight]: value });
process.exit(0);
