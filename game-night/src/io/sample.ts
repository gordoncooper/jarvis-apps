// ?source=sample: a table that plays itself, for a look at the show without anybody in the room.
// Nothing of it is kept, and it asks nothing of the storyteller.
import { ROLES } from '../game/rules'
import { newCompany, PACE } from '../game/engine'
import { Model } from './model'
import { Room, type World } from './room'

const PEOPLE = ['Sam', 'Ana', 'Theo', 'Bea']
const IDEAS = ['I offer it the goat', 'I pretend to be the understudy’s aunt', 'I sing the national anthem of somewhere else', 'I ask what it’s having for supper']

export function sample(world: World, adventure: string, phone: boolean): Room {
  const company = newCompany('sample', Date.now())
  Object.assign(company, { named: true, vars: { goat: 'Gerald', company: 'The Nearly Company', play: 'The Baker’s Other Leg', review: 'I have seen better acting from a gate', trunk: 'eleven left shoes' } })
  const room = new Room('DEMO', { ...world, store: undefined, model: new Model(undefined) }, company, false)
  const g = room.g
  PEOPLE.forEach((n, i) => g.join(n, ROLES[[0, 3, 4, 1][i]!]!, i === 0 && phone ? 'sample' : `sample-${i}`))
  g.begin(Object.hasOwn(world.shelf, adventure) ? adventure : 'dragon', 'family', Math.floor(Math.random() * 1e9))

  // Four people with thumbs. On ?source=sample, the phone you're holding is the first one's.
  const bots = g.cast.slice(phone ? 1 : 0)
  const thumb = PACE.window / 9000
  let turn = -1, due = new Map<string, number>()
  const tick = room.tick.bind(room)
  room.tick = () => {
    for (const p of bots) g.presence(p.id, true)
    const e = g.c.evening, s = e?.stage, now = Date.now(), r = Math.random
    if (e && s && !room.alone) {
      if (e.turn !== turn) { turn = e.turn; due = new Map(bots.map(p => [p.id, now + (2500 + r() * 4500) * thumb])) }
      const ready = bots.filter(q => now > (due.get(q.id) ?? 0)), p = ready[Math.floor(r() * ready.length)]
      if (p) {
        due.set(p.id, now + (1500 + r() * 2500) * thumb)
        const b = g.beat()
        if (s.at === 'choosing' && s.kind === 'spot') { if (s.pid === p.id) g.tap(p.id, r() < 0.2 && b?.kind === 'spot' && b.own ? { do: 'idea', text: IDEAS[Math.floor(r() * IDEAS.length)]!, turn } : { do: 'choose', i: s.options[Math.floor(r() * s.options.length)]!.i, turn }) }
        else if (s.at === 'choosing' && s.kind === 'vote') { if (!(p.id in s.votes)) g.tap(p.id, { do: 'vote', i: s.options[Math.floor(r() * s.options.length)]!.i, turn }) }
        else if (s.at === 'choosing' && s.kind === 'all') { if (!s.picks[p.id] && b?.kind === 'all') g.tap(p.id, { do: 'job', job: Math.floor(r() * b.jobs.length), turn }) }
        else if (s.at === 'choosing' && b?.kind === 'ask') { if (!s.answers[p.id]) g.tap(p.id, { do: 'answer', answers: { [b.as]: b.fallback[PEOPLE.indexOf(p.name) % b.fallback.length]! }, turn }) }
        else if (s.at === 'helping') {
          if (s.pid === p.id) { const x = p.props.find(q => !q.used); if (x && !s.prop && r() < 0.5) g.tap(p.id, { do: 'prop', prop: x.id, turn }); else g.tap(p.id, { do: 'roll', turn }) } else if (r() < 0.4) g.tap(p.id, { do: 'help', turn })
        } else if (s.at === 'rolling' && s.landed) g.tap(p.id, { do: r() < 0.6 ? 'again' : 'stand', turn: e.turn })
        else if (s.at === 'confessing' && s.pid === p.id) g.tap(p.id, s.asked ? { do: 'said' } : { do: 'confess', tell: true })
      }
    }
    tick()
  }
  return Object.assign(room, { tick: room.tick })
}
