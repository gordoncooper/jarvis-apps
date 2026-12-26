// Every task's check against answers that tried to fool it.
import { describe, expect, test } from 'bun:test';
import { TASKS } from '../src/tasks';
import { KINDS, type Kind } from '../src/shared/types';
import { asAnswer } from './tried';
import { TRIED } from './answers';

for (const kind of KINDS.filter((k): k is Exclude<Kind, 'own'> => k !== 'own')) {
  describe(kind, () => {
    for (const task of TASKS.filter((t) => t.kind === kind)) {
      test(task.id, () => {
        const tried = TRIED[task.id];
        expect(tried, 'answers that tried to fool it').toBeDefined();
        for (const t of tried!.right) {
          const m = task.check(asAnswer(t));
          expect(m.ok, `right but refused (${m.why}): ${JSON.stringify(t)}`).toBe(true);
        }
        for (const t of tried!.wrong) expect(task.check(asAnswer(t)).ok, `wrong but passed: ${JSON.stringify(t)}`).toBe(false);
        expect(task.check({ text: '', calls: [] }).ok, 'an empty answer passed').toBe(false);
      });
    }
  });
}

test('ids are unique, match their kind, and every tried answer has its task', () => {
  const ids = TASKS.map((t) => t.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const t of TASKS) expect(t.id.startsWith(t.kind + '.')).toBe(true);
  for (const id of Object.keys(TRIED)) expect(ids).toContain(id);
});
test('earlier calls have ids that Mistral’s own templates take: nine letters and digits', () => {
  const ids = TASKS.flatMap((t) => t.messages.flatMap((m) => [...(m.tool_calls ?? []).map((c) => c.id), ...(m.tool_call_id ? [m.tool_call_id] : [])]));
  expect(ids.length).toBe(10);
  for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9]{9}$/);
});
