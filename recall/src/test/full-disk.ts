// What happens when Recall's disk fills up: sudo bun full-disk.ts
// On a RAM disk of 64 MB of its own, which takes root to mount, so CI doesn't run it: someone adds more than fits, then
// something else fills the disk to its last byte while Recall is stopped and started, then there's room again.

import { appendFileSync, mkdtempSync, readdirSync, rmSync, rmdirSync, statfsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { start } from "./stage.ts";

const disk = mkdtempSync(join(tmpdir(), "recall-disk-")), run = (...command: string[]) => { if (!Bun.spawnSync(command, { stderr: "inherit" }).success) throw new Error(command.join(" ")); };
run("mount", "-t", "tmpfs", "-o", "size=64m", "recall-full-disk", disk);
let failed = 0;
const check = (what: string, right: boolean, seen: unknown = "") => { if (!right) failed++; console.log(`${right ? "ok   " : "WRONG"} ${what}${right ? "" : `: ${JSON.stringify(seen)}`}`); };
const free = () => { const f = statfsSync(disk); return f.bavail * f.bsize; }, data = join(disk, "data");
const text = (lines: number, word: string) => new Blob([Array.from({ length: lines }, (_, i) => `Line ${i} of it says ${word}${i} and more words of the kind.`).join("\n")]);
const fill = () => { for (let n = 1 << 20; n >= 512; n >>= 1) for (;;) try { appendFileSync(join(disk, "filler"), Buffer.alloc(n)); } catch { break; } };
let recall = await start({ RECALL_COPY_MS: "1000" }, data);
try {
  await recall.ask("/api/note", { text: "The quokka smiles." });
  await recall.ask("/api/file?name=fits.txt", text(20_000, "alpha"));
  await recall.settle();
  check("what fits is found", (await recall.find("alpha19999")).results.length === 1);
  for (let i = 0; i < 4; i++) await recall.ask(`/api/file?name=more${i}.txt`, text(60_000, `beta${i}x`));
  await recall.settle();
  const { docs } = await recall.ask(`/api/docs?source=${(await recall.source("files")).id}`), out = docs.filter((d: any) => /room/.test(d.problem + d.note));
  check("what doesn't fit says that there's no room", out.length > 0, docs.map((d: any) => [d.key, d.state, d.problem, d.note]));
  check("and leaves some free", free() > 0, free());
  await Bun.sleep(5000);
  check("there's a copy still", readdirSync(join(data, "copies")).some((name) => name.endsWith(".db")), readdirSync(join(data, "copies")));
  // From here the copies come by the hour, since one that's tried and given up frees some room for a moment.
  await recall.stop();
  recall = await start({}, data);
  fill();
  check("with not a byte left it still finds", (await recall.find("quokka")).results.length === 1);
  const refused = await recall.ask("/api/note", { text: `More ${"words ".repeat(20_000)}` });
  check("and says why a note can't be kept", /room/.test(refused.error ?? ""), refused);
  for (const signal of ["SIGKILL", "SIGTERM"] as const) {
    await recall.stop(signal);
    fill();
    recall = await start({}, data);
    check(`it starts again after ${signal}, with everything`, (await recall.find("quokka")).results.length === 1);
  }
  rmSync(join(disk, "filler"));
  for (const { id } of docs.slice(0, 3)) await recall.ask(`/api/doc/${id}`, undefined, "DELETE");
  await Bun.sleep(3000);
  const kept = await recall.ask("/api/note", { text: "The wallaby came later." });
  check("with room again it takes a note", Boolean(kept.id), kept);
} finally {
  await recall.stop();
  run("umount", disk);
  rmdirSync(disk);
}
process.exit(failed ? 1 : 0);
