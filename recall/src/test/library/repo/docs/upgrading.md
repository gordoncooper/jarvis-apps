# Upgrading

Take a backup first. The server takes one by itself before it changes the shape of the database, but it puts it on the same disk.

## Within version 3

Pull, restart, done. Changes to the database are applied at start. They only go forwards: an older build refuses to open a file that a newer one has touched, so to go back you need the backup.

### 3.1 to 3.2

- `alerts.repeat_minutes` went from 10 to 60 by default. If you relied on being nagged, set it.
- The stream endpoint moved from `/api/v3/live` to `/api/v3/stream`. The old name works until 4.0 and logs a warning.

### 3.0 to 3.1

- Tokens are now one for each agent. The shared token keeps working until you delete it on the **Agents** page, where it is called `legacy`.

## From version 2 to version 3

Allow an hour, and choose a day on which nobody needs the graph.

What is different, in order of how much it will surprise you:

1. **Agents call the server.** In version 2 it was the other way round. You can close the ports that you opened for polling. The server no longer has a list of agents; they introduce themselves with a token.
2. **No email.** Alerts go to a webhook only. If you want mail, point the webhook at something that sends it.
3. **Keys have moved.** See the table below.
4. **The port is 8710** and no longer 8700.
5. **Old readings are thinned and not deleted.**
6. **The password is hashed**, and you choose a new one at first start.

| Version 2 | Version 3 |
|---|---|
| `port`, `bind` | `server.listen` |
| `db_file` | `storage.path` |
| `keep_days` | `retention.raw_days`, but the meaning differs, read on |
| `session_minutes` | `auth.session_hours` |
| `alert_repeat_minutes` | `alerts.repeat_minutes` |
| `smtp_*`, `alert_to` | gone |
| `poll_seconds`, `agents` | gone; set `interval_s` on the agent |
| `password`, `token` | gone; made on the setup page |

### Steps

1. Update to 2.9 first. Earlier files cannot be read by the converter.
2. Stop the server and every agent.
3. Convert the readings:

   ```sh
   node dist/tools/convert-v2.js --from /var/lib/tidepool/readings.db --to /var/lib/tidepool/tidepool.db
   ```

   A year of one-minute readings from three sensors takes about four minutes on a Pi 4. The old file is only read and never written to.
4. Write the new `tidepool.yaml`. Do not copy the old one and edit it, since the server will stop at the first key it does not know, and then at the next.
5. Start the server, open the setup page, choose a password.
6. For each agent: install the new version, make a token, start it.

### If you change your mind

Stop version 3, start version 2.9 with its old file. Readings taken in between are only in the new file. There is no converter in that direction.

## From version 1

Export to CSV and import with `POST /api/v3/import`. We are sorry.
