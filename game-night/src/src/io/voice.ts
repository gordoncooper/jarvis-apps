// The narrator's voice, from an OpenAI-style speech endpoint (/v1/audio/speech). An extra: with none,
// or a slow one, the words are on the screen just the same.
import { log } from './log'
import type { Store } from './store'

/** The name a shared speech server gives the model that speaks, in a voice of its own. */
const MODEL = 'speak'
/** How long its list of voices holds. */
const LISTED = 60_000
/** What a voice says to somebody who's choosing. */
const TRY = 'Good evening. The goat has eaten the script, and the founder has gone out for a lemon.'
/** A voice the server lists, and what to ask it for. */
interface Teller { id: string; name: string; model: string; voice: string; language?: string }
const KEEP = 40
/** How long a TV waits for a clip that's nearly there. */
const PATIENCE = 1200

interface Clip { text: string; due: number; wanted: number; state: 'waiting' | 'speaking' | 'done' | 'missed'; sound: Promise<Uint8Array | undefined>; done(sound?: Uint8Array): void }

export class Voice {
  private clips = new Map<string, Clip>()
  private tellers: Teller[] = []
  private asked = 0
  private listing?: Promise<void>
  /** Clips in a row with nothing in them. */
  private bad = 0
  private down = 0
  private busy = false
  /** Milliseconds a letter, lately. */
  private pace = 0
  constructor(private readonly base: string | undefined, private readonly store?: Store) {}

  get there(): boolean { return !!this.base && Date.now() >= this.down }
  status() { return !this.base ? 'none' : this.there ? 'here' : 'away' }

  /** Whoever tells the stories in this house, if the server still has them. */
  private get teller() { const id = this.store?.setting('teller'); return this.tellers.find(t => t.id === id) }
  /** Who there is to choose from, and who it is now. Nothing, where the server lists nobody. */
  offer() {
    void this.list()
    return this.tellers.length ? { chosen: this.teller?.id ?? '', list: this.tellers.map(({ id, name, model }) => ({ id, name, model })) } : undefined
  }
  /** `''` is the server's own voice again. */
  choose(id: string) { if (!id || this.tellers.some(t => t.id === id)) this.store?.set('teller', id) }
  async sample(id: string): Promise<Uint8Array | undefined> {
    if (!this.base) return
    await this.list()
    const t = this.tellers.find(x => x.id === id)
    if (!id || t) return (await this.ask(TRY, t).catch(() => undefined))?.sound
  }
  private list(): Promise<void> {
    if (!this.base || (this.listing && Date.now() - this.asked < LISTED)) return this.listing ?? Promise.resolve()
    this.asked = Date.now()
    return this.listing = fetch(`${this.base}/v1/audio/voices`, { signal: AbortSignal.timeout(5000) }).then(async r => {
      const { data } = (r.ok ? await r.json() : {}) as { data?: { model: string; voices?: { name: string; language?: string }[] }[] }
      this.tellers = (data ?? []).flatMap(({ model, voices }) => (voices ?? []).map(({ name: voice, language }) => ({ id: `${model} ${voice}`, name: called(voice), model, voice, language })))
        .sort((a, b) => a.name.localeCompare(b.name) || a.model.localeCompare(b.model))
    }).catch(() => {})
  }

  /** The clip's address. It's made in the background, one at a time, as long as somebody goes on
   *  asking for it. `due`: in how long it's wanted. One that can't be ready by then is left out, so a
   *  slow voice speaks the lines still to come and not the ones already read. */
  say(text: string, due = 15_000): string {
    const id = Bun.hash(`${this.teller?.id ?? ''} ${text}`).toString(36), now = Date.now()
    let c = this.clips.get(id)
    if (!c || (c.state === 'missed' && now - c.wanted > 20_000)) {
      let done!: Clip['done']
      const sound = new Promise<Uint8Array | undefined>(yes => { done = yes })
      this.clips.delete(id)
      this.clips.set(id, c = { text, due: 0, wanted: now, state: 'waiting', sound, done })
      for (const [old, x] of this.clips) { if (this.clips.size <= KEEP) break; if (x.state === 'done' || x.state === 'missed') this.clips.delete(old) }
    }
    // The ones asked for last are the last to be thrown away.
    else { this.clips.delete(id); this.clips.set(id, c) }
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
      await this.list()
      const his = this.teller && await this.ask(input, this.teller).catch(() => undefined)
      // A line the chosen voice can't say is told in the server's own.
      const got = his?.sound ? his : await this.ask(input)
      if (got.sound) { this.bad = 0; return got.sound }
      // One bad clip is one silent line. Three in a row is a voice that isn't well.
      if (++this.bad > 2) { this.bad = 0; this.down = Date.now() + 60_000 }
      throw new Error(`answered ${got.status}, with nothing to play`)
    } catch (e) {
      if (!/nothing to play/.test((e as Error).message)) this.down = Date.now() + 60_000
      throw e
    }
  }
  private async ask(input: string, { model, voice, language }: Partial<Teller> = {}): Promise<{ status: number; sound?: Uint8Array }> {
    const r = await fetch(`${this.base}/v1/audio/speech`, {
      method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json' },
      // Streamed, because on a shared server answers that aren't can end up in each other's file.
      body: JSON.stringify({ model: model ?? MODEL, input, voice, language, response_format: 'wav', stream: true, params: { max_new_tokens: limit(input) } }),
    })
    const body = new Uint8Array(await r.arrayBuffer())
    return { status: r.status, sound: r.ok && body.length > 1000 ? whole(body) : undefined }
  }
}

/** An engine can miss the end of a sentence and go on for minutes, and hanging up doesn't stop it. So it may make twice
 *  the sound its words need, at 14 letters and 12.5 tokens a second. A server that doesn't know this ignores it. */
const limit = (input: string): string => `${Math.ceil(2 * 12.5 * (1 + input.length / 14))}`

/** A voice's name as a person would read it: '/clips/old_tom.wav' and 'old_tom+gravel.6' are both Old Tom. */
export const called = (voice: string): string =>
  voice.split('+')[0]!.split('/').pop()!.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim().replace(/(^| )\p{Ll}/gu, c => c.toUpperCase()) || voice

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
