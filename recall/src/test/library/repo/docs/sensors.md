# Sensors

Each entry under `sensors:` in the agent's file has a `kind`, a `channel` (the name it gets on the dashboard) and whatever else that kind needs.

## ds18b20: temperature on one wire

```yaml
- kind: ds18b20
  channel: water_temp
  id: 28-0316a2794fff
```

Leave out `id` if there is only one. Several can share a pin. Put a 4.7 kΩ resistor between data and 3.3 V, one for the whole line and not one each. Cheap waterproof ones let water in at the crimp; dip them in epoxy before you trust them.

Readings of exactly 85.0 or -127.0 are not temperatures, they are the chip saying something went wrong. The agent drops them.

## pressure_tide: water level from a pressure sensor

```yaml
- kind: pressure_tide
  channel: level
  bus: 1
  address: 0x76
  zero_hpa: 1013.9
  air_channel: air_pressure
  density: 1025
```

The sensor sits at the bottom of a pipe and feels the weight of the water above it plus the weight of the air above that. Without a second sensor for the air, every passing depression moves your tide by up to thirty centimetres.

To set `zero_hpa`, hold the sensor in the air beside the air sensor for ten minutes, and use the average difference from what the air sensor says plus 1013.25. Do it in the shade. Pressure sensors drift with temperature, and a pipe in the sun will show you a very convincing small tide every afternoon.

Use 1025 for sea water, 1000 for fresh. In an estuary it changes with the tide, and you may stop worrying about the last centimetre.

Drill three 5 mm holes near the bottom of the pipe and one near the top. With bigger holes you'll measure waves.

## ultrasonic: distance down to the water

```yaml
- kind: ultrasonic
  channel: level
  port: /dev/ttyS0
  height_above_datum_m: 6.35
  samples: 15
```

Takes the median of `samples`. Measures ducks.

## pulse: anything that clicks

```yaml
- kind: pulse
  channel: rain
  pin: 17
  per_pulse: 0.2794
  unit: mm
  debounce_ms: 80
```

Rain gauges, water meters, anemometers. If it counts double, raise `debounce_ms`. If it misses in a cloudburst, lower it.

## serial_frame: your own board

Reads the binary frames described in the Open Buoy Message Format, version 1.1. See `server/src/ingest/parseFrame.ts` for the reference reader. Good for a microcontroller at the far end of a long cable.

## command: anything else

```yaml
- kind: command
  channel: cpu_temp
  run: ["/usr/local/bin/cpu-temp"]
  timeout_s: 5
```

Runs a program and takes the first number that it prints. Not run through a shell.

## Correcting a sensor

Any sensor may have a `calibration`:

```yaml
  calibration:
    offset: -0.12
    scale: 1.004
    drift_ppm_per_day: 3.5
    since: 2026-01-10
```

The value stored is `(raw + offset) * scale`, and then less the drift that has built up since the date given. Write in `since` the day on which you last checked it against something you trust.

## Writing a new kind

A class with a `read()` that returns a number, or raises `SensorError`. Put it in `agent/tidepool_agent/sensors/`, decorate it with `@register("your_kind")`, and send us a pull request with a photograph of the thing.
