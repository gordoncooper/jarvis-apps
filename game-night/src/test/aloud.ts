// A whole evening told aloud, in made-up time: the real table, voice and page scripts, a speech server as quick as a
// real one, and people who tap by themselves. It takes a few seconds.
import { adventures } from '../src/adventures'
import { seeded } from '../src/game/rules'
import type { Model } from '../src/io/model'
import { sample } from '../src/io/sample'
import { Studio } from '../src/io/studio'
import { Voice } from '../src/io/voice'
import { browser, LATENCY } from './page'
import { TAKES } from './standin'

/** One line, as the sofa had it: how long after it was wanted it began, in ms, whether there was a voice in it, and
 *  whether the storyteller wrote it. In seconds: when its sound was heard, and when each of its sentences after the
 *  first was shown. */
export interface Line { text: string; wait: number; said: boolean; model: boolean; sound?: number; parts: string[]; shown: number[] }
/** What a server does with a line: when each piece of its sound comes, in ms from when it was asked, and how long that
 *  piece plays, in seconds. */
export type Engine = (text: string) => { at: number; seconds: number }[]
/** As quick as a real one. */
export const SWIFT: Engine = text => { const n = Math.ceil(text.length * TAKES.letter / TAKES.piece); return Array.from({ length: n }, (_, i) => ({ at: TAKES.first + (i + 1) * text.length * TAKES.letter / n, seconds: text.length * TAKES.plays / 1000 / n })) }

/** Whether it's quiet there, a share of the way through a line: for as long as five letters take, where a sentence ends. */
export const breath = (text: string, share: number) => { const at = Math.floor(share * text.length); return /[.!?…][”’)]* /.test(`${text.slice(Math.max(0, at - 5), at)} `) && at < text.length - 5 }

const made = { now: 1_800_000_000_000, queue: [] as { at: number; n: number; f: () => void }[], n: 0 }
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, now: Date.now, fetch: globalThis.fetch, random: Math.random }
function pretend() {
  Date.now = () => made.now
  globalThis.setTimeout = ((f: () => void, ms = 0) => { made.queue.push({ at: made.now + ms, n: ++made.n, f }); return made.n }) as never
  globalThis.clearTimeout = ((n: number) => { const i = made.queue.findIndex(x => x.n === n); if (i >= 0) made.queue.splice(i, 1) }) as never
}
function stop() { Object.assign(globalThis, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, fetch: real.fetch }); Date.now = real.now; Math.random = real.random; made.queue = [] }
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise<void>(f => setImmediate(f)) }
async function pass(ms: number) {
  const end = made.now + ms
  for (;;) {
    await settle()
    let k = -1
    made.queue.forEach((x, i) => { const y = made.queue[k]; if (x.at <= end && (!y || x.at < y.at || (x.at === y.at && x.n < y.n))) k = i })
    if (k < 0) break
    const [x] = made.queue.splice(k, 1)
    made.now = Math.max(made.now, x!.at)
    x!.f()
  }
  made.now = end
}

/** The TV: its own scripts, and as much of main.js as decides when a line is wanted. */
function tv(voice: Voice, heard: (id: number, n: number) => void) {
  const lines: Line[] = [], gaps: number[] = []
  const clock = () => (made.now - 1_800_000_000_000) / 1000
  let ends = 0
  const page = browser({
    rate: 1600, clock,
    get: async url => { const s = await voice.clip(url.slice(7)); return s ? { ok: true, headers: { get: () => s.rate }, body: s.stream() } : { ok: false } },
    laid({ at, data }) { const l = lines.at(-1)!; if (l.sound === undefined) l.sound = at + LATENCY; else if (at - ends > 1e-4) gaps.push(at - ends); ends = at + data.length / 1600 },
  })
  const { speak } = page.Sound
  page.Sound.speak = (c: unknown) => { lines.at(-1)!.said = true; speak(c) }
  let v: any, free = 0, held = 0, came: number[] = [], id = -1, asked = ''
  const begun = (text: string, parts: string[], model: boolean, wanted: number) => { const l: Line = { text, wait: made.now - wanted, said: false, model, parts, shown: [] }; lines.push(l); return l }
  const reader = page.Reader({
    show: (parts: string[], i: number, l: { text: string; model: boolean }) => { const { shown } = begun(l.text, parts, l.model, Math.max(free, held, came[i] ?? 0)); return (part: number) => { shown[part] = clock() } },
    heard: (t: number, n: number) => { free = made.now + 280; heard(t, n) },
    quick: () => v.extras.voice === 'quick',
    out: () => {},
  })
  return {
    lines, gaps,
    view(now: any) {
      v = now
      const t = v.telling
      if (t) {
        if (t.id !== id) {
          reader.stop(); reader.hold(false); id = t.id; came = []; free = 0; held = made.now
          if (t.title && !t.heard) { const ms = t.lines.length === 1 ? 1100 : 3600; held += ms; reader.hold(true); setTimeout(() => { if (id === t.id) reader.hold(false) }, ms) }
        }
        t.lines.forEach((_: unknown, i: number) => { came[i] ??= made.now })
        reader.tell(t)
        return
      }
      id = -1
      const q = v.confessing?.question ?? (v.at === 'choosing' ? v.ask.question : ''), audio = (v.confessing ?? v.ask)?.audio, key = v.turn + q
      if (key === asked) return
      asked = key
      reader.stop()
      if (!q) return
      const wanted = made.now + 450
      setTimeout(() => { if (asked !== key) return; begun(q, [q], false, wanted); reader.once(audio, q) }, 450)
    },
  }
}

const wait = (ms: number) => new Promise<void>(f => setTimeout(f, ms))
/** A streamed WAV of it, at 800 samples a second: a voice is as good as its pauses here. */
async function* spoken(text: string, pieces: { at: number; seconds: number }[], streams: boolean) {
  const head = new DataView(new ArrayBuffer(44)), name = (at: number, s: string) => [...s].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)))
  name(0, 'RIFF'); name(8, 'WAVEfmt '); name(36, 'data')
  head.setUint32(16, 16, true); head.setUint16(22, 1, true); head.setUint32(24, 800, true); head.setUint16(34, 16, true); head.setUint32(40, 0xFFFFFFFF, true)
  yield new Uint8Array(head.buffer)
  const all: Uint8Array[] = [], seconds = pieces.reduce((n, p) => n + p.seconds, 0)
  let n = 0
  for (const p of pieces) {
    await wait(p.at - made.now)
    const sound = new Uint8Array(Int16Array.from({ length: Math.round(p.seconds * 800) }, () => breath(text, n++ / 800 / seconds) ? 0 : 9000).buffer)
    if (streams) yield sound; else all.push(sound)
  }
  yield* all
}

const SAYS = { judge: 'You take one step back, two steps forward, and begin.', attempt: 'There’s a short pause, while somebody thinks better of it, and then doesn’t.', outcome: 'You do it once, quite slowly, and then again for the people at the back, who have been talking all through the first time and would like you to know it. There’s a silence. Then somebody asks if you do weddings.' }
const storyteller = {
  there: true, status: () => 'here',
  async ask({ schema }: { schema: { properties: Record<string, { enum?: string[] }> } }, on: (s: string) => void, signal: AbortSignal) {
    const p = schema.properties, text = JSON.stringify({ narration: p.effect ? SAYS.outcome : p.test ? SAYS.judge : SAYS.attempt, ...(p.test ? { test: 'warm', hard: false, prop: 'none' } : {}), ...(p.effect ? { effect: p.effect.enum![0] } : {}) })
    await wait(900)
    for (const part of text.match(/[\s\S]{1,7}/g)!) { if (signal.aborted) throw new Error('cancelled'); on(part); await wait(30) }
  },
}

export async function evening(adventure: string, { seed = 1, engine = SWIFT, streams = true, skips = 0 } = {}) {
  let mouth = 0
  pretend()
  try {
    Math.random = seeded(seed, 0).random
    globalThis.fetch = (async (url: string, { body }: { body: string }) => {
      if (!url.endsWith('/speech')) return new Response('', { status: 404 })
      const { input } = JSON.parse(body), pieces = engine(input), from = mouth = Math.max(made.now, mouth)
      mouth += pieces.at(-1)!.at
      return { ok: true, status: 200, body: spoken(input, pieces.map(p => ({ ...p, at: from + p.at })), streams) }
    }) as never
    const voice = new Voice('http://voice'), room = sample({ shelf: adventures, model: storyteller as never, voice, studio: new Studio(undefined, '/nowhere'), holder: () => undefined }, adventure, false)
    ;(room as unknown as { world: { model: Model } }).world.model = storyteller as never
    const screen = { send: (s: string) => { const m = JSON.parse(s); if (m.t === 'view') setTimeout(() => set.view(m.v), 5) }, close() {} }
    const set = tv(voice, (id, n) => setTimeout(() => room.hear(screen, { t: 'heard', id, n }), 5))
    room.addTable(screen)
    const from = made.now
    while (room.g.stage && room.g.stage.at !== 'bows' && made.now - from < 120 * 60_000) {
      room.tick()
      const s = room.g.stage
      if (skips && s?.at === 'telling' && s.heard < s.lines.length && Math.random() < skips / 5) { room.g.heard(s.id, s.lines.length); room.push() }
      await pass(200)
    }
    return { lines: set.lines, gaps: set.gaps, finished: room.g.stage?.at === 'bows' }
  } finally { stop() }
}
