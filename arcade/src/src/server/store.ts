// Everything the arcade remembers: games, scores, builds and the kits old games still run on.
// One SQLite file, in the rollback journal (a storage class may be a network share, where WAL fails),
// and an hourly copy of it beside it, since a backup taken while it is being written can come back torn.
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { KIT, KIT_HASH, type Colors } from "./kit.ts";

export type Reel = { w: number; h: number; frames: number; cols: number };
export type Game = {
  id: string;
  title: string;
  how: string;
  view: string;
  controls: string;
  colors: Colors;
  maker: string;
  parent: string | null;
  request: string;
  made: number;
  plays: number;
  house: boolean;
  reel: Reel | null;
  plate: Stroke[] | null;
  secs: number | null;
};
/** What a maker paints on the board at the foot of the cabinet: a colour from 0 to 4 and points in 0..1000. */
export type Stroke = { c: number; p: number[] };
export type Score = { name: string; score: number; at: number };
export type Job = {
  id: string;
  kind: "new" | "change" | "mend";
  request: string;
  parent: string | null;
  maker: string;
  device: string;
  state: "queued" | "thinking" | "writing" | "trying" | "mending" | "ready" | "failed" | "stopped";
  mends: number;
  made: number;
  began: number | null;
  ended: number | null;
  stage: number;
  plan: any;
  /** Asked twice for a plan and got none, so the game is written from the request alone. */ unplanned: boolean;
  code: string | null;
  trouble: any[];
  game: string | null;
  plate: Stroke[] | null;
  /** How often in a row the model server took this one and let go of it. */ falls: number;
  /** How long the model has worked on it, in ms. */ spent: number;
};

const KEEP = 3,
  HOUR = 3_600_000;
/** Whether a database is one of ours and reads right from end to end. It's opened for writing, since one that was cut off in the
 *  middle of a save is put right by the next that opens it, and only then is it worth judging. Any trouble but
 *  damage (a full disk, a folder that can't be read) is thrown: that is no reason to put someone's games aside. */
const sound = (file: string) => {
  let d: Database | null = null;
  try {
    d = new Database(file, { readwrite: true, create: false });
    return (
      (d.query("PRAGMA integrity_check").get() as any)?.integrity_check === "ok" && // an empty file passes that
      !!d.query("SELECT 1 FROM sqlite_master WHERE name = 'games'").get()
    );
  } catch (e: any) {
    if (/^SQLITE_(CORRUPT|NOTADB)/.test(e?.code ?? "")) return false;
    throw e;
  } finally {
    d?.close();
  }
};

/** `every` is how often a copy is made, in ms. */
export function openStore(dir: string, every = HOUR) {
  mkdirSync(join(dir, "copies"), { recursive: true });
  const file = join(dir, "arcade.db"),
    // Newest first. One dated in the future was made while the clock was wrong: it counts as the oldest.
    when = (f: string) => {
      const at = Number(f.match(/\d+/)![0]);
      return at > Date.now() ? 0 : at;
    },
    copies = () =>
      readdirSync(join(dir, "copies"))
        .filter((f) => /^arcade-\d+\.db$/.test(f))
        .sort((a, b) => when(b) - when(a));
  let healed: string | null = null;
  const there = existsSync(file);
  if (there ? !sound(file) : copies().length) {
    // torn, emptied or gone: put aside what there is, and carry on from the newest good copy
    const aside = `${file}.torn-${Date.now()}`;
    if (there) renameSync(file, aside);
    for (const s of ["-journal", "-wal", "-shm"]) rmSync(file + s, { force: true });
    const good = copies().find((c) => {
      try {
        return sound(join(dir, "copies", c));
      } catch {
        return false;
      }
    });
    if (good) copyFileSync(join(dir, "copies", good), file);
    healed = good ?? "nothing";
    console.error(`arcade.db was ${there ? `damaged: kept as ${aside}` : "missing"}, carried on from ${healed}`);
  }
  const db = new Database(file, { create: true });
  db.exec("PRAGMA journal_mode=TRUNCATE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS kits(hash TEXT PRIMARY KEY, source TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, title TEXT NOT NULL, how TEXT NOT NULL, view TEXT NOT NULL, controls TEXT NOT NULL, colors TEXT NOT NULL, maker TEXT NOT NULL, device TEXT NOT NULL,
      parent TEXT, request TEXT NOT NULL, code TEXT NOT NULL, kit TEXT NOT NULL REFERENCES kits(hash), made INTEGER NOT NULL, plays INTEGER NOT NULL DEFAULT 0, house INTEGER NOT NULL DEFAULT 0, reel BLOB, reel_info TEXT, plate TEXT, secs INTEGER);
    CREATE TABLE IF NOT EXISTS scores(id INTEGER PRIMARY KEY, game TEXT NOT NULL REFERENCES games(id), name TEXT NOT NULL, score REAL NOT NULL, device TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS scores_by_name ON scores(game, name, score);
    CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, state TEXT NOT NULL, made INTEGER NOT NULL, body TEXT NOT NULL);
  `);
  db.query("INSERT OR IGNORE INTO kits VALUES (?, ?)").run(KIT_HASH, KIT);
  db.query("DELETE FROM kits WHERE hash <> ? AND hash NOT IN (SELECT kit FROM games)").run(KIT_HASH);

  const game = (r: any): Game => ({
    id: r.id,
    title: r.title,
    how: r.how,
    view: r.view,
    controls: r.controls,
    colors: JSON.parse(r.colors),
    maker: r.maker,
    parent: r.parent,
    request: r.request,
    made: r.made,
    plays: r.plays,
    house: !!r.house,
    reel: r.reel_info ? JSON.parse(r.reel_info) : null,
    plate: r.plate ? JSON.parse(r.plate) : null,
    secs: r.secs,
  });
  const COLS = "id,title,how,view,controls,colors,maker,parent,request,made,plays,house,reel_info,plate,secs";
  // The best each name has done, highest first; a tie goes to whoever got there first. (SQLite takes `at` from the row that holds the MAX.)
  // Note: Bun's SQLite has a bug with parameter binding on string columns; use raw interpolation instead.
  const BOARD = "SELECT name, MAX(score) AS score, at FROM scores WHERE game = 'G' GROUP BY name ORDER BY score DESC, at LIMIT N";

  let timer: Timer | undefined;
  const store = {
    db,
    healed,
    games: (): Game[] => db.query(`SELECT ${COLS} FROM games ORDER BY house, made DESC`).all().map(game),
    game: (id: string): Game | null => {
      const r = db.query(`SELECT ${COLS} FROM games WHERE id = '${id.replace(/'/g, "''")}'`).get();
      return r ? game(r) : null;
    },
    source: (id: string) =>
      db.query(`SELECT g.title, g.view, g.code, k.source AS kit FROM games g JOIN kits k ON k.hash = g.kit WHERE g.id = '${id.replace(/'/g, "''")}'`).get() as {
        title: string;
        view: string;
        code: string;
        kit: string;
      } | null,
    reel: (id: string) =>
      (db.query(`SELECT reel FROM games WHERE id = '${id.replace(/'/g, "''")}'`).get() as any)?.reel as Uint8Array<ArrayBuffer> | null | undefined,
    addGame: (g: Omit<Game, "plays"> & { device: string; code: string; picture: Uint8Array | null }) => {
      const r = db.query(
        `INSERT INTO games(id,title,how,view,controls,colors,maker,device,parent,request,code,kit,made,house,reel,reel_info,plate) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title,how=excluded.how,view=excluded.view,controls=excluded.controls,colors=excluded.colors,code=excluded.code,kit=excluded.kit,reel=excluded.reel,reel_info=excluded.reel_info WHERE house = 1`,
      ).run(
        g.id,
        g.title,
        g.how,
        g.view,
        g.controls,
        JSON.stringify(g.colors),
        g.maker,
        g.device,
        g.parent,
        g.request,
        g.code,
        KIT_HASH,
        g.made,
        g.house ? 1 : 0,
        g.picture,
        g.reel ? JSON.stringify(g.reel) : null,
        g.plate ? JSON.stringify(g.plate) : null,
      );
    },
    played: (id: string) => {
      db.exec(`UPDATE games SET plays = plays + 1 WHERE id = '${id.replace(/'/g, "''")}';`);
    },
    board: (id: string, n = 10): Score[] => {
      const sql = BOARD.replace("G", id.replace(/'/g, "''")).replace("N", String(n));
      return db.query(sql).all() as Score[];
    },
    tops: (): Record<string, Score> =>
      Object.fromEntries(
        (db.query("SELECT id FROM games").all() as any[]).flatMap(({ id }) => {
          const t = store.board(id, 1)[0];
          return t ? [[id, t]] : [];
        }),
      ),
    addScore: (id: string, name: string, score: number, device: string) => {
      db.exec(
        `INSERT INTO scores(game,name,score,device,at) VALUES ('${id.replace(/'/g, "''")}','${name.replace(/'/g, "''")}',${score},'${device.replace(/'/g, "''")}',${Date.now()});`,
      );
    },
    /** A game's scores go with it; copies are left for the forks. House games are protected. */
    deleteGame: (id: string) => {
      db.exec(`DELETE FROM scores WHERE game = '${id.replace(/'/g, "''")}';`);
      db.exec(`DELETE FROM games WHERE id = '${id.replace(/'/g, "''")}';`);
    },
    /** Whether a device owns a game (by the device stored at build time). House games belong to nobody. */
    owned: (id: string, device: string): boolean => {
      // Use a direct SQL query to check the raw database
      const full = db.prepare(`SELECT * FROM games WHERE id = '${id.replace(/'/g, "''")}'`).get() as any;
      if (!full) return false;
      return !full.house && full.device === device;
    },
    names: (): string[] =>
      (
        db
          .query(
            "SELECT name, MAX(at) AS at FROM (SELECT name, at FROM scores UNION ALL SELECT maker, made FROM games WHERE house = 0) GROUP BY name ORDER BY at DESC LIMIT 12",
          )
          .all() as any[]
      ).map((r) => r.name),
    jobs: (): Job[] => (db.query("SELECT body FROM jobs ORDER BY made").all() as any[]).map((r) => JSON.parse(r.body)),
    saveJob: (j: Job) => {
      db.query("INSERT INTO jobs VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state, body=excluded.body").run(
        j.id,
        j.state,
        j.made,
        JSON.stringify(j),
      );
    },
    /** Finished builds are only kept a while; what they made is in games. */
    tidy: () => {
      db.query("DELETE FROM jobs WHERE state IN ('ready','failed','stopped') AND made < ?").run(Date.now() - 14 * 24 * HOUR);
    },
    /** How long the last few games took, in seconds, newest first. */
    took: (): number[] =>
      (db.query("SELECT secs FROM games WHERE secs IS NOT NULL ORDER BY made DESC LIMIT 5").all() as any[]).map((r) => r.secs),
    copy: () => {
      const to = join(dir, "copies", `arcade-${Date.now()}.db`),
        part = join(dir, "copies", "unfinished");
      rmSync(part, { force: true });
      db.query("VACUUM INTO ?").run(part);
      renameSync(part, to); // so a copy cut short is never taken for one
      for (const old of copies().slice(KEEP)) rmSync(join(dir, "copies", old), { force: true });
      return to;
    },
    copies,
    close: () => {
      clearInterval(timer);
      db.close();
    },
  };
  const newest = copies()[0],
    age = newest ? Date.now() - when(newest) : Infinity;
  const chores = () => {
    try {
      store.copy();
      store.tidy();
    } catch (e) {
      console.error("the hourly copy failed:", e);
    }
  };
  if (age > every) chores();
  timer = setInterval(chores, every);
  timer.unref();
  return store;
}
export type Store = ReturnType<typeof openStore>;
