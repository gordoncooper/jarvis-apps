# Changelog

Dates are the day of release. Things that can break your setup are marked **!**.

## 3.2.1 - 2026-05-03

- Fixed: the nightly thinning skipped the hour in which the clocks go forward, and counted it twice in autumn. Run `tools/rebuild-hours.js` once if your autumn looks too wet.
- Fixed: `restore.sh` left the old `-wal` file in place, so the restored database picked up writes from the one it replaced. If you restored with 3.2.0, restore again.
- The agent now says which sensor failed and not only that one did.

## 3.2.0 - 2026-03-01

- New: `nautical` units.
- New: `/channels/{name}/extremes`, for tide tables.
- New: `retention.protect_channels`.
- **!** `alerts.repeat_minutes` is now 60 and no longer 10.
- **!** `/api/v3/live` is now called `/api/v3/stream`. The old name works until 4.0.
- The buffer on the agent is thinned when full, and no longer cut off at the old end.
- Faster start: the server no longer counts all the rows to say hello.

## 3.1.2 - 2025-11-02

- Fixed: a webhook that answered with a redirect was tried for ever.
- Fixed: kiosk mode forgot its token after a night.

## 3.1.1 - 2025-09-07

- Fixed: `pressure_tide` used fresh water density whatever you told it. Levels in the sea were 2.5 % too high. Old readings are not corrected; there's a query in issue 412.

## 3.1.0 - 2025-08-03

- New: a token for each agent. The shared one still works and is called `legacy`.
- New: notes on the time axis.
- New: `--read-only`.
- The dashboard works with a keyboard.

## 3.0.2 - 2025-05-04

- Fixed: agents with a hyphen in the name could not be deleted.
- Fixed: memory grew by 3 MB a day while a stream was open. Found by a cheese cellar.

## 3.0.1 - 2025-04-06

- Fixed: the converter stopped at readings from before 1970. We would like to know how.

## 3.0.0 - 2025-03-02

- **!** Agents push. See ADR 2.
- **!** New configuration file. Unknown keys are errors.
- **!** Email is gone. See ADR 3.
- **!** Port 8710.
- New: old readings are thinned and not deleted.
- New: hashed password, setup page, sessions of 12 hours.
- New: dark theme.

## 2.9.4 - 2026-02-01

- Security: a very long channel name could stop the server. Reported by a person who asked not to be named and was right about everything.

## 2.9.0 - 2025-02-02

- The last release of version 2 with anything new in it: the exporter that the version 3 converter needs.

## 2.4.0 - 2023-10-01

- New: imperial units, reluctantly.
- Fixed: `keep_days: 0` is now refused at start and no longer deletes everything. (Undone in 2.4.1, it broke somebody who wanted that.)

## 2.0.0 - 2022-06-05

- Readings are kept in SQLite. See ADR 1.
- Rewritten in TypeScript.

## 1.0 - 2021-11-14

- It is a shell script and it works on Tuesdays.
