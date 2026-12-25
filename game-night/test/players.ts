// Scripted people for the tests: they tap, dither, have ideas, and leave the room. Time is made up,
// so an evening takes milliseconds.
import { adventures } from '../src/adventures'
import { Engine, newCompany, type Action } from '../src/game/engine'
import { ROLES, seeded } from '../src/game/rules'
import type { Job } from '../src/game/state'
import type { Tone } from '../src/game/types'

export interface Told { at: number; line: string }
export interface Run { g: Engine; minutes: number; told: string[]; steps: number }
export interface Habits { ideas: number; help: number; again: number; prop: number; slow: number; drops: number }
export const EASY: Habits = { ideas: 0.15, help: 0.4, again: 0.6, prop: 0.35, slow: 25_000, drops: 0 }

export function company(names: string[], now: () => number): Engine {
  const g = new Engine(newCompany('test', now()), adventures, now)
  names.forEach((n, i) => g.join(n, ROLES[i % ROLES.length]!, `token-${i}`))
  return g
}

/** Plays from wherever g is to the end of its evening. `answer` stands in for the storyteller. */
export function play(g: Engine, clock: { t: number }, seed: number, habits: Habits = EASY, watch: (g: Engine) => void = () => {}, answer?: (j: Job, g: Engine) => void, until: (g: Engine) => boolean = () => false): Run {
  const dice = seeded(seed ^ 0x5EED, 0)
  const r = dice.random
  const told: string[] = []
  const start = clock.t
  let steps = 0, telling = -1, heard = 0
  let ready = new Map<string, number>(), turn = -1
  while (g.c.evening && g.e.stage.at !== 'bows' && !until(g)) {
    if (++steps > 60_000) throw new Error(`stuck at ${JSON.stringify(g.e.stage).slice(0, 300)}`)
    clock.t += 1000
    for (const j of g.jobs.splice(0)) {
      if (answer) answer(j, g)
      else if (j.kind === 'judge') g.judged(j.id, { say: `“${j.idea}”`, way: 'warm' })
      else if (j.kind === 'outcome') g.storyDone(j.id, {})
    }
    if (!g.c.evening) break
    const e = g.e, s = e.stage
    if (e.turn !== turn) { turn = e.turn; ready = new Map(g.cast.map(p => [p.id, clock.t + r() * habits.slow])) }
    if (habits.drops && r() < habits.drops) { const p = g.cast[Math.floor(r() * g.cast.length)]; if (p) g.presence(p.id, !p.here) }
    if (s.at === 'telling') {
      if (s.id !== telling) { telling = s.id; heard = 0 }
      for (; heard < Math.min(s.lines.length, s.heard + 1); heard++) told.push(s.lines[heard]!.text)
    }
    for (const p of [...g.cast]) {
      if (!g.c.evening || e.turn !== turn) break
      if (!p.here || clock.t < (ready.get(p.id) ?? 0)) continue
      const tap = (a: Action) => g.tap(p.id, a)
      const st = g.e.stage
      if (st.at === 'choosing' && st.kind === 'spot' && st.pid === p.id && !st.judging) {
        if (r() < habits.ideas) tap({ do: 'idea', text: 'I juggle three hedgehogs', turn })
        if (g.stage === st && !st.judging) tap({ do: 'choose', i: st.options[Math.floor(r() * st.options.length)]!.i, turn })
      } else if (st.at === 'choosing' && st.kind === 'vote' && !(p.id in st.votes)) tap({ do: 'vote', i: st.options[Math.floor(r() * st.options.length)]!.i, turn })
      else if (st.at === 'choosing' && st.kind === 'all' && !st.picks[p.id] && !p.out && !p.gone) {
        const b = g.beat()!
        tap({ do: 'job', job: b.kind === 'all' ? Math.floor(r() * b.jobs.length) : 0, prop: r() < habits.prop ? p.props.find(x => !x.used)?.id : undefined, turn })
      } else if (st.at === 'choosing' && st.kind === 'ask' && !st.answers[p.id]) tap({ do: 'answer', answers: Object.fromEntries((st.to[p.id] ?? []).map(k => [k, `${p.name}’s ${k}`])), turn })
      else if (st.at === 'helping' && st.pid === p.id) {
        const x = r() < habits.prop ? p.props.find(q => !q.used) : undefined
        if (x) tap({ do: 'prop', prop: x.id, turn })
        if (r() < 0.3) tap({ do: 'knack' })
        tap({ do: 'roll', turn })
      } else if (st.at === 'helping' && r() < habits.help) tap({ do: r() < 0.3 ? 'rope' : 'help', turn })
      else if (st.at === 'rolling' && st.landed) tap(r() < habits.again ? { do: 'again', turn: g.e.turn } : r() < 0.5 ? { do: 'star', turn: g.e.turn } : { do: 'stand', turn: g.e.turn })
      else if (st.at === 'confessing' && st.pid === p.id) { if (st.asked) tap({ do: 'said' }); else tap({ do: 'confess', tell: r() < 0.8 }) }
      if ((p.role === 'musician' || p.role === 'wardrobe') && p.knack && r() < 0.01) tap({ do: 'knack', friend: g.cast[Math.floor(r() * g.cast.length)]!.id })
    }
    watch(g)
    g.tick(false)
    watch(g)
  }
  return { g, minutes: (clock.t - start) / 60_000, told, steps }
}

export function evening(adventure: string, players: number, seed: number, tone: Tone = 'family', habits: Habits = EASY, watch?: (g: Engine) => void, answer?: (j: Job, g: Engine) => void): Run {
  const clock = { t: 1_800_000_000_000 }
  const g = company(['Sam', 'Ana', 'Theo', 'Bea', 'Joe', 'Mia'].slice(0, players), () => clock.t)
  g.begin(adventure, tone, seed)
  return play(g, clock, seed, habits, watch, answer)
}
