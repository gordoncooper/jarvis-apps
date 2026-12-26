// One table and its phones, without a network: who may do what, two taps at once, and a company
// that's put away and got out again weeks later on another TV.
import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adventures } from '../src/adventures'
import { Model } from '../src/io/model'
import { Room, type Screen, type World } from '../src/io/room'
import { Store } from '../src/io/store'
import { Studio } from '../src/io/studio'
import { Voice } from '../src/io/voice'

const DAY = 86_400_000
const folders: string[] = []
afterEach(() => { for (const f of folders.splice(0)) rmSync(f, { recursive: true, force: true }) })
const folder = () => { const f = mkdtempSync(join(tmpdir(), 'game-night-test-')); folders.push(f); return f }

/** A screen that remembers the last thing it was sent. */
class Fake implements Screen {
  got: { t: string; v: any; text?: string; shelf?: any }[] = []
  send(s: string) { this.got.push(JSON.parse(s)) }
  close() {}
  get v() { return this.got.filter(m => m.t === 'view' || m.t === 'door').at(-1)!.v }
  get kind() { return this.got.filter(m => m.t === 'view' || m.t === 'door').at(-1)!.t }
  get told() { return this.got.filter(m => m.t === 'say').at(-1)?.text }
}
function theatre(dir = folder()) {
  const store = new Store(dir), rooms: Room[] = []
  const world: World = { shelf: adventures, store, model: new Model(undefined), voice: new Voice(undefined), studio: new Studio(undefined, join(dir, 'pictures'), () => {}), holder: id => rooms.find(r => r.g.c.id === id) }
  const table = (code: string) => {
    const bound = store.bound(code)
    const r = new Room(code, world, bound && !world.holder(bound) ? store.load(bound) : undefined), tv = new Fake()
    rooms.push(r); r.addTable(tv)
    return { r, tv }
  }
  const phone = (r: Room, device: string) => { const s = new Fake(); r.addPhone(s, device); return s }
  const close = (r: Room, ...screens: Fake[]) => { for (const s of screens) r.drop(s); r.save(true); rooms.splice(rooms.indexOf(r), 1) }
  return { dir, store, table, phone, close }
}
type Theatre = ReturnType<typeof theatre>
const join_ = (r: Room, s: Fake, name: string, role: string) => r.hear(s, { t: 'join', name, role })
const act = (r: Room, s: Fake, a: Record<string, unknown>) => r.hear(s, { t: 'act', a: { turn: s.v.turn, ...a } })
/** Reads on until somebody has to do something. */
const readOn = (r: Room, tv: Fake) => { for (let i = 0; i < 40 && tv.v.at === 'telling'; i++) r.hear(tv, { t: 'heard', id: tv.v.telling.id, n: tv.v.telling.lines.length }) }
/** As if it had been put away days ago. */
const days = (t: Theatre, id: string, n: number) => { const c = t.store.load(id)!; c.at -= n * DAY; if (c.evening) { c.evening.at -= n * DAY; c.evening.since -= n * DAY } t.store.save(c) }

function begun(t = theatre(), people = 3) {
  const { r, tv } = t.table('BCDF')
  const phones = [['Sam', 'lead'], ['Ana', 'conjuror'], ['Theo', 'musician'], ['Bea', 'stagehand']].slice(0, people).map(([name, role], i) => { const s = t.phone(r, `device-of-${name}-0000`); join_(r, s, name!, role!); expect(s.v.me.host).toBe(i === 0); return s })
  r.hear(phones[0]!, { t: 'begin', adventure: 'dragon', tone: 'family' })
  return { t, r, tv, phones }
}
/** Through the prologue, to the first moment that's somebody's. */
function firstMoment(x: ReturnType<typeof begun>) {
  for (let i = 0; i < 30; i++) {
    readOn(x.r, x.tv)
    const s = x.phones.find(p => p.v.prompt?.kind === 'spot' && p.v.prompt.options)
    if (s) return s
    for (const p of x.phones) if (p.v.prompt?.questions && !p.v.prompt.answered) act(x.r, p, { do: 'answer', answers: Object.fromEntries(p.v.prompt.questions.map((q: any) => [q.as, `${p.v.me.name}’s idea`])) })
      else if (p.v.prompt?.kind === 'vote' && p.v.prompt.chosen === undefined) act(x.r, p, { do: 'vote', i: 0 })
      else if (p.v.prompt?.kind === 'all' && p.v.prompt.chosen === undefined) act(x.r, p, { do: 'job', job: 0 })
    const g = x.r.g
    if (g.stage?.at === 'rolling') { g.e.since = 0; x.r.tick(); g.e.since = 0; x.r.tick(); g.e.since = 0; x.r.tick() }
  }
  throw new Error(`no moment: ${JSON.stringify(x.tv.v).slice(0, 300)}`)
}

describe('coming in', () => {
  test('one part each, whoever was first', () => {
    const t = theatre(), { r } = t.table('BCDF'), a = t.phone(r, 'device-a-00000000'), b = t.phone(r, 'device-b-00000000')
    join_(r, a, 'Sam', 'lead'); join_(r, b, 'Ana', 'lead')
    expect(b.told).toBe('Somebody has just taken that part.')
    expect(b.kind).toBe('door')
    join_(r, b, 'Sam', 'conjuror')
    expect(b.v.me.name).toBe('Sam 2')
  })
  test('a phone is known again without being asked', () => {
    const x = begun(), sam = x.phones[0]!
    x.r.drop(sam)
    expect(x.r.g.player('p1')!.here).toBe(false)
    const again = x.t.phone(x.r, 'device-of-Sam-0000')
    expect(again.v.me.name).toBe('Sam')
    expect(x.r.g.player('p1')!.here).toBe(true)
  })
  test('somebody late walks in, and somebody who leaves can come back', () => {
    const x = begun(); firstMoment(x)
    const late = x.t.phone(x.r, 'device-of-Bea-0000')
    expect(late.v.started).toBe(true)
    join_(x.r, late, 'Bea', 'stagehand')
    expect(late.v.me.hearts).toBe(3)
    act(x.r, late, { do: 'leave' })
    expect(x.r.g.cast.map(p => p.name)).not.toContain('Bea')
    x.r.drop(late)
    expect(x.t.phone(x.r, 'device-of-Bea-0000').v.me.name).toBe('Bea')
    expect(x.r.g.cast.map(p => p.name)).toContain('Bea')
  })
  test('a dead phone’s part can be picked up on another, but not one that’s still here', () => {
    const x = begun(), other = x.t.phone(x.r, 'device-borrowed-0')
    x.r.hear(other, { t: 'claim', pid: 'p2' })
    expect(other.told).toContain('still in the room')
    x.r.drop(x.phones[1]!)
    x.r.hear(other, { t: 'claim', pid: 'p2' })
    expect(other.v.me.name).toBe('Ana')
    expect(x.t.phone(x.r, 'device-of-Ana-0000').kind).toBe('door')
  })
})

describe('two at once', () => {
  test('two friends reach out: one helps, one pays nothing', () => {
    const x = begun(), lit = firstMoment(x), friends = x.phones.filter(p => p !== lit)
    act(x.r, lit, { do: 'choose', i: lit.v.prompt.options.find((o: any) => o.dice).i })
    const turn = lit.v.turn, before = friends.map(f => f.v.me.encores)
    for (const f of friends) x.r.hear(f, { t: 'act', a: { do: 'help', turn } })
    expect(friends.map((f, i) => before[i] - f.v.me.encores)).toEqual([1, 0])
    expect(friends[1]!.told).toBe(`${friends[0]!.v.me.name} got there first.`)
  })
  test('a double tap is one tap, and an old one is too late', () => {
    const x = begun(), lit = firstMoment(x), turn = lit.v.turn, o = lit.v.prompt.options.find((q: any) => q.dice)
    for (let i = 0; i < 3; i++) x.r.hear(lit, { t: 'act', a: { do: 'choose', i: o.i, turn } })
    expect(x.tv.v.at).toBe('helping')
    expect(lit.told).toBe('Somebody got there first.')
    const rolls = lit.v.turn
    x.r.hear(lit, { t: 'act', a: { do: 'roll', turn: rolls } }); x.r.hear(lit, { t: 'act', a: { do: 'roll', turn: rolls } })
    expect(x.r.g.player(lit.v.me.id)!.stats.rolls).toBe(1)
  })
  test('nobody can act for whoever the light is on', () => {
    const x = begun(), lit = firstMoment(x), other = x.phones.find(p => p !== lit)!
    x.r.hear(other, { t: 'act', a: { do: 'choose', i: 0, turn: lit.v.turn } })
    expect(other.told).toBe(`It’s ${lit.v.me.name}’s moment.`)
    expect(x.tv.v.at).toBe('choosing')
  })
  test('rubbish from a phone changes nothing', () => {
    const x = begun(), lit = firstMoment(x), before = JSON.stringify(x.r.g.stage)
    for (const m of [{}, { t: 7 }, { t: 'act' }, { t: 'act', a: null }, { t: 'act', a: { do: 'choose', i: 'x', turn: lit.v.turn } }, { t: 'act', a: { do: 'constructor' } }, { t: 'join', role: 'dragon' }, { t: 'heard', id: 1, n: 9 }, { t: 'act', a: { do: 'idea', text: { a: 1 }, turn: -1 } }, { t: 'claim', pid: 'p1' }, { t: 'open', id: '../x' }, { t: 'begin', adventure: 'constructor', tone: 'family' }]) x.r.hear(lit, m as any)
    expect(JSON.stringify(x.r.g.stage)).toBe(before)
  })
})

describe('put away, and got out again', () => {
  function putAway(n: number) {
    const x = begun(), lit = firstMoment(x), id = x.r.g.c.id
    act(x.r, lit, { do: 'choose', i: lit.v.prompt.options.find((o: any) => o.dice).i })
    act(x.r, lit, { do: 'roll' })
    x.t.close(x.r, x.tv, ...x.phones)
    days(x.t, id, n)
    return { ...x, id, was: x.t.store.load(id)! }
  }
  test('the same TV, the same evening: straight on from where it was', () => {
    const x = putAway(0), { r, tv } = x.t.table('BCDF')
    expect(r.g.c.id).toBe(x.id)
    expect(tv.v.at).toBe('rolling')
    expect(tv.v.paused).toBe(false)
  })
  test('the same TV, three weeks later: it waits, then says where they were', () => {
    const x = putAway(21), { r, tv } = x.t.table('BCDF')
    expect(tv.v).toMatchObject({ at: 'telling', paused: true, again: true })
    const sam = x.t.phone(r, 'device-of-Sam-0000'), ana = x.t.phone(r, 'device-of-Ana-0000')
    expect(sam.v).toMatchObject({ again: true, adventure: 'The Dragon of Little Sorrow' })
    readOn(r, tv)
    expect(tv.v.telling.heard).toBe(0)
    act(r, ana, { do: 'resume' })
    expect(tv.v).toMatchObject({ paused: false, telling: { title: { over: 'Previously' } } })
    // Theo isn't here tonight: nobody waits for him, and he can still come.
    expect(tv.v.cast.map((p: any) => p.name)).toEqual(['Sam', 'Ana'])
    expect(r.g.e).toMatchObject({ act: x.was.evening!.act, clock: x.was.evening!.clock, flags: x.was.evening!.flags })
    expect(r.g.c.players.map(p => [p.hearts, p.encores, p.props.length])).toEqual(x.was.players.map(p => [p.hearts, p.encores, p.props.length]))
    readOn(r, tv)
    expect(tv.v.at).toBe('choosing')
    expect(x.t.phone(r, 'device-of-Theo-0000').v.me.name).toBe('Theo')
    expect(tv.v.cast).toHaveLength(3)
  })
  test('another TV: the door offers the company to a phone, and the phones find their parts', () => {
    const x = putAway(21), { r, tv } = x.t.table('GHJK')
    expect(tv.v.at).toBe('foyer')
    const ana = x.t.phone(r, 'device-of-Ana-0000')
    expect(ana.v.saved).toHaveLength(1)
    expect(ana.v.saved[0]).toMatchObject({ id: x.id, players: ['Sam', 'Ana', 'Theo'], where: 'The Dragon of Little Sorrow, Act One' })
    r.hear(ana, { t: 'open', id: x.id })
    expect(ana.v).toMatchObject({ again: true, me: { name: 'Ana' } })
    expect(tv.v).toMatchObject({ at: 'telling', again: true })
    // Sam has a new phone.
    const sam = x.t.phone(r, 'device-brand-new-1')
    expect(sam.v.seats.map((s: any) => s.name)).toEqual(['Sam', 'Theo'])
    r.hear(sam, { t: 'claim', pid: 'p1' })
    expect(sam.v.me).toMatchObject({ name: 'Sam', role: 'lead' })
    // And next time this TV is switched on, it's them again.
    x.t.close(r, tv, ana, sam)
    expect(x.t.table('GHJK').r.g.c.id).toBe(x.id)
  })
  test('a company on another TV stays there', () => {
    const x = begun(); firstMoment(x)
    const { r } = x.t.table('GHJK'), late = x.t.phone(r, 'device-late-00000')
    r.hear(late, { t: 'open', id: x.r.g.c.id })
    expect(late.told).toBe('That company is on another TV.')
  })
  test('a TV left on all week doesn’t play to an empty sofa', () => {
    const x = begun(); firstMoment(x)
    for (const p of x.phones) x.r.drop(p)
    ;(x.r as any).lately -= 7 * DAY
    x.r.g.e.at -= 7 * DAY
    const minutes = x.r.g.e.minutes
    for (let i = 0; i < 5; i++) x.r.tick()
    expect(x.r.g.e.minutes).toBe(minutes)
    expect(x.t.phone(x.r, 'device-of-Sam-0000').v.again).toBe(true)
  })
  test('put away at any point of an evening, it opens again and goes on', () => {
    const points = new Set<string>()
    for (let stop = 0; stop < 14; stop++) {
      const x = begun()
      for (let i = 0; i <= stop; i++) {
        const v = x.tv.v
        if (v.at === 'telling') x.r.hear(x.tv, { t: 'heard', id: v.telling.id, n: v.telling.lines.length })
        else for (const p of x.phones) {
          const q = p.v.prompt
          if (q?.questions && !q.answered) act(x.r, p, { do: 'answer', answers: Object.fromEntries(q.questions.map((k: any) => [k.as, 'soup'])) })
          else if (q?.options && q.kind === 'spot') { act(x.r, p, { do: 'choose', i: q.options[0].i }); break }
          else if (q?.options && q.chosen === undefined) act(x.r, p, q.kind === 'vote' ? { do: 'vote', i: 0 } : { do: 'job', job: 0 })
          else if (p.v.helping?.mine) { act(x.r, p, { do: 'roll' }); break }
          else if (v.at === 'rolling') { x.r.g.e.since = 0; x.r.tick() }
        }
      }
      points.add(`${x.r.g.e.act}${x.tv.v.at}${x.tv.v.ask?.kind ?? ''}`)
      x.t.close(x.r, x.tv, ...x.phones)
      days(x.t, x.r.g.c.id, 30)
      const { r, tv } = x.t.table('BCDF'), sam = x.t.phone(r, 'device-of-Sam-0000')
      expect(sam.v.again).toBe(true)
      act(r, sam, { do: 'resume' })
      expect(tv.v).toMatchObject({ at: 'telling', paused: false })
      readOn(r, tv)
      expect(tv.v.at).not.toBe('telling')
    }
    expect(points.size).toBeGreaterThan(5)
  })
})

describe('the saved games', () => {
  test('three clean copies are kept, and one is gone back to when the file is spoiled', () => {
    const t = theatre(), x = begun(t); firstMoment(x)
    const id = x.r.g.c.id
    x.r.save(true)
    for (let i = 0; i < 5; i++) { t.store.copy(); Bun.sleepSync(2) }
    expect(readdirSync(join(t.dir, 'copies'))).toHaveLength(3)
    t.store.close()
    writeFileSync(join(t.dir, 'game-night.db'), 'this was a database until the power went')
    const again = new Store(t.dir)
    expect(again.load(id)!.players.map(p => p.name)).toEqual(['Sam', 'Ana', 'Theo'])
    expect(readdirSync(t.dir)).toContain('game-night.db.broken')
    again.close()
  })
  test('with no copy to go back to, it starts empty instead of not at all', () => {
    const dir = folder()
    writeFileSync(join(dir, 'game-night.db'), 'nonsense'.repeat(400))
    const s = new Store(dir)
    expect(s.companies()).toEqual([])
    s.close()
  })
  test('a story that’s no longer on the shelf doesn’t lock its company out', () => {
    const t = theatre(), x = begun(t); firstMoment(x)
    t.close(x.r, x.tv, ...x.phones)
    const c = t.store.load(x.r.g.c.id)!
    c.evening!.adventure = 'the-one-we-took-out'
    t.store.save(c)
    expect(t.table('BCDF').tv.v.at).toBe('foyer')
  })
})
