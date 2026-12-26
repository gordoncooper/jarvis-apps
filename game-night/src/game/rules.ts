// The whole rule card, as code: dice, hearts, encores, props, knacks. Nothing here knows a story.
import type { Face, Role, Tier, Tone, Way } from './types'

export const HEARTS = 3
export const ENCORES = 3
export const FACES: readonly Face[] = ['star', 'star', 'star', 'blank', 'blank', 'goat']
export const WAYS: readonly Way[] = ['bold', 'sharp', 'warm']

export interface RoleCard { name: string; way: Way; about: string; prop: { name: string; line: string }; knack: { name: string; line: string; when: 'before' | 'after' | 'anytime' | 'friend' } }
export const ROLE_CARDS: Record<Role, RoleCard> = {
  lead: {
    name: 'the Lead', way: 'bold', about: 'Always the hero, on stage.',
    prop: { name: 'a wooden sword', line: 'Excellent from a distance.' },
    knack: { name: 'Big Entrance', line: 'Your next roll has one star in it before you throw.', when: 'before' },
  },
  stagehand: {
    name: 'the Stagehand', way: 'bold', about: 'Holds the whole thing up, from behind.',
    prop: { name: 'forty feet of rope', line: 'Has held up worse than this.' },
    knack: { name: 'Hold the Rope', line: 'Lend a friend a die. If they get hurt, it’s you who takes it.', when: 'friend' },
  },
  understudy: {
    name: 'the Understudy', way: 'sharp', about: 'Knows everybody’s part. Has never been asked.',
    prop: { name: 'a tin of false moustaches', line: 'Eleven left. One of them is a bishop.' },
    knack: { name: 'I Know This Part', line: 'For one roll, whatever it is, it’s what you’re good at.', when: 'before' },
  },
  conjuror: {
    name: 'the Conjuror', way: 'sharp', about: 'It’s all done with something. Nobody’s sure what.',
    prop: { name: 'a pocketful of flash powder', line: 'Keep it away from candles. And from trousers.' },
    knack: { name: 'Nothing Up My Sleeve', line: 'After you’ve rolled, turn one of your dice over to a star.', when: 'after' },
  },
  musician: {
    name: 'the Musician', way: 'warm', about: 'Knows one good tune, and when to stop.',
    prop: { name: 'a wheezing squeezebox', line: 'One note is missing. You go round it.' },
    knack: { name: 'From the Top', line: 'Every friend gets an encore.', when: 'anytime' },
  },
  wardrobe: {
    name: 'the Wardrobe', way: 'warm', about: 'Can turn curtains into a king. Has had to.',
    prop: { name: 'a trunkful of costumes', line: 'Something in there fits everybody. Not well.' },
    knack: { name: 'A Stitch in Time', line: 'Mend two hearts, yours or a friend’s.', when: 'anytime' },
  },
}
export const ROLES = Object.keys(ROLE_CARDS) as Role[]

export const TONES: Record<Tone, { name: string; line: string; gone: boolean }> = {
  family: { name: 'Family', line: 'For everybody on the sofa. If you run out of hearts you’re out cold until the next act.', gone: false },
  shivers: { name: 'Shivers', line: 'For later in the evening, with the lights down. Run out of hearts and you haunt the rest of the show.', gone: true },
  midnight: { name: 'Midnight', line: 'The children are in bed. What goes wrong hurts more, and if you run out of hearts you haunt the rest of the show.', gone: true },
}

/** The rules, as every phone shows them. */
export const ruleCard = (tone: Tone): string[] => [...RULES, TONES[tone].gone
  ? 'You have three hearts, and you get one back between acts. Lose them all and you haunt the show: you still vote and pitch in, and you lend a hand for nothing.'
  : 'You have three hearts, and you get one back between acts. Lose them all and you’re out cold until the next act, or until a friend spends an encore to bring you round.']
const RULES = [
  'When the light is on you, your phone shows what you can do. Pick one, or make something up.',
  'If it could go wrong, you roll two dice. One more if it’s what you’re good at. One more if you use a prop: say out loud how it helps. One more if a friend helps. Hard things: one fewer.',
  'Count the stars. None: it goes wrong. One: it works, but it costs you. Two: it works.',
  'A goat means mischief. The goat gets involved, and you get an encore.',
  'Spend an encore to give a friend a die, or to roll your blanks again.',
]

export interface Hand { good: boolean; prop: boolean; help: boolean; hard: boolean; next: number }
export const diceFor = (h: Hand): number =>
  Math.max(1, Math.min(6, 2 + Number(h.good) + Number(h.prop) + Number(h.help) - Number(h.hard) + h.next))

export type Random = () => number
export const throwDie = (random: Random): Face => FACES[Math.floor(random() * FACES.length)]!
export const throwDice = (n: number, random: Random): Face[] => Array.from({ length: n }, () => throwDie(random))
export const stars = (dice: Face[]): number => dice.filter(f => f === 'star').length
export const tierOf = (dice: Face[]): Tier => { const n = stars(dice); return n >= 2 ? 'yes' : n === 1 ? 'but' : 'wrong' }
export const rollBlanksAgain = (dice: Face[], random: Random): Face[] => dice.map(f => f === 'blank' ? throwDie(random) : f)

/** Everyone together: all of them managed something, at least half did, or fewer. */
export const tierOfAll = (rolls: Face[][]): Tier => {
  const did = rolls.filter(d => stars(d) > 0).length
  return did === rolls.length ? 'yes' : did * 2 >= rolls.length ? 'but' : 'wrong'
}

/** mulberry32: the state holds the seed and how far along it is, so a saved game rolls on. */
export function seeded(seed: number, at: number): { random: Random; at: () => number } {
  let n = at
  return {
    random: () => {
      let a = (seed + Math.imul(++n, 0x6D2B79F5)) | 0
      a = Math.imul(a ^ (a >>> 15), 1 | a)
      a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a
      return ((a ^ (a >>> 14)) >>> 0) / 4294967296
    },
    at: () => n,
  }
}
