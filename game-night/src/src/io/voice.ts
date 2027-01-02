// The narrator's voice, from an OpenAI-style speech endpoint (/v1/audio/speech). An extra: with none,
// or a slow one, the words are on the screen just the same.
import { log } from './log'
import { Sound } from './sound'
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
/** How late a line may be that's worth beginning, by a voice that isn't quick. A TV waits a little longer. */
const PATIENCE = 1200
/** Seconds of sound made in one second, from where a voice counts as quicker than it plays. */
const QUICK = 1.25

/** `sound`: as soon as it can be played, which may be long before all of it is there. */
interface Clip { text: string; due: number; wanted: number; state: 'waiting' | 'speaking' | 'done' | 'missed'; sound: Promise<Sound | undefined>; done(sound?: Sound): void }

export class Voice {
  private clips = new Map<string, Clip>()
  private tellers: Teller[] = []
  private asked = 0
  private listing?: Promise<void>
  /** Clips in a row with nothing in them. */
  private bad = 0
  private down = 0
  /** Until when the chosen one rests, and the server's own tells it. */
  private hoarse = 0
  private busy = false
  /** What it has made lately, and the milliseconds that took. */
  private lately = { letters: 0, seconds: 0, ms: 0 }
  /** By when the line it's at should be there, or something has gone wrong. */
  private late = Infinity
  constructor(private readonly base: string | undefined, private readonly store?: Store) {}

  get there(): boolean { return !!this.base && Date.now() >= this.down }
  /** Milliseconds a letter. */
  private get pace() { return this.lately.ms / this.lately.letters || 0 }
  private get quick() { return this.lately.seconds * 1000 > this.lately.ms * QUICK && Date.now() < this.late }
  /** Quick: it gets round to every line, so one that isn't there yet is worth a longer wait. */
  status() { return !this.base ? 'none' : !this.there ? 'away' : this.quick ? 'quick' : 'here' }

  /** Whoever tells the stories in this house, if the server still has them. */
  private get teller() { const id = this.store?.setting('teller'); return this.tellers.find(t => t.id === id) }
  /** Who there is to choose from, and who it is now. Nothing, where the server lists nobody. */
  offer() {
    void this.list()
    return this.tellers.length ? { chosen: this.teller?.id ?? '', list: this.tellers.map(({ id, name, model }) => ({ id, name, model })) } : undefined
  }
  /** `''` is the server's own voice again. */
  choose(id: string) { if (!id || this.tellers.some(t => t.id === id)) this.store?.set('teller', id) }
  async sample(id: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    if (!this.base) return
    await this.list()
    const t = this.tellers.find(x => x.id === id)
    if (!id || t) return (await this.ask(TRY, t).catch(() => undefined))?.sound?.wav()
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
   *  asking for it. `due`: in how long it's wanted. A quick voice says them all. Any other leaves out what
   *  can't be ready by then, so it speaks the lines still to come and not the ones already read. */
  say(text: string, due = 15_000): string {
    const id = Bun.hash(`${this.teller?.id ?? ''} ${text}`).toString(36), now = Date.now()
    let c = this.clips.get(id)
    if (!c || (c.state === 'missed' && now - c.wanted > 20_000)) {
      let done!: Clip['done']
      const sound = new Promise<Sound | undefined>(yes => { done = yes })
      this.clips.delete(id)
      this.clips.set(id, c = { text, due: 0, wanted: now, state: 'waiting', sound, done })
      for (const [old, x] of this.clips) { if (this.clips.size <= KEEP) break; if (x.state === 'done' || x.state === 'missed') this.clips.delete(old) }
    }
    // The ones asked for last are the last to be thrown away.
    else { this.clips.delete(id); this.clips.set(id, c) }
    if (c.state === 'waiting') { c.due = now + due; c.wanted = now; void this.speakOn() }
    return `/audio/${id}`
  }
  clip(id: string) { return this.clips.get(id)?.sound }

  /** Lines nobody is waiting for any more, though somebody may again. A page that has asked for one holds a request
   *  open for it, and a browser has only six for everything. */
  private letGo() { for (const [id, c] of this.clips) if (c.state === 'waiting' && Date.now() - c.wanted > 2000) { this.clips.delete(id); c.done() } }
  private async speakOn() {
    this.letGo()
    if (this.busy) return
    this.busy = true
    for (let c; (c = this.next());) {
      c.state = 'speaking'
      const from = Date.now()
      this.late = from + PATIENCE + 2 * this.pace * c.text.length
      const sound = await this.speak(c.text, c.done).catch(e => { log('voice', (e as Error).message); return undefined })
      this.late = Infinity
      // Long lines say more about it than short ones, and the last ones more than those before. One that fails has to
      // show again how quick it is.
      if (!sound || sound.broken) this.lately = { letters: 0, seconds: 0, ms: 0 }
      else for (const [k, n] of [['letters', c.text.length], ['seconds', sound.seconds], ['ms', Date.now() - from]] as const) this.lately[k] = this.lately[k] * .7 + n
      this.settle(c, sound)
    }
    this.busy = false
  }
  private settle(c: Clip, sound?: Sound) { c.state = sound && !sound.broken ? 'done' : 'missed'; c.wanted = Date.now(); c.done(sound) }
  private next(): Clip | undefined {
    this.letGo()
    const now = Date.now(), list = [...this.clips.values()].filter(c => c.state === 'waiting')
    if (!this.there) list.forEach(c => this.settle(c))
    // A TV that has gone on asks for other lines, several times a second: those come first.
    const gone = (c: Clip) => Number(now - c.wanted > 500)
    const left = list.filter(c => c.state === 'waiting').sort((a, b) => gone(a) - gone(b) || a.due - b.due)
    if (this.quick) return left[0]
    const ready = left.find(c => now + this.pace * c.text.length <= c.due + PATIENCE) ?? left[left.length - 1]
    for (const c of left) { if (c === ready) break; this.settle(c) }
    return ready
  }

  /** `begun`: its sound can be played from here on. */
  private async speak(text: string, begun: (sound: Sound) => void): Promise<Sound | undefined> {
    const input = spoken(text)
    if (!/[\p{L}\d]/u.test(input)) return
    try {
      // Only a chosen voice that isn't known yet is worth the wait.
      const list = this.list()
      if (!this.tellers.length && this.store?.setting('teller')) await list
      const his = this.teller && Date.now() >= this.hoarse && await this.ask(input, this.teller, begun).catch(() => undefined)
      // A line the chosen voice can't say is told in the server's own.
      const got = his && his.sound ? his : await this.ask(input, {}, begun)
      if (got.sound) {
        this.bad = 0
        if (got.sound.broken) this[got === his ? 'hoarse' : 'down'] = Date.now() + 60_000
        return got.sound
      }
      // One bad clip is one silent line. Three in a row is a voice that isn't well.
      if (++this.bad > 2) { this.bad = 0; this.down = Date.now() + 60_000 }
      throw new Error(`answered ${got.status}, with nothing to play`)
    } catch (e) {
      if (!/nothing to play/.test((e as Error).message)) this.down = Date.now() + 60_000
      throw e
    }
  }
  private async ask(input: string, { model, voice, language }: Partial<Teller> = {}, begun?: (sound: Sound) => void): Promise<{ status: number; sound?: Sound }> {
    const from = Date.now(), sound = new Sound()
    const { ok, status, body } = await fetch(`${this.base}/v1/audio/speech`, {
      method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json' },
      // Streamed, because on a shared server answers that aren't can end up in each other's file.
      body: JSON.stringify({ model: model ?? MODEL, input, voice, language, response_format: 'wav', stream: true, params: { max_new_tokens: limit(input) } }),
    })
    let on = false
    try {
      for await (const bytes of (body ?? []) as unknown as AsyncIterable<Uint8Array>) {
        if (!ok) break
        sound.push(bytes)
        if (!on && holds(sound.seconds, (Date.now() - from) / 1000, input)) { on = true; begun?.(sound) }
      }
    } catch (e) {
      if (!on) throw e
      log('voice', `broke off: ${(e as Error)?.message}`)
      sound.end(true)
    }
    if (!sound.over) sound.end()
    return { status, sound: sound.seconds > 0.03 ? sound : undefined }
  }
}

/** Letters in a second of speech, about. */
const LETTERS = 14
/** Whether a line can be played from here on without running dry: if the next piece of it takes as long as all there is
 *  did, and if the rest comes at seven tenths of the speed so far. */
const holds = (seconds: number, took: number, input: string): boolean =>
  seconds > 0.3 + took + Math.max(0, 1 - 0.7 * seconds / took) * input.length / LETTERS

/** An engine can miss the end of a sentence and go on for minutes, and hanging up doesn't stop it. So it may make twice
 *  the sound its words need, at 12.5 tokens a second. A server that doesn't know this ignores it. */
const limit = (input: string): string => `${Math.ceil(2 * 12.5 * (1 + input.length / LETTERS))}`

/** A voice's name as a person would read it: '/clips/old_tom.wav' and 'old_tom+gravel.6' are both Old Tom. */
export const called = (voice: string): string =>
  voice.split('+')[0]!.split('/').pop()!.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim().replace(/(^| )\p{Ll}/gu, c => c.toUpperCase()) || voice

/** For the ear: capitals are for the eye, and an ellipsis is a pause. */
export const spoken = (text: string): string =>
  text.replace(/\b[A-Z]{2,}(?:[ ’'][A-Z]+)*\b/g, m => /^[IVX]+$/.test(m) ? m : m.toLowerCase()).replace(/_{2,}/g, 'blank').replace(/…/g, '...')
