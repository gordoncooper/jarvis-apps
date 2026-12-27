// The made-up house in the real Recall, for the tests: the server beside this app in the repository, in a folder of its own.
import { start } from "../../../recall/src/test/stage.ts";
import { createHouse } from "../src/server/house.ts";
import { ABOUT, NOTES, TOLD } from "./house.ts";

export async function home(env: Record<string, string> = {}, told: [number, string, string][] = TOLD) {
  const recall = await start(env), { about } = await recall.ask("/api/state");
  await recall.ask(`/api/note/${about.id}`, { text: ABOUT });
  for (const [kind, title, text] of NOTES) if (kind === "note") await recall.ask("/api/note", { text: `${title}\n\n${text}`, shelf: 2 }); else await recall.ask(`/api/file?shelf=2&name=${encodeURIComponent(title)}.md`, new Blob([`# ${title}\n\n${text.replace(/\n---\n/g, "\n\n")}`]));
  for (const [, line, heard] of told) await recall.house.call("remember", { text: line, heard });
  await recall.settle(Boolean(env.RECALL_EMBEDDINGS));
  return { recall, about: about.id as number, house: createHouse(recall.house.at), lines: async (): Promise<string[]> => (await recall.house.call("list", { source: "told to jarvis" })).structuredContent.docs.map((d: { title: string }) => d.title) };
}

// For e2e/run.mjs: where its door for the house is, until it's told to stop.
if (import.meta.main) { const { recall } = await home(); console.log(JSON.stringify({ house: recall.house.at, page: recall.url })); process.on("SIGTERM", () => { void recall.stop().then(() => process.exit(0)); }); }
