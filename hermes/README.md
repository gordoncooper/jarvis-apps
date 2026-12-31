# hermes

[Hermes Agent](https://github.com/NousResearch/hermes-agent), an agent with a web app, memory, tools and a task board. It runs from the community chart [`jyje/hermes-agent-helm`](https://github.com/jyje/hermes-agent-helm), non-root and with a read-only root filesystem. It asks for no risky grant.

An env can run several copies side by side, each with its own web address, login, volumes and backups: say a chat bot, and a second Hermes that works as a [code factory](#a-code-factory).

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
- **Your own library:** `provide knowledge recall:apps`, or another server that speaks the Model Context Protocol. Hermes then searches and reads what stands on [Recall](../recall/)'s shelves My apps and The house, and can't change it. Whoever can chat with this Hermes can ask it about them, so what only you should see stays on Mine. When the library is away, Hermes works on without it and finds it again by itself.

  Tell Hermes once what the library is for, or its model leaves the library out about four times in ten. That belongs in its soul, on its page under **Agents**, its name, **Instructions**, after what's there:

  > You help the people of one home. What they've written down, saved or asked to have remembered is in their library, so look there first when a question is about them, their home or their things.

- **A voice:** `provide voice localai:api`, for [LocalAI](../localai/)'s models `transcribe` and `speak`. Then you can dictate, have an answer read aloud, or hold a whole conversation, and none of it leaves the cluster. It listens for English until you choose another language in Hermes's settings. Your browser gives a page its microphone only if it trusts the env's certificate. To change the voice, set `config.tts.openai.voice` to another of [Kokoro's](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md), such as `bf_emma`.
- **Pictures:** `provide studio localai:api`, for LocalAI's model `picture`. Ask Hermes to draw something, and it shows in the chat. LocalAI answers with a link to its own address, so this need also lets Hermes's web tools open private addresses. The pod still reaches only what its grants allow.
- **A machine of its own:** `provide workshop <address>/32 <port>/TCP`, [below](#a-machine-of-its-own).
- **The internet:** `internet`, for web search, chat platforms and plugins. Without it Hermes still chats.
- **A login:** the web app doesn't start without one, so until then the pod runs but isn't Ready. Seal a Secret named `hermes-credentials` into the app's namespace, with `HERMES_DASHBOARD_BASIC_AUTH_USERNAME`, `HERMES_DASHBOARD_BASIC_AUTH_PASSWORD` and `HERMES_DASHBOARD_BASIC_AUTH_SECRET` (a long random string that signs the session cookie). It can also hold a chat platform's token.

  Keep each credential in one place. A key typed into Hermes is saved in its volume's `.env`, which silently beats the sealed one.
- **The Gateway as a trusted proxy:** `webapp.trustedProxies` with the pods' range, so sign-in cookies are marked secure. Only the Gateway can reach the web app's port.
- **A time zone:** `env: {TZ: <Area/City>}`. Without it, "remind me at 9" means 9 UTC.

```yaml
apps:
  hermes:
    version: v0.6.0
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
    version: v0.6.0
    # grants and values as above
  hermes-factory:
    app: hermes
    version: v0.6.0
    resources: {cpu: "2", memory: 7Gi}
    grants:
      - provide model llama-cpp:api
      - internet
    values:
      resources:
        requests: {cpu: "1", memory: 6Gi}
        limits: {memory: 6Gi}
      config:
        terminal: {cwd: /work}
        kanban: {max_in_progress: 1, auto_decompose: false}
        plugins: {auto_apply: false}
```

Behind [Switchboard](../switchboard/), a factory's one line is `provide model switchboard:background`: nobody waits for it, so all of it gives way. Add `agent: {local_stream_stale_timeout: 14400}` to its `config`. That lane is silent until an answer is whole, and Hermes gives up on a model that says nothing for 900 seconds.

`kanban.max_in_progress` is how many tasks run at once. Set it for a copy that works a board: left out, Hermes sizes it from the node's memory, not the pod's. `auto_decompose` is Hermes's own splitter, for whatever lands in the board's Triage column. It never sees the code, so leave the splitting to the planner.

An env's `values` replace a list whole. Setting `extraVolumes`, `extraVolumeMounts`, `extraEnv` or `extraResources` drops the entries here, and Hermes won't start without them.

## A machine of its own

In its pod Hermes has no root and no Docker, and what it starts ends with the pod. Give it a machine, and its terminal, files, browser and [Agent Screen](https://hermes-agent.nousresearch.com/docs/user-guide/features/bot-screen) are there instead. It may do anything on it, and what it builds stays up. Hermes itself, with its conversations and logins, stays in the pod.

[`workshop/workshop`](workshop/workshop) makes such machines: virtual ones, on a spare computer with Ubuntu 26.04. They reach the internet, and nothing on your LAN, on that computer or on each other. Every night each keeps a copy of itself for a week, so `workshop back <name> <day>` undoes a bad one. Those copies are on the same disk, so push what you can't lose to Git.

1. **A key:** `ssh-keygen -t ed25519 -N '' -C hermes -f hermes`. Seal the file `hermes` as `key` in a Secret named `hermes-workshop`, in the app's namespace.
2. **The machine,** on the spare computer:

   ```bash
   git clone https://github.com/<owner>/jarvis-apps && cd jarvis-apps/hermes/workshop
   sudo ./workshop setup
   sudo ./workshop make chat --key hermes.pub
   sudo ./workshop check chat
   ```

3. **The way there,** in the env. The address is the spare computer's, inside the env's `lan_cidrs`:

   ```yaml
       grants:
         - provide workshop <address>/32 2201/TCP
       values:
         config:
           terminal: {backend: ssh, ssh_host: <address>, ssh_port: 2201, cwd: /work}
   ```

4. **What Hermes should know of it** is a skill. Once, in the `hermes-agent` container: `hermes skills install https://raw.githubusercontent.com/<owner>/jarvis-apps/main/hermes/workshop/SKILL.md`.

A second copy gets a second machine: `workshop list` says on which port. Not a code factory yet, whose cards get their folders in the pod.

## A code factory

A copy can turn cards into pull requests, on Hermes's own [task board](https://hermes-agent.nousresearch.com/docs/user-guide/features/kanban). The **builder** takes a card, writes the change in its own worktree and opens a pull request. The **reviewer** checks it against the card, then approves it or sends it back. A person merges. A third role, the **planner**, writes the cards for [anything larger than one](#from-an-idea-to-a-project). All three ship with a short tool list (deferred tools are described only when asked); an env's own `tools:` setting wins. They're in [roles/](roles/), with two Git hooks: nothing is committed in the clone that cards share, and the reviewer can't push.

**First, on GitHub:**

- **An account of its own,** a collaborator only on the repositories it builds.
- **A classic token** for that account, with the scopes `repo` and `read:org`. Leave out `workflow`, so it can't edit the CI that judges it.
- **A ruleset on `main`** that requires the CI check and one approval. It has to be a ruleset: Hermes reads the required checks as this account, and GitHub shows a classic protection rule to admins only. Hermes won't finish a card when it sees no required check.

**Then once, in the `hermes-agent` container:**

```bash
hermes pm install gh
# Hermes finds a new tool at its next start. Its CI check needs this one now.
mkdir -p /opt/data/.local/bin && ln -sf /opt/data/tools/gh-*/bin/gh /opt/data/.local/bin/gh
export GH_CONFIG_DIR=/opt/data/gh PATH="$PATH:/opt/data/.local/bin"
gh auth login --with-token        # paste the token, Enter, Ctrl-D

cd /work
git clone https://github.com/<owner>/jarvis-apps roles
gh repo clone <owner>/<repo> -- --no-checkout      # no files: each card gets a folder of its own
git -C <repo> config core.hooksPath /work/roles/hermes/roles/git-hooks
git -C <repo> config credential.https://github.com.helper '!gh auth git-credential'
git -C <repo> config user.name "<name>"
git -C <repo> config user.email "<email>"

for role in planner builder reviewer; do
  hermes profile install roles/hermes/roles/$role -y
  echo GH_CONFIG_DIR=/opt/data/gh >> /opt/data/profiles/$role/.env
done

hermes kanban boards create <board> --default-workdir /work/<repo> --switch
```

**A card** says what to change and what done looks like:

```bash
hermes kanban create "<title>" --body "<what, and what done looks like>" \
  --assignee builder --workspace worktree --completion-contract <owner>/<repo>
```

The last option makes Hermes itself wait for CI: the card can't finish until every required check has passed on the pull request's newest commit. The web app shows the board once you switch it on, in each browser: **Hermes Market**, **Installed**, **Kanban**. A card there also has what its agent did, since the chats of cards don't show in the list of chats. The board's own form for a new card can't set that option. Its chat can, with a skill that knows how: [say what you'd like changed](#from-an-idea-to-a-project).

**The roles look at the pages they work on,** if the repository says how (jarvis-apps has `ci/look`) and the model reads images. Say so in this copy's entry, under `local`, the name the roles call it by: `config: {providers: {model: {models: {local: {supports_vision: true}}}}}`.

**Keep cards small,** and read what comes out. Where both roles run on the same model, the reviewer misses what the builder misses. On a 35B, one clear change in one or two files came out right; a feature across an app's server, page and tests came out wrong, with every check green and the reviewer's approval on it.

To change a role, change it in `roles/`. Then, in the container, `git -C /work/roles pull` and, from `/work`, `hermes profile update <role> --force-config -y`. Without `--force-config` the role keeps its old settings. With it, a model you gave the role yourself is gone, so give it again.

### From an idea to a project

The planner turns an idea into a plan, and the plan into cards small enough for the builder. It works in slices, each something you can use, and the first is the thinnest version that runs from end to end. All cards of a slice land on one pull request, so what you try and merge is a slice, not a card. Only then does it write the next slice's cards, with what the last one taught it.

**Give the planner the strongest model you have,** and the reviewer one from another maker than the builder's. They think, the builder does the bulk of the work, and it can be the small one. With another provider signed in on this copy's page, in the container:

```bash
hermes -p planner config set model.provider <provider>
hermes -p planner config set model.default <model>
```

**To start one,** talk to this copy's chat, with a skill for it. Once, in the container: `hermes tools enable kanban` and `hermes skills install https://raw.githubusercontent.com/<owner>/jarvis-apps/main/hermes/roles/start-project/SKILL.md`. Then start a new chat and say what you'd like to have, or what you'd like changed in something that's there. It talks that over with you first. One small change becomes a card for the builder, and anything larger goes to the planner. To have it built by another model than the builder's, say that too: "Use grok-4.6 to build it." That model then reviews those cards as well. Without the chat, a card does it too:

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

1. Move the chart (`version` and `digest`) and the image together. The image is named three times in `app.yaml`. Read both changelogs, then bump `VERSION`.
2. Once an env runs the new version, `hermes doctor` in the `hermes-agent` container confirms it, and lists the pinned settings.

Upgrade through Git, not `hermes update`: the image is read-only.

### Going back to an older version

If the newer Hermes changed its databases, the older one may not read them:

1. Put the old version back in the env, and scale `Deployment/hermes` to 0.
2. In `/opt/data`, **delete each database's `-wal` and `-shm` files first** (`state.db-wal`, `state.db-shm`). SQLite would replay them into the older copy and corrupt it.
3. Copy the `.db` files from a snapshot taken before the upgrade into `/opt/data`, then scale back to 1.
