/** The Library's own words for core.py: one JSON question a line on stdin, one answer a line on stdout. */
import { createInterface } from 'node:readline';
import { readCluster } from '../src/cluster.js';
import { choose, entryText, fit, move, starts } from '../src/entry.js';

for await (const line of createInterface({ input: process.stdin })) {
  const { items, shelf, add, start, update } = JSON.parse(line);
  const env = readCluster({ fetchedAt: '2026-01-01T00:00:00Z', items });
  const copy = env.apps.find((each) => each.name === update);
  const app = shelf.find((each) => each.name === (add ?? copy.folder));
  const choices = add && choose(app, env, shelf, start === undefined ? {} : { start });
  console.log(JSON.stringify(add ? { key: choices.key, text: entryText(app, choices), says: fit(app, env, shelf).says, starts: starts(app).map((each) => each.name), apps: env.apps }
    : move(copy, app, env, shelf)));
}
