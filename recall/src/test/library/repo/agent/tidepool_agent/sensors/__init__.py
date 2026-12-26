"""The kinds of sensor, by the name they have in agent.yaml."""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Callable, TypeVar

from ..calibration import Calibration

_KINDS: dict[str, type["Sensor"]] = {}
S = TypeVar("S", bound="Sensor")


class SensorError(Exception):
    """Something went wrong this time. The agent will simply try again at the next reading."""


class Sensor(ABC):
    unit: str | None = None

    def __init__(self, *, channel: str, calibration: dict | None = None) -> None:
        self.channel = channel
        self.calibration = Calibration(**(calibration or {}))
        self.failures = 0
        self.quality = "ok"

    @abstractmethod
    def read(self) -> float:
        """One reading in the metric unit of the sensor, or raise SensorError."""

    def read_corrected(self, now_ms: int) -> float:
        self.quality = "suspect" if self.calibration.is_stale(now_ms) else "ok"
        return round(self.calibration.apply(self.read(), now_ms), 4)

    def reset(self) -> None:
        """Turn it off and on again, for those that can."""


def register(kind: str) -> Callable[[type[S]], type[S]]:
    def wrap(cls: type[S]) -> type[S]:
        if kind in _KINDS:
            raise RuntimeError(f"two sensors both want to be called {kind}")
        _KINDS[kind] = cls
        return cls

    return wrap


def build_sensors(entries: list[dict]) -> list[Sensor]:
    from . import ds18b20, fake, pressure_tide, pulse  # noqa: F401  they register themselves

    sensors = []
    for number, entry in enumerate(entries, start=1):
        options = dict(entry)
        kind = options.pop("kind", None)
        if kind not in _KINDS:
            raise SensorError(f"sensor {number}: kind {kind!r} is not one of {', '.join(sorted(_KINDS))}")
        sensors.append(_KINDS[kind](**options))
    return sensors
