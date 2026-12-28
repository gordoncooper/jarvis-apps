// What the arcade remembers (src/server/store.ts), and what it does when that is damaged.
import { Database } from "bun:sqlite";
import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KIT_HASH, kit } from "../src/server/kit.ts";
import { openStore, type Store } from "../src/server/store.ts";

const open: Store[] = [],
  dirs: string[] = [];
const fresh = () => {
  const d = mkdtempSync(join(tmpdir(), "arcade-"));
  dirs.push(d);
  return d;
};
const at = (dir: string) => {
  const s = openStore(dir);
  open.push(s);
  return s;
};
afterEach(() => {
  for (const s of open.splice(0))
    try {
      s.close();
    } catch {}
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const add = (s: Store, id: string, more = {}) =>
  s.addGame({
    id,
    title: id,
    how: "",
    view: "tall",
    controls: "tap",
    colors: kit.palettes.dusk,
    maker: "Mia",
    device: "d",
    parent: null,
    request: "r",
    code: "c",
    made: Date.now(),
    house: false,
    reel: null,
    picture: null,
    plate: null,
    secs: 60,
    ...more,
  });

test("a board holds each name once, at its best, and a tie goes to whoever was first", () => {
  const s = at(fresh());
  add(s, "g");
  for (const [n, v] of [
    ["Mia", 10],
    ["Leo", 30],
    ["Mia", 40],
    ["Ana", 40],
    ["Leo", 5],
    ["Mia", 12],
  ] as const) {
    s.addScore("g", n, v, "d");
    Bun.sleepSync(2);
  }
  expect(s.board("g").map((r) => [r.name, r.score])).toEqual([
    ["Mia", 40],
    ["Ana", 40],
    ["Leo", 30],
  ]);
  expect(s.tops().g).toMatchObject({ name: "Mia", score: 40 });
  expect(s.names()[0]).toBe("Mia");
});

test("a game that shipped stays, whoever asks", () => {
  const s = at(fresh());
  add(s, "shipped", { house: true });
  s.addScore("shipped", "Mia", 7, "d");
  expect(s.takeDown("shipped", "d")).toBe(false);
  expect(s.board("shipped").length).toBe(1);
});

test("a year of play still answers at once", () => {
  const s = at(fresh());
  add(s, "g");
  s.db.transaction(() => {
    for (let i = 0; i < 40_000; i++) s.addScore("g", `Player ${i % 9}`, (i * 7919) % 100_000, "d");
  })();
  const t = performance.now();
  expect(s.board("g").length).toBe(9);
  s.tops();
  expect(performance.now() - t).toBeLessThan(150);
});

test("a game keeps the kit it was made with, and kits nobody uses go", () => {
  const dir = fresh(),
    s = at(dir);
  add(s, "old");
  add(s, "house", { house: true });
  s.db.query("INSERT INTO kits VALUES ('k1', 'an older kit'), ('k0', 'nobody uses this')").run();
  s.db.query("UPDATE games SET kit = 'k1'").run();
  s.close();
  const again = at(dir);
  add(again, "house", { house: true, title: "New title" });
  add(again, "old", { title: "Someone else's id" });
  expect(again.source("old")!.kit).toBe("an older kit");
  expect(again.game("old")!.title).toBe("old");
  expect(again.game("house")!.title).toBe("New title");
  expect(again.source("house")!.kit).not.toBe("an older kit");
  expect((again.db.query("SELECT hash FROM kits ORDER BY hash").all() as any[]).map((r) => r.hash).sort()).toEqual(["k1", KIT_HASH].sort());
});

test("three copies are kept, and each opens", () => {
  const dir = fresh(),
    s = at(dir);
  add(s, "g");
  for (let i = 0; i < 5; i++) {
    s.copy();
    Bun.sleepSync(3);
  }
  expect(readdirSync(join(dir, "copies")).length).toBe(3);
  const d = new Database(join(dir, "copies", s.copies()[0]), { readonly: true });
  expect((d.query("SELECT id FROM games").all() as any[]).length).toBe(1);
  d.close();
});

test("a copy is made on the hour, with what has happened since", async () => {
  const s = openStore(fresh(), 60);
  open.push(s);
  const first = s.copies()[0];
  add(s, "g");
  for (let i = 0; i < 50 && s.copies()[0] === first; i++) await Bun.sleep(10);
  const d = new Database(join(dirs.at(-1)!, "copies", s.copies()[0]), { readonly: true });
  expect(d.query("SELECT id FROM games").all()).toEqual([{ id: "g" }]);
  d.close();
});

test("copies made while the clock was wrong are the first to go", () => {
  const dir = fresh();
  mkdirSync(join(dir, "copies"), { recursive: true });
  for (let i = 1; i <= 3; i++) writeFileSync(join(dir, "copies", `arcade-${Date.now() + i * 1e9}.db`), "from the future");
  const s = at(dir); // makes one as it opens, since those three say nothing of the last hour
  expect(readdirSync(join(dir, "copies")).length).toBe(3);
  Bun.sleepSync(3);
  s.copy();
  expect(
    s
      .copies()
      .slice(0, 2)
      .every((c) => Number(c.match(/\d+/)![0]) <= Date.now()),
  ).toBe(true);
});

test("a build that ended long ago is forgotten, and one that didn't is not", () => {
  const s = at(fresh()),
    old = Date.now() - 20 * 24 * 3_600_000;
  for (const [id, state, made] of [
    ["a", "ready", old],
    ["b", "failed", Date.now()],
    ["c", "queued", old],
  ] as const)
    s.saveJob({ id, state, made } as any);
  s.tidy();
  expect(
    s
      .jobs()
      .map((j) => j.id)
      .sort(),
  ).toEqual(["b", "c"]);
});

test("a save cut off by a power cut costs only that save", async () => {
  // A child process writes half a save to the disk and is killed with the journal still there.
  const dir = fresh(),
    s = at(dir);
  add(s, "g");
  s.addScore("g", "Mia", 7, "d");
  s.close();
  const child = Bun.spawn(
    [
      "bun",
      "-e",
      `
    const { Database } = require("bun:sqlite"); const d = new Database(${JSON.stringify(join(dir, "arcade.db"))});
    d.exec("PRAGMA journal_mode=TRUNCATE; PRAGMA cache_size=1; PRAGMA cache_spill=1; BEGIN;"); for (let i = 0; i < 9000; i++) d.query("INSERT INTO scores(game,name,score,device,at) VALUES ('g', 'Half a save ' || ?, 1, 'd', 1)").run(i);
    process.kill(process.pid, "SIGKILL");`,
    ],
    { stderr: "ignore" },
  );
  await child.exited;
  expect(readFileSync(join(dir, "arcade.db-journal")).length).toBeGreaterThan(0);
  const quiet = spyOn(console, "error").mockImplementation(() => {}),
    again = at(dir);
  quiet.mockRestore();
  expect(again.healed).toBeNull();
  expect(again.board("g").map((r) => r.name)).toEqual(["Mia"]);
});

test("a damaged file is put aside, and the newest sound copy takes its place", () => {
  const dir = fresh(),
    s = at(dir);
  add(s, "g");
  s.addScore("g", "Mia", 7, "d");
  s.copy();
  Bun.sleepSync(3);
  s.addScore("g", "Leo", 9, "d");
  s.close();
  const file = join(dir, "arcade.db"),
    torn = readFileSync(file);
  torn.fill(0xa5, 4096, torn.length - 4096);
  writeFileSync(file, torn);
  writeFileSync(join(dir, "copies", `arcade-${Date.now() + 1}.db`), "a newer copy, and torn too");
  const quiet = spyOn(console, "error").mockImplementation(() => {}),
    again = at(dir);
  quiet.mockRestore();
  expect(again.healed).toMatch(/^arcade-\d+\.db$/);
  expect(again.board("g").map((r) => r.name)).toEqual(["Mia"]);
  expect(readdirSync(dir).some((f) => f.startsWith("arcade.db.torn-"))).toBe(true);
});

for (const [how, lose] of [
  ["missing", (f: string) => rmSync(f)],
  ["empty", (f: string) => writeFileSync(f, "")],
  ["a database with nothing in it", (f: string) => (rmSync(f), new Database(f, { create: true }).exec("CREATE TABLE x(y)"))],
] as const)
  test(`a file that is ${how} goes back to the newest copy that has something in it`, () => {
    const dir = fresh(),
      s = at(dir);
    add(s, "g");
    s.addScore("g", "Mia", 7, "d");
    s.copy();
    s.close();
    Bun.sleepSync(3);
    writeFileSync(join(dir, "copies", `arcade-${Date.now()}.db`), ""); // newer, and worth nothing
    Bun.sleepSync(3);
    lose(join(dir, "arcade.db"));
    const quiet = spyOn(console, "error").mockImplementation(() => {}),
      again = at(dir);
    expect(quiet).toHaveBeenCalled(); // and says so in the log
    quiet.mockRestore();
    expect(again.board("g").map((r) => r.name)).toEqual(["Mia"]);
  });

test("the very first start is no accident, and says nothing", () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  expect(at(fresh()).healed).toBeNull();
  expect(quiet).not.toHaveBeenCalled();
  quiet.mockRestore();
});

test("a copy that can't be made stops nothing else", () => {
  const dir = fresh();
  mkdirSync(join(dir, "copies", "unfinished", "in the way"), { recursive: true }); // as a full disk would be
  const quiet = spyOn(console, "error").mockImplementation(() => {}),
    s = at(dir);
  expect(quiet).toHaveBeenCalled();
  quiet.mockRestore();
  add(s, "g");
  expect(s.game("g")).not.toBeNull();
  expect(s.copies()).toEqual([]);
});
