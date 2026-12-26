// The numbers in the README, and the ones to look at after changing a story: how long an evening is,
// how often each ending comes, how fairly the light goes round, and what the storyteller is asked.
//
//   bun test/numbers.ts [evenings of each sort, 100] [story ...]
//
// The people are scripted: they choose in twelve seconds or so and never chat.
import { adventures } from '../src/adventures'
import type { Job } from '../src/game/state'
import type { Engine } from '../src/game/engine'
import { promptFor } from '../src/story/prompts'
import { EASY, evening } from './players'

const [many = '100', ...only] = process.argv.slice(2), N = Number(many)
const spread = (list: number[], digits = 0) => { const a = [...list].sort((x, y) => x - y), at = (p: number) => a[Math.min(a.length - 1, Math.floor(a.length * p))]!.toFixed(digits); return `${at(0.05)} to ${at(0.95)}, middle ${at(0.5)}, most ${at(1)}` }
const minutes: number[] = [], asked: number[] = [], letters: number[] = []

for (const id of only.length ? only : Object.keys(adventures)) {
  const beats = adventures[id]!.acts.reduce((n, a) => n + a.beats.length, 0)
  console.log(`\n${adventures[id]!.title}: ${beats} scenes written`)
  for (const [people, tone] of [[2, 'family'], [4, 'family'], [6, 'family'], [4, 'midnight']] as const) {
    const ends: Record<string, number> = {}, mine: number[] = []
    let scenes = 0, hurt = 0, out = 0, full = 0, unfair = 0
    for (let s = 1; s <= N; s++) {
      const seen = new Set<string>()
      let n = 0
      const { g, minutes: long } = evening(id, people, s * 7919 + people, tone, EASY, g => { const b = g.c.evening && g.c.evening.act >= 0 && g.beat(); if (b) seen.add(b.id) }, (j: Job, g: Engine) => {
        const q = promptFor(g, j)
        n++; letters.push(q.system.length + q.user.length)
        if (j.kind === 'judge') g.judged(j.id, { say: 'You try it.', way: 'warm' }); else if (j.kind === 'outcome') g.storyDone(j.id, {})
      })
      const moments = g.cast.map(p => p.moments)
      mine.push(long); asked.push(n); scenes += seen.size
      ends[g.e.ending!] = (ends[g.e.ending!] ?? 0) + 1
      hurt += g.cast.reduce((x, p) => x + p.stats.hurt, 0) / people; out += g.cast.filter(p => p.stats.out).length / people
      full += +g.e.flags.includes('full'); unfair = Math.max(unfair, Math.max(...moments) - Math.min(...moments))
    }
    minutes.push(...mine)
    const share = (n: number) => `${Math.round(100 * n / N)}%`
    console.log(`  ${people} people, ${tone}: ${spread(mine)} minutes; ${(scenes / N).toFixed(1)} scenes played`)
    console.log(`    a player loses ${(hurt / N).toFixed(1)} hearts, and ${share(out)} of them are out at some point; the clock fills in ${share(full)}; nobody had the light more than ${unfair} times more than anybody else`)
    console.log(`    ${Object.entries(ends).sort((a, b) => b[1] - a[1]).map(([e, n]) => `${e} ${share(n)}`).join(', ')}`)
  }
}
console.log(`\nAll of them: ${spread(minutes)} minutes`)
console.log(`Asked of the storyteller in an evening: ${spread(asked)}`)
console.log(`Tokens in a question, at four letters each: ${spread(letters.map(n => n / 4))}`)
