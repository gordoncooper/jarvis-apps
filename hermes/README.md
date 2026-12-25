# hermes

[Hermes Agent](https://github.com/NousResearch/hermes-agent), an agent with a web app, memory, tools and a task board. It runs from the community chart [`jyje/hermes-agent-helm`](https://github.com/jyje/hermes-agent-helm), non-root and with a read-only root filesystem. It asks for no risky grant.

An env can run several copies side by side, each with its own web address, login, volumes and backups: say a chat bot, and a second Hermes that works through a board of coding tasks ([Two copies](#two-copies)).

## Who decides what

| Where | What belongs there | When it applies |
| --- | --- | --- |
| `app.yaml` here | The image, volumes and security settings; the model server's and the web app's address | Every start |
| The env's `values` | Size, time zone, which model is served, limits that suit the hardware | Every start |
| Hermes itself | Personality, memory, skills, plugins, chat platforms, schedules, the model you pick | Kept on its volume, which is backed up |

**Settings under `config:` are pinned.** At every start Hermes reads them over the settings on its volume, and it refuses to change them from the web app or the command line. So a value belongs under `config:` only if Git should win.

- `config.model` is the exception: it sets a new volume's first model, and after that the choice is yours inside Hermes.
- Take a key out of `config:` and Hermes falls back to what its volume got on the first start. `hermes config unset <key>` clears that too.

## What an env gives it

- **A model:** `provide model <app>:<port>`, any OpenAI-compatible server. Name the model it serves in `config.model.default`. If the model reads images, say so with `supports_vision` (below), or Hermes turns each picture into text first.
- **The internet:** `internet`, for web search, chat platforms and plugins. Without it Hermes still chats.
- **A login:** the web app doesn't start without one, so until then the pod runs but isn't Ready. Seal a Secret named `hermes-credentials` into the app's namespace, with `HERMES_DASHBOARD_BASIC_AUTH_USERNAME`, `HERMES_DASHBOARD_BASIC_AUTH_PASSWORD` and `HERMES_DASHBOARD_BASIC_AUTH_SECRET` (a long random string that signs the session cookie). It can also hold a chat platform's token.

  Keep each credential in one place. A key typed into Hermes is saved in its volume's `.env`, which silently beats the sealed one.
- **The Gateway as a trusted proxy:** `webapp.trustedProxies` with the pods' range, so sign-in cookies are marked secure. Only the Gateway can reach the web app's port.
- **A time zone:** `env: {TZ: <Area/City>}`. Without it, "remind me at 9" means 9 UTC.

```yaml
apps:
  hermes:
    version: v0.1.0
    grants:
      - provide model llama-cpp:api
      - internet
    values:
      env: {TZ: Europe/Paris}
      webapp:
        trustedProxies: [10.42.0.0/16]
      config:
        model:
          default: <model id>
        providers:
          model:
            models:
              <model id>: {supports_vision: true}
```

A model server that answers one request at a time serves a chat better with `config.delegation.max_concurrent_children: 1`. Otherwise Hermes starts up to ten helpers at once, and the chat waits behind them.

## Two copies

`app: hermes` makes an entry a copy of this folder. Its name starts with `hermes-`, and it gets that name as its web address and namespace.

```yaml
apps:
  hermes-chat:
    app: hermes
    version: v0.1.0
    # grants and values as above
  hermes-factory:
    app: hermes
    version: v0.1.0
    resources: {cpu: "9", memory: 13Gi}
    grants:
      - provide model llama-cpp:api
      - internet
    values:
      resources:
        requests: {cpu: "1", memory: 12Gi}
        limits: {cpu: "8", memory: 12Gi}
      config:
        terminal: {cwd: /work}
        kanban: {max_in_progress: 1}
        plugins: {auto_apply: false}
```

`kanban.max_in_progress` is how many tasks run at once. Set it for a copy that works a board: left out, Hermes sizes it from the node's memory, not the pod's.

An env's `values` replace a list whole. Setting `extraVolumes`, `extraVolumeMounts`, `extraEnv` or `extraResources` drops the entries here, and Hermes won't start without them.

## Storage

- **`hermes`** (`/opt/data`, backed up): conversations, memory, skills, logins and Hermes's own settings.
- **`work`** (`/work`, not backed up): caches, and clones that Git can bring back. Put work you can't lose under `/opt/data/workspace`, where the agent starts.

A backup copies files while Hermes writes, and a database caught that way can restore corrupt. So a sidecar puts a safe copy of the databases in `/opt/data/state-snapshots/` every hour and keeps three. Snapshots you make yourself (`hermes backup --quick`) stay until you delete them.

## Upgrading

1. Move the chart (`version` and `digest`) and the image together. The image is named three times in `app.yaml`. Read both changelogs, then bump `VERSION`.
2. Once an env runs the new version, `hermes doctor` in the `hermes-agent` container confirms it, and lists the pinned settings.

Upgrade through Git, not `hermes update`: the image is read-only.

### Going back to an older version

If the newer Hermes changed its databases, the older one may not read them:

1. Put the old version back in the env, and scale `Deployment/hermes` to 0.
2. In `/opt/data`, **delete each database's `-wal` and `-shm` files first** (`state.db-wal`, `state.db-shm`). SQLite would replay them into the older copy and corrupt it.
3. Copy the `.db` files from a snapshot taken before the upgrade into `/opt/data`, then scale back to 1.
