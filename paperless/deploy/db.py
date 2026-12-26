"""Keeps Paperless's database whole through a backup and a restore.

A backup copies files while Paperless writes, so the database in it can be broken; a finished copy beside it can't.

  db.py copy    next to Paperless: every hour, a copy that has passed SQLite's own check, keeping three
  db.py check   before Paperless starts: a broken database is mended where its rows are all there, and otherwise gives way
                to the newest copy. A sound one does too when someone asked for that (README.md)
"""

import functools
import signal
import sqlite3
import sys
import time
from contextlib import closing
from pathlib import Path

DATA = Path("/usr/src/paperless/data")
DB = DATA / "db.sqlite3"
NEW = DATA / "db.sqlite3.new"  # whole, and about to take the database's place
UNFINISHED = DATA / "db.sqlite3.unfinished"
COPIES = DATA / "db-copies"
ASKED = COPIES / "use-newest"
NO_COPY = Path("/tmp/no-copy")  # while it's there, db-copy isn't Ready
AI_INDEX = DATA / "llm_index" / "llmindex.db"
KEEP = 3
HOUR = 3600
# These say nothing about what is in the file: it is in use, or the disk is full or failing.
NOT_ITS_FAULT = {sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED, sqlite3.SQLITE_IOERR, sqlite3.SQLITE_CANTOPEN,
                 sqlite3.SQLITE_PERM, sqlite3.SQLITE_NOMEM, sqlite3.SQLITE_FULL}  # fmt: skip


def say(text):
    print(text, flush=True)


def written(path):
    return path.stat().st_mtime


def connect(path):
    """Open an existing database; sqlite3 alone would make a missing one."""
    db = sqlite3.connect(f"file:{path}?mode=rw", uri=True, timeout=30)
    # Closing would write the log into the file, and a database only looked at would then seem new.
    db.setconfig(sqlite3.SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE)
    return closing(db)


def false_if_broken(work):
    @functools.wraps(work)
    def answer(*args):
        try:
            return work(*args)
        except UnicodeDecodeError:
            return False  # SQLite's error quoted the damage
        except sqlite3.DatabaseError as error:
            if getattr(error, "sqlite_errorcode", 0) & 0xFF in NOT_ITS_FAULT:
                raise
            return False

    return answer


@false_if_broken
def readable(path):
    """Whether path is there and its list of tables can be read, with something in it."""
    if not path.exists():
        return False
    with connect(path) as db:
        return bool(db.execute("SELECT 1 FROM sqlite_master").fetchone())


@false_if_broken
def sound(path):
    """Whether path passes SQLite's own check, which an empty one would, and can be written, which that doesn't show."""
    if not readable(path):
        return False
    with connect(path) as db:
        db.execute("BEGIN IMMEDIATE")
        return db.execute("PRAGMA integrity_check").fetchone() == ("ok",)


@false_if_broken
def complete(path):
    """Whether every row that another one names is there."""
    with connect(path) as db:
        return not db.execute("PRAGMA foreign_key_check").fetchone()


@false_if_broken
def duplicate(source, target, then=""):
    """Write source to target as one file on disk, run then on it, and say whether it is sound."""
    target.unlink(missing_ok=True)
    with connect(source) as old, closing(sqlite3.connect(target)) as new:
        old.backup(new)
        new.execute("PRAGMA journal_mode=DELETE")  # no write-ahead log beside it
        new.execute(then)
    return sound(target)


def copies():
    """The finished copies, newest first."""
    return sorted(COPIES.glob("db-*.sqlite3"), key=written, reverse=True)


def newest_sound_copy():
    return next((each for each in copies() if sound(each)), None)


def copy():
    COPIES.mkdir(exist_ok=True)
    new = COPIES / "unfinished"
    try:
        if not duplicate(DB, new):
            raise RuntimeError("the database is broken, so the older copies stay. Restart Paperless soon (README.md)")
        done = new.rename(COPIES / time.strftime("db-%Y%m%dT%H%M%SZ.sqlite3", time.gmtime()))
    finally:
        new.unlink(missing_ok=True)
    # A copy dated later than this one was made while the clock was wrong.
    kept = [each for each in copies() if written(each) <= written(done)][:KEEP]
    for old in set(copies()) - set(kept):
        old.unlink()
    say(f"{done.name}: copied, and it passes SQLite's check")


def copy_every_hour():
    signal.signal(signal.SIGTERM, lambda *_: sys.exit())
    while True:
        # By the newest copy's age, so restarts don't push the older ones out.
        if DB.exists() and not any(0 <= time.time() - written(each) < HOUR for each in copies()[:1]):
            try:
                copy()
                NO_COPY.unlink(missing_ok=True)
            except (sqlite3.Error, OSError, RuntimeError) as error:
                NO_COPY.touch()
                say(f"no copy this time: {error}")
        time.sleep(300)


def drop_ai_index():
    """Paperless makes it again from the documents, but won't start on a broken one, nor drop what isn't in the database."""
    for part in AI_INDEX.parent.glob(f"{AI_INDEX.name}*"):
        part.unlink()


def swap():
    """Start from NEW and keep what it replaces. Cut off anywhere, it leaves NEW, and the next start goes on from there."""
    kept = time.strftime(f"{DB}.broken-%Y%m%dT%H%M%SZ", time.gmtime(written(NEW)))
    for part in ("", "-wal", "-shm", "-journal"):
        if (old := Path(f"{DB}{part}")).exists():
            old.rename(f"{kept}{part}")
    ASKED.unlink(missing_ok=True)
    NEW.rename(DB)


def repair(asked):
    gone = not readable(DB)  # nothing in it is newer than a copy, whatever its age
    parts = [part for part in (DB, Path(f"{DB}-wal")) if part.exists() and part.stat().st_size]
    last = max(map(written, parts), default=0)
    good = asked or newest_sound_copy()
    # The copies stop when a database breaks in use, so going back to an old one would drop all that came after.
    fits = good and (gone or asked or last - written(good) < 2 * HOUR)
    # An index can be made again from its rows, and a copy lacks whatever came after it, so this goes first.
    mended = not gone and not asked and duplicate(DB, UNFINISHED, "REINDEX")
    if mended and complete(UNFINISHED):
        done = "the database had a broken index, and it is mended"
    elif fits and duplicate(good, UNFINISHED):
        done = f"started from {good.name}: the database was broken or gone, or someone asked for it"
        drop_ai_index()
        (DATA / "index" / ".index_settings.json").unlink(missing_ok=True)  # Paperless then makes its search index again
    elif mended:
        done = "the database is mended, but rows are missing, and there is no copy to use unasked (README.md)"
    elif DB not in parts:
        return say("no database and no copy: a first start")
    else:
        why = f"{good.name} is too old to use unasked (README.md)" if good else "there is no good copy"
        return say(f"the database is broken or empty, and {why}")
    UNFINISHED.rename(NEW)
    swap()
    say(done)


def check():
    if NEW.exists():
        swap()
        say("finished what a start that was cut off had begun")
    asked = ASKED.exists() and newest_sound_copy()
    if asked or not sound(DB):
        try:
            repair(asked)
        finally:
            UNFINISHED.unlink(missing_ok=True)
    if ASKED.exists():
        ASKED.unlink()
        say("there is no good copy to start from")
    if AI_INDEX.exists() and not sound(AI_INDEX):
        drop_ai_index()
        say("the AI index was broken or empty, and Paperless makes it again")


if __name__ == "__main__":
    {"copy": copy_every_hour, "check": check}[sys.argv[1]]()
