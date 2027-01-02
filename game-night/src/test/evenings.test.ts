// Whole evenings, played by people who dither, drop out and have ideas. Made-up time, real rules.
import { describe, expect, test } from 'bun:test'
import { adventures } from '../src/adventures'
import { Engine } from '../src/game/engine'
import { TONES } from '../src/game/rules'
import type { Job } from '../src/game/state'
import type { Tone } from '../src/game/types'
import { company, EASY, evening, play } from './players'

const ids = Object.keys(adventures)

/** What must be true of any evening at any moment. */
function sane(g: Engine) {
  const e = g.c.evening
  if (!e) return
  const items = g.c.players.flatMap(p => p.props.map(x => x.id).filter(x => x !== 'prop'))
  if (new Set(items).size !== items.length) throw new Error(`two of the same thing: ${items}`)
  for (const p of g.c.players) {
    if (p.hearts < 0 || p.hearts > 3 || p.encores < 0 || p.encores > 3) throw new Error(`${p.name} has ${p.hearts} hearts and ${p.encores} encores`)
    if (p.gone && !TONES[e.tone].gone) throw new Error(`${p.name} is gone, on a ${e.tone} evening`)
    if ((p.hearts === 0) !== (p.out || p.gone)) throw new Error(`${p.name} has ${p.hearts} hearts and is ${p.out ? 'out' : p.gone ? 'gone' : 'up'}`)
  }
  if (e.clock < 0 || e.clock > g.a.clock.size) throw new Error(`the clock says ${e.clock}`)
  const s = e.stage
  if (s.at === 'choosing' && s.kind === 'spot') { const p = g.player(s.pid)!; if (p.out || p.gone || p.left) throw new Error(`the light is on ${p.name}, who can’t`); if (!s.options.length) throw new Error('nothing to choose') }
  if (s.at === 'telling') for (const l of s.lines) if (/[{}]|undefined|\bnull\b|NaN/.test(l.text)) throw new Error(`said: ${l.text}`)
}

describe.each(ids)('%s', id => {
  test.each(Object.keys(TONES) as Tone[])('ends well for any table, %s', tone => {
    const endings = new Set<string>()
    for (let seed = 1; seed <= 24; seed++) {
      const run = evening(id, 2 + seed % 5, seed, tone, EASY, sane)
      expect(run.g.e.stage.at).toBe('bows')
      expect(run.minutes).toBeGreaterThan(20)
      expect(run.minutes).toBeLessThan(110)
      endings.add(run.g.e.ending!)
      for (const p of run.g.cast) expect(run.g.e.legends?.[p.id]?.title).toBeTruthy()
    }
    expect(endings.size).toBeGreaterThan(1)
  })
  test('goes on with people dropping in and out', () => {
    for (let seed = 1; seed <= 12; seed++) expect(evening(id, 4, seed, 'shivers', { ...EASY, drops: 0.02 }, sane).g.e.stage.at).toBe('bows')
  })
  test('plays with one, and nobody waits on a phone that’s gone', () => {
    expect(evening(id, 1, 3, 'family', EASY, sane).g.e.stage.at).toBe('bows')
  })
})

test('whatever the storyteller sends back, the rules hold', () => {
  const junk = [undefined, '', 'heart +99', 'kill all', 'flag dragon', 'gain everything', 'heart -1', 'clock +1', 'encore +1', 'next easier']
  let n = 0
  const answer = (j: Job, g: Engine) => {
    n++
    const effect = junk[n % junk.length]
    if (j.kind === 'judge') g.judged(j.id, { say: '', way: undefined, prop: 'dragonlance', talk: n % 3 === 0, hard: n % 2 === 0 })
    else if (j.kind === 'attempt') g.attempted(j.id, [], { effect, extra: { say: 'Sing', way: 'warm' } })
    else if (j.kind === 'outcome') { if (n % 2) g.storyLine(j.id, 'You try it.'); g.storyDone(j.id, { effect }); g.storyDone(j.id, { effect }) } else g.legendsFrom(j.id, { p1: 'Was there.', nobody: 'x' })
  }
  for (const id of ids) for (let seed = 1; seed <= 6; seed++) expect(evening(id, 4, seed, 'midnight', { ...EASY, ideas: 0.6 }, sane, answer).g.e.stage.at).toBe('bows')
  expect(n).toBeGreaterThan(100)
})

test('a storyteller that never answers doesn’t hold the dice up', () => {
  const run = evening('dragon', 4, 5, 'family', { ...EASY, ideas: 0 }, sane, () => {})
  expect(run.g.e.stage.at).toBe('bows')
})

test('no light stays on anybody for long: nobody has two more moments than anybody else', () => {
  for (const id of ids) for (let seed = 1; seed <= 10; seed++) {
    const { g } = evening(id, 4, seed)
    const moments = g.cast.map(p => p.moments)
    expect(Math.max(...moments) - Math.min(...moments)).toBeLessThanOrEqual(2)
  }
})

test('the state is plain JSON: an evening saved and opened after every step goes the same way', () => {
  const clock = { t: 1_800_000_000_000 }
  const a = evening('house', 4, 11)
  let g = company(['Sam', 'Ana', 'Theo', 'Bea'], () => clock.t)
  g.begin('house', 'family', 11)
  // The same players and the same dice, but the game goes through a string every few minutes.
  const watch = (x: Engine) => { x.c = JSON.parse(JSON.stringify(x.c)) }
  const b = play(g, clock, 11, EASY, watch)
  expect(b.g.e.ending).toBe(a.g.e.ending!)
  expect(b.told).toEqual(a.told)
})

test('what a voice makes ready is what’s said next, and nothing of the evening moves for it', () => {
  let right = 0, all = 0
  for (const id of ids) for (const seed of [3, 4]) {
    let guess: string | undefined, turn = -1
    evening(id, 4, seed, 'family', EASY, g => {
      const s = g.stage, begins = (x: Engine) => x.stage?.at === 'telling' ? x.stage.lines[0]?.text : undefined
      if (g.e.turn !== turn) { turn = g.e.turn; if (guess && s?.at === 'telling') { all++; right += Number(begins(g) === guess) } guess = undefined }
      const was = JSON.stringify(g.c), next = g.onward()
      if (JSON.stringify(g.c) !== was) throw new Error(`something moved at ${was.slice(-200)}`)
      if (next) guess = begins(next)
    })
  }
  expect(all).toBeGreaterThan(200)
  expect(right / all).toBeGreaterThan(0.9)
})

test('what one evening kept, the next one knows', () => {
  const { g } = evening('dragon', 3, 2)
  const kept = adventures.dragon!.endings.find(x => x.id === g.e.ending)!.keep ?? []
  const had = g.e.flags.filter(f => kept.includes(f))
  g.goodnight()
  expect(g.c.done).toHaveLength(1)
  expect(g.c.done[0]!.keep.sort()).toEqual(had.sort())
  for (const p of g.cast) expect(p.legends).toHaveLength(1)
  g.begin('house', 'family', 4)
  const s = g.stage
  // No prologue twice, and it starts by remembering.
  expect(s?.at === 'telling' && s.lines[0]!.text.startsWith('Previously.')).toBe(true)
  for (const p of g.cast) expect([p.hearts, p.encores, p.props.length]).toEqual([3, 1, 1])
})
