// One OpenAI-compatible model server, asked one thing at a time. Its name is read from it, and
// whatever extras it doesn't take are left out the next time.

import type { Thinker } from "../town/runner.ts";
import type { Ask } from "../town/think.ts";

const LIMIT_MS = 180_000;
const NAME_MS = 600_000;

/** More than any honest answer needs, with its thinking. */
const MOST_BYTES = 64 * 1024;

/** Reads a reply no further than it's worth: a server gone wrong may never stop. */
async function readSome(reply: Response): Promise<string> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = reply.body?.getReader();
  while (reader) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MOST_BYTES) { await reader.cancel(); throw new Error("the reply went on too long"); }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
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
    const id = list.data?.[0]?.id;
    if (typeof id !== "string") throw new Error("no model loaded");
    this.model = id;
    this.readAt = Date.now();
    return id;
  }

  async ask(ask: Ask, signal: AbortSignal, plain = this.plain): Promise<unknown> {
    const model = await this.read(signal);
    const body = {
      model, stream: false, temperature: 0.85, top_p: 0.95, max_tokens: ask.tokens + (this.roomy ? 2400 : 0),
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
    const got = JSON.parse(await readSome(reply)) as { choices?: { message?: { content?: unknown; reasoning_content?: unknown }; finish_reason?: string }[] };
    const message = got.choices?.[0]?.message;
    const content = typeof message?.content === "string" ? message.content : "";
    if (!content.trim() && message?.reasoning_content && !this.roomy) { this.roomy = true; return this.ask(ask, signal, plain); }
    return firstJson(content);
  }
}
