// Game Night: a game master for the people in the room. Serves the TV's page and the phones', and
// holds the games they share. Run by Bun as it is; it needs no packages.
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import type { ServerWebSocket } from 'bun'
import { adventures } from './adventures'
import { Line } from './io/line'
import { log } from './io/log'
import { Model } from './io/model'
import { Room, WAITS, type Screen, type World } from './io/room'
import { sample } from './io/sample'
import { Store } from './io/store'
import { kindOf, Studio } from './io/studio'
import { Voice } from './io/voice'

/** An address the env gave, or nothing: a need that isn't provided is an extra we do without. */
const need = (name: string): string | undefined => {
  const v = process.env[name]?.trim().replace(/\/+$/, '')
  if (!v || /\.invalid(:\d+)?$/.test(v)) return
  return /^https?:\/\//.test(v) ? v : `http://${v}`
}
const data = process.env.DATA_DIR ?? './data'
const web = join(import.meta.dir, 'web')

const store = new Store(data)
const rooms = new Map<string, Room>()
/** Tables that play themselves (?source=sample). They belong to nobody and nothing of them is kept. */
const samples = new Set<Room>()
/** Tables at once: far more than a house has TVs, and few enough to fit in the pod. */
const TABLES = 48, SAMPLES = 8
const all = () => [...rooms.values()]
const world: World = {
  shelf: adventures, store,
  model: new Model(need('MODEL')), voice: new Voice(need('VOICE'), store),
  studio: new Studio(need('STUDIO'), join(data, 'pictures'), () => all().forEach(r => r.push())),
  holder: id => all().find(r => r.g.c.id === id),
}

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'
function newCode(): string {
  for (;;) {
    const code = [...crypto.getRandomValues(new Uint8Array(4))].map(n => LETTERS[n % LETTERS.length]).join('')
    if (!rooms.has(code) && !store.bound(code)) return code
  }
}
function room(code: string | undefined, make = false): Room | undefined {
  const known = code && /^[A-Z]{4}$/.test(code) ? code : undefined
  if (known && rooms.has(known)) return rooms.get(known)
  const company = known && store.bound(known)
  const saved = company && !world.holder(company) ? store.load(company) : undefined
  if (!saved && !make) return
  if (rooms.size >= TABLES) for (const r of all()) if (r.alone) { r.save(true); rooms.delete(r.code) }
  if (rooms.size >= TABLES) return
  const r = new Room(saved ? known! : newCode(), world, saved)
  rooms.set(r.code, r)
  return r
}

/** One screen's end of a line, whichever way it reached us. */
interface Seat { screen: Screen; hang(): void; room?: Room; count: number; since: number; table?: boolean; heard: number }
type Socket = ServerWebSocket<{ seat?: Seat }>
const seats = new Set<Seat>(), lines = new Map<string, { line: Line; seat: Seat }>()
/** Lines without a socket: more than one house has phones. */
const LINES = 200
function sit(screen: Screen, hang: () => void): Seat {
  const seat: Seat = { screen, hang, count: 0, since: Date.now(), heard: Date.now() }
  seats.add(seat)
  return seat
}
function leave(seat: Seat) {
  seats.delete(seat)
  const r = seat.room
  if (!r) return
  seat.room = undefined
  r.drop(seat.screen)
  if (r.alone) samples.delete(r)
}
/** A flat battery and a walk out of the Wi-Fi say no goodbye, and what's sent to them keeps the line
 *  looking alive. Every page says something at least three times in this long. */
function listen(now: number) {
  for (const seat of seats) if (now - seat.heard > (seat.table ? WAITS.table : WAITS.phone)) { leave(seat); seat.hang() }
}
/** Something a screen says. A socket and a line without one both end here, and nowhere else. */
function hear(d: Seat, raw: string) {
  const now = d.heard = Date.now()
  if (now - d.since > 1000) { d.since = now; d.count = 0 }
  if (++d.count > 40) return
  let m: Record<string, unknown>
  try { m = JSON.parse(raw) } catch { return }
  if (!m || typeof m !== 'object') return
  if (m.t === 'ping') { d.room?.lives(d.screen); return void d.screen.send('{"t":"pong"}') }
  if (d.room) { d.room.hear(d.screen, m); d.room?.lives(d.screen); return }
  d.table = m.t === 'table'
  const code = typeof m.code === 'string' ? m.code.toUpperCase() : undefined
  if (m.sample) { if (samples.size >= SAMPLES) return; d.room = sample(world, String(m.adventure ?? ''), m.t === 'phone'); samples.add(d.room); if (m.t === 'phone') d.room.addPhone(d.screen, 'sample'); else d.room.addTable(d.screen); return }
  if (m.t === 'table') { d.room = room(code, true); d.room?.addTable(d.screen); return }
  if (m.t === 'phone') {
    const device = typeof m.device === 'string' && /^[\w-]{16,64}$/.test(m.device) ? m.device : undefined
    const r = room(code)
    if (!r || !device) return void d.screen.send('{"t":"nowhere"}')
    d.room = r
    r.addPhone(d.screen, device)
  }
}
/** Only our own pages may talk to a game: another site open on a phone here may not. */
const ours = (req: Request) => { const origin = req.headers.get('origin'); return !origin || origin.replace(/^https?:\/\//, '') === req.headers.get('host') }

/** The way in for a page whose browser won't open a socket (see web/kit/line.js). A line is known by an
 *  id nobody else is told, and what goes down it is what the room sent to that one screen. */
async function plainly(req: Request, id: string): Promise<Response> {
  const say = (o: object, status = 200) => Response.json(o, { status, headers: { ...SAFE, 'cache-control': 'no-store' } })
  if (!id) {
    if (!ours(req)) return say({}, 403)
    if (lines.size >= LINES) return say({}, 503)
    const key = crypto.randomUUID(), line = new Line(() => { lines.delete(key) })
    lines.set(key, { line, seat: sit(line, () => line.close()) })
    return say({ id: key })
  }
  const it = lines.get(id)
  if (!it) return say({}, 404)
  let m: { after?: unknown; say?: unknown; bye?: unknown }
  try { m = Object(await req.json()) } catch { return say({}, 400) }
  if (m.bye) { leave(it.seat); it.line.close(); return say({}) }
  if (Array.isArray(m.say)) { for (const x of m.say.slice(0, 40)) if (typeof x === 'string') hear(it.seat, x); return say({}) }
  it.seat.heard = Date.now()
  const got = await it.line.wait(Number(m.after) || 0, req.signal)
  return got ? say({ got }) : say({}, 410)
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
}
// To a browser before Chrome 71 or Safari 15.4, 'self' doesn't take in this page's own WebSocket.
const SAFE = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
}
const files = new Map<string, { body: Uint8Array<ArrayBuffer>; small?: Uint8Array<ArrayBuffer>; type: string; tag: string }>()
async function page(path: string, req: Request): Promise<Response | undefined> {
  const file = path === '/icon.svg' ? join(import.meta.dir, 'icon.svg') : normalize(join(web, path))
  if (!file.startsWith(web) && path !== '/icon.svg') return
  let f = files.get(file)
  if (!f || process.env.DEV) {
    if (!existsSync(file) || !TYPES[extname(file)]) return
    const body = new Uint8Array(await Bun.file(file).arrayBuffer())
    f = { body, type: TYPES[extname(file)]!, tag: `"${Bun.hash(body).toString(36)}"`, small: extname(file) === '.woff2' ? undefined : Bun.gzipSync(body) }
    files.set(file, f)
  }
  const headers: Record<string, string> = { ...SAFE, 'content-type': f.type, etag: f.tag, 'cache-control': extname(file) === '.woff2' ? 'public, max-age=604800' : 'no-cache', vary: 'accept-encoding' }
  if (req.headers.get('if-none-match') === f.tag) return new Response(null, { status: 304, headers })
  if (f.small && /\bgzip\b/.test(req.headers.get('accept-encoding') ?? '')) return new Response(f.small, { headers: { ...headers, 'content-encoding': 'gzip' } })
  return new Response(f.body, { headers })
}

const server = Bun.serve<{ seat?: Seat }>({
  port: Number(process.env.PORT ?? 8080),
  hostname: '0.0.0.0',
  idleTimeout: 60,
  maxRequestBodySize: 16_384,
  async fetch(req, server) {
    const { pathname, searchParams } = new URL(req.url)
    if (pathname === '/ws') {
      if (!ours(req)) return new Response('no', { status: 403 })
      return server.upgrade(req, { data: {} }) ? undefined : new Response('websocket only', { status: 426 })
    }
    if (req.method === 'POST' && /^\/line(\/[\w-]{36})?$/.test(pathname)) return plainly(req, pathname.slice(6))
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('no', { status: 405 })
    if (pathname === '/healthz') return new Response('ok\n')
    if (pathname === '/api/status') return Response.json({ storyteller: world.model.status(), voice: world.voice.status(), studio: world.studio.status(), tables: rooms.size })
    if (pathname.startsWith('/audio/')) {
      const sound = await world.voice.clip(pathname.slice(7))
      return sound ? new Response(sound.stream(), { headers: { ...SAFE, 'content-type': 'application/octet-stream', 'x-rate': String(sound.rate), 'cache-control': 'private, max-age=3600' } }) : new Response('gone', { status: 404 })
    }
    if (pathname === '/voice') {
      const clip = await world.voice.sample(searchParams.get('id') ?? '')
      return clip ? new Response(clip, { headers: { ...SAFE, 'content-type': 'audio/wav', 'cache-control': 'private, max-age=3600' } }) : new Response('gone', { status: 404 })
    }
    if (pathname.startsWith('/picture/')) {
      const f = world.studio.read(pathname.slice(9))
      if (!f || !(await f.exists())) return new Response('gone', { status: 404 })
      const bytes = new Uint8Array(await f.arrayBuffer())
      return new Response(bytes, { headers: { ...SAFE, 'content-type': kindOf(bytes) ?? 'application/octet-stream', 'cache-control': 'private, max-age=604800' } })
    }
    const path = pathname === '/' ? '/table.html' : pathname === '/phone' || /^\/[A-Za-z]{4}$/.test(pathname) ? '/phone.html' : pathname
    return await page(path, req) ?? new Response('not here', { status: 404 })
  },
  websocket: {
    maxPayloadLength: 8192,
    idleTimeout: 120,
    open(ws: Socket) { ws.data.seat = sit(ws, () => ws.terminate()) },
    message(ws: Socket, raw): void { if (ws.data.seat) hear(ws.data.seat, String(raw)) },
    close(ws: Socket) { if (ws.data.seat) leave(ws.data.seat) },
  },
})

const ticking = setInterval(() => {
  listen(Date.now())
  for (const r of [...rooms.values(), ...samples]) {
    // One table's trouble stays at that table.
    try { r.tick() } catch (e) { log('room', r.code, (e as Error).stack) }
    // A TV that was switched off before anybody sat down leaves nothing behind.
    if (r.alone && Date.now() - r.quiet > (r.g.c.players.length ? 600_000 : 5_000)) { r.save(true); rooms.delete(r.code) }
  }
}, 200)
const copying = setInterval(() => store.copy(), 3_600_000)

function stop() {
  clearInterval(ticking)
  clearInterval(copying)
  try { for (const r of all()) r.save(true); void server.stop(true); store.close() } catch (e) { log('server', (e as Error).stack) }
  process.exit(0)
}
// One table's trouble must not end everybody's evening.
process.on('uncaughtException', e => log('server', e.stack))
process.on('unhandledRejection', e => log('server', (e as Error)?.stack ?? e))
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
log(`Game Night on ${server.port}; storyteller ${world.model.status()}, voice ${world.voice.status()}, studio ${world.studio.status()}`)
