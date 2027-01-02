// The TV's own sound: speech that's played while it comes, and what becomes of it when something's wrong.
import { expect, test } from 'bun:test'
import { browser, LATENCY, type Laid } from './page'

const RATE = 48_000
/** A page that gets these pieces of speech, each when it's sent. */
function page(rate = 24_000) {
  const laid: Laid[] = [], noises: number[] = [], at = { now: 1 }, server = { old: false, get: undefined as ((url: string) => Promise<unknown>) | undefined }
  let out!: ReadableStreamDefaultController
  const body = new ReadableStream({ start(c) { out = c } })
  const { Sound, how } = browser({
    clock: () => at.now, laid: x => void laid.push(x), noise: t => void noises.push(t),
    get: async url => server.get ? server.get(url) : { ok: true, headers: { get: () => String(rate) }, ...(server.old ? { arrayBuffer: () => new Response(body).arrayBuffer() } : { body }) },
  })
  noises.length = 0
  return { Sound, how, laid, noises, at, server, send: async (b?: Uint8Array) => { if (b) out.enqueue(b); else out.close(); await Bun.sleep(1) }, cut: async () => { out.error(null); await Bun.sleep(1) } }
}
const tone = (rate: number, seconds: number, hz = 300) => new Uint8Array(Int16Array.from({ length: rate * seconds }, (_, i) => Math.round(9000 * Math.sin(2 * Math.PI * hz * i / rate))).buffer)

test.each([24_000, 16_000, 22_050, 44_100, 48_000])('pieces of speech at %p are one sound, wherever they were cut', async rate => {
  const { Sound, laid, send } = page(rate), all = tone(rate, 3)
  const clip = Sound.clip('/audio/a')
  for (let i = 0, n = 1; i < all.length; i += n) { n = 1 + (i * 7919 + 31_337) % 40_000; await send(all.slice(i, i + n)); if (!i) void clip.then(Sound.speak) }
  await send()
  expect((await clip).whole).toBe(true)
  expect(laid.length).toBeGreaterThan(3)
  let ends = Math.round(laid[0]!.at * RATE)
  const out: number[] = []
  for (const { at, data } of laid) { expect(Math.abs(at * RATE - ends)).toBeLessThan(1e-6); ends += data.length; out.push(...data) }
  expect(Math.abs(out.length - 3 * RATE)).toBeLessThan(3)
  // Every sample is where the tone is, and not only near the seams.
  let worst = 0
  for (let i = 100; i < out.length - 100; i++) worst = Math.max(worst, Math.abs(out[i]! - 9000 / 32_768 * Math.sin(2 * Math.PI * 300 * i / RATE)))
  expect(worst).toBeLessThan(0.002)
})
test('whoever taps on hears no more of it, nor what was still to come', async () => {
  const { Sound, laid, at, send } = page(), all = tone(24_000, 4)
  const clip = Sound.clip('/audio/a')
  await send(all.slice(0, 96_000))
  Sound.speak(await clip)
  at.now = 1.5
  expect(Sound.said()).toBeCloseTo(0.5 - 0.03 - LATENCY, 2)
  Sound.hushVoice()
  await send(all.slice(96_000))
  expect(laid.map(x => x.stopped)).toEqual(laid.map(() => 1.5))
  expect(Sound.said()).toBe(0)
})
test('speech that runs dry goes on where it was, when there’s more', async () => {
  const { Sound, laid, at, send } = page(), all = tone(24_000, 2)
  const clip = Sound.clip('/audio/a')
  await send(all.slice(0, 48_000))
  Sound.speak(await clip)
  at.now = 4
  expect(Sound.said()).toBeCloseTo(1, 2)
  await send(all.slice(48_000))
  await send()
  expect(laid.find(x => x.at > 3)!.at).toBeCloseTo(4.03, 3)
  at.now = 4.63
  expect(Sound.said()).toBeCloseTo(1.6 - LATENCY, 2)
})
test('a browser that can’t read an answer while it comes gets it whole', async () => {
  const { Sound, laid, server, send } = page()
  server.old = true
  const clip = Sound.clip('/audio/a')
  await send(tone(24_000, 2).slice(0, 30_001)); await send(tone(24_000, 2).slice(30_001)); await send()
  Sound.speak(await clip)
  expect(laid.map(x => x.data.length)).toEqual([2 * RATE])
})
test('a tenth of a second of sound is kept ready, and one that goes with something on the stage is heard when that’s seen', () => {
  const { Sound, how, noises, at } = page()
  expect(how).toEqual({ latencyHint: 0.1 })
  Sound.play('thud', 0.5)
  expect(noises[0]! + LATENCY).toBeCloseTo(at.now + 0.51, 5)
  noises.length = 0
  Sound.play('thud')
  expect(noises[0]).toBeCloseTo(at.now + 0.01, 5)
})
test('a line that couldn’t be had can be asked for again, however many came between', async () => {
  const { Sound, server } = page()
  server.get = async () => ({ ok: false })
  expect(await Sound.clip('/audio/a')).toBeNull()
  for (const x of 'bcdefghijkl') void Sound.clip(`/audio/${x}`)
  expect(await Sound.clip('/audio/a')).toBeNull()
})
test('half a line that broke off isn’t kept', async () => {
  const { Sound, send, cut } = page(), half = Sound.clip('/audio/a')
  await send(tone(24_000, 1))
  expect((await half).whole).toBe(false)
  expect(Sound.clip('/audio/a')).toBe(half)
  await cut()
  expect(Sound.clip('/audio/a')).not.toBe(half)
})
test('a clip that fails late takes none of the others’ places', async () => {
  const { Sound, server } = page(), hung = Promise.withResolvers<void>()
  server.get = async url => { if (url === '/audio/a') { await hung.promise; return { ok: false } } return { ok: true, headers: { get: () => '24000' }, arrayBuffer: async () => new ArrayBuffer(4800) } }
  const ask = (list: string) => [...list].map(x => Sound.clip(`/audio/${x}`))
  ask('a')
  const kept = ask('bcdefghijklm').at(-1)
  hung.resolve()
  await Bun.sleep(1)
  ask('nopqrstuvwxy')
  expect(ask('m')[0]).not.toBe(kept)
})
