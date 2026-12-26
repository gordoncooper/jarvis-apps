// How much each kind of change adds to a backup that keeps every distinct chunk once, as restic does:
//   bun recall/src/tools/backup-growth.ts <folder for the archive>
// One project of about 10,000 pieces is read, with a stand-in's 1,024 numbers for each. After each change it waits for the
// hourly copies, which come every three seconds here. The chunks are cut the way restic cuts them, half a megabyte to
// eight and about one on the mean, but not with its code, and nothing is compressed: count on the size, not the digits.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { archives } from "../test/archives.ts";
import { start, walk } from "../test/stage.ts";
import { embeddings } from "../test/stand-ins.ts";

const [folder] = process.argv.slice(2);
if (!folder) throw new Error("backup-growth.ts <folder for the archive>");
await archives(folder, ["Sphinx"]);

const LEAST = 512 * 1024, MOST = 8 * 1024 * 1024, GEAR = new Uint32Array(256);
for (let i = 0, x = 12345; i < 256; i++) { x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0; x = Math.imul(x ^ (x >>> 13), 3266489917) >>> 0; GEAR[i] = x; }
const had = new Set<string>();
/** Backs the folder up: what's in it, and what of that wasn't in the backup yet. */
function backup(dir: string): string {
  let all = 0, fresh = 0;
  for (const path of walk(dir)) {
    const bytes = readFileSync(path);
    all += bytes.length;
    for (let from = 0, i = 0, hash = 0; i < bytes.length; i++) {
      hash = ((hash << 1) + GEAR[bytes[i]]) >>> 0;
      const size = i - from + 1;
      if (!((size >= LEAST && hash >>> 12 === 0) || size >= MOST || i === bytes.length - 1)) continue;
      const chunk = Bun.hash(bytes.subarray(from, i + 1)).toString(36);
      if (!had.has(chunk)) { had.add(chunk); fresh += size; }
      from = i + 1; hash = 0;
    }
  }
  return `${String(Math.round(fresh / 1e6)).padStart(4)} MB new of ${Math.round(all / 1e6)}`;
}

const work = mkdtempSync(join(tmpdir(), "recall-growth-")), changed = join(work, "changed.tar.gz");
let archive = join(folder, "Sphinx.tar.gz");
const run = (...command: string[]) => { if (!Bun.spawnSync(command, { stderr: "inherit" }).success) throw new Error(command.join(" ")); };
const github = Bun.serve({ port: 0, hostname: "127.0.0.1", idleTimeout: 200, fetch: () => new Response(Bun.file(archive)) }), meaning = embeddings({ dims: 1024 });
const recall = await start({ RECALL_EMBEDDINGS: meaning.host, RECALL_TEST_HOSTS: `127.0.0.1:${github.port}`, RECALL_TEST_GITHUB: `http://127.0.0.1:${github.port}`, RECALL_COPY_MS: "3000" }, join(work, "data"));
/** Until everything is read and learned, and every copy is newer than that. */
async function rest(): Promise<void> {
  await recall.settle(true);
  const copies = join(recall.data, "copies");
  for (let was = ""; ; ) { await Bun.sleep(4000); const now = readdirSync(copies).sort().join(); if (now === was && !existsSync(join(copies, "part"))) return; was = now; }
}
const say = async (what: string) => { await rest(); console.log(`${what.padEnd(48)}${backup(recall.data)}`); };

const { id: source } = await recall.ask("/api/add", { address: "example/Sphinx" });
console.log(`${(await recall.settle(true)).pieces.toLocaleString("en")} pieces`);
await say("the first backup");
await say("nothing changed");
const { id: note } = await recall.ask("/api/note", { text: "Quokka\n\nOne new note." });
await say("one new note");
await recall.ask(`/api/source/${source}`, { refresh: true });
await say("a refresh that found nothing new");
run("mkdir", join(work, "tree"));
run("tar", "-xzf", archive, "-C", join(work, "tree"));
const texts = walk(join(work, "tree")).filter((path) => /\.rst$/.test(path) && statSync(path).size > 5000);
for (const path of [texts[10], texts[Math.floor(texts.length / 2)], texts.at(-10)!]) writeFileSync(path, `${readFileSync(path, "utf8")}\nA line that's new today.\n`);
run("tar", "-czf", changed, "-C", join(work, "tree"), ...readdirSync(join(work, "tree")));
archive = changed;
await recall.ask(`/api/source/${source}`, { refresh: true });
await say("a refresh with three files changed");
await recall.ask(`/api/doc/${note}`, undefined, "DELETE");
await say("the note removed");
await recall.stop();
github.stop(true); meaning.stop();
rmSync(work, { recursive: true });
process.exit(0);
