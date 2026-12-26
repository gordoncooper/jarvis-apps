# Configuration reference, version 3

> This page is for tidepool 3.x. For 2.x see [Configuration, version 2](configuration-v2.md).

The server reads `/etc/tidepool/tidepool.yaml`, or the file named by `--config` or by `TIDEPOOL_CONFIG`. Keys live in sections. A key that is not known stops the server from starting, with the line number, since a misspelt key that is quietly ignored has cost people data.

Every key can also be set by an environment variable: `TIDEPOOL_`, then the section, two underscores, and the key, all in capitals. `retention.raw_days` becomes `TIDEPOOL_RETENTION__RAW_DAYS`. The environment wins over the file.

Durations carry their unit in the name of the key: `_ms`, `_s`, `_hours`, `_days`. There are no suffixes in values.

## server

| Key | Default | What it does |
|---|---|---|
| `listen` | `"*:8710"` | Address and port. Version 2 used 8700; the number changed so that both can run side by side while you move |
| `base_path` | `/` | Prefix, when a proxy serves tidepool below the root |
| `trust_proxy` | `false` | Believe `X-Forwarded-For`. Only set this if there is in fact a proxy |
| `max_body_kb` | `512` | Larger requests get a 413 |

## storage

| Key | Default | What it does |
|---|---|---|
| `path` | `/var/lib/tidepool/tidepool.db` | The database file. Must be on a local disk |
| `busy_timeout_ms` | `5000` | How long a writer waits for another before it gives up |
| `checkpoint_pages` | `1000` | When the write-ahead log is folded back into the main file |
| `synchronous` | `normal` | `full` survives a power cut to the last reading and costs about a third of the speed. `normal` may lose the last second or so |

## retention

Tidepool keeps three grades of history. Samples come in at whatever rate the agents send. Once they reach a certain age they are boiled down to one row an hour (lowest, highest, mean and count), and later on to one row a day.

| Key | Default | What it does |
|---|---|---|
| `raw_days` | `90` | Age at which single samples are boiled down to hours |
| `hourly_days` | `730` | Age at which hours are boiled down to days |
| `daily_days` | `0` | Age at which days are deleted. `0` means never |
| `run_at` | `"03:40"` | Local time of the nightly job |
| `protect_channels` | `[]` | Channels whose single samples are kept for ever |

Setting `raw_days: 0` keeps every sample for ever. This is the opposite of what `keep_days: 0` did in version 2, on purpose.

## ingest

| Key | Default | What it does |
|---|---|---|
| `max_batch` | `500` | Most readings in one request |
| `max_batch_age_ms` | `2000` | A half-full batch is written after this long |
| `clock_skew_s` | `300` | Readings dated further in the future than this are refused with `clock_skew` |
| `accept_backfill_days` | `45` | Readings older than this are refused with `too_old`. Raise it before you bring back an agent that has been offline all winter |

## auth

| Key | Default | What it does |
|---|---|---|
| `session_hours` | `12` | How long a browser stays signed in |
| `session_sliding` | `true` | Start the count again on each visit |
| `password_file` | `/var/lib/tidepool/password` | Hash of the dashboard password, written by the setup page |
| `public_dashboard` | `false` | Let anybody look without signing in. They can change nothing |
| `api_limit_per_minute` | `120` | Requests a minute for each token, see [HTTP API](http-api.md#rate-limits) |

## alerts

| Key | Default | What it does |
|---|---|---|
| `webhook_url` | none | Where alerts are posted |
| `webhook_secret_file` | none | Key for the signature. Without it alerts are sent unsigned, and the log says so once a day |
| `repeat_minutes` | `60` | How often a standing alert is sent again. `0` means once only |
| `quiet_hours` | none | For instance `"22:30-06:30"`. Alerts marked `urgent` go out regardless |
| `offline_after_s` | `900` | An agent that has not been heard of for this long is itself an alert |

There are no mail settings. See [ADR 3](adr/0003-drop-email.md).

## dashboard

| Key | Default | What it does |
|---|---|---|
| `title` | `tidepool` | Shown in the tab and at the top |
| `units` | `metric` | `metric`, `imperial` or `nautical` (feet, knots, Celsius) |
| `default_range_hours` | `48` | What the graph shows when it opens |
| `theme` | `auto` | `light`, `dark` or `auto` |
| `smooth` | `false` | Draw a curve through the points. It looks nicer and it lies |

## log

| Key | Default | What it does |
|---|---|---|
| `level` | `info` | `debug`, `info`, `warn` or `error` |
| `format` | `text` | `text` or `json` |

## Agent settings

The agent has its own file, `/etc/tidepool/agent.yaml`.

| Key | Default | What it does |
|---|---|---|
| `server` | none, required | Where to send readings |
| `token_file` | `/etc/tidepool/token` | Can also be given as `TIDEPOOL_TOKEN_FILE` |
| `name` | the host name | How it appears on the dashboard |
| `interval_s` | `60` | Pause between readings |
| `buffer_path` | `/var/lib/tidepool-agent/buffer.db` | Readings that have not been acknowledged yet |
| `buffer_max_mb` | `64` | When it is full, the oldest are thinned out by half and not simply dropped |
| `sensors` | `[]` | See [Sensors](sensors.md) |

## Which file did it read?

`node dist/index.js --print-config` prints the settings after the file and the environment have been merged, with secrets blanked, and next to each value where it came from.
