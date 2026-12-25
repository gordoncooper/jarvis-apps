// When the storyteller can't be reached, or answers with nonsense, an idea still counts: a few
// plain words decide what kind of thing it is.
import type { Engine } from '../game/engine'
import type { Judged } from '../game/state'
import type { Way } from '../game/types'

const SIGNS: [Way, RegExp][] = [
  ['warm', /\b(ask|talk|tell|sing|hum|play|hug|comfort|apolog\w*|sorry|thank|smile|kiss|listen|feed|share|give|offer|invite|dance|cheer|befriend|calm|charm|cuddle|wave|cry|please)\b/gi],
  ['bold', /\b(fight|hit|kick|punch|jump|leap|climb|charge|run|shout|roar|scream|throw|push|pull|lift|break|smash|grab|tackle|ride|swing|bite|dive|burst|dare|headbutt|sit on|wrestle)\b/gi],
  ['sharp', /\b(trick|hide|sneak|look|search|read|think|plan|pretend|disguise|lie|steal|swap|tie|untie|build|draw|write|count|measure|study|distract|bluff|pick|open|follow|fake|invent|explain|pickpocket)\b/gi],
]

export function judge(g: Engine, pid: string, idea: string): Judged {
  const best = SIGNS.map(([way, re]) => ({ way, n: idea.match(re)?.length ?? 0 })).sort((a, b) => b.n - a.n)[0]!
  const p = g.player(pid)
  const prop = p?.props.find(x => !x.used && x.name.toLowerCase().split(/\W+/).some(w => w.length > 3 && idea.toLowerCase().includes(w)))
  return { say: `${p?.name} has an idea: “${idea.replace(/[.!?]+$/, '')}.”`, way: best.n ? best.way : 'bold', hard: false, prop: prop?.id }
}
