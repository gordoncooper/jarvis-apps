// The storyteller answers in JSON, a few letters at a time. This pulls the narration out as it
// comes, a sentence at a time, so the sofa hears the first line long before the last brace. What
// comes back broken gives up whatever part of it can still be read.
export class Reader {
  private raw = ''
  private at = -1
  private done = false
  private text = ''
  private said = 0
  constructor(private readonly field = 'narration') {}

  /** Feed it what has just arrived; it returns the sentences that are now complete. */
  push(chunk: string): string[] {
    this.raw += chunk
    if (this.at < 0) {
      const body = this.raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, m => ' '.repeat(m.length))
      const m = new RegExp(`"${this.field}"\\s*:\\s*"`).exec(body)
      if (!m) return []
      this.at = m.index + m[0].length
    }
    while (!this.done && this.at < this.raw.length) {
      const c = this.raw[this.at]!
      if (c === '"') { this.done = true; break }
      if (c === '\\') {
        const e = this.raw[this.at + 1]
        if (e === undefined) break
        if (e === 'u') {
          const hex = this.raw.slice(this.at + 2, this.at + 6)
          if (hex.length < 4) break
          this.text += /^[\da-f]{4}$/i.test(hex) ? String.fromCharCode(parseInt(hex, 16)) : ''
          this.at += 6
          continue
        }
        this.text += e === 'n' || e === 't' || e === 'r' ? ' ' : e
        this.at += 2
        continue
      }
      this.text += c
      this.at++
    }
    return this.take()
  }
  private take(): string[] {
    const out: string[] = []
    const rest = this.text.slice(this.said)
    let from = 0
    for (const m of rest.matchAll(/[.!?…]+[”"’')]*(\s+(?=[“"‘(]*[\p{Lu}\d])|\s*$)/gu)) {
      const end = m.index + m[0].length
      // The last one may still be growing ("Mr." or "..."), unless the string has been closed.
      if (end >= rest.length && !this.done) break
      const s = rest.slice(from, end).trim()
      if (/\b(Mr|Mrs|Dr|St)\.$/.test(s)) continue
      if (s) out.push(s)
      from = end
    }
    if (this.done && from < rest.length) { const s = rest.slice(from).trim(); if (/[.!?…”"’]$/.test(s)) out.push(s); from = rest.length }
    this.said += from
    return out
  }

  /** Everything else in the answer. Broken JSON gives up its simple fields one by one. */
  fields(): Record<string, unknown> {
    const body = this.raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    const from = body.indexOf('{'), to = body.lastIndexOf('}')
    if (from >= 0 && to > from) { try { const v = JSON.parse(body.slice(from, to + 1)); if (v && typeof v === 'object' && !Array.isArray(v)) return v } catch { /* read on */ } }
    const out: Record<string, unknown> = {}
    for (const m of body.matchAll(/"(\w+)"\s*:\s*(?:"((?:[^"\\]|\\.)*)"|(true|false|null))/g)) if (!(m[1]! in out)) out[m[1]!] = m[3] ? m[3] === 'true' : m[2]
    return out
  }
}
