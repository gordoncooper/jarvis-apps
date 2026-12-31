// The storyteller: any OpenAI-compatible server. One question at a time, streamed, and dropped the
// moment nobody needs the answer, which frees the server's slot. Its name is whatever it says it is.
import { log } from './log'
import type { Ask } from '../story/prompts'

/** `tardy`: a first word later than this is too slow for a room that's waiting, even if it does come. */
export const TIMES = { first: 25_000, whole: 60_000, away: 15_000, tardy: 12_000, slow: 120_000, slowest: 900_000 }
/** An answer is a few hundred words. A server that never stops isn't answering. */
const LONGEST = 16_000
type Style = 'schema' | 'json' | 'plain'
/** What a shared server calls the models that don't talk. It lists them all, in any order. */
const OTHERS = ['transcribe', 'speak', 'speak-qwen', 'speak-kokoro', 'embeddings', 'picture']

export class Model {
  private name?: string
  private asked = 0
  private down = 0
  private style: Style = 'schema'
  /** Slow answers in a row. */
  private late = 0
  private extras = true
  last?: { ok: boolean; what: string; ms: number }
  constructor(private readonly base: string | undefined) {}

  get there(): boolean { return !!this.base && Date.now() >= this.down }
  status() { return !this.base ? 'none' : !this.there ? 'away' : this.last?.ok === false ? 'struggling' : 'here' }

  private async which(signal: AbortSignal): Promise<string> {
    if (this.name && Date.now() - this.asked < 300_000) return this.name
    const r = await fetch(`${this.base}/v1/models`, { signal })
    if (!r.ok) throw new Error(`models: ${r.status}`)
    const list = ((await r.json()) as { data?: { id?: string }[] }).data ?? []
    const talks = list.flatMap(m => m.id && !OTHERS.includes(m.id) ? [m.id] : [])
    // The one it has been, for as long as it's there.
    const name = this.name && talks.includes(this.name) ? this.name : talks[0]
    if (!name) throw new Error('models: none that talks')
    this.asked = Date.now()
    return (this.name = name)
  }

  /** Twice too slow in a row, and it's let be for a while, and for longer each time after that: a busy
   *  server isn't kept busier, and nobody's idea waits for one that won't answer. */
  private slow() {
    if (++this.late < 2) return
    const rest = Math.min(TIMES.slowest, TIMES.slow * 2 ** (this.late - 2))
    this.down = Date.now() + rest
    log('storyteller', `too slow for the room; not asked again for ${Math.round(rest / 60_000)} minutes`)
  }

  /** Streams the answer's text to `onText`. Throws when there's nothing to be had. */
  async ask(q: Ask, onText: (chunk: string) => void, cancel: AbortSignal): Promise<void> {
    if (!this.there) throw new Error('no storyteller')
    const started = Date.now()
    let first = 0
    const own = new AbortController()
    const stop = () => own.abort(cancel.reason instanceof Error && cancel.reason.message === 'too slow' ? cancel.reason : new Error('cancelled'))
    cancel.addEventListener('abort', stop, { once: true })
    if (cancel.aborted) stop()
    const timer = setTimeout(() => own.abort(new Error('no answer')), TIMES.first)
    const whole = setTimeout(() => own.abort(new Error('too slow')), TIMES.whole)
    try {
      const model = await this.which(own.signal)
      let r: Response, { style, extras } = this
      for (;;) {
        r = await fetch(`${this.base}/v1/chat/completions`, {
          method: 'POST', signal: own.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(model, q, style, extras)),
        })
        if (r.status !== 400 && r.status !== 422) break
        await r.body?.cancel()
        // Not every server knows every field: ask more simply, and remember what worked.
        if (style === 'schema' && extras) extras = false
        else if (style === 'schema') { style = 'json'; extras = true }
        else if (style === 'json' && extras) extras = false
        else if (style === 'json') { style = 'plain'; extras = true }
        else if (extras) extras = false
        else break
      }
      if (r.ok) Object.assign(this, { style, extras })
      if (r.status === 404) this.name = undefined
      if (!r.ok || !r.body) throw new Error(`answered ${r.status}`)
      let long = 0
      for await (const text of events(r.body)) { clearTimeout(timer); first ||= Date.now() - started; if ((long += text.length) > LONGEST) throw new Error('went on and on'); onText(text) }
      if (first > TIMES.tardy) this.slow(); else this.late = 0
      this.last = { ok: true, what: 'told', ms: Date.now() - started }
    } catch (e) {
      const why = own.signal.aborted ? String((own.signal.reason as Error)?.message ?? 'cancelled') : (e as Error).message
      if (why !== 'cancelled') {
        this.last = { ok: false, what: why, ms: Date.now() - started }
        if (/^(too slow|no answer)$/.test(why)) this.slow(); else if (/answered 5|Unable|refused|resolve|models/i.test(why)) this.down = Date.now() + TIMES.away
        log('storyteller', why)
      } else if (!first && Date.now() - started > TIMES.tardy) this.slow()
      throw new Error(why)
    } finally {
      clearTimeout(timer)
      clearTimeout(whole)
      cancel.removeEventListener('abort', stop)
      own.abort(new Error('finished'))
    }
  }
}

const body = (model: string, q: Ask, style: Style, extras: boolean) => ({
  model, stream: true, temperature: 0.8, max_tokens: q.tokens,
  messages: [{ role: 'system', content: q.system }, { role: 'user', content: style === 'schema' ? q.user : `${q.user}\nAnswer with one JSON object with exactly these fields: ${Object.keys(q.schema.properties as object).join(', ')}.` }],
  ...(style === 'schema' ? { response_format: { type: 'json_schema', json_schema: { name: 'telling', strict: true, schema: q.schema } } } : style === 'json' ? { response_format: { type: 'json_object' } } : {}),
  // llama.cpp passes this to the chat template: a model that can think out loud shouldn't, here.
  ...(extras ? { chat_template_kwargs: { enable_thinking: false } } : {}),
})

/** The text in a stream of server-sent events; comments and thinking are passed over. */
export async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let rest = ''
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    rest += decoder.decode(chunk, { stream: true })
    const lines = rest.split('\n')
    rest = lines.pop()!
    if (rest.length > LONGEST * 8) throw new Error('went on and on')
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      let v: { error?: { message?: string }; choices?: { delta?: { content?: string | null }; message?: { content?: string } }[] }
      try { v = JSON.parse(data) } catch { continue }
      if (v.error) throw new Error(`answered with an error: ${String(v.error.message).slice(0, 120)}`)
      const text = v.choices?.[0]?.delta?.content ?? v.choices?.[0]?.message?.content
      if (text) yield text
    }
  }
}
