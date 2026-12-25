"""Keeps Paperless's database whole through a backup and a restore.

A backup copies files while Paperless writes, so the database in it can be broken; a finished copy beside it can't.

  db.py copy    next to Paperless: every hour, a copy that has passed SQLite's own check, keeping three
  db.py check   before Paperless starts: a database that is broken or gone gives way to the newest copy, and so does a
                sound one when someone asked for that (README.md)
"""

import os
import shutil
import signal
import sqlite3
import sys
import time
from contextlib import closing
from pathlib import Path

DB = Path("/usr/src/paperless/data/db.sqlite3")
WAL, SHM = Path(f"{DB}-wal"), Path(f"{DB}-shm")
COPIES = DB.parent / "db-copies"
ASKED = COPIES / "use-newest"
KEEP = 3
HOUR = 3600
# These say nothing about what is in the file: it is in use, or the disk is full or failing.
NOT_ITS_FAULT = {sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED, sqlite3.SQLITE_IOERR, sqlite3.SQLITE_CANTOPEN,
                 sqlite3.SQLITE_PERM, sqlite3.SQLITE_READONLY, sqlite3.SQLITE_NOMEM, sqlite3.SQLITE_FULL}  # fmt: skip


def say(text):
    print(text, flush=True)


def written(path):
    return path.stat().st_mtime


def connect(path):
    """Open an existing database; sqlite3 alone would make a missing one."""
    return closing(sqlite3.connect(f"file:{path}?mode=rw", uri=True, timeout=30))


def sound(path, first=""):
    """Whether path passes SQLite's own check, after running first on it."""
    if not path.exists() or not path.stat().st_size:
        return False  # SQLite calls an empty file sound
    try:
        with connect(path) as db:
            db.execute(first)
            return db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    except UnicodeDecodeError:
        return False  # its error quoted the damage
    except sqlite3.DatabaseError as error:
        if getattr(error, "sqlite_errorcode", 0) & 0xFF in NOT_ITS_FAULT:
            raise
        return False


def copies():
    """The finished copies, newest first."""
    return sorted(COPIES.glob("db-*.sqlite3"), key=written, reverse=True)


def copy():
    COPIES.mkdir(exist_ok=True)
    new = COPIES / "unfinished"
    new.unlink(missing_ok=True)
    try:
        with connect(DB) as live, closing(sqlite3.connect(new)) as target:
            live.backup(target)
            target.execute("PRAGMA journal_mode=DELETE")  # one file, with no write-ahead log beside it
        if not sound(new):
            raise RuntimeError("the database fails SQLite's check, so the older copies stay")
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
            except (sqlite3.Error, OSError, RuntimeError) as error:
                say(f"no copy this time: {error}")
        time.sleep(300)


def put_back(good):
    """Start from good, keeping what it replaces. The copy is whole and on disk before anything moves."""
    new = Path(f"{DB}.new")
    try:
        shutil.copyfile(good, new)
        with new.open("rb") as file:
            os.fsync(file.fileno())
    except OSError:
        new.unlink(missing_ok=True)
        raise
    for part in (WAL, SHM, DB):
        if part.exists():
            part.replace(f"{part}.broken")
    ASKED.unlink(missing_ok=True)  # once more would put the copy over what was just kept
    new.replace(DB)
    (DB.parent / "index" / ".index_settings.json").unlink(missing_ok=True)  # Paperless then makes its search index again


def check():
    gone = not DB.exists() or not DB.stat().st_size
    last = max((written(part) for part in (DB, WAL) if part.exists()), default=0)  # before opening it changes that
    asked = ASKED.exists() and copies()
    if sound(DB) and not asked:
        ASKED.unlink(missing_ok=True)  # asked for with no copy there: not a wish to keep for later
        return
    good = next((each for each in copies() if sound(each)), None)
    # The copies stop when a database breaks in use, so going back to an old one would drop all that came after.
    if good and (gone or asked or last - written(good) < 2 * HOUR):
        put_back(good)
        say(f"started from {good.name}: the database was broken or gone, or someone asked for it")
    elif gone:
        say("no database and no copy: a first start")
    elif sound(DB, first="REINDEX"):
        say("the database had a broken index, and it is mended")
    else:
        say(f"the database is broken, and {f'{good.name} is too old to use unasked (README.md)' if good else 'there is no good copy'}")


if __name__ == "__main__":
    {"copy": copy_every_hour, "check": check}[sys.argv[1]]()
