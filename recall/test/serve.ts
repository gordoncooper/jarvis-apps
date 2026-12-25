// Recall with stand-ins for everything around it, for a look or for browser.mjs: bun serve.ts [empty]
// Prints its address as JSON and stays until it's stopped. The model answers a few questions, and adds something of its own to one.

import { feed, start, web } from "./stage.ts";
import { embeddings, model } from "./stand-ins.ts";

const stand = web(), meaning = embeddings({ dims: 512, groups: [["daughter", "pip"], ["eat", "cashews", "nuts"], ["wall", "wet", "damp"], ["money", "price", "cost"]] });
const passage = (prompt: string, words: string) => { const at = prompt.indexOf(words); return at < 0 ? 0 : Number([...prompt.slice(0, at).matchAll(/number="(\d+)"/g)].at(-1)?.[1] ?? 0); };
const mind = model((prompt) => {
  const say = (quote: string, words: string) => (passage(prompt, quote) ? [{ passage: passage(prompt, quote), quote, say: words }] : []);
  if (/Question: .*tucks.*nylon/i.test(prompt)) return [...say("Nylon and polyester are slippery and need five.", "Nylon and polyester need five."), ...say("Agreed adult £92", "Nylon needs nine, and a licence.")];
  if (/Question: .*adult subs.*2026/i.test(prompt)) return say("Agreed adult £92, family £150, junior £20", "Adults pay £192 this year.");
  if (/Question: .*E04.*boathouse/i.test(prompt)) return say("Condensate cannot get away: the trap is full or the pipe is frozen", "E04 means that the condensate can't get away, because the trap is full or the pipe is frozen.");
  return [];
}, { delay: 15 });
const recall = await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url, RECALL_EMBEDDINGS: meaning.host, RECALL_MODEL: mind.host });
if (process.argv[2] !== "empty") await feed(recall, stand, true);
console.log(JSON.stringify({ url: recall.url, mcp: recall.mcp, web: stand.url }));
const stop = async () => { await recall.stop(); process.exit(0); };
process.on("SIGTERM", stop); process.on("SIGINT", stop);
