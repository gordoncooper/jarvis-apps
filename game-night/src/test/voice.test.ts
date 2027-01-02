// The narrator's voice: what a shared speech server does to it, and what the sofa hears of a slow one.
import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Sound } from '../src/io/sound'
import { Store } from '../src/io/store'
import { called, Voice } from '../src/io/voice'
import { TAKES } from './standin'

type Asked = { model: string; input: string; voice?: string; language?: string; stream?: boolean; params?: { max_new_tokens: string } }
const asked: Asked[] = []
/** `pieces`: how many its sound comes in, `ms` apart, and `off`: after how many of them the line goes dead. */
let answer: (a: Asked, n: number) => { ms?: number; status?: number; bytes: number; pieces?: number; off?: number } = () => ({ bytes: 4000 })
/** The voices it lists. Nobody, as from a server that has no such list. */
let voices: object[] | undefined, listing = 0
const TOM = { model: 'speak-well', voices: [{ name: '/clips/old_tom.wav' }] }, MABEL = { model: 'speak-fast', voices: [{ name: 'aunt_mabel', language: 'en' }] }
const server = Bun.serve({ port: 0, async fetch(req) {
  if (new URL(req.url).pathname === '/v1/audio/voices') await Bun.sleep(listing)
  if (new URL(req.url).pathname === '/v1/audio/voices') return voices ? Response.json({ data: voices }) : new Response('no such page', { status: 404 })
  const a = await req.json() as Asked
  asked.push(a)
  const { ms = 0, status = 200, bytes, pieces = 1, off = pieces } = answer(a, asked.length), all = wav(bytes), size = Math.ceil(all.length / pieces)
  return new Response(new ReadableStream({ async start(c) {
    for (let i = 0; i < off; i++) { await Bun.sleep(ms); try { c.enqueue(all.slice(i * size, (i + 1) * size)) } catch { return } }
    if (off < pieces) c.error(null); else c.close()      // Bun prints an Error, and not this
  } }), { status })
} })
afterAll(() => void server.stop(true))
const base = `http://localhost:${server.port}`

/** Streamed, so with no length in the header. 32,000 bytes play for a second. `kind`: 1 is whole numbers, 3 fractions. */
function wav(bytes: number, length = 0xFFFFFFFF, channels = 1, bits = 16, kind = 1): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(44 + bytes), v = new DataView(b.buffer), text = (at: number, s: string) => [...s].forEach((c, i) => { b[at + i] = c.charCodeAt(0) })
  text(0, 'RIFF'); v.setUint32(4, length, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, kind, true); v.setUint16(22, channels, true); v.setUint32(24, 16_000, true); v.setUint16(34, bits, true)
  text(36, 'data'); v.setUint32(40, length, true)
  return b
}
const id = (url: string) => url.slice(7)
const until = async (yes: () => boolean, ms = 3000) => { const from = Date.now(); while (!yes()) { if (Date.now() - from > ms) throw new Error('waited too long'); await Bun.sleep(2) } return Date.now() - from }
/** Goes on asking for these, as a table does several times a second, and says which could be played. */
async function heard(voice: Voice, lines: string[]) {
  const out: boolean[] = []
  for (const l of lines) out.push(!!(await voice.clip(id(voice.say(l)))))
  return out
}

test('every answer is asked for as a stream', async () => {
  asked.length = 0; answer = () => ({ bytes: 4000 })
  const v = new Voice(base), clip = await v.clip(id(v.say('Good evening.')))
  expect(asked).toEqual([{ model: 'speak', input: 'Good evening.', response_format: 'wav', stream: true, params: { max_new_tokens: '49' } } as never])
  expect([clip!.rate, clip!.seconds]).toEqual([16_000, 0.125])
})
test('a WAV is understood wherever it’s cut, and given on as 16-bit samples with a length', () => {
  const read = (bytes: Uint8Array, cut: number) => { const s = new Sound(); for (let i = 0; i < bytes.length; i += cut) s.push(bytes.slice(i, i + cut)); s.end(); return s }
  const tone = [0, 9000, -9000, 32767, -32768, 1], plain = wav(12), two = wav(24, 24, 2), fine = wav(18, 18, 1, 24), finer = wav(24, 24, 1, 32), real = wav(24, 0, 1, 32, 3)
  const put = (w: Uint8Array, at: number, x: number) => new DataView(w.buffer).setInt16(44 + at, x, true)
  tone.forEach((x, i) => { put(plain, i * 2, x); put(two, i * 4, x); put(fine, i * 3 + 1, x); put(finer, i * 4 + 2, x); new DataView(real.buffer).setFloat32(44 + i * 4, x / 32768, true) })
  // Another chunk before the sound, as some servers write one, and one behind it.
  const more = new Uint8Array([...two.slice(0, 36), ...'LIST'].map(x => typeof x === 'string' ? x.charCodeAt(0) : x).concat([3, 0, 0, 0, 1, 2, 3, 0], [...two.slice(36)], [7, 7, 7, 7, 7, 7, 7, 7]))
  for (const cut of [1, 3, 7, 45, 1000]) for (const bytes of [plain, two, fine, finer, real, more]) {
    const out = new DataView(read(bytes, cut).wav().buffer)
    expect([out.byteLength, out.getUint32(4, true), out.getUint32(24, true), out.getUint32(40, true)]).toEqual([56, 48, 16_000, 12])
    tone.forEach((x, i) => expect(Math.abs(out.getInt16(44 + i * 2, true) - x)).toBeLessThan(3))
  }
  for (const bad of [new Uint8Array(5000), wav(0), new Uint8Array(0), wav(4000, 4000, 1, 8)]) expect(read(bad, 100).seconds).toBe(0)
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
/** All that reaches a page, and when its first and its last piece did. */
async function poured(s: Sound) { const from = Date.now(), got: number[] = []; let bytes = 0; for await (const b of s.stream() as unknown as AsyncIterable<Uint8Array>) { bytes += b.length; got.push(Date.now() - from) } return { bytes, first: got[0]!, last: got.at(-1)! } }
const LONG = 'The whole village has come out to look at you, and nobody has the heart to say that the dragon left on Tuesday.'
test('a line can be heard from its first sound on, where it comes quicker than it plays', async () => {
  // Eight seconds of it, in one.
  answer = () => ({ ms: 50, pieces: 20, bytes: 256_000 })
  const v = new Voice(base), from = Date.now(), sound = (await v.clip(id(v.say(LONG))))!
  expect(Date.now() - from).toBeLessThan(300)
  const { bytes, first, last } = await poured(sound)
  expect(bytes).toBe(256_000)
  expect(first).toBeLessThan(200)
  expect(last).toBeGreaterThan(600)
})
test('and where it doesn’t, not before it can be heard out', async () => {
  // Eight seconds of it in ten: whoever starts at once is left hanging in the middle of a word. A tenth of that here.
  answer = () => ({ ms: 50, pieces: 20, bytes: 25_600 })
  const v = new Voice(base), from = Date.now(), sound = (await v.clip(id(v.say(LONG))))!
  expect(Date.now() - from).toBeGreaterThan(900)
  expect(sound.over).toBe(true)
})
test('a page is told when a line breaks off in the middle', async () => {
  answer = () => ({ ms: 20, pieces: 20, off: 12, bytes: 256_000 })
  const v = new Voice(base), sound = (await v.clip(id(v.say(LONG))))!
  expect(await poured(sound).then(() => 'whole', () => 'broke off')).toBe('broke off')
  expect(sound.seconds).toBeGreaterThan(3)
})
const swift = (a: Asked) => ({ ms: a.input.length * TAKES.letter, bytes: a.input.length * 32 * TAKES.plays })
/** A voice that has shown how quick it is. */
async function known() { answer = swift; const v = new Voice(base); await heard(v, ['It is as quick as this.']); await until(() => v.status() === 'quick'); asked.length = 0; return v }
test('a quick voice says every line, however long it takes and however late it is', async () => {
  const v = await known()
  // All but the last of these take longer than a TV waits for a voice it doesn't know.
  const lines = [LONG + ' Or so they say.', LONG + ' It was raining.', 'Nobody claps.'], got = lines.map(l => v.clip(id(v.say(l, 0))))
  const asking = setInterval(() => lines.forEach(l => v.say(l, 0)), 100)
  expect((await Promise.all(got)).map(Boolean)).toEqual([true, true, true])
  clearInterval(asking)
}, 10_000)
test('one that was quick and hangs isn’t called quick for long', async () => {
  const v = await known()
  answer = () => ({ ms: 4000, bytes: 64_000 })
  void v.say('And then it isn’t.')
  expect(v.status()).toBe('quick')
  expect(await until(() => v.status() === 'here')).toBeLessThan(2000)
})
test('what the TV asks for now comes before what it has stopped asking for', async () => {
  const v = await known()
  void v.say(LONG, 0); v.say('You may sit down.', 1000); v.say('And so you sit.', 2000)
  await Bun.sleep(900)
  expect(await v.clip(id(v.say('Somebody has heard enough.', 3000)))).toBeDefined()
  expect(asked.map(a => a.input)).toEqual([LONG, 'Somebody has heard enough.'])
})
test('a line that nobody wanted for a while can be wanted again', async () => {
  answer = a => ({ ms: a.input === LONG ? 2300 : 0, bytes: 64_000 })
  const v = new Voice(base)
  void v.say(LONG)
  v.say('It’s a tie.')
  await Bun.sleep(2400)
  expect(await heard(v, ['It’s a tie.'])).toEqual([true])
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
test('no line waits for the list of voices but the first of a chosen one', () => house(async open => {
  voices = [TOM]
  const v = await open(), quick = async (line: string) => { const from = Date.now(); expect(await heard(v, [line])).toEqual([true]); expect(Date.now() - from).toBeLessThan(400) }
  const again = () => { (v as unknown as { asked: number }).asked -= 61_000 }
  listing = 800
  try {
    again(); await quick('One.')
    // Nor where nobody is listed.
    voices = undefined; again(); await Bun.sleep(900); again(); await quick('Two.')
  } finally { listing = 0 }
}))
test('a chosen voice that breaks off in the middle rests, and the server’s own goes on', () => house(async open => {
  voices = [TOM]
  const v = await open(), all = async (line: string) => { const s = (await v.clip(id(v.say(line))))!; await until(() => s.over); return !s.broken }
  v.choose('speak-well /clips/old_tom.wav')
  answer = a => ({ ms: 5, pieces: 20, off: a.voice ? 12 : 20, bytes: 256_000 })
  expect([await all(`${LONG} One.`), await all(`${LONG} Two.`), await all(`${LONG} Three.`)]).toEqual([false, true, true])
  expect(v.status()).not.toBe('away')
}))
test('a voice that has failed has to show again how quick it is, and half a line isn’t kept', async () => {
  const v = await known()
  answer = () => ({ ms: 5, pieces: 20, off: 12, bytes: 256_000 })
  const half = (await v.clip(id(v.say(LONG))))!
  await until(() => half.over)
  Object.assign(v, { down: 0 })
  expect(v.status()).toBe('here')
  answer = swift
  for (const c of (v as unknown as { clips: Map<string, { wanted: number }> }).clips.values()) c.wanted -= 21_000
  const whole = (await v.clip(id(v.say(LONG))))!
  await until(() => whole.over)
  expect(whole.broken).toBe(false)
})
test('a line that was told long ago is still there when it’s told again', async () => {
  answer = () => ({ bytes: 4000 })
  const v = new Voice(base), tie = 'It’s a tie.'
  await heard(v, [tie, ...Array.from({ length: 39 }, (_, i) => `Line ${i}.`)])
  const again = v.say(tie)
  v.say('Something new.')
  expect(await v.clip(id(again))).toBeDefined()
})
test('a page that has gone on isn’t left waiting for a line, whatever the voice is at', async () => {
  const v = await known()
  answer = () => ({ ms: 5000, bytes: 64_000 })
  void v.say(LONG)
  let free = false
  void v.clip(id(v.say('You may sit down.')))!.then(() => { free = true })
  const asking = setInterval(() => v.say('And so you sit.'), 100)
  await until(() => free)
  clearInterval(asking)
})
