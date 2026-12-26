# Architecture

```
 sensors -> agent -> buffer.db ==HTTP==> server -> tidepool.db -> dashboard
                                            |
                                            +-> alerts -> webhook
```

## The path of a reading

1. `Sensor.read()` returns a number. The agent corrects it (`calibration.py`), stamps it with the time and puts it into its buffer, which is a SQLite file.
2. `transport.py` takes the newest unsent readings, up to 500, gives them a batch id and posts them.
3. The server checks them (`http/router.ts`) and puts them in the queue (`ingest/readingQueue.ts`). The queue exists because SQLite is quick at one transaction with 500 rows and slow at 500 with one.
4. The queue is flushed when it is full or two seconds old, whichever is first. Only then does the server answer 202. An acknowledgement means that it is on the disk.
5. The agent marks the batch as delivered. It forgets delivered readings after a day.
6. After each flush the alert rules for the channels concerned are looked at, and the readings go out to anybody listening on the stream.

If anything breaks before step 5 the agent sends the batch again. The server knows the id and does not store it twice. That is the whole of our delivery guarantee: at least once, and then made to look like exactly once.

## Three tables of history

`samples`, `hourly` and `daily`. The nightly job (`storage/retention.ts`) moves rows down, in one transaction for each channel and day, so that it can be stopped at any point. Queries choose a table by the width of the range asked for. See [ADR 4](adr/0004-three-grades-of-history.md).

## Time

All times in the database are integers, milliseconds, UTC. The agent's clock is not trusted: with each batch it sends its own idea of the time, and the server notes the difference. Local time exists only in the browser, and in `retention.run_at`.

## What we have decided, and why

- [ADR 1: keep readings in SQLite](adr/0001-readings-in-sqlite.md)
- [ADR 2: agents push](adr/0002-agents-push.md)
- [ADR 3: drop email](adr/0003-drop-email.md)
- [ADR 4: three grades of history](adr/0004-three-grades-of-history.md)
- [ADR 5: no plugins](adr/0005-no-plugins.md)
