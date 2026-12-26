// Every company, saved after every change. One SQLite file, plus a clean copy made every hour,
// keeping three: a backup that catches the live file halfway through a write can come back broken,
// and a copy can't.
import { Database } from 'bun:sqlite'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Company } from '../game/state'
import { log } from './log'

const COPIES = 3
/** Companies nobody has opened for longest go, when there are more than this. */
const COMPANIES = 200

class Damaged extends Error {}

export class Store {
  private db: Database
  constructor(private readonly dir: string) {
    mkdirSync(join(dir, 'copies'), { recursive: true })
    this.db = this.open()
  }
  private get file() { return join(this.dir, 'game-night.db') }
  private copies() { return readdirSync(join(this.dir, 'copies')).filter(f => /^\d+\.db$/.test(f)).sort() }

  private open(): Database {
    const empty = !existsSync(this.file) || !statSync(this.file).size
    if (empty && !this.copies().length) return this.ready(new Database(this.file))
    try {
      if (empty) throw new Damaged('the file is empty')
      return this.ready(new Database(this.file))
    } catch (e) {
      // Only a file that's really spoiled is put aside. One that's locked, or a disk that's away, is for whoever starts us again.
      if (!(e instanceof Damaged) && !/^SQLITE_(CORRUPT|NOTADB)/.test((e as { code?: string }).code ?? '')) throw e
      log('store', `the saved games can’t be read: ${(e as Error).message}`)
      for (const f of ['', '-journal', '-wal', '-shm']) if (existsSync(this.file + f)) renameSync(this.file + f, `${this.file}${f}.${Date.now()}.broken`)
      for (const copy of this.copies().reverse()) {
        try {
          const from = this.ready(new Database(join(this.dir, 'copies', copy)))
          from.run('VACUUM INTO ?', [this.file])
          from.close()
          log('store', `went back to the copy ${copy}`)
          return this.ready(new Database(this.file))
        } catch { /* try the one before */ }
      }
      return this.ready(new Database(this.file))
    }
  }
  private ready(db: Database): Database {
    db.run('PRAGMA busy_timeout = 4000')
    // The plain journal, not WAL: the volume may be a network share.
    db.run('PRAGMA journal_mode = DELETE')
    db.run('PRAGMA synchronous = FULL')
    const ok = db.query('PRAGMA quick_check').get() as { quick_check: string }
    if (ok.quick_check !== 'ok') { db.close(); throw new Damaged(ok.quick_check) }
    db.run('CREATE TABLE IF NOT EXISTS company (id TEXT PRIMARY KEY, at INTEGER NOT NULL, state TEXT NOT NULL)')
    db.run('CREATE TABLE IF NOT EXISTS stage (code TEXT PRIMARY KEY, company TEXT NOT NULL, at INTEGER NOT NULL)')
    return db
  }

  save(c: Company) { this.db.run('INSERT INTO company VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET at = ?2, state = ?3', [c.id, c.at, JSON.stringify(c)]) }
  load(id: string): Company | undefined {
    const row = this.db.query('SELECT state FROM company WHERE id = ?').get(id) as { state: string } | null
    return row ? JSON.parse(row.state) : undefined
  }
  companies(): Company[] { return (this.db.query('SELECT state FROM company ORDER BY at DESC LIMIT 12').all() as { state: string }[]).map(r => JSON.parse(r.state)) }
  /** The shelf isn't endless: whoever hasn't been out for longest makes room. */
  private tidy() {
    this.db.run('DELETE FROM company WHERE id NOT IN (SELECT id FROM company ORDER BY at DESC LIMIT ?)', [COMPANIES])
    this.db.run('DELETE FROM stage WHERE company NOT IN (SELECT id FROM company)')
  }

  bind(code: string, company: string) { this.db.run('INSERT INTO stage VALUES (?1, ?2, ?3) ON CONFLICT (code) DO UPDATE SET company = ?2, at = ?3', [code, company, Date.now()]) }
  bound(code: string): string | undefined { return (this.db.query('SELECT company FROM stage WHERE code = ?').get(code) as { company: string } | null)?.company }

  /** A clean copy, and only the newest three. */
  copy() {
    const f = join(this.dir, 'copies', `${Date.now()}.db`)
    try { this.tidy(); this.db.run('VACUUM INTO ?', [f]) } catch (e) { rmSync(f, { force: true }); return log('store', `no copy this hour: ${(e as Error).message}`) }
    for (const old of this.copies().slice(0, -COPIES)) rmSync(join(this.dir, 'copies', old), { force: true })
  }
  close() { this.db.close() }
}
