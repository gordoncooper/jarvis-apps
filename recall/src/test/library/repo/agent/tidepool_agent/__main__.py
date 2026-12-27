"""Entry point of the agent: read the sensors, keep the readings, hand them on."""

from __future__ import annotations

import argparse
import logging
import signal
import sys
import threading
import time

from .buffer import ReadingBuffer
from .sensors import SensorError, build_sensors
from .settings import SettingsError, load_settings
from .transport import Transport

log = logging.getLogger("tidepool")

# A sensor that fails this many times in a row is power-cycled if it can be,
# and complained about either way.
FAILURES_BEFORE_RESET = 5


def main() -> int:
    parser = argparse.ArgumentParser(prog="tidepool-agent")
    parser.add_argument("--config", default="/etc/tidepool/agent.yaml")
    parser.add_argument("--server", help="address of the server, instead of the one in the file")
    parser.add_argument("--once", action="store_true", help="read each sensor once, send, stop")
    parser.add_argument("--fake", action="store_true", help="invent a tide")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    try:
        settings = load_settings(args.config, server=args.server, fake=args.fake)
    except SettingsError as err:
        log.error("%s", err)
        return 2

    sensors = build_sensors(settings.sensors)
    buffer = ReadingBuffer(settings.buffer_path, max_mb=settings.buffer_max_mb)
    transport = Transport(settings, buffer)

    if args.once:
        read_all(sensors, buffer)
        return 0 if transport.deliver_once() else 1

    stopping = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stopping.set())
    sender = threading.Thread(target=transport.run, args=(stopping,), name="sender", daemon=True)
    sender.start()

    next_at = time.monotonic()
    while not stopping.is_set():
        read_all(sensors, buffer)
        # Counted from the plan and not from now, so that slow sensors don't make us drift.
        next_at += settings.interval_s
        stopping.wait(max(0.0, next_at - time.monotonic()))

    sender.join(timeout=10)
    buffer.close()
    return 0


def read_all(sensors, buffer: ReadingBuffer) -> None:
    now_ms = time.time_ns() // 1_000_000
    for sensor in sensors:
        try:
            value = sensor.read_corrected(now_ms)
        except SensorError as err:
            sensor.failures += 1
            log.warning("sensor %s failed (%d in a row): %s", sensor.channel, sensor.failures, err)
            if sensor.failures % FAILURES_BEFORE_RESET == 0:
                sensor.reset()
            continue
        sensor.failures = 0
        buffer.put(sensor.channel, now_ms, value, sensor.quality)


if __name__ == "__main__":
    sys.exit(main())
