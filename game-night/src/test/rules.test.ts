// The rule card, as arithmetic.
import { describe, expect, test } from 'bun:test'
import { holds, type Known } from '../src/game/cond'
import { diceFor, FACES, rollBlanksAgain, ROLE_CARDS, ROLES, seeded, throwDice, tierOf, tierOfAll, WAYS } from '../src/game/rules'
import { clean, fill, lines, paragraphs, tidyAnswer } from '../src/game/text'
import type { Face } from '../src/game/types'

const hand = { good: false, prop: false, help: false, hard: false, next: 0 }

describe('dice', () => {
  test('two, and one more for each good reason', () => {
    expect(diceFor(hand)).toBe(2)
    expect(diceFor({ ...hand, good: true })).toBe(3)
    expect(diceFor({ ...hand, good: true, prop: true, help: true })).toBe(5)
    expect(diceFor({ ...hand, hard: true })).toBe(1)
  })
  test('there’s always one to throw, and never more than six', () => {
    expect(diceFor({ ...hand, hard: true, next: -2 })).toBe(1)
    expect(diceFor({ good: true, prop: true, help: true, hard: false, next: 2 })).toBe(6)
  })
  test('none goes wrong, one costs, two works', () => {
    expect(tierOf(['goat', 'blank'])).toBe('wrong')
    expect(tierOf(['star', 'goat', 'blank'])).toBe('but')
    expect(tierOf(['star', 'star'])).toBe('yes')
  })
  test('all together: everybody, half of you, fewer', () => {
    const yes: Face[] = ['star', 'blank'], no: Face[] = ['blank', 'goat']
    expect(tierOfAll([yes, yes, yes])).toBe('yes')
    expect(tierOfAll([yes, yes, no])).toBe('but')
    expect(tierOfAll([yes, no])).toBe('but')
    expect(tierOfAll([yes, no, no])).toBe('wrong')
  })
  test('the faces come up as often as they should', () => {
    const { random } = seeded(5, 0)
    const all = throwDice(60_000, random)
    for (const [face, share] of [['star', 1 / 2], ['blank', 1 / 3], ['goat', 1 / 6]] as const) expect(Math.abs(all.filter(f => f === face).length / all.length - share)).toBeLessThan(0.01)
    expect(FACES.length).toBe(6)
  })
  test('rolling the blanks again leaves the rest alone', () => {
    const again = rollBlanksAgain(['star', 'blank', 'goat', 'blank'], () => 0)
    expect(again).toEqual(['star', 'star', 'goat', 'star'])
  })
  test('a saved game goes on with the same dice', () => {
    const a = seeded(99, 0), first = throwDice(7, a.random), rest = throwDice(7, a.random)
    const b = seeded(99, 0); throwDice(7, b.random)
    expect(throwDice(7, seeded(99, b.at()).random)).toEqual(rest)
    expect(first).not.toEqual(rest)
  })
  test('two parts for each way', () => { for (const w of WAYS) expect(ROLES.filter(r => ROLE_CARDS[r].way === w).length).toBe(2) })
})

describe('what an adventure may ask about', () => {
  const known = (flags: string, clock = 0, players = 4): Known => ({ has: f => flags.split(' ').includes(f), clock, players })
  test.each([
    ['soup', 'soup', true], ['soup', '', false], ['!soup', '', true], ['a & !b | c', 'a b', false], ['a & !b | c', 'a b c', true],
    ['2 of (a, b, c)', 'a c', true], ['2 of (a, b, c)', 'c', false], ['(a | b) & c', 'a', false], ['past.kept', 'past.kept', true],
  ])('%p, knowing %p', (cond, flags, yes) => { expect(holds(cond, known(flags))).toBe(yes) })
  test('the clock and the table', () => {
    expect(holds('clock >= 5', known('', 5))).toBe(true)
    expect(holds('clock < 5 & players > 2', known('', 5))).toBe(false)
    expect(holds(undefined, known(''))).toBe(true)
  })
  test.each(['a &', '(a', '2 of a', 'clock =', 'a b'])('%p is a mistake, not a no', cond => { expect(() => holds(cond, known('a b'))).toThrow() })
})

describe('words', () => {
  test('what people type becomes one tidy line', () => {
    expect(clean('  Sam\n<b>the</b>\u202e great ', 20)).toBe('Sam b the /b great')
    expect(clean('🦔🐐🫖🍋', 3)).toBe('🦔🐐🫖')
    expect(clean('x'.repeat(50), 14)).toHaveLength(14)
    expect(tidyAnswer(' “Eleven left shoes.” ')).toBe('Eleven left shoes')
  })
  test('nobody can write a name into the story’s own blanks', () => { expect(clean('{goat}', 14)).toBe('goat') })
  test('answers go into the sentence', () => {
    expect(fill('Its name is {goat}.', { goat: 'Gerald' })).toBe('Its name is Gerald.')
    expect(fill('They shout “{lines}”.', { lines: ['Teeth!', 'Louder!', 'Now!'] })).toBe('They shout “Teeth!”, “Louder!” and “Now!”.')
    expect(fill('“{lines.any}”', { lines: ['Teeth!', 'Now!'] })).toBe('“Teeth!”')
    expect(fill('{goat} ate it. “{goat}!” {goat} looks at {goat}.', { goat: 'my other hat' })).toBe('My other hat ate it. “My other hat!” My other hat looks at my other hat.')
  })
  test('a line is short enough to read from a sofa', () => {
    const text = 'Mr Sprake looks at you. He looks at the goat. “Which of you,” he says, “is the hero?” Nobody moves. Then everybody else takes one step back, all at once, and there you are, on your own, in the light.'
    const all = lines(text)
    expect(all.join(' ')).toBe(text)
    for (const l of all) expect(l.length).toBeLessThanOrEqual(150)
  })
  test('a paragraph is said only when it’s true', () => {
    expect(paragraphs(['Always.', { if: 'a', say: 'With a.', else: 'Without.' }, { if: 'b', say: 'With b.' }], { has: f => f === 'b', clock: 0, players: 2 }, {})).toEqual(['Always.', 'Without.', 'With b.'])
  })
})
