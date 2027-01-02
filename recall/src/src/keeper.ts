// The one that writes: takes things in, keeps repositories and pages fresh, learns what pieces mean, and makes the copies.
// It runs in a thread of its own. What it's fed is read by a child process with limits (extract.ts), never here.

import { existsSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { CHILD_KIB, CHILD_MS, COPIES, COPY_MS, EMBEDDINGS, GITHUB, KEPT_MS, MAX_ABOUT, MAX_LABEL, MAX_LINE, MAX_NOTE, MAX_PAGE, MAX_PIECES, MAX_REPO, NO_ROOM, REFRESH_MS, Unreadable, VERSIONS, free, noRoom, spare } from "./config.ts";
import { NoAnswer, embed, meet } from "./embed.ts";
import type { Line, Row } from "./extract.ts";
import { dot } from "./meaning.ts";
import { address, decoded, fetchTo, refused } from "./net.ts";
import { Outline, clean, split } from "./pieces.ts";
import { listed, ticked, titled } from "./public/note.js";
import { indexed } from "./public/words.js";
import { ABOUT, APP, APPS, CARRIED, COPIED, FILES, HOUSE, LIVE, MINE, PARTS, TOLD, WORDS, begun, copies, get, newId, ofKey, open, set, type Database, type Doc, type Source } from "./store.ts";

const BATCH = 200;
const PROBE = "The spare key hangs on the second hook behind the pantry door.";
/** Text any model can read, as long as the pieces are. */
const PLAIN = Array.from({ length: 40 }, (_, i) => `Shelf ${i + 1} holds jars of nails, a tin of paint and a ball of string.`).join(" ");
/** 0.1.0 said it in other words that begin the same, and they may still stand in the library. */
const FULL = "Recall is full. Remove something to make room.", WAS_FULL = "Recall is full%";
/** How long a removed thing stays whatever the disk says: the page offers Undo for eight seconds. */
const UNDO_MS = 10_000;
/** An app that never saw its first answer asks again: for so long the same text is the same note. */
const AGAIN_MS = 5 * 60_000;
/** Apps stop here, so there's room for people however many apps there are. */
const FOR_APPS = MAX_PIECES * 0.9;
const GONE = "That isn't in here any more. It may have been removed.";

class Full extends Error {}
export type Event = { event: "learned"; rows: [number, number, Float16Array][] } | { event: "dropped"; pieces: number[] } | { event: "moved"; shelf: number; to?: number; pieces: number[]; source: number } | { event: "forget"; style: number } | { event: "learning"; on: boolean } | { event: "changed" } | { event: "edited"; shelf: number } | { event: "trouble"; said: string };
type Own = Doc & { shelf: number; home: string; kind: string };
/** An app, as the cluster names it: its name in the env, and the folder it runs. */
export type App = { app: string; folder: string };

const now = () => Date.now();
const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** Every source has its own minute of the day, so the daily visits are spread out and stay where they are. */
const tomorrow = (id: number) => { const soonest = now() + REFRESH_MS / 2, at = Math.floor(soonest / REFRESH_MS) * REFRESH_MS + ((id * 7919) % 1440) * 60_000; return at < soonest ? at + REFRESH_MS : at; };
/** What went wrong, for the person. */
const plain = (error: unknown) => (error instanceof Unreadable || error instanceof Full ? error.message : noRoom(error) ? NO_ROOM : "");

/** A label's name as it's kept, so that one typed twice is one. */
const named = (name: unknown) => clean(String(name ?? "")).normalize().toLowerCase().replace(/\s+/g, " ").trim().slice(0, MAX_LABEL).toWellFormed().trim();
/** A file's name without the number it got where its name was taken. */
const single = (key: string) => key.replace(/ \(\d+\)(\.[^.]{1,8})?$/, "$1");

export class Keeper {
  private pieces: number;
  private wake: (() => void)[] = [];
  private hushed = 0;
  private model: Float32Array | null = null;
  private checked = 0;
  private batch = 4;
  stopped = false;

  constructor(private db: Database, private tell: (event: Event) => void) {
    this.pieces = (db.query("SELECT count(*) AS n FROM pieces").get() as { n: number }).n;
  }

  async start(): Promise<void> {
    const { db } = this;
    // What was being read when it stopped is read again; what broke it three times is left out.
    await this.surely(() => db.transaction(() => {
      db.run("UPDATE docs SET state = 'waiting' WHERE state = 'reading' AND file <> ''");
      db.run("UPDATE docs SET hash = '' WHERE state = 'reading'");
      db.run("UPDATE sources SET state = 'waiting' WHERE state = 'reading'");
      db.run("UPDATE docs SET state = 'gone' WHERE source NOT IN (SELECT id FROM sources)");
    })());
    void this.lane(() => this.sweep() ?? this.again());
    void this.lane(() => this.nextFile() ?? this.nextSource("page"));
    void this.lane(() => this.nextSource("repo"));
    void this.learn();
    void this.copying();
  }

  // --- What the page and the house's door ask -------------------------------------------------------------------------
  // `by` is the shelf at which whoever asks reads. What stands above it isn't there for them, to change or to be told of.
  // `shelf` is where they want it, which the server has checked.

  /** A note or a file, with the shelf it's on and its source's name for itself. */
  private own(id: number, by: number): Own | null {
    return this.db.query("SELECT d.*, s.shared AS shelf, s.key AS home, s.kind FROM docs d JOIN sources s ON s.id = d.source WHERE d.id = ? AND d.state <> 'gone' AND s.kind IN ('notes', 'files') AND s.shared >= ?").get(id, by) as never;
  }

  /**
   * `key` is the page's own name for a new note, so one sent twice, because the first answer never came, is one note, on
   * the shelf that was asked for last.
   * `was` is when the note that's changed was last changed as far as the page knows: if that's not so, someone else did.
   */
  note({ text, id, key, was, labels = [], shelf, by }: { text: string; id?: number; key?: string; was?: number; labels?: string[]; shelf: number; by: number }): { id: number; title: string } | { conflict: true } {
    text = clean(String(text ?? "")).replace(/\s+$/, "");
    key = /^[0-9a-f]{32}$/.test(String(key)) ? key! : crypto.randomUUID();
    const { db } = this, sent = id ? null : (db.query("SELECT d.id FROM docs d JOIN sources s ON s.id = d.source WHERE d.key = ? AND s.kind = 'notes' AND s.shared >= ? AND d.state <> 'gone'").get(key, by) as Doc | null);
    if (sent) this.move({ id: sent.id, shelf, by });
    const old = id || sent ? this.own(id ?? sent!.id, by) : null, about = old?.key === ABOUT;
    if (id && old?.kind !== "notes") throw new Unreadable("That note isn't here any more.");
    if (sent) this.wear({ doc: sent.id, source: 0 }, labels, by);
    if (old && this.textOf(old.id) === text) return { id: old.id, title: old.title };
    if (id && was !== undefined && was !== old!.changed) return { conflict: true };
    if (old?.home === TOLD) return { id: this.remember({ text, instead: old.id, heard: old.heard }).id, title: text };
    if (about && text.length > MAX_ABOUT) throw new Unreadable(`Apps have this in mind in every conversation, so it's at most ${MAX_ABOUT.toLocaleString("en")} letters. This is ${text.length.toLocaleString("en")}.`);
    if (!about && !/\S/.test(text)) throw new Unreadable("There's nothing written yet.");
    if (text.length > MAX_NOTE) throw new Unreadable("That's too long for a note. Save it as a file and drop it in.");
    const title = about ? old!.title : titled(text), doc = this.keep(old, old?.source ?? this.source("notes", shelf).id, key, title, text, { past: old?.shelf });
    if (!old) this.wear({ doc, source: 0 }, labels, by);
    return { id: doc, title };
  }

  /** A box in a note, ticked or cleared. Only its own line changes, so nothing anyone else wrote is lost, and it's no version of its own. */
  tick({ id, line, at, on, by }: { id: number; line: string; at: number; on: boolean; by: number }): { was: number; changed: number; title: string } | { conflict: true } {
    const old = this.own(id, by);
    if (old?.kind !== "notes" || old.home === TOLD) throw new Unreadable("That note isn't here any more.");
    const said = this.textOf(id), text = ticked(said, String(line), at, on === true);
    if (text === null) return { conflict: true };
    if (text !== said) this.keep(old, old.source, "", old.key === ABOUT ? old.title : titled(text), text, { writer: this.writer(id, old.changed) });
    const { changed, title } = this.own(id, by)!;
    return { was: old.changed, changed, title };
  }

  /** A note as it was. What it says now is an earlier version from here on, and the one that's brought back isn't any more. */
  back({ id, version, was, by }: { id: number; version: number; was?: number; by: number }): { id: number } | { conflict: true } {
    const { db } = this, old = this.own(id, by), then = db.query("SELECT text, at FROM versions WHERE id = ? AND doc = ? AND shelf >= ?").get(version, id, by) as { text: string; at: number } | null;
    if (!old || !then) throw new Unreadable("That version isn't here any more.");
    if (was !== undefined && was !== old.changed) return { conflict: true };
    this.keep(old, old.source, "", old.key === ABOUT ? old.title : titled(then.text), then.text, { past: old.shelf, writer: this.writer(id, then.at) });
    db.query("DELETE FROM versions WHERE id = ?").run(version);
    return { id };
  }

  /** Which app wrote what a note says since then, or "" where it was a person. */
  private writer(doc: number, at: number): string { return (this.db.query("SELECT app FROM written WHERE doc = ? AND at = ?").get(doc, at) as { app: string } | null)?.app ?? ""; }
  private textOf(doc: number): string { return (this.db.query("SELECT text FROM pieces WHERE doc = ? ORDER BY seq").all(doc) as { text: string }[]).map((p) => p.text).join(""); }

  /** Writes a note, or another text for one that's there. With `past`, the shelf that one is on, what it said is kept as an earlier version. `as` is one that comes back, `writer` the app whose words these are, and `most` how full Recall may get with them. */
  private keep(old: Doc | null, source: number, key: string, title: string, text: string, { heard = "", past, as, writer = "", most = MAX_PIECES }: { heard?: string; past?: number; as?: { id: number; added: number; changed: number; wrote: number | null }; writer?: string; most?: number } = {}): number {
    const { db } = this, rows = split(text, "markdown").map((p): Row => [p.text, p.trail, p.loc, p.at]), outline = new Outline();
    outline.add(text);
    const more = rows.length - (old?.pieces ?? 0);
    if (most < MAX_PIECES && (more > 0 && this.pieces + more > most || free() < spare())) throw new Unreadable("Nothing was written: Recall is nearly full, and the room that's left is kept for people. Someone has to remove something first.");
    this.room(more);
    const kept = old ? this.meaningOf(old.id) : undefined, said = old && past !== undefined ? this.textOf(old.id) : "";
    // Two changes never have the same time, or the second would pass for the first.
    const time = as?.changed ?? Math.max(now(), (old?.changed ?? 0) + 1);
    const doc = db.transaction(() => {
      const at = old?.id ?? as?.id ?? newId(db, "docs");
      if (said) {
        db.query("INSERT INTO versions SELECT ?, id, coalesce(wrote, ?), changed, ?, ? FROM docs WHERE id = ?").run(newId(db, "versions"), past!, now(), said, at);
        // So many of each shelf's: whoever can't read one of them can't tell from the others that it's there.
        db.query("DELETE FROM versions WHERE doc = ?1 AND id IN (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY shelf ORDER BY at DESC) AS n FROM versions WHERE doc = ?1) WHERE n > ?2)").run(at, VERSIONS);
      }
      if (old) this.dropPieces(at); else db.query("INSERT INTO docs (id, source, key, title, type, state, added, changed, wrote) VALUES (?, ?, ?, ?, 'markdown', 'ready', ?, ?, ?)").run(at, source, key, title, as?.added ?? time, time, as?.wrote ?? null);
      if (writer) db.query("INSERT INTO written VALUES (?, ?, ?)").run(at, time, writer);
      db.query("DELETE FROM written WHERE doc = ?1 AND at <> ?2 AND at NOT IN (SELECT at FROM versions WHERE doc = ?1)").run(at, time);
      this.write({ id: at, title, key: "" }, rows, 0, kept);
      db.query("UPDATE docs SET title = ?, pieces = ?, lines = ?, outline = ?, bytes = ?, changed = ?, heard = ?, wrote = CASE WHEN ? THEN NULL ELSE wrote END WHERE id = ?").run(title, rows.length, outline.total, outline.toString(), text.length, time, heard, past === undefined ? 0 : 1, at);
      return at;
    })();
    this.flush();
    this.edited((db.query("SELECT shared FROM sources WHERE id = ?").get(source) as Source).shared);
    return doc;
  }

  /** A line that an app is asked to remember, with the words it's from. `instead` is the one whose place it takes, where that's about the same thing. */
  remember({ text, heard = "", instead }: { text: string; heard?: string; instead?: number }): { id: number; text: string; instead: string } {
    const line = clean(String(text ?? "")).replace(/\s+/g, " ").trim(), told = this.db.query("SELECT * FROM sources WHERE key = ?").get(TOLD) as Source;
    if (!/[\p{L}\p{N}]/u.test(line)) throw new Unreadable("There's nothing in it to write down.");
    if (line.length > MAX_LINE) throw new Unreadable(`A line is at most ${MAX_LINE} letters. Say it shorter, or write it as a note.`);
    const one = (where: string, ...args: (string | number)[]) => this.db.query(`SELECT * FROM docs WHERE source = ? AND state <> 'gone' AND ${where}`).get(told.id, ...args) as Doc | null;
    const old = instead === undefined ? null : one("id = ?", instead), same = one("lower(title) = lower(?)", line);
    if (instead !== undefined && !old) throw new Unreadable("That line isn't here any more.");
    if (same && old && same.id !== old.id) this.out(old.id, HOUSE);
    const id = same && same.title === line ? same.id : this.keep(same ?? old, told.id, crypto.randomUUID(), line, line, { heard: clean(String(heard)).replace(/\s+/g, " ").trim().slice(0, 1000) });
    return { id, text: line, instead: old && old.id !== same?.id ? old.title : "" };
  }

  /** Takes back such a line, and says which. */
  forget({ id }: { id: number }): { text: string } {
    const old = this.own(id, HOUSE);
    if (old?.home !== TOLD) throw new Unreadable("That line isn't here any more.");
    this.removeDoc({ id, by: HOUSE });
    return { text: old.title };
  }

  // --- What an app writes ---------------------------------------------------------------------------------------------
  // Which app it is comes from the cluster (caller.ts), never from what it sends. It reads at My apps, and what it may
  // change is what has its label.

  /** A new note, on My apps, with the app's label and others that are wanted. Another app's label isn't for it to give, so that's `left`. */
  save({ app, folder, text, labels = [] }: App & { text: string; labels?: string[] }): { id: number; title: string; shelf: number; labels: string[]; left: string[]; again: boolean } {
    text = clean(text).trimEnd();
    if (!/\S/.test(text)) throw new Unreadable("Nothing was saved: there's nothing written in it.");
    if (text.length > MAX_NOTE) throw new Unreadable("Nothing was saved: that's too long for a note.");
    const { db } = this, word = this.sign({ app, folder }), others = new Set((db.query(`SELECT word FROM ${WORDS} WHERE label <> ?`).all(APP + app) as { word: string }[]).map((w) => w.word));
    const wanted = [...new Set(labels.map(named))].filter((l) => l && l !== word), left = wanted.filter((l) => others.has(l)), hash = new Bun.CryptoHasher("sha256").update(`${app}\n${text}`).digest("hex");
    const had = db.query("SELECT id FROM docs WHERE state <> 'gone' AND source IN (SELECT id FROM sources WHERE kind = 'notes' AND shared >= ?) AND hash = ? AND added > ?").get(APPS, hash, now() - AGAIN_MS) as Doc | null;
    const id = had?.id ?? db.transaction(() => {
      const id = this.keep(null, this.source("notes", APPS).id, crypto.randomUUID(), titled(text), text, { writer: app, most: FOR_APPS });
      db.query("UPDATE docs SET hash = ? WHERE id = ?").run(hash, id);
      this.wear({ doc: id, source: 0 }, [APP + app, ...wanted.filter((l) => !others.has(l))], MINE);
      return id;
    })();
    const { title, shelf } = this.own(id, APPS)!;
    return { id, title, shelf, labels: (db.query(`SELECT coalesce(w.word, l.name) AS word FROM labelled l LEFT JOIN ${WORDS} w ON w.label = l.name WHERE l.doc = ? ORDER BY w.word IS NULL, word`).all(id) as { word: string }[]).map((l) => l.word), left, again: Boolean(had) };
  }

  /** One passage of a note becomes another, or without `old` something is added at its end. Where that passage isn't there just once nothing changes, and `times` says how often it is. */
  change({ app, folder, id, old, text }: App & { id: number; old: string; text: string }): { title: string; shelf: number; same: boolean } | { times: number } {
    const { db } = this, doc = this.own(id, APPS);
    if (!doc) throw new Unreadable(`Nothing was changed: there's no note ${id} here. It may have been removed: search for it.`);
    if (doc.kind !== "notes" || doc.home === TOLD || doc.key === ABOUT) throw new Unreadable("Nothing was changed: that isn't a note that an app can change.");
    if (!db.query("SELECT 1 FROM labelled WHERE name = ? AND doc = ?").get(APP + app, id)) {
      // It has to be there to be put on.
      const word = this.sign({ app, folder });
      this.edited(MINE);
      throw new Unreadable(`Nothing was changed: that note doesn't have your label, “${word}”. The person can put it on that note on Recall's page, and then you may change it.`);
    }
    const said = this.textOf(id), next = replaced(said, old, text);
    if (typeof next === "number") return { times: next };
    if (!/\S/.test(next)) throw new Unreadable("Nothing was changed: that would leave nothing in the note, and only a person can remove one.");
    if (next.length > MAX_NOTE) throw new Unreadable("Nothing was changed: the note would be too long.");
    if (next !== said) this.keep(doc, doc.source, "", titled(next), next, { past: doc.shelf, writer: app, most: FOR_APPS });
    return { title: titled(next), shelf: doc.shelf, same: next === said };
  }

  /** An app's label, there from the first time it wants to write, and the word on it. */
  private sign({ app, folder }: App): string {
    const { db } = this;
    db.transaction(() => { db.query("INSERT OR IGNORE INTO writers VALUES (?, ?)").run(app, folder); db.query("INSERT OR IGNORE INTO labels VALUES (?)").run(APP + app); })();
    return (db.query(`SELECT word FROM ${WORDS} WHERE label = ?`).get(APP + app) as { word: string }).word;
  }

  // --- Files, pages and repositories ----------------------------------------------------------------------------------

  /** A file that's already on disk, under the hash of what's in it. Two different files of one name are both kept. */
  file({ part, hash, name, bytes, labels = [], shelf, by }: { part: string; hash: string; name: string; bytes: number; labels?: string[]; shelf: number; by: number }): { id: number; title: string; had: boolean } {
    const { db } = this, source = this.source("files", shelf);
    name = clean(name).replace(/[\n\t/\\]+/g, " ").trim().slice(0, 200) || "file";
    const same = this.sameFile(source.id, hash, name);
    if (same) { rmSync(part, { force: true }); this.wear({ doc: same.id, source: 0 }, labels, by); return { id: same.id, title: same.key, had: true }; }
    renameSync(part, join(FILES, hash));
    db.query("UPDATE docs SET state = 'gone' WHERE source = ? AND file = ? AND key = ? AND state = 'failed'").run(source.id, hash, name);
    const key = this.freeName(source.id, name), id = newId(db, "docs");
    db.query("INSERT INTO docs (id, source, key, title, file, bytes, state, added, changed) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?, ?)").run(id, source.id, key, key, hash, bytes, now(), now());
    this.wear({ doc: id, source: 0 }, labels, by);
    this.changed();
    return { id, title: key, had: false };
  }
  /** The same file on that shelf, under the name it was given there, "plan (2).md" included. */
  private sameFile(source: number, hash: string, name: string): { id: number; key: string } | undefined {
    return (this.db.query("SELECT id, key FROM docs WHERE source = ? AND file = ? AND state NOT IN ('gone', 'failed')").all(source, hash) as { id: number; key: string }[]).find((d) => d.key === name || single(d.key) === single(name));
  }
  private freeName(source: number, name: string): string {
    const taken = this.db.query("SELECT 1 FROM docs WHERE source = ? AND key = ? AND state <> 'gone'");
    let key = name;
    for (let n = 2; taken.get(source, key); n++) key = name.replace(/(\.[^.]{1,8})?$/, ` (${n})$1`);
    return key;
  }

  /** An address: a public repository, or a page. Another shelf may have it too, and isn't mentioned. */
  add({ address: given, labels = [], shelf, by }: { address: string; labels?: string[]; shelf: number; by: number }): { id: number; kind: string; title: string; had: boolean } {
    const { kind, key, title } = whatIs(given), { db } = this, had = this.sameSource(kind, key, shelf);
    if (had) { this.wear({ doc: 0, source: had.id }, labels, by); this.set({ id: had.id, refresh: true, by: shelf }); return { id: had.id, kind, title: had.title, had: true }; }
    const id = newId(db, "sources");
    db.query("INSERT INTO sources (id, kind, key, title, shared, state, added) VALUES (?, ?, ?, ?, ?, 'waiting', ?)").run(id, kind, key, title, shelf, now());
    this.wear({ doc: 0, source: id }, labels, by);
    this.changed();
    return { id, kind, title, had: false };
  }
  private sameSource(kind: string, key: string, shelf: number): Source | null {
    const had = this.db.query("SELECT * FROM sources WHERE kind = ? AND shared = ? AND (key = ? OR (kind = 'repo' AND lower(key) = lower(?)))").get(kind, shelf, key, key) as Source | null;
    if (had?.state === "gone") throw new Unreadable("It's still being removed. Try again in a moment.");
    return had;
  }

  /** Puts a note or a file on another shelf, in one stroke with its words in the index. Returns what it is there: where the same file stood already, that one. */
  move({ id, shelf, by }: { id: number; shelf: number; by: number }): { id: number } {
    const { db } = this, doc = this.own(id, by);
    if (!doc || doc.home === TOLD || doc.key === ABOUT) throw new Unreadable(GONE);
    if (doc.shelf === shelf) return { id };
    const { id: source } = this.source(doc.kind, shelf), same = doc.kind === "files" && this.sameFile(source, doc.file, doc.key);
    if (same) { db.query("INSERT OR IGNORE INTO labelled SELECT name, ?, 0 FROM labelled WHERE doc = ?").run(same.id, id); this.out(id, doc.shelf); return { id: same.id }; }
    const pieces = db.query("SELECT id, trail, text FROM pieces WHERE doc = ?").all(id) as { id: number; trail: string; text: string }[];
    db.transaction(() => {
      // The "(2)" it got where it stood says that there's another of that name there.
      const key = this.freeName(source, single(doc.key)), title = doc.title === doc.key ? key : doc.title;
      db.query("UPDATE docs SET source = ?, key = ?, title = ?, wrote = coalesce(wrote, ?) WHERE id = ?").run(source, key, title, doc.shelf, id);
      const out = db.query("DELETE FROM words WHERE rowid = ?"), into = db.query("INSERT INTO words (rowid, src, title, trail, body) VALUES (?, ?, ?, ?, ?)"), named = this.titled({ kind: doc.kind, title, key });
      for (const p of pieces) { out.run(p.id); into.run(p.id, `s${source}`, named, indexed(p.trail), indexed(p.text)); }
    })();
    this.moved(doc.shelf, shelf, pieces.map((p) => p.id), source);
    this.changed();
    return { id };
  }

  /** A repository or a page: another shelf, or another look at it. */
  set({ id, shelf, refresh, by }: { id: number; shelf?: number; refresh?: boolean; by: number }): { id: number } {
    const { db } = this, source = db.query("SELECT * FROM sources WHERE id = ? AND kind IN ('repo', 'page') AND state <> 'gone' AND shared >= ?").get(id, by) as Source | null;
    if (!source) throw new Unreadable(GONE);
    if (shelf !== undefined && shelf !== source.shared) {
      const same = this.sameSource(source.kind, source.key, shelf);
      if (same) { db.query("INSERT OR IGNORE INTO labelled SELECT name, 0, ? FROM labelled WHERE doc = 0 AND source = ?").run(same.id, id); this.removeSource({ id, by }); return { id: same.id }; }
      db.query("UPDATE sources SET shared = ? WHERE id = ?").run(shelf, id);
      this.moved(source.shared, shelf);
    }
    if (refresh) db.query("UPDATE sources SET state = 'waiting', tries = 0, fails = 0 WHERE id = ? AND state IN ('ready', 'failed')").run(id);
    this.changed();
    return { id };
  }

  removeSource({ id, by }: { id: number; by: number }): null {
    const gone = this.db.query("UPDATE sources SET state = 'gone' WHERE id = ? AND kind IN ('repo', 'page') AND shared >= ? RETURNING shared").get(id, by) as Source | null;
    if (gone) { this.visiting.get(id)?.abort(); this.moved(gone.shared); }
    this.changed();
    return null;
  }

  /** A note or a file goes at once from everywhere else, and can come back for a while. */
  removeDoc({ id, by }: { id: number; by: number }): null {
    const doc = this.own(id, by);
    if (!doc || doc.key === ABOUT) return null;
    this.db.transaction(() => this.bin(doc, by, this.moment()))();
    this.removedFrom(doc.shelf);
    return null;
  }
  /** Now, or a moment later where something was removed just now: what has the same time went together. */
  private moment(): number { let at = now(); while (this.db.query("SELECT 1 FROM removed WHERE at = ?").get(at)) at++; return at; }
  private bin({ id, kind }: Own, by: number, at: number): void {
    const { db } = this;
    db.query("INSERT OR REPLACE INTO removed SELECT id, source, key, title, type, file, bytes, added, changed, heard, wrote, ?, ?, ? FROM docs WHERE id = ?").run(kind === "notes" ? this.textOf(id) : "", at, by, id);
    db.query("UPDATE docs SET state = 'gone' WHERE id = ?").run(id);
    this.reading.get(id)?.abort();
  }
  private removedFrom(shelf: number): void {
    this.moved(shelf);
    this.changed();
    // Where someone removes things to make room, it's there as soon as Undo is over.
    if (free() < spare() * 1.5) void later(UNDO_MS + 100).then(() => this.clear()).catch((error) => this.complain(error));
  }
  /** Goes with nothing to bring back: it's here in another place. */
  private out(id: number, shelf: number): void { this.db.query("UPDATE docs SET state = 'gone' WHERE id = ?").run(id); this.reading.get(id)?.abort(); this.moved(shelf); this.changed(); }

  /** What was removed comes back, with its labels and its versions, where it was, for whoever reads every shelf or could undo it. A file is read anew. */
  restore({ id, by }: { id: number; by: number }): { id: number } {
    const { db } = this, label = db.query("SELECT at FROM removed WHERE id = ? AND source = 0 AND by >= ?").get(id, by) as { at: number } | null;
    if (label) {
      // One whose file is gone doesn't keep the others from coming back.
      for (const { id } of this.binned(label.at)) try { this.restore({ id, by }); } catch (error) { if (!(error instanceof Unreadable)) throw error; }
      db.query("DELETE FROM removed WHERE id = ?").run(id);
      this.edited(MINE);
      return { id };
    }
    const was = db.query("SELECT r.*, s.kind, s.shared AS shelf FROM removed r JOIN sources s ON s.id = r.source WHERE r.id = ?1 AND s.shared >= ?2 AND r.by >= ?2").get(id, by) as (Own & { text: string }) | null;
    if (!was) { if (this.own(id, by)) return { id }; throw new Unreadable(GONE); }
    const same = was.file && this.sameFile(was.source, was.file, was.key);
    if (same) { this.purge(id); this.changed(); return { id: same.id }; }
    if (was.file && !existsSync(join(FILES, was.file))) { this.purge(id); throw new Unreadable("The file itself isn't here any more, so it can't come back."); }
    // What's left of it in the index goes first, so it isn't there twice.
    this.dropPieces(id);
    this.flush();
    db.transaction(() => {
      db.query("DELETE FROM docs WHERE id = ?").run(id);
      if (was.kind === "notes") this.keep(null, was.source, was.key, was.title, was.text, { heard: was.heard, as: was });
      else db.query("INSERT INTO docs (id, source, key, title, file, bytes, state, added, changed, wrote) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?)").run(id, was.source, this.freeName(was.source, was.key), was.title, was.file, was.bytes, was.added, was.changed, was.wrote);
      db.query("DELETE FROM removed WHERE id = ?").run(id);
      db.query("INSERT OR IGNORE INTO labels SELECT name FROM labelled WHERE doc = ?").run(id);
    })();
    this.moved(was.shelf, was.shelf);
    this.changed();
    return { id };
  }

  /** One of the removed, for good: only whoever reads Mine has them in a list. */
  forgetDoc({ id }: { id: number }): null { this.purge(id); this.edited(MINE); return null; }

  /** What was removed with a label, all of it at that moment. */
  private binned(at: number): { id: number }[] { return this.db.query("SELECT id FROM removed WHERE at = ? AND source > 0").all(at) as { id: number }[]; }
  private purge(id: number): void {
    const { db } = this, was = db.query("SELECT file, source, at FROM removed WHERE id = ?").get(id) as { file: string; source: number; at: number } | null;
    if (!was) return;
    if (!was.source) for (const { id } of this.binned(was.at)) this.purge(id);
    // The file first: on a full disk the library can only write again once that's gone.
    this.unlink(was.file, id);
    db.query("DELETE FROM removed WHERE id = ?").run(id);
    this.strip(id);
  }
  /** Nothing is left that a document's labels and versions could belong to. */
  private strip(doc: number): void { for (const from of ["labelled", "versions", "written"]) this.db.query(`DELETE FROM ${from} WHERE doc = ?`).run(doc); }
  /** A file goes from the disk with the last one that needs it. `but` is one of the removed that doesn't any more. */
  private unlink(file: string, but = 0): void { if (file && !this.db.query("SELECT 1 FROM docs WHERE file = ?1 AND state <> 'gone' UNION SELECT 1 FROM removed WHERE file = ?1 AND id <> ?2").get(file, but)) rmSync(join(FILES, file), { force: true }); }

  /**
   * What was removed and what notes said before go after a while, and sooner where the disk is nearly full: the files first,
   * since only they make room there at once, and for `need` bytes more where they're enough for it. What was removed this
   * moment stays, so Undo does what it says.
   */
  clear({ need = 0 }: { need?: number } = {}): null {
    const { db } = this, old = now() - KEPT_MS, short = (more = 0) => free() < spare() * 1.5 + more, all = (where: string, ...args: number[]) => db.query(`SELECT id, bytes FROM removed WHERE ${where} ORDER BY at`).all(...args) as { id: number; bytes: number }[];
    const files = all("file <> '' AND at < ?", now() - UNDO_MS), most = files.reduce((sum, f) => sum + f.bytes, 0);
    if (short(need - most)) need = 0;
    for (const { id } of files) { if (!short(need)) break; this.purge(id); }
    for (const { id } of all("at < ?", old)) this.purge(id);
    db.query("DELETE FROM versions WHERE until < ?").run(old);
    if (!short()) return null;
    const rest = all("at < ?", now() - UNDO_MS);
    for (const { id } of rest) this.purge(id);
    if (db.run("DELETE FROM versions").changes || rest.length) this.edited(MINE);
    return null;
  }

  // --- Labels ---------------------------------------------------------------------------------------------------------

  /** Puts a label on something, or takes it off. The others on it are left alone, since someone else may be at them. */
  label({ id, source, name, on, by }: { id?: number; source?: number; name: string; on: boolean; by: number }): null {
    const { db } = this, label = this.known(name, by), doc = id ? (db.query("SELECT d.*, s.kind, s.key AS home FROM docs d JOIN sources s ON s.id = d.source WHERE d.id = ? AND d.state <> 'gone'").get(id) as Own | null) : null;
    const whole = db.query("SELECT * FROM sources WHERE id = ? AND state <> 'gone' AND shared >= ?").get(doc?.source ?? source ?? 0, by) as Source | null, own = whole && /notes|files/.test(whole.kind);
    if (!whole || own && !doc || doc?.key === ABOUT || doc?.home === TOLD) throw new Unreadable(GONE);
    if (!label) throw new Unreadable(String(name).startsWith(APP) ? "That label isn't here any more." : "Type a name for the label first.");
    const it = { doc: own ? doc!.id : 0, source: own ? 0 : whole.id };
    if (on) this.wear(it, [label], by); else db.query("DELETE FROM labelled WHERE name = ? AND doc = ? AND source = ?").run(label, it.doc, it.source);
    this.edited(whole.shared);
    return null;
  }
  /** A label by its name: what's typed as it's kept, and an app's only as one that's there for whoever asks. */
  private known(name: unknown, by: number): string {
    if (!String(name).startsWith(APP)) return named(name);
    return (this.db.query(`SELECT name FROM labels WHERE name = ?1 AND (?2 = ${MINE} OR EXISTS (SELECT 1 FROM ${CARRIED} c WHERE c.name = ?1 AND c.shelf >= ?2))`).get(String(name), by) as { name: string } | null)?.name ?? "";
  }
  private wear({ doc, source }: { doc: number; source: number }, names: unknown, by: number): void {
    const { db } = this, all = [...new Set((Array.isArray(names) ? names : []).map((name) => this.known(name, by)))].filter(Boolean);
    if (all.length) db.transaction(() => { for (const name of all) { db.query("INSERT OR IGNORE INTO labels VALUES (?)").run(name); db.query("INSERT OR IGNORE INTO labelled VALUES (?, ?, ?)").run(name, doc, source); } })();
  }
  /** A label that nothing has goes for good. */
  forgetLabel({ name }: { name: string }): null {
    const { db } = this, label = this.known(name, MINE);
    if (db.query(`SELECT 1 FROM ${CARRIED} WHERE name = ?`).get(label)) throw new Unreadable("That label is on something again, so it stays.");
    db.transaction(() => { for (const from of ["labelled", "labels"]) db.query(`DELETE FROM ${from} WHERE name = ?`).run(label); })();
    this.edited(MINE);
    return null;
  }
  /** A label and everything that has it, for whoever reads Mine. It's one of the removed, by the number that's returned, and comes back with its notes and files. A page or a repository is added again by its address. */
  removeLabel({ name }: { name: string }): { id: number } {
    const { db } = this, label = this.known(name, MINE), at = this.moment(), all = db.query(`SELECT doc, source, shelf, kind FROM ${CARRIED} WHERE name = ?`).all(label) as { doc: number; source: number; shelf: number; kind: string }[], id = newId(db, "docs");
    db.transaction(() => {
      for (const { doc, source } of all) if (doc) this.bin(this.own(doc, MINE)!, MINE, at); else { db.query("UPDATE sources SET state = 'gone' WHERE id = ?").run(source); this.visiting.get(source)?.abort(); }
      if (all.some((one) => one.doc)) db.query("INSERT INTO removed VALUES (?, 0, ?, ?, 'label', '', 0, ?, ?, '', NULL, '', ?, ?)").run(id, label, label, at, at, at, MINE);
      db.query("DELETE FROM labels WHERE name = ?").run(label);
    })();
    this.removedFrom(Math.max(MINE, ...all.map((one) => one.shelf)));
    return { id };
  }

  /** Recall is asked to stop, so whatever is being read isn't to blame for it, and nobody has to hear how it ended. */
  leave(): null {
    this.stopped = true;
    this.copier?.kill("SIGKILL");
    for (const each of [...this.reading.values(), ...this.visiting.values()]) each.abort();
    this.db.run("UPDATE docs SET tries = 0 WHERE state = 'reading'");
    this.db.run("UPDATE sources SET tries = 0 WHERE state = 'reading'");
    return null;
  }

  /** The notice about a restored library was read, and what's on the shelves looked over: the other apps may come in again. */
  seen(): null { this.db.run("DELETE FROM meta WHERE key IN ('said', 'shut')"); this.moved(HOUSE); this.changed(); return null; }

  /** A question is being asked of the embeddings server, so the background gives way. */
  hush(): null { this.hushed = now() + 1200; return null; }
  ping(): null { return null; }

  // --- Writing ------------------------------------------------------------------------------------------------------

  /** Where a shelf has its notes, or its files. */
  private source(kind: string, shelf: number): Source { return this.db.query("SELECT * FROM sources WHERE kind = ? AND shared = ? AND key <> ? ORDER BY added, id LIMIT 1").get(kind, shelf, TOLD) as Source; }
  /** Something was moved `to` another shelf, or removed. Whoever reads at `shelf` or above it could see it there. */
  private moved(shelf: number, to?: number, pieces: number[] = [], source = 0): void { this.tell({ event: "moved", shelf, to, pieces, source }); }
  private changed(): void { this.tell({ event: "changed" }); this.kick(); }
  /** What something says or has on it is another now, for whoever reads at its shelf or above. */
  private edited(shelf: number): void { this.tell({ event: "edited", shelf }); this.kick(); }
  /** For whoever looks after Recall. What ends because it's asked to stop is nobody's trouble. */
  private complain(...words: unknown[]): void { if (!this.stopped) console.error("keeper:", ...words); }
  private kick(): void { for (const go of this.wake.splice(0)) go(); }
  private idle(ms: number): Promise<void> { return new Promise((done) => { const timer = setTimeout(done, ms); this.wake.push(() => { clearTimeout(timer); done(); }); }); }
  private room(more: number): void { if (this.pieces + more > MAX_PIECES) throw new Full(FULL); }

  private learned: [number, number, Float16Array][] = [];
  private dropped: number[] = [];
  /** Tells the finder once what was written is on disk. */
  private flush(): void {
    if (this.dropped.length) this.tell({ event: "dropped", pieces: this.dropped.splice(0) });
    if (this.learned.length) this.tell({ event: "learned", rows: this.learned.splice(0) });
  }

  /** Its title as the index has it, with a file's own name where that's another. */
  private titled = ({ kind, title, key }: { kind?: string; title: string; key: string }) => indexed(kind !== "notes" && key && key !== title ? `${title} ${key}` : title);

  private write(doc: { id: number; title: string; key: string }, rows: Row[], seq: number, kept?: Map<string, Uint8Array>): void {
    // Where it stands now: it may have been moved since its reading began.
    const { db } = this, { source } = db.query("SELECT source FROM docs WHERE id = ?").get(doc.id) as Doc;
    const piece = db.query("INSERT INTO pieces (doc, seq, loc, at, trail, text) VALUES (?, ?, ?, ?, ?, ?)");
    const words = db.query("INSERT INTO words (rowid, src, title, trail, body) VALUES (?, ?, ?, ?, ?)");
    const todo = db.query("INSERT INTO unlearned (piece) VALUES (?)"), known = db.query("INSERT INTO vectors (piece, v) VALUES (?, ?)");
    const title = this.titled(doc);
    for (const [text, trail, loc, at] of rows) {
      const id = Number(piece.run(doc.id, seq++, loc, at, trail, text).lastInsertRowid);
      words.run(id, `s${source}`, title, indexed(trail), indexed(text));
      const v = kept?.get(trail + "\n" + text);
      if (v) { known.run(id, v); this.learned.push([id, source, new Float16Array(v.slice().buffer)]); } else todo.run(id);
    }
    this.pieces += rows.length;
  }

  /** The meaning of a document's pieces by their text, so those that stay the same aren't worked out again. */
  private meaningOf(doc: number): Map<string, Uint8Array> {
    return new Map((this.db.query("SELECT p.trail, p.text, v.v FROM pieces p JOIN vectors v ON v.piece = p.id WHERE p.doc = ? LIMIT 5000").all(doc) as { trail: string; text: string; v: Uint8Array }[]).map((r) => [r.trail + "\n" + r.text, r.v]));
  }

  private dropPieces(doc: number, most = -1): number {
    const { db } = this;
    const ids = (db.query("SELECT id FROM pieces WHERE doc = ? LIMIT ?").all(doc, most) as { id: number }[]).map((r) => r.id);
    const out = ["pieces WHERE id", "words WHERE rowid", "vectors WHERE piece", "unlearned WHERE piece", "refused WHERE piece"].map((where) => db.query(`DELETE FROM ${where} = ?`));
    if (ids.length) db.transaction(() => { for (const id of ids) for (const each of out) each.run(id); set(db, "untidy", crypto.randomUUID()); })();
    this.pieces -= ids.length;
    this.dropped.push(...ids);
    return ids.length;
  }

  // --- The queue ----------------------------------------------------------------------------------------------------

  private async lane(next: () => Promise<void> | null): Promise<void> {
    while (!this.stopped) {
      try {
        const job = next();
        if (job) await job; else await this.idle(20_000);
      } catch (error) { this.complain(error); await later(2000); }
    }
  }

  /** What's being read now, sources and files, and the way to stop it. */
  private visiting = new Map<number, AbortController>();
  private reading = new Map<number, AbortController>();
  private there(id: number): boolean { const s = this.db.query("SELECT state FROM sources WHERE id = ?").get(id) as Source | null; return Boolean(s) && s!.state !== "gone"; }

  /** Clears out what was removed, a batch at a time. */
  private sweep(): Promise<void> | null {
    const { db } = this;
    // One that's being read is left until its reader has seen that it's gone.
    const doc = (db.query("SELECT id, file FROM docs WHERE state = 'gone' LIMIT 9").all() as { id: number; file: string }[]).find((d) => !this.reading.has(d.id));
    if (doc) return (async () => {
      const n = this.dropPieces(doc.id, BATCH * 2);
      this.flush();
      if (!n) {
        db.query("DELETE FROM docs WHERE id = ?").run(doc.id);
        if (!db.query("SELECT 1 FROM removed WHERE id = ?").get(doc.id)) this.strip(doc.id);
        this.unlink(doc.file);
        // There's room again, so what was left out for want of it gets another try.
        if (this.pieces < MAX_PIECES * 0.98) {
          db.query("UPDATE docs SET state = 'waiting', problem = '', note = '', tries = 0 WHERE file <> '' AND (state = 'failed' AND problem LIKE ?1 OR state = 'ready' AND note LIKE '%' || ?1)").run(WAS_FULL);
          db.query("UPDATE sources SET next = 1 WHERE (problem LIKE ?1 OR note LIKE ?1) AND state IN ('ready', 'failed')").run(WAS_FULL);
        }
        this.tell({ event: "changed" });
      }
      await later(0);
    })();
    const source = (db.query("SELECT id FROM sources WHERE state = 'gone'").all() as { id: number }[]).find((s) => !this.visiting.has(s.id));
    if (!source) return null;
    return (async () => {
      if (!db.query("UPDATE docs SET state = 'gone' WHERE source = ? AND state <> 'gone'").run(source.id).changes) { db.query("DELETE FROM sources WHERE id = ?").run(source.id); db.query("DELETE FROM labelled WHERE doc = 0 AND source = ?").run(source.id); }
      this.tell({ event: "changed" });
      await later(0);
    })();
  }

  private looked = 0;
  /** What found no room on the disk is read when there's some again. */
  private again(): null {
    if (now() - this.looked < 60_000 && now() > this.looked) return null;
    this.looked = now();
    const { db } = this, some = db.query("SELECT id, bytes FROM docs WHERE state = 'failed' AND problem = ? AND file <> '' ORDER BY bytes LIMIT 1").get(NO_ROOM) as Doc | null;
    this.clear({ need: (some?.bytes ?? 0) * 4 });
    if (some && free() > spare() * 1.5 + some.bytes * 4) { db.query("UPDATE docs SET state = 'waiting', problem = '', tries = 0 WHERE id = ?").run(some.id); this.looked = 0; this.changed(); }
    return null;
  }

  private nextFile(): Promise<void> | null {
    const { db } = this;
    const doc = db.query("SELECT * FROM docs WHERE state = 'waiting' ORDER BY tries, bytes > 5000000, added, id LIMIT 1").get() as Doc | null;
    if (!doc) return null;
    const fail = (problem: string) => { db.query("UPDATE docs SET state = 'failed', problem = ? WHERE id = ? AND state <> 'gone'").run(problem, doc.id); this.changed(); };
    if (doc.tries >= 3) return Promise.resolve(fail("Recall broke down three times while reading it, so it's left out."));
    db.query("UPDATE docs SET state = 'reading', tries = tries + 1 WHERE id = ?").run(doc.id);
    this.dropPieces(doc.id);
    const stop = new AbortController();
    this.reading.set(doc.id, stop);
    this.tell({ event: "changed" });
    return (async () => {
      try {
        const { problem } = await this.take(db.query("SELECT * FROM sources WHERE id = ?").get(doc.source) as Source, ["file", join(FILES, doc.file), doc.key], stop.signal, doc);
        if (stop.signal.aborted) return;
        if (problem) fail(problem); else this.changed();
      } catch (error) {
        if (stop.signal.aborted) return;
        if (!plain(error)) this.complain(error);
        await this.surely(() => fail(plain(error) || "Something went wrong while reading it."));
      } finally { this.reading.delete(doc.id); }
    })();
  }

  private nextSource(kind: "repo" | "page"): Promise<void> | null {
    const { db } = this;
    const source = db.query("SELECT * FROM sources WHERE kind = ? AND (state = 'waiting' OR (state IN ('ready', 'failed') AND next > 0 AND (next <= ? OR next > ?))) ORDER BY state = 'waiting' DESC, checked, added, id LIMIT 1").get(kind, now(), now() + 2 * REFRESH_MS) as Source | null;
    if (!source) return null;
    db.query("UPDATE sources SET state = 'reading', done = 0, total = 0, tries = tries + 1 WHERE id = ?").run(source.id);
    const stop = new AbortController();
    this.visiting.set(source.id, stop);
    this.tell({ event: "changed" });
    return (async () => {
      const part = join(PARTS, `source-${source.id}`);
      try {
        if (source.tries >= 5) throw new Unreadable("Recall broke down again and again while reading it, so it's left out.");
        await this.visit(source, part, stop.signal);
      } catch (error) {
        if (!plain(error)) this.complain(source.key, error);
        // What was read before stays, and says how old it is. It's tried again: in an hour, then less often.
        await this.surely(() => db.transaction(() => {
          db.query("UPDATE docs SET state = 'ready', hash = '', note = 'Only part of it was read.' WHERE source = ? AND state = 'reading'").run(source.id);
          const read = Boolean(db.query("SELECT 1 FROM docs WHERE source = ? AND state = 'ready' LIMIT 1").get(source.id));
          const again = now() + Math.min(REFRESH_MS, 3600_000 * 2 ** Math.min(source.fails, 5));
          db.query("UPDATE sources SET state = ?, problem = ?, next = ?, tries = 0, fails = fails + 1 WHERE id = ? AND state <> 'gone'").run(read ? "ready" : "failed", plain(error) || "Something went wrong while reading it.", again, source.id);
        })());
      } finally { this.visiting.delete(source.id); rmSync(part, { force: true }); this.flush(); this.changed(); }
    })();
  }

  /** Writes what became of something, which on a full disk may take until there's room. */
  private async surely(write: () => void): Promise<void> {
    for (let told = false; !this.stopped; ) try { return write(); } catch (error) {
      if (!told) this.complain(error);
      told = true;
      // Going on matters more than a third copy.
      if (noRoom(error) && copies().length > 1) rmSync(join(COPIED, copies().at(-1)!)); else await later(5000);
    }
  }

  /** Fetches a repository or a page, unless it's what it was, and reads it. */
  private async visit(source: Source, part: string, signal: AbortSignal): Promise<void> {
    const { db } = this;
    const same = () => db.query("UPDATE sources SET state = 'ready', problem = '', checked = ?, next = ?, tries = 0, fails = 0 WHERE id = ? AND state <> 'gone'").run(now(), tomorrow(source.id), source.id);
    // Where a part of it is missing it's fetched again, though it's what it was.
    const whole = !db.query("SELECT 1 FROM docs WHERE source = ? AND hash = '' AND state <> 'gone' LIMIT 1").get(source.id);
    const known = JSON.parse((whole && source.tag) || "{}") as { sha?: string; etag?: string; date?: string };
    const headers: Record<string, string> = {};
    if (known.etag) headers["if-none-match"] = known.etag;
    else if (known.date) headers["if-modified-since"] = known.date;
    let args: string[], sha = "";
    if (source.kind === "repo") {
      let { repo, ref, path } = ofKey(source.key);
      const fetched = () => fetchTo(part, `${GITHUB}/${repo}/archive/${ref || "HEAD"}.tar.gz`, {
        most: MAX_REPO, ms: 600_000, signal, headers,
        // GitHub names the commit in its redirect, so an unchanged repository costs one small request.
        onRedirect: (to) => { sha = /\/([0-9a-f]{40})$/.exec(to.pathname)?.[1] ?? ""; return !sha || sha !== known.sha; },
      });
      let got = await fetched();
      // In …/tree/fix/123/docs nothing tells where the branch ends and the folder begins, so more of it is taken for the branch.
      for (let n = 0; got.status === 404 && ref && path && n < 5; n++) {
        const [more, ...rest] = path.split("/");
        ref += `/${more}`; path = rest.join("/");
        got = await fetched();
        if (got.status !== 404) try { source.key = `${repo}@${ref}${path ? `:${path}` : ""}`; db.query("UPDATE sources SET key = ? WHERE id = ?").run(source.key, source.id); } catch { /* it's here twice, under both */ }
      }
      if (got.status === 304) return void same();
      if (got.status === 404) throw new Unreadable(`There's no public repository called ${repo}${ref ? ` with a branch or tag ${ofKey(source.key).ref}` : ""}.`);
      if (got.status !== 200) throw new Unreadable(refused(got.status, got.headers));
      known.etag = got.headers.get("etag") ?? "";
      args = ["repo", part, path];
    } else {
      const got = await fetchTo(part, source.key, { most: MAX_PAGE, ms: 60_000, signal, headers });
      if (got.status === 304) return void same();
      if (got.status !== 200) throw new Unreadable(refused(got.status, got.headers));
      known.etag = got.headers.get("etag") ?? "";
      known.date = got.headers.get("last-modified") ?? "";
      args = ["page", part, got.url, got.headers.get("content-type") ?? "", got.headers.get("content-encoding") ?? ""];
    }
    if (!this.there(source.id)) return;
    const { problem, seen, here, skipped, note, changed, cut } = await this.take(source, args, signal);
    if (signal.aborted) return;
    // Files that are no longer in the repository go. What's in it is known from its list, also where only a part was read.
    if (source.kind === "repo" && (here || !note)) {
      const docs = db.query("SELECT id, key FROM docs WHERE source = ? AND state <> 'gone'").all(source.id) as { id: number; key: string }[];
      const out = db.query("UPDATE docs SET state = 'gone' WHERE id = ?");
      db.transaction(() => { for (const doc of docs) if (here && !here.has(doc.key) || !note && !problem && !seen.has(doc.key)) out.run(doc.id); })();
    }
    if (problem) throw new Unreadable(problem);
    // Cut short by accident, it's fetched whole again next time, though it's the same.
    if (cut) sha = known.etag = known.date = "";
    db.query("UPDATE sources SET state = 'ready', problem = '', note = ?, skipped = ?, tag = ?, checked = ?, changed = CASE WHEN ? THEN ? ELSE changed END, next = ?, tries = 0, fails = 0 WHERE id = ? AND state <> 'gone'")
      .run(note, skipped, JSON.stringify({ sha, etag: known.etag, date: known.date }), now(), changed ? 1 : 0, now(), tomorrow(source.id), source.id);
  }

  // --- Reading, through the child -----------------------------------------------------------------------------------

  /** Runs the child and writes what it finds as it finds it. `into` is the document, where there is one already. */
  private async take(source: Source, args: string[], signal: AbortSignal, into?: Doc): Promise<{ problem: string; seen: Set<string>; here: Set<string> | null; skipped: string; note: string; changed: boolean; cut: boolean }> {
    const { db } = this;
    const result = { problem: "", seen: new Set<string>(), here: null as Set<string> | null, skipped: "", note: "", changed: false, cut: false };
    const child = Bun.spawn(["sh", "-c", `ulimit -d ${CHILD_KIB}; exec "$0" "$@"`, process.execPath, "--smol", "--no-install", join(import.meta.dir, "extract.ts"), ...args.map((a) => a.replaceAll("\0", ""))], {
      stdin: "ignore", stdout: "pipe", stderr: "ignore",
      env: { PATH: process.env.PATH, HOME: "/tmp", TMPDIR: "/tmp", BUN_RUNTIME_TRANSPILER_CACHE_PATH: "0", BUN_ENABLE_CRASH_REPORTING: "0", DO_NOT_TRACK: "1" },
    });
    let late = false, heard = now();
    const stop = () => child.kill("SIGKILL"), began = now();
    signal.addEventListener("abort", stop, { once: true });
    // One that has said nothing for a while won't: a file that hangs mustn't hold up the rest. A repository is counted first, in silence.
    const timer = setInterval(() => { if (now() - began > (source.kind === "repo" ? CHILD_MS * 4 : CHILD_MS) || (source.kind !== "repo" && now() - heard > CHILD_MS / 6)) { late = true; stop(); } }, Math.min(1000, CHILD_MS / 6));
    type Open = { id: number; title: string; key: string; hash: string; type: string; bytes: number; old: Doc | null; rows: Row[]; seq: number; kept?: Map<string, Uint8Array>; same: boolean };
    let doc: Open | null = null;

    const begin = (d: { key: string; title: string; type: string; hash: string; bytes: number }): Open => {
      const key = into ? into.key : source.kind === "page" ? "" : d.key;
      const old = into ?? (db.query("SELECT * FROM docs WHERE source = ? AND key = ? AND state <> 'gone'").get(source.id, key) as Doc | null);
      result.seen.add(key);
      return { id: old?.id ?? 0, title: d.title, key, hash: d.hash, type: d.type, bytes: d.bytes, old, rows: [], seq: 0, same: Boolean(old && old.state === "ready" && d.hash && old.hash === d.hash && old.title === d.title) };
    };
    const write = (d: Open, end?: { outline: string; lines: number; note: string }) => {
      this.room(d.rows.length - (d.seq || !d.old ? 0 : d.old.pieces));
      if (free() < spare()) this.clear();
      if (free() < spare()) throw new Unreadable(NO_ROOM);
      db.transaction(() => {
        if (!d.id) db.query("INSERT INTO docs (id, source, key, title, type, bytes, state, added, changed) VALUES (?, ?, ?, ?, ?, ?, 'reading', ?, ?)").run((d.id = newId(db, "docs")), source.id, d.key, d.title, d.type, d.bytes, now(), now());
        else if (!d.seq) {
          if (d.old?.pieces) { d.kept = this.meaningOf(d.id); this.dropPieces(d.id); }
          db.query("UPDATE docs SET title = ?, type = ?, bytes = ?, state = CASE state WHEN 'gone' THEN 'gone' ELSE 'reading' END WHERE id = ?").run(d.title, d.type, d.bytes, d.id);
        }
        this.write({ ...d, key: source.kind === "page" ? new URL(source.key).hostname : d.key }, d.rows, d.seq, d.kept);
        d.seq += d.rows.length;
        d.rows = [];
        if (end) db.query("UPDATE docs SET state = CASE state WHEN 'gone' THEN 'gone' ELSE 'ready' END, problem = '', tries = 0, note = ?, hash = ?, pieces = ?, lines = ?, outline = ?, changed = ? WHERE id = ?").run(end.note, d.hash, d.seq, end.lines, end.outline, now(), d.id);
        else db.query("UPDATE docs SET pieces = ? WHERE id = ?").run(d.seq, d.id);
      })();
      this.flush();
      result.changed = true;
    };
    const finish = (d: Open, end: { outline: string; lines: number; note: string }) => {
      doc = null;
      if (source.kind === "page" && d.old && !d.same && !d.seq && d.old.pieces) {
        // A sign-in page, an error or a parked address in place of the text: what's here may be the last of it, so it stays.
        const { n } = db.query("SELECT sum(length(text)) AS n FROM pieces WHERE doc = ?").get(d.old.id) as { n: number };
        if (n > 400 && d.rows.reduce((sum, r) => sum + r[0].length, 0) < n / 3) {
          const day = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
          result.note = source.note.startsWith("Since ") ? source.note : `Since ${day} the page gives something much shorter, so the text from before is kept. To have the new one, remove the page and add it again.`;
          result.cut = true;
          db.query("UPDATE docs SET note = ? WHERE id = ?").run(result.note, d.old.id);
          return;
        }
      }
      if (!d.same) write(d, end); else if (d.old!.note !== end.note) db.query("UPDATE docs SET note = ? WHERE id = ?").run(end.note, d.id);
      if (source.kind === "page") db.query("UPDATE sources SET title = ? WHERE id = ?").run(d.title || source.title, source.id);
    };

    let told = 0, turn = now();
    try {
      for await (const line of lines(child.stdout)) {
        if (signal.aborted) break;
        const l = line as Line;
        heard = now();
        if ("doc" in l) doc = begin(l.doc);
        else if ("rows" in l && doc) {
          if (doc.same) continue;
          doc.rows.push(...l.rows);
          if (doc.rows.length >= BATCH * (doc.old && !doc.seq ? 5 : 1)) write(doc);
        } else if ("end" in l && doc) {
          finish(doc, l.end);
          if (source.kind === "repo" && now() - told > 400) { told = now(); db.query("UPDATE sources SET done = ? WHERE id = ?").run(result.seen.size, source.id); this.tell({ event: "changed" }); }
        } else if ("here" in l) { result.here ??= new Set(); for (const key of l.here) result.here.add(key); }
        else if ("total" in l) db.query("UPDATE sources SET total = ? WHERE id = ?").run(l.total, source.id);
        else if ("skipped" in l) { result.skipped = JSON.stringify({ counts: l.skipped, examples: l.examples }); result.note = l.note; result.cut = l.again; }
        else if ("problem" in l) result.problem = l.problem;
        // Notes and searches get their turn between batches.
        if (now() - turn > 25) { await later(0); turn = now(); }
      }
    } catch (error) {
      if (!(error instanceof Full)) throw error;
      result.note = result.problem = FULL;
      if (doc) (doc as Open).rows = [];
    } finally { clearInterval(timer); stop(); }
    const code = await child.exited;
    if (signal.aborted) return result;
    if (code !== 0 && !result.problem) result.cut = true;
    if (doc && !result.problem || doc && result.problem === FULL) {
      // It stopped in the middle of this one. What was read of it stays, and says so.
      const d = doc as Open;
      const why = result.problem || (late ? "it took too long" : "it needs more memory than Recall gives one file");
      if (result.problem) d.hash = ""; // so it isn't taken for the whole of it once there's room
      if (d.seq || d.rows.length) finish(d, { outline: "", lines: 0, note: result.problem ? `Only part of it was read. ${FULL}` : `Only the first part was read: ${why}.` });
      else result.problem ||= `It couldn't be read: ${why}.`;
      if (source.kind === "repo") result.note ||= "Reading stopped part way, so some of it is missing.";
      else if (d.seq) result.problem = "";
    } else if (code !== 0 && !result.problem) {
      if (source.kind === "repo" && result.seen.size) result.note = `Reading stopped part way${late ? ": it took too long" : ""}, so some of it is missing.`;
      else result.problem = late ? "It took too long to read, so it was left." : "It needs more memory than Recall gives one file.";
    }
    return result;
  }

  // --- Meaning ------------------------------------------------------------------------------------------------------

  /** Fills in the meaning of what's new, the newest first, in batches that stay short enough for a question to get in between. */
  private async learn(): Promise<void> {
    if (!EMBEDDINGS) return;
    const { db } = this;
    let wait = 1000, cut = 2400, sent = 0;
    while (!this.stopped) {
      try {
        if (!this.model || Math.abs(now() - this.checked) > 900_000) await this.check();
        const some = db.query("SELECT p.id, p.trail, p.text, d.title FROM unlearned u JOIN pieces p ON p.id = u.piece JOIN docs d ON d.id = p.doc ORDER BY u.piece DESC LIMIT ?").all(this.batch) as { id: number; trail: string; text: string; title: string }[];
        if (!some.length) { await this.idle(60_000); continue; }
        while (this.hushed > now() && this.hushed < now() + 2000) await later(this.hushed - now());
        const start = now();
        sent = some[0].id;
        const meant = await embed(some.map((p) => `${[p.title, p.trail].filter(Boolean).join("\n")}\n\n${p.text.trim()}`.slice(0, cut)), 120_000);
        if (meant.some((v) => v.length !== this.model!.length)) { this.model = null; await later(1000); continue; }
        const add = db.query("INSERT INTO vectors (piece, v) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM pieces WHERE id = ?1)"), done = db.query("DELETE FROM unlearned WHERE piece = ?"), at = db.query("SELECT d.source FROM pieces p JOIN docs d ON d.id = p.doc WHERE p.id = ?");
        db.transaction(() => some.forEach((p, i) => {
          const v = new Float16Array(meant[i]);
          if (add.run(p.id, new Uint8Array(v.buffer)).changes) this.learned.push([p.id, (at.get(p.id) as Doc).source, v]);
          done.run(p.id);
        }))();
        this.flush();
        this.tell({ event: "changed" });
        const took = Math.max(1, now() - start);
        this.batch = Math.max(1, Math.min(64, this.batch * 2, Math.round((some.length * 400) / took)));
        wait = 1000; cut = 2400;
        await later(0);
      } catch (error) {
        const status = error instanceof NoAnswer ? error.status : 0;
        if ([400, 413, 422, 500].includes(status) && this.model && (await embed([PROBE], 60_000).then(() => true, () => false))) {
          // It answers others, so one of these is too much for it: alone, then shorter, then found by its words only.
          if (this.batch > 1) { this.batch = 1; continue; }
          if (cut > 300) { cut = Math.floor(cut / 2); continue; }
          // Unless it fails on any text as long as this: then it's the server, and the text is learned when it's well again.
          const well = await embed([PLAIN.slice(0, cut)], 60_000).then(() => true, () => false);
          cut = 2400;
          if (well) {
            this.complain(`learning: piece ${sent} is found by its words only: ${(error as Error).message}`);
            db.transaction(() => { if (db.query("DELETE FROM unlearned WHERE piece = ?").run(sent).changes) db.query("INSERT OR IGNORE INTO refused VALUES (?)").run(sent); })();
            this.tell({ event: "changed" });
            continue;
          }
        }
        // Said once each time it stops answering, not at every try.
        if (wait === 1000 || !(error instanceof NoAnswer)) this.complain("learning:", error instanceof NoAnswer ? error.message : error);
        this.model = null;
        this.tell({ event: "learning", on: false });
        await later(wait);
        wait = Math.min(30_000, wait * 2);
      }
    }
  }

  /** Is it still the model the library was learned with? One fixed sentence tells. If not, everything is learned again. */
  private async check(): Promise<void> {
    const { db } = this;
    const [now_] = await embed([PROBE], 60_000);
    const raw = get<Uint8Array>(db, "probe");
    const was = raw ? new Float32Array(raw.slice().buffer) : null;
    if (!was || was.length !== now_.length || dot(was, now_) < 0.99) {
      const scale = await meet();
      db.transaction(() => {
        db.run("DROP TABLE vectors");
        db.run("CREATE TABLE vectors (piece INTEGER PRIMARY KEY, v BLOB NOT NULL)");
        db.run("INSERT OR IGNORE INTO unlearned SELECT id FROM pieces");
        db.run("DELETE FROM refused");
        set(db, "probe", new Uint8Array(now_.buffer));
        set(db, "scale", JSON.stringify(scale));
      })();
      this.learned = [];
      this.tell({ event: "forget", style: scale.style });
      this.tell({ event: "changed" });
    }
    this.model = now_;
    this.checked = now();
    this.tell({ event: "learning", on: true });
  }

  // --- Copies -------------------------------------------------------------------------------------------------------

  /** The index only marks a removed piece's words as gone; writing it anew, a little at a time, is what takes them out. */
  private async tidy(): Promise<void> {
    const { db } = this;
    const since = get<string>(db, "untidy");
    if (!since) return;
    const total = () => (db.query("SELECT total_changes() AS n").get() as { n: number }).n;
    try {
      // As SQLite has it: once with a minus, then until there's nothing left to do.
      for (let pages = -200, before = -Infinity; !this.stopped && total() - before >= 2; pages = 200) {
        before = total();
        db.query("INSERT INTO words (words, rank) VALUES ('merge', ?)").run(pages);
        await later(5);
      }
      // Stopped on the way, or with more removed since, it isn't done.
      if (!this.stopped) db.query("DELETE FROM meta WHERE key = 'untidy' AND value = ?").run(since);
    } catch (error) { this.complain("tidying:", error); }
  }

  private copier: Bun.Subprocess | null = null;
  private async copying(): Promise<void> {
    while (!this.stopped) {
      // A copy holds what was there when it began; what was written while it was made isn't in it. They go on until all of
      // them are newer than the last change, so what was removed is out of every copy too.
      const made = copies().map(begun), left = (made[0] ?? 0) + COPY_MS - now();
      const wrote = Math.max(...["", "-wal"].map((end) => (existsSync(LIVE + end) ? statSync(LIVE + end).mtimeMs : 0)));
      if (left > 0 || wrote <= (made[COPIES - 1] ?? 0)) { await later(Math.max(1000, left > 0 ? left : COPY_MS)); continue; }
      await this.tidy();
      if (this.stopped) return;
      this.clear({ need: statSync(LIVE).size });
      const child = this.copier = Bun.spawn([process.execPath, "--smol", "--no-install", join(import.meta.dir, "copy.ts"), String(process.pid)], { stdin: "ignore", stdout: "ignore", stderr: "inherit", env: { ...process.env, HOME: "/tmp" } });
      const code = await child.exited;
      this.tell({ event: "trouble", said: code === 3 ? "There's no room on Recall's disk for the hourly copy of the library. Until there is, the last ones that were made stay." : "" });
      if (code) { this.complain("the hourly copy failed", code === 3 ? "for want of room" : ""); await later(Math.min(COPY_MS, 300_000)); }
    }
  }
}

const BARE = /^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])(?:\s+\[[ xX]?\])?)?\s*$/;
/** Nothing but a point or a box. No such line is long, and on one that is the pattern would take minutes. */
const bare = (line: string) => line.length < 100 && BARE.test(line);
/** So often a passage is looked for in one note. One that's there more often is told apart by what stands around it. */
const MANY = 1000;
/** A note's text with `old` changed to `next`, or with `next` at its end. Where `old` isn't there just once: 0, or 2 for more often. */
export function replaced(text: string, old: string, next: string): string | number {
  [old, next] = [old, next].map((t) => clean(t).replace(/^\n+/, "").trimEnd());
  if (!old) {
    const all = text.trimEnd();
    // Sent twice, because the first answer never came, it's there once.
    if (`\n${all}`.endsWith(`\n${next}`)) return text;
    return all + (listed(all.slice(all.lastIndexOf("\n") + 1)) && !listed(next.split("\n", 1)[0]) ? "\n\n" : "\n") + next;
  }
  const all: number[] = [];
  for (let i = text.indexOf(old); i >= 0 && all.length < MANY; i = text.indexOf(old, i + 1)) all.push(i);
  // "Milk" is in "Milk chocolate" too: what's meant is the one that's all its line says.
  const [at, more] = all.length > 1 ? all.filter((i) => bare(text.slice(text.lastIndexOf("\n", i - 1) + 1, i)) && /^[ \t]*(?:\n|$)/.test(text.slice(i + old.length))) : all;
  if (at === undefined || more !== undefined || all.length === MANY) return all.length && 2;
  const end = at + old.length;
  // A line that's left with nothing but its point or its box goes too.
  const from = text.lastIndexOf("\n", at - 1) + 1, to = `${text}\n`.indexOf("\n", end);
  return (!next && bare(text.slice(from, at) + text.slice(end, to)) ? text.slice(0, from) + text.slice(to + 1) : text.slice(0, at) + next + text.slice(end)).trimEnd();
}

/** JSON lines as they come. A last line that was cut off is dropped. */
async function* lines(stream: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const text = new TextDecoder();
  let rest = "";
  for await (const part of stream as unknown as AsyncIterable<Uint8Array>) {
    rest += text.decode(part, { stream: true });
    let from = 0;
    for (let nl; (nl = rest.indexOf("\n", from)) >= 0; from = nl + 1) yield JSON.parse(rest.slice(from, nl));
    rest = rest.slice(from);
  }
}

/** What someone pasted: a repository, or a page. */
export function whatIs(given: string): { kind: "repo" | "page"; key: string; title: string } {
  let text = String(given ?? "").trim().slice(0, 4000);
  const short = /^([\w-]{1,39})\/([\w.-]{1,100})$/.exec(text);
  if (short && !/\.(?:com|org|net|io|dev|html?)$/i.test(short[1])) text = `https://github.com/${text}`;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text) && /^[\w-]+(\.[\w-]+)*\.[a-z][a-z-]*(?:[/:?#]|$)/i.test(text)) text = `https://${text}`;
  const url = address(text);
  if (/^(?:www\.)?github\.com$/.test(url.hostname)) {
    const [owner, name, what, ref, ...path] = url.pathname.split("/").filter(Boolean).map(decoded);
    const repo = `${owner}/${(name ?? "").replace(/\.git$/, "")}`;
    const outside = new Set(["orgs", "topics", "features", "settings", "marketplace", "sponsors", "about", "search", "login"]);
    if (owner && name && !outside.has(owner)) {
      if (!what || (what === "tree" && !ref)) return { kind: "repo", key: repo, title: repo };
      if (what === "tree") return { kind: "repo", key: `${repo}@${ref}${path.length ? ":" + path.join("/") : ""}`, title: `${repo}${path.length ? "/" + path.join("/") : ""}` };
      if (what === "blob" && path.length) return { kind: "page", key: `https://raw.githubusercontent.com/${repo}/${ref}/${path.map(encodeURIComponent).join("/")}`, title: path.at(-1)! };
    }
  }
  return { kind: "page", key: url.href, title: url.hostname + (url.pathname.length > 1 ? url.pathname : "") };
}

if (!Bun.isMainThread) {
  const keeper = new Keeper(open(24), (event) => self.postMessage(event));
  self.onmessage = ({ data }: MessageEvent) => {
    const { id, op, args } = data as { id: number; op: "note" | "remember" | "forget" | "file" | "add" | "move" | "set" | "removeSource" | "removeDoc" | "tick" | "back" | "restore" | "forgetDoc" | "label" | "forgetLabel" | "removeLabel" | "save" | "change" | "clear" | "seen" | "leave" | "hush" | "ping"; args: never };
    try {
      const answer = keeper[op](args);
      if (id) self.postMessage({ id, answer });
    } catch (error) { self.postMessage({ id, error: plain(error) || String((error as Error).stack ?? error), plain: Boolean(plain(error)) }); }
  };
  void keeper.start();
}
