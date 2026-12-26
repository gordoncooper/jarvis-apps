# Install

## What you need

- For the server: anything that runs Node 22 and has 200 MB of memory to spare. A Raspberry Pi 4 is plenty. A Pi Zero is not.
- For the agent: anything that runs Python 3.11. A Pi Zero is fine.
- A clock that is right. See [Troubleshooting](troubleshooting.md#readings-arrive-but-do-not-show) for what happens when it is not.

The server and the agent can be the same machine.

## Server with Docker

This is the way we test, so it is the way we suggest.

```sh
cd deploy
cp tidepool.example.yaml tidepool.yaml
docker compose up -d
docker compose logs server | grep setup
```

The container runs as user 10710. If you mount a host directory over `/var/lib/tidepool`, that user must own it:

```sh
sudo chown -R 10710:10710 ./data
```

Do not put the data directory on a network share. SQLite needs file locks that most shares only pretend to have, and the result is a damaged file weeks later rather than an error today.

## Server without Docker

```sh
sudo useradd --system --home /var/lib/tidepool tidepool
sudo mkdir -p /var/lib/tidepool /etc/tidepool
sudo chown tidepool: /var/lib/tidepool
cd server && npm ci && npm run build
sudo cp ../deploy/tidepool.example.yaml /etc/tidepool/tidepool.yaml
sudo -u tidepool node dist/index.js --config /etc/tidepool/tidepool.yaml
```

A unit file for systemd is not shipped, because everyone changes it. The two lines that matter are `Restart=always` and `RestartSec=5`.

## Agent

```sh
python3 -m venv ~/tidepool-agent
~/tidepool-agent/bin/pip install tidepool-agent
sudo install -m 600 -o "$USER" /dev/null /etc/tidepool/token
```

Create a token for the agent on the dashboard, under **Agents > New**, and paste it into `/etc/tidepool/token`. The agent refuses to start if anybody but its owner can read that file.

Then write `/etc/tidepool/agent.yaml`:

```yaml
server: http://tidepool.example.net:8710
token_file: /etc/tidepool/token
name: pontoon
interval_s: 60
sensors:
  - kind: pressure_tide
    channel: level
    bus: 1
    address: 0x76
```

The distribution packages for the agent usually trail a release behind. Use pip.

## Checking that it works

`tidepool-agent --once` reads every sensor one time, prints what it got, sends it and exits. If that works and the service does not, the difference is the user it runs as, nine times in ten: a system user has to be in the groups `i2c` and `gpio` before it can touch the pins.

## Behind a reverse proxy

Set `server.base_path` if it is not at the root of the name, and `server.trust_proxy: true`, or every visitor will appear to come from the proxy and share one rate limit. Turn off response buffering for `/api/v3/stream`; with buffering the live graph moves in lumps every half a minute.
