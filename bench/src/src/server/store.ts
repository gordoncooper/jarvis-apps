// What is kept: every run and every answer. Marks aren't: they're worked out from the answers, so a mended check
// marks old runs again too.
import { Database } from 'bun:sqlite';
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { OwnTask } from '../shared/own';
import type { SeatName } from '../shared/state';
import type { ModelFacts, Size, ToolCall } from '../shared/types';

export interface RunRow { id: number; seat: SeatName; where: string; model: ModelFacts; started: number; ended: number | null }
export interface AnswerRow {
  run: number; hash: string; pass: number;
  text: string; calls: ToolCall[]; end: string;
  /** Characters of thinking before the answer. */
  thought: number;
  /** Why there's no answer: it was too long, or the server refused it, in which case `end` holds what it said. */
  fail: 'too long' | 'refused' | null;
  ms: number; tokens: number | null; at: number;
}
export interface TimingRow {
  run: number; size: string; turn: 'new' | 'then'; round: number;
  /** Seconds to the first word, of which thinking; words a second after it. */
  first: number; thinking: number; pace: number; words: number;
  read: number | null; remembered: number | null;
  /** From this side of the network, or by the server's own clock when the answer was held back; else why there's no time. */
  clock: 'felt' | 'server' | 'too long' | 'refused';
  ms: number; at: number;
}
export interface Job { runs: number[]; passes: number; state: 'going' | 'stopped' | 'done'; note: string; started: number }
/** Which of two runs was picked, by id. The pair is kept smaller id first, whichever way round it's being compared. */
export interface Pick { hash: string; a: number; b: number; pick: number | null; at: number }

const SCHEMA = `
create table if not exists runs (id integer primary key, seat text not null, place text not null, model text not null, started integer not null, ended integer);
create table if not exists answers (
  run integer not null, hash text not null, pass integer not null, text text not null, calls text not null, end text not null,
  thought integer not null, fail text, ms real not null, tokens integer, at integer not null, primary key (run, hash, pass)) without rowid;
create table if not exists timings (
  run integer not null, size text not null, turn text not null, round integer not null, first real not null, thinking real not null,
  pace real not null, words integer not null, read integer, remembered integer, clock text not null, ms real not null, at integer not null,
  primary key (run, size, turn, round)) without rowid;
create table if not exists picks (hash text not null, a integer not null, b integer not null, pick integer, at integer not null, primary key (hash, a, b)) without rowid;
create table if not exists own (id integer primary key, prompt text not null unique, holds text not null, lacks text not null);
create table if not exists job (id integer primary key check (id = 1), job text not null);
`;
const COPIES = 3;

/** What SQLite says of a file that isn't a whole database. Anything else, a lock say, is no reason to touch the file. */
const UNREADABLE = ['SQLITE_CORRUPT', 'SQLITE_NOTADB'];

export class Store {
  readonly db: Database;
  private readonly file: string;
  private changed: boolean;

  constructor(private readonly dir: string) {
    mkdirSync(join(dir, 'copies'), { recursive: true });
    this.file = join(dir, 'bench.db');
    this.db = this.open();
    // A volume may be a network share, where write-ahead logging doesn't work; one writer doesn't need it.
    this.db.exec('pragma journal_mode = truncate; pragma synchronous = full;');
    this.db.exec(SCHEMA);
    // Before 0.1.1 an answer had half the room. One that was cut off then goes, so that it's asked again.
    if ((this.db.query('pragma user_version').get() as { user_version: number }).user_version < 1) {
      this.db.exec("begin; delete from answers where end = 'length' and fail is null; pragma user_version = 1; commit;");
    }
    const newest = this.copies().at(-1);
    this.changed = !newest || statSync(this.file).mtimeMs > statSync(join(dir, 'copies', newest)).mtimeMs;
  }

  /** The database, or its newest good copy if a restore or a crash left it unreadable. The bad file is kept beside it. */
  private open(): Database {
    const copies = this.copies().reverse();
    for (const copy of [null, ...copies]) {
      if (copy) {
        console.error(`bench.db can't be read: going back to ${copy}`);
        let n = Date.now();
        while (existsSync(`${this.file}.unreadable-${n}`)) n++;
        for (const end of ['', '-journal']) if (existsSync(this.file + end)) renameSync(this.file + end, `${this.file}.unreadable-${n}${end}`);
        copyFileSync(join(this.dir, 'copies', copy), this.file);
      }
      const db = this.whole(copies.length > 0);
      if (db) return db;
    }
    throw new Error(`${this.file} can't be read, and there's no good copy beside it`);
  }
  private whole(hadOne: boolean): Database | null {
    let db: Database | undefined;
    try {
      db = new Database(this.file, { create: true });
      db.exec('pragma busy_timeout = 15000');
      const sound = (db.query('pragma quick_check').get() as { quick_check: string }).quick_check === 'ok';
      // An empty file is a sound database, but not ours if there are copies of one that wasn't empty.
      if (sound && (!hadOne || db.query("select 1 from sqlite_master where name = 'runs'").get())) return db;
    } catch (e) {
      if (!UNREADABLE.some((c) => String((e as { code?: string }).code).startsWith(c))) throw e;
    }
    db?.close();
    return null;
  }
  private copies = () => readdirSync(join(this.dir, 'copies')).filter((f) => /^bench-.*\.db$/.test(f)).sort();

  /** A copy that's whole whatever the backup catches the live file doing. Nothing new, no copy. */
  copy(now = new Date()): void {
    if (!this.changed) return;
    const name = `bench-${now.toISOString().slice(0, 19).replace(/[-:]/g, '')}.db`, to = join(this.dir, 'copies', name);
    // A copy that failed, or was cut off, would keep its room for good, and a full volume needs it back.
    const tidy = () => { for (const f of readdirSync(join(this.dir, 'copies'))) if (f.includes('.part')) rmSync(join(this.dir, 'copies', f)); };
    tidy();
    try { this.db.query('vacuum into ?').run(`${to}.part`); } catch (e) { tidy(); throw e; }
    renameSync(`${to}.part`, to);
    this.changed = false;
    for (const old of this.copies().slice(0, -COPIES)) rmSync(join(this.dir, 'copies', old));
  }
  close() { this.db.close(); }

  private write(sql: string, ...values: (string | number | null)[]) { this.changed = true; return this.db.query(sql).run(...values); }

  runs = (): RunRow[] => (this.db.query('select * from runs order by id desc').all() as any[]).map(readRun);
  run = (id: number): RunRow | null => { const r = this.db.query('select * from runs where id = ?').get(id) as any; return r && readRun(r); };
  addRun(seat: SeatName, where: string, model: ModelFacts, now = Date.now()): number {
    return Number(this.write('insert into runs (seat, place, model, started) values (?, ?, ?, ?)', seat, where, JSON.stringify(model), now).lastInsertRowid);
  }
  /** Facts a router only gives once the model is loaded. */
  learn(id: number, model: ModelFacts) { this.write('update runs set model = ? where id = ?', JSON.stringify(model), id); }
  endRun(id: number, now = Date.now()) { this.write('update runs set ended = ? where id = ?', now, id); }

  answers = (run: number): AnswerRow[] => (this.db.query('select * from answers where run = ?').all(run) as any[]).map((r) => ({ ...r, calls: JSON.parse(r.calls) }));
  /** Which questions have an answer, without the answers. */
  answered = (run: number) => this.db.query('select hash, pass from answers where run = ?').all(run) as { hash: string; pass: number }[];
  tally = (run: number) => this.db.query('select count(*) answered, coalesce(max(pass), 0) passes from answers where run = ?').get(run) as { answered: number; passes: number };
  /** Milliseconds one answer, and one timing with its follow-up, have taken on average. */
  spent(run: number): { answer: number | null; speed: number | null } {
    return this.db.query(`select (select avg(ms) from answers where run = ?1 and fail is null) answer,
      (select 2 * avg(ms) from timings where run = ?1 and clock in ('felt', 'server')) speed`).get(run) as { answer: number | null; speed: number | null };
  }
  /** What this run's server has answered, soonest first: questions, and the lengths it was timed at. */
  quickest(run: number): { hashes: string[]; sizes: Size[] } {
    const all = <T>(sql: string) => this.db.query(sql).values(run).map((r) => r[0] as T);
    return { hashes: all('select hash from answers where run = ? and fail is null order by ms'), sizes: all("select size from timings where run = ? and clock in ('felt', 'server') order by ms") };
  }
  addAnswer(a: AnswerRow) {
    this.write('insert or replace into answers values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      a.run, a.hash, a.pass, a.text, JSON.stringify(a.calls), a.end, a.thought, a.fail, a.ms, a.tokens, a.at);
  }
  /** Take back what was kept about one question, so that it's asked again. */
  forget(q: { run: number; hash: string; pass: number } | { run: number; size: string; round: number }) {
    if ('hash' in q) this.write('delete from answers where run = ? and hash = ? and pass = ?', q.run, q.hash, q.pass);
    else this.write('delete from timings where run = ? and size = ? and round = ?', q.run, q.size, q.round);
  }

  timings = (run: number) => this.db.query('select * from timings where run = ?').all(run) as TimingRow[];
  addTimings(rows: TimingRow[]) {
    this.db.transaction(() => {
      for (const t of rows) {
        this.write('insert or replace into timings values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          t.run, t.size, t.turn, t.round, t.first, t.thinking, t.pace, t.words, t.read, t.remembered, t.clock, t.ms, t.at);
      }
    })();
  }

  picks = (a: number, b: number) => this.db.query('select * from picks where a = ? and b = ?').all(Math.min(a, b), Math.max(a, b)) as Pick[];
  addPick(p: Pick) { this.write('insert or replace into picks values (?, ?, ?, ?, ?)', p.hash, Math.min(p.a, p.b), Math.max(p.a, p.b), p.pick, p.at); }

  own = (): OwnTask[] => (this.db.query('select * from own order by id').all() as any[])
    .map((r) => ({ id: r.id, prompt: r.prompt, holds: JSON.parse(r.holds), lacks: JSON.parse(r.lacks) }));
  /** The same prompt again is the same task with a mended check. Answers to it stay, and are marked afresh. */
  addOwn(t: Omit<OwnTask, 'id'>) {
    this.write('insert into own (prompt, holds, lacks) values (?1, ?2, ?3) on conflict (prompt) do update set holds = ?2, lacks = ?3', t.prompt, JSON.stringify(t.holds), JSON.stringify(t.lacks));
  }
  dropOwn(id: number) { this.write('delete from own where id = ?', id); }

  job(): Job | null { const r = this.db.query('select job from job where id = 1').get() as { job: string } | null; return r && JSON.parse(r.job); }
  setJob(j: Job) { this.write('insert or replace into job values (1, ?)', JSON.stringify(j)); }
}

const readRun = (r: any): RunRow => ({ id: r.id, seat: r.seat, where: r.place, model: JSON.parse(r.model), started: r.started, ended: r.ended });
