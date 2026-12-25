# Configuration reference, version 2

> This page is for tidepool 2.x. Version 3 renamed most keys and moved them into sections. See [Configuration, version 3](configuration-v3.md) and [Upgrading](upgrading.md).

The server reads `/etc/tidepool.yaml`. All keys are at the top level. A key that is not known is ignored without a word, so check your spelling.

| Key | Default | What it does |
|---|---|---|
| `port` | `8700` | Port for the dashboard and the API |
| `bind` | all addresses | Address to listen on |
| `db_file` | `/var/lib/tidepool/readings.db` | Where readings are kept |
| `keep_days` | `30` | Readings older than this are deleted, for good, at midnight |
| `password` | none | The dashboard password, in plain text. Yes, really. Fixed in 3 |
| `token` | none | The one token that all agents share |
| `session_minutes` | `60` | How long a browser stays signed in |
| `units` | `metric` | `metric` or `imperial` |
| `smtp_host` | none | Mail server for alerts |
| `smtp_from` | none | Sender of the alert mails |
| `alert_to` | none | One address. Not a list |
| `alert_repeat_minutes` | `10` | How often a standing alert is sent again |
| `poll_seconds` | `30` | How often the server asks each agent for news |
| `agents` | `[]` | Addresses of the agents to be polled |

## Notes

**Polling.** In version 2 the server calls the agents, so every agent needs an address that the server can reach. If an agent is behind a router, forward a port or use a tunnel. This is the largest single difference from version 3.

**Deletion.** `keep_days: 0` means keep nothing, and not keep everything. Four people have found this out. To keep everything set it to `36500`.

**Environment.** Version 2 takes no settings from environment variables, except `TIDEPOOL_CONFIG` for the path of the file.

**Reloading.** Send `SIGHUP`. Everything but `port` and `db_file` is read again.

## Example

```yaml
port: 8700
db_file: /srv/tide/readings.db
keep_days: 365
password: change-me
token: change-me-too
smtp_host: mail.example.org
smtp_from: gauge@example.org
alert_to: harbour@example.org
agents:
  - http://192.0.2.31:8701
  - http://192.0.2.32:8701
```
