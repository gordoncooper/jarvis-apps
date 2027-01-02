// One table and its phones, without a network: who may do what, two taps at once, and a company
// that's put away and got out again weeks later on another TV.
import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adventures } from '../src/adventures'
import { Model } from '../src/io/model'
import { sample } from '../src/io/sample'
import { Room, WAITS, type Screen, type World } from '../src/io/room'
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
  return { dir, store, table, phone, close, world }
}
const world = (t: Theatre) => t.world
type Theatre = ReturnType<typeof theatre>
const join_ = (r: Room, s: Fake, name: string, role: string) => r.hear(s, { t: 'join', name, role })
const act = (r: Room, s: Fake, a: Record<string, unknown>) => r.hear(s, { t: 'act', a: { turn: s.v.turn, ...a } })
/** Reads on until somebody has to do something. */
const readOn = (r: Room, tv: Fake) => { for (let i = 0; i < 40 && tv.v.at === 'telling'; i++) r.hear(tv, { t: 'heard', id: tv.v.telling.id, n: tv.v.telling.lines.length }) }
/** As if it had been put away days ago. */
const days = (t: Theatre, id: string, n: number) => { const c = t.store.load(id)!; c.at -= n * DAY; for (const p of c.players) if (p.away) p.away -= n * DAY; if (c.evening) { c.evening.at -= n * DAY; c.evening.since -= n * DAY } t.store.save(c) }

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

test('who tells it is picked with the story, for every table in the house, and not in the middle of one', async () => {
  const server = Bun.serve({ port: 0, fetch: () => Response.json({ data: [{ model: 'speak-well', voices: [{ name: '/clips/old_tom.wav' }] }] }) }), t = theatre()
  try {
    t.world.voice = new Voice(`http://localhost:${server.port}`, t.store)
    await t.world.voice.sample('?')
    const one = t.table('BCDF'), other = t.table('GHJK'), sam = t.phone(one.r, 'device-of-Sam-0000'), ana = t.phone(other.r, 'device-of-Ana-0000')
    join_(one.r, sam, 'Sam', 'lead'); join_(other.r, ana, 'Ana', 'lead')
    const chosen = (r: Room, s: Fake) => { r.push(); return s.got.filter(m => m.shelf).at(-1)!.shelf.voices.chosen }
    expect(chosen(one.r, sam)).toBe('')
    one.r.hear(sam, { t: 'voice', id: 'speak-well /clips/old_tom.wav' })
    expect([chosen(one.r, sam), chosen(other.r, ana)]).toEqual(Array(2).fill('speak-well /clips/old_tom.wav'))
    one.r.hear(sam, { t: 'begin', adventure: 'dragon', tone: 'family' })
    one.r.hear(sam, { t: 'voice', id: '' })
    expect(chosen(other.r, ana)).toBe('speak-well /clips/old_tom.wav')
  } finally { void server.stop(true) }
})

test('a voice is given the lines to come, and what follows them, and the TV only what it’s to read', () => {
  const t = theatre(), said = new Set<string>()
  t.world.voice = { there: true, status: () => 'quick', offer() {}, say: (text: string) => { said.add(text); return '/audio/x' } } as never
  const { r, tv, phones } = begun(t), here = () => tv.v.telling?.lines.map((l: any) => l.text) ?? []
  expect(here().slice(0, 5).every((l: string) => said.has(l))).toBe(true)
  // The first question of the evening, which no screen has yet.
  const more = [...said].filter(l => !here().includes(l))
  expect(more).toHaveLength(1)
  for (const s of [tv, ...phones]) expect(JSON.stringify(s.got)).not.toContain(more[0]!)
  readOn(r, tv)
  expect(tv.v.ask.question).toBe(more[0])
})

describe('coming in', () => {
  test('one part each, whoever was first', () => {
    const t = theatre(), { r } = t.table('BCDF'), a = t.phone(r, 'device-a-00000000'), b = t.phone(r, 'device-b-00000000')
    join_(r, a, 'Sam', 'lead'); join_(r, b, 'Ana', 'lead')
    expect(b.told).toBe('Somebody has just taken that part.')
    expect(b.kind).toBe('door')
    join_(r, b, 'Sam', 'conjuror')
    expect(b.v.me.name).toBe('Sam 2')
  })
  test('what was read to a TV that had already gone is read again', () => {
    const x = begun(), g = x.r.g, at = () => (g.stage as { heard: number }).heard
    const { id } = x.tv.v.telling
    x.r.hear(x.tv, { t: 'heard', id, n: 1 }); x.r.lives(x.tv)
    g.heard(id, 3)
    x.r.drop(x.tv)
    expect(at()).toBe(1)
    // With another TV still listening, nothing is taken back.
    const a = new Fake(), b = new Fake()
    x.r.addTable(a); x.r.addTable(b); x.r.lives(a)
    g.heard(id, 2)
    x.r.drop(a)
    expect(at()).toBe(2)
  })
  test('the door says whose a part is', () => {
    const x = begun(), new_ = x.t.phone(x.r, 'device-of-nobody-00')
    expect(new_.v.parts.filter((p: any) => p.taken).map((p: any) => [p.role, p.by])).toEqual([['lead', 'Sam'], ['conjuror', 'Ana'], ['musician', 'Theo']])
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
    // It has only just gone dark: that's a lock, and hers to come back from.
    x.r.drop(x.phones[1]!)
    expect(other.v.seats).toEqual([])
    x.r.hear(other, { t: 'claim', pid: 'p2' })
    expect(other.told).toContain('a moment ago')
    x.r.g.player('p2')!.away! -= WAITS.seat + 1
    x.r.hear(other, { t: 'claim', pid: 'p2' })
    expect(other.v.me.name).toBe('Ana')
    // And if her own phone turns up after all, she can have her part back.
    const ana = x.t.phone(x.r, 'device-of-Ana-0000')
    expect([ana.kind, ana.v.seats.map((s: any) => s.name)]).toEqual(['door', ['Ana']])
    x.r.hear(ana, { t: 'claim', pid: 'p2' })
    expect(ana.v.me.name).toBe('Ana')
    expect(other.kind).toBe('door')
  })
  test('nobody has two people’s part, and nobody comes back to find theirs gone', () => {
    const t = theatre(), x = begun(t, 2), ana = x.phones[1]!
    firstMoment(x)
    act(x.r, ana, { do: 'leave' })
    x.r.drop(ana)
    const kit = t.phone(x.r, 'device-of-Kit-0000')
    join_(x.r, kit, 'Kit', 'conjuror')
    expect(kit.v.me.role).toBe('conjuror')
    const again = t.phone(x.r, 'device-of-Ana-0000')
    expect(again.v.me).toMatchObject({ name: 'Ana' })
    expect(again.v.me.role).not.toBe('conjuror')
    expect(again.v.secret).not.toBe(kit.v.secret)
    expect(new Set(x.r.g.cast.map(p => p.role)).size).toBe(3)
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
  test('nor does rubbish in the foyer', () => {
    const t = theatre(), { r, tv } = t.table('BCDF'), a = t.phone(r, 'device-a-00000000')
    join_(r, a, 'Sam', 'lead')
    for (const [adventure, tone] of [['constructor', 'family'], ['dragon', 'constructor'], ['__proto__', 'family'], ['toString', 'toString'], [undefined, undefined]]) r.hear(a, { t: 'begin', adventure, tone })
    r.tick()
    expect(tv.v.at).toBe('foyer')
    r.hear(a, { t: 'begin', adventure: 'dragon', tone: 'family' })
    expect(tv.v.at).toBe('telling')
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
    expect(readdirSync(t.dir).some(f => /^game-night\.db\.\d+\.broken$/.test(f))).toBe(true)
    again.close()
  })
  test('a file that went missing or came back empty is replaced from the copy too', () => {
    const t = theatre(), x = begun(t); firstMoment(x)
    x.r.save(true)
    t.store.copy()
    t.store.close()
    for (const spoil of [() => rmSync(join(t.dir, 'game-night.db')), () => writeFileSync(join(t.dir, 'game-night.db'), '')]) {
      spoil()
      const s = new Store(t.dir)
      expect(s.companies()).toHaveLength(1)
      s.close()
    }
  })
  const names = (dir: string) => { const s = new Store(dir); try { return s.companies().map(c => c.players.map(p => p.name).join()) } finally { s.close() } }
  /** One good evening, saved and copied, and then the live file is lost. */
  const lost = (spoil = 'this was a database until the power went') => {
    const t = theatre(), x = begun(t); firstMoment(x)
    x.r.save(true); t.store.copy(); t.store.close()
    const file = join(t.dir, 'game-night.db'), copies = join(t.dir, 'copies'), good = readdirSync(copies)[0]!
    writeFileSync(file, spoil)
    return { ...t, file, copies, good, newest: join(copies, `${Date.now() + 1000}.db`) }
  }
  test('a copy with nothing in it is passed over for the one before', () => {
    for (const bad of [(f: string) => writeFileSync(f, ''), (f: string) => writeFileSync(f, 'half a copy'), (f: string) => { const d = new Database(f); d.run('CREATE TABLE other (x)'); d.close() }]) {
      const t = lost()
      bad(t.newest)
      expect(names(t.dir)).toEqual(['Sam,Ana,Theo'])
    }
  })
  test('a live file with none of our tables counts as lost', () => {
    const t = lost('')
    const d = new Database(t.file); d.run('CREATE TABLE other (x)'); d.close()
    expect(names(t.dir)).toEqual(['Sam,Ana,Theo'])
  })
  test('a copy is made under another name, and what a crash leaves of one is cleared away', () => {
    const t = lost()
    writeFileSync(`${t.newest}.part`, '')
    expect(names(t.dir)).toEqual(['Sam,Ana,Theo'])
    expect(readdirSync(t.copies)).toEqual([t.good])
  })
  test('when there are copies and none can be put back, nothing is started over them', () => {
    const t = lost(), run = Database.prototype.run
    // A disk with no room for the copy.
    Database.prototype.run = function (this: Database, q: string, ...a: never[]) { if (/^VACUUM INTO/.test(q)) throw new Error('database or disk is full'); return run.call(this, q, ...a) } as never
    try { for (let i = 0; i < 5; i++) expect(() => new Store(t.dir)).toThrow(/nothing is started over them/) } finally { Database.prototype.run = run }
    expect(readdirSync(t.copies)).toEqual([t.good])
    // And once there's room, it's all there.
    expect(names(t.dir)).toEqual(['Sam,Ana,Theo'])
  })
  test('an empty shelf is never copied over a full one', () => {
    const dir = folder(), s = new Store(dir)
    for (let i = 0; i < 5; i++) s.copy()
    expect(readdirSync(join(dir, 'copies'))).toEqual([])
    s.close()
  })
  test('the family is still at the door after a dozen people have come and gone', () => {
    const t = theatre(), x = begun(t); firstMoment(x)
    t.close(x.r, x.tv, ...x.phones)
    for (let i = 0; i < 15; i++) { const { r } = t.table(`QRS${'BCDFGHJKLMNPQRS'[i]}`), p = t.phone(r, `passer-by-${i}-0123456789`); r.hear(p, { t: 'join', name: `P${i}`, role: 'lead' }); r.save(true); t.close(r, p) }
    const door = t.phone(t.table('CDFG').r, 'somebody-new-0123456789').got.at(-1)!
    expect(door.v.saved.map((c: any) => c.players.join())).toEqual(['Sam,Ana,Theo'])
  })
  test('a company can be forgotten, by whoever has the say, once the story is over', () => {
    const t = theatre(), x = begun(t), sam = x.phones[0]!; firstMoment(x)
    const { id } = x.r.g.c, stored = () => new Database(join(t.dir, 'game-night.db'), { readonly: true }).query('SELECT count(*) AS n FROM company WHERE id = ?').get(id) as { n: number }
    x.r.save(true)
    x.r.hear(sam, { t: 'forget' })
    expect([x.r.g.c.id, stored().n]).toEqual([id, 1])
    x.r.hear(sam, { t: 'stop' })
    x.r.hear(sam, { t: 'forget' })
    expect(stored().n).toBe(0)
    expect(t.store.bound('BCDF')).toBeUndefined()
    // Every phone is at the door of a new table, and nobody is offered it again.
    for (const p of x.phones) expect([p.kind, p.v.saved, p.v.parts.some((q: any) => q.taken)]).toEqual(['door', [], false])
    x.r.save(true)
    expect(t.store.companies()).toEqual([])
    join_(x.r, sam, 'Sam', 'lead')
    expect(sam.v.me.name).toBe('Sam')
  })
  test('a story that has been edited since is taken up at the same scene', () => {
    const t = theatre(), x = begun(t), lit = firstMoment(x)
    act(x.r, lit, { do: 'pass' })
    const beats = x.r.g.a.acts[x.r.g.e.act]!.beats, was = x.r.g.beat()!.id, at = x.r.g.e.beat
    x.r.save(true)
    t.close(x.r, x.tv, ...x.phones)
    const saved = JSON.stringify(t.store.load(x.r.g.c.id))
    const open = (edit: (b: typeof beats) => typeof beats) => {
      const dragon = structuredClone(adventures.dragon!)
      dragon.acts[0]!.beats = edit(dragon.acts[0]!.beats)
      const r = new Room('CDFG', { ...world(t), shelf: { ...adventures, dragon } }, JSON.parse(saved), false)
      return [r.g.beat()?.id, !!r.g.e.again]
    }
    expect(open(b => b)).toEqual([was, false])
    // One scene more before it, and one fewer after: the same scene, told again.
    expect(open(b => [{ ...b[0]!, id: 'new-one' }, ...b.slice(0, -1)])).toEqual([was, true])
    // Not there any more: from the top of the act.
    expect(open(b => b.filter((_, i) => i !== at))).toEqual([undefined, true])
    const dragon = structuredClone(adventures.dragon!)
    dragon.acts[0]!.beats.splice(at, 1)
    const r = new Room('CDFG', { ...world(t), shelf: { ...adventures, dragon } }, JSON.parse(saved), false), tv = new Fake(), phone = new Fake()
    r.addTable(tv); r.addPhone(phone, 'device-of-Sam-0000')
    act(r, phone, { do: 'resume' })
    readOn(r, tv)
    expect(r.g.beat()!.id).toBe(dragon.acts[0]!.beats[0]!.id)
  })
  test('one company that can’t be read is nobody else’s trouble', () => {
    const t = theatre(), x = begun(t); firstMoment(x)
    t.close(x.r, x.tv, ...x.phones)
    const d = new Database(join(t.dir, 'game-night.db'))
    for (const [i, bad] of ['{"named":true,"pla', '7', '{"named":true}', '[]'].entries()) d.run('INSERT INTO company VALUES (?, ?, ?)', [`bad${i}`, Date.now() + i, bad])
    d.close()
    const table = t.table('CDFG').r
    expect(t.phone(table, 'somebody-new-0123456789').got.at(-1)!.v.saved).toHaveLength(1)
    expect(t.store.load('bad0')).toBeUndefined()
  })
  test('a file somebody else has locked is left alone', () => {
    const t = theatre(), x = begun(t); firstMoment(x)
    x.r.save(true)
    t.store.close()
    const other = new Database(join(t.dir, 'game-night.db'))
    other.run('BEGIN EXCLUSIVE')
    expect(() => new Store(t.dir)).toThrow(/locked/)
    other.run('ROLLBACK')
    other.close()
    expect(readdirSync(t.dir).filter(f => f.endsWith('.broken'))).toEqual([])
    expect(new Store(t.dir).companies()).toHaveLength(1)
  }, 15_000)
  test('a disk that’s full stops the saving, not the evening', () => {
    const t = theatre(), x = begun(t), save = t.store.save
    t.store.save = () => { throw new Error('database or disk is full') }
    const lit = firstMoment(x)
    act(x.r, lit, { do: 'choose', i: lit.v.prompt.options.find((o: any) => o.dice).i })
    expect(x.tv.v.at).toBe('helping')
    t.store.save = save
    x.r.save(true)
    expect(t.store.companies()).toHaveLength(1)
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

test.each(Object.keys(adventures))('?source=sample plays %s by itself, all the way to the bows', id => {
  const world: World = { shelf: adventures, model: new Model(undefined), voice: new Voice(undefined), studio: new Studio(undefined, '/nowhere'), holder: () => undefined }
  const r = sample(world, id, false), tv = new Fake(), from = Date.now()
  let now = from
  r.addTable(tv)
  for (let i = 0; i < 40_000 && tv.v.at !== 'bows'; i++) { setSystemTime(new Date(now += 200)); r.tick(); tv.got.splice(0, tv.got.length - 1) }
  setSystemTime()
  expect(tv.v.at).toBe('bows')
  expect((now - from) / 60_000).toBeGreaterThan(15)
})
