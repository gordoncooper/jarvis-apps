// What each player is remembered for: the thing they did most of that nobody else did more of.
// It goes on the last playbill, and stays with them for the next evening.
import type { Player, Stats } from './state'
import { fill, type Vars } from './text'

const LIST: { of: (s: Stats) => number; least: number; title: string; line: string }[] = [
  { of: s => s.out * 10, least: 10, title: 'Twice as Brave Lying Down', line: 'Slept through some of it, and was very good in the parts they were awake for.' },
  { of: s => s.goats, least: 3, title: 'The Goat’s Favourite', line: '{goat} has made up its mind, and there’s nothing anybody can do about it.' },
  { of: s => s.ideas, least: 2, title: 'Who Wasn’t Told They Couldn’t', line: 'Was offered three sensible things to do, and did something else.' },
  { of: s => s.tomatoes, least: 6, title: 'The Critic', line: 'Threw a good deal of fruit, all of it meant.' },
  { of: s => s.helped, least: 2, title: 'The Hand on the Ladder', line: 'Was always there a moment before the crash.' },
  { of: s => s.stars / Math.max(3, s.rolls) * 4, least: 6, title: 'Born With the Lights On', line: 'Made it look easy, which nobody has forgiven.' },
  { of: s => s.hurt, least: 3, title: 'Mostly Bandage', line: 'Hit everything there was to hit, and thanked it.' },
  { of: s => s.props, least: 3, title: 'Never Knowingly Empty-Handed', line: 'Found a use for things that had never had one.' },
  { of: s => s.flops, least: 2, title: 'A Lesson to Us All', line: 'Failed so well that people asked to see it again.' },
  { of: s => s.roses, least: 6, title: 'First on Their Feet', line: 'Clapped at everything, including the furniture.' },
]
const REST = [
  { title: 'The Calm One', line: 'Did it all without spilling anything.' },
  { title: 'Who Knew All Along', line: 'Says they knew all along. Nobody can prove otherwise.' },
  { title: 'The One People Ask For', line: 'Next time, the letter will have their name on it.' },
  { title: 'Steady as a Table', line: 'Not one of the tables that broke.' },
  { title: 'Late, but Magnificent', line: 'Arrived at exactly the right moment, by accident, several times.' },
  { title: 'The Quiet Menace', line: 'Said very little, and most of it came true.' },
]

export function legends(players: Player[], vars: Vars): Record<string, { title: string; line: string }> {
  const out: Record<string, { title: string; line: string }> = {}
  const free = new Set(players)
  const ranked = LIST.flatMap(l => players.map(p => ({ l, p, n: l.of(p.stats) / l.least }))).filter(x => x.n >= 1 && !x.p.legends.includes(x.l.title)).sort((a, b) => b.n - a.n)
  const used = new Set<string>()
  for (const { l, p } of ranked) {
    if (!free.has(p) || used.has(l.title)) continue
    out[p.id] = { title: l.title, line: fill(l.line, vars) }
    free.delete(p)
    used.add(l.title)
  }
  let i = players.reduce((n, p) => n + p.legends.length, 0)
  for (const p of free) out[p.id] = { ...REST[i++ % REST.length]! }
  return out
}
