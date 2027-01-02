// Speech that may still be coming. It arrives as a WAV, in pieces cut anywhere, and goes on as bare
// samples: 16 bits, one channel. Most servers write it in 16 bits too, some in more or as fractions.

export class Sound {
  /** Samples a second. 0 until the WAV has said. */
  rate = 0
  /** Nothing more comes; and whether that's because it broke off. */
  over = false
  broken = false
  private raw = new Uint8Array(0)
  private left = Infinity
  private channels = 1
  /** Bytes a sample, and whether it's a fraction and not a whole number. */
  private wide = 2
  private real = false
  private parts: Uint8Array<ArrayBuffer>[] = []
  private size = 0
  private news = Promise.withResolvers<void>()

  get seconds(): number { return this.rate && this.size / 2 / this.rate }

  push(bytes: Uint8Array) {
    const all = new Uint8Array(this.raw.length + bytes.length)
    all.set(this.raw); all.set(bytes, this.raw.length)
    this.raw = all
    if (!this.rate) this.open()
    if (!this.rate) return
    const { wide, real } = this, step = this.channels * wide, n = Math.floor(Math.min(this.left, this.raw.length) / step)
    if (!n) return
    const from = new DataView(this.raw.buffer, this.raw.byteOffset), to = new DataView(new ArrayBuffer(n * 2))
    for (let i = 0; i < n; i++) to.setInt16(i * 2, real ? Math.max(-1, Math.min(1, from.getFloat32(i * step, true))) * 32767 : from.getInt16(i * step + wide - 2, true), true)
    this.raw = this.raw.subarray(n * step); this.left -= n * step
    this.parts.push(new Uint8Array(to.buffer)); this.size += n * 2
    this.tell()
  }
  end(broken = false) { this.over = true; this.broken = broken; this.tell() }
  private tell() { this.news.resolve(); this.news = Promise.withResolvers() }

  /** Reads the WAV's head, once all of it is there. A streamed one can't say how long it is. */
  private open() {
    const { raw } = this, v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), name = (at: number) => String.fromCharCode(...raw.subarray(at, at + 4))
    if (raw.length < 12 || name(0) !== 'RIFF' || name(8) !== 'WAVE') return
    let rate = 0
    for (let at = 12; at + 8 <= raw.length;) {
      const size = v.getUint32(at + 4, true)
      if (name(at) === 'data') {
        if (size) this.left = size
        this.raw = raw.subarray(at + 8)
        if (this.wide > 1 && (!this.real || this.wide === 4)) this.rate = rate
        return
      }
      if (name(at) === 'fmt ') {
        if (at + 8 + size > raw.length) return
        this.channels = v.getUint16(at + 10, true); rate = v.getUint32(at + 12, true); this.wide = v.getUint16(at + 22, true) / 8
        const kind = v.getUint16(at + 8, true)
        this.real = (kind === 0xFFFE && size > 25 ? v.getUint16(at + 32, true) : kind) === 3
      }
      at += 8 + size + (size & 1)
    }
  }

  /** All of it from the start, and the rest as it comes. One that breaks off ends in an error. */
  stream(): ReadableStream<Uint8Array<ArrayBuffer>> {
    let i = 0
    return new ReadableStream({ pull: async c => {
      while (i >= this.parts.length && !this.over) await this.news.promise
      if (i < this.parts.length) c.enqueue(this.parts[i++]!)
      else if (this.broken) c.error(null)      // Bun prints an Error, and not this
      else c.close()
    } })
  }
  /** What there is, as a WAV. */
  wav(): Uint8Array<ArrayBuffer> {
    const b = new Uint8Array(44 + this.size), v = new DataView(b.buffer), text = (at: number, s: string) => { for (let i = 0; i < 4; i++) b[at + i] = s.charCodeAt(i) }
    text(0, 'RIFF'); v.setUint32(4, 36 + this.size, true); text(8, 'WAVE'); text(12, 'fmt '); v.setUint32(16, 16, true)
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, this.rate, true); v.setUint32(28, this.rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
    text(36, 'data'); v.setUint32(40, this.size, true)
    let at = 44
    for (const p of this.parts) { b.set(p, at); at += p.length }
    return b
  }
}
