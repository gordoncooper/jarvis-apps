// A stand-in for llama-server v1.2.0: the same addresses, streams, timings and prompt memory, with a skill and a speed
// that are known. It answers Bench's own tasks from test/answers, right as often as its skill says.
//   bun test/standin.ts '{"port": 9001, "name": "Kestrel-30B", "skill": 1.5}'
import { TASKS } from '../src/tasks';
import type { Msg, Task } from '../src/shared/types';
import { TRIED } from './answers';
import { asAnswer } from './tried';

export interface Nature {
  name: string;
  /** Log-odds of getting a middling task right: 0 is half of them, 2 nearly nine in ten. */
  skill: number;
  /** Prompt tokens read and answer words written a second. */
  reads: number;
  writes: number;
  /** Words of thinking before an answer: always so many, or from so many to so many. */
  thinks: number | [number, number];
  /** How much its pace wobbles, as a share. */
  wobble: number;
  context: number;
  slots: number;
  vision: boolean;
  /** Whether a follow-up finds the chat still in memory. */
  remembers: boolean;
  /** Something in between holds each answer until it's whole, as a queue in front of the server may. */
  holds: boolean;
  state: 'ready' | 'loading' | 'failing' | 'refusing';
  /** Tasks it fails every time, by id, or everything but a hello. */
  fails: string[] | 'all';
  /** The longest answer it lets anyone ask for, in tokens. */
  mostAsked: number;
  /** How many chats it fails before it finds its feet. */
  stumbles: number;
  /** Milliseconds before it answers anything but a chat. */
  dawdles: number;
  /** Tokens its template puts before every chat. */
  preamble: number;
  /** Thinking is left in the answer, between tags. */
  tags: boolean;
  temperature: number;
  /** Whether it answers like a plain OpenAI server, with no facts and no timings. */
  bare: boolean;
  /** Models for other work, listed before its own. */
  beside: string[];
  /** A router that serves these, loading each when it's asked something. */
  models: string[];
  /** Said at the end of any open answer: markup, say, that a page must show and never run. */
  adds: string;
}
const USUAL: Nature = {
  name: 'someone/Heron-9B-GGUF:Q4_K_M', skill: 1, reads: 200_000, writes: 20_000, thinks: 0, wobble: 0.04, context: 32768, slots: 1,
  vision: true, remembers: true, holds: false, state: 'ready', fails: [], mostAsked: Infinity, stumbles: 0, dawdles: 0, preamble: 6, tags: false, temperature: 0.8, bare: false, beside: [], models: [], adds: '',
};

/** The same number between 0 and 1 for the same words. */
const chance = (s: string) => Number(Bun.hash(s) % 1_000_003n) / 1_000_003;
const bell = (s: string) => Math.sqrt(-2 * Math.log(chance(`${s}/1`) || 1e-6)) * Math.cos(2 * Math.PI * chance(`${s}/2`));
const flat = (m: { role: string; content: unknown }[]) =>
  m.map((x) => `${x.role}:${Array.isArray(x.content) ? x.content.map((p: any) => p.text ?? '[picture]').join('') : x.content}`).join('\n');
const BY_PROMPT = new Map(TASKS.map((t) => [flat(t.messages.map((m, i) => (t.image && i === t.messages.length - 1 ? { ...m, content: `[picture]${m.content}` } : m))), t]));
const tokens = (s: string) => Math.ceil(s.length / 4);

const PROSE = ('You can, and it keeps well if you are quick about it. Cool it within the hour, spread thin so the middle isn’t warm for long, then pack it in ' +
  'flat bags with the air pressed out. It will be fine for a month. When you want it, tip it straight from the bag into a pan with a splash of water, put a lid on, ' +
  'and stir it now and then until it steams all the way through. Eat it at once, and don’t heat the same portion twice. If it has sat out overnight, let it go: ' +
  'it isn’t worth a bad stomach. Write the date on the bag, because every bag looks the same by the end of the month, and use the oldest one first.').split(' ');

export function standIn(nature: Partial<Nature> = {}, port = 0) {
  const is: Nature = { ...USUAL, ...nature };
  const seen: { messages: Msg[]; at: number }[] = [];
  let memory = '', free = Promise.resolve(), working = 0, most = 0, hangUps = 0, others = 0, turnedAway = 0;

  const say = (task: Task | undefined, seed: number, prompt: string): { text: string; calls: { name: string; args: unknown }[] } => {
    if (!task) return { text: PROSE.join(' ') + is.adds, calls: [] };
    const hard = 2 * bell(task.id), right = chance(`${is.name}/${task.id}/${seed}/${prompt.length}`) < 1 / (1 + Math.exp(hard - is.skill));
    const ways = TRIED[task.id]![right ? 'right' : 'wrong'], way = ways[Math.floor(chance(`${task.id}/${seed}/way`) * ways.length)]!;
    const { text, calls } = asAnswer(way);
    return { text, calls };
  };
  const wait = (until: number) => new Promise((ok) => setTimeout(ok, Math.max(0, until - performance.now())));
  const error = (code: number, type: string, message: string) => Response.json({ error: { code, type, message } }, { status: code });
  const turnAway: typeof error = (...why) => { turnedAway++; return error(...why); };
  const architecture = (sees: boolean) => ({ input_modalities: sees ? ['text', 'image'] : ['text'], output_modalities: ['text'] });
  // A router can't tell what a model it hasn't fetched yet can see.
  const model = (id = is.name) => (is.bare ? { id, object: 'model' } : is.models.length && id !== is.name ? { id, object: 'model', status: { value: 'unloaded' }, architecture: architecture(false) } : {
    id, object: 'model', ...(is.models.length ? { status: { value: 'loaded' } } : {}), owned_by: 'llamacpp', architecture: architecture(is.vision),
    meta: { n_ctx: is.context, n_params: 9e9, size: 5e9 + is.name.length, ftype: 'Q4_K - Medium' },
  });

  /** One slot at a time, first come, first served. */
  function queue<T>(job: () => Promise<T>): Promise<T> {
    const mine = free.then(async () => { working++; try { return await job(); } finally { working--; } });
    free = mine.then(() => {}, () => {});
    return mine;
  }

  async function chat(req: Request): Promise<Response> {
    const q = (await req.json()) as { model: string; messages: Msg[]; seed: number; max_tokens: number; tools?: unknown[] };
    if (is.models.includes(q.model) && q.model !== is.name) { is.name = q.model; memory = ''; }
    if (q.max_tokens > is.mostAsked) return turnAway(400, 'invalid_request_error', `max_tokens is over ${is.mostAsked}`);
    if (is.state === 'loading') return error(503, 'unavailable_error', 'Loading model');
    if (is.state === 'failing' || is.stumbles-- > 0) return error(500, 'server_error', 'something broke');
    if (is.state === 'refusing') return error(422, 'invalid_request_error', 'stream_options: extra fields not permitted');
    seen.push({ messages: q.messages, at: Date.now() });
    const said = flat(q.messages as never), prompt = '#'.repeat(4 * is.preamble) + said, all = tokens(prompt) + tokens(JSON.stringify(q.tools ?? ''));
    if (all >= is.context) return error(400, 'exceed_context_size_error', `request (${all} tokens) exceeds the available context size (${is.context} tokens), try increasing it`);
    const task = BY_PROMPT.get(said);
    if (is.fails === 'all' ? q.max_tokens > 8 : task && is.fails.includes(task.id)) return turnAway(500, 'server_error', 'The model produced output that does not match the expected format');
    const { text, calls } = say(task, q.seed, said);
    const key = `${is.name}/${prompt.length}/${q.seed}/${seen.length}`, slow = (k: string) => Math.exp(is.wobble * bell(`${key}/${k}`));
    const thinks = Array.isArray(is.thinks) ? Math.round(is.thinks[0] + chance(`${key}/thinks`) * (is.thinks[1] - is.thinks[0])) : is.thinks;
    const enc = new TextEncoder();
    let leave = () => {}, gone = false;
    const signed = is.name;

    return new Response(new ReadableStream({
      cancel() { leave(); },
      async start(out) {
        leave = () => { if (!gone) hangUps++; gone = true; };
        const raw = (line: string) => { if (!gone) out.enqueue(enc.encode(`${line}\n\n`)); }, put = (v: unknown) => raw(`data: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
        await queue(async () => {
          most = Math.max(most, working);
          let same = 0;
          while (is.remembers && same < memory.length && memory[same] === prompt[same]) same++;
          const cached = Math.min(tokens(memory.slice(0, same)), all - 1), read = all - cached;
          // What it thought stays in its memory, though the next turn's prompt leaves it out.
          memory = `${prompt}\nassistant:${'hm '.repeat(thinks)}${text}\n`;
          const began = performance.now(), promptMs = (1000 * read * slow('read')) / is.reads;
          await wait(began + promptMs);
          // A quick one sends several words at a time, as a fast server's packets do.
          const bunch = Math.max(1, Math.round(is.writes / 2500)), every = (1000 * bunch * slow('write')) / is.writes, limit = q.max_tokens / 1.3 / bunch;
          const bunched = (all: string[]) => Array.from({ length: Math.ceil(all.length / bunch) }, (_, i) => all.slice(i * bunch, (i + 1) * bunch).join(''));
          const thought = bunched(Array.from({ length: thinks }, (_, i) => `hm${i % 7} `)), words = bunched(text.split(/(?<=\s)/));
          const parts = [...(is.tags ? ['<think>\n', ...thought, '\n</think>\n\n'].map((t) => ({ content: t })) : thought.map((t) => ({ reasoning_content: t }))), ...words.map((t) => ({ content: t })),
            ...calls.map((c, index) => ({ tool_calls: [{ index, id: `call_${index}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } }] }))].slice(0, limit);
          const wrote = performance.now(), chunks: unknown[] = [{ choices: [{ index: 0, delta: { role: 'assistant', content: null } }] }];
          if (is.holds) raw(': still here');
          for (const [i, delta] of parts.entries()) {
            if (gone) return;
            const due = wrote + every * i;
            if (due - performance.now() > 1) await wait(due);
            const chunk = { model: signed, choices: [{ index: 0, delta }] };
            if (is.holds) chunks.push(chunk); else put(chunk);
          }
          const answerMs = performance.now() - wrote;
          for (const c of is.holds ? chunks : []) put(c);
          const full = parts.length < thought.length + words.length + calls.length;
          put({ choices: [{ index: 0, delta: {}, finish_reason: full ? 'length' : calls.length ? 'tool_calls' : 'stop' }] });
          const n = Math.round(parts.length * bunch * 1.3);
          if (is.bare) put({ choices: [], usage: { prompt_tokens: all, completion_tokens: n } });
          else put({
            choices: [], usage: { prompt_tokens: all, completion_tokens: n, prompt_tokens_details: { cached_tokens: cached } },
            timings: { cache_n: cached, prompt_n: read, prompt_ms: promptMs, predicted_n: n, predicted_ms: answerMs, predicted_per_second: n / (answerMs / 1000) },
          });
          put('[DONE]');
        });
        if (!gone) { gone = true; out.close(); }
      },
    }), { headers: { 'content-type': 'text/event-stream' } });
  }

  const web = Bun.serve({
    port, idleTimeout: 0,
    async fetch(req) {
      const { pathname } = new URL(req.url);
      if (pathname === '/v1/chat/completions') return chat(req);
      if (is.dawdles) await Bun.sleep(is.dawdles);
      if (is.state === 'loading') return error(503, 'unavailable_error', 'Loading model');
      if (pathname === '/health') return Response.json({ status: 'ok' });
      if (pathname === '/v1/models') return Response.json({ object: 'list', data: [...is.beside.map((id) => ({ id, object: 'model' })), ...(is.models.length ? is.models.map((id) => model(id)) : is.name ? [model()] : [])] });
      if (is.bare) return error(404, 'not_found_error', 'File Not Found');
      if (pathname === '/props') return Response.json({
        default_generation_settings: { n_ctx: is.context, params: { temperature: is.temperature, top_k: 40, top_p: 0.95, min_p: 0.05 } }, total_slots: is.slots,
        // Where llama-server's cache puts what it fetches.
        model_path: is.name.replace(/^(.+)\/(.+?)(-GGUF)?:(.+)$/, '/models/models--$1--$2$3/snapshots/0a1b2c/$2-$4.gguf'), modalities: { vision: is.vision, audio: false }, chat_template: '{{ messages }}', build_info: 'stand-in',
      });
      if (pathname === '/slots') return Response.json(Array.from({ length: is.slots }, (_, id) => ({ id, is_processing: id < working + others })));
      return error(404, 'not_found_error', 'File Not Found');
    },
  });
  return {
    is, seen, where: `127.0.0.1:${web.port}`,
    /** Someone else's chat takes the slot, until the function this gives is called. */
    busy: () => { let leave!: () => void; const gone = new Promise<void>((ok) => { leave = ok; }); void queue(() => gone); return leave; },
    /** Someone else's chats in other slots, for as long as they're set. */
    set others(n: number) { others = n; },
    /** The most questions it ever worked on at once, and callers who hung up before the end. */
    get most() { return most; },
    get hangUps() { return hangUps; },
    /** Questions it wouldn't answer, by its nature. */
    get turnedAway() { return turnedAway; },
    get working() { return working; },
    stop: () => web.stop(true),
  };
}

if (import.meta.main) {
  const { port, ...nature } = JSON.parse(Bun.argv[2] ?? '{}');
  const s = standIn(nature, port);
  console.log(`${s.is.name} at http://${s.where}`);
}
