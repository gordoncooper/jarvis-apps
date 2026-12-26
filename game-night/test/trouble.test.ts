// The evenings nobody plans: everybody out cold, everybody in the kitchen, a phone gone dark at the
// wrong moment. Each of these once stopped a game, or cost somebody something they hadn't spent.
import { describe, expect, test } from 'bun:test'
import { PACE, type Engine } from '../src/game/engine'
import { asThing } from '../src/game/text'
import type { Tone } from '../src/game/types'
import { phoneView, tableView } from '../src/game/views'
import { company, EASY, play } from './players'

type Table = { g: Engine; clock: { t: number } }
/** Plays on to a moment like this one. */
function at(until: (g: Engine) => boolean, o: { names?: string[]; adventure?: string; tone?: Tone; seed?: number } = {}): Table {
  const clock = { t: 1_800_000_000_000 }, g = company(o.names ?? ['Sam', 'Ana', 'Theo', 'Bea'], () => clock.t)
  g.begin(o.adventure ?? 'dragon', o.tone ?? 'family', o.seed ?? 7)
  play(g, clock, 7, { ...EASY, ideas: 0 }, undefined, undefined, until)
  expect(until(g)).toBe(true)
  return { g, clock }
}
const wait = ({ g, clock }: Table, ms: number) => { for (let i = 0; i < ms / 200; i++) { clock.t += 200; g.tick(false) } }
const spot = (g: Engine) => g.stage?.at === 'choosing' && g.stage.kind === 'spot' && !!(g.beat() as { own?: unknown }).own
const vote = (g: Engine) => g.stage?.at === 'choosing' && g.stage.kind === 'vote'
const all = (g: Engine) => g.stage?.at === 'choosing' && g.stage.kind === 'all'
const act = (g: Engine, who: string | undefined, a: object) => g.tap(who!, { turn: g.e.turn, ...a } as never)
const read = (g: Engine) => { for (let i = 0; i < 60 && g.stage?.at === 'telling'; i++) g.heard(g.stage.id, g.stage.lines.length) }

describe('nobody left who can', () => {
  const two = { names: ['Sam', 'Ana'] }
  test('the only one standing goes home: the other comes round', () => {
    const t = at(g => spot(g) && g.e.act === 0, two), s = t.g.stage as { pid: string }, other = t.g.cast.find(p => p.id !== s.pid)!
    Object.assign(other, { out: true, hearts: 0 })
    act(t.g, s.pid, { do: 'leave' })
    expect(other.out).toBe(false)
    expect((t.g.stage as { pid: string }).pid).toBe(other.id)
  })
  test('or their phone dies, in a moment or a job', () => {
    for (const when of [spot, all]) {
      const t = at(when, two), pid = when === spot ? (t.g.stage as { pid: string }).pid : 'p1', other = t.g.cast.find(p => p.id !== pid)!
      Object.assign(other, { out: true, hearts: 0 })
      t.g.presence(pid, false)
      wait(t, PACE.slow + PACE.away * 2)
      expect(other.out).toBe(false)
      expect(act(t.g, other.id, when === spot ? { do: 'choose', i: (t.g.stage as any).options?.[0]?.i } : { do: 'job', job: 0 })).toBeUndefined()
      wait(t, PACE.away * 2)
      expect(when(t.g)).toBe(false)
    }
  })
  test('everybody steps out in the middle of a line: it waits where it was', () => {
    const t = at(g => g.e.act === 0 && g.stage?.at === 'telling' && g.e.beat === 2), beat = t.g.e.beat
    for (const p of [...t.g.cast]) t.g.leave(p.id)
    wait(t, 600_000)
    t.g.heard((t.g.stage as { id: number }).id, 99)
    expect([t.g.e.act, t.g.e.beat]).toEqual([0, beat])
    t.g.back('p2')
    read(t.g)
    expect(t.g.stage!.at).not.toBe('telling')
  })
  test('nor does a company get its name from an empty room', () => {
    const t = at(g => g.stage?.at === 'telling')
    for (const p of [...t.g.cast]) t.g.leave(p.id)
    wait(t, 600_000)
    t.g.back('p1')
    play(t.g, t.clock, 3, { ...EASY, ideas: 0 }, undefined, undefined, g => g.e.act === 0)
    for (const k of ['company', 'goat', 'play']) expect(t.g.c.vars[k]).toBeTruthy()
  })
  test('weeks later, only the one who was out cold turns up', () => {
    const t = at(spot)
    Object.assign(t.g.player('p2')!, { out: true, hearts: 0 })
    for (const p of t.g.c.players) p.here = p.id === 'p2'
    t.g.previously()
    act(t.g, 'p2', { do: 'resume' })
    read(t.g)
    expect(t.g.player('p2')!.out).toBe(false)
    expect(t.g.cast.map(p => p.id)).toEqual(['p2'])
    wait(t, 5000)
  })
  test('a ghost can carry the show while the last of the living is out', () => {
    const t = at(spot, { ...two, tone: 'shivers' }), pid = (t.g.stage as { pid: string }).pid, ghost = t.g.cast.find(p => p.id !== pid)!
    Object.assign(ghost, { gone: true, hearts: 0 })
    act(t.g, pid, { do: 'leave' })
    expect(t.g.e.ending).toBeUndefined()
    expect((t.g.stage as { pid: string }).pid).toBe(ghost.id)
  })
})

describe('a phone that goes dark', () => {
  test('doesn’t lose its vote the moment somebody else taps', () => {
    const t = at(vote)
    for (const id of ['p2', 'p3', 'p4']) t.g.presence(id, false)
    act(t.g, 'p1', { do: 'vote', i: 0 })
    wait(t, 5000)
    expect(vote(t.g)).toBe(true)
    t.g.presence('p2', true)
    wait(t, PACE.away)
    expect(vote(t.g)).toBe(true)
    act(t.g, 'p2', { do: 'vote', i: 0 })
    wait(t, 1000)
    expect(vote(t.g)).toBe(false)
  })
  test('and somebody still thinking is never cut off, only gone on without when others say so', () => {
    const t = at(vote)
    act(t.g, 'p1', { do: 'vote', i: 0 })
    wait(t, 50_000)
    expect(t.g.canHurry()).toBe(false)
    wait(t, 600_000)
    expect(vote(t.g)).toBe(true)
    expect(phoneView(t.g, 'p1')!.can.hurry).toBe(true)
    act(t.g, 'p1', { do: 'without' })
    expect(vote(t.g)).toBe(false)
  })
})

describe('the light at the end', () => {
  const confessing = (g: Engine) => g.stage?.at === 'confessing'
  test('when whoever it’s on has gone, somebody else moves it along', () => {
    const t = at(confessing), pid = (t.g.stage as { pid: string }).pid, other = t.g.cast.find(p => p.id !== pid)!
    expect(phoneView(t.g, other.id)!.can.pass).toBe(false)
    t.g.presence(pid, false)
    wait(t, PACE.away / 2 + 400)
    expect([phoneView(t.g, other.id)!.can.pass, phoneView(t.g, pid)!.can.pass]).toEqual([true, false])
    act(t.g, other.id, { do: 'pass' })
    expect(t.g.e.confessed[pid]).toBe('kept')
    expect((t.g.stage as { pid?: string }).pid).not.toBe(pid)
  })
  test('and when they’ve told everybody but not their phone', () => {
    const t = at(confessing), pid = (t.g.stage as { pid: string }).pid, other = t.g.cast.find(p => p.id !== pid)!
    act(t.g, pid, { do: 'confess', tell: true })
    act(t.g, other.id, { do: 'pass' })
    expect((t.g.stage as { pid: string }).pid).toBe(pid)
    wait(t, PACE.slow + 400)
    act(t.g, other.id, { do: 'pass' })
    expect(t.g.e.confessed[pid]).toBe('told')
  })
})

describe('what people type', () => {
  const asked = (g: Engine) => g.stage?.at === 'choosing' && g.stage.kind === 'ask'
  test('an answer with nothing in it is asked for again, and nobody is told it’ll do', () => {
    const t = at(asked, { names: ['Sam'] }), k = Object.keys((t.g.stage as any).questions)[0]!
    expect(act(t.g, 'p1', { do: 'answer', answers: { [k]: ' ... ' } })).toMatch(/in words/)
    expect(phoneView(t.g, 'p1')!.prompt!.answered).toBe(false)
    expect(act(t.g, 'p1', { do: 'answer', answers: { [k]: '🐐' } })).toBeUndefined()
    expect(asked(t.g) && t.g.waitingFor().length).toBeFalsy()
  })
  test('a keyboard’s capital doesn’t end up in the middle of a sentence', () => {
    for (const [said, kept] of [['A dead badger', 'a dead badger'], ['Somebody’s uncle', 'somebody’s uncle'], ['Brenda', 'Brenda'], ['Her Majesty', 'her Majesty'], ['Anna’s hat', 'Anna’s hat'], ['Two geese', 'two geese'], ['Thebes', 'Thebes'], ['a hat', 'a hat']]) expect(asThing(said!)).toBe(kept!)
    const t = at(g => asked(g) && 'trunk' in (g.stage as any).questions), p = t.g.cast.find(q => (t.g.stage as any).to[q.id].includes('trunk'))!, own = (t.g.stage as any).to[p.id] as string[]
    act(t.g, p.id, { do: 'answer', answers: Object.fromEntries(own.map(k => [k, 'The Wet Hat'])) })
    expect((t.g.stage as any).answers[p.id]).toEqual(Object.fromEntries(own.map(k => [k, k === 'trunk' ? 'the Wet Hat' : 'The Wet Hat'])))
  })
})

describe('what it costs', () => {
  test('a hand lent to a roll that never came is given back', () => {
    const t = at(spot), pid = (t.g.stage as { pid: string }).pid, friend = t.g.cast.find(p => p.id !== pid && p.role !== 'stagehand')!
    act(t.g, pid, { do: 'choose', i: (t.g.stage as any).options.find((o: any) => o.dice).i })
    const had = friend.encores
    act(t.g, friend.id, { do: 'help' })
    expect(friend.encores).toBe(had - 1)
    act(t.g, pid, { do: 'pass' })
    expect(friend.encores).toBe(had)
  })
  test('so is a prop, when the evening is put away before the dice are read', () => {
    const t = at(spot), p = t.g.player((t.g.stage as { pid: string }).pid)!, moments = p.moments
    act(t.g, p.id, { do: 'choose', i: (t.g.stage as any).options.find((o: any) => o.dice).i })
    act(t.g, p.id, { do: 'prop', prop: 'prop' })
    act(t.g, p.id, { do: 'roll' })
    expect(p.props[0]!.used).toBe(true)
    t.g.previously()
    expect([p.props[0]!.used, p.moments]).toEqual([false, moments])
  })
  test('nobody is offered a button that does nothing', () => {
    const t = at(spot), pid = (t.g.stage as { pid: string }).pid
    act(t.g, pid, { do: 'choose', i: (t.g.stage as any).options.find((o: any) => o.dice).i })
    for (const p of t.g.cast) if (p.id !== pid) expect([p.role, phoneView(t.g, p.id)!.helping!.can.rope]).toEqual([p.role, p.role === 'stagehand'])
  })
  test('a die short says why', () => {
    const t = at(spot), pid = (t.g.stage as { pid: string }).pid
    t.g.e.next = -1
    expect(phoneView(t.g, pid)!.prompt!.next).toBe(-1)
    act(t.g, pid, { do: 'choose', i: (t.g.stage as any).options.find((o: any) => o.dice).i })
    expect(tableView(t.g).helping!.next).toBe(-1)
  })
})

describe('who gets what', () => {
  test('passing the light goes round everybody before it comes back', () => {
    const t = at(spot), seen: string[] = []
    for (let i = 0; i < 4; i++) { const pid = (t.g.stage as { pid: string }).pid; seen.push(pid); act(t.g, pid, { do: 'pass' }) }
    expect(new Set(seen).size).toBe(4)
  })
  test('a vote for somebody who has gone home doesn’t count, and nor does theirs', () => {
    const t = at(g => vote(g) && !!(g.stage as { people?: unknown }).people, { adventure: 'duchess' })
    for (const p of t.g.cast) if (p.id !== 'p1') act(t.g, p.id, { do: 'vote', i: 3 })
    act(t.g, 'p4', { do: 'leave' })
    act(t.g, 'p1', { do: 'vote', i: 1 })
    expect(vote(t.g)).toBe(false)
    expect(t.g.e.vars[Object.keys(t.g.e.vars).find(k => k.endsWith('#'))!]).toBe('p2')
  })
  test('one person did what a part nobody plays remembers doing', () => {
    const seen = new Map<string, Set<string>>()
    const clock = { t: 0 }, g = company(['Sam', 'Ana'], () => clock.t)
    g.begin('dragon', 'family', 3)
    play(g, clock, 3, EASY, x => { for (const [role, id] of Object.entries(x.c.evening?.standins ?? {})) seen.set(role, (seen.get(role) ?? new Set()).add(id)) })
    expect(seen.size).toBeGreaterThan(0)
    for (const who of seen.values()) expect(who.size).toBe(1)
  })
  test('a whisper with nothing to choose stays until there has been something', () => {
    const t = at(g => g.beat()?.id === 'supper' && g.stage?.at !== 'telling' || g.beat()?.id === 'pim')
    const notes = t.g.cast.map(p => p.note)
    expect(notes.every(Boolean)).toBe(true)
    play(t.g, t.clock, 5, { ...EASY, ideas: 0 }, undefined, undefined, spot)
    t.g.cast.forEach((p, i) => expect(p.note!.startsWith(notes[i]!)).toBe(true))
  })
  test('everybody who takes a bow has something to be remembered for', () => {
    const t = at(g => g.stage?.at === 'confessing')
    t.g.back(t.g.join('Kit', 'wardrobe', 'token-late').id)
    play(t.g, t.clock, 5)
    for (const p of tableView(t.g).bows!.people) expect([p.name, !!p.title && !!p.line]).toEqual([p.name, true])
  })
  test('an idea is told even if somebody has just walked in', () => {
    const t = at(spot), pid = (t.g.stage as { pid: string }).pid
    act(t.g, pid, { do: 'idea', text: 'I eat the treaty' })
    const [judge] = t.g.jobs.splice(0)
    t.g.judged(judge!.id, { say: 'You eat it.', way: 'bold' })
    act(t.g, pid, { do: 'roll' })
    t.g.leave(t.g.cast.find(p => p.id !== pid)!.id)
    let job: string | undefined
    for (let i = 0; i < 200 && !job; i++) { t.clock.t += 200; t.g.tick(false); job = t.g.jobs.splice(0).find(j => j.kind === 'outcome')?.id }
    const before = (t.g.stage as any).lines.length
    expect(before).toBe(1)
    t.g.storyDone(job!, {})
    expect((t.g.stage as any).lines?.length ?? 9).toBeGreaterThan(before)
  })
})
