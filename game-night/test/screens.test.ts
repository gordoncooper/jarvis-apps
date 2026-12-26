// What each screen may see. The TV is read by the whole room and a phone by whoever's holding it,
// so everything a view holds is searched for what it mustn't, at every step of whole evenings.
import { expect, test } from 'bun:test'
import { adventures } from '../src/adventures'
import type { Engine } from '../src/game/engine'
import { phoneView, tableView } from '../src/game/views'
import { company, EASY, evening } from './players'

/** A text as it would look inside JSON, long enough not to turn up by chance. */
const inside = (all: string, text: string | undefined) => !!text && text.length > 12 && all.includes(JSON.stringify(text).slice(1, -1))

test('no secret, whisper or choice reaches the TV, and none reaches another phone', () => {
  let secrets = 0, notes = 0, choices = 0, asked = 0, was = ''
  const look = (g: Engine) => {
    const e = g.c.evening
    if (!e) return
    const now = `${e.act}${JSON.stringify(e.stage)}`
    if (now === was) return
    was = now
    const s = e.stage, tv = JSON.stringify(tableView(g))
    const phones = new Map(g.cast.map(p => [p.id, JSON.stringify(phoneView(g, p.id))]))
    for (const p of g.cast) {
      const secret = g.said(g.a.secrets[p.role].say)[0]!, ask = g.said(g.a.secrets[p.role].ask)[0]!
      if (inside(tv, secret)) throw new Error(`the TV has ${p.name}’s secret`)
      const open = s.at === 'confessing' && s.pid === p.id && s.asked
      if (inside(tv, ask) !== open) throw new Error(`the TV ${open ? 'hasn’t' : 'has'} ${p.name}’s question`)
      asked += Number(open)
      if (inside(tv, p.note)) throw new Error(`the TV has ${p.name}’s whisper`)
      const own = phones.get(p.id)!
      if (e.act >= 0 && !inside(own, secret)) throw new Error(`${p.name} can’t read their own secret`)
      if (p.note && !inside(own, p.note)) throw new Error(`${p.name} can’t read their own whisper`)
      secrets++; notes += Number(!!p.note)
      for (const q of g.cast) if (q !== p) {
        const theirs = phones.get(q.id)!
        if (inside(theirs, secret) || inside(theirs, ask)) throw new Error(`${q.name} can read ${p.name}’s secret`)
        if (p.note !== q.note && inside(theirs, p.note)) throw new Error(`${q.name} can read ${p.name}’s whisper`)
      }
    }
    if (s.at === 'choosing' && s.kind === 'spot') for (const o of s.options) {
      choices++
      if (inside(tv, o.say)) throw new Error(`the TV has the choice ${o.say}`)
      for (const [id, v] of phones) if ((id === s.pid) !== v.includes(JSON.stringify(o.say).slice(1, -1)) && o.say.length > 12) throw new Error(`${o.say}: on ${g.player(id)!.name}’s phone, when it’s ${g.player(s.pid)!.name}’s`)
    }
    if (s.at === 'choosing' && s.kind === 'vote') {
      const v = tableView(g)
      if (/"votes"|"chosen"/.test(tv)) throw new Error('the TV shows votes before they’re in')
      for (const p of g.cast) if (phoneView(g, p.id)!.prompt!.chosen !== s.votes[p.id]) throw new Error('somebody else’s vote')
      if (v.ask!.waiting.length !== g.cast.filter(p => !(p.id in s.votes)).length) throw new Error('waiting for the wrong people')
    }
    if (tv.includes('token') || [...phones.values()].some(v => v.includes('token'))) throw new Error('a phone’s own name got out')
  }
  for (const id of Object.keys(adventures)) for (let seed = 1; seed <= 4; seed++) evening(id, 3 + seed % 4, seed, seed % 2 ? 'family' : 'midnight', { ...EASY, ideas: 0.3 }, look)
  for (const n of [secrets, notes, choices, asked]) expect(n).toBeGreaterThan(30)
}, 30_000)

test('answers are read out all at once, not as they come', () => {
  const clock = { t: 0 }, g = company(['Sam', 'Ana'], () => clock.t)
  g.begin('dragon', 'family', 1)
  const s = g.stage!
  if (s.at !== 'telling') throw new Error('it starts by telling')
  g.heard(s.id, 99)
  g.tap('p1', { do: 'answer', answers: { goat: 'Sir Reginald Hoof' }, turn: g.e.turn })
  expect(g.stage).toMatchObject({ at: 'choosing', kind: 'ask' })
  expect(JSON.stringify(tableView(g))).not.toContain('Reginald')
  expect(JSON.stringify(phoneView(g, 'p2'))).not.toContain('Reginald')
  g.tap('p2', { do: 'answer', answers: { goat: 'Kevin' }, turn: g.e.turn })
  expect(tableView(g).telling!.cards!.map(c => c.text).sort()).toEqual(['Kevin', 'Sir Reginald Hoof'])
})

test('every screen says who hasn’t answered, so nobody wonders what it’s waiting for', () => {
  const clock = { t: 0 }, g = company(['Sam', 'Ana', 'Theo'], () => clock.t)
  g.begin('dragon', 'family', 1)
  g.heard(1, 99)
  g.tap('p2', { do: 'answer', answers: { goat: 'Kevin' }, turn: g.e.turn })
  expect(tableView(g).ask!.waiting).toEqual(['Sam', 'Theo'])
  expect(phoneView(g, 'p2')!.prompt!.waiting).toEqual(['Sam', 'Theo'])
})
