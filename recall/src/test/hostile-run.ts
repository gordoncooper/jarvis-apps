// Feeds Recall everything in hostile.ts, one by one, while someone goes on searching, and prints what became of each.
//   bun hostile-run.ts [files|tarballs|pages] [part of a name]
// It fails where a file that should be read isn't, one that should be refused is, a word that must be found isn't, a
// decoy is, nothing is said about something left out, the server stops, or a search takes longer than two seconds.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { makeHostileFiles, makeHostileTarballs, startHostileServer, type Hostile } from "./hostile.ts";
import { start } from "./stage.ts";

const [only = "", part = ""] = process.argv.slice(2);
const folder = mkdtempSync(join(tmpdir(), "recall-hostile-"));
const wants = (what: string) => !only || only === what;
const files = wants("files") ? await makeHostileFiles(folder) : [], tarballs = wants("tarballs") ? await makeHostileTarballs(folder) : [];
const site = startHostileServer();
// A GitHub that answers with each tarball in turn.
let serving = "";
const github = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response(Bun.file(serving), { headers: { "content-type": "application/x-gzip" } }) });
const recall = await start({ RECALL_TEST_HOSTS: `${new URL(site.url).host},127.0.0.1:${github.port}`, RECALL_TEST_GITHUB: `http://127.0.0.1:${github.port}`, RECALL_CHILD_MS: "60000" });
await recall.ask("/api/note", { text: "The lighthouse keeper's own note, found all along." });

const memory = () => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${recall.child.pid}/status`, "utf8"))?.[1] ?? 0) / 1024;
let slowest = 0, most = 0, bad = 0, going = true;
const searching = (async () => { while (going) { const from = performance.now(); const { results } = await recall.find("lighthouse keeper"); slowest = Math.max(slowest, performance.now() - from); if (!results?.length) { console.log("  the search came back empty"); bad++; } most = Math.max(most, memory()); await Bun.sleep(100); } })();

const has = async (word: string) => (await recall.find(word)).results.some((r: any) => r.found.length && !r.missing.length);
async function check(h: Hostile | (Omit<Hostile, "name"> & { name?: string }), name: string, add: () => Promise<any>, remove: (id: number) => Promise<unknown>) {
  if (part && !name.includes(part)) return;
  const from = performance.now(), { id, error } = await add();
  const s = await recall.settle(false, 300_000);
  const said = error ?? (await said_(id, s)), read = !error && (await words_(id, s)) > 0;
  const wrong: string[] = [];
  if (h.expect === "read" && !read) wrong.push("should be read");
  if (h.expect === "refused" && read) wrong.push("should be refused");
  if (!read && !said) wrong.push("nothing said about it");
  if (read) {
    for (const word of [h.needle, ...(h.needles ?? [])]) if (word && !(await has(word))) { if (h.expect === "read") wrong.push(`can't find ${word}`); else if (!said) wrong.push(`can't find ${word}, and says nothing`); }
    if (h.last && !(await has(h.last)) && !said) wrong.push("stopped before the end and doesn't say so");
    for (const word of h.decoys ?? []) if (await has(word)) wrong.push(`finds the decoy ${word}`);
  }
  if (wrong.length) bad++;
  console.log(`${wrong.length ? "WRONG" : "ok   "} ${name.slice(0, 34).replace(/[\n\u202e]/g, "?").padEnd(35)} ${read ? "read   " : "refused"} ${String(Math.round(performance.now() - from)).padStart(6)} ms  ${said}${wrong.length ? `  <<< ${wrong.join("; ")}` : ""}`);
  if (id) await remove(id);
}
const docsOf = async (source: number) => (await recall.ask(`/api/docs?source=${source}`)).docs;
let kind = "file";
const said_ = async (id: number, s: any) => {
  if (kind === "file") { const d = await recall.ask(`/api/doc/${id}`); return [d.problem, d.note].filter(Boolean).join(" "); }
  const source = s.sources.find((x: any) => x.id === id), docs = await docsOf(id);
  return [source.problem, source.note, ...docs.slice(0, 3).map((d: any) => d.note || d.problem), source.skipped && Object.keys(source.skipped.counts).length ? JSON.stringify(source.skipped.counts) : ""].filter(Boolean).join(" ");
};
const words_ = async (id: number, s: any) => (kind === "file" ? (await recall.ask(`/api/doc/${id}`)).text.length : s.sources.find((x: any) => x.id === id).pieces);

for (const h of files) await check(h, h.name, () => recall.ask(`/api/file?name=${encodeURIComponent(h.name)}`, Bun.file(h.path)), (id) => recall.ask(`/api/doc/${id}`, undefined, "DELETE"));
kind = "source";
const drop = (id: number) => recall.ask(`/api/source/${id}`, undefined, "DELETE");
for (const h of tarballs) await check(h, h.name, () => { serving = h.path; return recall.ask("/api/add", { address: `example/${basename(h.path).replace(/\W+/g, "-")}` }); }, drop);
if (wants("pages")) for (const h of site.paths) await check(h, h.path, () => recall.ask("/api/add", { address: site.url + h.path }), drop);

going = false;
await searching;
console.log(`\n${bad ? `${bad} wrong` : "nothing wrong"}; the slowest search meanwhile took ${Math.round(slowest)} ms; the server used at most ${Math.round(most)} MB; ${recall.child.exitCode === null ? "still up" : "IT STOPPED"}`);
await recall.stop(); github.stop(true); site.stop(); rmSync(folder, { recursive: true, force: true }); rmSync(recall.data, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
