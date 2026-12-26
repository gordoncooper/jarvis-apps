# tidepool

A small logger and dashboard for sensors that live in awkward places.

Tidepool was written for a tide gauge on the end of a pontoon, where the power goes off, the wifi is a rumour, and nobody wants to climb down a ladder in February to find out why the graph is flat. It has since been used for greenhouses, a cheese cellar, a beehive and at least one hot tub.

It is two programs:

- **the agent** (Python), which runs beside the sensors, reads them, and keeps every reading on its own card until the server has said thank you for it
- **the server** (TypeScript), which stores readings in one SQLite file, serves the dashboard, and shouts when a number goes where it should not

There is no cloud, no account and no phoning home.

## Try it in five minutes

```sh
git clone https://git.example.org/tidepool/tidepool
cd tidepool/deploy
cp tidepool.example.yaml tidepool.yaml
docker compose up -d
```

Open `http://localhost:8710`, read the one-time setup code from `docker compose logs server`, and choose a password. To see something move without any hardware:

```sh
python -m tidepool_agent --fake --server http://localhost:8710
```

The fake sensor draws a tide with a period of 12 h 25 m and a duck that lands on it now and then.

## Documentation

| Page | Read it when |
|---|---|
| [Install](docs/install.md) | you want it to survive a reboot |
| [Configuration, version 3](docs/configuration-v3.md) | you need to know what a key does |
| [Configuration, version 2](docs/configuration-v2.md) | you are still on 2.x |
| [Upgrading](docs/upgrading.md) | you are about to stop being on 2.x |
| [Sensors](docs/sensors.md) | you have something with wires |
| [Alerts](docs/alerts.md) | you want to be woken up, or to stop being woken up |
| [Dashboard](docs/dashboard.md) | you want the graph to look different |
| [HTTP API](docs/http-api.md) | you want the numbers somewhere else |
| [Backup and restore](docs/backup-and-restore.md) | today |
| [Security](docs/security.md) | before you open a port |
| [Troubleshooting](docs/troubleshooting.md) | the graph is flat |
| [Architecture](docs/architecture.md) | you want to change it |

## What it is not

It is not a time-series database, a home automation hub, or fast. One server on a small board copes with about 40 agents sending once a minute. If you have four hundred, you have a different problem and there are good tools for it.

## Status

Version 3.2 is current and gets fixes. Version 2.9 gets security fixes until 30 June 2027. Version 1 is a shell script and we do not talk about it.

## Licence

Do what you like with it, keep the names of the people who wrote it, and do not blame them.
