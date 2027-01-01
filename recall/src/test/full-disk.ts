// What happens when Recall's disk fills up: sudo bun full-disk.ts
// On a RAM disk of 64 MB of its own, which takes root to mount, so CI doesn't run it: someone adds more than fits, then
// something else fills the disk to its last byte while Recall is stopped and started, then there's room again. And what was
// removed, with what notes said before, makes way for what's new.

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
  await Bun.sleep(13_000);
  const kept = await recall.ask("/api/note", { text: "The wallaby came later." });
  check("with room again it takes a note", Boolean(kept.id), kept);

  await recall.stop();
  rmSync(data, { recursive: true });
  recall = await start({ RECALL_COPY_MS: "3600000" }, data);
  // Files that can't be read take their own room on the disk and next to none in the library.
  const big = (n: number) => new Blob(["%PDF-1.4\n", crypto.getRandomValues(new Uint8Array(32)), new Uint8Array(21 << 20).fill(n)]), put = async (n: number) => (await recall.ask(`/api/file?name=big${n}.pdf`, big(n))) as { id?: number; error?: string }, bin = async (): Promise<string[]> => (await recall.ask("/api/removed")).removed.map((r: any) => r.title);
  const { id: note } = await recall.ask("/api/note", { text: "The numbat." }), { id: shed } = await recall.ask("/api/note", { text: "The shed." }), first = await put(1);
  await recall.ask(`/api/note/${note}`, { text: "The numbat sleeps." });
  for (const id of [first.id, shed]) await recall.ask(`/api/doc/${id}`, undefined, "DELETE");
  const second = await put(2);
  await Bun.sleep(11_000);
  const never = await recall.ask("/api/file?name=far-too-big.pdf", new Blob([big(4), big(4), big(4)])), still = await bin();
  check("for one that wouldn't fit even so nothing has to go", /room/.test(never.error) && still.length === 2, [never, still]);
  const third = await put(3), left = await bin();
  check("a file that was removed makes way for one that's new, and nothing else has to", Boolean(second.id && third.id) && left.join() === "The shed.", [second, third, left]);
  appendFileSync(join(disk, "filler"), Buffer.alloc(free() - (1 << 20)));
  for (let i = 0; i < 90 && (await bin()).length; i++) await Bun.sleep(1000);
  check("and nearly full, all that's removed goes, and what notes said before", !(await bin()).length && !(await recall.ask(`/api/doc/${note}/versions`)).versions.length && (await recall.find("numbat")).results.length === 1, [await bin(), await recall.ask(`/api/doc/${note}/versions`)]);
} finally {
  await recall.stop();
  run("umount", disk);
  rmdirSync(disk);
}
process.exit(failed ? 1 : 0);
