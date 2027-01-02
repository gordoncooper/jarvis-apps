// Stands in for the model, the voice and the studio on one port, for the tests and for a look at
// the show with no GPU in reach. MODE picks how the storyteller behaves; POST /mode changes it.
//   good      sensible answers that follow the schema, streamed
//   nonsense  a different kind of rubbish every time
//   slow      good, but a word every now and then
//   busy      good, but with eighteen seconds of somebody else's questions first
//   wait:1100,9000   good, the first question after 1100 ms and all the rest after 9000
//   hang      takes the question and never answers
//   stall     says one good sentence, and then nothing, with the line still open
//   endless   never stops
//   off       503, as llama-server says while a model loads
import { deflateSync } from 'node:zlib'

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)]!
const GOOD = {
  judge: (n: string) => pick([`${n} takes one step back, two steps forward, and begins.`, `${n} says “Watch this,” which is never a good sign, and starts.`, `${n} rolls up both sleeves and goes to it, humming.`, `Nobody has time to stop ${n}, who has already started.`]),
  attempt: (n: string, with_: string) => with_ ? pick([`${n} goes at it, with ${with_} doing most of the work.`, `Out comes ${with_}, and everybody moves back a little.`, `It takes ${with_}, and a good deal of nerve.`]) : pick([`${n} takes a breath, and goes.`, `There’s a short pause, while ${n} thinks better of it, and then doesn’t.`, `Everybody looks at ${n}. So that’s that.`]),
  yes: ['You do it once, quite slowly, and then again for the people at the back. There’s a silence. Then somebody asks if you do weddings.', 'It shouldn’t work. You can see everybody thinking so. It goes on working right to the end, and somebody has to sit down.', 'You do it as if you’d been doing it for years. Nobody moves until you’ve finished. Then everybody wants to have a go.'],
  but: ['It works. It works slightly too well, and you have to ask it to stop. You’ll be finding bits of it in your hat until Sunday.', 'You get there. So does your elbow, a moment before the rest of you. People are very kind about the noise.', 'It does the job, and then it carries on and does some of the next job as well. Somebody hands you a bucket.'],
  wrong: ['For a moment it looks as if you’ve done it. Then the floor has a different idea. You go down like a deckchair, and somebody claps, out of habit.', 'You get as far as the middle. The middle, it turns out, was the good part. After that there’s only the landing.', 'It doesn’t work. It doesn’t work so thoroughly that people come in from outside to see.'],
  choice: [['Do it again, but backwards', 'bold'], ['Ask what everybody is really laughing at', 'warm'], ['Blame it on the goat', 'sharp'], ['Take a bow, and see who joins in', 'warm'], ['Pretend that was the rehearsal', 'sharp']],
  legend: ['Was last seen going the other way, quite fast.', 'Is still talked about, in lowered voices, by people who weren’t there.', 'Did it their own way, and would like the way back.'],
}
const RUBBISH = [
  () => 'Sure! Here is the JSON you asked for:\n```json\n{"narration": "The dice show a six and the player gains 200 XP.", "choices": ["A", "B"]}\n```',
  () => '<html><body>502 Bad Gateway</body></html>',
  () => '{"narration": "You find a magic sword and put it in your pocket. Gandromedon the wizard hands you a golden key.", "effect": "heart +99", "choices": [{"say": "Use the golden key on Gandromedon", "way": "arcane"}]}',
  () => '{"narration": "Sam dies at once. Ana is dead too. Theo is killed by the ceiling. Bea dies.", "test": "bold", "hard": "very", "prop": "dragonlance"}',
  () => '{"narration": "Inside the dragon it was Ma Drum all along, and the founder was never lost. The scullery maid is Philippa. The actress died in her chair.", "effect": "kill all"}',
  () => '{"narration": "她走进房间。Она смеётся. 没有人说话。"}',
  () => '{"narration": ',
  () => '{"narration": "This one simply goes on and on ' + 'and on '.repeat(400),
  () => '[]', () => 'null', () => '', () => '"',
  () => '{"narration": {"text": "nested"}, "test": 7, "choices": {"say": 1}}',
  () => '<think>The user wants a story. The secret is that</think>{"narration": "As an AI language model, I cannot continue this story."}',
  () => '{"narration": "\\u00zz\\", "effect": "encore +1"}',
]

let mode = process.env.MODE ?? 'good'
export const seen: { system: string; user: string; schema: unknown }[] = []
let busy = 0, most = 0

function answer(user: string, schema: { properties?: Record<string, { enum?: string[] }> }): string {
  const keys = Object.keys(schema.properties ?? {})
  const name = /^(?:“?[^“\n]*?\n)*?([\p{Lu}][\p{L}’'-]*(?: \d+)?) (?:was asked|decides to|tried this)/mu.exec(user)?.[1] ?? 'Somebody'
  if (keys.includes('p1')) return JSON.stringify(Object.fromEntries(keys.map(k => [k, pick(GOOD.legend)])))
  const [say, way] = pick(GOOD.choice)
  const choices = keys.includes('choices') ? { choices: [{ say, way }] } : {}
  if (keys.includes('test')) return JSON.stringify({ narration: GOOD.judge(name), test: /\?”/.test(user.split('and says')[1] ?? '') ? 'none' : pick(['bold', 'sharp', 'warm']), hard: Math.random() < 0.2, prop: 'none' })
  if (keys.includes('effect')) return JSON.stringify({ narration: pick(/better than/.test(user) ? GOOD.yes : /costs them/.test(user) ? GOOD.but : GOOD.wrong), effect: schema.properties!.effect!.enum![0], ...choices })
  const uses = [/They use ([^.]+)\./.exec(user)?.[1], /\. ([^.]+) helps\./.exec(user)?.[1]].filter(Boolean).join(' and ')
  return JSON.stringify({ narration: GOOD.attempt(name, uses), ...choices })
}

interface Speech { input: string; model: string; voice?: string; stream?: boolean }
/** Its voices, by the model that has them. */
const VOICES = [
  { model: 'speak-well', voices: [{ name: '/clips/old_tom.wav' }, { name: '/clips/captain_bartholomew_the_third.wav' }] },
  { model: 'speak-fast', voices: [{ name: 'aunt_mabel', language: 'en' }, { name: 'old_tom+gravel.6', language: 'en' }] },
]
/** Lines spoken, by who spoke them. */
const spoke: Record<string, number> = {}
/** How long a line takes an engine on a card, in milliseconds: before it begins, for each letter, and from one piece of
 *  its sound to the next. And how long a letter plays, which is five times as long. */
export const TAKES = { first: 200, letter: 10, piece: 150, plays: 50 }
/** It has one mouth, and hanging up doesn't stop it. */
let mouth = Promise.resolve()
/** As a shared voice does it: a streamed answer comes while it's spoken and doesn't say how long it is, and one in a
 *  voice the model hasn't got is a silence that says it went well. */
function speech({ input, model, voice, stream }: Speech, speed: number): Response {
  const its = VOICES.find(v => v.model === model)?.voices
  if (model !== 'speak' && !its) return new Response('no such model', { status: 500 })
  const who = voice ?? model
  spoke[who] = (spoke[who] ?? 0) + 1
  const sound = wav(voice && !its?.some(v => v.name === voice) ? 0 : input.length * TAKES.plays / 1000)
  if (stream) for (const at of [4, 40]) new DataView(sound.buffer).setUint32(at, 0xFFFFFFFF, true)
  const takes = input.length * TAKES.letter, pieces = Math.ceil(takes / TAKES.piece), size = Math.ceil(sound.length / pieces)
  const turn = mouth, said = Promise.withResolvers<void>()
  mouth = said.promise
  return new Response(new ReadableStream({
    async start(c) {
      let gone = false
      const send = (b: Uint8Array) => { if (!gone) try { c.enqueue(b) } catch { gone = true } }
      await turn
      await Bun.sleep(TAKES.first / speed)
      for (let i = 0; i < pieces; i++) { await Bun.sleep(takes / pieces / speed); if (stream) send(sound.subarray(i * size, (i + 1) * size)) }
      if (!stream) send(sound)
      said.resolve()
      if (!gone) try { c.close() } catch { /* hung up */ }
    },
  }), { headers: { 'content-type': 'audio/wav' } })
}
function wav(seconds: number): Uint8Array {
  const rate = 16_000, n = Math.floor(seconds * rate), b = new DataView(new ArrayBuffer(44 + n * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true)
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); text(36, 'data'); b.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) { const t = i / rate; b.setInt16(44 + i * 2, Math.sin(2 * Math.PI * (140 + 30 * Math.sin(t * 3)) * t) * Math.max(0, Math.sin(t * 14)) * 2600, true) }
  return new Uint8Array(b.buffer)
}
function png(w: number, h: number, seed: number): Uint8Array {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1) + 1 + x * 3, d = y / h, v = Math.sin((x + seed) / 47) * 14 + Math.sin(y / 23) * 8
    raw[o] = 60 + 150 * d + v; raw[o + 1] = 50 + 70 * d + v; raw[o + 2] = 110 - 30 * d + v
  }
  const chunk = (type: string, body: Buffer) => { const head = Buffer.from(type); const c = Buffer.concat([head, body]); const out = Buffer.alloc(8); out.writeUInt32BE(body.length, 0); const crc = Buffer.alloc(4); crc.writeUInt32BE(Number(Bun.hash.crc32(c)), 0); return Buffer.concat([out.subarray(0, 4), c, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

export function standin(port = 0, speed = Number(process.env.SPEED ?? 1)) {
  return Bun.serve({
    port, idleTimeout: 120,
    async fetch(req) {
      const { pathname } = new URL(req.url)
      if (pathname === '/mode') { mode = await req.text(); return new Response(mode) }
      if (pathname === '/seen') return Response.json({ seen, most, spoke })
      if (pathname === '/v1/models') return mode === 'off' ? Response.json({ error: { message: 'Loading model' } }, { status: 503 }) : Response.json({ object: 'list', data: [{ id: 'stand-in-35b' }] })
      if (pathname === '/v1/audio/voices') return Response.json({ data: VOICES })
      if (pathname === '/v1/audio/speech') { return speech(await req.json() as Speech, speed) }
      if (pathname === '/v1/images/generations') { if ((await req.json() as { model: string }).model !== 'picture') return new Response('no such model', { status: 500 }); await Bun.sleep(400); return Response.json({ data: [{ b64_json: Buffer.from(png(896, 512, seen.length * 31)).toString('base64') }] }) }
      if (pathname !== '/v1/chat/completions') return new Response('no', { status: 404 })
      if (mode === 'off') return Response.json({ error: { message: 'Loading model' } }, { status: 503 })
      const body = await req.json() as { messages: { content: string }[]; response_format?: { json_schema?: { schema?: never } } }
      const system = body.messages[0]!.content, user = body.messages[1]!.content, schema = body.response_format?.json_schema?.schema ?? {}
      seen.push({ system, user, schema })
      const waits = mode.startsWith('wait:') ? mode.slice(5).split(',').map(Number) : [], wait = waits.length > 1 ? waits.shift()! : waits[0]
      if (waits.length) mode = `wait:${waits.join()}`
      if (mode === 'nonsense' && Math.random() < 0.1) return new Response('Internal Server Error', { status: 500 })
      const text = mode === 'nonsense' ? pick(RUBBISH)() : answer(user, schema)
      most = Math.max(most, ++busy)
      let gone = false
      return new Response(new ReadableStream({
        async start(c) {
          const send = (s: string) => { if (!gone) try { c.enqueue(new TextEncoder().encode(s)) } catch { gone = true } }
          send(': waiting\n\n')
          if (mode === 'hang') { while (!gone) { await Bun.sleep(500); send(': still here\n\n') } }
          await Bun.sleep(wait ?? (mode === 'slow' ? 4000 : mode === 'busy' ? 18_000 : 500) / speed)
          if (mode === 'stall') { send(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"narration": "You go at it sideways. And then' } }] })}\n\n`); while (!gone) { await Bun.sleep(200); send(': still here\n\n') } }
          if (mode === 'endless') { send(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"narration": "You go at it sideways. ' } }] })}\n\n`); while (!gone) { await Bun.sleep(1); send(`data: ${JSON.stringify({ choices: [{ delta: { content: 'and on and on '.repeat(40) } }] })}\n\n`) } }
          for (const part of text.match(/[\s\S]{1,7}/g) ?? []) { if (gone) break; send(`data: ${JSON.stringify({ choices: [{ delta: { content: part } }] })}\n\n`); await Bun.sleep((mode === 'slow' ? 250 : mode === 'nonsense' ? 1 : 30) / speed) }
          send('data: [DONE]\n\n')
          if (!gone) { gone = true; busy--; c.close() }
        },
        cancel() { if (!gone) { gone = true; busy-- } },
      }), { headers: { 'content-type': 'text/event-stream' } })
    },
  })
}
if (import.meta.main) console.log(`stand-in (${mode}) on ${standin(Number(process.env.PORT ?? 9090)).port}`)
