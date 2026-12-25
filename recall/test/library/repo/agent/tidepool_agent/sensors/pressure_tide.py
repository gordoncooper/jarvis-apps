"""Water level from the weight of the water above a pressure sensor."""

from __future__ import annotations

import time

from . import Sensor, SensorError, register

STANDARD_GRAVITY = 9.80665
PA_PER_HPA = 100.0
STANDARD_AIR_HPA = 1013.25

# A gauge that says the sea has moved more than this in one step is wrong about it.
MAX_STEP_M = 1.5

_latest_air: dict[str, tuple[float, float]] = {}


def remember_air_pressure(channel: str, hpa: float) -> None:
    _latest_air[channel] = (time.monotonic(), hpa)


def hpa_to_metres_of_water(hpa: float, density: float) -> float:
    return hpa * PA_PER_HPA / (density * STANDARD_GRAVITY)


@register("pressure_tide")
class PressureTide(Sensor):
    unit = "m"

    def __init__(
        self,
        *,
        bus: int = 1,
        address: int = 0x76,
        zero_hpa: float = STANDARD_AIR_HPA,
        air_channel: str | None = None,
        density: float = 1025,
        samples: int = 20,
        **kwargs,
    ) -> None:
        super().__init__(**kwargs)
        self._bus = bus
        self._address = address
        self._zero_hpa = zero_hpa
        self._air_channel = air_channel
        self._density = density
        self._samples = samples
        self._previous: float | None = None

    def _air_hpa(self) -> float:
        if self._air_channel is None:
            return STANDARD_AIR_HPA
        seen, hpa = _latest_air.get(self._air_channel, (0.0, STANDARD_AIR_HPA))
        # Air changes slowly. Half an hour old is still far better than a constant.
        if time.monotonic() - seen > 1800:
            raise SensorError(f"nothing from {self._air_channel} for half an hour, the level would be a guess")
        return hpa

    def read(self) -> float:
        # Spread over ten seconds, so that waves come out in the average.
        total = 0.0
        for _ in range(self._samples):
            total += self._read_absolute_hpa()
            time.sleep(10 / self._samples)
        water_hpa = total / self._samples - self._air_hpa() - (self._zero_hpa - STANDARD_AIR_HPA)
        level = hpa_to_metres_of_water(water_hpa, self._density)
        if self._previous is not None and abs(level - self._previous) > MAX_STEP_M:
            self._previous = None  # believe it if it says so twice
            raise SensorError(f"level jumped to {level:.2f} m, waiting for a second opinion")
        self._previous = level
        return level

    def _read_absolute_hpa(self) -> float:
        from smbus2 import SMBus

        try:
            with SMBus(self._bus) as bus:
                data = bus.read_i2c_block_data(self._address, 0xF7, 3)
        except FileNotFoundError as err:
            raise SensorError("no such bus: turn on I2C and reboot") from err
        except OSError as err:
            raise SensorError(f"nobody answers at 0x{self._address:02x}") from err
        return ((data[0] << 12) | (data[1] << 4) | (data[2] >> 4)) / 25600 * 1.0
