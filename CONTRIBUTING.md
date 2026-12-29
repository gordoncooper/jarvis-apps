# Contributing

Changes come as pull requests against `main`. The repository owner reviews and merges every one.

## Adding or changing an app

- One folder per app, named after it, holding `app.yaml` and, unless the app is a chart, `deploy/` ([README.md](README.md)). Jarvis's `docs/write-a-hosted-app.md` walks through it, and `core/feature/app-hosting/CONTRACT.md` holds the rules.
- Ask for nothing the app does not need. An env grants anything risky (root, host paths, LAN, extra hostnames) itself; this repository cannot.
- Pin images by version and digest (`image: <repo>:<version>@sha256:...`).
- Bump the app's `VERSION` in any PR that changes the app ([README.md](README.md#versions)).
- This repository is public, and nothing from a real home or cluster goes in, whether in code, prompts, tests, commits or pull request text: no person's or agent's name, LAN address, machine name, numeric user ID or secret, and no fact about a person, a house or its hardware. Say what an app needs, not what it was tried on. Make examples up, and let an app read names while it runs.

## Before you push

Run what CI runs. The first command does everything but the app-file check, for the apps you changed, and fetches the Bun and pytest it needs. The second is the app-file check, with the jarvis CLI installed at the release CI uses (the README's [Add an app](README.md#add-an-app)):

```bash
ci/check --since origin/main
jarvis app check $(ls -d */ | grep -vx ci/)
```

If your change shows on a page, look at it. This puts the parts you changed beside what they were, on a desk and on a phone, and prints where the pictures are and what else changed size (`--help` has the rest):

```bash
ci/look <app>
```

To see an app run before a cluster has it, start its pod in Docker from its own `deploy/`, held to the limits it states (Linux only; `--help` has the rest):

```bash
mise -C <core> exec -- <core>/.venv/bin/python "$PWD/ci/podrun.py" up "$PWD/<app>" /tmp/<app>
```

Then fill in the pull request description: which app, what changed, and what it asks for.

## License

Contributions are licensed under the [Apache License 2.0](LICENSE), the license of this repository.
