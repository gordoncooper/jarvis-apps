"""Readings that the server has not confirmed yet.

A SQLite file of its own, so that it survives the plug being pulled. Newest go out
first: when the network comes back, people want to know what the water is doing now.
"""

from __future__ import annotations

import logging
import sqlite3
import threading
from dataclasses import dataclass

log = logging.getLogger("tidepool.buffer")

KEEP_DELIVERED_MS = 24 * 3_600_000
BYTES_PER_MB = 1024 * 1024
CHECK_SIZE_EVERY = 500


@dataclass(frozen=True)
class Buffered:
    rowid: int
    channel: str
    at_ms: int
    value: float
    quality: str


class ReadingBuffer:
    def __init__(self, path: str, max_mb: int = 64) -> None:
        self._lock = threading.Lock()
        self._max_bytes = max_mb * BYTES_PER_MB
        self._puts = 0
        self._db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self._db.execute("PRAGMA journal_mode = WAL")
        # The card in a Pi lies about having written things. FULL makes it lie less often.
        self._db.execute("PRAGMA synchronous = FULL")
        self._db.execute(
            """CREATE TABLE IF NOT EXISTS readings (
                   id INTEGER PRIMARY KEY,
                   channel TEXT NOT NULL,
                   at_ms INTEGER NOT NULL,
                   value REAL NOT NULL,
                   quality TEXT NOT NULL,
                   delivered_ms INTEGER
               )"""
        )
        self._db.execute("CREATE INDEX IF NOT EXISTS waiting ON readings (at_ms) WHERE delivered_ms IS NULL")

    def put(self, channel: str, at_ms: int, value: float, quality: str = "ok") -> None:
        with self._lock:
            self._db.execute(
                "INSERT INTO readings (channel, at_ms, value, quality) VALUES (?, ?, ?, ?)",
                (channel, at_ms, value, quality),
            )
            self._puts += 1
            if self._puts % CHECK_SIZE_EVERY == 0:
                self._make_room()

    def newest_unsent(self, limit: int = 500) -> list[Buffered]:
        with self._lock:
            rows = self._db.execute(
                "SELECT id, channel, at_ms, value, quality FROM readings "
                "WHERE delivered_ms IS NULL ORDER BY at_ms DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [Buffered(*row) for row in rows]

    def mark_delivered(self, readings: list[Buffered], now_ms: int) -> None:
        with self._lock, self._db:
            self._db.executemany(
                "UPDATE readings SET delivered_ms = ? WHERE id = ?", [(now_ms, r.rowid) for r in readings]
            )
            self._db.execute("DELETE FROM readings WHERE delivered_ms < ?", (now_ms - KEEP_DELIVERED_MS,))

    def shift_times(self, readings: list[Buffered], by_ms: int) -> None:
        """For readings that were stamped while our clock was wrong."""
        with self._lock:
            self._db.executemany(
                "UPDATE readings SET at_ms = at_ms + ? WHERE id = ?", [(by_ms, r.rowid) for r in readings]
            )

    def waiting(self) -> int:
        with self._lock:
            return self._db.execute("SELECT count(*) FROM readings WHERE delivered_ms IS NULL").fetchone()[0]

    def _make_room(self) -> None:
        if self._size_bytes() < self._max_bytes:
            return
        self._db.execute("DELETE FROM readings WHERE delivered_ms IS NOT NULL")
        if self._size_bytes() < self._max_bytes * 0.9:
            return
        # Every second one from the older half. A coarse history beats a short one.
        middle = self._db.execute("SELECT avg(at_ms) FROM readings WHERE delivered_ms IS NULL").fetchone()[0]
        gone = self._db.execute(
            "DELETE FROM readings WHERE delivered_ms IS NULL AND at_ms < ? AND id % 2 = 0", (middle,)
        ).rowcount
        log.warning("buffer thinned, %d readings given up. Has the server been away for long?", gone)

    def _size_bytes(self) -> int:
        pages = self._db.execute("PRAGMA page_count").fetchone()[0]
        free = self._db.execute("PRAGMA freelist_count").fetchone()[0]
        size = self._db.execute("PRAGMA page_size").fetchone()[0]
        return (pages - free) * size

    def close(self) -> None:
        with self._lock:
            self._db.close()
