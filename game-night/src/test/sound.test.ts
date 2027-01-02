// The TV's own sound: speech that's played while it comes, and what becomes of it when something's wrong.
import { expect, test } from 'bun:test'
import { browser, type Laid } from './page'

/** A page that gets these pieces of speech, each when it's sent. */
function page(rate = 24_000) {
  const laid: Laid[] = [], noises: number[] = [], at = { now: 1 }, server = { old: false, get: undefined as ((url: string) => Promise<unknown>) | undefined }
  let out!: ReadableStreamDefaultController
  const body = new ReadableStream({ start(c) { out = c } })
  const { Sound, how } = browser({
    clock: () => at.now, laid: x => void laid.push(x), noise: t => void noises.push(t),
    get: async url => server.get ? server.get(url) : { ok: true, headers: { get: () => String(rate) }, ...(server.old ? { arrayBuffer: () => new Response(body).arrayBuffer() } : { body }) },
  })
  noises.length = 0
  return { Sound, how, laid, noises, at, server, send: async (b?: Uint8Array) => { if (b) out.enqueue(b); else out.close(); await Bun.sleep(1) }, cut: async () => { out.error(null); await Bun.sleep(1) } }
}

test('a line that couldn’t be had can be asked for again, however many came between', async () => {
  const { Sound, server } = page()
  server.get = async () => ({ ok: false })
  expect(await Sound.clip('/audio/a')).toBeNull()
  for (const x of 'bcdefghijkl') void Sound.clip(`/audio/${x}`)
  expect(await Sound.clip('/audio/a')).toBeNull()
})
test('a clip that fails late takes none of the others’ places', async () => {
  const { Sound, server } = page(), hung = Promise.withResolvers<void>()
  server.get = async url => { if (url === '/audio/a') { await hung.promise; return { ok: false } } return { ok: true, headers: { get: () => '24000' }, arrayBuffer: async () => new ArrayBuffer(4800) } }
  const ask = (list: string) => [...list].map(x => Sound.clip(`/audio/${x}`))
  ask('a')
  const kept = ask('bcdefghijklm').at(-1)
  hung.resolve()
  await Bun.sleep(1)
  ask('nopqrstuvwxy')
  expect(ask('m')[0]).not.toBe(kept)
})
