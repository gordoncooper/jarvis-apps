"""Temperature on one wire, by way of the kernel's w1 driver."""

from __future__ import annotations

from pathlib import Path

from . import Sensor, SensorError, register

W1_ROOT = Path("/sys/bus/w1/devices")
FAMILY_CODE = "28"

# What the chip answers when it has not measured anything yet, and when it is not there.
POWER_ON_VALUE = 85.0
DISCONNECTED_VALUE = -127.0


@register("ds18b20")
class Ds18b20(Sensor):
    unit = "degC"

    def __init__(self, *, id: str | None = None, **kwargs) -> None:
        super().__init__(**kwargs)
        self._id = id

    def _device(self) -> Path:
        if self._id:
            return W1_ROOT / self._id
        found = sorted(W1_ROOT.glob(f"{FAMILY_CODE}-*"))
        if not found:
            raise SensorError("no thermometer on the bus. Is the 4.7k resistor in place?")
        if len(found) > 1:
            raise SensorError(f"{len(found)} thermometers on the bus, say which one with id: {found[0].name}")
        return found[0]

    def read(self) -> float:
        try:
            lines = (self._device() / "w1_slave").read_text().splitlines()
        except OSError as err:
            raise SensorError(f"cannot read the device: {err.strerror}") from err
        if len(lines) < 2 or not lines[0].endswith("YES"):
            raise SensorError("damaged answer (crc). A long cable, or two resistors")
        celsius = int(lines[1].rpartition("t=")[2]) / 1000
        if celsius in (POWER_ON_VALUE, DISCONNECTED_VALUE):
            raise SensorError(f"{celsius} is the chip's way of saying that it failed")
        return celsius
