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

test('nothing on a page comes from anywhere else, and a TV’s old browser can read its scripts', () => {
  for (const f of readdirSync(web, { recursive: true }) as string[]) {
    if (!/\.(js|css|html)$/.test(f)) continue
    const text = readFileSync(join(web, f), 'utf8')
    expect([f, text.match(/(?:src|href)="(?:https?:)?\/\/|url\(['"]?(?:https?:)?\/\/|@import|\bimport\s*\(/)?.[0]]).toEqual([f, undefined])
    if (/^(table|kit|scenes)\/.*\.js$/.test(f)) expect([f, text.replace(/'[^'\n]*'|\/\*[\s\S]*?\*\/|\/\/.*/g, '').match(/\?\.[a-z[(]|\?\?|=>\s*\{?.*\bawait\b|\.replaceChildren/)?.[0]]).toEqual([f, undefined])
  }
})
