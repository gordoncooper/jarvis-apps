// Prints what the model is asked, word for word, to try a new model by hand or to see what a change to kit.md does.
//   bun tools/ask.ts plan "<request>"
//   bun tools/ask.ts game "<request>" [plan.json] [tokens the model holds, 32768 if not said]     the plan is the model's own answer to the first
//   bun tools/ask.ts mend <game.js> "<what went wrong>" [line]
// Then: node tools/try.mjs <what it wrote>.js
import { readFileSync } from "node:fs";
import { kit } from "../src/server/kit.ts";
import type { Message } from "../src/server/model.ts";
import { askGame, askMend, askPlan, readPlan, weigh } from "../src/server/prompt.ts";

const [what, first = "", second, third] = process.argv.slice(2);
const read = (file: string) => readFileSync(file, "utf8");
const asks: Record<string, () => Message[]> = {
  plan: () => askPlan(first),
  game: () => askGame(first, second ? readPlan(read(second), first, kit.near) : null, Number(third ?? 32_768)),
  mend: () => askMend(read(first), [{ kind: "crash", message: second ?? "It broke.", line: Number(third) || null }], 1),
};
if (!asks[what]) {
  console.error("plan, game or mend");
  process.exit(1);
}
const messages = asks[what]();
for (const m of messages) console.log(`<<< ${m.role.toUpperCase()} >>>\n${m.content}\n`);
console.error(`about ${weigh(messages)} tokens`);
