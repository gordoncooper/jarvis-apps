# Alerts

An alert is a rule about one channel. Make them on the dashboard, or put them in `alerts.d/*.yaml` next to the main file.

```yaml
name: water over the lower path
channel: level
when: above 4.9
clear: below 4.75
for_s: 120
urgent: true
message: "Gauge at {value} m. The lower path is wet."
```

- `when` starts it. `above`, `below`, `rises_by 0.5 in 30m`, `silent_for 15m`.
- `clear` ends it. If you leave it out the server uses a gap of two per cent of the channel's recent range, so that a number that hovers around the limit doesn't send forty messages.
- `for_s` is how long it has to be true before anyone is told. One wave is not a flood.
- `urgent` goes out during quiet hours.

## Where they go

To one webhook, as a POST:

```json
{
  "rule": "water over the lower path",
  "state": "firing",
  "channel": "level",
  "value": 4.93,
  "since": "2026-02-10T19:42:00Z",
  "message": "Gauge at 4.93 m. The lower path is wet."
}
```

If `alerts.webhook_secret_file` is set, the header `X-Tidepool-Signature` holds `sha256=` and the HMAC of the body. Check it at the other end before you act on it, and compare in constant time.

A webhook that does not answer within five seconds, or answers with a 5xx, is tried again after 2, 4, 8 seconds and so on, for up to ten minutes. After that the alert is marked `undelivered` and shown in red.

## Being told less

In order of how much we recommend them:

1. A longer `for_s`.
2. A wider gap between `when` and `clear`.
3. `alerts.quiet_hours`.
4. Silence it for two hours from the dashboard while you're up the ladder.
5. Delete it. A rule that everybody ignores is worse than no rule.

## Testing

**Send test** on the rule's page sends one with the state `test`. Ask yourself who will see it at three in the morning, and whether they would know what to do.
