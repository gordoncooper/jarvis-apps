import { holds, type Known } from './cond'
import type { Person, Say } from './types'

export type Vars = Record<string, string | string[]>

export const joined = (list: string[]): string =>
  list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`

/** {name}, or {name.any} for one of several. An unknown name is a bug the adventure check finds.
 *  Several lines inside one pair of quotes each get their own: “Teeth!”, “Louder!” and “Now!”. */
export function fill(text: string, vars: Vars): string {
  // An answer that comes first in its sentence gets a capital, and one that ends in a mark of its own
  // doesn't get a full stop as well.
  return text.replace(/(“)?\{([a-z]\w*)(\.any)?\}(”)?/gi, (_, open = '', key: string, any: string | undefined, shut = '', at: number) => {
    const v = vars[key], first = /(^|[.!?…][”’)]*\s+)[“‘(]*$/.test(text.slice(0, at))
    const say = (x: string) => first ? x.replace(/^\p{Ll}/u, c => c.toUpperCase()) : x
    if (v === undefined) return open + shut
    if (!Array.isArray(v)) return open + say(v) + shut
    if (any) return open + say(v[0] ?? '') + shut
    return open && shut ? say(joined(v.map(x => `“${x}”`))) : open + say(joined(v)) + shut
  }).replace(/([!?…])\.(?=\s|$|”)/g, '$1')
}

/** Finds somebody of the story's in a text, by the parts of their name that are theirs alone, and with
 *  `also` by whatever else gives them away. */
export const naming = (p: Person, also = false): RegExp =>
  new RegExp(`(?<![\\p{L}])(${[...p.name.split(' ').filter(w => !/^(the|of|Mr|Miss|Ma|Yon)$/.test(w)), ...(also ? p.also ?? [] : [])].join('|')})(?![\\p{L}])`, 'u')

/** What somebody typed, made fit for a screen: one line, no control characters, no markup, and never
 *  half an emoji. */
export const clean = (text: string, max: number): string =>
  [...String(text).normalize('NFC').replace(/[\p{C}<>{}#]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim()

/** An answer is dropped into the middle of a sentence, so it brings no quotes and no full stop. */
export const tidyAnswer = (text: string): string =>
  clean(text, 64).replace(/["“”]/g, '').replace(/[.,;:\s]+$/, '').trim()

/** A thing goes into the middle of a sentence, and a phone's keyboard starts everything with a capital:
 *  “A dead badger” is a dead badger. Brenda is still Brenda. */
export const asThing = (text: string): string =>
  text.replace(/^(An?|The|My|Your|Our|His|Her|Its|Their|Some(body|one|thing)?(’s)?|Any(body|one|thing)?|Every(body|one|thing)?|No(body)?|Nothing|All|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve|Half|Most|More|Several|Lots|Old|New|Very|Just|Only|What|Whoever)(?=[\s’'-]|$)/, w => w.toLowerCase())

export function paragraphs(say: Say | undefined, known: Known, vars: Vars): string[] {
  if (!say) return []
  const list = typeof say === 'string' ? [say] : say
  return list
    .map(p => typeof p === 'string' ? p : holds(p.if, known) ? p.say : p.else ?? '')
    .filter(Boolean)
    .map(p => fill(p, vars).replace(/\s+/g, ' ').trim())
}

/** Split for reading: a line is one or two sentences, short enough for a sofa's distance. */
export function lines(paragraph: string, max = 150): string[] {
  const sentences = paragraph.split(/(?<=[.!?…][”’)]*)\s+(?=[“‘(]*[\p{Lu}\d])/u).filter(Boolean)
  const out: string[] = []
  for (const s of sentences) {
    const last = out[out.length - 1]
    if (last !== undefined && last.length + 1 + s.length <= max) out[out.length - 1] = `${last} ${s}`
    else out.push(s)
  }
  return out
}

export const allSays = (say: Say | undefined): string[] =>
  !say ? [] : typeof say === 'string' ? [say] : say.flatMap(p => typeof p === 'string' ? [p] : [p.say, ...(p.else ? [p.else] : [])])
