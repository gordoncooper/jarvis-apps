// Recall with stand-ins for everything around it, for a look or for browser.mjs: bun serve.ts [empty]
// Prints its address as JSON and stays until it's stopped. The model answers a few questions, and makes something up for one.

import { feed, start, web } from "./stage.ts";
import { cluster, embeddings, model } from "./stand-ins.ts";

const stand = web(), meaning = embeddings({ dims: 512, groups: [["daughter", "pip"], ["eat", "cashews", "nuts"], ["wall", "wet", "damp"], ["money", "price", "cost"]] });
const passage = (prompt: string, words: string) => { const at = prompt.indexOf(words); return at < 0 ? 0 : Number([...prompt.slice(0, at).matchAll(/number="(\d+)"/g)].at(-1)?.[1] ?? 0); };
const mind = model((prompt) => {
  const pick = (quote: string) => (passage(prompt, quote) ? [{ passage: passage(prompt, quote), quote }] : []);
  if (/Question: .*tucks.*nylon/i.test(prompt)) return [...pick("Nylon and polyester are slippery and need five."), { passage: 1, quote: "Nylon needs nine, and a licence." }];
  if (/Question: .*adult subs.*2026/i.test(prompt)) return pick("Agreed adult £92, family £150, junior £20");
  if (/Question: .*E04.*boathouse/i.test(prompt)) return pick("Condensate cannot get away: the trap is full or the pipe is frozen");
  return [];
}, { delay: 15, hold: (prompt) => (/Question: .*, please\?/.test(prompt) ? 7000 : 0) }); // as when it's behind someone else's chat
meaning.never = "numbat";
/** Whoever calls from this address is the made-up app `planner`. */
const around = cluster([{ ns: "app-planner", ip: "127.0.0.11" }]);
const recall = await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url, RECALL_EMBEDDINGS: meaning.host, RECALL_MODEL: mind.host, RECALL_CLUSTER: around.host });
if (process.argv[2] !== "empty") await feed(recall, stand, true);
console.log(JSON.stringify({ url: recall.url, apps: recall.apps.at, house: recall.house.at, write: recall.write.at, web: stand.url }));
const stop = async () => { await recall.stop(); process.exit(0); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);
