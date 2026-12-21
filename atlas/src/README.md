# Atlas source

Auditable source for the prebuilt bundles in `../deploy/bundle/` (`app.part.*` and `models.part.*`).
Additional browser/smoke tooling and pre-generated uncompressed `.glb` caches live on the `atlas/source` working branch; this folder holds everything needed to audit or rebuild the app from `main` alone.

## Layout

- `src/` — Atlas UI, 3D scene, client-side `/stats` adapter, self-hosted WOFF2 fonts, and drop-in manifests.
- `models/` — Python scripts that generate all 3D models (`minipc-1`, `switch-8p`, `switch-8x2g5`) in code, with pinned packages in `models/requirements.txt`.
- `schema/` — `jarvis.lab/1` JSON Schema for optional physical layouts.
- `test/` — Node unit tests (`node --test test/*.test.mjs`).
- `tools/build.mjs`, `tools/pack-jarvis-app.sh` — bundler and bundle splitter.

## Tools and versions

- **UI bundle:** Node 22 (`node:22-alpine`) + exact npm `devDependencies` pinned in `package-lock.json` (`esbuild`, `gltfpack`, `three`).
- **3D model regeneration (optional):** Python 3.13 (`python:3.13-slim`) + exact Python packages pinned in `models/requirements.txt`.

## Rebuild

From `atlas/src/`:

```bash
# Rebuild UI bundle and run unit tests (reuses existing deploy/bundle/models.part.*):
./tools/pack-jarvis-app.sh

# Regenerate 3D models from models/*.py first, then rebuild both app and models bundles:
./tools/pack-jarvis-app.sh --rebuild-models
```
