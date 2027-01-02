// The narrator's voice: what a shared speech server does to it, and what the sofa hears of a slow one.
import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store } from '../src/io/store'
import { called, Voice, whole } from '../src/io/voice'

type Asked = { model: string; input: string; voice?: string; language?: string; stream?: boolean; params?: { max_new_tokens: string } }
const asked: Asked[] = []
let answer: (a: Asked, n: number) => { ms?: number; status?: number; bytes: number } = () => ({ bytes: 4000 })
/** The voices it lists. Nobody, as from a server that has no such list. */
let voices: object[] | undefined
const TOM = { model: 'speak-well', voices: [{ name: '/clips/old_tom.wav' }] }, MABEL = { model: 'speak-fast', voices: [{ name: 'aunt_mabel', language: 'en' }] }
const server = Bun.serve({ port: 0, async fetch(req) {
  if (new URL(req.url).pathname === '/v1/audio/voices') return voices ? Response.json({ data: voices }) : new Response('no such page', { status: 404 })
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
  expect(asked).toEqual([{ model: 'speak', input: 'Good evening.', response_format: 'wav', stream: true, params: { max_new_tokens: '49' } } as never])
  const d = new DataView(clip!.buffer)
  expect([d.getUint32(4, true), d.getUint32(40, true)]).toEqual([4036, 4000])
  expect(whole(wav(4000, 4000))!.length).toBe(4044)
  for (const bad of [new Uint8Array(5000), wav(0), new Uint8Array(0)]) expect(whole(bad)).toBeUndefined()
})
test('every piece has a limit of about twice the sound its words need, whoever says it', () => house(async open => {
  voices = [TOM]
  const v = await open()
  v.choose('speak-well /clips/old_tom.wav')
  answer = a => ({ bytes: a.voice ? 0 : 4000 })
  await v.sample('')
  await heard(v, ['Nobody has seen the goat since supper, and the soup is gone. '.repeat(5)])
  expect(asked.map(a => a.model)).toEqual(['speak', 'speak-well', 'speak'])
  for (const { input, params } of asked) {
    const needs = input.length / 14, most = Number(params!.max_new_tokens) / 12.5
    expect(most / needs).toBeWithin(2, 2.5)
  }
}))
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

/** A house with a disk of its own, which outlives the server's stops. */
async function house(run: (open: () => Promise<Voice>) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'game-night-voice-')), open: Store[] = []
  answer = () => ({ bytes: 4000 }); asked.length = 0
  try { await run(async () => { open.push(new Store(dir)); const v = new Voice(base, open.at(-1)); await v.sample('?'); return v }) } finally { voices = undefined; for (const s of open) s.close(); rmSync(dir, { recursive: true, force: true }) }
}
const who = () => asked.map(a => [a.model, a.voice, a.language])

test('until somebody chooses, no voice is asked for, whoever the server lists', () => house(async open => {
  voices = [TOM, MABEL]
  const v = await open()
  expect(v.offer()).toEqual({ chosen: '', list: [{ id: 'speak-fast aunt_mabel', name: 'Aunt Mabel', model: 'speak-fast' }, { id: 'speak-well /clips/old_tom.wav', name: 'Old Tom', model: 'speak-well' }] })
  expect(await heard(v, ['One.'])).toEqual([true])
  expect(who()).toEqual([['speak', undefined, undefined]])
}))
test('the one that’s chosen is asked for as it’s listed, and still is after a restart', () => house(async open => {
  voices = [TOM, MABEL]
  const v = await open()
  v.choose('speak-fast aunt_mabel')
  await heard(v, ['One.'])
  const again = await open()
  expect(again.offer()!.chosen).toBe('speak-fast aunt_mabel')
  await heard(again, ['One.'])
  again.choose('')
  // The line it has already told in one voice is told again in another.
  await heard(again, ['One.'])
  expect(who()).toEqual([['speak-fast', 'aunt_mabel', 'en'], ['speak-fast', 'aunt_mabel', 'en'], ['speak', undefined, undefined]])
}))
test('a line the chosen voice can’t say is told in the server’s own, and the next is asked of it again', () => house(async open => {
  voices = [TOM]
  const v = await open()
  v.choose('speak-well /clips/old_tom.wav')
  for (const status of [200, 500]) {
    asked.length = 0; answer = a => a.voice ? { status, bytes: 0 } : { bytes: 4000 }
    expect(await heard(v, [`One, ${status}.`, `Two, ${status}.`])).toEqual([true, true])
    expect(asked.map(a => a.model)).toEqual(['speak-well', 'speak', 'speak-well', 'speak'])
  }
}))
test('a server without a list offers nobody, and one that lost the voice tells it in its own', () => house(async open => {
  expect((await open()).offer()).toBeUndefined()
  voices = [TOM, MABEL]
  ;(await open()).choose('speak-fast aunt_mabel')
  voices = [TOM]
  const v = await open()
  expect(v.offer()!.chosen).toBe('')
  await heard(v, ['One.'])
  expect(who()).toEqual([['speak', undefined, undefined]])
}))
test('a voice can be heard before it’s chosen, and nobody can ask for one that isn’t there', () => house(async open => {
  voices = [TOM]
  const v = await open()
  expect((await v.sample('speak-well /clips/old_tom.wav'))!.length).toBe(4044)
  expect((await v.sample(''))!.length).toBe(4044)
  expect(await v.sample('speak-well /etc/passwd')).toBeUndefined()
  v.choose('speak-well /etc/passwd')
  expect(v.offer()!.chosen).toBe('')
  expect(asked.map(a => a.voice)).toEqual(['/clips/old_tom.wav', undefined])
}))
test('a voice’s name is one a person can read', () => {
  for (const [voice, name] of [['/clips/old_tom.wav', 'Old Tom'], ['old_tom+gravel.6', 'Old Tom'], ['mabel', 'Mabel'], ['3', '3'], ['/clips/åsa.flac', 'Åsa']]) expect(called(voice!)).toBe(name!)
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
test('a line that was told long ago is still there when it’s told again', async () => {
  answer = () => ({ bytes: 4000 })
  const v = new Voice(base), tie = 'It’s a tie.'
  await heard(v, [tie, ...Array.from({ length: 39 }, (_, i) => `Line ${i}.`)])
  const again = v.say(tie)
  v.say('Something new.')
  expect(await v.clip(id(again))).toBeDefined()
})
