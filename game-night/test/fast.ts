// The real server, with everybody reading and rolling many times faster than a sofa does.
import { PACE } from '../src/game/engine'

for (const k of ['land', 'settle', 'window', 'line', 'word', 'patience', 'helping', 'stragglers', 'away', 'slow'] as const) PACE[k] /= Number(process.env.SPEED ?? 25)
await import('../src/server')
