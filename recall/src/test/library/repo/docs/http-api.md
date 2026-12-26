# HTTP API

Everything the dashboard does, it does through this API, so anything you can see you can also fetch. The base is `/api/v3`. Requests and answers are JSON unless it says otherwise. Times are ISO 8601 in UTC, or Unix milliseconds if you add `?time=ms`.

## Who you are

Send a token:

```
Authorization: Bearer tp_9f3c...
```

Tokens are made on the **Agents** page. There are three kinds:

| Kind | May |
|---|---|
| `agent` | send readings, and read back only its own channels |
| `reader` | read everything, change nothing |
| `admin` | everything |

The dashboard uses a cookie in place of a token. Requests with a cookie that change something also need the header `X-Tidepool-Csrf`, whose value is in the cookie `tp_csrf`.

If the token is missing or wrong the answer is 401 with `bad_token`. If it is good but not good enough, 403 with `not_allowed`.

## Sending readings

### `POST /readings`

```json
{
  "agent": "pontoon",
  "batch": "01HV3M2J7N8K",
  "readings": [
    { "channel": "level", "at": "2026-03-01T06:15:00Z", "value": 2.417 },
    { "channel": "water_temp", "at": "2026-03-01T06:15:00Z", "value": 8.31, "quality": "ok" }
  ]
}
```

- `batch` is any string which the agent has not used before. If the same batch comes twice the second is acknowledged and not stored, so it is always safe to send again.
- `quality` is `ok`, `suspect` or `calibrating`. The last two are stored but left out of averages and alerts.
- At most 500 readings (`ingest.max_batch`).

Answer, 202:

```json
{ "accepted": 2, "refused": [] }
```

A reading may be refused while the rest are taken. Each entry in `refused` has the `index` and a `code`: `clock_skew`, `too_old`, `not_a_number`, `unknown_unit`.

### `POST /import`

CSV with a header line `at,channel,value`. Up to 20 MB. For history from elsewhere; it goes round the age limit. Admin only.

## Reading them back

### `GET /channels`

All channels with their unit, the latest value, and when it was heard.

### `GET /channels/{name}/readings`

| Parameter | Default | |
|---|---|---|
| `from`, `to` | the last 48 hours | |
| `resolution` | chosen by the server | `raw`, `minute`, `hour`, `day` |
| `limit` | 5000 | at most 50000 |
| `fill` | `none` | `none`, `null` or `previous`: what to do about gaps |
| `cursor` | | from `next` in the answer before |

If you ask for `raw` where single samples have already been boiled down you get 409 with `resolution_gone`, and `finest` tells you the best that is left.

Hours and days come as `{ "at", "min", "max", "mean", "count" }`.

### `GET /channels/{name}/extremes`

High and low waters, or any other turning points: `?prominence=0.3` leaves out wiggles of less than 0.3. This is what the tide table in the club room uses.

### `GET /stream`

Server-sent events. One `reading` event for each reading as it arrives, an `alert` event when one starts or ends, and a comment every 20 seconds to keep the line open. Send `Last-Event-ID` when you come back and you will get what you missed, up to ten minutes.

## Alerts

### `GET /alerts`

Rules with their state: `ok`, `pending`, `firing` or `silenced`.

### `POST /alerts/{id}/silence`

`{ "minutes": 120, "reason": "cleaning the sensor" }`. At most 1440. The reason is shown on the dashboard, so be kind.

## Agents

### `GET /agents`

Name, version, when last heard, readings waiting in its buffer, and the difference between its clock and ours in milliseconds.

### `DELETE /agents/{name}`

Takes away its token. Its readings stay.

## Looking after the server

### `GET /healthz`

No token needed. 200 with `ok`, or 503 with the reason: `store_busy`, `disk_low` (under 200 MB left) or `migrating`.

### `GET /metrics`

In Prometheus format. Reader or admin.

## Rate limits

Each token may make 120 in any minute, counted over a sliding sixty seconds and not from the top of the minute. Beyond that the answer is 429, with `Retry-After` in seconds. Agents sending readings are not counted, since holding them back would only make them send more later. Browsers with a cookie share one allowance of 600 for each address.

Change it with `auth.api_limit_per_minute`.

## Errors

Every error has the same shape:

```json
{ "error": { "code": "resolution_gone", "message": "Raw samples before 2026-01-04 have been thinned.", "finest": "hour" } }
```

`code` will not change within a major version. `message` may, so do not test for it.

| Code | Status | Meaning |
|---|---|---|
| `bad_token` | 401 | Missing, mistyped or deleted |
| `not_allowed` | 403 | The wrong kind of token |
| `no_such_channel` | 404 | |
| `resolution_gone` | 409 | See above |
| `too_big` | 413 | Over `server.max_body_kb` |
| `bad_request` | 422 | `field` says which |
| `slow_down` | 429 | |
| `store_busy` | 503 | Try again shortly |

## Examples

The latest tide height, in a shell:

```sh
curl -s -H "Authorization: Bearer $TOKEN" \
  http://tidepool.example.net:8710/api/v3/channels/level/readings?limit=1 | jq '.readings[0].value'
```

A week by the hour, in Python:

```python
import requests
r = requests.get(
    "http://tidepool.example.net:8710/api/v3/channels/level/readings",
    params={"from": "2026-02-22", "to": "2026-03-01", "resolution": "hour"},
    headers={"Authorization": f"Bearer {token}"},
    timeout=10,
)
r.raise_for_status()
```

## Promises

Within version 3 we add fields and never take any away or change what they mean. Paths under `/api/v2` answer 410 with a pointer to this page.
