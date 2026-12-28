// Room for an answer: 0.1.1 doubled it, so what was cut off before is asked again, and what's cut off now is kept.
import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Bench } from '../src/server/bench';
import { Runner } from '../src/server/runner';
import { Store, type AnswerRow } from '../src/server/store';
import { MOST } from '../src/server/timing';
import { TASKS } from '../src/tasks';
import { TASTE } from '../src/tasks/taste';
import { standIn } from './standin';

const folder = async (body: (dir: string) => Promise<void> | void) => {
  const dir = mkdtempSync(join(tmpdir(), 'bench-room-'));
  try { await body(dir); } finally { rmSync(dir, { recursive: true }); }
};

test('opened for the first time since, it drops what was cut off and keeps every answer that finished', () => folder((dir) => {
  const answer = (hash: string, end: string, fail: AnswerRow['fail'] = null): AnswerRow =>
    ({ run: 1, hash, pass: 1, text: '', calls: [], end, thought: 9, fail, ms: 1, tokens: 4096, at: 1 });
  const kept = () => { const s = new Store(dir), hashes = s.answered(1).map((a) => a.hash); s.close(); return hashes.sort(); };
  const old = new Store(dir);
  for (const a of [answer('cut', 'length'), answer('done', 'stop'), answer('refused', 'no', 'refused'), answer('tool', 'tool_calls')]) old.addAnswer(a);
  old.db.exec('pragma user_version = 0'); // as 0.1.0 left it
  old.close();
  expect(kept()).toEqual(['done', 'refused', 'tool']);
  const now = new Store(dir);
  now.addAnswer(answer('cut', 'length'));
  now.close();
  expect(kept()).toEqual(['cut', 'done', 'refused', 'tool']);
}));

test('an answer cut off now is kept, said to have run out of room, and not asked again', () => folder(async (dir) => {
  const server = standIn({ name: 'x/Ponders-9B', thinks: MOST, writes: 2_000_000, reads: 1e9 });
  const store = new Store(dir), runner = new Runner(store, 10), bench = new Bench(store, runner, { baseline: server.where });
  const run = async () => { await bench.start({ passes: 1, again: false }); while (store.job()!.state === 'going' || runner.now.step) await Bun.sleep(5); };
  try {
    await run();
    expect(store.answers(1).filter((a) => a.end === 'length' && !a.fail && a.thought > 0).length).toBe(TASKS.length + TASTE.length);
    const { notes } = bench.compare(1, 1).verdict;
    expect(notes.join()).toContain('ran out of room');
    expect(notes.join()).not.toContain('too long');
    const asked = server.seen.length;
    await run();
    expect(server.seen.length).toBe(asked);
  } finally { await runner.halt(true); store.close(); server.stop(); }
}), 60_000);
