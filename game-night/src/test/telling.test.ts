// One table and a storyteller that behaves in every way they do: what gets read out, and how long
// the room waits for it.
import { afterAll, beforeEach, expect, test } from 'bun:test'
import { adventures } from '../src/adventures'
import { Model, TIMES } from '../src/io/model'
import { Room, WAITS, type Screen } from '../src/io/room'
import { Studio } from '../src/io/studio'
import { Voice } from '../src/io/voice'
import { standin } from './standin'
import { EASY, play } from './players'

// Every test file shares these, so they go back as they were.
const usual = { ...WAITS }
afterAll(() => void Object.assign(WAITS, usual))
Object.assign(WAITS, { judge: 700, first: 900, gap: 250 })
const server = standin(0, 10), base = `http://localhost:${server.port}`
afterAll(() => void server.stop(true))
const mode = (m: string) => fetch(`${base}/mode`, { method: 'POST', body: m })
beforeEach(() => { TIMES.slow = 120_000 })

/** At a moment that takes ideas, with the light on somebody. */
function table(model = new Model(base), voice = new Voice(undefined)) {
  const room = new Room('BCDF', { shelf: adventures, model, voice, studio: new Studio(undefined, '/nowhere'), holder: () => undefined }, undefined, false)
  const got: { t: string; v: any }[] = [], tv: Screen = { send: s => got.push(JSON.parse(s)), close() {} }
  const g = room.g
  ;['Sam', 'Ana', 'Theo', 'Bea'].forEach((n, i) => g.join(n, (['lead', 'conjuror', 'musician', 'stagehand'] as const)[i]!, `token-${i}`))
  g.begin('dragon', 'family', 7)
  const clock = { t: Date.now() }, now = (g as any).now
  ;(g as any).now = () => clock.t
  play(g, clock, 7, { ...EASY, ideas: 0 }, undefined, undefined, x => x.stage?.at === 'choosing' && x.stage.kind === 'spot' && !!(x.beat() as any).own)
  g.jobs = []
  ;(g as any).now = now
  g.e.since = g.e.at = Date.now()
  room.addTable(tv)
  return { room, g, model, said: () => [...new Set(got.flatMap(m => m.v?.telling?.lines.filter((l: any) => l.model).map((l: any) => l.text) ?? []))] as string[] }
}
type Table = ReturnType<typeof table>
const until = async (yes: () => boolean, ms = 4000) => { const from = Date.now(); while (!yes()) { if (Date.now() - from > ms) throw new Error('waited too long'); await Bun.sleep(5) } return Date.now() - from }
const idea = ({ room, g }: Table, text = 'I offer it a turnip') => { g.tap((g.stage as any).pid, { do: 'idea', text, turn: g.e.turn }); room.push() }
const roll = ({ room, g }: Table) => { g.tap((g.stage as any).pid, { do: 'roll', turn: g.e.turn }); room.push(); while (g.stage!.at === 'rolling') { g.e.since -= 10_000; room.tick() } }
const RUBBISH = /Gandromedon|language model|golden key|Philippa|dies|XP|她|dragonlance|Bad Gateway|narration/

test('a good one tells it, a sentence at a time', async () => {
  await mode('good')
  const t = table()
  idea(t)
  await until(() => t.g.stage!.at === 'helping')
  expect((t.g.stage as any).deed.say.length).toBeGreaterThan(10)
  roll(t)
  await until(() => !(t.g.stage as any).wait)
  expect(t.said().length).toBeGreaterThan(0)
})

test('whatever rubbish comes back, none of it is read out and the evening goes on', async () => {
  await mode('nonsense')
  const all: string[] = []
  for (let i = 0; i < 24; i++) {
    const t = table()
    idea(t)
    await until(() => t.g.stage!.at !== 'choosing' || !(t.g.stage as any).judging)
    if (t.g.stage!.at !== 'helping') continue
    all.push((t.g.stage as any).deed.say)
    roll(t)
    await until(() => !(t.g.stage as any).wait)
    all.push(...t.said())
  }
  expect(all.length).toBeGreaterThan(12)
  expect(all.filter(s => RUBBISH.test(s))).toEqual([])
}, 30_000)

test.each([['hang', 900], ['stall', 1300], ['endless', 900], ['off', 400]])('one that’s %p costs the room a moment, not a minute', async (m, most) => {
  await mode(m)
  const t = table()
  idea(t)
  expect(await until(() => t.g.stage!.at === 'helping')).toBeLessThan(most)
  roll(t)
  expect(await until(() => !(t.g.stage as any).wait)).toBeLessThan(most + 300)
  // Something was said about it, whoever wrote it.
  expect((t.g.stage as any).lines?.length ?? 1).toBeGreaterThan(0)
  await mode('good')
})

test('a shared server lists its models in another order every time, and most of them don’t talk', async () => {
  const all = ['transcribe', 'chat', 'speak', 'embeddings', 'picture', 'another']
  let list = all
  const shared = Bun.serve({ port: 0, fetch: () => Response.json({ data: list.map(id => ({ id })) }) })
  const read = async (m: any) => { m.asked = 0; return m.which(new AbortController().signal) }
  try {
    const model = new Model(`http://localhost:${shared.port}`)
    expect(await read(model)).toBe('chat')
    // The one it has been, wherever it stands in the list, for as long as it's there.
    for (let i = 1; i < all.length; i++) { list = [...all.slice(i), ...all.slice(0, i)]; expect([list[0], await read(model)]).toEqual([list[0], 'chat']) }
    list = all.filter(m => m !== 'chat')
    expect(await read(model)).toBe('another')
    list = ['transcribe', 'speak', 'embeddings', 'picture']
    await expect(read(model)).rejects.toThrow('none that talks')
  } finally { void shared.stop(true) }
})

test('twice too slow, and it’s let be for a while', async () => {
  await mode('hang')
  const model = new Model(base)
  for (const status of ['struggling', 'away']) {
    const t = table(model)
    idea(t)
    await until(() => t.g.stage!.at === 'helping')
    roll(t)
    // What couldn't be understood in time isn't asked about again.
    expect((t.g.stage as any).wait).toBeUndefined()
    expect(model.status()).toBe(status as never)
  }
  await mode('good')
})

test('an idea waits no longer in all than it says, however busy the model is', async () => {
  // Everything ten times faster than a room. The first word comes after eighteen seconds of it.
  const was = { ...WAITS }, tardy = TIMES.tardy
  Object.assign(WAITS, { judge: 1200, first: 2000, gap: 900 })
  TIMES.tardy = 1200
  await mode('busy')
  const model = new Model(base), waited: number[] = []
  for (let i = 0; i < 4; i++) {
    const t = table(model)
    idea(t)
    let ms = await until(() => t.g.stage!.at === 'helping')
    roll(t)
    ms += await until(() => !(t.g.stage as any).wait)
    waited.push(ms)
  }
  expect(Math.max(...waited)).toBeLessThan(2100)
  // Twice is enough to know: after that nobody waits at all.
  expect(waited.slice(2).every(ms => ms < 100)).toBe(true)
  expect(model.status()).toBe('away')
  // And one that only just understands it in time has only what's left to say what came of it.
  await mode('wait:1000,9000')
  const t = table()
  idea(t)
  const first = await until(() => t.g.stage!.at === 'helping')
  roll(t)
  const then = await until(() => !(t.g.stage as any).wait)
  expect(first).toBeGreaterThan(900)
  expect(then).toBeGreaterThan(300)
  expect(first + then).toBeLessThan(2200)
  Object.assign(WAITS, was)
  TIMES.tardy = tardy
  await mode('good')
}, 15_000)

test('an answer nobody was waiting for shows a busy model up before an idea has to', async () => {
  const tardy = TIMES.tardy
  TIMES.tardy = 300
  await mode('busy')
  const model = new Model(base), ask = { system: '', user: 'Sam decides to: go.', schema: { type: 'object', properties: { narration: { type: 'string' } } }, tokens: 9 }
  for (let i = 0; i < 2; i++) { expect(model.there).toBe(true); await model.ask(ask, () => {}, new AbortController().signal) }
  expect(model.there).toBe(false)
  // And a third time, it's left alone for twice as long.
  ;(model as any).down = 0
  await model.ask(ask, () => {}, new AbortController().signal)
  expect((model as any).down - Date.now()).toBeGreaterThan(TIMES.slow * 1.9)
  TIMES.tardy = tardy
  await mode('good')
}, 15_000)
