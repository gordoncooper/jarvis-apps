// The narrator's voice, from an OpenAI-style speech endpoint (LocalAI's /v1/audio/speech). An
// extra: with none, or a slow one, the words are on the screen just the same.
import { log } from './log'

/** The name a shared speech server gives the model that speaks. */
const MODEL = 'speak'
/** A storyteller's voice first; a server that hasn't got it is asked for its own. */
const VOICES = ['bm_fable', undefined]
const KEEP = 40

export class Voice {
  private clips = new Map<string, Promise<Uint8Array | undefined>>()
  private voice = 0
  /** It has spoken: a hiccup after that is no reason to change voices. */
  private known = false
  private down = 0
  private queue: Promise<unknown> = Promise.resolve()
  constructor(private readonly base: string | undefined) {}

  get there(): boolean { return !!this.base && Date.now() >= this.down }
  status() { return !this.base ? 'none' : this.there ? 'here' : 'away' }

  /** The clip's address, made now and spoken in the background, one at a time and in order. */
  say(text: string): string {
    const id = Bun.hash(text).toString(36)
    if (!this.clips.has(id)) {
      const clip = this.queue.then(() => this.speak(text)).catch(e => { log('voice', (e as Error).message); return undefined }).then(got => { if (!got) this.clips.delete(id); return got })
      this.queue = clip
      this.clips.set(id, clip)
      for (const old of this.clips.keys()) { if (this.clips.size <= KEEP) break; this.clips.delete(old) }
    }
    return `/audio/${id}.wav`
  }
  clip(id: string) { return this.clips.get(id) }

  private async speak(text: string): Promise<Uint8Array | undefined> {
    if (!this.there) return
    try {
      for (; ; this.voice++) {
        const r = await fetch(`${this.base}/v1/audio/speech`, {
          method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model: MODEL, input: spoken(text), response_format: 'wav', ...(VOICES[this.voice] ? { voice: VOICES[this.voice] } : {}) }),
        })
        const body = r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined
        if (body && body.length > 1000 && String.fromCharCode(...body.slice(0, 4)) === 'RIFF') { this.known = true; return body }
        if (this.known || this.voice >= VOICES.length - 1) throw new Error(`answered ${r.status}`)
      }
    } catch (e) {
      if (!this.known) this.voice = 0
      this.down = Date.now() + 60_000
      throw e
    }
  }
}

/** For the ear: capitals are for the eye, and an ellipsis is a pause. */
export const spoken = (text: string): string =>
  text.replace(/\b[A-Z]{2,}(?:[ ’'][A-Z]+)*\b/g, m => /^[IVX]+$/.test(m) ? m : m.toLowerCase()).replace(/_{2,}/g, 'blank').replace(/…/g, '...')
