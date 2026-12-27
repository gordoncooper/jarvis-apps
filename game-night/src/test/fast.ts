// The real server, with everybody reading and rolling many times faster than a sofa does.
import { PACE } from '../src/game/engine'
import { WAITS } from '../src/io/room'

for (const k of ['land', 'settle', 'window', 'line', 'word', 'patience', 'helping', 'stragglers', 'away', 'slow'] as const) PACE[k] /= Number(process.env.SPEED ?? 25)
// SILENT: how long a screen may say nothing before it's gone, for the test that says nothing.
if (process.env.SILENT) Object.assign(WAITS, { phone: Number(process.env.SILENT), table: Number(process.env.SILENT) / 2 })
await import('../src/server')
