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
/** And this many are offered at the door. */
const SHELF = 12

class Damaged extends Error {}
const spoiled = (e: unknown) => e instanceof Damaged || /^SQLITE_(CORRUPT|NOTADB)/.test((e as { code?: string }).code ?? '')

export class Store {
  private db: Database
  private shelf?: Company[]
  constructor(private readonly dir: string) {
    mkdirSync(join(dir, 'copies'), { recursive: true })
    this.db = this.open()
  }
  private get file() { return join(this.dir, 'game-night.db') }
  private copies() { return readdirSync(join(this.dir, 'copies')).filter(f => /^\d+\.db$/.test(f)).sort() }

  private open(): Database {
    for (const f of readdirSync(join(this.dir, 'copies'))) if (f.endsWith('.part')) rmSync(join(this.dir, 'copies', f), { force: true })
    const missing = !existsSync(this.file) || !statSync(this.file).size
    if (missing && !this.copies().length) return this.ready(new Database(this.file))
    try {
      if (missing) throw new Damaged('the file is empty')
      return this.ready(new Database(this.file), true)
    } catch (e) {
      // Only a file that's really spoiled is put aside. One that's locked, or a disk that's away, is for whoever starts us again.
      if (!spoiled(e)) throw e
      log('store', `the saved games can’t be read: ${(e as Error).message}`)
      const back = this.copies().reverse().find(c => this.restore(c))
      // Starting empty would look like nothing had ever been saved, and push the good copies out one by one.
      if (!back && this.copies().length) throw new Error('none of the copies can be put back, so nothing is started over them. Make room on the disk, or look in copies/')
      for (const f of ['', '-journal', '-wal', '-shm']) if (existsSync(this.file + f)) renameSync(this.file + f, `${this.file}${f}.${Date.now()}.broken`)
      if (back) { renameSync(`${this.file}.part`, this.file); log('store', `went back to the copy ${back}`) }
      return this.ready(new Database(this.file))
    }
  }
  /** Writes a good copy out beside the file, whole, before anything is moved. */
  private restore(copy: string): boolean {
    const part = `${this.file}.part`
    rmSync(part, { force: true })
    try {
      const from = this.ready(new Database(join(this.dir, 'copies', copy)), true)
      try { from.run('VACUUM INTO ?', [part]) } finally { from.close() }
      this.ready(new Database(part), true).close()
      return true
    } catch (e) {
      log('store', `the copy ${copy} is no use: ${(e as Error).message}`)
      rmSync(part, { force: true })
      return false
    }
  }
  /** `old`: it's been written before, so it has the companies' table, or it isn't ours. */
  private ready(db: Database, old = false): Database {
    try {
      db.run('PRAGMA busy_timeout = 4000')
      // The plain journal, not WAL: the volume may be a network share.
      db.run('PRAGMA journal_mode = DELETE')
      db.run('PRAGMA synchronous = FULL')
      const ok = db.query('PRAGMA quick_check').get() as { quick_check: string }
      if (ok.quick_check !== 'ok') throw new Damaged(ok.quick_check)
      if (old && !db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'company'").get()) throw new Damaged('there is nothing in it')
      db.run('CREATE TABLE IF NOT EXISTS company (id TEXT PRIMARY KEY, at INTEGER NOT NULL, state TEXT NOT NULL)')
      db.run('CREATE TABLE IF NOT EXISTS stage (code TEXT PRIMARY KEY, company TEXT NOT NULL, at INTEGER NOT NULL)')
      db.run('CREATE TABLE IF NOT EXISTS setting (name TEXT PRIMARY KEY, value TEXT NOT NULL)')
      return db
    } catch (e) { db.close(); throw e }
  }

  save(c: Company) { this.shelf = undefined; this.db.run('INSERT INTO company VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET at = ?2, state = ?3', [c.id, c.at, JSON.stringify(c)]) }
  load(id: string): Company | undefined { return this.read((this.db.query('SELECT state FROM company WHERE id = ?').get(id) as { state: string } | null)?.state) }
  /** Gone from the shelf at once, and from the copies as they're replaced, within three hours. */
  forget(id: string) {
    this.shelf = undefined
    this.db.run('DELETE FROM company WHERE id = ?', [id])
    this.db.run('DELETE FROM stage WHERE company = ?', [id])
  }
  /** One company that can't be read any more is that company's trouble, and nobody else's. */
  private read(state: string | undefined): Company | undefined {
    try {
      const c = state === undefined ? undefined : JSON.parse(state) as Company
      return c && Array.isArray(c.players) && Array.isArray(c.done) && typeof c.vars === 'object' ? c : undefined
    } catch { return }
  }
  /** Whoever played last, first. A company nobody has named yet was only people taking a part and leaving. */
  companies(): Company[] {
    if (this.shelf) return this.shelf
    const out: Company[] = []
    for (const r of this.db.query('SELECT state FROM company ORDER BY at DESC').iterate() as Iterable<{ state: string }>) {
      const c = this.read(r.state)
      if (c?.named && out.push(c) >= SHELF) break
    }
    return (this.shelf = out)
  }
  /** The shelf isn't endless: whoever hasn't been out for longest makes room, and before them whoever
   *  never got as far as a name. */
  private tidy() {
    this.shelf = undefined
    this.db.run(`DELETE FROM company WHERE at < ? AND state LIKE '%"named":false%'`, [Date.now() - 86_400_000])
    this.db.run('DELETE FROM company WHERE id NOT IN (SELECT id FROM company ORDER BY at DESC LIMIT ?)', [COMPANIES])
    this.db.run('DELETE FROM stage WHERE company NOT IN (SELECT id FROM company)')
  }

  bind(code: string, company: string) { this.db.run('INSERT INTO stage VALUES (?1, ?2, ?3) ON CONFLICT (code) DO UPDATE SET company = ?2, at = ?3', [code, company, Date.now()]) }
  bound(code: string): string | undefined { return (this.db.query('SELECT company FROM stage WHERE code = ?').get(code) as { company: string } | null)?.company }

  /** What's chosen once for the whole house. */
  setting(name: string): string | undefined { return (this.db.query('SELECT value FROM setting WHERE name = ?').get(name) as { value: string } | null)?.value }
  set(name: string, value: string) { this.db.run('INSERT INTO setting VALUES (?1, ?2) ON CONFLICT (name) DO UPDATE SET value = ?2', [name, value]) }

  /** A clean copy, and only the newest three. It has its name once it's whole. */
  copy() {
    const f = join(this.dir, 'copies', `${Date.now()}.db`)
    try {
      this.tidy()
      if (!this.db.query('SELECT 1 FROM company LIMIT 1').get()) return
      this.db.run('VACUUM INTO ?', [`${f}.part`])
      renameSync(`${f}.part`, f)
    } catch (e) { rmSync(`${f}.part`, { force: true }); return log('store', `no copy this hour: ${(e as Error).message}`) }
    for (const old of this.copies().slice(0, -COPIES)) rmSync(join(this.dir, 'copies', old), { force: true })
  }
  close() { this.db.close() }
}
