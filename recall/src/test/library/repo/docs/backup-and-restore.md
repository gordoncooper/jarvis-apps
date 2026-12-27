# Backup and restore

Everything that tidepool knows is in one directory, `/var/lib/tidepool`:

| File | What | Would you miss it |
|---|---|---|
| `tidepool.db` | readings, channels, alerts, tokens (hashed) | yes |
| `tidepool.db-wal` | writes that are not yet in the file above | yes, and it is the one people forget |
| `password` | hash of the dashboard password | no, delete it and choose another |
| `pre-migrate-*.db` | copies made before a change of version | after a month, no |

## Do not copy the file while the server is running

A plain `cp` of a database in use gives you a file that looks right and may not be. Use the script, which asks SQLite for a consistent copy:

```sh
scripts/backup.sh /srv/backup/tidepool
```

It writes `tidepool-YYYYMMDD-HHMM.db.gz`, tests it with `PRAGMA integrity_check`, and only then removes old ones. It keeps 14 by default; set `KEEP` to change that. The server does not have to stop.

Run it from cron or a timer. Not at 03:40, when the nightly thinning is at work and the copy will wait for it.

## Getting it back

```sh
docker compose stop server
scripts/restore.sh /srv/backup/tidepool/tidepool-20260301-0215.db.gz
docker compose start server
```

The script moves the present files aside to `replaced-<date>` and does not delete them. It will not run while the server has the database open, and it exits with status 3 to say so. Status 4 means that the backup did not pass its test, and nothing was touched.

Agents need nothing. They will notice that the server has not acknowledged their latest readings and send them again, up to what is still in their buffers, normally about six weeks at one reading a minute.

## Moving to another machine

Same two steps. Then change the address on each agent, or better, give the server a name in DNS and change that. Tokens come along with the database.

## Practise

A backup that has not been restored is a hope. Twice a year, restore the latest to a scratch directory and look at the graph:

```sh
scripts/restore.sh --into /tmp/tidepool-test tidepool-20260301-0215.db.gz
node dist/index.js --config /etc/tidepool/tidepool.yaml --data /tmp/tidepool-test --listen "*:8799" --read-only
```

`--read-only` also turns the alerts off, so that the drill doesn't wake anybody.
