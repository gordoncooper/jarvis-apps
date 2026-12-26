// What the storyteller model is told, and the shape it must answer in. It gets facts, never a
// secret and never the twist: what it doesn't know it can't give away. Prompts stay small, because
// one is answered at a time and the sofa is waiting.
import type { Engine } from '../game/engine'
import { ROLE_CARDS } from '../game/rules'
import type { Job } from '../game/state'
import type { Player } from '../game/state'
import { naming } from '../game/text'
import type { Tone } from '../game/types'

export interface Ask { system: string; user: string; schema: Record<string, unknown>; tokens: number }

const TONE: Record<Tone, string> = {
  family: 'Children are listening. Keep it kind, silly and safe: funny peril, no blood, no cruelty, no swearing, no romance.',
  shivers: 'A bit eerie: long shadows, odd noises, a dry joke in the dark. No gore, no swearing.',
  midnight: 'For adults, late at night: darker, drier, sadder at the edges. Never explicit, never cruel.',
}

export function guarded(g: Engine): string[] {
  const known = g.known()
  return g.a.guards.filter(x => !known.has(x.until)).flatMap(x => x.words)
}
const mentions = (text: string, words: string[]) => words.some(w => new RegExp(`\\b${w}\\b`, 'i').test(text))

const card = (p: Player) => `${p.name}, ${ROLE_CARDS[p.role].name}${p.gone ? ' (a ghost now, who can only haunt)' : p.out ? ' (out cold)' : ''}`
const holds_ = (p: Player) => p.props.map(x => x.name).join(', ') || 'nothing'

export function system(g: Engine): string {
  const words = guarded(g)
  const strangers = g.strangers(), people = Object.values(g.a.people).filter(p => !strangers.includes(p) && !mentions(`${p.name} ${p.is}`, words))
  const v = g.vars()
  return [
    'You are the storyteller of a game played on a sofa. Everything you write is read aloud by a narrator.',
    TONE[g.e.tone],
    'Write like this: short plain sentences, exact funny details, deadpan, British. One joke is plenty. Say “you” to the player who is acting, and call other players by name.',
    'Never mention dice, rules, points or choices. Never give anybody an object. Never bring in a new person, place or name. Never kill, wound or cure anybody, or take anything from anybody. The story goes on after you, so nothing you write settles it. Never say what a player thinks or feels. Never hint at what is coming. Never explain a joke.',
    `The players are a broke travelling theatre company, ${v.company}, famous for one play, “${v.play}”. They make everything up, because their goat, ${v.goat}, ate the script.`,
    `Tonight: ${g.cast.map(card).join('; ')}.`,
    people.length ? `Who has come into the story so far: ${people.map(p => `${p.name} (${p.is})`).join('; ')}. Nobody else has, so name nobody else.` : 'Nobody else has come into the story yet, so name nobody.',
    'Answer with JSON only.',
  ].join('\n')
}

function remembered(g: Engine): string {
  const words = guarded(g)
  const facts = g.e.told.filter(f => g.a.facts[f]).slice(-4).map(f => g.said(g.a.facts[f])[0]!).filter(f => !mentions(f, words) && !g.strangers().some(p => naming(p).test(f)))
  return facts.length ? `So far: ${facts.join(' ')}` : ''
}
const here = (g: Engine) => {
  const b = g.beat()
  return b ? `Scene: ${g.a.scenes[b.scene]!.place}. ${g.said(b.gist)[0]}` : ''
}

const string = { type: 'string' }
const shape = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false })
const WAY = { type: 'string', enum: ['bold', 'sharp', 'warm'] }

/** One choice for whoever the light finds next, that only this table could have. */
function nextUp(g: Engine): { ask: string; schema: Record<string, unknown> } | undefined {
  const next = g.peek()
  // A scene that gives a secret away isn't mentioned until it has.
  if (!next?.p || next.beat.kind !== 'spot' || !next.beat.own || next.beat.tells || mentions(`${next.beat.gist} ${next.beat.ask}`, guarded(g))) return
  return {
    ask: `“choices”: this part alone is about a later scene. None of it has happened yet, and nobody listening knows about it, so keep every bit of it out of “narration”. Later: ${g.said(next.beat.gist)[0]} The question then: “${g.said(next.beat.ask)[0]}” It will be up to ${next.p.name}, who carries ${holds_(next.p)}. Give exactly one odd, tempting thing ${next.p.name} could do then that grows out of what has just happened. At most nine words, starting with a verb. With “way”: bold, sharp or warm.`,
    schema: { type: 'array', minItems: 1, maxItems: 1, items: shape({ say: string, way: WAY }) },
  }
}

export function promptFor(g: Engine, j: Job): Ask {
  const p = 'pid' in j ? g.player(j.pid)! : undefined
  const lines = (...l: (string | undefined | false)[]) => l.filter(Boolean).join('\n')
  if (j.kind === 'judge') {
    const props = p!.props.filter(x => !x.used)
    return {
      system: system(g), tokens: 160,
      user: lines(here(g), remembered(g),
        `${p!.name} was asked: “${g.said((g.beat() as { ask: string }).ask)[0]}” and says: “${j.idea}”`,
        `${p!.name} carries ${holds_(p!)}. If the idea needs something else, it isn’t there, and they make do.`,
        '“narration”: one sentence showing them start to do it, stopping before anything comes of it. If they are only asking somebody here a question, it’s that person’s answer instead, in their own voice, two sentences at most.',
        '“test”: bold (nerve, force, showing off), sharp (wits, tricks, looking closely) or warm (kindness, charm, music). Say “none” only if they are just asking a question.',
        '“hard”: true if it would be hard for anybody.',
        '“prop”: which of their things the idea uses, or “none”.'),
      schema: shape({ narration: string, test: { type: 'string', enum: ['bold', 'sharp', 'warm', 'none'] }, hard: { type: 'boolean' }, prop: { type: 'string', enum: [...props.map(x => x.id), 'none'] } }),
    }
  }
  if (j.kind === 'attempt') {
    const next = nextUp(g)
    return {
      system: system(g), tokens: 170,
      user: lines(here(g), remembered(g),
        `${p!.name} decides to: ${j.deed.say}.${j.prop ? ` They use ${j.prop}.` : ''}${j.helper ? ` ${j.helper} helps.` : ''}`,
        `“narration”: one sentence, at most twenty words, showing how they go about it${j.prop || j.helper ? `, with ${[j.prop, j.helper].filter(Boolean).join(' and ')} in it` : ''}. Stop before anything comes of it: somebody else tells that part.`,
        next?.ask),
      schema: shape({ narration: string, ...(next ? { choices: next.schema } : {}) }),
    }
  }
  if (j.kind === 'outcome') {
    const next = nextUp(g)
    // What the adventure says after it, whatever this says: something to walk towards.
    const after = g.said(g.e.pending?.own.still).join(' '), then = after && !mentions(after, guarded(g)) ? after : ''
    const how = { yes: 'It works, better than it had any right to.', but: 'It works, but it costs them something small and awkward.', wrong: 'It goes wrong, in a way that’s funny to watch. The story still moves on.' }[j.tier]
    return {
      system: system(g), tokens: 260,
      user: lines(here(g), remembered(g),
        `${p!.name} tried this: ${j.deed.own ? `“${j.deed.own}”` : j.deed.say}.${j.prop ? ` They used ${j.prop}.` : ''}${j.helper ? ` ${j.helper} helped.` : ''}`,
        `What happens: ${how}`,
        then && `Straight after you the narrator says: “${then}” Lead up to that. Don’t say any of it, and don’t say the opposite.`,
        `“narration”: tell it in two or three short sentences. Somebody here reacts. Everybody is still here at the end of it${then ? '' : ', and so is the problem'}. End on something that happens, not on a comment.`,
        `“effect”: the one that fits what you wrote: ${j.effects.map(x => `“${x}”`).join(', ')}.`,
        next?.ask),
      schema: shape({ narration: string, effect: { type: 'string', enum: j.effects }, ...(next ? { choices: next.schema } : {}) }),
    }
  }
  const ending = g.a.endings.find(x => x.id === g.e.ending)
  const s = (q: Player) => [q.stats.ideas && `made up ${q.stats.ideas} ideas of their own`, q.stats.goats && `was troubled by the goat ${q.stats.goats} times`, q.stats.helped && `helped ${q.stats.helped} times`, q.stats.hurt && `got hurt ${q.stats.hurt} times`, q.stats.flops && `failed completely ${q.stats.flops} times`].filter(Boolean).join(', ') || 'kept very calm'
  return {
    system: system(g), tokens: 60 + 45 * g.cast.length,
    user: lines(`The evening is over. ${ending ? g.said(ending.after)[0] : ''}`, remembered(g),
      `Write what each of the company is remembered for, one short, fond, funny sentence each, at most sixteen words, without using their name or “you”. ${g.cast.map(q => `“${q.id}” is ${card(q)}, who ${s(q)}, and is now known as “${g.e.legends?.[q.id]?.title}”.`).join(' ')}`),
    schema: shape(Object.fromEntries(g.cast.map(q => [q.id, string]))),
  }
}
