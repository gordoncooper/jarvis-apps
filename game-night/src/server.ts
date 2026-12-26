// Game Night: a game master for the people in the room. Serves the TV's page and the phones', and
// holds the games they share. Run by Bun as it is; it needs no packages.
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import type { ServerWebSocket } from 'bun'
import { adventures } from './adventures'
import { log } from './io/log'
import { Model } from './io/model'
import { Room, WAITS, type World } from './io/room'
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
  model: new Model(need('MODEL')), voice: new Voice(need('VOICE')),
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

interface Seat { room?: Room; count: number; since: number; table?: boolean; heard: number }
type Socket = ServerWebSocket<Seat>
const sockets = new Set<Socket>()
/** A flat battery and a walk out of the Wi-Fi say no goodbye, and what's sent to them keeps the line
 *  looking alive. Every page says something at least three times in this long. */
function listen(now: number) {
  for (const ws of sockets) {
    const d = ws.data
    if (now - d.heard <= (d.table ? WAITS.table : WAITS.phone)) continue
    leave(ws)
    ws.terminate()
  }
}
function leave(ws: Socket) {
  sockets.delete(ws)
  const r = ws.data.room
  if (!r) return
  ws.data.room = undefined
  r.drop(ws)
  if (r.alone) samples.delete(r)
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

const server = Bun.serve<Seat>({
  port: Number(process.env.PORT ?? 8080),
  hostname: '0.0.0.0',
  idleTimeout: 60,
  async fetch(req, server) {
    const { pathname } = new URL(req.url)
    if (pathname === '/ws') {
      // Only our own pages may talk to a game: another site open on a phone here may not.
      const origin = req.headers.get('origin')
      if (origin && origin.replace(/^https?:\/\//, '') !== req.headers.get('host')) return new Response('no', { status: 403 })
      return server.upgrade(req, { data: { count: 0, since: Date.now(), heard: Date.now() } }) ? undefined : new Response('websocket only', { status: 426 })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('no', { status: 405 })
    if (pathname === '/healthz') return new Response('ok\n')
    if (pathname === '/api/status') return Response.json({ storyteller: world.model.status(), voice: world.voice.status(), studio: world.studio.status(), tables: rooms.size })
    if (pathname.startsWith('/audio/')) {
      const clip = await world.voice.clip(pathname.slice(7).replace(/\.wav$/, ''))
      return clip ? new Response(clip as Uint8Array<ArrayBuffer>, { headers: { ...SAFE, 'content-type': 'audio/wav', 'cache-control': 'private, max-age=3600' } }) : new Response('gone', { status: 404 })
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
    open(ws: Socket) { sockets.add(ws) },
    message(ws: Socket, raw): void {
      const d = ws.data
      const now = d.heard = Date.now()
      if (now - d.since > 1000) { d.since = now; d.count = 0 }
      if (++d.count > 40) return
      let m: Record<string, unknown>
      try { m = JSON.parse(String(raw)) } catch { return }
      if (!m || typeof m !== 'object') return
      if (m.t === 'ping') { d.room?.lives(ws); return void ws.send('{"t":"pong"}') }
      if (d.room) { d.room.hear(ws, m); d.room.lives(ws); return }
      d.table = m.t === 'table'
      const code = typeof m.code === 'string' ? m.code.toUpperCase() : undefined
      if (m.sample) { if (samples.size >= SAMPLES) return; d.room = sample(world, String(m.adventure ?? ''), m.t === 'phone'); samples.add(d.room); if (m.t === 'phone') d.room.addPhone(ws, 'sample'); else d.room.addTable(ws); return }
      if (m.t === 'table') { d.room = room(code, true); d.room?.addTable(ws); return }
      if (m.t === 'phone') {
        const device = typeof m.device === 'string' && /^[\w-]{16,64}$/.test(m.device) ? m.device : undefined
        const r = room(code)
        if (!r || !device) return void ws.send('{"t":"nowhere"}')
        d.room = r
        r.addPhone(ws, device)
      }
    },
    close(ws: Socket) { leave(ws) },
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
