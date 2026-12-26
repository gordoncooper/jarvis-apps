// The model tells; it never decides. What it's asked is small and gives nothing away, and what it
// answers is checked a sentence at a time.
import { describe, expect, test } from 'bun:test'
import { adventures } from '../src/adventures'
import type { Engine } from '../src/game/engine'
import type { Job } from '../src/game/state'
import { judge } from '../src/story/fallback'
import { goodChoice, refuse } from '../src/story/guard'
import { Reader } from '../src/story/parse'
import { guarded, promptFor } from '../src/story/prompts'
import { events } from '../src/io/model'
import { company, EASY, evening, play } from './players'

function inTheMiddle(adventure = 'dragon', act = 0): Engine {
  const clock = { t: 0 }, g = company(['Sam', 'Ana', 'Theo', 'Bea'], () => clock.t)
  g.begin(adventure, 'family', 7)
  return play(g, clock, 7, EASY, undefined, undefined, x => x.e.act === act && x.stage?.at === 'choosing' && x.stage.kind === 'spot').g
}

test('every question it’s asked, in whole evenings, is short and spoils nothing', () => {
  const kinds = new Set<string>()
  let longest = 0
  for (const id of Object.keys(adventures)) for (let seed = 1; seed <= 5; seed++) evening(id, 6, seed, 'family', { ...EASY, ideas: 0.7 }, undefined, (j: Job, g: Engine) => {
    const q = promptFor(g, j), text = `${q.system}\n${q.user}`
    kinds.add(j.kind)
    longest = Math.max(longest, text.length)
    expect(text).not.toMatch(/undefined|\{\w+\}|\[object/)
    for (const w of guarded(g)) expect([j.kind, w, new RegExp(`\\b${w}\\b`, 'i').test(j.kind === 'judge' ? text.replace(j.idea, '') : text)]).toEqual([j.kind, w, false])
    for (const p of g.cast) expect(text).not.toContain(g.said(g.a.secrets[p.role].say)[0]!)
    if (j.kind === 'judge') g.judged(j.id, { say: 'You try it.', way: 'warm' }); else if (j.kind === 'outcome') g.storyDone(j.id, {})
  })
  expect([...kinds].sort()).toEqual(['attempt', 'judge', 'legends', 'outcome'])
  // About a thousand tokens, so an eight-billion-parameter model on a small card answers in seconds.
  expect(longest).toBeLessThan(4200)
})

describe('a sentence nobody will hear', () => {
  const g = inTheMiddle()
  test.each([
    ['Gandromedon the Wise steps out of the hedge.', /nobody knows/],
    ['Sam rolls a six and wins.', /game/],
    ['Sam finds a golden key under the mat.', /hands something out/],
    ['Ana picks up a silver whistle.', /hands something out/],
    ['Ana dies at once.', /kills/],
    ['The dragon is dead, and so is the Mayor, who had come to watch.', /kills/],
    ['Osk kills Pim with a hammer.', /kills/],
    ['Pim hangs himself in the barn.', /kills/],
    ['You kill the Mayor.', /kills/],
    ['Ana is out cold.', /hurts/],
    ['“Keep this,” says Osk, and he smiles.', /hands/],
    ['Osk passes you the hammer.', /hands/],
    ['You lose your rope down the well.', /takes/],
    ['The goat eats your rope.', /takes/],
    ['The founder was here all along.', /gives away/],
    ['As an AI language model, I can’t.', /game/],
    ['她走进房间。', /language/],
    ['You smash his skull, and there’s blood everywhere.', /table/],
    ['And '.repeat(60) + 'so on.', /long/],
    ['...', /empty/],
  ])('%p', (s, why) => { expect(refuse(s, g)).toMatch(why) })
})
test.each([
  'You take a breath, and go.', 'Sam holds the lantern up. Nothing happens, quite slowly.', 'Mr Sprake writes that down.', '“Teeth,” says Nan Tallow.', 'Your hat comes off, and doesn’t come back.', 'You roll the cheese down the table.', 'You swing the rope round twice, and the Mayor sits down.', 'You pick up the bowl in both hands, close your eyes, and drink.',
])('but this one is fine: %p', s => { expect(refuse(s, inTheMiddle())).toBeUndefined() })

test('it may say what the company is called, whatever that is', () => {
  const g = inTheMiddle()
  g.c.vars.company = 'The Threadbare Players'
  expect(refuse('The Threadbare Players take a bow.', g)).toBeUndefined()
  g.c.vars.goat = 'Death'
  expect(refuse('Death looks at you, and chews.', g)).toBeUndefined()
})
test('late at night a stranger may come to a bad end, but nobody anybody knows', () => {
  const g = inTheMiddle()
  g.e.tone = 'midnight'
  expect(refuse('The last man who tried it drowned.', g)).toBeUndefined()
  expect(refuse('Nan Bunting drowned in the well.', g)).toBe('kills somebody')
})

test('an extra choice only uses what its player has', () => {
  const g = inTheMiddle()
  const lead = g.cast.find(p => p.role === 'lead')!.id, other = g.cast.find(p => p.role === 'stagehand')!.id
  expect(goodChoice('Salute with the wooden sword', g, lead)).toBe('Salute with the wooden sword')
  expect(goodChoice('Salute with the wooden sword', g, other)).toBeUndefined()
  expect(goodChoice('I could ask the goat what it thinks.', g, other)).toBe('Ask the goat what it thinks')
  for (const bad of ['', 'Go', 7, undefined, 'x'.repeat(90), 'Roll the dice again', 'Ask Gandromedon the Wise', 'Kill the Mayor']) expect(goodChoice(bad, g, lead)).toBeUndefined()
})

describe('reading an answer as it comes', () => {
  const read = (text: string, size = 3) => { const r = new Reader(), said: string[] = []; for (let i = 0; i < text.length; i += size) said.push(...r.push(text.slice(i, i + size))); return { said, fields: r.fields() } }
  test('a sentence at a time, whatever the pieces', () => {
    const text = JSON.stringify({ narration: 'Mr. Sprake nods. “Well,” he says, “that’s new.” Nobody\nclaps.', effect: 'next easier' })
    for (const size of [1, 2, 7, 500]) {
      const { said, fields } = read(text, size)
      expect(said).toEqual(['Mr. Sprake nods.', '“Well,” he says, “that’s new.”', 'Nobody claps.'])
      expect(fields.effect).toBe('next easier')
    }
  })
  test('the first sentence is out before the last brace', () => { expect(new Reader().push('{"narration": "One thing. Another th')).toEqual(['One thing.']) })
  test('thinking out loud isn’t the story', () => { expect(read('<think>{"narration": "No."}</think>{"narration": "Yes, this."}').said).toEqual(['Yes, this.']) })
  test.each(['', 'null', '[]', '{"narration": ', '{"narration": {"text": "x"}}', '"', '<html>502</html>', '{"narration": "\\u00zz\\"'])('nonsense says nothing: %p', t => { expect(read(t).said).toEqual([]) })
  test('a broken end still gives up its simple fields', () => { expect(read('{"narration": "Yes.", "test": "warm", "hard": true, "pro').fields).toMatchObject({ test: 'warm', hard: true }) })
})

test('a stream of events: thinking and comments passed over, errors not', async () => {
  const stream = (...parts: string[]) => new Response(parts.join('')).body!
  const all = async (s: ReadableStream<Uint8Array>) => { let t = ''; for await (const x of events(s)) t += x; return t }
  expect(await all(stream(': waiting\n\n', 'data: {"choices":[{"delta":{"reasoning_content":"hm"}}]}\n\n', 'data: {"choices":[{"delta":{"content":"a"}}]}\n', 'data: broken\n', 'data: {"choices":[{"delta":{"content":"b"}}]}\n', 'data: [DONE]\n', 'data: {"choices":[{"delta":{"content":"c"}}]}\n'))).toBe('ab')
  expect(all(stream('data: {"error":{"message":"out of slots"}}\n'))).rejects.toThrow('out of slots')
})

test('with no storyteller at all, an idea still counts', () => {
  const g = inTheMiddle(), p = g.cast[0]!
  expect(judge(g, p.id, 'I sing it a lullaby').way).toBe('warm')
  expect(judge(g, p.id, 'I hide behind the goat and pretend to be a hedge').way).toBe('sharp')
  expect(judge(g, p.id, 'I charge at it with my wooden sword')).toMatchObject({ way: 'bold', prop: 'prop' })
  expect(judge(g, p.id, 'blancmange').way).toBe('bold')
})
