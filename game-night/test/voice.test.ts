// The narrator's voice: what a shared speech server does to it, and what the sofa hears of a slow one.
import { afterAll, expect, test } from 'bun:test'
import { Voice, whole } from '../src/io/voice'

type Asked = { model: string; input: string; voice?: string; stream?: boolean }
const asked: Asked[] = []
let answer: (a: Asked, n: number) => { ms?: number; status?: number; bytes: number } = () => ({ bytes: 4000 })
const server = Bun.serve({ port: 0, async fetch(req) {
  const a = await req.json() as Asked
  asked.push(a)
  const { ms = 0, status = 200, bytes } = answer(a, asked.length)
  await Bun.sleep(ms)
  return new Response(wav(bytes) as Uint8Array<ArrayBuffer>, { status })
} })
afterAll(() => void server.stop(true))
const base = `http://localhost:${server.port}`

/** Streamed, so with no length in the header. */
function wav(bytes: number, length = 0xFFFFFFFF): Uint8Array {
  const b = new Uint8Array(44 + bytes), v = new DataView(b.buffer), text = (at: number, s: string) => [...s].forEach((c, i) => { b[at + i] = c.charCodeAt(0) })
  text(0, 'RIFF'); v.setUint32(4, length, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); text(36, 'data'); v.setUint32(40, length, true)
  return b
}
const id = (url: string) => url.slice(7, -4)
/** Goes on asking for these, as a table does several times a second, and says which could be played. */
async function heard(voice: Voice, lines: string[]) {
  const out: boolean[] = []
  for (const l of lines) out.push(!!(await voice.clip(id(voice.say(l)))))
  return out
}

test('every answer is asked for as a stream, and is given its length', async () => {
  asked.length = 0; answer = () => ({ bytes: 4000 })
  const v = new Voice(base), clip = await v.clip(id(v.say('Good evening.')))
  expect(asked).toEqual([{ model: 'speak', input: 'Good evening.', response_format: 'wav', stream: true, voice: 'bm_fable' } as never])
  const d = new DataView(clip!.buffer)
  expect([d.getUint32(4, true), d.getUint32(40, true)]).toEqual([4036, 4000])
  expect(whole(wav(4000, 4000))!.length).toBe(4044)
  for (const bad of [new Uint8Array(5000), wav(0), new Uint8Array(0)]) expect(whole(bad)).toBeUndefined()
})
test('one empty clip is one silent line', async () => {
  asked.length = 0; answer = (_, n) => ({ bytes: n === 3 ? 0 : 4000 })
  expect(await heard(new Voice(base), ['One.', 'Two.', 'Three.', 'Four.', 'Five.', 'Six.'])).toEqual([true, true, false, true, true, true])
})
test('three in a row, or no server, and it’s left alone', async () => {
  answer = (_, n) => ({ bytes: n < 3 ? 4000 : 0 }); asked.length = 0
  const v = new Voice(base)
  expect(await heard(v, ['One.', 'Two.', 'Three.', 'Four.', 'Five.'])).toEqual([true, true, false, false, false])
  expect(v.status()).toBe('away')
  const none = new Voice('http://localhost:1')
  expect(await heard(none, ['One.'])).toEqual([false])
  expect(none.status()).toBe('away')
})
test('a server without the storyteller’s voice is asked for its own, whether it says so or says nothing', async () => {
  for (const status of [200, 500]) {
    answer = a => a.voice ? { status, bytes: 0 } : { bytes: 4000 }; asked.length = 0
    const v = new Voice(base)
    expect(await heard(v, ['One.', 'Two.', 'Three.', 'Four.'])).toEqual([true, true, true, true])
    expect(asked.map(a => a.voice ?? '-')).toEqual(['bm_fable', '-', 'bm_fable', '-', '-', '-'])
  }
})
test('a slow voice speaks the lines to come, not the ones already read', async () => {
  // Eight seconds a line against five of reading, forty times faster than a room.
  answer = () => ({ ms: 200, bytes: 4000 })
  const v = new Voice(base), lines = Array.from({ length: 30 }, (_, i) => `This is line number ${i} of thirty.`), READ = 125
  let spoken = 0
  for (let i = 0; i < lines.length; i++) {
    const until = Date.now() + READ
    let clip: unknown
    void v.clip(id(v.say(lines[i]!, 0)))?.then(c => { clip = c })
    while (Date.now() < until) { for (let k = i; k < Math.min(lines.length, i + 5); k++) v.say(lines[k]!, Math.max(0, until - Date.now() - READ + (k - i) * READ) - 1200); await Bun.sleep(5) }
    if (clip) spoken++
  }
  expect(spoken).toBeGreaterThan(9)
})
