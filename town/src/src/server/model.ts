// One OpenAI-compatible model server, asked one thing at a time. Its name is read from it, and
// whatever extras it doesn't take are left out the next time.

import type { Thinker } from "../town/runner.ts";
import type { Ask } from "../town/think.ts";

const LIMIT_MS = 180_000;
const NAME_MS = 600_000;

/** More than any honest answer needs, with its thinking; and the same in a stream, where each token comes wrapped. */
const MOST_BYTES = 64 * 1024;
const MOST_STREAM = 4 * 1024 * 1024;

/** Models a shared server names for what they do, and which don't talk. It lists them in any order. */
const OTHER_WORK: ReadonlySet<string> = new Set(["transcribe", "speak", "embeddings", "picture"]);

/** Hands over a reply piece by piece, and no further than it's worth: a server gone wrong may never stop. */
async function* pieces(reply: Response, most: number): AsyncGenerator<Uint8Array> {
  let size = 0;
  const reader = reply.body?.getReader();
  try {
    while (reader) {
      const { value, done } = await reader.read();
      if (done) return;
      size += value.length;
      if (size > most) throw new Error("the reply went on too long");
      yield value;
    }
  } finally { await reader?.cancel().catch(() => undefined); }
}

async function readSome(reply: Response): Promise<string> {
  const parts: Uint8Array[] = [];
  for await (const part of pieces(reply, MOST_BYTES)) parts.push(part);
  return new TextDecoder().decode(Buffer.concat(parts));
}

interface Said { content?: unknown; reasoning_content?: unknown; reasoning?: unknown }
interface Chunk { choices?: { message?: Said; delta?: Said; finish_reason?: string | null }[]; error?: { message?: unknown } }

/** What the model said, and whether it thought aloud first: from a stream of events, or from a server that answers whole all the same. */
async function readAnswer(reply: Response): Promise<{ content: string; thought: boolean }> {
  let content = "";
  let thought = false;
  const take = (got: Chunk): boolean => {
    if (got.error) throw new Error(`the model's server said: ${String(got.error.message ?? "no").slice(0, 120)}`);
    const one = got.choices?.[0];
    const said = one?.delta ?? one?.message;
    if (typeof said?.content === "string") content += said.content;
    if (said?.reasoning_content || said?.reasoning) thought = true;
    if (content.length > MOST_BYTES) throw new Error("the reply went on too long");
    return Boolean(one?.finish_reason);
  };
  if (!(reply.headers.get("Content-Type") ?? "").includes("text/event-stream")) { take(JSON.parse(await readSome(reply)) as Chunk); return { content, thought }; }
  const decoder = new TextDecoder();
  let rest = "";
  let whole = false;
  for await (const part of pieces(reply, MOST_STREAM)) {
    const lines = (rest + decoder.decode(part, { stream: true })).split(/\r?\n/);
    rest = lines.pop()!;
    for (const line of lines) {
      // Comments keep the line open, and mean nothing.
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return { content, thought };
      if (data) whole = take(JSON.parse(data) as Chunk) || whole;
    }
  }
  if (!whole) throw new Error("the answer was cut off");
  return { content, thought };
}

/** The first whole JSON object in what a model wrote, past any thinking aloud or fences. */
export function firstJson(text: string): unknown {
  const end = text.lastIndexOf("</think>");
  const clean = (end >= 0 ? text.slice(end + 8) : text.trimStart().startsWith("<think>") ? "" : text).slice(0, 16_000);
  let tries = 0;
  for (let start = clean.indexOf("{"); start >= 0 && tries < 24; start = clean.indexOf("{", start + 1), tries++) {
    let depth = 0;
    let quoted = false;
    for (let i = start; i < clean.length; i++) {
      const c = clean[i];
      if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) {
        try { return JSON.parse(clean.slice(start, i + 1)); } catch { break; }
      }
    }
  }
  return null;
}

export class Model implements Thinker {
  private model = "";
  private readAt = 0;
  /** Set once a server has refused the request's extras. */
  private plain = false;
  /** Set once a model has thought its whole allowance away. */
  private roomy = false;

  constructor(private readonly base: string) {}

  name(): string { return this.model; }

  private async read(signal: AbortSignal): Promise<string> {
    if (this.model && Date.now() - this.readAt < NAME_MS) return this.model;
    const reply = await fetch(`${this.base}/v1/models`, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
    if (!reply.ok) throw new Error(`models: ${reply.status}`);
    const list = JSON.parse(await readSome(reply)) as { data?: { id?: unknown }[] };
    const id = list.data?.map((m) => m.id).find((x): x is string => typeof x === "string" && !OTHER_WORK.has(x));
    if (!id) throw new Error("no model that talks");
    this.model = id;
    this.readAt = Date.now();
    return id;
  }

  async ask(ask: Ask, signal: AbortSignal, plain = this.plain): Promise<unknown> {
    const model = await this.read(signal);
    const body = {
      // As a stream, so that hanging up frees the model at the next word and not the next batch.
      model, stream: true, temperature: 0.85, top_p: 0.95, max_tokens: ask.tokens + (this.roomy ? 2400 : 0),
      messages: [{ role: "system", content: ask.system }, { role: "user", content: ask.user }],
      ...(plain ? {} : { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: ask.schema } }, chat_template_kwargs: { enable_thinking: false }, cache_prompt: true }),
    };
    const reply = await fetch(`${this.base}/v1/chat/completions`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.any([signal, AbortSignal.timeout(LIMIT_MS)]),
    });
    if (!reply.ok) {
      await reply.body?.cancel();
      if ((reply.status === 400 || reply.status === 422) && !plain) {
        // Only once it has worked without them are the extras known to be the trouble.
        const got = await this.ask(ask, signal, true);
        this.plain = true;
        return got;
      }
      this.readAt = 0;
      throw new Error(`answer: ${reply.status}`);
    }
    const { content, thought } = await readAnswer(reply);
    if (!content.trim() && thought && !this.roomy) { this.roomy = true; return this.ask(ask, signal, plain); }
    return firstJson(content);
  }
}
