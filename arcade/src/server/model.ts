// The language model: any server that speaks OpenAI's chat API, reached through the env's grant.
// It may stream, or sit silent for many minutes and then hand over the whole answer at once (a
// background lane does), so nothing here takes silence for an error until it has lasted very long.
export type Message = { role: "system" | "user" | "assistant"; content: string };
export type Heard = { text?: string; thought?: string; reading?: number };
export type Ask = {
  messages: Message[];
  max: number;
  heat: number;
  think?: boolean;
  schema?: object;
  hear?: (h: Heard) => void;
  signal?: AbortSignal;
  /** How long the whole answer may take, in ms. */ within?: number;
};
/** `used`: the characters it wrote, its thinking included. */
export type Answer = { text: string; cut: boolean; used: number };
/** No answer, and worth asking again: nobody is there or it's still loading, or (`dropped`) the server took the question and let go of it. */
export class Away extends Error {
  constructor(
    message: string,
    readonly dropped = true,
  ) {
    super(message);
  }
}
export class Late extends Error {} // it had all the time it was given
/** The request is longer than the model holds: `room` tokens. */
export class TooLong extends Error {
  constructor(
    readonly room: number,
    readonly asked: number | null,
  ) {
    super(`the model holds ${room} tokens, and this needs ${asked ? asked : "more"}`);
  }
}
/** A refusal that names how much the model holds, in llama-server's words or OpenAI's; many servers never say until then. */
export const tooLong = (words: string): TooLong | null => {
  const room = words.match(/(?:context size \(|maximum context length is |"n_ctx": ?)(\d+)/i)?.[1],
    asked = words.match(/(?:request \(|you requested |"n_prompt_tokens": ?)(\d+)/i)?.[1];
  return room ? new TooLong(Number(room), asked ? Number(asked) : null) : null;
};

const MOST = 200_000, // characters: more than ten games
  NOT_CHAT = /transcribe|speak|picture|whisper|parakeet|kokoro|piper|tts|embed|rerank|bge-|stable-?diffusion|\bsd[x-]|flux|vae|clip/i;

/** `changed` hears when a model turns up or goes away. `silence` is how long an answer may say nothing at all, in ms. */
export function openModel(base: string, changed: () => void = () => {}, silence = 25 * 60_000) {
  let name: string | null = null,
    room = 16384,
    asked = 0,
    looking: Promise<string | null> | null = null;
  const get = async (path: string, ms = 5000) => {
    const r = await fetch(base + path, { signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Away(`${path} answered ${r.status}`);
    return r.json() as any;
  };

  /** Who is answering, and how much it can hold: null while nobody is, or it's still loading. Asked again at most every half
   *  minute unless it has to be `fresh`; several askers share one answer. */
  const look = (fresh = false): Promise<string | null> => {
    if (looking) return looking;
    if (!fresh && Date.now() - asked < (name ? 30_000 : 4000)) return Promise.resolve(name);
    const was = name;
    looking = (async () => {
      try {
        // llama-server lists its model while it's still loading, and only /health says so. A server without one is taken as well.
        const health = await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) });
        if (health.status >= 500) throw new Away("it isn't ready");
        const all = ((await get("/v1/models")).data ?? []) as any[],
          one = all.find((m) => !NOT_CHAT.test(m.id)) ?? all[0];
        const meta = one?.meta ?? {};
        let n = Number(meta.n_ctx ?? one?.context_length ?? one?.max_model_len);
        if (!n)
          try {
            const p = await get("/props");
            n = Number(p.default_generation_settings?.n_ctx ?? p.n_ctx);
          } catch {}
        if (n > 2048) room = n;
        name = one?.id ?? null;
      } catch {
        name = null;
      }
      asked = Date.now();
      looking = null;
      if (!!name !== !!was) changed();
      return name;
    })();
    return looking;
  };

  const ask = async (a: Ask): Promise<Answer> => {
    const model = await look();
    if (!model) {
      asked = 0;
      throw new Away("no model answers", false);
    }
    const body = (plain: boolean) =>
      JSON.stringify({
        model,
        messages: a.messages,
        stream: true,
        temperature: a.heat,
        top_p: 0.95,
        max_tokens: a.max,
        return_progress: true,
        chat_template_kwargs: { enable_thinking: !!a.think },
        ...(a.schema && !plain
          ? { response_format: { type: "json_schema", json_schema: { name: "plan", strict: true, schema: a.schema } } }
          : {}),
      });
    const stop = new AbortController();
    let last = Date.now();
    const watch = setInterval(() => {
      if (Date.now() - last > silence) stop.abort(new Away("the model went silent"));
    }, silence / 100);
    const bell = a.within && setTimeout(() => stop.abort(new Late("the answer took too long")), a.within);
    const signal = a.signal ? AbortSignal.any([a.signal, stop.signal]) : stop.signal;
    // Bun drops a quiet request after five minutes unless told not to.
    const send = (plain: boolean) =>
      fetch(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "text/event-stream" },
        body: body(plain),
        signal,
        timeout: false,
      } as any);
    try {
      let r: Response;
      try {
        r = await send(false);
        if (r.status === 400 && a.schema) {
          const long = tooLong(await r.text());
          if (long) throw long;
          r = await send(true); // it may be the schema it can't take
        }
      } catch (e) {
        if (a.signal?.aborted || e instanceof TooLong) throw e;
        asked = 0;
        name = null;
        throw new Away(String((e as Error).message), (e as any).code !== "ECONNREFUSED");
      }
      if (!r.ok) {
        const words = await r.text(),
          long = tooLong(words),
          why = words.slice(0, 300);
        if (long) throw long;
        if (r.status >= 500 || r.status === 429 || r.status === 404) {
          asked = 0;
          // "Not now" is no fault of the order's. Any other 503 is: the server was well a moment ago, and something in front of it
          // answers for a server that hung up.
          const full = r.status === 429 || (r.status === 503 && r.headers.has("retry-after"));
          throw new Away(`the model answered ${r.status}: ${why}`, !full);
        }
        throw new Error(`the model refused (${r.status}): ${why}`);
      }
      last = Date.now();
      const choice = (c: any): Answer => {
        const text = c?.message?.content ?? "";
        return { text, cut: c?.finish_reason === "length", used: text.length + (c?.message?.reasoning_content ?? "").length };
      };
      if (!r.headers.get("content-type")?.includes("event-stream")) {
        const one = choice(((await r.json()) as any).choices?.[0]);
        a.hear?.({ text: one.text });
        return one;
      }
      let text = "",
        thoughts = 0,
        cut = false, // it ran out of room
        whole = false, // it said it was finished
        rest = "";
      const utf = new TextDecoder();
      const line = (l: string) => {
        if (!l.startsWith("data:")) return; // a comment only says the line is alive
        const d = l.slice(5).trim();
        if (d === "[DONE]") whole = true;
        if (!d || d === "[DONE]") return;
        let j: any;
        try {
          j = JSON.parse(d);
        } catch {
          return;
        }
        if (j.error) throw tooLong(d) ?? new Away(String(j.error.message ?? j.error));
        if (j.prompt_progress?.total) a.hear?.({ reading: j.prompt_progress.processed / j.prompt_progress.total });
        const c = j.choices?.[0];
        if (!c) return;
        if (c.finish_reason) whole = true;
        if (c.finish_reason === "length") cut = true;
        const thought = c.delta?.reasoning_content ?? c.delta?.reasoning;
        if (thought) {
          thoughts += thought.length;
          a.hear?.({ thought });
        }
        const t = c.delta?.content ?? c.message?.content;
        if (t) {
          text += t;
          a.hear?.({ text: t });
        }
      };
      for await (const chunk of r.body as any) {
        last = Date.now();
        rest += utf.decode(chunk, { stream: true });
        const ls = rest.split(/\r?\n/);
        rest = ls.pop()!;
        ls.forEach(line);
        if (text.length + rest.length > MOST) return { text, cut: true, used: text.length }; // leaving the loop hangs up
      }
      if (rest) line(rest);
      if (!whole) throw new Away("the answer broke off in the middle");
      return { text, cut, used: text.length + thoughts };
    } catch (e) {
      if (stop.signal.aborted) throw stop.signal.reason;
      if (a.signal?.aborted || e instanceof Away || e instanceof TooLong || /refused/.test(String(e))) throw e;
      throw new Away(String((e as Error).message));
    } finally {
      clearInterval(watch);
      if (bell) clearTimeout(bell);
    }
  };
  return {
    look,
    ask,
    get name() {
      return name;
    },
    get room() {
      return room;
    },
  };
}
export type Model = ReturnType<typeof openModel>;
