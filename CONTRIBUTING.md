# Contributing

Changes come as pull requests against `main`. The repository's owner reviews and merges every one.

Read [AGENTS.md](AGENTS.md) first: it has the rules for how an app is written. [README.md](README.md) says how one is put together. This page has the steps.

## Change an app

`<app>` is the app's folder. Do all of it in one checkout, from its root.

1. **Change only what the task needs,** in one app's folder. In an app with a `src/src/`, the code is there. Never edit `<app>/deploy/bundle/` or `<app>/deploy/kustomization.yaml` by hand: step 4 writes them.
2. **Add a test** in `<app>/src/test/` for new behaviour. It has to fail without your change. Name it `<something>.test.ts` or `<something>.test.mjs`, or `test_<something>.py` directly in that folder. By any other name it may never run, and the checks still pass.
3. **Raise the version,** once per pull request: the last number for a fix, the middle one for something new. Write it in `<app>/VERSION`, and in the example entry in `<app>/README.md` if there is one.
4. **Pack the code,** after your last change to it, if the app has a `src/src/`:

   ```bash
   ci/pack <app>
   ```

5. **Commit everything,** with what `ci/pack` wrote.
6. **Run the checks.** They can take a few minutes. The last line has to be "All of it passes.":

   ```bash
   git fetch origin
   ci/check --since origin/main
   ```

7. **Look at the page,** if your change shows on one. This makes pictures of before and after, on a desk and on a phone, and prints where they are:

   ```bash
   ci/look <app>
   ```

8. **Open the pull request.** Say which app, what's different for the person who uses it, what you ran, and what you didn't check.

If you change something after step 4, do steps 4 to 7 again.

CI runs step 6 too, and checks each `app.yaml`. To check that yourself, install the `jarvis` command as Jarvis's [Quickstart](https://github.com/gordoncooper/jarvis/blob/main/docs/quickstart.md#2-install-the-tools) says, at the release that `.github/workflows/ci.yml` names, and run `jarvis app check <app>`.

## What never goes in

This repository is public. Nothing from a real home or cluster goes in: not in code, prompts, tests, commits or the text of a pull request.

- No person's or agent's name.
- No LAN address, machine name, user ID or secret.
- No fact about a person, a house or its hardware.

Say what an app needs, not what it was tried on. Make examples up. A name that an app has to know, it reads while it runs.

## The app file and the manifests

- **Ask for as little as the app can work with.** Each ask is something an env's owner has to allow.
- **Name each image by version and digest:** `image: <repo>:<version>@sha256:<digest>`. With a digest alone, Renovate follows `latest`.
- **Give each container probes,** in the app's manifests or its chart's values. Nothing here checks that for you.

## Run an app's pod without a cluster

This starts it in Docker from its own `deploy/`, under the limits it states. It needs Linux, and a checkout of Jarvis at `<core>`:

```bash
mise -C <core> exec -- <core>/.venv/bin/python "$PWD/ci/podrun.py" up "$PWD/<app>" /tmp/<app>
```

`--help` has the rest, for this and for each script in `ci/`.

## License

Contributions are licensed under the [Apache License 2.0](LICENSE), the license of this repository.
