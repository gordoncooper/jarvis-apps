// The model tells; it never decides. What it's asked is small and gives nothing away, and what it
// answers is checked a sentence at a time.
import { describe, expect, test } from 'bun:test'
import { adventures } from '../src/adventures'
import type { Engine } from '../src/game/engine'
import type { Job } from '../src/game/state'
import { judge } from '../src/story/fallback'
import { outcomes } from '../src/game/check'
import { naming } from '../src/game/text'
import { goodChoice, refuse, sentences } from '../src/story/guard'
import { Reader } from '../src/story/parse'
import { guarded, promptFor } from '../src/story/prompts'
import { events } from '../src/io/model'
import { company, EASY, evening, play } from './players'

function inTheMiddle(adventure = 'dragon', act = 0): Engine {
  const g = at(adventure, x => x.e.act === act)
  // As if everybody had come into it by then.
  g.e.met = Object.keys(g.a.people)
  return g
}
/** With the light on somebody, in the first scene that will do. */
function at(adventure: string, yes: (g: Engine) => boolean, seed = 7): Engine {
  const clock = { t: 0 }, g = company(['Sam', 'Ana', 'Theo', 'Bea'], () => clock.t)
  g.begin(adventure, 'family', seed)
  play(g, clock, seed, { ...EASY, ideas: 0 }, undefined, undefined, x => x.stage?.at === 'choosing' && x.stage.kind === 'spot' && yes(x))
  expect(g.stage?.at).toBe('choosing')
  return g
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

describe('what hasn’t happened yet', () => {
  const street = () => at('dragon', g => g.beat()?.id === 'stretcher'), crate = () => at('dragon', g => g.beat()?.id === 'goose')
  test('Bishop is left out until his crate is carried in', () => {
    for (const s of ['But the goose Bishop took a bite.', 'The goose never lost.', 'Bishop looks at you, sideways.']) {
      expect([s, refuse(s, street())]).toEqual([s, 'brings in Bishop too soon'])
      expect([s, refuse(s, crate())]).toEqual([s, undefined])
    }
    // Osk and the Mayor are there from the first line.
    expect(refuse('Osk writes that down, and the Mayor claps, once.', street())).toBeUndefined()
  })
  test('unless he was somebody’s idea', () => {
    const g = street(), pid = (g.stage as { pid: string }).pid
    g.tap(pid, { do: 'idea', text: 'I ask if anybody has a goose', turn: g.e.turn })
    expect(refuse('Nobody will own up to a goose.', g)).toBeUndefined()
  })
  test('the storyteller hears of nobody before the table does', () => {
    expect(promptFor(street(), { id: 'x', kind: 'judge', pid: 'p1', idea: 'I bow' }).system).not.toMatch(/Bishop|goose|Pim|Nan Bunting/)
    expect(promptFor(crate(), { id: 'x', kind: 'judge', pid: 'p1', idea: 'I bow' }).system).toContain('Bishop (a goose that has never lost)')
    let asked = 0, later = 0
    for (const id of Object.keys(adventures)) for (let seed = 1; seed <= 25; seed++) evening(id, 2 + seed % 5, seed, 'family', { ...EASY, ideas: 0.5 }, undefined, (j, g) => {
      const q = promptFor(g, j), [now, then] = q.user.split('“choices”: this part alone')
      asked++
      if (then) { later++; expect(then).toContain('None of it has happened yet') }
      const said = `${q.system}\n${j.kind === 'judge' ? now!.replace(j.idea, '') : now!.replace(/Straight after you the narrator says:.*/, '')}`
      for (const p of g.strangers()) expect([id, g.beat()?.id, j.kind, p.name, naming(p).test(said)]).toEqual([id, g.beat()?.id, j.kind, p.name, false])
      if (j.kind === 'judge') g.judged(j.id, { say: 'You try it.', way: 'warm' }); else if (j.kind === 'outcome') g.storyDone(j.id, {})
    })
    expect(asked).toBeGreaterThan(700)
    expect(later).toBeGreaterThan(200)
  })
  test('and the choice for the next scene may be about whoever is in it', () => {
    const g = street(), next = g.peek()!
    expect(next.beat.id).toBe('goose')
    expect(goodChoice('Bow to the goose', g, next.p?.id)).toBe('Bow to the goose')
    expect(goodChoice('Ask Pim what she thinks', g, next.p?.id)).toBeUndefined()
  })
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
    ['The dragon eats Theo.', /kills/],
    ['The dragon swallows Ana whole.', /kills/],
    ['Pim falls off the ledge and is never seen again.', /does away/],
    ['The baker chokes and stops breathing.', /does away/],
    ['Mr Sprake arrests Theo and takes him away.', /does away/],
    ['Theo leaves the company for good.', /does away/],
    ['The dragon burns the village to the ground.', /does away/],
    ['The dragon bites off your arm.', /hurts/],
    ['Ana breaks her arm.', /hurts/],
    ['The Mayor hands Sam a golden key.', /hands something out/],
    ['Osk gives Ana his best hammer.', /hands something out/],
    ['Theo gets a sword from the baker.', /hands something out/],
    ['Nan slips a key into Sam’s hand.', /hands something out/],
    ['A tall stranger walks out of the crowd.', /stranger/],
    ['Three soldiers ride into the street.', /stranger/],
    ['“You stupid arse,” says the Mayor.', /table/],
    ['“Bollocks to that,” says Osk.', /table/],
    ['The Mayor tells you to go to hell.', /table/],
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
test('an idea with somebody in it brings in that somebody, and nobody else', () => {
  const g = inTheMiddle()
  g.e.ideas = ['I give the dragon a mirror and ask for a wizard']
  for (const s of ['A tall stranger walks out of the crowd.', 'Three soldiers ride into the street.']) expect([s, refuse(s, g)]).toEqual([s, 'brings in a stranger'])
  expect(refuse('A wizard comes out of the bakery, chewing.', g)).toBeUndefined()
  g.e.ideas = []
  expect(refuse('A wizard comes out of the bakery, chewing.', g)).toBe('brings in a stranger')
})

test('late at night a stranger may come to a bad end, but nobody anybody knows', () => {
  const g = inTheMiddle()
  g.e.tone = 'midnight'
  expect(refuse('The last man who tried it drowned.', g)).toBeUndefined()
  expect(refuse('Nan Bunting drowned in the well.', g)).toBe('kills somebody')
})

test('what somebody has just thought of is known, whoever it’s about', () => {
  for (const [idea, told] of [
    ['I sing Happy Birthday to it', 'You sing Happy Birthday, all the way through, to a dragon.'], ['i do my elvis impression', 'You do Elvis, hips and all, and the goat looks away.'],
    ['I pretend to be Father Christmas', 'You are Father Christmas, and you’ve brought your own beard.'], ['we all do the macarena', 'Everybody does the Macarena, more or less at the same time.'],
    ['I whistle for my dog Biscuit', 'You whistle for Biscuit, and wait.'], ['Ask it if it knows Kevin', '“Do you know Kevin?” you ask.'],
    ['I dress up as a wizard', 'A wizard walks out from behind the wagon, and it’s you.'],
  ] as const) {
    const g = inTheMiddle(), pid = (g.stage as { pid: string }).pid
    expect(refuse(told, g)).toBeDefined()
    g.tap(pid, { do: 'idea', text: idea, turn: g.e.turn })
    expect([told, refuse(told, g)]).toEqual([told, undefined])
  }
})
test('one of you may be called anything', () => {
  for (const [story, name] of [['dragon', 'Willow'], ['dragon', 'Dick'], ['duchess', 'Philippa'], ['house', 'Dilly']] as const) {
    const g = inTheMiddle(story)
    expect(refuse(`${name} takes a deep breath, and goes in.`, g)).toBeDefined()
    g.cast[0]!.name = name
    expect([name, refuse(`${name} takes a deep breath, and goes in.`, g)]).toEqual([name, undefined])
    // But nothing happens to a Willow that doesn't happen to anybody else.
    expect(refuse(`The dragon eats ${name}.`, g)).toBe('kills somebody')
  }
})
test('and it can say most of what we’d have written ourselves', () => {
  let n = 0, no = 0
  for (const id of Object.keys(adventures)) {
    const g = inTheMiddle(id, 1)
    g.e.flags.push(...g.a.guards.map(x => x.until))
    for (const b of g.a.acts.flatMap(x => x.beats)) if (b.kind === 'spot') for (const o of outcomes(b)) if (!o.do?.some(d => /^(gain|lose)/.test(d))) for (const s of g.said(o.say).flatMap(sentences)) { n++; if (refuse(s, g)) no++ }
  }
  expect(n).toBeGreaterThan(1500)
  expect(no / n).toBeLessThan(0.025)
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
