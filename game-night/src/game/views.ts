// What each screen may see. Everything that leaves the server for a screen is built here, field by
// field, from an allow-list: a secret, a whisper or a choice has no way onto the TV, and nobody's
// has a way onto somebody else's phone.
import type { Engine } from './engine'
import { ROLE_CARDS, ruleCard, TONES } from './rules'
import type { Card, Mark, Player, Prop } from './state'
import type { Adventure, Face, Role, Way, Writing } from './types'

export interface Shelf { id: string; title: string; tagline: string; about: string; played: boolean }
export interface Seat { id: string; name: string; role: Role; roleName: string; hearts: number; encores: number; out: boolean; gone: boolean; here: boolean; legends: string[]; lit: boolean; done?: boolean }
export interface ThrownDice { name: string; dice: Face[]; job?: string; stars: number; settled: boolean }

export interface TableView {
  at: 'foyer' | 'telling' | 'choosing' | 'helping' | 'rolling' | 'confessing' | 'bows'
  turn: number
  since: number
  company?: string
  goat?: string
  paused: boolean
  /** Opened again another day: the curtain's down until somebody says. */
  again?: boolean
  cast: Seat[]
  adventure?: { id: string; title: string; tagline: string }
  scene?: { id: string; place: string; next?: string }
  act?: { n: number; title: string; goal: string }
  clock?: { name: string; at: number; size: number; label: string }
  telling?: { id: number; lines: { text: string; model: boolean }[]; heard: number; title?: { over: string; title: string; under?: string }; cards?: Card[]; marks?: Mark[]; waiting?: { name: string; text: string } }
  ask?: { kind: 'spot' | 'vote' | 'all' | 'ask'; question?: string; who?: { id: string; name: string; role: Role; way: Way }; thinking?: string; waiting: string[]; whispered: string[] }
  /** next: dice more or fewer, after what just happened. */
  helping?: { deed: string; dice: number; next: number; prop?: string; helper?: string }
  rolling?: { kind: 'spot' | 'all'; round: number; landed: boolean; rolls: ThrownDice[]; deed?: string; deciding?: string }
  confessing?: { name: string; question?: string }
  bows?: { ending: string; people: { name: string; role: Role; roleName: string; title: string; line: string; confessed?: 'told' | 'kept' }[] }
}

const roleName = (r: Role) => ROLE_CARDS[r].name

export function seat(g: Engine, p: Player): Seat {
  const e = g.c.evening
  const s = e?.stage
  const lit = !!s && ((s.at === 'choosing' && s.kind === 'spot') || s.at === 'helping' || s.at === 'confessing') && s.pid === p.id
    || (s?.at === 'rolling' && s.kind === 'spot' && s.rolls[0]?.pid === p.id)
  const waiting = s?.at === 'choosing' && s.kind !== 'spot'
  return {
    id: p.id, name: p.name, role: p.role, roleName: roleName(p.role), hearts: p.hearts, encores: p.encores,
    out: p.out, gone: p.gone, here: p.here, legends: [...p.legends], lit,
    ...(waiting ? { done: !g.waitingFor().includes(p) } : {}),
  }
}

export function tableView(g: Engine): TableView {
  const e = g.c.evening
  const cast = g.cast.map(p => seat(g, p))
  const company = g.c.named ? String(g.c.vars.company) : undefined
  const goat = g.c.vars.goat ? String(g.c.vars.goat) : undefined
  if (!e) return { at: 'foyer', turn: 0, since: 0, company, goat, paused: false, cast }
  const a = g.a, s = e.stage, b = g.beat()
  const scene = b?.scene ?? a.openingScene
  const v: TableView = {
    at: s.at, turn: e.turn, since: e.since, company, goat, paused: e.paused, again: e.again, cast,
    adventure: { id: a.id, title: a.title, tagline: a.tagline },
    scene: { id: `${a.id}/${scene}`, place: a.scenes[scene]!.place },
    ...(e.act >= 0 ? {
      act: { n: e.act + 1, title: a.acts[e.act]!.title, goal: a.acts[e.act]!.goal },
      clock: { name: a.clock.name, at: e.clock, size: a.clock.size, label: a.clock.steps[e.clock]! },
    } : {}),
  }
  const next = g.nextScene()
  if (next) v.scene!.next = `${a.id}/${next}`
  const names = (ids: (Player | undefined)[]) => ids.flatMap(p => p ? [p.name] : [])
  if (s.at === 'telling') {
    v.telling = {
      id: s.id, heard: s.heard, lines: s.lines.map(l => ({ text: l.text, model: l.from === 'model' })),
      title: s.title, cards: s.cards, marks: s.marks, waiting: s.wait?.for,
    }
  } else if (s.at === 'choosing') {
    const p = s.kind === 'spot' ? g.player(s.pid) : undefined
    v.ask = {
      kind: s.kind,
      question: b && 'ask' in b ? g.said(b.ask)[0] : s.kind === 'ask' && Object.keys(s.questions).length === 1 ? Object.values(s.questions)[0]!.ask : 'Everybody, look at your phones.',
      who: p && { id: p.id, name: p.name, role: p.role, way: ROLE_CARDS[p.role].way },
      // An idea is out the moment it's said: it's what the room is laughing at.
      thinking: s.kind === 'spot' ? s.judging?.text : undefined,
      waiting: names(g.waitingFor()),
      whispered: names(g.cast.filter(q => q.note)),
    }
  } else if (s.at === 'helping') {
    v.ask = { kind: 'spot', question: b && 'ask' in b ? g.said(b.ask)[0] : undefined, who: whoOf(g.player(s.pid)), waiting: [], whispered: [] }
    v.helping = { deed: s.deed.say, dice: g.handOf(s), next: e.next, prop: g.player(s.pid)?.props.find(x => x.id === s.prop)?.name, helper: g.player(s.helper ?? s.rope)?.name }
  } else if (s.at === 'rolling') {
    v.rolling = {
      kind: s.kind, round: s.round, landed: s.landed, deed: s.deed?.say,
      rolls: s.rolls.map(r => ({ name: g.player(r.pid)!.name, dice: [...r.dice], job: s.kind === 'all' ? r.job : undefined, stars: r.dice.filter(d => d === 'star').length, settled: r.settled })),
      deciding: s.landed ? names(s.rolls.filter(r => !r.settled).map(r => g.player(r.pid)))[0] : undefined,
    }
  } else if (s.at === 'confessing') {
    const p = g.player(s.pid)!
    // The question is the owner's to open. Their secret itself is never sent here at all.
    v.confessing = { name: p.name, question: s.asked ? g.said(a.secrets[p.role].ask)[0] : undefined }
  } else if (s.at === 'bows') {
    v.bows = {
      ending: a.endings.find(x => x.id === e.ending)?.title ?? 'Nobody Left',
      people: g.cast.map(p => ({ name: p.name, role: p.role, roleName: roleName(p.role), title: e.legends?.[p.id]?.title ?? '', line: e.legends?.[p.id]?.line ?? '', confessed: e.confessed[p.id] })),
    }
  }
  return v
}
const whoOf = (p: Player | undefined) => p && { id: p.id, name: p.name, role: p.role, way: ROLE_CARDS[p.role].way }

export interface PhoneView {
  at: TableView['at']
  turn: number
  paused: boolean
  again?: boolean
  company?: string
  goat?: string
  me: Seat & { way: Way; props: Prop[]; knack: { name: string; line: string; ready: boolean; now: boolean; friends?: { id: string; name: string }[] }; host: boolean }
  friends: Seat[]
  rules: string[]
  tone?: string
  adventure?: string
  goal?: string
  secret?: string
  note?: string
  /** What the narrator has just said, for anybody who missed it. */
  last?: string
  telling?: { id: number; skipped: boolean }
  prompt?: {
    kind: 'spot' | 'vote' | 'all' | 'ask'
    question?: string
    options?: { i: number; say: string; way?: Way; hint?: string; hard?: boolean; dice?: number; extra?: boolean }[]
    own?: boolean
    /** Dice more or fewer, after what just happened. They're counted already. */
    next?: number
    thinking?: boolean
    questions?: { as: string; ask: string; hint: string; writing: Writing }[]
    chosen?: number
    answered?: boolean
    waiting: string[]
  }
  /** The light is on somebody else. */
  lit?: string
  helping?: { mine: boolean; name: string; deed: string; dice: number; next: number; prop?: string; helper?: string; knack: boolean; can: { help: boolean; rope: boolean } }
  rolling?: { mine?: { dice: Face[]; again: boolean; star: boolean; tier?: string }; landed: boolean }
  can: { pass: boolean; hurry: boolean }
  confessing?: { mine: boolean; name: string; asked: boolean; question?: string }
  bows?: { title: string; line: string }
}

export function phoneView(g: Engine, pid: string): PhoneView | undefined {
  const p = g.player(pid)
  if (!p) return
  const e = g.c.evening, s = e?.stage, b = g.beat(), a = e && g.a
  const card = ROLE_CARDS[p.role]
  const up = !p.out && !p.gone
  const host = g.cast.find(q => q.here)?.id === pid
  const knackNow = !!e && p.knack && up && (
    card.knack.when === 'anytime' ? s?.at === 'choosing' || s?.at === 'helping' || s?.at === 'telling'
      : card.knack.when === 'before' ? s?.at === 'helping' && s.pid === pid
        : card.knack.when === 'friend' ? s?.at === 'helping' && s.pid !== pid && !s.helper && !s.rope
          : s?.at === 'rolling' && s.landed && s.rolls.some(r => r.pid === pid && !r.settled && r.dice.some(d => d !== 'star')))
  const v: PhoneView = {
    at: s?.at ?? 'foyer', turn: e?.turn ?? 0, paused: !!e?.paused, again: e?.again,
    company: g.c.named ? String(g.c.vars.company) : undefined,
    goat: g.c.vars.goat ? String(g.c.vars.goat) : undefined,
    me: {
      ...seat(g, p), way: card.way, host, props: p.props.map(x => ({ ...x })),
      knack: {
        name: card.knack.name, line: card.knack.line, ready: p.knack, now: knackNow,
        friends: p.role === 'wardrobe' ? g.cast.filter(q => !q.gone && q.hearts < 4).map(q => ({ id: q.id, name: q.name })) : undefined,
      },
    },
    friends: g.cast.filter(q => q !== p).map(q => seat(g, q)),
    rules: ruleCard(e?.tone ?? 'family'),
    tone: e && TONES[e.tone].name,
    adventure: a?.title,
    goal: e && e.act >= 0 ? a!.acts[e.act]!.goal : undefined,
    secret: a && g.c.named && e.act >= 0 ? g.said(a.secrets[p.role].say)[0] : undefined,
    note: p.note,
    can: { pass: false, hurry: false },
  }
  if (!e || !s) return v
  v.can = { pass: (g.canPass() && !(s.at === 'confessing' && s.pid === pid)) || ((s.at === 'choosing' && s.kind === 'spot' && !s.judging && s.pid === pid) && g.pool([pid]).some(q => q.here)), hurry: g.canHurry() }
  if (s.at === 'telling') {
    v.last = s.lines.slice(0, s.heard + 1).map(l => l.text).slice(-3).join(' ')
    v.telling = { id: s.id, skipped: s.skips.includes(pid) }
  } else if (s.at === 'choosing') {
    const mine = s.kind !== 'spot' || s.pid === pid
    const waiting = g.waitingFor().map(q => q.name)
    const question = b && 'ask' in b ? g.said(b.ask)[0] : undefined
    if (s.kind === 'spot') {
      if (!mine) v.lit = g.player(s.pid)?.name
      v.prompt = mine
        ? { kind: 'spot', question, options: s.options.map(o => ({ ...o })), own: b?.kind === 'spot' && !!b.own, next: e.next, thinking: !!s.judging, waiting }
        : { kind: 'spot', question, waiting }
    } else if (s.kind === 'vote') {
      v.prompt = { kind: 'vote', question, options: s.options.map(o => ({ i: o.i, say: o.say, hint: o.hint })), chosen: s.votes[pid], waiting }
    } else if (s.kind === 'all') {
      v.prompt = { kind: 'all', question, next: e.next, options: !p.out && b?.kind === 'all' ? b.jobs.map((j, i) => ({ i, say: g.said(j.say)[0]!, way: j.way, dice: g.jobDice(p, j.way) })) : undefined, chosen: s.picks[pid]?.job, waiting }
    } else {
      const asks = (s.to[pid] ?? []).map(k => ({ as: k, ...s.questions[k]! }))
      v.prompt = { kind: 'ask', question: asks[0]?.ask, questions: asks, answered: asks.every(q => s.answers[pid]?.[q.as]), waiting }
    }
  } else if (s.at === 'helping') {
    const mine = s.pid === pid
    if (!mine) v.lit = g.player(s.pid)?.name
    v.helping = {
      mine, name: g.player(s.pid)!.name, deed: s.deed.say, dice: g.handOf(s), next: e.next, prop: s.prop, helper: g.player(s.helper ?? s.rope)?.name, knack: s.knack,
      can: { help: !mine && !s.helper && !s.rope && !p.out && (p.gone || p.encores > 0), rope: !mine && p.role === 'stagehand' && knackNow },
    }
  } else if (s.at === 'rolling') {
    const r = s.rolls.find(x => x.pid === pid)
    const open = !!r && s.landed && !r.settled
    v.rolling = { landed: s.landed, mine: r && { dice: s.landed ? [...r.dice] : [], again: open && p.encores > 0 && r.dice.includes('blank'), star: open && p.role === 'conjuror' && p.knack && r.dice.some(d => d !== 'star') } }
  } else if (s.at === 'confessing') {
    const mine = s.pid === pid
    v.confessing = { mine, name: g.player(s.pid)!.name, asked: s.asked, question: mine ? g.said(a!.secrets[p.role].ask)[0] : undefined }
  } else if (s.at === 'bows') {
    v.bows = e.legends?.[pid]
  }
  return v
}

export const shelfView = (shelf: Record<string, Adventure>, g?: Engine): Shelf[] =>
  Object.values(shelf).map(a => ({ id: a.id, title: a.title, tagline: a.tagline, about: a.about, played: !!g?.c.done.some(d => d.adventure === a.id) }))
