// Whole evenings told aloud: that every line is said, and soon, that the words keep step, and that a voice which isn't
// well holds nobody up.
import { expect, test } from 'bun:test'
import { breath, evening, SWIFT, type Engine, type Line } from './aloud'
import { TAKES } from './standin'

const late = (lines: Line[], ms: number) => lines.filter(l => l.wait > ms).map(l => [l.wait, l.text])
const silent = (lines: Line[]) => lines.filter(l => !l.said).map(l => l.text)
/** How long after a sentence is heard it's read, in seconds. Before it, where it's less than nothing. */
const behind = (l: Line) => l.parts.slice(1).map((_, i) => {
  let at = l.parts.slice(0, i + 1).join('').length
  while (at < l.text.length && breath(l.text, (at + 0.5) / l.text.length)) at++
  return l.shown[i + 1]! - l.sound! - at * TAKES.plays / 1000
})

test.each(['dragon', 'house', 'duchess'])('%s: every line is said, within a second, and no joke is read before it’s heard', async story => {
  const { lines, gaps, finished } = await evening(story)
  expect(finished).toBe(true)
  expect(lines.length).toBeGreaterThan(150)
  expect(lines.some(l => l.model)).toBe(true)
  expect(silent(lines)).toEqual([])
  expect(late(lines, 1000)).toEqual([])
  expect(gaps).toEqual([])
  const off = lines.flatMap(behind)
  expect(Math.min(...off)).toBeGreaterThan(-0.15)
  expect(Math.max(...off)).toBeLessThan(0.4)
}, 60_000)

test('every line is said where a voice sends nothing until all of it is there, and where people skip', async () => {
  for (const how of [{ streams: false }, { skips: 0.3 }, { streams: false, skips: 0.3 }]) {
    const { lines, finished } = await evening('house', how)
    expect([how, finished, silent(lines), late(lines, 3500)]).toEqual([how, true, [], []])
    // What could be known is there in time. What the storyteller writes, and what comes of a choice, couldn't.
    if (!how.skips) expect(late(lines, 1000).length).toBeLessThan(15)
  }
}, 60_000)

test('a voice slower than it plays is read along with, as far as it gets', async () => {
  const { lines, finished } = await evening('duchess', { engine: text => [{ at: text.length * 90, seconds: text.length * 0.06 }] })
  expect(finished).toBe(true)
  expect(late(lines, 1600)).toEqual([])
  expect(silent(lines).length).toBeLessThan(lines.length / 2)
}, 60_000)

/** As quick as any for a while, and then this is what becomes of a line. */
const dies = (then: (all: ReturnType<Engine>) => ReturnType<Engine>): Engine => { let n = 0; return text => n++ < 60 ? SWIFT(text) : then(SWIFT(text)) }
test.each([
  ['never begins a line', () => [{ at: Infinity, seconds: 0 }]],
  ['stops for good in the middle of one', (all: ReturnType<Engine>) => [...all.slice(0, Math.floor(all.length * 0.6)), { at: Infinity, seconds: 0 }]],
  ['has nothing to say after twenty seconds, each time', () => [{ at: 20_000, seconds: 0 }]],
])('a quick voice that %s holds the evening up once, for a few seconds', async (_, then) => {
  const { lines, finished } = await evening('dragon', { engine: dies(then) })
  expect(finished).toBe(true)
  expect(silent(lines).length).toBeGreaterThan(50)
  expect(late(lines, 1600).length).toBeLessThan(2)
  expect(late(lines, 4100)).toEqual([])
}, 60_000)
