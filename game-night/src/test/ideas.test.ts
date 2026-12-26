// An idea of the player's own, in every scene that takes one. What the story goes on from is the
// adventure's, whether a storyteller tells it or not; and what it's told gives nothing away.
import { describe, expect, test } from 'bun:test'
import { adventures } from '../src/adventures'
import type { Engine } from '../src/game/engine'
import { faceTier } from './faces'
import type { Job } from '../src/game/state'
import type { Own, SpotBeat, Tier } from '../src/game/types'
import { refuse } from '../src/story/guard'
import { promptFor } from '../src/story/prompts'
import { company, EASY, evening } from './players'

const scenes = Object.values(adventures).flatMap(a => a.acts.flatMap((x, act) => x.beats.flatMap((b, beat) => b.kind === 'spot' && b.own ? [{ a, act, beat, b: b as SpotBeat }] : [])))
const TIERS: Tier[] = ['yes', 'but', 'wrong']

/** One idea in one scene, rolled to come out like this. `tell`: a storyteller tells it, and says what it cost. */
function idea(s: typeof scenes[number], tier: Tier, tell: boolean) {
  const clock = { t: 1_800_000_000_000 }, g = company(['Sam', 'Ana', 'Theo', 'Bea'], () => clock.t)
  Object.assign(g.c, { named: true, vars: { goat: 'Gerald', company: 'The Nearly Company', play: 'The Long Wet Tuesday', review: 'Brief', trunk: 'a trumpet', clauses: ['geese'], posts: ['doors'] } })
  g.begin(s.a.id, 'family', 5)
  Object.assign(g.e, { act: s.act, beat: s.beat, clock: 2, vars: { ...g.e.vars, duchess: 'Ana', knocker: 'Ana' } })
  // What everybody has been told by then.
  g.e.flags.push(...s.a.acts.flatMap((x, i) => x.beats.filter((_, k) => i < s.act || (i === s.act && k < s.beat)).flatMap(b => b.kind === 'tell' ? (b.do ?? []).filter(d => d.startsWith('flag ')).map(d => d.slice(5)) : [])))
  ;(g as any).enter()
  const read = () => { for (let i = 0; i < 40 && g.stage?.at === 'telling' && !g.stage.wait; i++) g.heard(g.stage.id, 99) }
  read()
  const pid = (g.stage as { pid: string }).pid
  g.tap(pid, { do: 'idea', text: 'I juggle three hedgehogs', turn: g.e.turn })
  g.judged(g.jobs.splice(0)[0]!.id, { say: 'Up they go.', way: 'warm' })
  g.tap(pid, { do: 'roll', turn: g.e.turn })
  Object.assign((g.stage as any).rolls[0], { dice: faceTier(tier) })
  let job: Extract<Job, { kind: 'outcome' }> | undefined
  for (let i = 0; i < 200 && !job; i++) { clock.t += 200; g.tick(false); if (g.stage?.at === 'rolling') Object.assign(g.stage.rolls[0]!, { dice: faceTier(tier) }); job = g.jobs.splice(0).find(j => j.kind === 'outcome') as typeof job }
  const prompt = promptFor(g, job!).user, act = g.e.act, beat = g.e.beat
  if (tell) g.storyLine(job!.id, 'Everybody ducks.')
  const said: string[] = []
  g.storyDone(job!.id, tell ? { effect: job!.effects[0] } : {})
  if (g.stage?.at === 'telling') said.push(...g.stage.lines.map(l => l.text))
  return { g, prompt, said: said.join(' '), same: { act, beat, flags: [...g.e.flags].sort(), props: g.c.players.map(p => p.props.map(x => x.id)), named: Object.keys(g.e.vars).sort() } }
}

describe('what an idea does to the story', () => {
  test.each(scenes.flatMap(s => TIERS.map(t => [`${s.a.id}/${s.b.id}`, t, s] as const)))('%s, %s: the same with a storyteller as without', (_, tier, s) => {
    const alone = idea(s, tier, false), told = idea(s, tier, true)
    expect(told.same).toEqual(alone.same)
    const own = s.b.own![tier] as Own, words = (g: Engine) => g.said(own.still).join(' ')
    if (own.still) { expect(told.said).toContain(words(told.g)); expect(told.prompt).toContain('Straight after you the narrator says') }
    expect(told.said).toContain('Everybody ducks.')
    expect(alone.said).toContain(alone.g.said(own.say)[0]!.slice(0, 20))
  })
  test('and the storyteller says what it cost', () => {
    const s = scenes.find(x => x.b.id === 'kit')!, told = idea(s, 'yes', true), alone = idea(s, 'yes', false)
    const lit = (g: Engine) => g.player(g.e.light)!.encores
    expect(lit(told.g)).toBe(lit(alone.g) + 1)
    expect(told.g.e.flags).toContain('kit_told')
  })
  test('the Duchess’s best ending is there as often with a storyteller as without', () => {
    const offered = (tell: boolean) => { let n = 0; for (let seed = 1; seed <= 60; seed++) { let yes = false; evening('duchess', 4, seed, 'family', { ...EASY, ideas: 0.25 }, g => { if (g.stage?.at === 'choosing' && g.stage.kind === 'vote' && g.stage.options.some(o => /pen to Tib/.test(o.say))) yes = true }, (j, g) => {
      if (j.kind === 'judge') g.judged(j.id, { say: 'You try it.', way: 'warm' }); else if (j.kind === 'outcome') { if (tell) g.storyLine(j.id, 'Everybody ducks.'); g.storyDone(j.id, tell ? { effect: j.effects[0] } : {}) }
    }); if (yes) n++ } return n }
    const without = offered(false), withOne = offered(true)
    expect(without).toBeGreaterThan(20)
    expect(Math.abs(withOne - without)).toBeLessThan(15)
  })
})

describe('what the storyteller hears of a secret', () => {
  test('nothing of a scene that gives one away, before it has begun', () => {
    let asked = 0
    for (let seed = 1; seed <= 40; seed++) evening('duchess', 4, seed, 'family', { ...EASY, ideas: 0.4 }, undefined, (j, g) => {
      const q = promptFor(g, j)
      if (!g.known().has('ring')) { asked++; expect(`${q.system} ${q.user}`).not.toMatch(/no scullery maid|maid is the Duchess|what has swung/) }
      if (j.kind === 'judge') g.judged(j.id, { say: 'You try it.', way: 'warm' }); else if (j.kind === 'outcome') g.storyDone(j.id, {})
    })
    expect(asked).toBeGreaterThan(200)
  })
  test('and if it guesses, nobody hears it until the story has said so', () => {
    const ring = scenes.find(x => x.b.id === 'ring')!, pips = scenes.find(x => x.b.id === 'pips')!
    for (const s of ['The scullery maid is the Duchess of Hither, and nobody has noticed yet.', 'Tib is really a duchess.', 'Tib isn’t a maid at all.', 'She’s no scullery maid.']) {
      expect([s, refuse(s, idea(pips, 'yes', false).g)]).toEqual([s, expect.stringMatching(/gives away/)])
      expect([s, refuse(s, idea(ring, 'yes', false).g)]).toEqual([s, undefined])
    }
    expect(refuse('Tib the scullery maid curtsies to the Duchess.', idea(pips, 'yes', false).g)).toBeUndefined()
  })
})
