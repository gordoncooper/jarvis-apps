"""Turns what a sensor says into what is probably true."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone

MS_PER_DAY = 86_400_000

# After this long without being checked, readings are marked as suspect.
STALE_AFTER_DAYS = 400


@dataclass(frozen=True)
class Calibration:
    offset: float = 0.0
    scale: float = 1.0
    drift_ppm_per_day: float = 0.0
    since: date | None = None

    def apply(self, raw: float, now_ms: int) -> float:
        corrected = (raw + self.offset) * self.scale
        return corrected - corrected * self.drift_ppm_per_day * 1e-6 * self.age_days(now_ms)

    def age_days(self, now_ms: int) -> float:
        if self.since is None:
            return 0.0
        start = datetime(self.since.year, self.since.month, self.since.day, tzinfo=timezone.utc)
        return max(0.0, (now_ms - start.timestamp() * 1000) / MS_PER_DAY)

    def is_stale(self, now_ms: int) -> bool:
        return self.age_days(now_ms) > STALE_AFTER_DAYS


def from_two_points(raw_low: float, true_low: float, raw_high: float, true_high: float) -> Calibration:
    """For the bucket method: once in ice water, once in a flask of known warmth."""
    if abs(raw_high - raw_low) < 1e-9:
        raise ValueError("The two raw values are the same. Did the sensor move between them?")
    scale = (true_high - true_low) / (raw_high - raw_low)
    return Calibration(offset=true_low / scale - raw_low, scale=scale)
