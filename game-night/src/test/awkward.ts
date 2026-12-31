// Every sort of thing a phone can show, from whole evenings of people with awkward names and long
// ideas, printed as JSON for phones.mjs to look at.
import { adventures } from '../src/adventures'
import { TONES } from '../src/game/rules'
import { phoneView, shelfView, type PhoneView } from '../src/game/views'
import { company, EASY, play } from './players'

const NAMES = ['WWWWWWWWWWWWWW', '🦔🐐🫖🍋🎭🎪🎩🎻🧵🪡🗡🪢🥁🎺', 'Maximiliane-Jo', 'Åse Ñandú-Þór', 'Jo', 'Bartholomew IV']
const LONG = 'an extraordinarily long-winded marmalade supervisor of repute', extra = { say: 'Ask what everybody is laughing at', way: 'warm' as const }
/** Two views that differ in none of this look alike, and only the longer one is kept. */
const sort = (v: PhoneView) => {
  const p = v.prompt, h = v.helping, r = v.rolling
  return [v.at, p?.kind, p?.options?.length, p?.thinking, p?.options?.some(o => o.extra), p?.answered, p?.chosen !== undefined, p?.next, h?.mine, h?.can.help, h?.can.rope, h?.prop, h?.next, r?.landed, !!r?.mine, r?.mine?.again, r?.mine?.star, v.confessing?.mine, v.confessing?.asked, v.me.out, v.me.gone, v.me.props.length, v.can.pass, v.can.hurry, !!v.note].join('|')
}
const seen = new Map<string, PhoneView>()
for (const [n, id] of Object.keys(adventures).entries()) for (const tone of ['family', 'midnight'] as const) {
  const clock = { t: 1_800_000_000_000 }, g = company(NAMES, () => clock.t)
  g.begin(id, tone, 40 + n)
  play(g, clock, 40 + n, { ...EASY, ideas: 0.3, drops: 0.002 }, () => {
    for (const p of g.cast) { const v = phoneView(g, p.id)!, k = sort(v), old = seen.get(k); if (!old || JSON.stringify(v).length > JSON.stringify(old).length) seen.set(k, v) }
  }, j => {
    if (j.kind === 'judge') g.judged(j.id, { say: LONG, way: 'warm' })
    else if (j.kind === 'outcome') g.storyDone(j.id, { extra })
    else if (j.kind === 'attempt') g.attempted(j.id, ['Off you go.'], { extra })
  })
  if (n === 0) { g.goodnight(); for (const p of g.cast) seen.set(`foyer ${tone} ${p.id}`, phoneView(g, p.id)!) }
}
console.log(JSON.stringify({
  shelf: { adventures: shelfView(adventures), tones: Object.entries(TONES).map(([id, t]) => ({ id, name: t.name, line: t.line })), done: [{ title: 'The Dragon of Little Sorrow', ending: 'The Dragon, Slain' }], voices: { chosen: 'a b', list: [{ id: 'a b', name: 'Captain Bartholomew The Third Of Nowhere', model: 'speak-well' }] } },
  views: [...seen].map(([sort, view]) => ({ sort, view })),
}))
