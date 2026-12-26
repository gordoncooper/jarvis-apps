// Holds an adventure to its format. The tests run it over all three; a writer runs
// `bun test/check.ts <id>` after every change.
import { flagsIn, holds } from './cond'
import { allSays, fill } from './text'
import type { Adventure, Beat, Choice, Do, Outcome, Own, Role, Say } from './types'

export const ROLES: Role[] = ['lead', 'stagehand', 'understudy', 'conjuror', 'musician', 'wardrobe']
export const EFFECT = /^((all )?(heart|encore) [+-][1-3]|clock [+-][1-3]|(un)?flag [a-z]\w*|next (harder|easier)|gain [a-z]\w*|lose (prop|[a-z]\w*)|name least [a-z]\w*)$/
const COMPANY_VARS = ['goat', 'company', 'play', 'review', 'trunk', 'who', 'helper']

export function outcomes(b: Beat): Outcome[] {
  const of = (c: Choice) => [c.yes, c.but, c.wrong, c.sure].filter((o): o is Outcome => !!o)
  if (b.kind === 'spot') return [...b.choices.flatMap(of), ...(b.own ? [b.own.yes, b.own.but, b.own.wrong] : [])]
  if (b.kind === 'vote') return [...(b.choices ?? []).flatMap(of), ...(b.people ? [b.people.then] : [])]
  if (b.kind === 'all') return [b.yes, b.but, b.wrong]
  return []
}

/** The most words a text can come to: one side of an if, and one memory of an earlier evening. */
function longest(say: Say): number {
  const count = (t = '') => t.split(/\s+/).filter(Boolean).length
  if (typeof say === 'string') return count(say)
  let n = 0, past = 0
  for (const p of say) {
    const w = typeof p === 'string' ? count(p) : Math.max(count(p.say), count(p.else))
    if (typeof p !== 'string' && p.if.includes('past.')) past = Math.max(past, w); else n += w
  }
  return n + past
}

export function checkAdventure(a: Adventure): string[] {
  const bad: string[] = []
  const beats = a.acts.flatMap(x => x.beats)
  const ids = new Set<string>()
  const vars = new Set([...COMPANY_VARS])
  const flags = new Set(['full'])
  const read = new Set<string>()
  const effects: [string, string][] = []
  const says: [string, string][] = []
  const conds: [string, string][] = []

  const doing = (at: string, d?: Do) => { for (const e of d ?? []) effects.push([at, e]) }
  const saying = (at: string, s?: Say) => {
    for (const t of allSays(s)) says.push([at, t])
    if (Array.isArray(s)) for (const p of s) if (typeof p !== 'string') conds.push([at, p.if])
  }

  saying('opening', a.opening)
  saying('nobody', a.nobody); saying('clock.full', a.clock.full.say); doing('clock.full', a.clock.full.do)
  if (a.clock.steps.length !== a.clock.size + 1) bad.push(`clock: ${a.clock.size + 1} steps wanted, ${a.clock.steps.length} given`)
  if (a.clock.full.to !== 'end' && !beats.some(b => b.id === a.clock.full.to)) bad.push(`clock.full goes to ${a.clock.full.to}, which isn't a beat`)
  if (!a.scenes[a.openingScene]) bad.push(`openingScene ${a.openingScene} isn't a scene`)
  a.mischief.forEach((m, i) => { saying(`mischief ${i}`, m.say); doing(`mischief ${i}`, m.do) })
  if (a.mischief.length < 8) bad.push('mischief: at least 8')

  for (const act of a.acts) {
    saying(`${act.title} before`, act.before); doing(`${act.title} end`, act.end)
    for (const b of act.beats) {
      const at = b.id
      if (!/^[a-z][a-z0-9-]*$/.test(b.id)) bad.push(`${at}: an id is lower-case words and dashes`)
      if (ids.has(b.id)) bad.push(`${at}: twice`)
      ids.add(b.id)
      if (!a.scenes[b.scene]) bad.push(`${at}: scene ${b.scene} isn't in scenes`)
      if (b.if) conds.push([at, b.if])
      if (!b.gist) bad.push(`${at}: no gist`)
      saying(at, b.text)
      for (const w of b.whispers ?? []) { says.push([`${at} whisper`, w.say]); if (w.if) conds.push([`${at} whisper`, w.if]) }
      for (const w of b.whisperEach ?? []) says.push([`${at} whisper`, w])
      for (const o of outcomes(b)) { saying(at, o.say); doing(at, o.do) }
      doing(at, b.tells?.map(f => `flag ${f}`))
      if (b.kind === 'spot' && b.own) for (const o of Object.values(b.own) as Own[]) {
        saying(at, o.still)
        const story = (o.do ?? []).some(d => /^(un)?flag |^(gain|lose|name) /.test(d))
        if (story && !o.still) bad.push(`${at}: an own idea that changes the story needs a \`still\``)
      }
      if ('ask' in b) { says.push([`${at} ask`, b.ask]); if (b.ask.length > 110) bad.push(`${at}: the question is ${b.ask.length} letters, 110 at most`) }
      if (b.kind === 'ask') { vars.add(b.as); saying(at, b.after); doing(at, b.do); if (b.fallback.length < 3) bad.push(`${at}: at least 3 fallbacks`) }
      if (b.kind === 'tell') doing(at, b.do)
      if (b.kind === 'all') { doing(at, b.each); if (b.hard) conds.push([at, b.hard]); if (b.jobs.length < 3 || b.jobs.length > 5) bad.push(`${at}: 3 to 5 jobs`); for (const j of b.jobs) if (j.say.length > 60) bad.push(`${at}: job "${j.say}" is over 60 letters`) }
      if (b.kind === 'vote') { if (!b.people === !b.choices) bad.push(`${at}: a vote has choices or people`); if (b.people) vars.add(b.people.as) }
      const choices = b.kind === 'spot' || b.kind === 'vote' ? b.choices ?? [] : []
      if (b.kind === 'spot') {
        const free = choices.filter(c => !c.if)
        if (choices.length !== 1 && free.length < 2) bad.push(`${at}: at least two choices must always be there`)
        if (choices.length > 1 && !b.own) bad.push(`${at}: no own`)
      }
      for (const c of choices) {
        says.push([`${at} choice`, c.say])
        if (c.say.length > 64) bad.push(`${at}: choice "${c.say}" is ${c.say.length} letters, 64 at most`)
        if (c.hint && c.hint.length > 60) bad.push(`${at}: hint "${c.hint}" is ${c.hint.length} letters, 60 at most`)
        if (c.if) conds.push([at, c.if])
        if (c.sure ? !!(c.way || c.yes || c.but || c.wrong) : !(c.way && c.yes && c.but && c.wrong)) bad.push(`${at}: "${c.say}" is either sure, or has a way, yes, but and wrong`)
        if (b.kind === 'vote' && !c.sure) bad.push(`${at}: a vote's choices are sure`)
      }
    }
  }
  a.endings.forEach((e, i) => { if (e.if) conds.push([`ending ${e.id}`, e.if]); else if (i !== a.endings.length - 1) bad.push(`ending ${e.id} has no condition but isn't last`); saying(`ending ${e.id}`, e.say); says.push([`ending ${e.id}`, e.after]) })
  if (a.endings[a.endings.length - 1]?.if) bad.push('the last ending has no condition, so there is always one')

  for (const [at, e] of effects) {
    if (!EFFECT.test(e)) { bad.push(`${at}: effect "${e}" isn't on the list`); continue }
    const [verb, what, name] = e.split(' ') as [string, string, string]
    if (verb === 'flag') flags.add(what)
    if (verb === 'name') vars.add(name)
    if ((verb === 'gain' || (verb === 'lose' && what !== 'prop')) && !a.items[what]) bad.push(`${at}: item ${what} isn't in items`)
  }
  for (const [at, c] of conds) {
    try { holds(c, { has: () => false, clock: 0, players: 4 }) } catch { bad.push(`${at}: can't read the condition "${c}"`); continue }
    for (const f of flagsIn(c)) { read.add(f); if (!flags.has(f) && !/^(past|cast)\./.test(f)) bad.push(`${at}: nothing ever sets the flag ${f}`) }
  }
  for (const e of a.endings) for (const k of e.tells ?? []) if (!flags.has(k)) bad.push(`ending ${e.id}: tells ${k}, which nothing sets`)
  for (const e of a.endings) for (const k of e.keep ?? []) { read.add(k); if (!flags.has(k)) bad.push(`ending ${e.id}: keeps ${k}, which nothing sets`) }
  for (const f of flags) if (f !== 'full' && !read.has(f) && !a.facts[f]) bad.push(`flag ${f} is set, but nothing reads it and it has no fact`)
  for (const f of Object.keys(a.facts)) if (!flags.has(f)) bad.push(`fact ${f}: nothing sets that flag`)
  for (const g of a.guards) if (!flags.has(g.until)) bad.push(`guard until ${g.until}: nothing sets that flag`)

  const sample = Object.fromEntries([...vars].map(v => [v, 'x']))
  for (const [at, s] of [...says, ...Object.entries(a.facts).map(([k, v]): [string, string] => [`fact ${k}`, v]), ...Object.values(a.secrets).map((s): [string, string] => ['secret', s.say])]) {
    for (const m of s.matchAll(/\{([^}]*)\}/g)) { const k = m[1]!.replace(/\.any$/, ''); if (!(k in sample)) bad.push(`${at}: {${m[1]}} is never filled`) }
    if (/[{}]/.test(fill(s, sample))) bad.push(`${at}: a stray brace in "${s.slice(0, 50)}"`)
    if (/\s{2,}|\u2014/.test(s)) bad.push(`${at}: a double space or an em dash in "${s.slice(0, 50)}"`)
  }
  for (const r of ROLES) if (!a.secrets[r]) bad.push(`no secret for the ${r}`)
  for (const b of beats) {
    const words = longest(b.text)
    if (words > 130) bad.push(`${b.id}: ${words} words before anybody may do anything; 130 at most`)
    for (const o of outcomes(b)) for (const s of allSays(o.say)) if (s.split(/\s+/).length > 70) bad.push(`${b.id}: an outcome paragraph of ${s.split(/\s+/).length} words; 70 at most`)
    for (const g of a.guards) {
      const out = beats.findIndex(x => [...outcomes(x).flatMap(o => o.do ?? []), ...(x.tells ?? []).map(f => `flag ${f}`), ...('do' in x ? x.do ?? [] : [])].includes(`flag ${g.until}`))
      if (beats.indexOf(b) > out || b.tells?.includes(g.until)) continue
      for (const w of g.words) if (new RegExp(`\\b${w}\\b`, 'i').test(b.gist)) bad.push(`${b.id}: the gist says "${w}", which is kept from the storyteller until ${g.until}`)
    }
  }
  return bad
}

/** How long it is, for the writer. */
export function measure(a: Adventure): string {
  const beats = a.acts.flatMap(x => x.beats)
  const count = (k: string) => beats.filter(b => b.kind === k).length
  const words = beats.flatMap(b => [...allSays(b.text), ...outcomes(b).flatMap(o => allSays(o.say))]).join(' ').split(/\s+/).length
  return `${beats.length} beats (${count('spot')} spot, ${count('vote')} vote, ${count('all')} all, ${count('ask')} ask, ${count('tell')} tell; ${beats.filter(b => b.optional).length} optional, ${beats.filter(b => b.key).length} key), ${words} words, ${a.endings.length} endings, ${Object.keys(a.scenes).length} scenes`
}
