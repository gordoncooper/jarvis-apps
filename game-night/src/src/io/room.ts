// One TV, its phones, and the company playing on it. Everything that happens to a game happens
// here, in order: taps, the clock, and what the storyteller, the voice and the studio send back.
import { Engine, newCompany, PACE, type Action } from '../game/engine'
import { ROLE_CARDS, ROLES, TONES } from '../game/rules'
import type { Company, Job, Player, Told } from '../game/state'
import { phoneView, shelfView, tableView } from '../game/views'
import type { Adventure, Role, Tone, Way } from '../game/types'
import { judge } from '../story/fallback'
import { goodChoice, refuse } from '../story/guard'
import { Reader } from '../story/parse'
import { promptFor } from '../story/prompts'
import { log } from './log'
import type { Model } from './model'
import type { Store } from './store'
import type { Studio } from './studio'
import type { Voice } from './voice'

export interface Screen { send(data: string): unknown; close(code?: number, reason?: string): unknown }
interface Phone { device: string; last?: string; threw: number[] }
export interface World {
  shelf: Record<string, Adventure>
  store?: Store
  model: Model
  voice: Voice
  studio: Studio
  /** Another table that has this company open. */
  holder(id: string): Room | undefined
}
/** How long an idea may wait for the storyteller before the written words are used: to be understood,
 *  and in all until the first word of what comes of it; and how long for each sentence after that,
 *  the one before it being read meanwhile. How long a phone is dark before somebody else may pick its
 *  part up; how long the narrator waits for a TV that has gone off; how long a TV plays on with no
 *  phone in the room; and how long away makes it another day. And how long a screen may say nothing at
 *  all before it's taken to have gone: a phone says something every twenty seconds, a TV every eight. */
export const WAITS = { judge: 12_000, first: 20_000, gap: 9_000, seat: 60_000, dark: 2 * 60_000, empty: 5 * 60_000, long: 3 * 3_600_000, phone: 50_000, table: 25_000 }
/** People in one company, ever. Far more than a family, and not enough to fill a disk. */
const MOST = 24

const id = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12)

export class Room {
  g: Engine
  tables = new Map<Screen, string | undefined>()
  phones = new Map<Screen, Phone>()
  quiet = Date.now()
  /** When a phone was last here. */
  private lately = Date.now()
  /** When a TV was last on. */
  private lit = Date.now()
  private saved = ''
  private savedAt = 0
  private moaned = 0
  private asking?: { id: string; kind: Job['kind']; stop: AbortController }
  /** What the idea on the table has already cost the room in waiting. */
  private spent = 0

  constructor(readonly code: string, private readonly world: World, company?: Company, private readonly keep = true) {
    this.g = this.open(company ?? newCompany(id(), Date.now()))
  }

  private open(c: Company): Engine {
    // An evening of a story that isn't on the shelf any more can't go on. The company can.
    if (c.evening && !Object.hasOwn(this.world.shelf, c.evening.adventure)) c.evening = undefined
    const g = new Engine(c, this.world.shelf)
    for (const p of c.players) { if (p.here) p.away = c.evening?.at ?? c.at; p.here = false }
    const e = c.evening
    if (e) {
      const gap = Date.now() - e.at, moved = g.moved()
      if (e.again && !moved) return g
      e.at = e.since = Date.now()
      // What's on the phones may not be in the story any more, so the scene is told again.
      if (gap > WAITS.long || moved) g.previously()
      // The server went away in the middle of something: pick up whatever it was waiting for.
      else if (e.stage.at === 'telling' && e.stage.wait) g.storyDone(e.stage.wait.job, {})
      else if (e.stage.at === 'choosing' && e.stage.kind === 'spot' && e.stage.judging) g.jobs.push({ id: e.stage.judging.job, kind: 'judge', pid: e.stage.pid, idea: e.stage.judging.text })
      this.world.studio.order(g.a)
    }
    return g
  }
  /** Put another company on this stage. */
  swap(c: Company | undefined) {
    this.save(true)
    this.asking?.stop.abort()
    this.asking = undefined
    this.g = this.open(c ?? newCompany(id(), Date.now()))
    this.saved = ''
    if (this.keep && c) this.world.store?.bind(this.code, c.id)
    for (const phone of this.phones.values()) { const p = this.mine(phone); if (p) this.g.back(p.id) }
    this.push()
  }

  /** Everybody in it, and all they made up. The table is a new one, with nobody at it. */
  private forget() {
    const { id } = this.g.c
    this.g.c.players = []
    this.swap(undefined)
    this.world.store?.forget(id)
  }

  get alone() { return !this.tables.size && !this.phones.size }
  private mine(phone: Phone) { return this.g.c.players.find(p => p.token === phone.device) }

  // ---------------------------------------------------------------- coming and going

  addTable(s: Screen) { this.tables.set(s, undefined); this.push() }
  addPhone(s: Screen, device: string) {
    // The TV was left on, and here's somebody again.
    const e = this.g.c.evening
    if (e && !e.again && !this.phones.size && Date.now() - e.at > WAITS.long) this.g.previously()
    this.phones.set(s, { device, threw: [] })
    const p = this.g.c.players.find(q => q.token === device)
    if (p) this.g.back(p.id)
    this.push()
  }
  /** Whose part a phone that hasn't got one may take: its own again, or one whose phone has been dark a while. */
  private mayTake(seat: Player, device: string) { return seat.was === device || (!seat.here && Date.now() - (seat.away ?? 0) > WAITS.seat) }
  /** How far a TV had read when it last said anything. */
  private read?: { by: Screen; id: number; heard: number }
  lives(s: Screen) {
    const t = this.g.stage
    if (this.tables.has(s) && t?.at === 'telling') this.read = { by: s, id: t.id, heard: t.heard }
  }
  drop(s: Screen) {
    this.tables.delete(s)
    // What was read to a TV that had already gone is read again when there's one to hear it.
    const t = this.g.stage, r = this.read
    if (r?.by === s && !this.tables.size && t?.at === 'telling' && t.id === r.id && t.heard > r.heard) { t.heard = r.heard; this.g.e.since = Date.now() }
    const phone = this.phones.get(s)
    this.phones.delete(s)
    if (phone && ![...this.phones.values()].some(q => q.device === phone.device)) { const p = this.mine(phone); if (p) this.g.presence(p.id, false) }
    this.quiet = Date.now()
    this.push()
  }

  hear(s: Screen, m: Record<string, unknown>) {
    const phone = this.phones.get(s)
    if (!phone) {
      if (m.t === 'heard' && this.tables.has(s) && !this.empty) { this.g.c.evening && this.g.heard(Number(m.id), Number(m.n)); this.push() }
      return
    }
    const say = (text: string) => void s.send(JSON.stringify({ t: 'say', text }))
    try {
      const p = this.mine(phone)
      const text = (k: string) => typeof m[k] === 'string' ? m[k] as string : ''
      if (m.t === 'join') {
        const role = text('role') as Role
        if (!ROLES.includes(role)) return
        if (p && !this.g.c.evening) this.g.recast(p, text('name'), role)
        else if (!p) { if (this.g.c.players.length >= MOST) return say('This company has had all the people it can hold.'); this.g.join(text('name'), role, phone.device) }
        if (this.keep) this.world.store?.bind(this.code, this.g.c.id)
      } else if (m.t === 'claim') {
        const seat = this.g.player(text('pid'))
        if (!seat || p) return
        if (!this.mayTake(seat, phone.device)) return say(seat.here ? `${seat.name}’s phone is still in the room.` : `${seat.name}’s phone was here a moment ago. Give it a minute.`)
        // Whoever had it can have it back.
        seat.was = seat.token
        seat.token = phone.device
        this.g.back(seat.id)
      } else if (m.t === 'open') {
        if (this.g.c.players.length && this.g.c.evening) return
        const other = this.world.holder(text('id'))
        if (other && other !== this) { if (!other.alone) return say('That company is on another TV.'); other.swap(undefined) }
        const c = this.world.store?.load(text('id'))
        if (c) this.swap(c)
      } else if (!p) return
      else if (m.t === 'fresh') { if (!this.g.c.evening) this.swap(undefined) }
      else if (m.t === 'forget') { if (!this.g.c.evening) this.forget() }
      else if (m.t === 'voice') { if (this.keep && !this.g.c.evening) this.world.voice.choose(text('id')) }
      else if (m.t === 'begin') {
        const tone = text('tone') as Tone
        if (this.g.c.evening || !Object.hasOwn(this.world.shelf, text('adventure')) || !Object.hasOwn(TONES, tone)) return
        this.g.begin(text('adventure'), tone, crypto.getRandomValues(new Int32Array(1))[0]!)
        this.world.studio.order(this.g.a)
      } else if (m.t === 'stop') { if (this.g.c.evening) { this.asking?.stop.abort(); this.g.c.evening = undefined; this.g.jobs = [] } }
      else if (m.t === 'throw') {
        const what = m.what === 'tomato' ? 'tomato' : 'rose'
        const now = Date.now()
        phone.threw = phone.threw.filter(t => now - t < 1000)
        if (phone.threw.length >= 5) return
        phone.threw.push(now)
        p.stats[what === 'rose' ? 'roses' : 'tomatoes']++
        for (const t of this.tables.keys()) t.send(JSON.stringify({ t: 'fx', fx: what, by: p.name }))
      } else if (m.t === 'act' && m.a && typeof m.a === 'object') {
        const no = this.g.tap(p.id, m.a as Action)
        if (no) say(no)
      }
    } catch (e) {
      say((e as Error).message === 'taken' ? 'Somebody has just taken that part.' : 'That didn’t work. Try again.')
      if ((e as Error).message !== 'taken') log('room', this.code, (e as Error).stack)
    }
    this.push()
  }

  // ---------------------------------------------------------------- the clock

  /** The TV is still on, and everybody has gone home. */
  private get empty() { return this.keep && !this.phones.size && Date.now() - this.lately > WAITS.empty }

  tick() {
    const now = Date.now()
    if (this.phones.size) this.lately = now
    if (this.tables.size) this.lit = now
    // A TV that has gone to sleep gets a while to come back: the story isn't told to an empty wall.
    const dark = this.keep && !this.tables.size && this.g.stage?.at === 'telling' && now - this.lit < WAITS.dark
    if (this.g.c.evening && !this.alone && !this.empty && !dark) {
      try { this.g.tick(this.tables.size > 0) } catch (e) { log('room', this.code, (e as Error).stack) }
    }
    this.push()
  }

  push() {
    this.work()
    this.save()
    const table = this.tables.size ? JSON.stringify({ t: 'view', v: this.dressed() }) : ''
    for (const [s, last] of this.tables) if (table !== last) { this.tables.set(s, table); s.send(this.aged(table)) }
    for (const [s, phone] of this.phones) {
      const p = this.mine(phone)
      const v = JSON.stringify(p ? { t: 'view', v: phoneView(this.g, p.id), shelf: this.g.c.evening ? undefined : this.lobby() } : { t: 'door', v: this.door(phone.device) })
      if (v !== phone.last) { phone.last = v; s.send(v) }
    }
  }
  /** How long ago this began, by the server's clock: a TV's own can be anything. */
  private aged(v: string) { const e = this.g.c.evening; return `${v.slice(0, -1)},"age":${e ? Date.now() - e.since : 0}}` }

  private dressed() {
    const v = tableView(this.g) as ReturnType<typeof tableView> & Record<string, unknown>
    const { voice, studio, model } = this.world
    const say = (text: string | undefined, due?: number) => text && voice.there ? voice.say(text, due) : undefined
    let due = this.g.c.evening?.paused ? 10_000 : v.since - Date.now()
    if (v.telling) {
      // Each of the next few lines, and in how long the TV will have got to it.
      const { heard } = v.telling
      v.telling.lines = v.telling.lines.map((l, i) => {
        if (i < heard) return l
        const at = Math.max(0, due)
        due += this.g.reading(l.text)
        return i > heard + 4 ? l : { ...l, audio: say(l.text, at) }
      })
    }
    // What's said after that is made ready as well, and no screen is told.
    const next = voice.there && this.g.onward()
    if (next) {
      const { telling, ask } = tableView(next)
      if (v.rolling) due += (v.rolling.landed ? 0 : PACE.land) + PACE.settle
      for (const text of telling ? telling.lines.slice(0, 2).map(l => l.text) : [ask?.question ?? '']) { say(text, Math.max(0, due)); due += this.g.reading(text) }
    }
    if (v.ask && this.g.stage?.at === 'choosing') Object.assign(v.ask, { audio: say(v.ask.question) })
    if (v.confessing?.question) Object.assign(v.confessing, { audio: say(v.confessing.question) })
    if (v.scene && this.g.c.evening) {
      const picture = (id: string) => studio.picture(this.g.a, id.split('/')[1]!)
      Object.assign(v.scene, { picture: picture(v.scene.id), next: v.scene.next && { id: v.scene.next, picture: picture(v.scene.next) } })
    }
    return { ...v, code: this.code, extras: { storyteller: model.status(), voice: voice.status(), studio: studio.status() } }
  }

  private lobby() {
    return {
      adventures: shelfView(this.world.shelf, this.g),
      tones: Object.entries(TONES).map(([key, t]) => ({ id: key, name: t.name, line: t.line })),
      voices: this.keep ? this.world.voice.offer() : undefined,
      done: this.g.c.done.map(d => ({ title: this.world.shelf[d.adventure]?.title, ending: this.world.shelf[d.adventure]?.endings.find(x => x.id === d.ending)?.title })),
    }
  }
  private door(device: string) {
    const c = this.g.c
    const taken = new Map(c.players.filter(p => !p.left).map(p => [p.role, p.name]))
    return {
      company: c.named ? c.vars.company : undefined,
      started: !!c.evening,
      adventure: c.evening && this.g.a.title,
      parts: ROLES.map(r => ({ role: r, name: ROLE_CARDS[r].name, way: ROLE_CARDS[r].way, about: ROLE_CARDS[r].about, prop: ROLE_CARDS[r].prop.name, knack: ROLE_CARDS[r].knack.name, taken: taken.has(r), by: taken.get(r) })),
      seats: c.players.filter(p => this.mayTake(p, device)).map(p => ({ pid: p.id, name: p.name, role: p.role, roleName: ROLE_CARDS[p.role].name })),
      saved: c.players.length || !this.keep ? [] : (this.world.store?.companies() ?? []).filter(x => x.id !== c.id).slice(0, 6).map(x => ({
        id: x.id, name: x.vars.company, players: x.players.filter(p => !p.left || !x.evening).map(p => p.name), at: x.at,
        where: x.evening ? `${this.world.shelf[x.evening.adventure]?.title}${x.evening.act >= 0 ? `, Act ${['One', 'Two', 'Three'][x.evening.act]}` : ''}` : `${x.done.length} ${x.done.length === 1 ? 'adventure' : 'adventures'} behind them`,
      })),
    }
  }

  save(now = false) {
    if (!this.keep || !this.world.store || !this.g.c.players.length) return
    if (this.g.c.evening) this.g.c.evening.scene = this.g.beat()?.id
    const { evening, ...rest } = this.g.c
    const key = JSON.stringify([rest, evening && { ...evening, minutes: 0, at: 0, since: 0 }])
    if (key === this.saved && !(now && Date.now() - this.savedAt > 1000)) return
    this.g.c.at = Date.now()
    // A full disk costs the evening its memory, not its players.
    try { this.world.store.save(this.g.c) } catch (e) { if (Date.now() - this.moaned > 60_000) { this.moaned = Date.now(); log('store', this.code, `not saved: ${(e as Error).message}`) } return }
    this.saved = JSON.stringify([{ ...rest, at: this.g.c.at }, evening && { ...evening, minutes: 0, at: 0, since: 0 }])
    this.savedAt = Date.now()
  }

  // ---------------------------------------------------------------- the storyteller

  private work() {
    for (const j of this.g.jobs.splice(0)) void this.storyteller(j).catch(e => log('storyteller', (e as Error).stack))
  }

  /** One question at a time. A new one that somebody is waiting for stops an old one nobody is. */
  private async storyteller(j: Job) {
    const g = this.g
    const own = j.kind === 'outcome' && j.deed.own !== undefined
    // Whoever couldn't say what kind of idea it was in time won't say in time what came of it.
    if (!this.world.model.there || (own && this.spent >= WAITS.judge)) return this.without(j)
    if (this.asking) { if (j.kind === 'attempt') return; this.asking.stop.abort() }
    const stop = new AbortController()
    const mine = this.asking = { id: j.id, kind: j.kind, stop }
    const live = () => this.g === g && this.asking === mine
    const reader = new Reader()
    const said: string[] = []
    const refused: string[] = []
    const most = { judge: 2, attempt: 1, outcome: 4, legends: 0 }[j.kind]
    const take = (list: string[]) => {
      for (const s of list) {
        if (said.length >= most) return
        const why = refuse(s, g)
        if (why) { refused.push(why); continue }
        said.push(s)
        if (j.kind === 'outcome') { g.storyLine(j.id, s); this.push() }
        if (j.kind !== 'judge') wait(WAITS.gap)
      }
    }
    let ok = true, patience: ReturnType<typeof setTimeout>
    const wait = (ms: number) => { clearTimeout(patience); patience = setTimeout(() => stop.abort(new Error('too slow')), ms) }
    const from = Date.now()
    wait(j.kind === 'judge' ? WAITS.judge : own ? WAITS.first - this.spent : j.kind === 'legends' ? WAITS.first * 2 : WAITS.first)
    try {
      await this.world.model.ask(promptFor(g, j), chunk => {
        if (!live()) return
        take(reader.push(chunk))
      }, stop.signal)
    } catch { ok = false }
    clearTimeout(patience!)
    if (j.kind === 'judge') this.spent = Date.now() - from
    if (refused.length) log('storyteller', j.kind, 'left out', refused.join('; '))
    const stale = !live()
    if (!stale) this.asking = undefined
    if (this.g !== g) return
    const f = reader.fields()
    const next = g.peek()?.p?.id
    const choice = Array.isArray(f.choices) ? f.choices[0] as { say?: unknown; way?: unknown } | undefined : undefined
    const way = (w: unknown): Way | undefined => w === 'bold' || w === 'sharp' || w === 'warm' ? w : undefined
    const extra = choice && goodChoice(choice.say, g, next)
    const told: Told = { effect: typeof f.effect === 'string' ? f.effect : undefined, extra: extra && way(choice!.way) ? { say: extra, way: way(choice!.way)! } : undefined }
    if (j.kind === 'judge') {
      const guess = judge(g, j.pid, j.idea)
      const w = way(f.test)
      if (!said.length) g.judged(j.id, { ...guess, ...(w ? { way: w } : {}) })
      else g.judged(j.id, { say: said.join(' '), way: w ?? guess.way, hard: f.hard === true, prop: typeof f.prop === 'string' && f.prop !== 'none' ? f.prop : undefined, talk: f.test === 'none' })
    } else if (j.kind === 'attempt') { if (!stale) g.attempted(j.id, said, told) }
    else if (j.kind === 'outcome') g.storyDone(j.id, said.length ? told : {})
    else if (ok) g.legendsFrom(j.id, Object.fromEntries(Object.entries(f).filter((x): x is [string, string] => typeof x[1] === 'string' && x[1].length < 140 && !refuse(x[1], g))))
    this.push()
  }
  private without(j: Job) {
    if (j.kind === 'judge') { this.spent = 0; this.g.judged(j.id, judge(this.g, j.pid, j.idea)) }
    else if (j.kind === 'outcome') this.g.storyDone(j.id, {})
    if (this.g.jobs.length) this.work()
  }
}
