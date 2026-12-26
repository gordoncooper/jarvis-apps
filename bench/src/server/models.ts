// Talking to a model server: what it holds, whether anyone is using it, and one streamed question at a time.
// Written against llama-server v1.2.0; any OpenAI-compatible server works with fewer facts and timings.
import type { ModelFacts, Msg, Tool, ToolCall } from '../shared/types';

export type Found =
  | { state: 'off' }                  // the env provides no server for this seat
  | { state: 'silent' | 'loading' }   // no answer, or still loading its model
  | { state: 'ready'; models: ModelFacts[] };

const get = async (url: string, stop?: AbortSignal, ms = 5000) => {
  const res = await fetch(url, { signal: stop ? AbortSignal.any([stop, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms) });
  return { status: res.status, body: res.ok ? await res.json().catch(() => null) : null };
};
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const count = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined);

/** The sampling a server uses when nobody says otherwise. Changed settings make it another model to measure. */
const SAMPLING = ['temperature', 'dynatemp_range', 'dynatemp_exponent', 'top_k', 'top_p', 'min_p', 'top_n_sigma', 'typical_p', 'xtc_probability', 'xtc_threshold',
  'repeat_last_n', 'repeat_penalty', 'presence_penalty', 'frequency_penalty', 'dry_multiplier', 'dry_base', 'dry_allowed_length', 'mirostat', 'mirostat_tau', 'mirostat_eta'];
const sampling = (props: any): ModelFacts['sampling'] => {
  const p = props?.default_generation_settings?.params;
  if (!p) return undefined;
  const said = SAMPLING.filter((k) => typeof p[k] === 'number').map((k): [string, number | string] => [k, Number(p[k].toFixed(4))]);
  return Object.fromEntries([...said, ...(Array.isArray(p.samplers) ? [['samplers', p.samplers.join(', ')]] : [])]);
};

/** A router is asked about one model, without waking it. */
const of = (id: string, router?: boolean) => (router ? `?model=${encodeURIComponent(id)}&autoload=false` : '');

/** What a shared server calls its models for other work, whatever is behind them. It lists them beside its language model, in any order. */
const OTHER_WORK = new Set(['transcribe', 'speak', 'embeddings', 'picture']);

/** What the server holds. Several models when it's a router, which loads one when it's asked something. */
export async function look(base: string, stop?: AbortSignal): Promise<Found> {
  try {
    const { status, body } = await get(`${base}/v1/models`, stop);
    if (status === 503) return { state: 'loading' };
    const all = Array.isArray(body?.data) ? body.data.filter((m: any) => text(m?.id)) : [];
    if (!all.length) return { state: status === 200 ? 'ready' : 'silent', models: [] };
    // A router also lists what it's still fetching.
    const list = all.filter((m: any) => !OTHER_WORK.has(m.id) && !['downloading', 'incomplete'].includes(m.status?.value));
    const router = list.some((m: any) => m.status);
    const models: ModelFacts[] = [];
    for (const m of list) {
      const loaded = !m.status || m.status.value === 'loaded';
      const props = loaded ? (await get(`${base}/props${of(m.id, router)}`, stop).catch(() => null))?.body : null;
      const sees = m.architecture?.input_modalities;
      models.push({
        id: m.id,
        params: count(m.meta?.n_params), bytes: count(m.meta?.size), quant: text(m.meta?.ftype) ?? text(props?.model_ftype),
        context: count(m.meta?.n_ctx) ?? count(props?.default_generation_settings?.n_ctx),
        slots: count(props?.total_slots), path: text(props?.model_path), build: text(props?.build_info),
        vision: Array.isArray(sees) ? sees.includes('image') : props?.modalities?.vision,
        sampling: sampling(props), template: text(props?.chat_template) && Bun.hash(props.chat_template).toString(36), router: router || undefined,
      });
    }
    // One model and no facts yet: llama-server answers /v1/models with a null meta while it loads.
    if (!router && list.length === 1 && list[0].meta === null) return { state: 'loading' };
    return { state: 'ready', models };
  } catch {
    return { state: 'silent' };
  }
}

/** How many answers the server is writing now, or null when it doesn't say. */
export async function working(base: string, model: ModelFacts, stop?: AbortSignal): Promise<number | null> {
  try {
    const { body } = await get(`${base}/slots${of(model.id, model.router)}`, stop, 3000);
    return Array.isArray(body) ? body.filter((s) => s?.is_processing).length : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- one question

export interface Said {
  text: string;
  thinking: string;
  calls: ToolCall[];
  /** stop, length or tool_calls. */
  end: string;
  /** What the server calls the model that answered. */
  by?: string;
  /** Milliseconds from sending the question: the first sign of thinking or answer, the first word, the last, and the end. */
  at: { sign: number; word: number; last: number; done: number };
  tokens?: number;
  prompt?: { read: number; remembered: number };
  /** The server's own clock, when it gives one. */
  server?: { promptMs: number; answerMs: number; tokens: number };
  /** The answer came all at once, held back by something in between: only the server's clock is any use. */
  held: boolean;
  /** Someone else was on the server when it ended. */
  crowded?: boolean;
}

/**
 * Why there's no answer. `again` is worth another try: the server is loading, restarting or gone for now. `no use` is an
 * answer that can't be timed, which says nothing against the server.
 */
export class NoAnswer extends Error {
  constructor(readonly why: 'again' | 'too long' | 'refused' | 'no use', message: string) { super(message); }
}

export interface Question { messages: Msg[]; tools?: Tool[]; image?: string; most: number; seed: number }

/** What is sent: the server's own sampling, a seed so that each pass differs, and nothing a chat app wouldn't send. */
export function body(model: string, q: Question): string {
  const messages = q.messages.map((m, i) =>
    q.image && i === q.messages.findLastIndex((x) => x.role === 'user')
      ? { role: m.role, content: [{ type: 'image_url', image_url: { url: q.image } }, { type: 'text', text: m.content }] }
      : m);
  return JSON.stringify({
    model, messages, ...(q.tools ? { tools: q.tools } : {}), max_tokens: q.most, seed: q.seed, stream: true, stream_options: { include_usage: true },
  });
}

/**
 * No sign of life for this long means the connection is dead; llama-server sends a comment twice a minute while it works.
 * Comments alone are believed for half an hour, which outlasts any queue.
 */
const SILENCE = 10 * 60_000, ONLY_COMMENTS = 30 * 60_000;

export async function ask(base: string, model: string, q: Question, stop: AbortSignal): Promise<Said> {
  const silence = new AbortController();
  const signal = AbortSignal.any([stop, silence.signal]);
  const sent = performance.now();
  let timer = setTimeout(() => silence.abort(), SILENCE), heard = sent;
  const alive = (data: boolean) => {
    if (data) heard = performance.now();
    clearTimeout(timer);
    timer = setTimeout(() => silence.abort(), Math.max(0, Math.min(SILENCE, heard + ONLY_COMMENTS - performance.now())));
  };
  const at = { sign: 0, word: 0, last: 0, done: 0 };
  let text = '', thinking = '', end = '', by: string | undefined, usage: any, timings: any, finished = false, first = 0, signs = 0;
  const calls: { id: string; name: string; args: string }[] = [];

  const take = (data: any) => {
    if (data?.error) throw failure(data.error.code ?? 500, data.error);
    const now = performance.now() - sent, choice = data?.choices?.[0], d = choice?.delta;
    if (typeof data?.model === 'string') by = data.model;
    if (data?.usage) usage = data.usage;
    if (data?.timings) timings = data.timings;
    if (choice?.finish_reason) end = choice.finish_reason;
    const thought = d?.reasoning_content ?? d?.reasoning, called = Array.isArray(d?.tool_calls) && d.tool_calls.length > 0;
    if (!d || !(d.content || thought || called)) return;
    signs++;
    at.sign ||= now;
    first ||= now;
    if (thought) thinking += thought;
    if (d.content) {
      text += d.content;
      // Some servers leave the thinking in the answer, between tags: the first word comes after it.
      if (/[\p{L}\p{N}]/u.test(d.content) && !/^\s*<think>(?![\s\S]*<\/think>)/.test(text) && !/<\/?think>?\s*$/.test(text)) { at.word ||= now; at.last = now; }
    }
    for (const c of called ? d.tool_calls : []) {
      const slot = (calls[c.index ?? 0] ??= { id: '', name: '', args: '' });
      if (c.id) slot.id = c.id;
      if (c.function?.name) slot.name += c.function.name;
      if (c.function?.arguments) slot.args += c.function.arguments;
      at.word ||= now;
      at.last = now;
    }
  };

  try {
    const res = await fetch(`${base}/v1/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: body(model, q), signal,
      timeout: false, // Bun's own limit is five minutes, and a long thought can take longer.
    } as RequestInit);
    if (!res.ok) throw failure(res.status, (await res.json().catch(() => null))?.error);
    const decoder = new TextDecoder();
    let rest = '';
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      rest += decoder.decode(chunk, { stream: true });
      const parts = rest.split(/\r?\n/);
      rest = parts.pop()!;
      alive(parts.some((l) => l.startsWith('data:')));
      for (const line of parts) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') finished = true;
        else if (data) take(JSON.parse(data));
      }
    }
  } catch (e) {
    if (e instanceof NoAnswer) throw e;
    if (stop.aborted) throw stop.reason;
    throw new NoAnswer('again', silence.signal.aborted ? 'The server went quiet.' : 'The connection broke.');
  } finally {
    clearTimeout(timer);
  }
  if (!finished && !end) throw new NoAnswer('again', 'The answer broke off.');
  at.done = performance.now() - sent;
  const inside = text.match(/^\s*<think>([\s\S]*?)<\/think>\s*/);
  if (inside) { thinking += inside[1]; text = text.slice(inside[0].length); }

  const server = typeof timings?.predicted_ms === 'number' && typeof timings?.prompt_ms === 'number'
    ? { promptMs: timings.prompt_ms, answerMs: timings.predicted_ms, tokens: timings.predicted_n ?? 0 } : undefined;
  const remembered = timings?.cache_n ?? usage?.prompt_tokens_details?.cached_tokens;
  const read = timings?.prompt_n ?? (typeof usage?.prompt_tokens === 'number' && typeof remembered === 'number' ? usage.prompt_tokens - remembered : undefined);
  return {
    text, thinking, end, at, by,
    calls: calls.filter(Boolean).map((c) => ({ name: c.name, raw: c.args, args: parsed(c.args) })),
    tokens: usage?.completion_tokens ?? timings?.predicted_n,
    prompt: typeof read === 'number' && typeof remembered === 'number' ? { read, remembered } : undefined,
    server,
    held: !!server && signs > 8 && server.answerMs > 200 && at.done - first < server.answerMs / 2,
  };
}

const parsed = (s: string): unknown => { try { return JSON.parse(s || '{}'); } catch { return undefined; } };

function failure(status: number, error: any): NoAnswer {
  const said = String(error?.message ?? error ?? '').slice(0, 200) || `error ${status}`;
  if (error?.type === 'exceed_context_size_error' || /context (?:size|length|window)/i.test(said)) return new NoAnswer('too long', said);
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return new NoAnswer('refused', said);
  return new NoAnswer('again', said);
}
