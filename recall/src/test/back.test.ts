// What can come back: what a note said before, what was removed, and a box that's ticked by two at once.
import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { titled } from "../src/public/note.js";
import { embeddings } from "./stand-ins.ts";
import { start, web, type Recall } from "./stage.ts";

const MINE = 0, APPS = 1, HOUSE = 2, DAY = 24 * 3600_000;
const running: { stop(): unknown }[] = [];
afterEach(async () => { for (const each of running.splice(0)) await each.stop(); });
const also = <T extends { stop(): unknown }>(each: T): T => { running.push(each); return each; };
type Who = { ask: Recall["ask"] };
const note = async (who: Who, text: string, shelf = HOUSE): Promise<number> => (await who.ask("/api/note", { text, shelf })).id;
const says = async (who: Who, id: number): Promise<string> => (await who.ask(`/api/doc/${id}`)).text?.map((p: any) => p.text).join("");
const past = async (who: Who, id: number): Promise<string[]> => (await who.ask(`/api/doc/${id}/versions`)).versions?.map((v: any) => v.text);
const bin = async (who: Who): Promise<string[]> => (await who.ask("/api/removed")).removed.map((r: any) => r.title);
const LIST = "Saturday\n\n- [ ] Milk\n- [ ] Eggs\n  - [ ] Brown ones\n\n1. [x] Bread\n\n> - [ ] Ask Joe";

describe("earlier versions", () => {
  test("the last ten, whoever changed it, and one that's brought back changes places with what it says now", async () => {
    const recall = also(await start()), id = await note(recall, "Code 0");
    for (let i = 1; i <= 12; i++) await recall.ask(`/api/note/${id}`, { text: `Code ${i}` });
    expect(await past(recall, id)).toEqual(Array.from({ length: 10 }, (_, i) => `Code ${11 - i}`));
    await recall.ask(`/api/note/${id}`, { text: "Code 12" }); // the same once more is no change
    const { versions, changed } = await recall.ask(`/api/doc/${id}/versions`);
    expect((await recall.ask(`/api/version/${id}`, { version: versions[3].id, was: changed })).id).toBe(id);
    expect([await says(recall, id), (await past(recall, id)).slice(0, 4), (await recall.find("code 8")).results[0].doc]).toEqual(["Code 8", ["Code 12", "Code 11", "Code 10", "Code 9"], id]);
    // Somebody changed it since the list was opened, or that one is gone by now.
    expect([(await recall.ask(`/api/version/${id}`, { version: versions[4].id, was: changed })).conflict, (await recall.ask(`/api/version/${id}`, { version: versions[3].id })).error, await says(recall, id)]).toEqual([true, "That version isn't here any more.", "Code 8"]);
    // Files have none, and neither has a line that was told.
    const file = (await recall.ask("/api/file?shelf=2&name=a.md", new Blob(["# A"]))).id, told = (await recall.house.call("remember", { text: "The bins go out on Tuesday." })).structuredContent.id;
    await recall.house.call("remember", { text: "The bins go out on Monday.", instead: told });
    expect([await past(recall, file), await past(recall, told)]).toEqual([[], []]);
  });

  test("one shows only where the shelf it was written on can be read", async () => {
    const recall = also(await start()), id = await note(recall, "Joe's present is a kite.", MINE);
    await recall.ask(`/api/note/${id}`, { text: "Joe's present is a bike." });
    await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device();
    // Once there and back: it's the shelf they were written on that counts, not the last one they stood on.
    for (const shelf of [HOUSE, MINE]) await recall.ask(`/api/doc/${id}`, { shelf });
    await recall.ask(`/api/note/${id}`, { text: "Joe's birthday is on Friday." });
    await recall.ask(`/api/doc/${id}`, { shelf: HOUSE });
    await guest.ask(`/api/note/${id}`, { text: "Joe's birthday is on Sunday." });
    expect([await past(guest, id), await past(recall, id)]).toEqual([[], ["Joe's birthday is on Friday.", "Joe's present is a bike.", "Joe's present is a kite."]]);
    for (let i = 0; i < 12; i++) await guest.ask(`/api/note/${id}`, { text: `Joe's birthday is at ${i}.` });
    // Neither the words from Mine nor that there were any, and nobody at The house can push those out.
    const seen = await past(guest, id), all = (await recall.ask(`/api/doc/${id}/versions`)).versions, mine = new Database(join(recall.data, "recall.db"), { readonly: true });
    const { version } = mine.query("SELECT id AS version FROM versions WHERE doc = ? AND text LIKE '%kite%'").get(id) as { version: number }; mine.close();
    expect([seen.length, seen.some((t) => /kite|bike/.test(t)), all.length]).toEqual([10, false, 10]);
    expect((await guest.ask(`/api/version/${id}`, { version })).error).toBe("That version isn't here any more.");
    expect((await recall.ask(`/api/version/${id}`, { version })).id).toBe(id);
    // Back on Mine, all of it is out of sight again.
    await recall.ask(`/api/doc/${id}`, { shelf: MINE });
    expect((await guest.ask(`/api/doc/${id}/versions`)).error).toBeDefined();
  });
});

describe("a box that's ticked", () => {
  const tick = (who: Who, id: number, line: string, at: number, on = true) => who.ask(`/api/tick/${id}`, { line, at, on });
  test("changes its own line and nothing else, and makes no earlier version", async () => {
    const recall = also(await start()), id = await note(recall, LIST);
    for (const [line, at] of [["- [ ] Eggs", 3], ["  - [ ] Brown ones", 4], ["> - [ ] Ask Joe", 8]] as const) expect((await tick(recall, id, line, at)).changed).toBeGreaterThan(0);
    await tick(recall, id, "1. [x] Bread", 6, false);
    expect([await says(recall, id), await past(recall, id)]).toEqual(["Saturday\n\n- [ ] Milk\n- [x] Eggs\n  - [x] Brown ones\n\n1. [ ] Bread\n\n> - [x] Ask Joe", []]);
    // Ticked already, by someone else say: that's what was wanted.
    const { was, changed } = await tick(recall, id, "- [ ] Eggs", 3);
    expect(was).toBe(changed);
    // What isn't a box, isn't there, or isn't theirs.
    await recall.ask("/api/password", { password: "eucalyptus" });
    const secret = await note(recall, "- [ ] Lawyer", MINE);
    expect([(await tick(recall, id, "Saturday", 0)).conflict, (await tick(recall, id, "- [ ] Cheese", 2)).conflict, (await tick(recall.device(), secret, "- [ ] Lawyer", 0)).error, await says(recall, secret)]).toEqual([true, true, "That note isn't here any more.", "- [ ] Lawyer"]);
  });

  test("while someone else changes the note: both stand, or the one who ticks hears of it", async () => {
    const recall = also(await start()), id = await note(recall, LIST);
    const { changed } = await recall.ask(`/api/doc/${id}`);
    await recall.ask(`/api/note/${id}`, { text: LIST.replace("- [ ] Milk\n", "- [ ] Sunscreen\n- [ ] Milk, two\n"), was: changed });
    // Its line stands one further down now, and it's told that the note was another before.
    const { was } = await tick(recall, id, "- [ ] Eggs", 3);
    expect([was === changed, (await tick(recall, id, "- [ ] Milk", 2)).conflict]).toEqual([false, true]);
    expect(await says(recall, id)).toStartWith("Saturday\n\n- [ ] Sunscreen\n- [ ] Milk, two\n- [x] Eggs");
    // And an edit that was begun before the tick doesn't undo it in silence.
    expect((await recall.ask(`/api/note/${id}`, { text: LIST, was })).conflict).toBe(true);
    // All of them at once.
    const many = await note(recall, Array.from({ length: 20 }, (_, i) => `- [ ] Thing ${i}`).join("\n"));
    await Promise.all(Array.from({ length: 20 }, (_, i) => tick(recall, many, `- [ ] Thing ${i}`, i)));
    expect((await says(recall, many)).match(/\[x\]/g)).toHaveLength(20);
    // Of two lines that say the same, it's the one that was pressed.
    const twice = await note(recall, "- [ ] Water\n- [ ] Salt\n- [ ] Water");
    await tick(recall, twice, "- [ ] Water", 2);
    expect(await says(recall, twice)).toBe("- [ ] Water\n- [ ] Salt\n- [x] Water");
  });
});

test("a list without a title is named for the first things on it, and keeps them all", () => {
  for (const [text, title] of [["- Milk\n- Eggs\n- Bread\n- Tea", "Milk, Eggs, Bread"], ["- [ ] Milk\n- [x] **Eggs**\n\nFor Saturday", "Milk, Eggs"], ["\n1. Passports\n", "Passports"], ["# Trip\n\n- Passports", "Trip"], ["Shopping\n- Milk", "Shopping"], ["* * *\nHm", "Note"], ["", "Note"]]) expect([text, titled(text!)]).toEqual([text, title]);
});

describe("what's removed", () => {
  test("is gone from everywhere at once, and comes back as it was, with its labels and versions", async () => {
    const recall = also(await start({ RECALL_COPY_MS: "3600000" })), stand = also(web());
    const id = await note(recall, "Gate\n\nThe wombat code is 4471."), file = (await recall.ask("/api/file?shelf=2&name=wombat.md", new Blob(["# Burrow\n\nThe wombat digs."]))).id, told = (await recall.house.call("remember", { text: "The wombat comes on Friday.", heard: "remember the wombat" })).structuredContent.id;
    await recall.ask(`/api/note/${id}`, { text: "Gate\n\nThe wombat code is 9920." }); await recall.ask("/api/label", { doc: id, name: "keys", on: true }); await recall.settle();
    const before = await Promise.all([id, file, told].map((it) => recall.ask(`/api/doc/${it}`)));
    for (const it of [id, file, told]) await recall.ask(`/api/doc/${it}`, undefined, "DELETE");
    const state = await recall.ask("/api/state");
    expect([(await recall.find("wombat")).results, (await recall.ask("/api/things")).things, state.docs, (await recall.ask("/api/labels")).labels, (await recall.ask(`/api/doc/${id}/versions`)).error !== undefined, await recall.house.tool("search", { query: "wombat" }), await recall.apps.tool("list")]).toEqual([[], [], 0, [{ name: "keys", n: 0 }], true, "Nothing here fits. Nowhere in here: “wombat”.", "There's nothing in here yet."]);
    expect((await bin(recall)).sort()).toEqual(["Burrow", "Gate", "The wombat comes on Friday."]);
    for (const it of [id, file, told, told]) expect((await recall.ask(`/api/removed/${it}`, {})).id).toBe(it);
    await recall.settle();
    const after = await Promise.all([id, file, told].map((it) => recall.ask(`/api/doc/${it}`)));
    expect(after.map(({ changed, ...d }) => d)).toEqual(before.map(({ changed, ...d }) => d));
    expect([after[0].changed === before[0].changed, await past(recall, id), await bin(recall), (await recall.find("wombat")).results.length]).toEqual([true, ["Gate\n\nThe wombat code is 4471."], [], 3]);
    // A page or a repository is added again by its address, so it isn't kept.
    expect(stand.asked).toEqual([]);
  });

  test("while it's being read, or beside another of its name, or when it's there again", async () => {
    const recall = also(await start()), put = async (name: string, text: string) => (await recall.ask(`/api/file?shelf=2&name=${name}`, new Blob([text]))).id;
    const long = Array.from({ length: 30_000 }, (_, i) => `Line ${i} is about the numbat, or nothing.`).join("\n"), big = await put("big.txt", long);
    await Bun.sleep(120);
    await recall.ask(`/api/doc/${big}`, undefined, "DELETE"); await recall.ask(`/api/removed/${big}`, {});
    await recall.settle();
    expect([await recall.ask(`/api/doc/${big}`), (await recall.ask(`/api/doc/${big}/places?q=${encodeURIComponent('"Line 29999 is"')}`)).places.length]).toEqual([expect.objectContaining({ state: "ready", problem: "", bytes: long.length }), 1]);
    const first = await put("plan.md", "The first."); await recall.settle(); await recall.ask(`/api/doc/${first}`, undefined, "DELETE");
    const second = await put("plan.md", "The second."); await recall.ask(`/api/removed/${first}`, {}); await recall.settle();
    expect([(await recall.ask(`/api/doc/${first}`)).key, (await recall.ask(`/api/doc/${second}`)).key]).toEqual(["plan (2).md", "plan.md"]);
    await recall.ask(`/api/doc/${second}`, undefined, "DELETE"); const third = await put("plan.md", "The second.");
    expect([(await recall.ask(`/api/removed/${second}`, {})).id, await bin(recall)]).toEqual([third, []]);
  }, 60_000);

  test("whoever isn't signed in can undo what they did, and sees nothing else of it", async () => {
    const recall = also(await start()), pay = await note(recall, "Payslip", MINE), bins = await note(recall, "Bins");
    await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device();
    await recall.ask(`/api/doc/${pay}`, undefined, "DELETE"); await guest.ask(`/api/doc/${bins}`, undefined, "DELETE");
    expect([await bin(guest), (await bin(recall)).sort()]).toEqual([[], ["Bins", "Payslip"]]);
    const no = async (id: number) => (await guest.ask(`/api/removed/${id}`, {})).error;
    expect([await no(pay), (await guest.ask(`/api/removed/${pay}`, undefined, "DELETE")).error, (await guest.ask(`/api/removed/${bins}`, {})).id]).toEqual([await no(1), "Sign in first.", bins]);
    expect([await bin(recall), await says(guest, bins)]).toEqual([["Payslip"], "Bins"]);
    // What someone who's signed in took away from The house isn't theirs to bring back, though they know its number.
    await recall.ask(`/api/doc/${bins}`, undefined, "DELETE");
    expect([await no(bins), (await recall.ask(`/api/removed/${bins}`, {})).id]).toEqual([await no(1), bins]);
  });

  test("goes for good after thirty days or when it's told to, with its file, its versions and out of every copy", async () => {
    let recall = also(await start());
    const [old, late] = [await note(recall, "The quokka."), await note(recall, "The bilby.")], file = (await recall.ask("/api/file?name=quokka.md&shelf=2", new Blob(["The quokka, filed."]))).id;
    await recall.ask(`/api/note/${old}`, { text: "The quokka sleeps." }); await recall.ask(`/api/note/${late}`, { text: "The bilby sleeps." }); await recall.settle();
    for (const id of [old, file]) await recall.ask(`/api/doc/${id}`, undefined, "DELETE");
    await recall.stop();
    const db = new Database(join(recall.data, "recall.db"));
    db.query("UPDATE removed SET at = ? WHERE id = ?").run(Date.now() - 31 * DAY, file);
    db.query("UPDATE versions SET until = ? WHERE doc = ?").run(Date.now() - 31 * DAY, late);
    db.close();
    recall = also(await start({ RECALL_COPY_MS: "200" }, recall.data));
    const until = async (done: () => boolean | Promise<boolean>) => { for (let i = 0; i < 150 && !(await done()); i++) await Bun.sleep(100); return done(); };
    expect([await bin(recall), await past(recall, late), await until(() => !readdirSync(join(recall.data, "files")).length)]).toEqual([["The quokka sleeps."], [], true]);
    const folder = join(recall.data, "copies"), holding = () => readdirSync(folder).filter((f) => f.endsWith(".db") && readFileSync(join(folder, f)).includes("quokka")).length;
    expect(await until(() => holding() > 0)).toBe(true);
    await recall.ask(`/api/removed/${old}`, undefined, "DELETE");
    expect([await bin(recall), (await recall.ask(`/api/removed/${old}`, {})).error !== undefined, await until(() => !holding() && readdirSync(folder).filter((f) => f.endsWith(".db")).length > 0)]).toEqual([[], true, true]);
  }, 60_000);
});

test("a copy of the library has its labels, its versions and what was removed, and going back to it brings them", async () => {
  let recall = also(await start({ RECALL_COPY_MS: "200" }));
  const id = await note(recall, "Gate\n\n4471."), gone = await note(recall, "Shed\n\nOpen."), file = (await recall.ask("/api/file?name=plan.md&shelf=2", new Blob(["The plan."]))).id;
  await recall.ask(`/api/note/${id}`, { text: "Gate\n\n9920." }); await recall.ask("/api/label", { doc: id, name: "keys", on: true }); await recall.settle();
  for (const it of [gone, file]) await recall.ask(`/api/doc/${it}`, undefined, "DELETE");
  await Bun.sleep(2600); await recall.stop();
  for (const end of ["", "-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  recall = also(await start({}, recall.data));
  expect([(await recall.ask("/api/state")).said.includes("this is the copy made"), (await recall.ask(`/api/doc/${id}`)).labels, await past(recall, id), (await bin(recall)).sort()]).toEqual([true, ["keys"], ["Gate\n\n4471."], ["Shed", "plan.md"]]);
  for (const it of [gone, file]) await recall.ask(`/api/removed/${it}`, {});
  await recall.settle();
  expect([await says(recall, gone), await says(recall, file)]).toEqual(["Shed\n\nOpen.", "The plan."]);
}, 30_000);

// The real 0.3.4, where this checkout has its tag.
const tagged = Bun.spawnSync(["git", "rev-parse", "--verify", "-q", "refs/tags/recall/v0.3.4"], { cwd: import.meta.dir }).success;
describe.if(tagged)("from 0.3.4", () => {
  const code = join(mkdtempSync(join(tmpdir(), "recall-0.3.4-")), "0.3.4");
  const before = () => { if (!existsSync(code)) { mkdirSync(code); Bun.spawnSync(["sh", "-c", `git -C "$(git rev-parse --show-toplevel)" archive refs/tags/recall/v0.3.4:recall/src/src | tar -x -C ${code}`], { cwd: import.meta.dir }); } return code; };
  test("its library opens as it is and learns nothing again, one of its copies does too, and there and back loses nothing", async () => {
    const stand = also(web()), meaning = also(embeddings({ dims: 64 })), env = { RECALL_TEST_HOSTS: stand.host, RECALL_EMBEDDINGS: meaning.host };
    const old = also(await start({ ...env, RECALL_COPY_MS: "200" }, undefined, before()));
    const id = await note(old, "Gate\n\nThe code is 4471.", MINE), list = await note(old, "- Milk\n- Eggs"), file = (await old.ask("/api/file?shelf=1&name=plan.md", new Blob(["# The plan\n\nWe go on Friday."]))).id;
    await old.ask("/api/add", { address: `${stand.url}/howto-eye-splice.html`, shelf: HOUSE });
    await old.settle(true);
    const shape = async (recall: Recall) => ({ things: (await recall.ask("/api/things")).things.map(({ id, kind, shelf, title, time, text }: any) => ({ id, kind, shelf, title, time, text })), found: (await recall.find("code friday nylon milk")).results.map((r: any) => r.doc), file: await (await recall.send(`/api/doc/${file}/original`)).text() }), had = await shape(old);
    await Bun.sleep(2500); await old.stop();
    let now = also(await start(env, old.data));
    const texts = meaning.texts;
    await now.settle(true); await Bun.sleep(300);
    expect([await shape(now), meaning.texts - texts < 4, (await now.ask("/api/state")).said]).toEqual([had, true, ""]);
    // What's new works on what's old.
    await now.ask("/api/label", { doc: id, name: "keys", on: true }); await now.ask(`/api/note/${id}`, { text: "Gate\n\nThe code is 9920." }); await now.ask(`/api/doc/${file}`, undefined, "DELETE");
    expect([await past(now, id), (await now.ask(`/api/doc/${list}`)).title]).toEqual([["Gate\n\nThe code is 4471."], "- Milk"]);
    // Back to 0.3.4, which shows nothing of what was removed, and here again.
    await Bun.sleep(500); await now.stop(); const then = also(await start(env, now.data, before()));
    expect([await says(then, id), (await then.find("friday")).results]).toEqual(["Gate\n\nThe code is 9920.", []]);
    await then.ask(`/api/doc/${list}`, undefined, "DELETE"); await then.stop();
    now = also(await start(env, then.data));
    expect([(await now.ask(`/api/doc/${id}`)).labels, await past(now, id), await bin(now)]).toEqual([["keys"], ["Gate\n\nThe code is 4471."], ["The plan"]]);
    await now.ask(`/api/removed/${file}`, {}); await now.settle(); expect(await says(now, file)).toContain("We go on Friday.");
    // And a copy that 0.3.4 made.
    await now.stop();
    for (const name of ["recall.db", "recall.db-wal", "recall.db-shm"]) rmSync(join(now.data, name), { force: true });
    now = also(await start(env, now.data));
    expect([(await now.ask("/api/state")).said.includes("this is the copy made"), await shape(now), (await now.ask("/api/label", { doc: id, name: "keys", on: true }))]).toEqual([true, had, null]);
  }, 60_000);
});
