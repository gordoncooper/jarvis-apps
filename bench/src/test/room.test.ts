// done() skips answers cut off at the token limit (end==='length') and includes finished ones.
// This means truncated answers are re-asked next run while finished ones are not.
import { describe, expect, test } from 'bun:test';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Runner } from '../src/server/runner';
import { Store } from '../src/server/store';

const tidily = (body: (opts: { dir: string; store: Store; runner: Runner }) => Promise<void>) =>
  async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bench-room-'));
    const store = new Store(dir), runner = new Runner(store, 10);
    try {
      await body({ dir, store, runner });
    } finally {
      await runner.halt(true);
      store.close();
      rmSync(dir, { recursive: true });
    }
  };

describe('done()', () => {
  test(
    'an answer cut off at the token limit (end===length) is excluded so it is re-asked next run',
    tidily(async ({ store, runner }) => {
      await store.addRun('baseline', 'x/Test-9B', { id: 1, vision: false });
      store.addAnswer({ run: 1, hash: 'abc', pass: 1, text: 'short', calls: [], end: 'length', thought: 100, fail: null, ms: 50, tokens: 10, at: Date.now() });
      const doneKeys = runner.done([1]);
      expect(doneKeys.has('1/abc/1')).toBe(false);
    }),
    10_000,
  );

  test(
    'a finished answer is included so it is not re-asked on the next run',
    tidily(async ({ store, runner }) => {
      await store.addRun('baseline', 'x/Test-9B', { id: 1, vision: false });
      store.addAnswer({ run: 1, hash: 'def', pass: 1, text: 'some text', calls: [], end: 'stop', thought: 50, fail: null, ms: 30, tokens: 5, at: Date.now() });
      const doneKeys = runner.done([1]);
      expect(doneKeys.has('1/def/1')).toBe(true);
    }),
    10_000,
  );
});
