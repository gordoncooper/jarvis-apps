# Changing Atlas

Commands are from the repository's root, paths from `atlas/src/`.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/data/` | What Atlas works out from the cluster's objects and readings, with no browser |
| `src/world/`, `src/gfx/` | The 3D world: what stands where, and how it's drawn |
| `src/core/` | The store, the camera, the glow and what loads the models |
| `src/shell/` | Every fact, control and key around the world, and no markup |
| `src/themes/` | What the interface looks like: [a page of its own](../src/themes/README.md) |
| `src/drop-ins/` | Each hardware model's manifest, and what runs its lights and cables |
| `tools/models/` | What makes the 3D models: [a page of its own](models/README.md) |

## Hard rules

- **Atlas says only what a cluster's objects say.** The top of `src/data/analyze.js` has the rule. `test/read.test.mjs`, `test/says.test.mjs` and `test/partial.test.mjs` hold it.
- **A theme changes only the panels and the backdrop,** never the world, its data or what a person can do. `test/themes.test.mjs` holds what a test can see.
- **Nothing of anyone's own lab:** no real LAN address, hostname, domain, hardware or secret. Tests use `192.0.2.0/24`, `home.lan` and `lab.home.arpa`. The sample's `192.168.50.x` is made up, and private so that `isPrivate()` has something to find.
- **Words:** "LAN" for the local network, "elevation" for Hardware, Floor and Network, and "LIVE CLUSTER" or "SAMPLE CLUSTER" for where the data is from.

## See a change

```bash
(cd atlas/src && node --test test/*.test.mjs)      # needs no npm install
./atlas/src/tools/preview.sh                       # then open http://127.0.0.1:8000/?source=sample; edit, reload
```

**Take in a second snapshot.** No test runs the 3D side. After a change to `src/world/`, `src/gfx/` or the store, open `?source=sample&debug` and run this in the console: no error, and nothing moves. A live page does it every few minutes.

```js
__atlas.store.setCluster(structuredClone(__atlas.store.items), __atlas.store.source, { preserve: true })
```

**On a live cluster, without touching it:** unpack `atlas/deploy/bundle/app.part.*`, and `models.part.*` into its `drop-ins/`. Serve that folder with a local proxy that sends `/api/*` to `<your-atlas-url>/api/*` and answers `/lab.json` with 404.

## Ship a change

1. Set the version in `atlas/VERSION`, `atlas/src/package.json`, its lock file and the example in `atlas/README.md`.
2. Pack it, and commit what that writes in `atlas/deploy/bundle/`:

   ```bash
   ./atlas/src/tools/pack-jarvis-app.sh                       # tests and builds the page, in Docker
   ./atlas/src/tools/pack-jarvis-app.sh --rebuild-models      # makes the 3D models again first
   ```

3. **Each part is a ConfigMap,** at most 1 MiB, so the page ships in parts of 170 KB and the models in parts of 150 KB. With a part more or fewer, change `atlas/deploy/kustomization.yaml` (`configMapGenerator`) and `atlas/deploy/atlas.yaml` (`prepare-web`'s `cat`, its `volumeMounts`, and `volumes`). The script fails until they match: without every part, Atlas doesn't start.
4. `node atlas/src/tools/picture.mjs` takes `atlas/picture.webp` again, when the sample's Network view looks different. It needs Playwright.
