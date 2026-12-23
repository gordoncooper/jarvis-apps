# Atlas source

Single source of truth for **Jarvis Atlas** (`../deploy/bundle/`). Everything needed to develop, test, rebuild the UI bundle, and regenerate the 3D hardware models lives here on `main` — there is no separate working branch.

## Layout

- `src/core/` — shared utilities (`util.js`), store & history state (`store.js`), camera orbit controller (`orbit.js`), glow post-processing (`glow.js`), and asset loader (`assets.js`).
- `src/data/` — Kubernetes snapshot analyzer (`analyze.js`), `cluster-read` HTTP + `/stats` adapter & history hydration (`source.js`), hardware model registry & zero-config shelf synthesizer (`lab.js`), incident grouping (`incidents.js`: each problem once, with its cause and what it takes down), and built-in sample cluster/telemetry (`sample-cluster.js`, `sample-lab.js`, `sim.js`).
- `src/drop-ins/` — drop-in loader (`dropin.js`), procedural cable & flow kit (`dropin-cables.js`), and model manifests (`minipc-1/`, `switch-8p/`, `switch-8x2g5/`). Uncompressed `model.glb` files are build outputs and are not committed here; meshopt-compressed `.glb` files ship in `../deploy/bundle/models.part.*`.
- `src/gfx/` — Three.js stage (`stage.js`), Hardware shelf (`hardware.js`), Floor/Network pods & GPU halos (`things.js`), directional curved arcs (`arcs.js`), labels (`labels.js`), and scenery (`scenery.js`).
- `src/world/` — top-level scene orchestration (`atlas.js`), Network graph & end-to-end `tracePath()` (`net.js`), Floor/Network layout (`layout.js`), and key constants (`key.js`).
- `src/shell/` — UI shell: every fact, control and key, and no markup (`shell.js`), in-place updates and sparklines (`dom.js`), timeline scrubber (`timeline.js`), the styles of the world's own labels (`scene.css`), and self-hosted WOFF2 fonts (`fonts/`).
- `src/themes/` — what the interface looks like: the list (`index.js`), what a theme must provide (`contract.js`), and one folder per theme (`default/`, `faceplate/`: its HTML frame, its pieces, its stylesheet and any fonts of its own).
- `models/` — Python scripts that generate every 3D model (`minipc-1`, `switch-8p`, `switch-8x2g5`) in code, with pinned dependencies in `models/requirements.txt`.
- `schema/` — `jarvis.lab/1` JSON Schema for optional physical lab overrides (`/lab.json`).
- `test/` — Node unit tests (`node --test test/*.test.mjs`).
- `tools/` — esbuild bundler (`build.mjs`) and Dockerized pack/split script (`pack-jarvis-app.sh`).

## Backend API contract (`/api/*`)

In a cluster, nginx reverse-proxies `/api/*` to `${need_cluster}` (Jarvis core's opt-in `cluster-read` feature) and serves an optional `/lab.json` from the `atlas-lab` Secret (`404` when absent):

- `GET /api/cluster` — `{fetchedAt, ttlSeconds, items}`: raw Kubernetes topology list (never includes Secrets).
- `GET /api/stats` — `{fetchedAt, intervalSeconds, nodes, pods}`: raw cumulative kubelet `/stats/summary` counters per node and pod plus `ResourceSlice` GPU inventory. All rates (CPU %, memory %, disk %, RX/TX Gb/s, switch port estimates) are computed client-side in `src/data/source.js`.
- `GET /api/stats/history` — `{intervalSeconds, samples}`: rolling 5-minute in-memory ring of recent `/stats` samples (oldest first). If a cluster runs an older `cluster-read` returning `404`, Atlas silently falls back to a `sessionStorage` rolling cache.
- `GET /lab.json` (optional) — `jarvis.lab/1` JSON physical layout override. When `404`, `synthesizeLab()` in `src/data/lab.js` builds a logical Hardware shelf from cluster `Node`s and GPUs.

## Tools and versions

- **UI bundle & tests:** Node 22 (`node:22-alpine`) + exact npm `devDependencies` pinned in `package-lock.json` (`esbuild`, `gltfpack`, `three`).
- **3D model regeneration (optional):** Python 3.13 (`python:3.13-slim`) + exact Python packages pinned in `models/requirements.txt`.

## Develop & preview locally

Run unit tests and preview against built-in sample data:

```bash
# Unit tests (no network required)
docker run --rm -v "$PWD/atlas/src:/work:ro" -w /work node:22-alpine node --test test/*.test.mjs

# Sample-data dev server (open http://127.0.0.1:8000/?source=sample)
python3 -m http.server -d atlas/src/src 8000
```

To preview a packed bundle against a live cluster's read-only API without touching the cluster, unpack `atlas/deploy/bundle/app.part.*` and `models.part.*` into a scratch directory and run a small local reverse proxy that serves static files from that directory, forwards `/api/*` to `<your-atlas-url>/api/*`, and returns `404` for `/lab.json` (unless testing a custom layout).

## Rebuild & bundle splitting

From the repository root (or inside `atlas/src/`):

```bash
# Rebuild UI bundle and run unit tests (reuses existing atlas/deploy/bundle/models.part.*):
./atlas/src/tools/pack-jarvis-app.sh

# Regenerate 3D models from models/*.py first, then rebuild both app and models bundles:
./atlas/src/tools/pack-jarvis-app.sh --rebuild-models
```

**Important (`ConfigMap` split parts):** `pack-jarvis-app.sh` splits `app.tar.gz` into 170 KB parts (`app.part.0`, `app.part.1`, `app.part.2`, …) and `models.tar.gz` into 150 KB parts (`models.part.0`, `models.part.1`, `models.part.2`, …) so each generated ConfigMap stays comfortably below Kubernetes's 1 MiB object limit. If a change increases or decreases the number of `app.part.*` or `models.part.*` files, update `atlas/deploy/kustomization.yaml` (`configMapGenerator`) and `atlas/deploy/atlas.yaml` (the `prepare-web` `cat` command, `volumeMounts`, and `volumes`) to match.

## Adding a theme

A theme is the whole interface around the world: arrangement, HTML, buttons, fonts and colors. The world, its labels, the data and what every control does stay in the shell, so they are the same in every theme. People switch themes from the badge at the top left, and nowhere else.

1. Make `src/themes/<id>/` with an `index.js` (`id`, `name`, `frame`, `parts`, `insets`, `colors`) and a `theme.css` whose every rule starts with `.atlas-<id>`. Reuse what you want to keep: `{ ...base.parts, card: mine }`, or the dialogs from `default/frame.js`.
2. Add it to `THEMES` in `src/themes/index.js`, and its stylesheet to `src/shell/atlas.css`.
3. Run the unit tests. `test/themes.test.mjs` fails on any control or reading the theme leaves out, and on any rule that reaches outside it.

To move a section of the controls (`lenses`, `metric`, `machines`, …) out of the left panel, give the frame an element with `data-slot="<section>"`; what has no place of its own stays in the panel.

## Adding a new hardware model

Keep hardware models generic and adopter-friendly (`minipc-2`, `rack-1u-1`, `switch-16p`, etc. — no vendor trademarks or personal lab details):

1. Add a generator under `models/<id>/build.py` (following `models/minipc-1/` or `models/switch-8x2g5/`) and its manifest at `src/drop-ins/<id>/manifest.json`.
2. Register the model in `src/data/lab.js` (`LAB_MODELS`) and `schema/jarvis.lab.v1.schema.json`.
3. Add a unit test in `test/lab.test.mjs`.
4. Run `./atlas/src/tools/pack-jarvis-app.sh --rebuild-models` (and update `atlas/deploy/` if `models.part.*` count changed).

## Conventions & pre-PR checklist

- **Universally adoptable:** never commit real LAN IPs (use RFC 5737 `192.0.2.0/24` in tests; `sample-cluster.js` uses made-up `192.168.50.x` only for `isPrivate()` demo behavior), personal hostnames/domains (`home.lan` / `lab.home.arpa` only), GPU/hardware specifics from a private lab, or secrets.
- **Terminology:** use `"LAN"` for local networks, `"elevation"` for the three camera layers (`Hardware` / `Floor` / `Network`), and `"LIVE CLUSTER"` / `"SAMPLE CLUSTER"` for the data-source indicator.
- **Versioning:** bump both `atlas/VERSION` and `atlas/src/package.json` (`ci/check-versions` fails if `atlas/v<VERSION>` is already tagged). Keep `atlas/deploy/bundle/` in sync whenever `atlas/src/src/` changes, and never commit uncompressed `src/drop-ins/*/model.glb`, `node_modules/`, or `dist/`.
- **Checks before pushing** (from repo root, with `<core>` a Jarvis checkout):
  ```bash
  docker run --rm -v "$PWD/atlas/src:/work:ro" -w /work node:22-alpine node --test test/*.test.mjs
  mise -C <core> exec -- <core>/.venv/bin/python -m jarvis.features.app_hosting.check --repo "$PWD" --exclude ci
  python3 ci/check-versions origin/main
  pytest ci
  ```
