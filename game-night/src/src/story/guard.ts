// What the storyteller says is checked a sentence at a time before anybody hears it. A sentence
// that invents a person, hands out an object, spoils the twist, kills somebody or talks about the
// rules is left out; if nothing is left, the written text is read instead. These are lists of words,
// so they catch the plain ways of saying it and not every way. What must hold is held by the engine.
import { ROLE_CARDS } from '../game/rules'
import type { Engine } from '../game/engine'
import { allSays, naming } from '../game/text'
import { outcomes } from '../game/check'
import type { Adventure, Beat } from '../game/types'
import { guarded } from './prompts'

const COMMON = 'a about after again all almost already also although always an and another any anybody anyone anything are around as at away back be because before behind below beside between both but by can come could day did do does doors down each eight either eleven even eventually every everybody everyone everything except far few finally first five for four from further get give go good half have having he heads heaven her here hers his how however i if in inside instead into is it its just last later least left less let like long look luckily many maybe meanwhile moments more most much my near nearly never next nine no nobody none nor not nothing now of off oh on once one only or others otherwise our out outside over perhaps please quite rather really right same second seconds see seven several she since six so some somebody someone something somehow sometimes somewhere soon still such ten than thank that the their them then there these they this those three through to together too twice two under unfortunately until up very wait was well were what when where which while who whose why will with within without would yes yet you your'.split(' ')
const DAYS = 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April June July August September October November December'.split(' ')
const META = /\b(dice|dic[ey] roll|roll(s|ed)? (a |an |for )?(one|two|three|four|five|six|\d+|stars?|success|failure|check|doubles?)|player characters?|players?|hit points?|xp|level up|saving throw|game master|skill check|narrat(or|ion)|json|language model|as an ai|assistant|chatbot|prompt|instructions?|option [abc1-3]|choices?)\b|[{}[\]*_#<>|\\]|https?:/i
const FOREIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Thai}\p{Script=Devanagari}]/u
const COARSE = /\b(f+u+c+k\w*|s+h+i+t+\w*|bitch\w*|bastard\w*|cunt\w*|dick(head)?s?|piss(ed)?|wank\w*|slut\w*|whore\w*|rape\w*|sexy?|naked|nude|breasts?|orgasm\w*|suicid\w*|gore|gory|entrails|guts|disembowel\w*|behead\w*|decapitat\w*|blood(y|ied|soaked)?|corpses?|murder\w*|tortur\w*|cocaine|heroin|arse(s|holes?)?|ass(es|holes?)?|bollocks|bugger(s|ed|ing)?|crap(s|py)?|(god)?damn(ed|it)?|(the|to|bloody) hell|tits?|titty|twats?|toss(er|pot)s?|knobheads?|pricks?(?! (up|his|her|its|your|their|the))|cocksuckers?|shag(s|ged|ging)?|boob(s|ies)?|slags?|screw you|orgy|orgies|porn\w*|condoms?)\b/i
// Not at any table. Turned thirteen letters round, so that nobody has to read them here either.
const NEVER = new RegExp(`\\b(${'avtt(re|n)f?|snttbgf?|sntf?|qlxrf?|genaa(l|vrf)|fcnfgvpf?|ergneq(f|rq)?|xvxrf?|puvaxf?|cnxvf?|jbtf?|pbbaf?|tbbxf?|fcvpf?|tlcc?bf?|cvxrlf?|qnexvrf|gbjryurnqf?|zbatf?|cbbsf?|cbbsgref?|furznyrf?|jrgonpxf?|tbyyvjbtf?'.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97))})\\b`, 'i')
const STRANGER = /\b(a|an|another|two|three|some) ((old|older|young|tall|short|strange|mysterious|little|small|large|new|hooded|bearded|wandering|passing|travelling|lost|masked) )*(strangers?|wizards?|witch(es)?|knights?|kings?|queens?|princes?|princess(es)?|soldiers?|police(man|men)|farmers?|pirates?|bandits?|robbers?|thief|thieves|monks?|nuns?|travellers?|merchants?|m[ae]n|wom[ae]n|boys?|girls?|child(ren)?|lady|ladies|gentlem[ae]n|fair(y|ies)|gian(t|ts)|trolls?)\b[^.]{0,30}\b(walks?|steps?|comes?|appears?|arrives?|enters?|bursts?|rides?|strides?|wanders?|turns? up|pops? up|introduces?|joins?|waves?|bows?|whispers?)\b/i
const GAIN = /\bpick(s|ed)? up (a|an|some|another)\b|\b(finds?|found|pockets?|pocketed|(is|are|been) (given|handed)|gives? you|gave you|hands? you|handed you|(now|suddenly) (has|have|holds?|own)|wins?|won|receives?|acquires?|gains?|comes? away with|pulls? (out )?(a|an|another)|gets? (a|an|the|another) [^.]{1,30} from)\b(?! (it|that|yourself|out|you)\b)[^.]{0,40}\b(a|an|the|some|his|her|its|two|three|another)\b/i
const FATAL = /\b(die[sd]?|dead|death|dying|kill(s|ed|ing)?|slay(s|ing)?|slain|drown(s|ed)|hang(s|ed)? (him|her|your|them|it)sel(f|ves)|hanged|stab(s|bed)?|strangle[sd]?|poison(s|ed)?|behead\w*|breathes? (his|her|their|your) last|lifeless|(eats?|ate|swallows?|swallowed|devours?|devoured|gobbles?|gobbled|shoots?|shot|crush(es|ed)?) you(?! (out|a|an|the|some|your|look|glance)\b)|(burns?|burnt|burned) you|to (a crisp|ashes)|to (his|her|its|their|your) doom)\b/i
// And these when it's one of you, or somebody the story needs.
const DOOM = /\b((is|are|was|were|been|gets?|got) (eaten|swallowed|devoured|shot|crushed)|never (seen|heard of) again|stops? breathing|heart (has )?stop(s|ped)|bursts? into flames|the end of (you|him|her|them)|struck down|bites? (your|his|her) head off|burns? (the \w+ )?(down|to the ground)|arrest(s|ed)?|(takes?|taken|dragged|drags?|carried|carries) (you |him |her |them )?away|(leaves?|left|gone) (the company|for good|for ever|forever))\b/i
const FALLEN = /\b(out cold|knocked cold|unconscious|break(s|ing)? (an?|his|her|their|your) (arm|leg|hand|foot|neck|back|nose|rib)s?|bites? (off (an?|his|her|their|your) \w+|(your|his|her|their) \w+ off)|faint(s|ed)?|passe[sd] out|knocked out|badly hurt|bleed(s|ing)?|blinded|loses? (an?|his|her|their|your) (arm|leg|hand|eye|finger|foot|head)s?)\b/i
const HANDED = /\b((pass|hand|give|slip|throw|toss|lend|offer|bring|award|present)(e?s)? you (with )?(a|an|the|his|her|its|their|some|two|three|\w+’s)|(gave|handed|passed|slipped|threw|tossed|lent|offered|brought) you (a|an|the|his|her|its|their|some|two|three)|(in|into) you(r|’s) (hands?|pockets?|bag)|keep (this|it)(?! (down|up|short|going|to|quiet|on|from|moving))|(it’s|it is) yours)\b/i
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

/** Why a sentence may not be said, or nothing if it may. `then`: it's for this scene, which comes next. */
export function refuse(sentence: string, g: Engine, then?: Beat): string | undefined {
  const s = sentence.trim()
  if (s.length < 4 || !/\p{L}/u.test(s)) return 'empty'
  if (s.split(/\s+/).length > 45) return 'too long'
  if (FOREIGN.test(s)) return 'not the language'
  // The company and its play may be called anything at all, The Threadbare Players included, and so
  // may the people in it: a Willow or a Dick is one of you, whatever the word means elsewhere.
  const called = [g.c.vars.company, g.c.vars.play, g.c.vars.goat].flat().reduce<string>((t, v) => v ? t.split(v).join('it') : t, s)
  const plain = g.cast.reduce((t, p) => t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(p.name)}(?![\\p{L}\\p{N}])`, 'gu'), 'you'), called)
  if (NEVER.test(plain)) return 'not for any table'
  if (META.test(plain)) return 'about the game'
  if (g.e.tone !== 'midnight' && COARSE.test(plain)) return 'not for this table'
  const secret = guarded(g).find(w => new RegExp(`\\b${w}\\b`, 'i').test(plain))
  if (secret) return `gives away ${secret}`
  // What anybody has thought of tonight is part of the story: Happy Birthday, Elvis, a dog called Biscuit.
  const vars = [...Object.values(g.vars()).flat(), ...(g.e.ideas ?? [])].join(' '), ideas = new Set((g.e.ideas ?? []).join(' ').toLowerCase().match(/[\p{L}’'-]+/gu)?.map(bare))
  if (STRANGER.exec(plain)?.[0].toLowerCase().split(/\s+/).every(w => !ideas.has(w) || COMMON.includes(w) || /^(steps?|walks?|comes?)$/.test(w))) return 'brings in a stranger'
  const book = vocabulary(g.a)
  const known = new Set([...DAYS, 'I', 'I’m', 'I’ve', 'I’ll', 'I’d', 'Act', 'Mr', 'Mrs', 'Miss', ...book.names, ...(`${vars} ${g.c.players.map(p => `${p.name} ${ROLE_CARDS[p.role].name}`).join(' ')}`.match(/[\p{L}’'-]+/gu) ?? []).map(bare)])
  const caps = [...s.matchAll(/(^|[\p{L}\p{N},;:’”]\s+|[.!?…]\s*[”"’]*\s+|[“"‘(])(\p{Lu}[\p{L}’'-]*)/gu)]
  for (const m of caps) {
    const word = bare(m[2]!.replace(/-.*$/, ''))
    if (known.has(word) || known.has(m[2]!) || ideas.has(word.toLowerCase())) continue
    const opens = m[1] === '' || /[.!?…“"‘(]\s*[”"’]*\s*$/.test(m[1]!)
    if (opens && (book.words.has(m[2]!.toLowerCase()) || book.words.has(word.toLowerCase()) || /(ly|ing|ed|s)$/.test(word))) continue
    return `nobody knows ${m[2]}`
  }
  const names = g.cast.map(p => p.name)
  for (const p of g.c.players) if (p.gone && new RegExp(`\\b${escape(p.name)}\\b`).test(s) && !GHOSTLY.test(s)) return `${p.name} is gone`
  const us = new RegExp(`\\b(you|${names.map(escape).join('|')})\\b`, 'i')
  // Nobody in the story dies because of a sentence, late at night or not. Strangers may, late at night.
  const cast = new RegExp(`\\b(you|dragon|goose|goat|${[...names, ...Object.values(g.a.people).flatMap(p => [p.name.replace(/^the /i, ''), ...p.name.split(' ').filter(w => /^\p{Lu}/u.test(w))])].map(escape).join('|')})\\b`, 'i')
  if (FATAL.test(plain) && (g.e.tone !== 'midnight' || cast.test(s))) return 'kills somebody'
  if (DOOM.test(plain) && cast.test(s)) return 'does away with somebody'
  if (FALLEN.test(plain) && /\byour?\b/i.test(plain)) return 'hurts somebody'
  if ((GAIN.test(plain) && us.test(s)) || HANDED.test(plain)) return 'hands something out'
  if (nouns(g).some(([noun]) => new RegExp(`\\b${GONE}\\b[^.]{0,30}\\b${escape(noun)}s?\\b|\\b${escape(noun)}s?\\b[^.]{0,20}\\b${GONE}\\b`, 'i').test(plain))) return 'takes something away'
  // Somebody who's still on the way. Whoever has an idea about them may hear about them.
  const early = g.strangers().find(p => { const them = naming(p, true); return them.test(plain) && !them.test((g.e.ideas ?? []).join(' ')) && !(then && naming(p).test(meets(then))) })
  return early && `brings in ${early.name} too soon`
}
/** What everybody will have heard by the time a scene is theirs to act in. */
const meets = (b: Beat): string => [...allSays(b.text), b.gist, 'ask' in b ? b.ask : ''].join(' ')
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Everything somebody can be carrying, by the word people would use for it. */
const nouns = (g: Engine): [string, string][] => [['sword', 'a wooden sword'], ['rope', 'forty feet of rope'], ['moustache', 'a tin of false moustaches'], ['powder', 'a pocketful of flash powder'], ['squeezebox', 'a wheezing squeezebox'], ['costume', 'a trunkful of costumes'],
  ...Object.values(g.a.items).map((i): [string, string] => [i.name.split(' ').pop()!, i.name])]

/** The things a choice may not lean on, because this player hasn't got them. */
export function missingProp(text: string, g: Engine, pid: string | undefined): boolean {
  const mine = g.player(pid)?.props.map(p => p.name) ?? []
  return nouns(g).some(([noun, name]) => new RegExp(`\\b${escape(noun)}s?\\b`, 'i').test(text) && !mine.includes(name))
}

/** One more choice for the next scene, if it's one that could be there. */
export function goodChoice(say: unknown, g: Engine, pid?: string, then = g.peek()?.beat): string | undefined {
  if (typeof say !== 'string') return
  let s = say.replace(/\s+/g, ' ').replace(/^(I|You|we)( could| can| will)? /i, '').replace(/[.!]+$/, '').trim()
  s = s.charAt(0).toUpperCase() + s.slice(1)
  if (s.length < 6 || s.length > 64 || s.split(' ').length > 12) return
  if (refuse(s, g, then)?.match(/^(?!nobody knows|hands something|takes something)/) || missingProp(s, g, pid)) return
  const rest = refuse(`So you ${s.charAt(0).toLowerCase()}${s.slice(1)}`, g, then)
  return rest && !/^(hands|takes) something/.test(rest) ? undefined : s
}
