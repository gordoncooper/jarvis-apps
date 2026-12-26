// The server itself, over real sockets: what it serves, and the design's proof: four scripted
// players through a whole evening against a stand-in, with drops, two people acting at once, a
// storyteller that turns to nonsense, and the server stopped and started halfway.
import { afterAll, beforeAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = import.meta.dir, data = mkdtempSync(join(tmpdir(), 'game-night-server-'))
const free = () => { const s = Bun.serve({ port: 0, fetch: () => new Response() }), p = s.port!; void s.stop(true); return p }
const PORT = free(), STAND = free(), base = `http://localhost:${PORT}`
const run = (file: string, env: Record<string, string>) => Bun.spawn([process.execPath, join(here, file)], { env: { ...process.env, QUIET: '1', SPEED: '25', ...env }, stdout: 'ignore', stderr: 'inherit' })
const up = async (url: string) => { for (let i = 0; i < 100; i++) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await Bun.sleep(50) } throw new Error(`${url} never came up`) }
const serve = () => run('fast.ts', { PORT: String(PORT), DATA_DIR: data, MODEL: `localhost:${STAND}`, VOICE: '', STUDIO: 'studio.invalid' })
let standin: Bun.Subprocess, server: Bun.Subprocess

beforeAll(async () => {
  standin = run('standin.ts', { PORT: String(STAND) })
  server = serve()
  await up(`http://localhost:${STAND}/v1/models`)
  await up(`${base}/healthz`)
})
afterAll(async () => { server.kill(); standin.kill(); await server.exited; rmSync(data, { recursive: true, force: true }) })

test('what it serves, and what it doesn’t', async () => {
  const get = (p: string, headers = {}) => fetch(base + p, { headers })
  for (const [p, type] of [['/', 'text/html'], ['/phone', 'text/html'], ['/BCDF', 'text/html'], ['/table/main.js', 'text/javascript'], ['/phone/phone.css', 'text/css'], ['/fonts/besley.woff2', 'font/woff2'], ['/icon.svg', 'image/svg+xml']] as const) {
    const r = await get(p)
    expect([p, r.status, r.headers.get('content-type')?.split(';')[0]]).toEqual([p, 200, type])
    expect(r.headers.get('content-security-policy')).toContain("script-src 'self'")
  }
  // Every file a page asks for is there.
  for (const p of ['/', '/phone']) for (const m of (await (await get(p)).text()).matchAll(/(?:src|href)="([^"]+)"/g)) expect([m[1], (await get(new URL(m[1]!, base + p).pathname)).status]).toEqual([m[1], 200])
  for (const p of ['/..%2fserver.ts', '/../server.ts', '/%2e%2e/server.ts', '/server.ts', '/audio/x.wav', '/picture/..%2f..%2fserver.ts', '/table']) expect([p, (await get(p)).status]).toEqual([p, 404])
  expect((await fetch(base, { method: 'POST' })).status).toBe(405)
  const tag = (await get('/table/main.js')).headers.get('etag')!
  expect((await get('/table/main.js', { 'if-none-match': tag })).status).toBe(304)
  expect(await (await get('/api/status')).json()).toMatchObject({ voice: 'none', studio: 'none' })
  for (const origin of ['https://elsewhere.example', 'null']) expect((await get('/ws', { origin, upgrade: 'websocket', connection: 'Upgrade', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13' })).status).toBe(403)
})

/** Something with a socket: the TV, or a phone in somebody's hand. */
class Line {
  ws?: WebSocket
  all: string[] = []
  v: any
  kind = ''
  told: string[] = []
  /** A page says something every few seconds, whoever is holding it. `mute` stops that, and hears on. */
  mute = false
  private pulse?: ReturnType<typeof setInterval>
  constructor(readonly hello: () => object, readonly on: (l: Line) => void) {}
  open(at = base) {
    const ws = this.ws = new WebSocket(`${at.replace('http', 'ws')}/ws`)
    ws.onopen = () => ws.send(JSON.stringify(this.hello()))
    clearInterval(this.pulse)
    this.pulse = setInterval(() => { if (!this.mute) this.send({ t: 'ping' }) }, 200)
    ws.onmessage = e => {
      const m = JSON.parse(String(e.data))
      if (m.t === 'say') this.told.push(m.text)
      if (m.t !== 'view' && m.t !== 'door') return
      this.all.push(String(e.data))
      this.kind = m.t; this.v = m.v
      this.on(this)
    }
    return this
  }
  send(o: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)) }
  drop() { clearInterval(this.pulse); this.ws!.onmessage = null; this.ws!.close(); this.ws = undefined }
}
/** A TV that reads as fast as it's told to. */
function screen(hello: () => object): Line {
  let heard = ''
  return new Line(hello, l => {
    const t = l.v.telling, key = t && `${t.id}.${t.heard}.${t.lines.length}`
    if (t && !l.v.paused && t.lines.length > t.heard && key !== heard) { heard = key; setTimeout(() => l.send({ t: 'heard', id: t.id, n: t.heard + 1 }), 8) }
  })
}
const until = async (what: string, yes: () => boolean, ms = 20_000) => { for (const end = Date.now() + ms; !yes();) { if (Date.now() > end) throw new Error(`never: ${what}; the TV says ${JSON.stringify(tv?.v).slice(0, 400)}`); await Bun.sleep(5) } }
let tv: Line

test('a screen that goes without a goodbye is gone, however much is sent to it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'game-night-silent-')), port = free(), at = `http://localhost:${port}`
  // A phone that says nothing for two seconds has gone, and a TV that says nothing for one.
  const other = run('fast.ts', { PORT: String(port), DATA_DIR: dir, MODEL: '', VOICE: '', STUDIO: '', SILENT: '2000', SPEED: '4' })
  try { await silence(at) } finally { other.kill(); await other.exited; rmSync(dir, { recursive: true, force: true }) }
}, 60_000)
async function silence(at: string) {
  await up(`${at}/healthz`)
  const table = tv = screen(() => ({ t: 'table' })).open(at)
  await until('a table', () => !!table.v)
  const phones = [['Sam', 'lead'], ['Ana', 'conjuror']].map(([name, role]) => {
    const l: Line = new Line(() => ({ t: 'phone', code: table.v.code, device: `device-of-${name}-00000` }), () => { if (l.kind === 'door') l.send({ t: 'join', name, role }) })
    return l.open(at)
  })
  await until('both in', () => phones.every(p => p.kind === 'view'))
  phones[0]!.send({ t: 'begin', adventure: 'dragon', tone: 'family' })
  await until('a story', () => table.v.at !== 'foyer')
  const here = () => table.v.cast.find((c: any) => c.name === 'Ana').here
  expect(here()).toBe(true)
  // Her battery goes. The story is still being sent to it.
  phones[1]!.mute = true
  const from = Date.now()
  await until('Ana’s phone to be missed', () => !here())
  expect(Date.now() - from).toBeLessThan(2600)
  // So does the TV's plug, in the middle of a line: whatever it was read after that is read again.
  phones[1]!.drop()
  for (let i = 0; i < 400 && table.v.at !== 'telling'; i++) { for (const p of phones) if (p.v?.prompt?.questions && !p.v.prompt.answered) p.send({ t: 'act', a: { do: 'answer', turn: p.v.turn, answers: Object.fromEntries(p.v.prompt.questions.map((q: any) => [q.as, 'soup'])) } }); await Bun.sleep(25) }
  const { id, heard } = table.v.telling
  table.mute = true
  const send = table.send
  table.send = () => {}
  let closed = false
  table.ws!.onclose = () => { closed = true }
  await until('the TV to be missed', () => closed)
  table.send = send; table.mute = false
  const code = table.v.code, again = tv = screen(() => ({ t: 'table', code })).open(at)
  await until('the same table on the wall again', () => !!again.v)
  if (again.v.telling?.id === id) expect(again.v.telling.heard).toBeLessThanOrEqual(heard + 1)
  for (const l of [phones[0]!, again]) l.drop()
}

test('an old browser may open a socket too', async () => {
  // Before Chrome 71, 'self' didn't mean this page's own WebSocket, and the game never started.
  expect((await fetch(base)).headers.get('content-security-policy')).toMatch(/connect-src 'self' ws: wss:;/)
})

test('?source=sample plays by itself', async () => {
  const table = screen(() => ({ t: 'table', sample: true, adventure: 'duchess' })).open()
  await until('the sample getting on with it', () => table.v?.turn > 12, 30_000)
  expect(table.v.cast).toHaveLength(4)
  table.drop()
  // And with one of its phones in your hand, it asks you things.
  let asked = 0
  const phone = new Line(() => ({ t: 'phone', device: 'x'.repeat(16), sample: true }), l => { if (l.v.prompt?.options || l.v.prompt?.questions || l.v.helping?.mine) asked++ }).open()
  await until('something to do', () => asked > 0, 30_000)
  phone.drop()
}, 60_000)

test('one table’s rubbish is no trouble to another, and there’s an end to tables', async () => {
  const lines: Line[] = []
  const open = (l: Line) => { lines.push(l.open()); return l }
  const bad = open(screen(() => ({ t: 'table' })))
  await until('the first table', () => !!bad.v)
  const lout = open(new Line(() => ({ t: 'phone', code: bad.v.code, device: 'device-of-a-lout-1' }), () => {}))
  await until('the door', () => lout.kind === 'door')
  lout.send({ t: 'join', name: 'x', role: 'lead' })
  await until('in', () => lout.kind === 'view')
  for (const adventure of ['constructor', '__proto__', 'toString']) lout.send({ t: 'begin', adventure, tone: 'family' })
  lout.ws!.send('{'); lout.ws!.send('null'); lout.ws!.send('[]'); lout.ws!.send('"x"')
  const good = open(screen(() => ({ t: 'table' })))
  await until('the second table', () => !!good.v)
  const sam = open(new Line(() => ({ t: 'phone', code: good.v.code, device: 'device-of-Sam-22222' }), () => {}))
  await until('Sam at the door', () => sam.kind === 'door')
  sam.send({ t: 'join', name: 'Sam', role: 'lead' })
  await until('Sam in', () => sam.kind === 'view')
  sam.send({ t: 'begin', adventure: 'dragon', tone: 'family' })
  await until('the story moving at the second table', () => good.v.at === 'choosing')
  const many = Array.from({ length: 70 }, () => open(new Line(() => ({ t: 'table' }), () => {})))
  await Bun.sleep(700)
  const seated = many.filter(l => l.v).length
  expect(seated).toBeGreaterThan(30)
  expect(seated).toBeLessThan(60)
  for (const l of lines) if (l.ws) l.drop()
  await Bun.sleep(6500)
  const after = open(screen(() => ({ t: 'table' })))
  await until('room again', () => !!after.v)
  after.drop()
}, 60_000)

test('four players, a whole evening, and everything that goes wrong in a living room', async () => {
  let code: string | undefined
  tv = screen(() => ({ t: 'table', code })).open()
  await until('a view', () => !!tv.v)
  code = tv.v.code
  await until('a code', () => !!code)

  const errands = { ideas: 0, helpers: 0, late: 0 }
  const secrets = new Map<string, Set<string>>()
  const people = [['Sam', 'lead'], ['Ana', 'conjuror'], ['Theo', 'musician'], ['Bea', 'stagehand']].map(([name, role], i) => {
    let done = ''
    const l: Line = new Line(() => { done = ''; return { t: 'phone', code, device: `device-of-${name}-00000` } }, () => {
      if (l.kind === 'door') return void (done !== 'door' && (done = 'door', l.send({ t: 'join', name, role })))
      const v = l.v, p = v.prompt
      for (const text of [v.secret, v.note]) if (text) secrets.set(name!, (secrets.get(name!) ?? new Set()).add(text))
      const key = `${v.at}${v.turn}${!!p?.thinking}${p?.answered}${v.rolling?.mine?.again}${v.confessing?.asked}`
      if (key === done || v.paused) return
      done = key
      const act = (a: object) => setTimeout(() => l.send({ t: 'act', a: { turn: v.turn, ...a } }), 3 + i)
      if (p?.kind === 'spot' && p.options && !p.thinking) { if (p.own && errands.ideas++ % 2 === 0) act({ do: 'idea', text: 'I offer everybody a turnip' }); else act({ do: 'choose', i: p.options[v.turn % p.options.length].i }) }
      else if (p?.kind === 'vote' && p.chosen === undefined) act({ do: 'vote', i: p.options[i % p.options.length].i })
      else if (p?.kind === 'all' && p.options && p.chosen === undefined) act({ do: 'job', job: i % p.options.length, prop: v.me.props.find((x: any) => !x.used)?.id })
      else if (p?.kind === 'ask' && !p.answered) act({ do: 'answer', answers: Object.fromEntries(p.questions.map((q: any) => [q.as, `${name}’s turnip`])) })
      else if (v.helping?.mine) setTimeout(() => l.send({ t: 'act', a: { turn: v.turn, do: 'roll' } }), 40)
      else if (v.helping?.can.help) { errands.helpers++; act({ do: 'help' }) }
      else if (v.rolling?.mine?.again) act({ do: 'again' })
      else if (v.rolling?.mine && v.rolling.landed) act({ do: 'stand' })
      else if (v.confessing?.mine) act(v.confessing.asked ? { do: 'said' } : { do: 'confess', tell: i % 2 === 0 })
    })
    return l
  })
  const [sam, ana, theo, bea] = people as [Line, Line, Line, Line]
  for (const p of [sam, ana, theo]) { p.open(); await until('in', () => p.kind === 'view') }
  await until('three in', () => tv.v.cast.filter((p: any) => p.here).length === 3)
  sam.send({ t: 'begin', adventure: 'house', tone: 'family' })

  // Bea turns up during the first act.
  await until('the first act', () => tv.v.act?.n === 1)
  bea.open()
  await until('Bea', () => tv.v.cast.length === 4)

  // Whoever the light is on puts their phone away, and is back in a moment.
  await until('somebody’s moment', () => tv.v.at === 'helping' || (tv.v.at === 'choosing' && !!tv.v.ask?.who))
  const lit = people[['Sam', 'Ana', 'Theo', 'Bea'].indexOf(tv.v.ask.who.name)]!
  lit.drop()
  await Bun.sleep(60)
  lit.open()

  // The TV goes off and on in the middle of the dice.
  await until('dice', () => tv.v.at === 'rolling')
  tv.drop()
  await Bun.sleep(40)
  tv.open()

  // For the second act the storyteller is no use at all, and Theo goes home.
  await until('the second act', () => tv.v.act?.n === 2, 60_000)
  await fetch(`http://localhost:${STAND}/mode`, { method: 'POST', body: 'nonsense' })
  theo.send({ t: 'act', a: { do: 'leave' } })
  await until('Theo is out', () => tv.v.cast.length === 3)
  theo.drop()

  // Between the second act and the third, the server is replaced.
  await until('the third act', () => tv.v.act?.n === 3, 60_000)
  const before = { act: tv.v.act.n, clock: tv.v.clock.at, cast: tv.v.cast.map((p: any) => p.name) }
  server.kill()
  await server.exited
  server = serve()
  await up(`${base}/healthz`)
  await fetch(`http://localhost:${STAND}/mode`, { method: 'POST', body: 'good' })
  for (const l of [tv, sam, ana, bea]) l.open()
  await until('everybody back', () => tv.v.cast.filter((p: any) => p.here).length === 3)
  expect({ act: tv.v.act.n, clock: tv.v.clock.at, cast: tv.v.cast.map((p: any) => p.name) }).toEqual(before)

  await until('the bows', () => tv.v.at === 'bows', 60_000)
  expect(tv.v.bows.people).toHaveLength(3)
  for (const p of tv.v.bows.people) expect(p.title && p.line).toBeTruthy()

  // Nobody's secret or whisper was ever on the TV or on somebody else's phone.
  const screens: [string, string][] = [['the TV', tv.all.join('\n')], ...people.map((p, i): [string, string] => [['Sam', 'Ana', 'Theo', 'Bea'][i]!, p.all.join('\n')])]
  let told = 0
  for (const [name, texts] of secrets) for (const text of texts) for (const [who, all] of screens) {
    const others = [...secrets].some(([n, t]) => n === who && t.has(text))
    if (who !== name && !others && all.includes(JSON.stringify(text).slice(1, -1))) throw new Error(`${who} saw what ${name} was told: ${text}`)
    told++
  }
  expect(told).toBeGreaterThan(40)
  // Two friends reached out at once, more than once, and never was more than one question asked at a time.
  expect(errands.helpers).toBeGreaterThan(4)
  const { seen, most } = await (await fetch(`http://localhost:${STAND}/seen`)).json() as { seen: { system: string; user: string }[]; most: number }
  expect(seen.length).toBeGreaterThan(5)
  expect(most).toBe(1)

  // And they can do it again: the same company, another story.
  sam.send({ t: 'act', a: { do: 'goodnight' } })
  await until('the foyer', () => tv.v.at === 'foyer')
  expect(sam.v.me.legends).toHaveLength(1)
}, 150_000)
