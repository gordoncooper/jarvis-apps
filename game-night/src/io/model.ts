// The storyteller: any OpenAI-compatible server. One question at a time, streamed, and dropped the
// moment nobody needs the answer, which frees the server's slot. Its name is whatever it says it is.
import { log } from './log'
import type { Ask } from '../story/prompts'

export const TIMES = { first: 25_000, whole: 60_000, away: 15_000 }
type Style = 'schema' | 'json' | 'plain'

export class Model {
  private name?: string
  private asked = 0
  private down = 0
  private style: Style = 'schema'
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
    const name = list.find(m => m.id)?.id
    if (!name) throw new Error('models: none')
    this.asked = Date.now()
    return (this.name = name)
  }

  /** Streams the answer's text to `onText`. Throws when there's nothing to be had. */
  async ask(q: Ask, onText: (chunk: string) => void, cancel: AbortSignal): Promise<void> {
    if (!this.there) throw new Error('no storyteller')
    const started = Date.now()
    const own = new AbortController()
    const stop = () => own.abort(new Error('cancelled'))
    cancel.addEventListener('abort', stop, { once: true })
    if (cancel.aborted) stop()
    const timer = setTimeout(() => own.abort(new Error('no answer')), TIMES.first)
    const whole = setTimeout(() => own.abort(new Error('too slow')), TIMES.whole)
    try {
      const model = await this.which(own.signal)
      let r: Response
      for (;;) {
        r = await fetch(`${this.base}/v1/chat/completions`, {
          method: 'POST', signal: own.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.body(model, q)),
        })
        if (r.status !== 400 && r.status !== 422) break
        await r.body?.cancel()
        // Not every server knows every field: ask more simply, and remember that.
        if (this.extras) this.extras = false
        else if (this.style === 'schema') this.style = 'json'
        else if (this.style === 'json') this.style = 'plain'
        else break
      }
      if (r.status === 404) this.name = undefined
      if (!r.ok || !r.body) throw new Error(`answered ${r.status}`)
      for await (const text of events(r.body)) { clearTimeout(timer); onText(text) }
      this.last = { ok: true, what: 'told', ms: Date.now() - started }
    } catch (e) {
      const why = own.signal.aborted ? String((own.signal.reason as Error)?.message ?? 'cancelled') : (e as Error).message
      if (why !== 'cancelled') {
        this.last = { ok: false, what: why, ms: Date.now() - started }
        this.down = Date.now() + (/answered 5|Unable|refused|resolve|models/i.test(why) ? TIMES.away : 0)
        log('storyteller', why)
      }
      throw new Error(why)
    } finally {
      clearTimeout(timer)
      clearTimeout(whole)
      cancel.removeEventListener('abort', stop)
      own.abort(new Error('finished'))
    }
  }

  private body(model: string, q: Ask) {
    return {
      model, stream: true, temperature: 0.8, max_tokens: q.tokens,
      messages: [{ role: 'system', content: q.system }, { role: 'user', content: this.style === 'plain' ? `${q.user}\nAnswer with one JSON object with exactly these fields: ${Object.keys(q.schema.properties as object).join(', ')}.` : q.user }],
      ...(this.style === 'schema' ? { response_format: { type: 'json_schema', json_schema: { name: 'telling', strict: true, schema: q.schema } } } : this.style === 'json' ? { response_format: { type: 'json_object' } } : {}),
      // llama.cpp passes this to the chat template: a model that can think out loud shouldn't, here.
      ...(this.extras ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    }
  }
}

/** The text in a stream of server-sent events; comments and thinking are passed over. */
export async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let rest = ''
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    rest += decoder.decode(chunk, { stream: true })
    const lines = rest.split('\n')
    rest = lines.pop()!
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
