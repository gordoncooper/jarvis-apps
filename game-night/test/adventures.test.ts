// The three adventures, held to their format, and every scene they need, cut.
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { adventures } from '../src/adventures'
import { checkAdventure } from '../src/game/check'
import { ROLES } from '../src/game/rules'

const web = join(import.meta.dir, '../src/web')

test('there are three', () => { expect(Object.keys(adventures).sort()).toEqual(['dragon', 'duchess', 'house']) })

describe.each(Object.values(adventures))('$title', a => {
  test('keeps to the format', () => { expect(checkAdventure(a)).toEqual([]) })
  test('has a secret for every part, and an ending for whatever happens', () => {
    expect(Object.keys(a.secrets).sort()).toEqual([...ROLES].sort())
    expect(a.endings.length).toBeGreaterThanOrEqual(3)
    expect(a.endings[a.endings.length - 1]!.if).toBeUndefined()
  })
  test('has every scene cut', () => {
    const file = readFileSync(join(web, `scenes/${a.id}.js`), 'utf8')
    const cut = [...file.matchAll(/Scenes\['([\w/-]+)'\]\s*=/g)].map(m => m[1])
    expect(cut.sort()).toEqual(Object.keys(a.scenes).map(s => `${a.id}/${s}`).sort())
  })
})

test('what one story keeps, another remembers; and nothing remembers what was never kept', () => {
  const kept = new Map(Object.values(adventures).map(a => [a.id, new Set(a.endings.flatMap(e => e.keep ?? []))]))
  for (const a of Object.values(adventures)) {
    const read = new Set([...JSON.stringify(a).matchAll(/past\.(\w+)/g)].map(m => m[1]!))
    const others = [...kept].filter(([id]) => id !== a.id).flatMap(([, set]) => [...set])
    expect([a.id, [...read].filter(f => !others.includes(f))]).toEqual([a.id, []])
    expect([a.id, [...kept.get(a.id)!].filter(f => !Object.values(adventures).some(b => b !== a && JSON.stringify(b).includes(`past.${f}`)))]).toEqual([a.id, []])
  }
})

test('nothing on a page comes from anywhere else', () => {
  for (const f of readdirSync(web, { recursive: true }) as string[]) {
    if (!/\.(js|css|html)$/.test(f)) continue
    expect([f, readFileSync(join(web, f), 'utf8').match(/(?:src|href)="(?:https?:)?\/\/|url\(['"]?(?:https?:)?\/\/|@import|\bimport\s*\(/)?.[0]]).toEqual([f, undefined])
  }
})

/** What came to Chrome after 60, as far as anybody might reach for it here. */
const NEWER = /\?\.[a-z[(]|\?\?|\bcatch\s*\{|\basync\s+(function|\()|\{\s*\.\.\.|,\s*\.\.\.\w+\s*\}|\.(flat|flatMap|matchAll|replaceAll|at|replaceChildren|allSettled|finally|toSorted|findLast)\(|Object\.(fromEntries|hasOwn)|\bglobalThis\b|\bBigInt\b|\bqueueMicrotask\b|\bstructuredClone\b|\d_\d/
const NEWER_CSS = /(^|[;{\s])(gap|row-gap|inset|aspect-ratio|backdrop-filter|scale|rotate|translate|accent-color)\s*:|\b(min|max|clamp)\(|:(is|where|has|focus-visible)\b/
test('a TV’s old browser can read its page', () => {
  for (const f of readdirSync(web, { recursive: true }) as string[]) {
    if (!/^(table|kit|scenes)\//.test(f) || !/\.(js|css)$/.test(f)) continue
    const text = readFileSync(join(web, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    // A pen has an at() of its own: p.at(x, y). An array's takes one short number.
    const bare = text.replace(/'[^'\n]*'|"[^"\n]*"/g, "''").replace(/\.at\((?!-?\d*\))/g, '.pen(')
    expect([f, (f.endsWith('.css') ? text.match(NEWER_CSS) : bare.match(NEWER))?.[0]]).toEqual([f, undefined])
  }
})
