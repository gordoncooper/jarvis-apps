// The `model` need: an OpenAI-compatible server, read as it writes. Its model's name comes from /v1/models.

export interface Message { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: unknown[]; tool_call_id?: string }
export interface Call { id: string; name: string; args: string; raw?: boolean }
export type Delta = { text: string } | { call: Call } | { badCall: true };
export class ModelError extends Error { constructor(readonly why: "waking" | "nomodel", detail: string) { super(detail); } }
export interface ThinkOptions { think?: boolean; maxTokens?: number }

// Reasoning out loud would take seconds nobody hears. It's asked for off by default; what comes all the same is left out.
export function createUnthink() {
  let held = "", inside = false;
  return (more: string): string => {
    held += more;
    let out = "";
    for (;;) {
      const mark = inside ? "</think>" : "<think>", at = held.indexOf(mark);
      if (at >= 0) { if (!inside) out += held.slice(0, at); held = held.slice(at + mark.length); inside = !inside; continue; }
      // The end of what's held may be the start of a mark.
      let keep = Math.min(held.length, mark.length - 1);
      while (keep && !mark.startsWith(held.slice(-keep))) keep--;
      if (!inside) out += held.slice(0, held.length - keep);
      held = keep ? held.slice(-keep) : "";
      return out;
    }
  };
}


// Some servers emit tool calls as raw markup when tools are withheld or a parser stops reading them.
// Never let raw tool-call tags reach the voice or page: strip them, and recover valid calls so the conversation can run or retry.
function parseRawToolCall(block: string): Call | null {
  const xml = /<function=([A-Za-z0-9_.-]+)\s*>/i.exec(block);
  if (xml) {
    const params: Record<string, unknown> = {};
    for (const m of block.matchAll(/<parameter=([A-Za-z0-9_.-]+)\s*>([\s\S]*?)<\/parameter>/gi)) {
      const key = m[1]!, raw = m[2]!.replace(/^\r?\n|\r?\n$/g, "").trim();
      if (/^(?:true|false|null)$/.test(raw) || (raw.startsWith("{") && raw.endsWith("}")) || (raw.startsWith("[") && raw.endsWith("]"))) {
        try { params[key] = JSON.parse(raw); continue; } catch { /* keep as string */ }
      }
      params[key] = raw;
    }
    return { id: "", name: xml[1]!, args: JSON.stringify(params), raw: true };
  }
  const trimmed = block.trim();
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as { name?: unknown; arguments?: unknown; parameters?: unknown };
      if (typeof obj.name === "string" && obj.name.trim()) {
        const rawArgs = obj.arguments ?? obj.parameters ?? {};
        const args = typeof rawArgs === "string" ? rawArgs : JSON.stringify(rawArgs);
        return { id: "", name: obj.name.trim(), args, raw: true };
      }
    } catch { /* malformed JSON tool call */ }
  }
  return null;
}

const TOOL_OPENS = ["<tool_call>", "<function="] as const;

export function createUntool() {
  let held = "", inside: "" | "</tool_call>" | "</function>" = "", buf = "", sawCall = false;
  const calls: Call[] = [];
  return {
    push(more: string): string {
      let out = "";
      if (inside) buf += more; else held += more;
      for (;;) {
        if (!inside) {
          const lower = held.toLowerCase();
          let best = -1, matched: (typeof TOOL_OPENS)[number] | "" = "";
          for (const mark of TOOL_OPENS) {
            const at = lower.indexOf(mark);
            if (at >= 0 && (best < 0 || at < best)) { best = at; matched = mark; }
          }
          if (best >= 0) {
            out += held.slice(0, best);
            sawCall = true;
            if (matched === "<tool_call>") {
              inside = "</tool_call>";
              buf = held.slice(best + matched.length);
            } else {
              inside = "</function>";
              buf = held.slice(best);
            }
            held = "";
            continue;
          }
          let keep = 0;
          const maxLen = Math.max(...TOOL_OPENS.map((m) => m.length)) - 1;
          for (let k = Math.min(held.length, maxLen); k > 0; k--) {
            const tail = lower.slice(-k);
            if (TOOL_OPENS.some((m) => m.startsWith(tail))) { keep = k; break; }
          }
          out += held.slice(0, held.length - keep);
          held = keep ? held.slice(-keep) : "";
          return out;
        }
        const closeAt = buf.toLowerCase().indexOf(inside);
        if (closeAt < 0) return out;
        const block = buf.slice(0, closeAt + (inside === "</function>" ? inside.length : 0));
        const after = buf.slice(closeAt + inside.length);
        const parsed = parseRawToolCall(block);
        if (parsed) calls.push(parsed);
        inside = ""; buf = ""; held = after;
      }
    },
    end(): { text: string; calls: Call[]; sawCall: boolean } {
      let text = "";
      if (!inside) { text = held; held = ""; }
      else {
        const parsed = parseRawToolCall(buf);
        if (parsed) calls.push(parsed);
        inside = ""; buf = "";
      }
      return { text, calls, sawCall };
    },
  };
}

// A server that's still loading its model says so. A queue in front of one answers 503 for a model that's gone, too.
const refusal = async (answer: Response) => new ModelError(answer.status === 503 && /loading/i.test(await answer.text().catch(() => "")) ? "waking" : "nomodel", `model said ${answer.status}`);

export function createModel(address: string) {
  let name = "", readAt = 0;
  // One server may hold several, in any order, and those named for another job can't talk.
  async function read(answer: Response): Promise<string> {
    const { data = [] } = (await answer.json()) as { data?: { id: string; status?: { value?: string } }[] }, able = data.filter(({ id }) => !/^(?:transcribe|speak|embeddings|picture)$/.test(id));
    readAt = performance.now();
    return (name = (able.find((each) => each.status?.value === "loaded") ?? able[0])?.id ?? "");
  }
  async function whichModel(signal: AbortSignal): Promise<string> {
    if (name && performance.now() - readAt < 60_000) return name;
    const answer = await fetch(`${address}/v1/models`, { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) });
    if (!answer.ok) throw await refusal(answer);
    if (!(await read(answer))) throw new ModelError("nomodel", "no model listed that can talk");
    return name;
  }

  return {
    // What the server calls the one that answers, once that's known.
    get name() { return name; },
    // `must`: it has to call one of the tools, and can't say anything instead.
    async *think(messages: Message[], tools: unknown[], signal: AbortSignal, must = false, options: ThinkOptions = {}): AsyncGenerator<Delta> {
      const thinking = Boolean(options.think);
      const maxTokens = options.maxTokens ?? (thinking ? 2048 : 1024);
      let answer: Response;
      try {
        answer = await fetch(`${address}/v1/chat/completions`, {
          method: "POST", headers: { "content-type": "application/json" }, signal,
          // A queue in front of the model may hold the line open for a while before it says anything.
          timeout: false,
          body: JSON.stringify({
            model: await whichModel(signal), messages, ...(tools.length ? { tools, ...(must ? { tool_choice: "required" } : {}) } : {}), stream: true, max_tokens: maxTokens, temperature: 0.6, top_p: 0.85, presence_penalty: 0.3,
            chat_template_kwargs: { enable_thinking: thinking },
          }),
        } as RequestInit);
      } catch (error) {
        if (signal.aborted || error instanceof ModelError) throw error;
        throw new ModelError("nomodel", String(error));
      }
      if (!answer.ok || !answer.body) {
        name = "";
        throw await refusal(answer);
      }
      const unthink = createUnthink(), untool = createUntool(), calls: Call[] = [], decoder = new TextDecoder();
      let left = "", thought = false, spoke = false;
      for await (const chunk of answer.body as unknown as AsyncIterable<Uint8Array>) {
        left += decoder.decode(chunk, { stream: true });
        for (let end = left.indexOf("\n"); end >= 0; end = left.indexOf("\n")) {
          const line = left.slice(0, end).trim();
          left = left.slice(end + 1);
          if (!line.startsWith("data:") || /^data: ?\[DONE\]/.test(line)) continue;
          let event: any;
          try { event = JSON.parse(line.slice(5)); } catch { throw new ModelError("nomodel", "the model sent something that isn't JSON"); }   // without quoting it in a log
          if (event.error) throw new ModelError("nomodel", "the model stopped with an error");
          const delta = event.choices?.[0]?.delta;
          if (delta?.reasoning_content || delta?.reasoning) thought = true;
          if (delta?.content) {
            const text = unthink(delta.content);
            if (text) {
              const safe = untool.push(text);
              if (safe) { spoke ||= /\S/.test(safe); yield { text: safe }; }
            } else thought = true;
          }
          for (const part of delta?.tool_calls ?? []) {
            const call = (calls[part.index ?? 0] ??= { id: "", name: "", args: "" });
            if (part.id) call.id = part.id;
            if (part.function?.name) call.name = part.function.name;
            if (part.function?.arguments) call.args += part.function.arguments;
          }
        }
      }
      const rest = untool.end();
      if (rest.text) { spoke ||= /\S/.test(rest.text); yield { text: rest.text }; }
      for (const call of calls) if (call?.name) { spoke = true; yield { call }; }
      for (const call of rest.calls) { spoke = true; yield { call }; }
      if (rest.sawCall && !rest.calls.length && !calls.length) { spoke = true; yield { badCall: true }; }
      if (thought && !spoke) throw new ModelError("nomodel", "the model only thought: it has to answer with its thinking off");
    },
    // llama-server lists its model while it still loads it, and answers 503 on /health; other servers may not have one.
    async up(): Promise<"ok" | "waking" | "down"> {
      try {
        const [health, list] = await Promise.all(["/health", "/v1/models"].map((path) => fetch(address + path, { signal: AbortSignal.timeout(3000) })));
        const no = [health, list].find((each) => each.status === 503);
        // This is asked every ten seconds while a page is open, so a model that was swapped is known before the next question.
        return no ? ((await refusal(no)).why === "waking" ? "waking" : "down") : list.ok && (await read(list)) ? "ok" : "down";
      } catch { return "down"; }
    },
  };
}
export type Model = ReturnType<typeof createModel>;
