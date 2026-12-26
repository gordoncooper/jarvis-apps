// The narrator's voice, from an OpenAI-style speech endpoint (LocalAI's /v1/audio/speech). An
// extra: with none, or a slow one, the words are on the screen just the same.
import { log } from './log'

/** The name a shared speech server gives the model that speaks. */
const MODEL = 'speak'
/** A storyteller's voice first; a server that hasn't got it is asked for its own. */
const VOICES = ['bm_fable', undefined]
const KEEP = 40
/** How long a TV waits for a clip that's nearly there. */
const PATIENCE = 1200

interface Clip { text: string; due: number; wanted: number; state: 'waiting' | 'speaking' | 'done' | 'missed'; sound: Promise<Uint8Array | undefined>; done(sound?: Uint8Array): void }

export class Voice {
  private clips = new Map<string, Clip>()
  private voice = 0
  /** The first voice has spoken here, so silence isn't for want of it. */
  private known = false
  private strange = 0
  /** Clips in a row with nothing in them. */
  private bad = 0
  private down = 0
  private busy = false
  /** Milliseconds a letter, lately. */
  private pace = 0
  constructor(private readonly base: string | undefined) {}

  get there(): boolean { return !!this.base && Date.now() >= this.down }
  status() { return !this.base ? 'none' : this.there ? 'here' : 'away' }

  /** The clip's address. It's made in the background, one at a time, as long as somebody goes on
   *  asking for it. `due`: in how long it's wanted. One that can't be ready by then is left out, so a
   *  slow voice speaks the lines still to come and not the ones already read. */
  say(text: string, due = 15_000): string {
    const id = Bun.hash(text).toString(36), now = Date.now()
    let c = this.clips.get(id)
    if (!c || (c.state === 'missed' && now - c.wanted > 20_000)) {
      let done!: Clip['done']
      const sound = new Promise<Uint8Array | undefined>(yes => { done = yes })
      this.clips.delete(id)
      this.clips.set(id, c = { text, due: 0, wanted: now, state: 'waiting', sound, done })
      for (const [old, x] of this.clips) { if (this.clips.size <= KEEP) break; if (x.state === 'done' || x.state === 'missed') this.clips.delete(old) }
    }
    if (c.state === 'waiting') { c.due = now + due; c.wanted = now; void this.speakOn() }
    return `/audio/${id}.wav`
  }
  clip(id: string) { return this.clips.get(id)?.sound }

  private async speakOn() {
    if (this.busy) return
    this.busy = true
    for (let c; (c = this.next());) {
      c.state = 'speaking'
      const from = Date.now()
      const sound = await this.speak(c.text).catch(e => { log('voice', (e as Error).message); return undefined })
      if (sound) { const took = (Date.now() - from) / c.text.length; this.pace = this.pace ? (this.pace + took) / 2 : took }
      this.settle(c, sound)
    }
    this.busy = false
  }
  private settle(c: Clip, sound?: Uint8Array) { c.state = sound ? 'done' : 'missed'; c.wanted = Date.now(); c.done(sound) }
  private next(): Clip | undefined {
    const now = Date.now(), list = [...this.clips.values()].filter(c => c.state === 'waiting')
    // Nobody is waiting for it any more, or there's no voice just now.
    for (const c of list) if (!this.there || now - c.wanted > 2000) this.settle(c)
    const left = list.filter(c => c.state === 'waiting').sort((a, b) => a.due - b.due)
    const ready = left.find(c => now + this.pace * c.text.length <= c.due + PATIENCE) ?? left[left.length - 1]
    for (const c of left) { if (c === ready) break; this.settle(c) }
    return ready
  }

  private async speak(text: string): Promise<Uint8Array | undefined> {
    const input = spoken(text)
    if (!/[\p{L}\d]/u.test(input)) return
    try {
      let got = await this.ask(input, VOICES[this.voice])
      if (!got.sound && !this.voice && !this.known) {
        // It may not have that voice: one server says so, another says nothing at all. Its own will do.
        const own = await this.ask(input, undefined)
        if (own.sound) { got = own; if (++this.strange > 1) this.voice = 1 }
      } else if (got.sound && !this.voice) this.known = true
      if (got.sound) { this.bad = 0; return got.sound }
      // One bad clip is one silent line. Three in a row is a voice that isn't well.
      if (++this.bad > 2) { this.bad = 0; this.down = Date.now() + 60_000 }
      throw new Error(`answered ${got.status}, with nothing to play`)
    } catch (e) {
      if (!/nothing to play/.test((e as Error).message)) this.down = Date.now() + 60_000
      throw e
    }
  }
  private async ask(input: string, voice: string | undefined): Promise<{ status: number; sound?: Uint8Array }> {
    const r = await fetch(`${this.base}/v1/audio/speech`, {
      method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json' },
      // Streamed, because on a shared server answers that aren't can end up in each other's file.
      body: JSON.stringify({ model: MODEL, input, response_format: 'wav', stream: true, ...(voice ? { voice } : {}) }),
    })
    const body = new Uint8Array(await r.arrayBuffer())
    return { status: r.status, sound: r.ok && body.length > 1000 ? whole(body) : undefined }
  }
}

/** A streamed WAV can't say how long it is. This one is all here, so it can. */
export function whole(wav: Uint8Array): Uint8Array | undefined {
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength), name = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4))
  if (name(0) !== 'RIFF' || name(8) !== 'WAVE') return
  for (let at = 12; at + 8 <= wav.length;) {
    const size = v.getUint32(at + 4, true)
    if (name(at) === 'data') {
      const here = wav.length - at - 8
      if (size === 0 || size > here) { v.setUint32(at + 4, here, true); v.setUint32(4, wav.length - 8, true) }
      return here > 1000 ? wav : undefined
    }
    at += 8 + size + (size & 1)
  }
  return
}

/** For the ear: capitals are for the eye, and an ellipsis is a pause. */
export const spoken = (text: string): string =>
  text.replace(/\b[A-Z]{2,}(?:[ ’'][A-Z]+)*\b/g, m => /^[IVX]+$/.test(m) ? m : m.toLowerCase()).replace(/_{2,}/g, 'blank').replace(/…/g, '...')
