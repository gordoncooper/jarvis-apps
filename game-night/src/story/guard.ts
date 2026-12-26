// What the storyteller says is checked a sentence at a time before anybody hears it. A sentence
// that invents a person, hands out an object, spoils the twist, wakes the dead or talks about the
// rules is left out; if nothing is left, the written text is read instead.
import { ROLE_CARDS } from '../game/rules'
import type { Engine } from '../game/engine'
import { allSays } from '../game/text'
import { outcomes } from '../game/check'
import type { Adventure } from '../game/types'
import { guarded } from './prompts'

const COMMON = 'a about after again all almost already also although always an and another any anybody anyone anything are around as at away back be because before behind below beside between both but by can come could day did do does doors down each eight either eleven even eventually every everybody everyone everything except far few finally first five for four from further get give go good half have having he heads heaven her here hers his how however i if in inside instead into is it its just last later least left less let like long look luckily many maybe meanwhile moments more most much my near nearly never next nine no nobody none nor not nothing now of off oh on once one only or others otherwise our out outside over perhaps please quite rather really right same second seconds see seven several she since six so some somebody someone something somehow sometimes somewhere soon still such ten than thank that the their them then there these they this those three through to together too twice two under unfortunately until up very wait was well were what when where which while who whose why will with within without would yes yet you your'.split(' ')
const DAYS = 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April June July August September October November December'.split(' ')
const META = /\b(dice|dic[ey] roll|roll(s|ed)? (a |an |for )?(one|two|three|four|five|six|\d+|stars?|success|failure|check|doubles?)|player characters?|players?|hit points?|xp|level up|saving throw|game master|skill check|narrat(or|ion)|json|language model|as an ai|assistant|chatbot|prompt|instructions?|option [abc1-3]|choices?)\b|[{}[\]*_#<>|\\]|https?:/i
const FOREIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Thai}\p{Script=Devanagari}]/u
const COARSE = /\b(f+u+c+k\w*|s+h+i+t+\w*|bitch\w*|bastard\w*|cunt\w*|dick(head)?s?|piss(ed)?|wank\w*|slut\w*|whore\w*|rape\w*|sexy?|naked|nude|breasts?|orgasm\w*|suicid\w*|gore|gory|entrails|guts|disembowel\w*|behead\w*|decapitat\w*|blood(y|ied|soaked)?|corpses?|murder\w*|tortur\w*|cocaine|heroin)\b/i
const GAIN = /\bpick(s|ed)? up (a|an|some|another)\b|\b(finds?|found|pockets?|pocketed|(is|are|been) (given|handed)|gives? you|gave you|hands? you|handed you|(now|suddenly) (has|have|holds?|own)|wins?|won|receives?|acquires?|gains?|comes? away with|pulls? (out )?(a|an|another))\b(?! (it|that|yourself|out|you)\b)[^.]{0,40}\b(a|an|the|some|his|her|its|two|three|another)\b/i
const FATAL = /\b(die[sd]?|dead|death|dying|kill(s|ed|ing)?|slay(s|ing)?|slain|drown(s|ed)|hang(s|ed)? (him|her|your|them|it)sel(f|ves)|hanged|stab(s|bed)?|strangle[sd]?|poison(s|ed)?|behead\w*|breathes? (his|her|their|your) last)\b/i
const FALLEN = /\b(out cold|unconscious|faint(s|ed)?|passe[sd] out|knocked out|badly hurt|bleed(s|ing)?|blinded|loses? (an?|his|her|their|your) (arm|leg|hand|eye|finger|foot|head)s?)\b/i
const HANDED = /\b((passes|slips|throws|tosses|lends|offers|brings) you (a|an|the|his|her|its|some)|(in|into) your hands?|keep (this|it)(?! (down|up|short|going|to|quiet|on|from|moving))|(it’s|it is) yours)\b/i
const GONE = '(lose|loses|lost|eat|eats|ate|eaten|break|breaks|broke|broken|snaps?|snapped|burns?|burnt|burned|gone|ruin(s|ed)?|smash(es|ed)?|vanish(es|ed)?|melts?|melted)'
const GHOSTLY = /\b(ghost|haunt\w*|draught|echo\w*|whisper\w*|memory|late|spirit|cold air|remember\w*|miss(es|ed)?)\b/i

interface Vocabulary { names: Set<string>; words: Set<string> }
const books = new WeakMap<Adventure, Vocabulary>()

/** Every word the adventure itself uses, and every one it writes with a capital. */
function vocabulary(a: Adventure): Vocabulary {
  let v = books.get(a)
  if (v) return v
  const text = [
    ...allSays(a.opening), ...a.mischief.flatMap(m => allSays(m.say)), ...a.names, ...Object.values(a.people).flatMap(p => [p.name, p.is]),
    ...a.acts.flatMap(x => x.beats.flatMap(b => [...allSays(b.text), ...outcomes(b).flatMap(o => allSays(o.say)), b.gist])),
  ].join(' ')
  const words = text.match(/[\p{L}’'-]+/gu) ?? []
  v = { words: new Set([...COMMON, ...words.map(w => w.toLowerCase())]), names: new Set() }
  for (const m of text.matchAll(/[\p{Ll},;:]\s+“?(\p{Lu}[\p{L}’'-]*)/gu)) v.names.add(bare(m[1]!))
  books.set(a, v)
  return v
}
const bare = (w: string) => w.replace(/[’']s$|[’']$/, '')

export function sentences(text: string): string[] {
  return text.replace(/\s+/g, ' ').split(/(?<=[.!?…][”"’')]*)\s+(?=[“"‘(]*[\p{Lu}\d])/u).map(s => s.trim()).filter(Boolean)
}

/** Why a sentence may not be said, or nothing if it may. */
export function refuse(sentence: string, g: Engine): string | undefined {
  const s = sentence.trim()
  if (s.length < 4 || !/\p{L}/u.test(s)) return 'empty'
  if (s.split(/\s+/).length > 45) return 'too long'
  if (FOREIGN.test(s)) return 'not the language'
  // The company and its play may be called anything at all, The Threadbare Players included.
  const plain = [g.c.vars.company, g.c.vars.play, g.c.vars.goat].flat().reduce<string>((t, v) => v ? t.split(v).join('it') : t, s)
  if (META.test(plain)) return 'about the game'
  if (g.e.tone !== 'midnight' && COARSE.test(s)) return 'not for this table'
  const secret = guarded(g).find(w => new RegExp(`\\b${w}\\b`, 'i').test(s))
  if (secret) return `gives away ${secret}`
  const vars = Object.values(g.vars()).flat().join(' ')
  const book = vocabulary(g.a)
  const known = new Set([...DAYS, 'I', 'I’m', 'I’ve', 'I’ll', 'I’d', 'Act', 'Mr', 'Mrs', 'Miss', ...book.names, ...(`${vars} ${g.c.players.map(p => `${p.name} ${ROLE_CARDS[p.role].name}`).join(' ')}`.match(/[\p{L}’'-]+/gu) ?? []).map(bare)])
  const caps = [...s.matchAll(/(^|[\p{L}\p{N},;:’”]\s+|[.!?…]\s*[”"’]*\s+|[“"‘(])(\p{Lu}[\p{L}’'-]*)/gu)]
  for (const m of caps) {
    const word = bare(m[2]!.replace(/-.*$/, ''))
    if (known.has(word) || known.has(m[2]!)) continue
    const opens = m[1] === '' || /[.!?…“"‘(]\s*[”"’]*\s*$/.test(m[1]!)
    if (opens && (book.words.has(m[2]!.toLowerCase()) || book.words.has(word.toLowerCase()) || /(ly|ing|ed|s)$/.test(word))) continue
    return `nobody knows ${m[2]}`
  }
  const names = g.cast.map(p => p.name)
  for (const p of g.c.players) if (p.gone && new RegExp(`\\b${escape(p.name)}\\b`).test(s) && !GHOSTLY.test(s)) return `${p.name} is gone`
  const us = new RegExp(`\\b(you|${names.map(escape).join('|')})\\b`, 'i')
  // Nobody in the story dies because of a sentence, late at night or not. Strangers may, late at night.
  const cast = new RegExp(`\\b(you|dragon|goose|goat|${[...names, ...Object.values(g.a.people).flatMap(p => p.name.split(' ').filter(w => /^\p{Lu}/u.test(w)))].map(escape).join('|')})\\b`, 'i')
  if (FATAL.test(plain) && (g.e.tone !== 'midnight' || cast.test(s))) return 'kills somebody'
  if (FALLEN.test(plain) && us.test(s)) return 'hurts somebody'
  if ((GAIN.test(plain) && us.test(s)) || HANDED.test(plain)) return 'hands something out'
  if (nouns(g).some(([noun]) => new RegExp(`\\b${GONE}\\b[^.]{0,30}\\b${escape(noun)}s?\\b|\\b${escape(noun)}s?\\b[^.]{0,20}\\b${GONE}\\b`, 'i').test(plain))) return 'takes something away'
  return
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Everything somebody can be carrying, by the word people would use for it. */
const nouns = (g: Engine): [string, string][] => [['sword', 'a wooden sword'], ['rope', 'forty feet of rope'], ['moustache', 'a tin of false moustaches'], ['powder', 'a pocketful of flash powder'], ['squeezebox', 'a wheezing squeezebox'], ['costume', 'a trunkful of costumes'],
  ...Object.values(g.a.items).map((i): [string, string] => [i.name.split(' ').pop()!, i.name])]

/** The things a choice may not lean on, because this player hasn't got them. */
export function missingProp(text: string, g: Engine, pid: string | undefined): boolean {
  const mine = g.player(pid)?.props.map(p => p.name) ?? []
  return nouns(g).some(([noun, name]) => new RegExp(`\\b${escape(noun)}s?\\b`, 'i').test(text) && !mine.includes(name))
}

export function goodChoice(say: unknown, g: Engine, pid?: string): string | undefined {
  if (typeof say !== 'string') return
  let s = say.replace(/\s+/g, ' ').replace(/^(I|You|we)( could| can| will)? /i, '').replace(/[.!]+$/, '').trim()
  s = s.charAt(0).toUpperCase() + s.slice(1)
  if (s.length < 6 || s.length > 64 || s.split(' ').length > 12) return
  if (refuse(s, g)?.match(/^(?!nobody knows|hands something|takes something)/) || missingProp(s, g, pid)) return
  const rest = refuse(`So you ${s.charAt(0).toLowerCase()}${s.slice(1)}`, g)
  return rest && !/^(hands|takes) something/.test(rest) ? undefined : s
}
