// The game itself. It takes what people tap, what the clock says and what the storyteller sends
// back, and moves one company through one evening. It does no I/O: what it needs from outside goes
// into `jobs`, and what it holds is plain JSON, saved after every change.
import { prologue } from '../adventures/prologue'
import { holds, type Known } from './cond'
import { legends } from './legends'
import {
  diceFor, ENCORES, HEARTS, ROLE_CARDS, ROLES, rollBlanksAgain, seeded, stars, throwDice, tierOf, tierOfAll, TONES,
} from './rules'
import type { Card, Company, Deed, Evening, Job, Judged, Line, Mark, Next, Option, Player, Stage, Told } from './state'
import { asThing, clean, lines, naming, paragraphs, tidyAnswer, type Vars } from './text'
import type { Adventure, Beat, Choice, Do, Outcome, Person, Role, Say, SpotBeat, Tier, Tone, Way } from './types'

/** How long things take, in milliseconds. Tests make them short. */
export const PACE = {
  land: 3400, settle: 1500, window: 9000, line: 1300, word: 400, patience: 9000,
  helping: 90_000, stragglers: 30_000, away: 25_000, slow: 60_000, evening: 88, late: 104,
}
const MINUTES: Record<Beat['kind'], number> = { spot: 3.2, vote: 2.4, all: 3.2, ask: 2, tell: 1 }

export type Action =
  | { do: 'choose' | 'vote'; i: number; turn: number }
  | { do: 'idea'; text: string; turn: number }
  | { do: 'job'; job: number; prop?: string; turn: number }
  | { do: 'answer'; answers: Record<string, string>; turn: number }
  | { do: 'prop'; prop?: string; turn: number }
  | { do: 'knack'; friend?: string }
  | { do: 'help' | 'rope' | 'roll' | 'again' | 'stand' | 'star' | 'pass' | 'without'; turn: number }
  | { do: 'wake'; friend: string }
  | { do: 'confess'; tell: boolean }
  | { do: 'skip'; telling: number }
  | { do: 'said' | 'pause' | 'resume' | 'goodnight' | 'leave' }

const noStats = () => ({ rolls: 0, stars: 0, goats: 0, flops: 0, hurt: 0, helped: 0, ideas: 0, props: 0, roses: 0, tomatoes: 0, out: 0 })

export function newCompany(id: string, now: number): Company {
  return { v: 1, id, vars: {}, named: false, players: [], done: [], made: now, at: now }
}

export class Engine {
  jobs: Job[] = []
  constructor(public c: Company, private readonly shelf: Record<string, Adventure>, private readonly now: () => number = Date.now) {}

  // ---------------------------------------------------------------- what's true now

  get e(): Evening { if (!this.c.evening) throw new Error('no evening'); return this.c.evening }
  get a(): Adventure { return this.shelf[this.e.adventure]! }
  get stage(): Stage | undefined { return this.c.evening?.stage }
  player(id: string | undefined): Player | undefined { return this.c.players.find(p => p.id === id) }
  /** In the company tonight. */
  get cast(): Player[] { return this.c.players.filter(p => !p.left) }
  /** Can still be hurt. */
  get standing(): Player[] { return this.cast.filter(p => !p.out && !p.gone) }
  beat(): Beat | undefined { const e = this.c.evening; return !e || e.act < 0 ? undefined : this.a.acts[e.act]?.beats[e.beat] }

  known(): Known {
    const past = new Set(this.c.done.flatMap(d => d.keep.map(k => `past.${k}`)))
    const flags = new Set(this.c.evening?.flags ?? [])
    const parts = new Set(this.cast.map(p => `cast.${p.role}`))
    return { has: f => flags.has(f) || past.has(f) || parts.has(f), clock: this.c.evening?.clock ?? 0, players: this.cast.length }
  }
  vars(): Vars {
    return { ...this.c.vars, ...this.e.vars, who: this.player(this.e.light)?.name ?? 'somebody' }
  }
  said(say: Say | undefined): string[] { return paragraphs(say, this.known(), this.vars()) }

  private rolling<T>(f: (random: () => number) => T): T {
    const dice = seeded(this.e.seed, this.e.thrown)
    const got = f(dice.random)
    this.e.thrown = dice.at()
    return got
  }
  private set(stage: Stage) { this.e.stage = stage; this.e.since = this.now(); this.e.turn++ }

  // ---------------------------------------------------------------- the company

  join(name: string, role: Role, token: string): Player {
    if (this.c.players.some(p => p.role === role && !p.left)) throw new Error('taken')
    const least = Math.min(...this.cast.map(p => p.moments), Infinity)
    const p: Player = {
      id: `p${this.c.players.length + 1}`, token, name: this.unique(clean(name, 14) || 'Somebody'), role,
      hearts: HEARTS, encores: 1, knack: true, props: [], out: false, gone: false, here: true, left: false,
      moments: Number.isFinite(least) ? least : 0, lit: 0, whispered: 0, stats: noStats(), legends: [],
    }
    this.dress(p)
    this.c.players.push(p)
    if (this.c.evening) this.mention(`${p.name} climbs in over the back of the wagon, late, with ${ROLE_CARDS[role].prop.name}. Nobody asks.`)
    return p
  }
  private unique(name: string): string {
    const taken = new Set(this.c.players.map(p => p.name.toLowerCase()))
    if (!taken.has(name.toLowerCase())) return name
    for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`.toLowerCase())) return `${name} ${n}`
  }
  private mention(line: string) { this.e.arrivals.push(line) }
  private dress(p: Player) {
    const { prop } = ROLE_CARDS[p.role]
    Object.assign(p, { hearts: HEARTS, encores: 1, knack: true, out: false, gone: false, moments: 0, lit: 0, whispered: 0, note: undefined, stats: noStats() })
    p.props = [{ id: 'prop', name: prop.name, line: prop.line, used: false }]
  }
  /** Before an evening starts, a player may change their mind. */
  recast(p: Player, name: string, role: Role) {
    if (this.c.evening) throw new Error('too late')
    if (this.c.players.some(q => q !== p && q.role === role && !q.left)) throw new Error('taken')
    p.role = role
    const wanted = clean(name, 14)
    if (wanted && wanted !== p.name) { p.name = ''; p.name = this.unique(wanted) }
    this.dress(p)
  }
  presence(pid: string, here: boolean) {
    const p = this.player(pid)
    if (!p || p.here === here) return
    p.here = here
    p.away = here ? undefined : this.now()
    if (here) p.left = false
    if (!here && this.c.evening) this.e.since = Math.max(this.e.since, this.now() - PACE.slow)
  }
  /** Their phone has been dark for longer than a lock and an unlock. */
  private dark(p: Player) { return !p.here && this.now() - (p.away ?? 0) > PACE.away }
  leave(pid: string) {
    const p = this.player(pid)
    if (!p || p.left) return
    p.left = true
    p.here = false
    p.away = this.now()
    const s = this.stage
    if (!s || !this.c.evening) return
    this.mention(`${p.name} has stepped out for some air. The part will keep.`)
    if (!this.cast.length) return
    this.rouse()
    if (((s.at === 'choosing' && s.kind === 'spot') || s.at === 'helping') && s.pid === pid) this.passLight()
    if (s.at === 'confessing' && s.pid === pid) this.nextConfession()
    this.count()
  }
  back(pid: string) {
    const p = this.player(pid)
    if (!p) return
    if (p.left && this.c.evening) {
      if (!this.cast.length) this.e.since = this.now()
      // Somebody else has their part by now. There's nearly always another.
      if (this.cast.some(q => q.role === p.role)) {
        const free = ROLES.find(r => !this.cast.some(q => q.role === r))
        if (!free) return
        p.role = free
        p.knack = true
        p.props = [{ id: 'prop', ...ROLE_CARDS[free].prop, used: false }, ...p.props.filter(x => x.id !== 'prop')]
        this.mention(`${p.name} is here after all, and somebody else has the part. So ${p.name} is ${ROLE_CARDS[free].name} now, and always was.`)
      } else this.mention(`${p.name} is back, and has missed nothing that can’t be made up.`)
    }
    p.left = false
    p.here = true
    p.away = undefined
  }

  // ---------------------------------------------------------------- the evening

  begin(adventure: string, tone: Tone, seed: number) {
    if (!Object.hasOwn(this.shelf, adventure) || !Object.hasOwn(TONES, tone) || !this.cast.length) throw new Error('not yet')
    // Whoever isn't here tonight can still walk in later.
    for (const p of this.c.players) { this.dress(p); if (!p.here && this.cast.some(q => q.here)) p.left = true }
    this.jobs = []
    this.c.evening = {
      adventure, tone, seed, thrown: 0, stage: { at: 'foyer' }, since: this.now(), act: -1, beat: 0, done: false,
      flags: [], vars: {}, clock: 0, next: 0, mischief: [], told: [], minutes: 0, at: this.now(), paused: false,
      began: this.now(), confessed: {}, tellings: 0, turn: 1, talks: 0, arrivals: [], attempts: [],
    }
    this.first()
  }
  private first() {
    if (this.c.named) return this.opening()
    this.e.beat = 0
    this.tell(this.said(prologue.text), { go: 'prologue' }, { title: { over: 'Before anything else', title: prologue.title } })
  }

  /** The story may have been edited since this was saved. Go by the scene's name, and if there's no such
   *  scene any more, by the act. True if it isn't where it was. */
  moved(): boolean {
    const e = this.c.evening
    if (!e || e.ending || e.act < 0) return false
    const acts = this.a.acts, id = e.scene
    e.act = Math.min(e.act, acts.length - 1)
    if (id === undefined || this.beat()?.id === id) return e.beat >= acts[e.act]!.beats.length
    const at = acts.findIndex(x => x.beats.some(b => b.id === id))
    if (at >= 0) Object.assign(e, { act: at, beat: acts[at]!.beats.findIndex(b => b.id === id) })
    else Object.assign(e, { beat: -1, done: false, scene: undefined })
    return true
  }

  /** Another day: wait until whoever's here tonight says so, tell them where they were, then go on. */
  previously() {
    const e = this.e
    e.paused = false
    e.extra = undefined
    this.jobs = []
    if (e.ending) return
    e.paused = e.again = true
    if (e.act < 0) return this.first()
    // A roll that nobody saw the end of never happened: whatever it cost comes back.
    if (e.stage.at === 'rolling') {
      const { rolls, helper, rope, kind } = e.stage
      for (const r of rolls) { const p = this.player(r.pid)!; for (const x of p.props) if (x.name === r.prop) x.used = false; if (kind === 'spot') p.moments-- }
      this.refund(helper, rope)
    } else if (e.stage.at === 'helping') this.refund(e.stage.helper, e.stage.rope)
    // An idea that was rolled for and never told: what it did stands, as written.
    if (e.pending) { this.apply(e.pending.own.do, this.player(e.pending.pid)); e.pending = undefined }
    const recent = e.told.filter(f => this.a.facts[f]).slice(-3).flatMap(f => this.said(this.a.facts[f]))
    const act = this.a.acts[e.act]!
    this.tell(
      ['Previously.', ...this.said(act.before).filter(p => p !== 'Previously.'), ...recent],
      e.done || !this.beat() ? { go: 'next' } : { go: 'beat' },
      { title: { over: 'Previously', title: this.a.title, under: `Act ${['One', 'Two', 'Three'][e.act]}: ${act.title}` } },
    )
  }

  private opening() {
    const last = this.c.done[this.c.done.length - 1]
    const ending = last && this.shelf[last.adventure]?.endings.find(x => x.id === last.ending)
    this.e.act = -1
    this.e.beat = 9
    this.tell(
      [...(ending ? ['Previously.', ...this.said(ending.after)] : []), ...this.said(this.a.opening)],
      { go: 'opening' },
      { title: { over: 'Tonight', title: this.a.title, under: this.a.tagline } },
    )
  }

  /** Whoever is named in what's read out has come into the story. */
  private meet(text: string[]) {
    const e = this.e, all = text.join(' ')
    for (const [k, p] of Object.entries(this.a.people)) if (!e.met?.includes(k) && naming(p).test(all)) e.met = [...(e.met ?? []), k]
  }
  /** The people in the story whom the table hasn't met yet. */
  strangers(): Person[] { return Object.entries(this.a.people).flatMap(([k, p]) => this.e.met?.includes(k) ? [] : [p]) }

  private tell(text: string[], next: Next, more: Partial<Extract<Stage, { at: 'telling' }>> = {}) {
    const first = this.e.arrivals.splice(0)
    this.meet(text)
    this.e.tellings++
    this.set({
      at: 'telling', id: this.e.tellings, heard: 0, next, skips: [], ...more,
      lines: [...first, ...text].flatMap(p => lines(p)).map(t => ({ text: t })),
    })
    if (!this.telling()?.lines.length && !this.telling()?.wait) this.proceed()
  }
  private telling() { const s = this.stage; return s?.at === 'telling' ? s : undefined }

  /** The TV has finished line n (counted from 1). */
  heard(telling: number, n: number) {
    const s = this.telling()
    if (!s || s.id !== telling || n <= s.heard || this.e.paused || !this.cast.length) return
    s.heard = Math.min(n, s.lines.length)
    this.e.since = this.now()
    if (s.heard >= s.lines.length && !s.wait) this.proceed()
  }

  private proceed() {
    const s = this.telling()
    if (!s) return
    const { go } = s.next
    if (go === 'open') return this.open()
    if (go === 'prompt') return this.prompt()
    if (go === 'beat') return this.enter()
    if (go === 'next') return this.goNext()
    if (go === 'confess') return this.nextConfession()
    if (go === 'bows') return this.bow()
    if (go === 'prologue') return this.prologueStep()
    this.e.act = 0
    this.e.beat = -1
    this.act()
  }

  private prologueStep() {
    const e = this.e
    const step = ++e.beat
    const who = this.cast
    if (step === 1) {
      const { as, ask, hint, writing } = prologue.first
      return this.set({ at: 'choosing', kind: 'ask', questions: { [as]: { ask, hint, writing } }, to: Object.fromEntries(who.map(p => [p.id, [as]])), answers: {} })
    }
    if (step === 2) {
      const order = ['review', 'company', 'play', 'trunk'].map(k => prologue.then.find(q => q.as === k)!)
      const to: Record<string, string[]> = Object.fromEntries(who.map(p => [p.id, []]))
      for (let i = 0; i < Math.max(order.length, who.length); i++) to[who[i % who.length]!.id]!.push(order[i % order.length]!.as)
      return this.set({ at: 'choosing', kind: 'ask', questions: Object.fromEntries(order.map(q => [q.as, { ask: q.ask, hint: q.hint, writing: q.writing }])), to, answers: {} })
    }
    this.c.named = true
    this.opening()
  }

  private act() {
    const act = this.a.acts[this.e.act]!
    this.e.told = []
    const n = ['One', 'Two', 'Three'][this.e.act]
    this.tell([`Act ${n}. ${act.title}${/[!?…]$/.test(act.title) ? '' : '.'}`], { go: 'next' }, { title: { over: `Act ${n}`, title: act.title, under: act.goal } })
  }

  /** The next beat that belongs to this table, at this hour. */
  private ahead(from: number): number {
    const e = this.e
    const beats = this.a.acts[e.act]!.beats
    const known = this.known()
    const cost = (b: Beat) => MINUTES[b.kind]
    const rest = (i: number) => [...beats.slice(i), ...this.a.acts.slice(e.act + 1).flatMap(x => x.beats)].filter(b => !b.optional).reduce((n, b) => n + cost(b), 0)
    for (let i = from; i < beats.length; i++) {
      const b = beats[i]!
      if (!holds(b.if, known)) continue
      if (b.key) return i
      if (b.optional && e.minutes + cost(b) + rest(i) > PACE.evening) continue
      if (!b.optional && e.minutes + rest(i) > PACE.late) continue
      return i
    }
    return beats.length
  }

  private goNext() {
    const e = this.e
    if (this.rouse()) return
    if (this.isFull()) return this.runOut()
    const next = this.ahead(e.beat + 1)
    if (next < this.a.acts[e.act]!.beats.length) { e.beat = next; return this.enter() }
    if (e.act + 1 >= this.a.acts.length) return this.end()
    this.apply(this.a.acts[e.act]!.end, undefined)
    if (this.isFull()) return this.runOut()
    for (const p of this.c.players) {
      if (p.gone) continue
      p.hearts = p.out ? 2 : Math.min(HEARTS, p.hearts + 1)
      p.out = false
      p.knack = true
    }
    for (const p of this.c.players) for (const x of p.props) x.used = false
    e.act++
    e.beat = -1
    this.act()
  }
  private isFull() { return this.e.clock >= this.a.clock.size && !this.e.flags.includes('full') }
  private runOut() {
    const { say, do: effects, to } = this.a.clock.full
    this.e.flags.push('full')
    this.apply(effects, undefined)
    if (to === 'end') { const text = this.said(say); return this.end(undefined, text) }
    this.a.acts.forEach((x, i) => x.beats.forEach((b, j) => { if (b.id === to) { this.e.act = i; this.e.beat = j } }))
    this.e.done = false
    this.tell(this.said(say), { go: 'beat' })
  }

  // ---------------------------------------------------------------- a beat

  private enter() {
    if (this.rouse()) return
    const b = this.beat()!
    this.e.done = false
    this.e.talks = 0
    this.e.passed = []
    this.e.attempts = []
    if (b.kind === 'spot') this.lightOn(this.choose(b)!)
    this.tell(this.said(b.text), { go: 'open' })
  }
  private lightOn(p: Player) { this.e.light = p.id }

  /** Somebody has to be able to act. On a family evening, whoever is out cold comes round when there's
   *  nobody else in the room. On the others the show ends with its last player. True if it just has. */
  private rouse(): boolean {
    const e = this.e
    const here = this.cast.filter(p => p.here), room = here.length ? here : this.cast
    if (e.ending || !room.length || room.some(p => !p.out && !p.gone)) return false
    if (TONES[e.tone].gone) {
      // Somebody living who has only stepped out tonight may be back. Until then the ghosts can manage.
      if (this.c.players.some(p => !p.out && !p.gone && (!p.left || (p.away ?? 0) > (e.began ?? 0)))) return false
      this.end('everybody')
      return true
    }
    for (const p of room) { p.out = false; p.hearts = 1 }
    e.clock = Math.min(this.a.clock.size, e.clock + 1)
    this.mention('For a while there’s nobody left standing. Then somebody makes tea. It’s surprising what it does.')
    return false
  }

  /** Who the light can find: whoever is up and in the room, or a ghost if nobody is, or whoever is up. */
  pool(not: string[] = []): Player[] {
    const all = this.cast.filter(p => !p.out && !not.includes(p.id)), up = all.filter(p => !p.gone)
    return [up.filter(p => p.here), all.filter(p => p.here), up, all].find(l => l.length) ?? []
  }

  /** Whose moment it is: whoever fits, as long as nobody gets more than one ahead. */
  private choose(b: SpotBeat, not: string[] = []): Player | undefined {
    const all = this.pool(not)
    const named = b.light && all.find(p => p.id === this.e.vars[`${b.light}#`])
    if (named) return named
    const fits = (p: Player) => p.role === b.light || ROLE_CARDS[p.role].way === b.light
    return [...all].sort((x, y) => (x.moments - (fits(x) ? 0.75 : 0)) - (y.moments - (fits(y) ? 0.75 : 0)) || x.lit - y.lit)[0]
  }

  private open() {
    const b = this.beat()!
    this.whispers(b)
    this.apply(b.tells?.map(f => `flag ${f}`), undefined)
    if (b.kind === 'tell') { this.e.done = true; this.apply(b.do, undefined); return this.goNext() }
    this.prompt()
  }

  private prompt() {
    const e = this.e
    const b = this.beat()!
    const options = (choices: Choice[], p?: Player): Option[] => choices.flatMap((c, i) => holds(c.if, this.known())
      ? [{ i, say: this.said(c.say)[0]!, way: c.way, hint: c.hint, hard: c.hard, ...(c.sure ? {} : { dice: this.dice(p, c.way!, !!c.hard) }) }] : [])
    if (b.kind === 'spot') {
      const p = this.player(e.light)!
      const list = options(b.choices, p)
      if (e.extra?.beat === b.id && b.own) list.push({ i: -1, say: e.extra.say, way: e.extra.way, dice: this.dice(p, e.extra.way, false), extra: true })
      return this.set({ at: 'choosing', kind: 'spot', pid: p.id, options: list })
    }
    if (b.kind === 'vote') {
      if (b.people) {
        const names = [...this.cast.map(p => p.id), ...(b.people.goat ? ['goat'] : [])]
        return this.set({ at: 'choosing', kind: 'vote', people: names, votes: {}, options: names.map((id, i) => ({ i, say: this.player(id)?.name ?? `${this.vars().goat || 'The goat'}, the goat` })) })
      }
      return this.set({ at: 'choosing', kind: 'vote', options: options(b.choices!), votes: {} })
    }
    if (b.kind === 'all') return this.set({ at: 'choosing', kind: 'all', picks: {} })
    if (b.kind === 'ask') return this.set({ at: 'choosing', kind: 'ask', questions: { [b.as]: { ask: b.ask, hint: b.hint, writing: b.writing } }, to: Object.fromEntries(this.cast.map(p => [p.id, [b.as]])), answers: {} })
  }
  private dice(p: Player | undefined, way: Way, hard: boolean) {
    return diceFor({ good: !!p && ROLE_CARDS[p.role].way === way, prop: false, help: false, hard, next: this.e.next })
  }

  private whispers(b: Beat) {
    const e = this.e
    if (!e.hold) for (const p of this.c.players) p.note = undefined
    const known = this.known()
    const told = new Set<Player>()
    const give = (p: Player | undefined, say: string) => { if (p) { const text = this.said(say)[0]!; p.note = p.note ? `${p.note} ${text}` : text; p.whispered++; told.add(p) } }
    const fewest = (pool: Player[]) => pool.filter(p => !told.has(p)).sort((x, y) => x.whispered - y.whispered)[0]
    if (b.whisperEach) this.cast.forEach((p, i) => give(p, b.whisperEach![i % b.whisperEach!.length]!))
    const list = [...(b.whispers ?? [])].filter(w => holds(w.if, known))
    // Whoever it's meant for first, so that "anyone" gets what's left.
    const rank = (to: string) => to === 'light' ? 0 : ROLES.includes(to as Role) ? 1 : to === 'anyone' ? 3 : 2
    for (const w of list.sort((x, y) => rank(x.to) - rank(y.to))) {
      const meant = w.to === 'light' ? this.cast.filter(p => b.kind === 'spot' && p.id === this.e.light)
        : this.cast.filter(p => p.role === w.to || ROLE_CARDS[p.role].way === w.to)
      if (!meant.length && ROLES.includes(w.to as Role)) {
        // Nobody plays it, so one of you did whatever this part remembers doing, and it's always the same one.
        const who = this.cast.find(p => p.id === e.standins?.[w.to]) ?? fewest(this.cast) ?? this.cast[0]
        if (who) e.standins = { ...e.standins, [w.to]: who.id }
        give(who, w.say)
      } else give(fewest(meant) ?? (w.to === 'light' && b.kind === 'spot' ? undefined : fewest(this.cast)), w.say)
    }
    e.hold = b.kind === 'tell' && (!!told.size || e.hold)
  }

  // ---------------------------------------------------------------- what people tap

  /** Returns what to tell the phone when it can't be done: never an error, just what happened. */
  tap(pid: string, a: Action): string | void {
    const p = this.player(pid)
    const e = this.c.evening
    if (!p) return 'You’re not in the company yet.'
    if (a.do === 'leave') return void this.leave(pid)
    if (!e) return 'It hasn’t started yet.'
    if (a.do === 'pause') { e.paused = true; return }
    if (a.do === 'resume') return this.resume()
    if (e.paused) return 'We’ve stopped for a bit. Tap Carry on.'
    const s = e.stage
    if ('turn' in a && a.turn !== e.turn) return 'Somebody got there first.'
    switch (a.do) {
      case 'skip': {
        if (s.at !== 'telling' || s.id !== a.telling || s.skips.includes(pid)) return
        s.skips.push(pid)
        if (s.skips.length >= Math.min(2, this.cast.filter(q => q.here).length)) this.heard(s.id, s.lines.length)
        return
      }
      case 'choose': {
        if (s.at !== 'choosing' || s.kind !== 'spot' || s.judging) return 'Too late for that.'
        if (s.pid !== pid) return `It’s ${this.player(s.pid)?.name}’s moment.`
        const o = s.options.find(x => x.i === a.i)
        if (!o) return
        const b = this.beat() as SpotBeat
        const c = o.extra ? undefined : b.choices[o.i]!
        if (c?.sure) { this.took(p); return this.resolve(p, c.sure) }
        return this.ready(p, { option: o.i, say: o.say, way: o.way!, hard: !!o.hard, extra: o.extra })
      }
      case 'idea': {
        if (s.at !== 'choosing' || s.kind !== 'spot' || s.judging) return 'Too late for that.'
        if (s.pid !== pid) return `It’s ${this.player(s.pid)?.name}’s moment.`
        const text = clean(a.text, 160)
        if (!text || !(this.beat() as SpotBeat).own) return 'Not this time. Pick one.'
        s.judging = { job: this.job({ kind: 'judge', pid, idea: text }), text }
        p.stats.ideas++
        e.ideas = [...(e.ideas ?? []), text].slice(-20)
        e.turn++
        return
      }
      case 'vote': {
        if (s.at !== 'choosing' || s.kind !== 'vote' || !s.options.some(o => o.i === a.i)) return 'The vote is in.'
        s.votes[pid] = a.i
        return void this.count()
      }
      case 'job': {
        const b = this.beat()
        if (s.at !== 'choosing' || s.kind !== 'all' || b?.kind !== 'all' || !b.jobs[a.job]) return 'Too late for that.'
        if (p.out) return 'You can’t, not in your state.'
        s.picks[pid] = { job: a.job, prop: p.props.find(x => x.id === a.prop && !x.used)?.id }
        return void this.count()
      }
      case 'answer': {
        if (s.at !== 'choosing' || s.kind !== 'ask') return 'They’ve been read out.'
        const mine = s.to[pid] ?? []
        const said = mine.flatMap(k => { const t = tidyAnswer(String(a.answers[k] ?? '')); return t ? [[k, s.questions[k]?.writing === 'thing' ? asThing(t) : t]] : [] })
        s.answers[pid] = { ...s.answers[pid], ...Object.fromEntries(said) }
        this.count()
        return said.length < mine.filter(k => a.answers[k] !== undefined).length ? 'Put it in words. Any will do.' : undefined
      }
      case 'prop': {
        if (s.at !== 'helping' || s.pid !== pid) return
        s.prop = p.props.find(x => x.id === a.prop && !x.used)?.id
        return
      }
      case 'help': {
        if (s.at !== 'helping' || s.pid === pid) return 'Too late. They’ve rolled.'
        if (s.helper || s.rope) return `${this.player(s.helper ?? s.rope)?.name} got there first.`
        if (p.out) return 'You’re out cold.'
        if (!p.gone && p.encores < 1) return 'You’ve no encores left.'
        if (!p.gone) p.encores--
        p.stats.helped++
        s.helper = pid
        return
      }
      case 'rope': {
        if (s.at !== 'helping' || s.pid === pid || p.role !== 'stagehand' || !p.knack || p.out || p.gone) return
        if (s.helper || s.rope) return `${this.player(s.helper ?? s.rope)?.name} got there first.`
        p.knack = false
        p.stats.helped++
        s.rope = pid
        return
      }
      case 'knack': return this.useKnack(p, a.friend)
      case 'wake': {
        const f = this.player(a.friend)
        if (!f?.out || p.encores < 1 || p.out || p.gone) return
        p.encores--
        p.stats.helped++
        f.out = false
        f.hearts = 1
        return
      }
      case 'roll': if (s.at === 'helping' && s.pid === pid) this.roll(); return
      case 'again': {
        const r = s.at === 'rolling' && s.landed ? s.rolls.find(x => x.pid === pid && !x.settled) : undefined
        if (!r || p.encores < 1 || !r.dice.includes('blank')) return
        p.encores--
        r.dice = this.rolling(random => rollBlanksAgain(r.dice, random))
        r.again++
        return this.landAgain()
      }
      case 'star': {
        const r = s.at === 'rolling' && s.landed ? s.rolls.find(x => x.pid === pid && !x.settled) : undefined
        if (!r || p.role !== 'conjuror' || !p.knack) return
        const i = Math.max(r.dice.indexOf('goat'), r.dice.indexOf('blank'))
        if (i < 0) return
        p.knack = false
        r.dice[i] = 'star'
        if (!this.canAct(p, r)) r.settled = true
        return this.settleIfDone()
      }
      case 'stand': {
        const r = s.at === 'rolling' && s.landed ? s.rolls.find(x => x.pid === pid) : undefined
        if (r) { r.settled = true; this.settleIfDone() }
        return
      }
      case 'pass': {
        if (s.at === 'confessing') {
          // Whoever it was about has gone, or has told them and forgotten to say so.
          if (s.pid !== pid && this.canPass()) { e.confessed[s.pid] = s.asked ? 'told' : 'kept'; this.nextConfession() }
          return
        }
        if (!((s.at === 'choosing' && s.kind === 'spot') || s.at === 'helping')) return
        if (s.pid !== pid && !this.canPass()) return
        return void this.passLight()
      }
      case 'without': if (this.canHurry()) this.close(); return
      case 'confess': {
        if (s.at !== 'confessing' || s.pid !== pid) return
        if (!a.tell) { e.confessed[pid] = 'kept'; return void this.nextConfession() }
        s.asked = true
        e.since = this.now()
        return
      }
      case 'said': if (s.at === 'confessing' && s.asked && s.pid === pid) { e.confessed[pid] = 'told'; this.nextConfession() } return
      case 'goodnight': if (s.at === 'bows') this.goodnight(); return
    }
  }

  private resume() {
    const e = this.e
    e.paused = false
    e.since = this.now()
    if (!e.again) return
    // Whoever didn't come tonight isn't waited for, and can still walk in.
    e.again = undefined
    if (this.cast.some(p => p.here)) for (const p of this.cast) if (!p.here) p.left = true
    this.rouse()
  }

  /** Others may move the light on when its owner has gone quiet. */
  canPass(): boolean {
    const s = this.stage, wait = this.now() - this.e.since
    if (s?.at === 'confessing') return wait > PACE.slow || (!this.player(s.pid)?.here && wait > PACE.away / 2)
    if (!s || !((s.at === 'choosing' && s.kind === 'spot' && !s.judging) || s.at === 'helping') || !this.pool([s.pid]).some(p => p.here)) return false
    return wait > PACE.slow || (!this.player(s.pid)?.here && wait > PACE.away / 2)
  }
  private passLight() {
    const b = this.beat()
    const s = this.stage
    if (b?.kind !== 'spot' || !s || !('pid' in s)) return
    // Everybody gets asked before anybody is asked twice.
    const e = this.e
    e.passed = [...(e.passed ?? []), s.pid]
    if (!this.pool(e.passed).some(p => p.here)) e.passed = [s.pid]
    const p = this.choose({ ...b, light: 'least' }, e.passed)
    if (!p || p.id === s.pid) return
    if (s.at === 'helping') this.refund(s.helper, s.rope)
    if (b.light && e.vars[`${b.light}#`]) { e.vars[b.light] = p.name; e.vars[`${b.light}#`] = p.id }
    this.lightOn(p)
    this.prompt()
  }
  /** What a friend put into a roll that never came. */
  private refund(helper?: string, rope?: string) {
    const h = this.player(helper), r = this.player(rope)
    if (h) { h.stats.helped--; if (!h.gone) h.encores = Math.min(ENCORES, h.encores + 1) }
    if (r) { r.stats.helped--; r.knack = true }
  }

  private useKnack(p: Player, friend?: string): string | void {
    if (!p.knack || p.out || p.gone) return
    const s = this.stage!
    if (p.role === 'musician') { for (const q of this.cast) if (q !== p) q.encores = Math.min(ENCORES, q.encores + 1); p.knack = false; return }
    if (p.role === 'wardrobe') {
      const f = this.player(friend) ?? p
      if (f.gone || f.left || f.hearts >= HEARTS) return 'They’re already as mended as they get.'
      f.hearts = Math.min(HEARTS, Math.max(0, f.hearts) + 2)
      f.out = false
      p.knack = false
      return
    }
    if ((p.role === 'lead' || p.role === 'understudy') && s.at === 'helping' && s.pid === p.id) s.knack = !s.knack
  }

  /** Who hasn't answered yet, for votes, jobs and questions. */
  waitingFor(): Player[] {
    const s = this.stage
    if (s?.at !== 'choosing' || s.kind === 'spot') return []
    return this.asked().filter(p => s.kind === 'vote' ? !(p.id in s.votes) : s.kind === 'all' ? !s.picks[p.id] : (s.to[p.id] ?? []).some(k => !s.answers[p.id]?.[k]))
  }
  /** Everybody votes and answers. A job needs somebody who's awake; being dead is no excuse. */
  private asked(): Player[] {
    const s = this.stage
    return s?.at === 'choosing' && s.kind === 'all' ? this.cast.filter(p => !p.out) : this.cast
  }
  /** It's settled once everybody has answered, or whoever hasn't has been gone for a while. */
  private count() {
    const s = this.stage
    if (s?.at !== 'choosing' || s.kind === 'spot') return
    const waiting = this.waitingFor()
    if (waiting.length < this.asked().length && waiting.every(p => this.dark(p))) this.close()
  }
  /** Others may go on without whoever is still thinking: after a while if it's a few, later if it's most. */
  canHurry(): boolean {
    const s = this.stage
    if (s?.at !== 'choosing' || s.kind === 'spot') return false
    const waiting = this.waitingFor().length, need = this.asked().length, wait = this.now() - this.e.since
    return waiting > 0 && waiting < need && wait > PACE.stragglers * (waiting * 2 <= need + 1 ? 1 : 2)
  }
  private close() {
    const s = this.stage
    if (s?.at !== 'choosing') return
    if (s.kind === 'vote') return this.closeVote(s)
    if (s.kind === 'all') return this.rollAll(s)
    if (s.kind === 'ask') return this.closeAsk(s)
  }

  private closeVote(s: Extract<Stage, { kind: 'vote' }>) {
    const b = this.beat()
    if (b?.kind !== 'vote') return
    // Whoever has gone home has no vote, and can't be voted for.
    const tally = new Map<number, number>()
    for (const [id, i] of Object.entries(s.votes)) if (!this.player(id)?.left && !this.player(s.people?.[i])?.left) tally.set(i, (tally.get(i) ?? 0) + 1)
    if (!tally.size) for (const o of s.options) if (!this.player(s.people?.[o.i])?.left) tally.set(o.i, 0)
    const best = Math.max(...tally.values())
    const top = [...tally].filter(([, n]) => n === best).map(([i]) => i)
    const won = top.length === 1 ? top[0]! : this.rolling(r => top[Math.floor(r() * top.length)]!)
    const cards = s.options.filter(o => tally.get(o.i)).map(o => ({ by: '', votes: tally.get(o.i)!, text: o.say }))
    const tie = top.length > 1 ? [`It’s a tie. ${this.c.vars.goat || 'The goat'} has the casting vote, and uses it.`] : []
    if (b.people) {
      const id = s.people![won]!
      this.e.vars[b.people.as] = this.player(id)?.name ?? `${this.c.vars.goat || 'the goat'}`
      this.e.vars[`${b.people.as}#`] = id
      return this.resolve(undefined, b.people.then, { cards, before: tie })
    }
    this.resolve(undefined, b.choices![won]!.sure!, { cards, before: tie })
  }

  private closeAsk(s: Extract<Stage, { kind: 'ask' }>) {
    const given = (k: string) => this.c.players.flatMap(p => s.answers[p.id]?.[k] ? [{ by: p.name, text: s.answers[p.id]![k]! }] : [])
    if (this.e.act < 0) {
      const questions = [prologue.first, ...prologue.then].filter(q => s.questions[q.as])
      const cards = questions.flatMap(q => given(q.as))
      const text = questions.flatMap(q => {
        const all = given(q.as).map(c => c.text)
        const from = all.length ? all : q.fallback
        this.c.vars[q.as] = this.rolling(r => from[Math.floor(r() * from.length)]!)
        return this.said(q.reveal)
      })
      if (this.e.beat >= 2) text.push(...this.said(prologue.after))
      return this.tell(text, { go: 'prologue' }, { cards })
    }
    const b = this.beat()
    if (b?.kind !== 'ask') return
    const cards = given(b.as)
    const said = cards.map(c => c.text).filter((t, i, all) => all.findIndex(x => x.toLowerCase() === t.toLowerCase()) === i)
    const mixed = this.rolling(r => (said.length ? said : b.fallback.slice(0, Math.max(2, Math.min(4, this.cast.length)))).map(t => ({ t, r: r() })).sort((x, y) => x.r - y.r).map(x => x.t))
    this.e.vars[b.as] = mixed
    this.resolve(undefined, { say: b.after ?? [], do: b.do }, b.hidden ? {} : { cards })
  }

  // ---------------------------------------------------------------- dice

  private ready(p: Player, deed: Deed, prop?: string) { this.set({ at: 'helping', pid: p.id, deed, prop, knack: false }) }

  /** The dice this roll would have right now, for the phone and the TV. */
  handOf(s: Extract<Stage, { at: 'helping' }>): number {
    const p = this.player(s.pid)!
    const good = ROLE_CARDS[p.role].way === s.deed.way || (s.knack && p.role === 'understudy')
    return diceFor({ good, prop: !!s.prop, help: !!(s.helper || s.rope), hard: s.deed.hard, next: this.e.next }) + Number(s.knack && p.role === 'lead')
  }

  private roll() {
    const s = this.stage
    if (s?.at !== 'helping') return
    const p = this.player(s.pid)!
    const n = this.handOf(s)
    const dice = this.rolling(r => s.knack && p.role === 'lead' ? ['star' as const, ...throwDice(n - 1, r)] : throwDice(n, r))
    if (s.knack) p.knack = false
    const prop = p.props.find(x => x.id === s.prop)
    if (prop) { prop.used = true; p.stats.props++ }
    p.stats.rolls++
    this.e.next = 0
    this.took(p)
    const helper = this.player(s.helper ?? s.rope)?.name
    const job = s.deed.own ? undefined : this.job({ kind: 'attempt', pid: p.id, deed: s.deed, prop: prop?.name, helper })
    this.set({ at: 'rolling', kind: 'spot', deed: s.deed, helper: s.helper, rope: s.rope, prop: prop?.name, landed: false, round: 0, rolls: [{ pid: p.id, dice, again: 0, settled: false, prop: prop?.name, job }] })
  }

  /** What somebody would throw for one of the jobs, before any prop. */
  jobDice(p: Player, way: Way, prop = false): number {
    const b = this.beat()
    const hard = b?.kind === 'all' && !!b.hard && holds(b.hard, this.known())
    return diceFor({ good: ROLE_CARDS[p.role].way === way, prop, help: false, hard, next: this.e.next })
  }

  private rollAll(s: Extract<Stage, { kind: 'all' }>) {
    const b = this.beat()
    if (b?.kind !== 'all') return
    const rolls = Object.entries(s.picks).map(([pid, pick]) => {
      const p = this.player(pid)!
      const prop = p.props.find(x => x.id === pick.prop && !x.used)
      if (prop) { prop.used = true; p.stats.props++ }
      p.stats.rolls++
      const n = this.jobDice(p, b.jobs[pick.job]!.way, !!prop)
      return { pid, dice: this.rolling(r => throwDice(n, r)), again: 0, settled: false, prop: prop?.name, job: this.said(b.jobs[pick.job]!.say)[0] }
    })
    this.e.next = 0
    this.set({ at: 'rolling', kind: 'all', rolls, landed: false, round: 0 })
  }

  private canAct(p: Player, r: { dice: string[] }): boolean {
    const s = this.stage
    if (s?.at !== 'rolling' || p.gone) return false
    const n = r.dice.filter(d => d === 'star').length
    if (n >= (s.kind === 'spot' ? 2 : 1)) return false
    return (p.encores > 0 && r.dice.includes('blank')) || (p.role === 'conjuror' && p.knack && r.dice.some(d => d !== 'star'))
  }
  private land() {
    const s = this.stage
    if (s?.at !== 'rolling') return
    s.landed = true
    this.e.since = this.now()
    this.e.turn++
    for (const r of s.rolls) if (!this.canAct(this.player(r.pid)!, r)) r.settled = true
  }
  private landAgain() { const s = this.stage; if (s?.at === 'rolling') { s.landed = false; s.round++; this.e.since = this.now() } }
  private settleIfDone() { const s = this.stage; if (s?.at === 'rolling' && s.rolls.every(r => r.settled)) this.e.since = Math.min(this.e.since, this.now() - PACE.settle + 700) }

  private settle() {
    const s = this.stage
    const b = this.beat()
    if (s?.at !== 'rolling' || !b) return
    const goats: Player[] = []
    for (const r of s.rolls) {
      const p = this.player(r.pid)!
      p.stats.stars += stars(r.dice)
      if (!stars(r.dice)) p.stats.flops++
      if (r.dice.includes('goat')) { p.stats.goats++; p.encores = Math.min(ENCORES, p.encores + 1); goats.push(p) }
    }
    if (b.kind === 'all') {
      const tier = tierOfAll(s.rolls.map(r => r.dice))
      const marks: Mark[] = []
      for (const r of s.rolls) if (!stars(r.dice)) this.apply(b.each, this.player(r.pid), undefined, marks)
      return this.resolve(undefined, b[tier], { goats, marks })
    }
    if (b.kind !== 'spot' || !s.deed) return
    const p = this.player(s.rolls[0]!.pid)!
    const tier = tierOf(s.rolls[0]!.dice)
    const rope = this.player(s.rope)
    const helper = this.player(s.helper ?? s.rope)
    if (s.deed.own === undefined && !s.deed.extra) return this.resolve(p, b.choices[s.deed.option!]![tier]!, { goats, rope, before: this.e.attempts, tier })
    // Their own idea: the storyteller says how it went; the code has already said what it cost.
    this.e.done = true
    const own = b.own![tier]
    const allowed = this.allowed(tier, p)
    const job = this.job({ kind: 'outcome', pid: p.id, deed: s.deed, tier, prop: s.prop, helper: helper?.name, effects: allowed })
    this.e.pending = { pid: p.id, rope: rope?.id, own: { ...own, do: this.bite(own.do, tier) }, goats: goats.map(g => g.id), allowed }
    this.e.attempts = []
    this.tell([], { go: 'next' }, { wait: { job, since: this.now(), for: { name: p.name, text: s.deed.own ?? s.deed.say } } })
  }

  /** What the storyteller may do to somebody: small, from this list, and never the last heart. */
  private allowed(tier: Tier, p: Player): string[] {
    if (tier === 'yes') return ['encore +1', ...(p.hearts < HEARTS ? ['heart +1'] : []), 'next easier']
    const hurt = p.hearts > 1 ? ['heart -1'] : []
    const clock = this.e.act > 0 && this.e.clock < this.a.clock.size - 2 ? ['clock +1'] : []
    return [...hurt, ...clock, 'next harder']
  }

  private took(p: Player) { p.moments++; p.lit = this.e.turn }

  // ---------------------------------------------------------------- what comes of it

  private resolve(p: Player | undefined, o: Outcome, more: { cards?: Card[]; before?: string[]; goats?: Player[]; rope?: Player; marks?: Mark[]; tier?: Tier } = {}) {
    this.e.done = true
    const marks: Mark[] = more.marks ?? []
    this.apply(this.bite(o.do, more.tier), p, more.rope, marks)
    const text = [...(more.before ?? []), ...this.said(o.say), ...this.goatly(more.goats ?? [], marks), ...this.falls(marks)]
    this.e.attempts = []
    this.tell(text, { go: 'next' }, { cards: more.cards?.length ? more.cards : undefined, marks: marks.length ? marks : undefined })
  }

  /** At midnight, what goes wrong costs one more. */
  private bite(d: Do | undefined, tier?: Tier): Do | undefined {
    return this.e.tone === 'midnight' && tier === 'wrong' ? d?.map(x => x === 'heart -1' ? 'heart -2' : x) : d
  }

  private goatly(goats: Player[], marks: Mark[]): string[] {
    const p = goats[0]
    if (!p) return []
    for (const g of goats) marks.push({ who: g.name, what: 'encore', n: 1 })
    const all = this.a.mischief.map((_, i) => i)
    let left = all.filter(i => !this.e.mischief.includes(i))
    if (!left.length) { this.e.mischief = []; left = all }
    const i = this.rolling(r => left[Math.floor(r() * left.length)]!)
    this.e.mischief.push(i)
    const m = this.a.mischief[i]!
    // Mischief never knocks anybody out.
    this.apply(m.do?.filter(d => !(d === 'heart -1' && p.hearts < 2)), p, undefined, marks)
    return this.said(m.say)
  }

  private falls(marks: Mark[]): string[] {
    const gone = TONES[this.e.tone].gone
    return marks.flatMap(m => m.what === 'out' ? [`${m.who} is out cold. Somebody finds a cushion.${this.e.act < 2 ? ` There’ll be more of ${m.who} in the next act.` : ' A friend with an encore could bring them round.'}`]
      : m.what === 'gone' && gone ? [this.passing(m.who!)] : [])
  }

  /** Said once for each of them, and never the same way twice. */
  private passing(who: string): string {
    const n = this.c.players.filter(p => p.gone).length
    return n < 2 ? `And that’s the end of ${who}. It doesn’t seem to stop ${who}. From now on there’s a draught on this stage, and it has opinions.`
      : n === 2 ? `And that’s ${who} gone as well. The draught has somebody to talk to.`
        : `And there goes ${who}. For an empty stage, it’s getting quite crowded.`
  }

  private apply(effects: Do | undefined, p: Player | undefined, rope?: Player, marks: Mark[] = []) {
    const e = this.e
    const lit = p ?? this.player(e.light) ?? this.standing[0]
    const heart = (q: Player | undefined, n: number) => {
      if (!q || q.gone || q.out) return
      const who = n < 0 && rope && q === p && !rope.out && !rope.gone ? rope : q
      const was = who.hearts
      who.hearts = Math.max(0, Math.min(HEARTS, who.hearts + n))
      if (who.hearts === was) return
      if (n < 0) who.stats.hurt++
      marks.push({ who: who.name, what: 'heart', n })
      if (who.hearts > 0) return
      who.stats.out++
      if (TONES[e.tone].gone) { who.gone = true; marks.push({ who: who.name, what: 'gone' }) } else { who.out = true; marks.push({ who: who.name, what: 'out' }) }
    }
    const encore = (q: Player | undefined, n: number) => { if (q && !q.gone) { const was = q.encores; q.encores = Math.max(0, Math.min(ENCORES, q.encores + n)); if (q.encores !== was) marks.push({ who: q.name, what: 'encore', n }) } }
    for (const d of effects ?? []) {
      const w = d.split(' ')
      const n = Number(w[w.length - 1])
      if (w[0] === 'all') for (const q of this.standing) (w[1] === 'heart' ? heart : encore)(q, n)
      else if (w[0] === 'heart') heart(lit, n)
      else if (w[0] === 'encore') encore(lit, n)
      else if (w[0] === 'clock') { const was = e.clock; e.clock = Math.max(0, Math.min(this.a.clock.size, e.clock + n)); if (e.clock !== was) marks.push({ what: 'clock', n }) }
      else if (w[0] === 'flag') { if (!e.flags.includes(w[1]!)) { e.flags.push(w[1]!); e.told.push(w[1]!) } }
      else if (w[0] === 'unflag') { e.flags = e.flags.filter(f => f !== w[1]); e.told = e.told.filter(f => f !== w[1]) }
      else if (w[0] === 'next') e.next += w[1] === 'easier' ? 1 : -1
      else if (w[0] === 'gain') {
        const item = this.a.items[w[1]!]!
        if (lit && !this.c.players.some(q => q.props.some(x => x.id === w[1]))) { lit.props.push({ id: w[1]!, ...item, used: false }); marks.push({ who: lit.name, what: 'item', name: item.name }) }
      } else if (w[0] === 'lose') {
        const id = w[1]!
        const owner = id === 'prop' ? lit : this.c.players.find(q => q.props.some(x => x.id === id))
        const lost = owner?.props.find(x => x.id === id)
        if (owner && lost) { owner.props = owner.props.filter(x => x !== lost); marks.push({ who: owner.name, what: 'lost', name: lost.name }) }
      } else if (w[0] === 'name') {
        const pool = this.standing.some(q => q.here) ? this.standing.filter(q => q.here) : this.standing
        const least = [...pool].sort((x, y) => x.moments - y.moments || x.lit - y.lit)[0]
        if (least) { e.vars[w[2]!] = least.name; e.vars[`${w[2]}#`] = least.id }
      }
    }
    e.next = Math.max(-2, Math.min(2, e.next))
  }

  // ---------------------------------------------------------------- what the storyteller sends back

  private job(j: Record<string, unknown>): string {
    const id = `j${this.e.tellings}.${this.e.turn}.${this.jobs.length}`
    this.jobs.push({ id, ...j } as Job)
    return id
  }

  judged(job: string, j: Judged) {
    const s = this.stage
    if (s?.at !== 'choosing' || s.kind !== 'spot' || s.judging?.job !== job) return
    const p = this.player(s.pid)!
    const idea = s.judging.text
    if (j.talk && this.e.talks < 1) {
      this.e.talks++
      return this.tell([j.say], { go: 'prompt' })
    }
    this.ready(p, { own: idea, say: j.say || `“${idea}”`, way: j.way ?? 'sharp', hard: !!j.hard }, p.props.find(x => x.id === j.prop && !x.used)?.id)
  }

  /** How they go about it, for a choice that was already written. Nobody ever waits for it. */
  attempted(job: string, say: string[], told: Told) {
    this.keep(told)
    const s = this.stage
    if (s?.at === 'rolling' && s.rolls[0]?.job === job) this.e.attempts = say
  }

  storyLine(job: string, text: string) {
    const s = this.telling()
    if (s?.wait?.job !== job) return
    if (s.heard >= s.lines.length) this.e.since = this.now()
    s.lines.push({ text, from: 'model' })
  }
  /** The end of an own idea: its lines are in, or there were none and the written ones stand in. */
  storyDone(job: string, told: Told) {
    const s = this.telling()
    if (s?.wait?.job !== job) return
    const w = this.e.pending
    s.wait = undefined
    this.keep(told)
    if (w) {
      const p = this.player(w.pid)
      const marks: Mark[] = []
      const wrote = s.lines.some(l => l.from === 'model')
      // The storyteller may choose what it cost. What the story goes on from is never its to change.
      const cost = (d: string) => /^((all )?(heart|encore)|clock|next) /.test(d)
      this.apply(told.effect && w.allowed.includes(told.effect) ? [...(w.own.do ?? []).filter(d => !cost(d)), told.effect] : w.own.do, p, this.player(w.rope), marks)
      const more = [...this.said(wrote ? w.own.still : w.own.say), ...this.goatly(w.goats.map(g => this.player(g)!), marks), ...this.falls(marks)]
      this.meet(more)
      s.lines.push(...more.flatMap(x => lines(x)).map((text): Line => ({ text })))
      s.marks = marks
      this.e.pending = undefined
    }
    this.e.since = this.now()
    if (s.heard >= s.lines.length) this.proceed()
  }
  private keep(told: Told) {
    const next = this.peek()
    if (told.extra && next?.beat.kind === 'spot' && next.beat.own && this.stage?.at !== 'choosing') this.e.extra = { beat: next.beat.id, ...told.extra }
  }

  /** What probably comes next, and who the light will find: for the storyteller's extra choice. */
  peek(): { beat: Beat; p?: Player } | undefined {
    if (this.e.act < 0) return
    const i = this.ahead(this.e.beat + 1)
    const beat = this.a.acts[this.e.act]!.beats[i]
    return beat && { beat, p: beat.kind === 'spot' ? this.choose(beat) : undefined }
  }

  /** The same company, a stage further on: as if this had been heard out, or everybody kept what they've rolled.
   *  Nothing of ours moves. Nobody can say what comes of a choice, or of an idea. */
  onward(): Engine | undefined {
    const s = this.stage
    if (this.c.evening?.paused || !(s?.at === 'telling' && !s.wait || s?.at === 'rolling')) return
    const next = new Engine(structuredClone(this.c), this.shelf, this.now)
    if (s.at === 'telling') next.heard(s.id, s.lines.length); else next.settle()
    return next
  }

  /** The next change of scene, so a TV can cut it out before it's wanted. */
  nextScene(): string | undefined {
    const e = this.c.evening
    if (!e || e.ending) return
    const now = this.beat()?.scene ?? this.a.openingScene
    const known = this.known()
    const rest = [...this.a.acts[Math.max(0, e.act)]!.beats.slice(e.act < 0 ? 0 : e.beat + 1).filter(b => holds(b.if, known)), ...(this.a.acts[e.act + 1]?.beats ?? [])]
    return rest.find(b => b.scene && b.scene !== now)?.scene
  }

  // ---------------------------------------------------------------- the end

  private end(why?: 'everybody', before: string[] = []) {
    const e = this.e
    e.done = true
    const ending = this.a.endings.find(x => holds(x.if, this.known()))!
    e.ending = why ?? ending.id
    this.jobs.push({ id: `legends.${e.turn}`, kind: 'legends' })
    e.legends = legends(this.cast, this.c.vars)
    const text = why
      ? ['And that was all of you.', 'There’s nobody left on the stage but {goat}. {goat} looks at the audience. The audience looks at {goat}. It’s generally agreed to be the best part of the evening.', this.a.nobody, 'You all watch from the back. You’ve got very good seats. You can see right through each other.'].flatMap(t => this.said(t))
      : this.said(ending.say)
    if (!why) for (const f of ending.tells ?? []) if (!e.flags.includes(f)) e.flags.push(f)
    this.tell([...before, ...text], { go: 'confess' }, { title: { over: 'The end', title: why ? 'Nobody Left' : ending.title } })
  }
  legendsFrom(job: string, by: Record<string, string>) {
    const l = this.c.evening?.legends
    if (!l || !job.startsWith('legends')) return
    for (const [pid, line] of Object.entries(by)) if (l[pid] && line) l[pid]!.line = line
  }
  private nextConfession() {
    const next = this.cast.find(p => !this.e.confessed[p.id] && p.here)
    if (!next) return this.bow()
    this.set({ at: 'confessing', pid: next.id, asked: false })
  }
  private bow() {
    // Somebody may have come back for the applause.
    if (this.cast.some(p => !this.e.legends?.[p.id])) this.e.legends = { ...legends(this.cast, this.c.vars), ...this.e.legends }
    this.set({ at: 'bows' })
  }
  goodnight() {
    const e = this.e
    const ending = this.a.endings.find(x => x.id === e.ending)
    this.c.done.push({ adventure: e.adventure, ending: e.ending ?? '', at: this.now(), keep: (ending?.keep ?? []).filter(k => e.flags.includes(k)) })
    for (const p of this.cast) { const l = e.legends?.[p.id]; if (l) p.legends.push(l.title) }
    for (const p of this.c.players) p.note = undefined
    this.c.evening = undefined
  }

  // ---------------------------------------------------------------- time

  reading(text: string): number { return PACE.line + text.split(/\s+/).length * PACE.word }

  /** Call often. `watched`: a TV is there, and will say when it has read a line. */
  tick(watched: boolean) {
    const e = this.c.evening
    if (!e) return
    const now = this.now()
    e.minutes += e.paused ? 0 : Math.min(60_000, Math.max(0, now - e.at)) / 60_000
    e.at = now
    if (e.paused || !this.cast.length) return
    const s = e.stage, passed = now - e.since
    if (s.at === 'telling') {
      const line = s.lines[s.heard]
      if (line && passed > this.reading(line.text) * (watched ? 1.6 : 1) + (watched ? PACE.patience : 0)) this.heard(s.id, s.heard + 1)
      else if (!line && !s.wait) this.proceed()
    } else if (s.at === 'rolling') {
      if (!s.landed && passed >= PACE.land) this.land()
      else if (s.landed && s.rolls.every(r => r.settled) && passed >= PACE.settle) this.settle()
      else if (s.landed && passed >= PACE.window) { for (const r of s.rolls) r.settled = true; this.settle() }
    } else if (s.at === 'helping') {
      if (passed > PACE.helping) this.roll()
    } else if (s.at === 'choosing' && s.kind === 'spot') {
      if (!s.judging && !this.player(s.pid)?.here && passed > PACE.away + PACE.slow) { if (!this.rouse() && this.pool([s.pid]).some(p => p.here)) this.passLight() }
    } else if (s.at === 'choosing') {
      if (!this.asked().some(p => p.here) && this.cast.some(p => p.here)) this.rouse()
      this.count()
    } else if (s.at === 'confessing') {
      if (!this.player(s.pid)?.here && passed > PACE.away) { e.confessed[s.pid] = 'kept'; this.nextConfession() }
    }
  }
}
