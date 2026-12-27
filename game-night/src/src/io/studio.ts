// Painted backcloths, from an OpenAI-style image endpoint (LocalAI's /v1/images/generations). An
// extra: every scene is already drawn in the page, and a painting only hangs behind it. Each is
// painted once and kept, so a second evening has them all from the start.
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import type { Adventure } from '../game/types'
import { log } from './log'

/** The name a shared picture server gives the model that paints. */
const MODEL = 'picture'
export const SIZE = '896x512'
const AVOID = 'people, person, face, figure, text, letters, writing, watermark, signature, frame, border, blurry'
const LARGEST = 8 * 1024 * 1024

export class Studio {
  private busy = false
  private failures = 0
  private wanted: { id: string; file: string; prompt: string }[] = []
  constructor(private readonly base: string | undefined, private readonly dir: string, private readonly hung: () => void = () => {}) {}

  status() { return !this.base ? 'none' : this.failures >= 3 ? 'away' : this.wanted.length ? 'painting' : 'here' }
  private file(a: Adventure, scene: string) { return `${a.id}-${scene}-${Bun.hash(a.scenes[scene]!.paint).toString(36)}` }

  /** Where a scene's painting is, once there is one. */
  picture(a: Adventure, scene: string): string | undefined {
    const f = this.file(a, scene)
    return existsSync(join(this.dir, f)) ? `/picture/${f}` : undefined
  }
  read(name: string) { return /^[a-z]+-[a-z-]+-[a-z0-9]+$/.test(name) ? Bun.file(join(this.dir, name)) : undefined }

  /** Paint an adventure's scenes, in the order they come up. */
  order(a: Adventure) {
    if (!this.base) return
    const scenes = [a.openingScene, ...a.acts.flatMap(x => x.beats.map(b => b.scene))]
    for (const id of new Set(scenes)) {
      const file = this.file(a, id)
      if (!existsSync(join(this.dir, file)) && !this.wanted.some(w => w.file === file)) this.wanted.push({ id, file, prompt: a.scenes[id]!.paint })
    }
    void this.paint()
  }

  private async paint() {
    if (this.busy) return
    this.busy = true
    try {
      while (this.wanted.length && this.failures < 3) {
        const next = this.wanted[0]!
        try {
          const picture = await this.ask(next.prompt)
          mkdirSync(this.dir, { recursive: true })
          await Bun.write(join(this.dir, `${next.file}.part`), picture)
          renameSync(join(this.dir, `${next.file}.part`), join(this.dir, next.file))
          this.wanted.shift()
          this.failures = 0
          this.hung()
        } catch (e) {
          log('studio', (e as Error).message)
          if (++this.failures < 3) await Bun.sleep(5000 * this.failures)
        }
      }
    } finally { this.busy = false }
    // Nobody waits for a painting: the studio gets another chance with the next adventure.
    if (this.failures >= 3) setTimeout(() => { this.failures = 0 }, 600_000).unref?.()
  }

  private async ask(prompt: string): Promise<Uint8Array> {
    const r = await fetch(`${this.base}/v1/images/generations`, {
      method: 'POST', signal: AbortSignal.timeout(240_000), headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, prompt, negative_prompt: AVOID, size: SIZE, n: 1, response_format: 'b64_json' }),
    })
    if (!r.ok) throw new Error(`answered ${r.status}`)
    const first = ((await r.json()) as { data?: { b64_json?: string; url?: string }[] }).data?.[0]
    let bytes: Uint8Array | undefined
    if (first?.b64_json) bytes = Uint8Array.from(Buffer.from(first.b64_json, 'base64'))
    else if (first?.url) {
      // LocalAI may hand back a link instead. Only its path is used, on the server we already know.
      const got = await fetch(`${this.base}${new URL(first.url, this.base).pathname}`, { signal: AbortSignal.timeout(30_000) })
      if (got.ok) bytes = new Uint8Array(await got.arrayBuffer())
    }
    if (!bytes || bytes.length > LARGEST || !kindOf(bytes)) throw new Error('that wasn’t a picture')
    return bytes
  }
}

export function kindOf(b: Uint8Array): string | undefined {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png'
  if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg'
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp'
  return
}
