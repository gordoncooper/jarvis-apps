"""Keeps Paperless's database whole through a backup and a restore.

A backup copies files while Paperless writes, so the database in it can be broken; a finished copy beside it can't.

  db.py copy    next to Paperless: every hour, a copy that has passed SQLite's own check, keeping three
  db.py check   before Paperless starts: a database that fails that check, or is gone, gives way to the newest copy
"""

import shutil
import signal
import sqlite3
import sys
import time
from contextlib import closing
from pathlib import Path

DB = Path("/usr/src/paperless/data/db.sqlite3")
COPIES = DB.parent / "db-copies"
KEEP = 3
HOUR = 3600


def connect(path):
    """Open an existing database; sqlite3 alone would make a missing one."""
    return closing(sqlite3.connect(f"file:{path}?mode=rw", uri=True, timeout=30))


def sound(path):
    try:
        with connect(path) as db:
            return db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    except sqlite3.DatabaseError as error:
        if error.sqlite_errorcode & 0xFF in (sqlite3.SQLITE_CORRUPT, sqlite3.SQLITE_NOTADB):
            return False
        raise  # locked or unreadable says nothing about what is in it


def copies():
    return sorted(COPIES.glob("db-*.sqlite3"))


def copy():
    COPIES.mkdir(exist_ok=True)
    new = COPIES / "unfinished"
    new.unlink(missing_ok=True)
    with connect(DB) as live, closing(sqlite3.connect(new)) as target:
        live.backup(target)
        target.execute("PRAGMA journal_mode=DELETE")  # one file, with no write-ahead log beside it
    if not sound(new):
        raise RuntimeError("the copy fails SQLite's check, so the older copies stay")
    done = new.rename(COPIES / time.strftime("db-%Y%m%dT%H%M%SZ.sqlite3", time.gmtime()))
    for old in copies()[:-KEEP]:
        old.unlink()
    print(f"{done.name}: copied, and it passes SQLite's check", flush=True)


def copy_every_hour():
    signal.signal(signal.SIGTERM, lambda *_: sys.exit())
    while True:
        # By the newest copy's age, so restarts don't push the older ones out.
        if DB.exists() and time.time() - max((c.stat().st_mtime for c in copies()), default=0) >= HOUR:
            try:
                copy()
            except (sqlite3.Error, OSError, RuntimeError) as error:
                print(f"no copy this time: {error}", flush=True)
        time.sleep(300)


def check():
    if DB.exists() and sound(DB):
        return
    good = next((c for c in reversed(copies()) if sound(c)), None)
    if good is None:
        return  # a first start; or nothing better is here, and Paperless says what is wrong
    for part in (DB, Path(f"{DB}-wal"), Path(f"{DB}-shm")):
        if part.exists():
            part.replace(f"{part}.broken")
    shutil.copyfile(good, DB)
    print(f"the database was broken or gone: started from {good.name}", flush=True)


{"copy": copy_every_hour, "check": check}[sys.argv[1]]()
