# jarvis-apps

Hosted apps for a Jarvis cluster: one folder per app. Everything here is **untrusted**. A Jarvis env decides which of these apps it runs and what each may do, and the cluster holds every app to that. Nothing in this repository can switch an app on, grant it anything, or reach the cluster's core.

The rules an app follows are in Jarvis's `core/feature/app-hosting/CONTRACT.md`, and the walkthrough is `docs/write-a-hosted-app.md`. This README is the short version.

## What fits

Most apps fit as they are: their own manifests, a vendor's Helm chart, or a bare image through a generic chart; web pages over HTTPS, kept data with backups, ports on the LAN, other apps, LAN devices and the internet, each opened by the env. Cluster-wide objects, per-node agents and an app's own Ingress or LoadBalancer belong in a core feature instead. NAS volumes aren't built yet. The full table, with what brings each missing piece and the way round today, is Jarvis's [What fits](https://github.com/gordoncooper/jarvis/blob/main/docs/write-a-hosted-app.md#what-fits).

## Layout

```text
<name>/
  app.yaml        # the app file: the whole definition of the app (kind App)
  deploy/         # the app's Kubernetes objects: plain manifests, or a kustomization;
                  # or none, when app.yaml names an upstream Helm chart (chart:) instead
  VERSION         # <major>.<minor>.<patch>; main tags each new one <name>/v<VERSION>
  README.md       # optional; nothing outside app.yaml and deploy/ (or the chart) reaches the cluster
  catalog.yaml    # optional: how the library/ app shows it (title, tagline, category, and extras: the needs it works without)
  icon.svg        # optional, for the same; src/src/icon.svg does as well, where the app's own page uses it
  picture.webp    # optional, for the same and for the README: the one picture an app keeps
  src/            # where there's code of our own: all it takes to make the app again from nothing
    src/          # the code that ships, every file as it is, libraries and fonts included
    test/         # its tests and what they read: *.test.ts and *.test.mjs run on Bun, test_*.py with pytest
    tools/        # each script that made something in src/, such as the one that fetches its libraries
    package.json  # and its like
ci/               # this repository's own checks (not an app)
```

- The folder name is the app's name: a lowercase DNS label of at most 59 characters. It must match `metadata.name` in `app.yaml`.
- The app's namespace is `app-<name>`. Each web entry in `app.yaml` (a Service and its port) gets an address, and core makes its HTTPRoute on the apps door: `https://<name>.apps.<dns suffix>` for the entry with no name, `https://<name>-<entry>.apps.<dns suffix>` for a named one. An app ships no route and keeps its chart's Ingress off; the cluster refuses an Ingress. One whose routing a Service and port cannot express marks its entry `ownRoute: true` and ships that entry's HTTPRoute, with hostname `${app_host}`.
- Defaults: 500m CPU, counted by requests, and 512Mi memory for the whole app, nothing risky, and a closed network: no web address without `network.web`, no LAN port, no egress beyond DNS (no internet, no LAN, no other app), and no other app may call it.
- The network section of `app.yaml` says what the app serves and what it must reach, in its own words. None of it opens anything: the env decides each opening ([How an app is turned on](#how-an-app-is-turned-on)). An app never names another app, a LAN address or a LAN port number.

  ```yaml
  network:
    web:                  # absent = no web address
      - service: web      # a Service in the app's namespace, served at https://<name>.apps.<dns suffix>
        port: 80          # its port, plain HTTP
      - name: admin       # https://<name>-admin.apps.<dns suffix>
        service: admin
        port: 8080
    ports:                # named ports: what the app serves, under names it picks
      - name: game        # a DNS label that says what the port is: http, sql, mqtt-tls, game
        service: minecraft  # a ClusterIP Service of the app's, with a selector
        port: 25565       # that Service's port
        protocol: TCP     # or UDP
    needs: [database]     # what the app must reach; the env says where each comes from
    egress:
      internet: true      # asks for any port to the internet, never the LAN or the cluster; default false
      lan: true           # asks for the whole LAN; default false
  ```

  A `deploy/` app reads the address of a need the env provides as `${need_<need>}`, and the LAN number of one of its named ports as `${lan_port_<named port>}`, dashes as underscores, with a default (`${need_database:=db.invalid}`) where an env may provide none. A chart app gets them from the env's `values`.
- The image and the probes are the app's own concern; the cluster does not check them. This repository's convention is to pin images by version and digest (`image: <repo>:<version>@sha256:...`; with a digest alone, Renovate follows `latest`) and to put probes in the app's own `deploy/` manifests or chart values.

**An app with code of its own** runs it on a stock image; no image is built. Its code is `<name>/src/src/`, where every file ships as it is. `ci/pack <name>` puts that folder in ConfigMaps under `deploy/bundle/` and writes `deploy/kustomization.yaml`, which adds them to the Deployment named after the app as volume `bundle`; an init container unpacks it with `cat /bundle/* | tar -x -C <an emptyDir>`. From there `nginxinc/nginx-unprivileged` serves a page alone, with `/api/` proxied to its need, and `oven/bun` runs a page with a server, `server.ts` as it is. Pack again after a change and commit what it writes: CI's `ci/pack --check` fails when the bundle isn't its `src/src/`, so what ships is what was reviewed. Atlas packs itself, with its own script.

What an app is made from stays inside its `src/`: with one, nothing but the files above stands beside it, and `ci/pack --check` names any other and its place. An app that ships upstream's software has a `src/` for tests or tools of our own alone. CI runs the tests in `src/test/` for each app a pull request changes, and for all of them on `main` or when something they share changes. On your machine it's `ci/check <name>`, which fetches the Bun and pytest it needs.

## Versions

An env runs an app at a tag, never at `main`: the app's entry in its `values/apps.yaml` pins `version: v<version>`, and Flux reads `refs/tags/<name>/v<version>`. Each app's `VERSION` is its version. When a change to an app reaches `main`, `.github/workflows/tag-apps.yml` tags `<name>/v<VERSION>` if that tag is new; Renovate in the env repository then offers the bump. A change to an app whose `VERSION` is already tagged fails CI (`ci/check-versions`): bump `VERSION` in the same PR, so a tag never moves under an env that pins it.

An app whose file says `hosting.jarvis.io/v1` needs Jarvis v0.15.0 or later.

## Apps

| App | What it's for | Needs |
| --- | --- | --- |
| [out-loud](out-loud/) | Talk to Jarvis from a phone or a wall tablet, and talk over it | A language model and speech |
| [hermes](hermes/) | An AI agent with a web app, memory, tools and a task board | A language model |
| [paperless](paperless/) | Scan each bill and manual once, then find it by any word in it | Nothing; a language model, embeddings and [ntfy](ntfy/) add to it |
| [recall](recall/) | Find anything you've written or saved, by its words or its meaning | Nothing; embeddings and a language model add to it |
| [ntfy](ntfy/) | Your apps send a notice, and it reaches your phone | Nothing |
| [arcade](arcade/) | Describe a game and play it a few minutes later | A language model to make new games; six play without one |
| [game-night](game-night/) | A game master for the room: the story on the TV, a phone in each hand | Nothing; a language model, speech and pictures add to it |
| [town](town/) | A small 3D town that lives on without you, with a morning paper | Nothing; a language model adds to it |
| [atlas](atlas/) | The cluster in 3D, and what in it needs attention | Core's `cluster-read` |
| [goggles](goggles/) | Point a phone at your machines and see each one's pods on the real box | Core's `cluster-read` |
| [library](library/) | Find, open and add the apps on your cluster | Core's `cluster-read` |
| [llama-cpp](llama-cpp/) | Serves language models to your other apps | A card of 8 GB or more |
| [localai](localai/) | Speech, pictures, embeddings and small chat models for your other apps | An NVIDIA card or a CPU |
| [switchboard](switchboard/) | Puts chats ahead of background jobs at the language model, and changes the model from its page | A language model; a second and core's `cluster-read` are optional |
| [bench](bench/) | Says whether another language model is better than the one you run | A language model to measure; a second is optional |
| [hello-web](hello-web/) | Example: a web page that calls another app and the internet | [notes](notes/) |
| [notes](notes/) | Example: a file server for notes, on a backed-up volume | Nothing |
| [lan-demo](lan-demo/) | Example: an echo server on the LAN, with no web address | Nothing |
| [gpu-demo](gpu-demo/) | Example: asks for a card by its memory, and prints it | A 16 GB card |
| [model-check](model-check/) | Example: checks that an app can reach your language model | A language model |

All run restricted: non-root, capabilities dropped, read-only root filesystem, `hosted-app` priority, and memory request equal to limit. All but gpu-demo, which only prints its card and sleeps, have probes.

Copy an example to start a new app.

## How an app is turned on

Not here. An env runs an app only when **both** of these are true, and both live in the env's own repository:

1. **App hosting is on for the env.** It is an optional Jarvis component and off by default.
2. **The env lists the app** under `apps` in `envs/<env>/values/apps.yaml`, one entry per app, pinned to a tag:

   ```yaml
   repository: https://github.com/<owner>/jarvis-apps
   apps:
     notes:
       version: v0.4.2
     hello-web:
       version: v0.4.2
       grants:
         - internet
         - provide files notes:http
     lan-demo:
       version: v0.3.2
       grants:
         - lan-port http 8080
   ```

The env then renders its wiring with `jarvis render` and commits the result. Listing an app switches it on and grants it nothing.

Each opening is a grant under the app's entry that matches an ask in its file: `privileged`, `root`, `host-network` or `host-path` for its `risky` items, `gpu` for its GPU, `internet`, `lan-all` for the whole LAN, `lan-port <named port> <number>` to put a named port on the LAN, and a `provide` line for each need, from another app's named port or a LAN address. LAN addresses and port numbers live only in the env's repository, never here. A risky ask without its grant is refused; an internet, LAN or need ask without one stays closed. A grant in this repository grants nothing. An app with a `backup: true` volume is backed up with its own credential, which the env mints while it keeps the app's `backups` on (the default).

After you merge here, an env that lists the app keeps running its pinned tag. The change reaches it when the env moves the pin ([Versions](#versions)).

## Add an app

1. Make `<name>/` with `app.yaml` and `deploy/`, or `app.yaml` alone naming a chart. Start from the example closest to what you need.
2. Run the same check CI runs, with the jarvis CLI at the release `.github/workflows/ci.yml` uses (the `app-check` Action's tag), installed as core's [Quickstart](https://github.com/gordoncooper/jarvis/blob/main/docs/quickstart.md#2-install-the-tools) says:

   ```sh
   mise exec uv -- uv tool install "git+https://github.com/gordoncooper/jarvis@<tag>"
   jarvis app check $(ls -d */ | grep -vx ci/)
   ```

3. Open a PR. CI runs Jarvis's `app-check` Action at that release over every top-level folder but `ci/`. It fails if any app file is invalid, or if any such folder has no `app.yaml`. Set the new app's `VERSION` (start at `0.1.0`).
4. Ask the env's owner to list the app and pin it, and to add any grant it needs.

## License

[Apache License 2.0](LICENSE). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).
