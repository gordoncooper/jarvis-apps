// The TV's own sound.js and say.js, in a browser that isn't there.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Anything a sound can go through, and nothing behind it. */
const nothing = (): any => new Proxy(() => {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 0 : nothing(), apply: () => nothing(), set: () => true })
/** Seconds from the page to the room. */
export const LATENCY = 0.1
/** A stretch of speech that the page has laid down, in seconds by its clock. */
export interface Laid { at: number; data: Float32Array; stopped?: number }
/** `get` is its fetch. `laid` is told of speech, and `noise` of when an effect begins. */
export function browser({ rate = 48_000, clock, get, laid, noise }: { rate?: number; clock: () => number; get(url: string): Promise<unknown>; laid(x: Laid): void; noise?(at: number): void }): any {
  const context = {
    state: 'running', sampleRate: rate, outputLatency: LATENCY, get currentTime() { return clock() },
    createBuffer: (_: number, length: number) => { const d = new Float32Array(length); return { length, duration: length / rate, getChannelData: () => d } },
    createBufferSource: () => {
      let x: Laid | undefined
      const me: any = { loop: false, start(at: number) { if (me.loop) noise?.(at); else laid(x = { at, data: me.buffer.getChannelData(0) }) }, stop(at = clock()) { if (x) x.stopped = at }, connect() {}, playbackRate: {} }
      return me
    },
  }
  const page: any = { AudioContext: function (how?: object) { page.how = how; return new Proxy(context, { get: (c, k) => k in c ? c[k as never] : nothing(), set: () => true }) } }
  for (const f of ['sound', 'say']) new Function('window', 'document', 'addEventListener', 'fetch', `with (window) {${readFileSync(join(import.meta.dir, `../src/web/table/${f}.js`), 'utf8')}}`)(page, { hidden: false }, () => {}, get)
  return page
}
