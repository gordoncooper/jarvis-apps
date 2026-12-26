// Every question as a model gets it, without its answer: for answering them cold to find the unclear ones.
//   bun tools/ask.ts [kind]              the questions, as JSON
//   bun tools/ask.ts --grade <file>      marks {"<id>": "text" | {"text": "", "calls": [["name", {…}]]}}
import { TASKS } from '../src/tasks';
import { asAnswer, type Try } from '../test/tried';

const [first, file] = Bun.argv.slice(2);
if (first === '--grade') {
  const said = (await Bun.file(file!).json()) as Record<string, Try>;
  let right = 0;
  for (const [id, t] of Object.entries(said)) {
    const task = TASKS.find((x) => x.id === id);
    const m = task ? task.check(asAnswer(t)) : { ok: false, why: 'no such task' };
    right += Number(m.ok);
    console.log(m.ok ? 'ok  ' : 'FAIL', id, m.ok ? '' : `${m.why} (wants: ${task?.want})`);
  }
  console.log(`${right} of ${Object.keys(said).length} right`);
} else {
  console.log(JSON.stringify(TASKS.filter((t) => !first || t.kind === first).map(({ id, messages, tools, image }) => ({ id, messages, tools, image })), null, 1));
}
