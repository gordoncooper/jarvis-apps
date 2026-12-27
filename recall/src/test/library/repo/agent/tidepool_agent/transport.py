"""Hands readings to the server and does not let go until it says thank you."""

from __future__ import annotations

import logging
import random
import threading
import time
import uuid
from datetime import datetime, timezone

import requests

from . import __version__
from .buffer import Buffered, ReadingBuffer
from .settings import Settings

log = logging.getLogger("tidepool.transport")

RETRY_FIRST_S = 2
RETRY_LONGEST_S = 300
REQUEST_TIMEOUT_S = 20
MAX_READINGS_PER_BATCH = 500


class Transport:
    def __init__(self, settings: Settings, buffer: ReadingBuffer) -> None:
        self._url = settings.server.rstrip("/") + "/api/v3/readings"
        self._name = settings.name
        self._buffer = buffer
        self._interval_s = settings.interval_s
        self._session = requests.Session()
        self._session.headers["Authorization"] = f"Bearer {settings.token}"
        self._session.headers["User-Agent"] = f"tidepool-agent/{__version__}"
        self._failures = 0

    def run(self, stopping: threading.Event) -> None:
        while not stopping.is_set():
            delivered = self.deliver_once()
            if delivered and self._buffer.waiting() > 0:
                continue  # still catching up
            stopping.wait(self._interval_s if delivered else self._retry_delay())

    def deliver_once(self) -> bool:
        readings = self._buffer.newest_unsent(MAX_READINGS_PER_BATCH)
        if not readings:
            return True
        # The id is made from the rows, so the same readings always travel under the same name.
        batch = uuid.uuid5(uuid.NAMESPACE_OID, ",".join(str(r.rowid) for r in readings)).hex
        try:
            response = self._session.post(
                self._url,
                json={"agent": self._name, "batch": batch, "readings": [_as_json(r) for r in readings]},
                headers={"X-Agent-Clock": str(time.time_ns() // 1_000_000)},
                timeout=REQUEST_TIMEOUT_S,
            )
        except requests.RequestException as err:
            return self._failed(f"server not reached: {type(err).__name__}")

        if response.status_code == 401:
            return self._failed("server does not know our token. Has the agent been deleted on the dashboard?")
        if response.status_code != 202:
            return self._failed(f"server answered {response.status_code}")

        refused = {item["index"]: item["code"] for item in response.json()["refused"]}
        self._deal_with_refused(readings, refused, response.headers.get("Date"))
        now_ms = time.time_ns() // 1_000_000
        self._buffer.mark_delivered([r for i, r in enumerate(readings) if refused.get(i) != "clock_skew"], now_ms)
        if self._failures:
            log.info("back in touch after %d failed tries, %d waiting", self._failures, self._buffer.waiting())
        self._failures = 0
        return True

    def _deal_with_refused(self, readings: list[Buffered], refused: dict[int, str], server_date: str | None) -> None:
        skewed = [readings[i] for i, code in refused.items() if code == "clock_skew"]
        if skewed and server_date:
            theirs = datetime.strptime(server_date, "%a, %d %b %Y %H:%M:%S GMT").replace(tzinfo=timezone.utc)
            by_ms = int(theirs.timestamp() * 1000) - time.time_ns() // 1_000_000
            log.warning("our clock is ahead by %d s, correcting %d readings", -by_ms // 1000, len(skewed))
            self._buffer.shift_times(skewed, by_ms)
        lost = [code for code in refused.values() if code != "clock_skew"]
        if lost:
            log.error("server refused %d readings for good: %s", len(lost), ", ".join(sorted(set(lost))))

    def _failed(self, reason: str) -> bool:
        self._failures += 1
        # Say it the first time and then only at 10, 20, 30, or the log fills the card.
        if self._failures == 1 or self._failures % 10 == 0:
            log.warning("%s (try %d)", reason, self._failures)
        return False

    def _retry_delay(self) -> float:
        delay = min(RETRY_FIRST_S * 2 ** min(self._failures - 1, 10), RETRY_LONGEST_S)
        return delay * random.uniform(1.0, 1.2)


def _as_json(r: Buffered) -> dict:
    at = datetime.fromtimestamp(r.at_ms / 1000, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    return {"channel": r.channel, "at": at, "value": r.value, "quality": r.quality}
