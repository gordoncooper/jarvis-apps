# Troubleshooting

Start with the log. `docker compose logs --tail 200 server`, and `journalctl -u tidepool-agent` on the other end. Messages have a short code in square brackets. Most of them are explained here.

## The graph is flat

If the line is flat at a sensible value, the sensor has frozen: cut its power for ten seconds. If it is flat at exactly zero, a wire is off. If it is flat at 85.0 on a temperature sensor, that is the number a DS18B20 gives before it has finished its first measurement, and means that it lost power in the middle.

## Readings arrive but do not show

Look for `[clock_skew]` in the server log. The agent's clock is ahead by more than five minutes and the readings are refused. Boards without a battery-backed clock wake up believing that it is the time at which they went to sleep. Install a time service on the agent and wait until it has the time before it starts. The agent does not throw refused readings away; once its clock is right it corrects them by the difference and sends them again.

## `[too_old]`

The agent was away for longer than `ingest.accept_backfill_days`. Raise that, restart the server, and let the agent catch up. You can lower it again afterwards.

## The line has a hole in it after the network was down

It ought to close by itself. The agent keeps what it could not deliver and sends the newest first, so that the present is right at once and the past fills in behind it. After a day without a network allow about ten minutes. If the hole stays, look for `buffer thinned` in the agent's log: the buffer was full and it had to give up every second reading.

## `database is locked`

Somebody else has the file open for writing: a backup made with `cp`, a file browser, a second copy of the server. Tidepool waits for `storage.busy_timeout_ms` and then gives up with `[store_busy]`. No readings are lost, because the agent will send the batch again. If you see it every night at 03:40, your disk is slow: move `retention.run_at` away from other work.

## `[frame_crc]` in the log now and then

One damaged frame in a thousand is normal on a long serial line. More than that: the cable is too long, or shares a pipe with something that switches a motor. Try 9600 baud before you try a new cable.

## The file only ever gets bigger

Thinning makes room inside the file and doesn't shrink it. SQLite uses the room again, so growth levels off once `raw_days` have gone by. If you have lowered `raw_days` and want the space back now, stop the server and run `sqlite3 tidepool.db 'VACUUM'`. That needs as much free space again as the file takes up.

## The server stops with `schema 14 is newer than this build knows (12)`

You have gone back to an older version. See [Upgrading](upgrading.md). Go forward again, or restore the `pre-migrate` copy.

## It is slow

Ask for less. A year of raw samples is half a million points and no screen is that wide; leave `resolution` out of the request and the server will choose. If the dashboard itself is slow, look at the card in the Pi: most are worn out after two years of anything that writes every minute.

## I have forgotten the password

Delete `/var/lib/tidepool/password` and restart. The setup page comes back, with a new code in the log. Nothing else is lost.

## Agent will not start: `token file is readable by others`

`chmod 600`. It is not going to change its mind.

## Agent will not start: `no such bus`

Turn on I2C with `raspi-config`, and reboot. If it is on, the service's user is not in the group `i2c`.
