// Conditions in an adventure: 'soup', '!soup', 'a & !b | c', 'clock >= 5', '2 of (a, b, c)'.

export interface Known { has(flag: string): boolean; clock: number; players: number }

export function holds(cond: string | undefined, known: Known): boolean {
  if (!cond) return true
  const t = cond.match(/>=|<=|[&|!(),><]|[\w.]+/g) ?? []
  let i = 0
  const bad = () => new Error(`condition: ${cond}`)
  const either = (): boolean => { let v = both(); while (t[i] === '|') { i++; v = both() || v } return v }
  const both = (): boolean => { let v = one(); while (t[i] === '&') { i++; v = one() && v } return v }
  const one = (): boolean => {
    const k = t[i++]
    if (k === undefined) throw bad()
    if (k === '!') return !one()
    if (k === '(') { const v = either(); if (t[i++] !== ')') throw bad(); return v }
    if (/^\d+$/.test(k)) {
      if (t[i++] !== 'of' || t[i++] !== '(') throw bad()
      let n = 0
      do n += Number(either()); while (t[i] === ',' && i++ >= 0)
      if (t[i++] !== ')') throw bad()
      return n >= Number(k)
    }
    if (k === 'clock' || k === 'players') {
      const op = t[i++], n = Number(t[i++])
      if (!op || Number.isNaN(n)) throw bad()
      const v = known[k]
      return op === '>=' ? v >= n : op === '<=' ? v <= n : op === '>' ? v > n : op === '<' ? v < n : (() => { throw bad() })()
    }
    if (!/^[a-z]/i.test(k)) throw bad()
    return known.has(k)
  }
  const v = either()
  if (i !== t.length) throw bad()
  return v
}

/** Every flag a condition reads, for the adventure check. */
export const flagsIn = (cond: string): string[] =>
  (cond.match(/[a-z][\w.]*/gi) ?? []).filter(w => !['of', 'clock', 'players'].includes(w))
