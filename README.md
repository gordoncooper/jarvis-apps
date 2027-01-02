# jarvis-apps

Hosted apps for a Jarvis cluster: one folder per app.

Everything here is **untrusted**. Nothing in this repository can switch an app on, give it a right, or reach the cluster's core. Each cluster's own settings decide which apps run and what each may do.

**Changing an app?** Follow the steps in [CONTRIBUTING.md](CONTRIBUTING.md), and the rules in [AGENTS.md](AGENTS.md). This page says how an app is put together. The full rules are Jarvis's [CONTRACT.md](https://github.com/gordoncooper/jarvis/blob/main/core/feature/app-hosting/CONTRACT.md), and its [Write a hosted app](https://github.com/gordoncooper/jarvis/blob/main/docs/write-a-hosted-app.md) goes through a first app.

Four words used here:

| Word | Meaning |
| --- | --- |
| core | [Jarvis](https://github.com/gordoncooper/jarvis) itself, which runs the cluster |
| env | One cluster's settings, in its owner's own repository. Its app list is `envs/<env>/values/apps.yaml` |
| need | Something an app wants to reach, such as `model`. The app names the need, and the env says what answers it |
| grant | One line in an env that opens one thing for one app |

## What fits

- **Fits:** an app's own manifests, a vendor's Helm chart, or a plain image in a general chart. Web pages, data with backups, ports on the LAN, other apps, LAN devices and the internet.
- **Belongs in core instead:** cluster-wide objects, a program on every node, an app's own Ingress or LoadBalancer.

Jarvis's [What fits](https://github.com/gordoncooper/jarvis/blob/main/docs/write-a-hosted-app.md#what-fits) has the full table.

## Layout

```text
<name>/
  app.yaml        # the app file: what the app is and what it asks for (kind App)
  deploy/         # its Kubernetes manifests. An app that names a Helm chart in app.yaml has none
                  # Its Service says in one sentence what the app is for: the annotation kubernetes.io/description, as in notes/
                  # A script or settings file that one mounts as it is may stand here too, as paperless/deploy/db.py does:
                  # kustomize can't reach outside this folder
  VERSION         # <major>.<minor>.<patch>
  README.md       # for people: what it does, how to turn it on, what to do when it breaks
  catalog.yaml    # optional: its card in the library/ app (title, tagline, category, and extras: needs it works without)
  icon.svg        # optional: its icon there. src/src/icon.svg does as well
  picture.webp    # optional: its one picture, for the README and that card
  src/            # only for an app with code or tests of our own
    src/          # the code that ships, every file as it is, libraries and fonts included
                  # An app with a chart keeps files of its own here too: its pod fetches them from the app's tag
    test/         # what says whether the app is right, or how good it is. *.test.ts and *.test.mjs run on Bun, test_*.py on pytest
    tools/        # scripts for whoever works on the app: they make a file that's kept here, or let you try something by hand
ci/               # this repository's own checks, not an app
```

Nothing else may stand in an app's folder. In `src/`, only `package.json`, `package-lock.json`, `tsconfig.json` and `.gitignore` may stand beside those three. `ci/pack --check` names what doesn't belong, and its place.

### The app file

- **Name:** `metadata.name` is the folder's name: lowercase letters, digits and dashes, 59 characters at most. The app runs in namespace `app-<name>`.
- **Size:** 500m CPU and 512Mi memory for the whole app. One that needs more says so under `resources`, and the env has to give it.
- **Data:** each volume stands under `volumes`, with `backup: true` for what can't be made again. An app without one writes `volumes: []`.
- **Network:** closed. Without a line below, an app has no web address, no LAN port, no internet, and no other app can call it.

```yaml
network:
  web:                    # web addresses
    - service: web        # https://<name>.apps.<dns suffix> goes to this Service of the app
      port: 80            # plain HTTP. Core adds the certificate
    - name: admin         # a second one: https://<name>-admin.apps.<dns suffix>
      service: admin
      port: 8080
  ports:                  # what other apps or the LAN may call, once an env allows it
    - name: game          # says what the port is: http, sql, game
      service: myapp
      port: 25565
      protocol: TCP       # or UDP
  needs: [database]       # what the app wants to reach
  egress:
    internet: true        # asks for the internet
    lan: true             # asks for the whole LAN
```

These lines only ask. The env opens each one with a grant ([How an app is turned on](#how-an-app-is-turned-on)).

- **Never write another app's name, a LAN address or a LAN port number here.** Those are the env's.
- **Ship no Ingress.** Core makes each web entry's route, and the cluster refuses an Ingress. Only an app whose routing a Service and a port can't express sets `ownRoute: true` on the entry, and ships an HTTPRoute with hostname `${app_host}`.

An app's manifests, and a chart's values, get three things from the env, and nothing else:

| Write | It becomes |
| --- | --- |
| `${need_database:=db.invalid}` | The address and port of what answers the need `database`. The part after `:=` counts when the env gives none |
| `${lan_port_game}` | The LAN port number of the named port `game` |
| `${app_host}` | The app's web address, without `https://` |

A dash in a name becomes an underscore: the need `my-db` is `${need_my_db}`.

### An app with code of its own

It runs on a stock image. No image is built here.

1. The code is in `<name>/src/src/`.
2. `ci/pack <name>` puts all of it into `<name>/deploy/bundle/` and writes `<name>/deploy/kustomization.yaml`. Never edit those two by hand.
3. In the cluster, an init container unpacks the bundle, and the app starts from there: `nginxinc/nginx-unprivileged` serves a page alone, and `oven/bun` runs `server.ts` for a page with a server.

So a change in `src/src/` reaches nobody until it's packed again and committed. CI fails when the two differ. Atlas is packed by its own script, `atlas/src/tools/pack-jarvis-app.sh`.

## Versions

1. An app's version is in its `VERSION` file.
2. When a change reaches `main`, CI tags it `<name>/v<version>`.
3. An env runs an app at such a tag, never at `main`. So a change arrives when the env moves its `version` line, which Renovate offers to do there.

A tag never moves. That's why every pull request that changes an app raises its `VERSION`, and CI fails when it didn't. An app whose file says `hosting.jarvis.io/v1` needs Jarvis v0.15.0 or later.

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

All of them run as a user without rights: not root, no capabilities, and a root filesystem they can't write to.

## How an app is turned on

Not here. Two things have to be true, both in the env's own repository:

1. **App hosting is on.** It's an optional part of Jarvis, off by default.
2. **The env lists the app** in `envs/<env>/values/apps.yaml`, with a version and its grants:

   ```yaml
   repository: https://github.com/<owner>/jarvis-apps
   apps:
     notes:
       version: v<version>
     hello-web:
       version: v<version>
       grants:
         - internet
         - provide files notes:http      # the need `files` is answered by port `http` of the app `notes`
     lan-demo:
       version: v<version>
       grants:
         - lan-port http 8080
   ```

Then `jarvis render`, and commit what it writes. An app listed without grants runs with everything closed.

Each grant answers something the app file asks for:

| Grant | Opens |
| --- | --- |
| `internet` | The internet |
| `provide <need> <app>:<port>` | A need, from another app's named port. A LAN address works too |
| `lan-port <port> <number>` | A named port, at this number on the LAN |
| `lan-all` | The whole LAN |
| `gpu 8G <node>` | A graphics card of at least that size, on that machine. `gpu` alone takes any |
| `privileged`, `root`, `host-network`, `host-path` | What the app file lists under `risky` |

Without its grant, a risky ask or one for a card is refused. Any other stays closed, and the app runs without it. A volume with `backup: true` is backed up, unless the env turns the app's `backups` off.

## Add an app

1. Copy the example closest to what you need, such as [notes](notes/), and rename the folder and `metadata.name`.
2. Set its `VERSION` to `0.1.0`, and add it to the [table above](#apps).
3. Go on with the steps in [CONTRIBUTING.md](CONTRIBUTING.md).
4. Once it's merged, ask the env's owner to list it.

## License

[Apache License 2.0](LICENSE). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).
