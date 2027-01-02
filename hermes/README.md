# hermes

[Hermes Agent](https://github.com/NousResearch/hermes-agent), an agent with a web app, memory, tools and a task board. It runs from the community chart [`jyje/hermes-agent-helm`](https://github.com/jyje/hermes-agent-helm), non-root and with a read-only root filesystem. It asks for no risky grant.

An env can run several copies side by side, each with its own web address, login, volumes and backups: say a chat bot, and a second Hermes that works as a [code factory](#a-code-factory).

## Who decides what

| Where | What belongs there | When it applies |
| --- | --- | --- |
| This folder | What every home wants the same: the image, volumes and security settings, short tool lists, a factory's roles and how it's set up | Every start |
| The env's entry | What's about this home and its hardware: size, time zone, the model it serves, what Hermes may reach, a factory's repository, the sealed logins | Every start |
| Hermes's own pages | What's about a person: signing in to a model's provider, which model each agent uses, personality, memory, skills, schedules | Kept on its volume, which is backed up |

**Settings under `config:` are pinned.** At every start Hermes reads them over the settings on its volume, and it refuses to change them from the web app or the command line. So a value belongs under `config:` only if Git should win.

- `config.model` is the exception: it sets a new volume's first model, and after that the choice is yours inside Hermes.
- Take a key out of `config:` and Hermes falls back to what its volume got on the first start. `hermes config unset <key>` clears that too.

## What an env gives it

- **A model:** `provide model <app>:<port>`, any OpenAI-compatible server. Name the model it serves in `config.model.default`. If the model reads images, say so with `supports_vision` (below), or Hermes turns each picture into text first.
- **Your own library:** `provide knowledge recall:apps`, or another server that speaks the Model Context Protocol. Hermes then has the tools that server offers: with `recall:apps` it searches and reads, and with `recall:apps-write` it also saves notes and changes its own ([what it can see](../recall/)). Whoever can chat with this Hermes can ask it about all of that, so give it only what they may know. When the library is away, Hermes works on without it and finds it again by itself.

  Tell Hermes once what the library is for, or its model leaves the library out about four times in ten. That belongs in its soul, on its page under **Agents**, its name, **Instructions**, after what's there:

  > You help the people of one home. What they've written down, saved or asked to have remembered is in their library, so look there first when a question is about them, their home or their things.

- **A voice:** `provide voice localai:api`, or another server that speaks OpenAI's API, with the models `transcribe` and `speak`. Then you can dictate, have an answer read aloud, or hold a whole conversation, and none of it leaves the cluster. It listens for English until you choose another language in Hermes's settings. That page also asks for an OpenAI key and says that voice input fails without one: leave the key out, this server needs none. Your browser gives a page its microphone only if it trusts the env's certificate. For another voice, set `model` and `voice` under `config.tts.openai`, as that server lists them (`GET /v1/audio/voices`). If Hermes takes its own voice from your speakers for yours and stops, `config.voice.barge_in_threshold_multiplier: 8` makes it listen for a louder one (3 if you leave it out), so you have to speak up to interrupt it. `config.voice.barge_in: false` lets it always finish, and a headset spares you the choice.
- **Pictures:** `provide studio localai:api`, or another server that speaks OpenAI's API, with the model `picture`. Ask Hermes to draw something, and it shows in the chat. The server may answer with a link to its own address, so this need also lets Hermes's web tools open private addresses. The pod still reaches only what its grants allow.
- **A machine of its own:** `provide workshop <address>/32 <port>/TCP`, [below](#a-machine-of-its-own).
- **The internet:** `internet`, for web search, chat platforms and plugins. Without it Hermes still chats.
- **A login:** the web app doesn't start without one, so until then the pod runs but isn't Ready. Seal a Secret named `hermes-credentials` into the app's namespace, with `HERMES_DASHBOARD_BASIC_AUTH_USERNAME`, `HERMES_DASHBOARD_BASIC_AUTH_PASSWORD` and `HERMES_DASHBOARD_BASIC_AUTH_SECRET` (a long random string that signs the session cookie). It can also hold a chat platform's token.

  Keep each credential in one place. A key typed into Hermes is saved in its volume's `.env`, which silently beats the sealed one.
- **A time zone:** `env: {TZ: <Area/City>}`. Without it, "remind me at 9" means 9 UTC.
- **The pods' range,** where it isn't k3s's own `10.42.0.0/16`: `webapp: {trustedProxies: [<range>]}`. Hermes marks its sign-in cookies as secure only behind a proxy it trusts.

```yaml
apps:
  hermes:
    version: v0.8.0
    grants:
      - provide model llama-cpp:api
      - internet
    values:
      env: {TZ: Europe/Paris}
      config:
        model:
          default: <model id>
        providers:
          model:
            models:
              <model id>: {supports_vision: true}
```

A model server that answers one request at a time serves a chat better with `config.delegation.max_concurrent_children: 1`. Otherwise Hermes starts up to ten helpers at once, and the chat waits behind them.

## Behind a queue

Hermes also works when nobody is waiting: it reviews the conversation every ten turns, runs its schedules, and hands jobs to helpers. On a model server with one slot, whoever is chatting waits behind that. With [Switchboard](../switchboard/) in front of the model, give Hermes both of its lanes, and this work moves to the one that gives way:

```yaml
    grants:
      - provide model switchboard:chat
      - provide background switchboard:background
      - internet
```

That work always asks for the model in `config.model.default`, whatever you pick in Hermes later.

## Two copies

`app: hermes` makes an entry a copy of this folder. Its name starts with `hermes-`, and it gets that name as its web address and namespace.

```yaml
apps:
  hermes-chat:
    app: hermes
    version: v0.8.0
    # grants and values as above
  hermes-factory:
    app: hermes
    version: v0.8.0
    resources: {cpu: "2", memory: 7Gi}
    grants:
      - provide model llama-cpp:api
      - internet
    values:
      env: {TZ: Europe/Paris, FACTORY_REPOSITORY: <owner>/<repo>}      # this line makes it a code factory
      resources:
        requests: {cpu: "1", memory: 6Gi}
        limits: {memory: 6Gi}
```

Behind [Switchboard](../switchboard/), a factory's one line is `provide model switchboard:background`: nobody waits for it, so all of it gives way.

An env's `values` replace a list whole. Setting `extraVolumes`, `extraVolumeMounts`, `extraEnv` or `extraResources` drops the entries here, and Hermes won't start without them.

## A machine of its own

In its pod Hermes has no root and no Docker, and what it starts ends with the pod. Give it a machine, and its terminal, files, browser and [Agent Screen](https://hermes-agent.nousresearch.com/docs/user-guide/features/bot-screen) are there instead. It may do anything on it, and what it builds stays up. Hermes itself, with its conversations and logins, stays in the pod. Its page shows files from the machine, so what Hermes draws is copied there too, into `/work/.pictures`.

[`workshop`](src/src/workshop/workshop) makes such machines: virtual ones, on a spare computer with Ubuntu 26.04. They reach the internet, and nothing on your LAN, on that computer or on each other. Every night each keeps a copy of itself for a week, so `workshop back <name> <day>` undoes a bad one. Those copies are on the same disk, so have [one elsewhere](#a-copy-elsewhere) too.

1. **A key:** `ssh-keygen -t ed25519 -N '' -C hermes -f hermes`. Seal the file `hermes` as `key` in a Secret named `hermes-workshop`, in the app's namespace.
2. **The machine,** on the spare computer: a fresh Ubuntu 26.04 will do, with an address that stays the same.

   ```bash
   sudo apt-get install -y git
   git clone https://github.com/<owner>/jarvis-apps && cd jarvis-apps/hermes/src/src/workshop
   sudo ./workshop setup
   sudo ./workshop make chat --key hermes.pub
   sudo ./workshop check chat
   ```

3. **The way there,** in the env. The address is the spare computer's, inside the env's `lan_cidrs`, and the port is the one `workshop list` shows:

   ```yaml
       grants:
         - provide workshop <address>/32 2201/TCP
   ```

Hermes learns at its next start how to keep something running there for others to open. Take the grant out, and it works in its pod again; the machine stays as it is.

**What you can set:** the machine's size when you make it (`--cpus`, `--memory`, `--disk`), and in the env anything under `config:`, which wins over what the machine brings. `browser: {headed: false}` keeps its browser off the Agent Screen, for example, and `terminal: {cwd: /work/<folder>}` starts it somewhere else.

### A copy elsewhere

For the day that disk dies. On the spare computer, write into `/etc/workshop-offsite` where the copies go, as [restic](https://restic.net) calls it, and a password for them. Only root may read that file, and the password has to be somewhere else too, since nobody can read the copies without it:

```bash
RESTIC_REPOSITORY=rest:http://<login>:<password>@<another computer>:8000/
RESTIC_PASSWORD=<a long one>
# These are optional, and this is what you get without them:
# WHEN is a time as systemd writes it, so "Sun 03:00" (without the quotes) is once a week.
WHEN=04:45
KEEP_DAILY=7
KEEP_WEEKLY=4
```

`sudo ./workshop offsite` then copies everything in every machine's `/work`, and from then on it happens by itself. Run it again after a change to that file. That computer is outside the cluster, so these settings are there and not in an env. `sudo ./workshop restore chat` brings the newest copy back.

### A new spare computer

Hermes keeps its key, so get the public half back from the pod, and do step 2 again with it.

```bash
kubectl -n app-hermes exec deploy/hermes -c hermes-agent -- ssh-keygen -y -f /etc/hermes-workshop/key > hermes.pub
```

With a copy elsewhere, `/etc/workshop-offsite` as it was and `sudo ./workshop restore chat` make it the machine that Hermes knows, projects and all. Without one Hermes refuses it, since it isn't the one it knows at that address. This makes it forget that one:

```bash
kubectl -n app-hermes exec deploy/hermes -c hermes-agent -- ssh-keygen -R '[<address>]:2201'
```

### More than one Hermes

A second copy gets a second machine. Not a code factory yet, whose cards get their folders in the pod.

## A code factory

A copy can turn cards into pull requests, on Hermes's own [task board](https://hermes-agent.nousresearch.com/docs/user-guide/features/kanban). The **builder** takes a card, writes the change in its own worktree and opens a pull request. The **reviewer** checks it against the card, then approves it or sends it back. A person merges. A third role, the **planner**, writes the cards for [anything larger than one](#from-an-idea-to-a-project). All three ship with a short tool list (deferred tools are described only when asked); an env's own `tools:` setting wins. They're in [src/src/roles/](src/src/roles/), with two Git hooks: nothing is committed in the clone that cards share, and the reviewer can't push.

**First, on GitHub:**

- **An account of its own,** a collaborator only on the repositories it builds.
- **A classic token** for that account, with the scopes `repo` and `read:org`. Leave out `workflow`, so it can't edit the CI that judges it.
- **A ruleset on `main`** that requires the CI check and one approval. It has to be a ruleset: Hermes reads the required checks as this account, and GitHub shows a classic protection rule to admins only. Hermes won't finish a card when it sees no required check.

**Then in the env:** name the repository, as [above](#two-copies), and seal the token as `token` in a Secret named `hermes-factory`, in the app's namespace. Before every start Hermes then sets itself up: GitHub's tool and login, a clone of the repository, the three roles of this version, and a board. What it did is in the log of the start-up step: `kubectl -n app-hermes-factory logs deploy/hermes -c setup`.

**Then on its pages:** the three roles start on the env's model. [Give two of them a better one](#from-an-idea-to-a-project). To see the board, switch it on in each browser: **Hermes Market**, **Installed**, **Kanban**.

**What you set on a page stays,** also when a new version brings new roles. Only a role's **Instructions** come fresh each time: change those in `src/src/roles/`. One card runs at a time; `config.kanban.max_in_progress` in the env's entry allows more, if the model can serve them.

**A card** says what to change and what done looks like:

```bash
hermes kanban create "<title>" --body "<what, and what done looks like>" \
  --assignee builder --workspace worktree --completion-contract <owner>/<repo>
```

The last option makes Hermes itself wait for CI: the card can't finish until every required check has passed on the pull request's newest commit. On the board, a card also has what its agent did, since the chats of cards don't show in the list of chats. The board's own form for a new card can't set that option. Its chat can, with a skill that knows how: [say what you'd like changed](#from-an-idea-to-a-project).

**The roles look at the pages they work on,** if the repository says how (jarvis-apps has `ci/look`) and the model reads images. Say so in this copy's entry, under `local`, the name the roles call it by: `config: {providers: {model: {models: {local: {supports_vision: true}}}}}`.

**Keep cards small,** and read what comes out. Where both roles run on the same model, the reviewer misses what the builder misses. On a 35B, one clear change in one or two files came out right; a feature across an app's server, page and tests came out wrong, with every check green and the reviewer's approval on it.

### From an idea to a project

The planner turns an idea into a plan, and the plan into cards small enough for the builder. It works in slices, each something you can use, and the first is the thinnest version that runs from end to end. All cards of a slice land on one pull request, so what you try and merge is a slice, not a card. Only then does it write the next slice's cards, with what the last one taught it.

**Give the planner the strongest model you have,** and the reviewer one from another maker than the builder's. They think, the builder does the bulk of the work, and it can be the small one. Sign in to the provider on Hermes's page, and pick the model on each agent's own page, under **Agents**.

**To start one,** open a new chat with **Hermes** and say what you'd like to have, or what you'd like changed in something that's there. It talks that over with you, shows you what it will put on the board, and does so once you say yes. One small change becomes a card for the builder, and anything larger goes to the planner. To have it built by another model than the builder's, say that too: "Use grok-4.6 to build it." That model then reviews those cards as well. Without the chat, a card does it too:

```bash
hermes kanban create "Plan: <name>" --body "<the idea>" --assignee planner --workspace worktree
```

**It waits for you twice:** its card blocks with the plan before anything is built, and the next slice's card waits until you've merged the one before. Unblock either on the board, with a comment about what you want changed.

**A card that stays in Ready with "respawn guarded: active_pr"** under Activity has a comment with a pull request's address in it. Hermes takes that for finished work and waits a day. This starts it now:

```bash
hermes kanban assign <card> none && hermes kanban assign <card> planner
```

**When a card goes wrong for the third time,** the reviewer blocks it. Give that one card to a stronger model:

```bash
hermes kanban comment <card> "<what to fix>"
hermes kanban set-model <card> <model> --provider <provider>
hermes kanban assign <card> builder
hermes kanban promote <card>
```

## Storage

- **`hermes`** (`/opt/data`, backed up): conversations, memory, skills, logins and Hermes's own settings.
- **`work`** (`/work`, not backed up): caches, and clones that Git can bring back. Put work you can't lose under `/opt/data/workspace`, where the agent starts.

A backup copies files while Hermes writes, and a database caught that way can restore corrupt. So a sidecar puts a safe copy of the databases in `/opt/data/state-snapshots/` every hour and keeps three. Snapshots you make yourself (`hermes backup --quick`) stay until you delete them.

## Upgrading

1. Move the chart (`version` and `digest`) and the image together. The image is named four times in `app.yaml`, and `VERSION` there names this one. Read both changelogs, then bump `VERSION`.
2. If the new Hermes's own `docker/sandbox-desktop.Dockerfile` names another `cua-driver`, take its version and both sums over into `src/src/workshop/inside.sh`, and Playwright's newest version with them. `sudo ./workshop fresh <name>` then brings a [machine](#a-machine-of-its-own) up to date.
3. Once an env runs the new version, `hermes doctor` in the `hermes-agent` container confirms it, and lists the pinned settings.

Upgrade through Git, not `hermes update`: the image is read-only.

### Going back to an older version

If the newer Hermes changed its databases, the older one may not read them:

1. Put the old version back in the env, and scale `Deployment/hermes` to 0.
2. In `/opt/data`, **delete each database's `-wal` and `-shm` files first** (`state.db-wal`, `state.db-shm`). SQLite would replay them into the older copy and corrupt it.
3. Copy the `.db` files from a snapshot taken before the upgrade into `/opt/data`, then scale back to 1.
