// The model that turns text into meaning, behind the env's `embeddings`, under the name every such server gives it.

import { EMBEDDINGS, MAX_DIMS } from "./config.ts";
import { dot, unit } from "./meaning.ts";

export class NoAnswer extends Error { constructor(message: string, readonly status = 0) { super(message); } }

// Models disagree on how a question is told from a text, and one asked the wrong way finds half as much. The env may
// change the model behind the name, so Recall tries these on a few questions it knows the answers to.
export const STYLES = [
  (q: string) => q,
  (q: string) => `Instruct: Given a search query, retrieve relevant passages that answer the query\nQuery:${q}`,
  (q: string) => `query: ${q}`,
  (q: string) => `task: search result | query: ${q}`,
];
const KNOWN: [question: string, text: string][] = [
  ["what is my daughter allergic to", "Pip\n\nCashews and pistachios, never. The pen is in the blue pouch by the door."],
  ["why won't the computer turn on", "Old laptop\n\nIt was the coin cell on the board, flat after six years. Boots fine with a new one."],
  ["who decides when the vote is tied", "Constitution › Meetings\n\nIf the numbers for and against are equal, the Chair has a second say."],
  ["how long can the heating be left off", "Tenancy › Winter\n\nFrom November the thermostat stays at 12 degrees or more, or pipes may burst."],
  ["cheapest way to get to the island by car", "Ferry prices\n\nA vehicle and driver is 41 each way midweek, 58 on Saturdays. Foot passengers 9."],
  ["where is the retry limit set", "transport.py\n\nBACKOFF_LONGEST_S = 300  # never wait more than five minutes"],
  ["fix for a dripping tap", "Kitchen\n\nNew ceramic cartridge, 18 mm. Turn off under the sink first. Took twenty minutes."],
  ["removing old measurements to save disk space", "Configuration › Retention\n\nraw_days: how long single samples are kept before they become hourly averages."],
  ["is there somewhere to leave the dog", "Guest house\n\nPets are welcome in the garden rooms; there are kennels a mile up the lane."],
  ["when do I have to renew the insurance", "Policy\n\nCover runs from 1 March for twelve months. A letter comes three weeks before it ends."],
];

export async function embed(texts: string[], ms: number): Promise<Float32Array[]> {
  let res: Response;
  try {
    res = await fetch(`${EMBEDDINGS}/v1/embeddings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "embeddings", input: texts }), signal: AbortSignal.timeout(ms) });
  } catch (error) { throw new NoAnswer(`the embeddings server doesn't answer: ${(error as Error).message}`); }
  if (!res.ok) throw new NoAnswer(`the embeddings server answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`, res.status);
  const body = (await res.json().catch(() => null)) as { data?: { index?: number; embedding: number[] }[] } | null;
  const out: Float32Array[] = [];
  body?.data?.forEach((d, i) => { if (Array.isArray(d?.embedding) && d.embedding.length && d.embedding.every(Number.isFinite)) out[d.index ?? i] = unit(d.embedding, MAX_DIMS); });
  if (out.length !== texts.length || out.includes(undefined as never)) throw new NoAnswer("the embeddings server answered with something else");
  return out;
}

export type Scale = { style: number; far: number; near: number };

/**
 * Meets a model: which of STYLES it tells the right text by best, and how near two things that have nothing to do with
 * each other lie to it, and two that belong together. Every model has its own numbers for that.
 */
export async function meet(): Promise<Scale> {
  const texts = await embed(KNOWN.map((k) => k[1]), 60_000);
  let best: Scale & { sum: number } | null = null, plain = 0;
  for (const [i, asked] of STYLES.entries()) {
    const questions = await embed(KNOWN.map((k) => asked(k[0])), 60_000);
    let sum = 0, far = 0, near = 0;
    questions.forEach((q, right) => {
      const all = texts.map((t) => dot(q, t)), others = all.filter((_, n) => n !== right);
      const mean = others.reduce((a, b) => a + b, 0) / others.length, spread = Math.sqrt(others.reduce((a, b) => a + (b - mean) ** 2, 0) / others.length);
      sum += Math.min(6, (all[right] - mean) / Math.max(spread, 1e-4)) / KNOWN.length;
      far += mean / KNOWN.length;
      near += all[right] / KNOWN.length;
    });
    if (!i) plain = sum;
    // The plain question stays unless another is clearly better: ten questions can't tell close ones apart.
    if (!best || (sum > best.sum && sum > plain + 0.25)) best = { style: i, far, near: Math.max(near, far + 0.02), sum };
  }
  const { style, far, near } = best!;
  return { style, far, near };
}
