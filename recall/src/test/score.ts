// How well search does on the made-up library: bun score.ts [embeddings address] [questions file]
// Each question's right passage is known. Words alone first, then with the meaning if an embeddings server is given.
// `first`, `top 3` and `top 10` are passages, as other apps get them; `page` is the right document in the first three on the page.

import { join } from "node:path";
import { feed, start, web } from "./stage.ts";

type Question = { q: string; kind: string; doc: string; needle: string; also?: { doc: string; needle: string }[] };
const [address = "", only] = process.argv.slice(2);
const sets = only ? [only] : ["questions.json", "questions-holdout.json"];
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

const stand = web();
for (const embeddings of address ? ["", address] : [""]) {
  const recall = await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url, ...(embeddings && { RECALL_EMBEDDINGS: embeddings }) });
  try {
    const where = await feed(recall, stand, Boolean(embeddings));
    const texts = new Map<number, string[]>();
    const passage = async (doc: string, needle: string): Promise<string[]> => {
      const id = where.get(doc);
      if (id === undefined) { console.log(`not in the library: ${doc}`); return []; }
      if (!texts.has(id)) { const all: string[] = []; for (;;) { const { text } = await recall.ask(`/api/doc/${id}?from=${all.length}&n=200`); if (!text?.length) break; all.push(...text.map((p: { text: string }) => p.text)); } texts.set(id, all); }
      const all = texts.get(id)!, hits = all.flatMap((t, seq) => (flat(t).includes(flat(needle)) ? [`${id}:${seq}`] : []));
      // A needle that was cut in two counts in either half.
      if (!hits.length) all.forEach((t, seq) => { if (flat(t + (all[seq + 1] ?? "")).includes(flat(needle))) hits.push(`${id}:${seq}`, `${id}:${seq + 1}`); });
      if (!hits.length) console.log(`can't find the passage: ${doc} | ${needle}`);
      return hits;
    };
    for (const set of sets) {
      const questions = ((await Bun.file(join(import.meta.dir, set)).json()) as Question[]).filter((q) => q.kind !== "none");
      const table = new Map<string, { n: number; first: number; three: number; ten: number; page: number; rr: number }>();
      const missed: string[] = [];
      for (const q of questions) {
        const right = new Set((await Promise.all([q, ...(q.also ?? [])].map((r) => passage(r.doc, r.needle)))).flat());
        const ids = [...(await recall.apps.tool("search", { query: q.q, limit: 10 })).matchAll(/^\[\d+\] id (\d+:\d+)/gm)].map((m) => m[1]);
        const rank = ids.findIndex((id) => right.has(id)) + 1;
        const docs = new Set([...right].map((id) => Number(id.split(":")[0])));
        const page = (await recall.find(q.q)).results.slice(0, 3).some((r: { doc: number }) => docs.has(r.doc));
        for (const kind of [q.kind, "all"]) {
          const row = table.get(kind) ?? { n: 0, first: 0, three: 0, ten: 0, page: 0, rr: 0 };
          row.n++; if (rank === 1) row.first++; if (rank && rank <= 3) row.three++; if (rank) { row.ten++; row.rr += 1 / rank; } if (page) row.page++;
          table.set(kind, row);
        }
        if (!rank || rank > 3) missed.push(`  ${rank || "-"}  [${q.kind}] ${q.q}  ->  ${q.doc}`);
      }
      const all = table.get("all")!;
      table.delete("all"); table.set("all", all);
      console.log(`\n${set}, ${embeddings ? "words and meaning" : "words alone"}`);
      console.log("kind       n   first  top 3  top 10  page   MRR");
      const pc = (a: number, n: number) => `${Math.round((100 * a) / n)}%`.padStart(5);
      for (const [kind, r] of table) console.log(`${kind.padEnd(9)}${String(r.n).padStart(3)}  ${pc(r.first, r.n)}  ${pc(r.three, r.n)}   ${pc(r.ten, r.n)}  ${pc(r.page, r.n)}  ${(r.rr / r.n).toFixed(2)}`);
      if (process.env.MISSED) console.log(missed.join("\n"));
    }
    if (process.env.KEEP) console.log(`data: ${recall.data}`);
  } finally { await recall.stop(); }
}
stand.stop();
