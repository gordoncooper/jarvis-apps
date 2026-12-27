#!/usr/bin/env bash
# Build Atlas inside node:22-alpine, run unit tests, and update atlas/deploy/bundle/.
# Run from atlas/src/ (or anywhere inside the repo): ./atlas/src/tools/pack-jarvis-app.sh
#
# Usage:
#   ./tools/pack-jarvis-app.sh [--rebuild-models] [target-bundle-dir]
#   ./tools/pack-jarvis-app.sh --check    write nothing; fail where the shipped UI isn't what src/ builds
#                                         (ci/pack --check runs this; the 3D models aren't compared)
#                                         It builds with this machine's Node and npm, not in Docker.
#
# Tools & versions:
#   - Node 22 (docker image node:22-alpine) + pinned npm devDependencies in package-lock.json
#     (esbuild, gltfpack, three)
#   - Python 3.13 + pinned packages in models/requirements.txt (only needed for --rebuild-models)
set -euo pipefail

REBUILD_MODELS=0
CHECK=0
case "${1:-}" in
  --rebuild-models) REBUILD_MODELS=1; shift ;;
  --check) CHECK=1; shift ;;
esac

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PARENT_DIR="$(cd "$SRC_DIR/.." && pwd)"
if [ -d "$PARENT_DIR/deploy" ]; then
  DEFAULT_BUNDLE="$PARENT_DIR/deploy/bundle"
else
  DEFAULT_BUNDLE="$PARENT_DIR/atlas/deploy/bundle"
fi
BUNDLE_DIR="${1:-$DEFAULT_BUNDLE}"

WORK="$(mktemp -d)"
trap 'rm -rf "$SRC_DIR/node_modules" "$SRC_DIR/dist" "$WORK"' EXIT

if [ "$REBUILD_MODELS" -eq 1 ]; then
  echo "Rebuilding 3D models from models/*.py in python:3.13-slim..."
  docker run --rm -e HOME=/tmp -u "$(id -u):$(id -g)" \
    -v "$SRC_DIR:/work" -w /work/models python:3.13-slim \
    sh -c 'python3 -m venv /tmp/venv && /tmp/venv/bin/pip install -q -r requirements.txt && for s in */build.py; do echo "  building $s"; /tmp/venv/bin/python "$s"; done && /tmp/venv/bin/python verify.py --install'
fi

HAS_GLBS=1
for d in "$SRC_DIR"/src/drop-ins/*/; do
  if [ ! -f "${d}model.glb" ]; then
    HAS_GLBS=0
    break
  fi
done

BUILD_FLAGS="--jarvis-app"
if [ "$CHECK" -eq 1 ]; then
  BUILD_FLAGS="--jarvis-app --app-only"
elif [ "$HAS_GLBS" -eq 0 ]; then
  echo "Note: uncompressed src/drop-ins/*/model.glb not present; rebuilding app.tar.gz only (pass --rebuild-models to regenerate models.tar.gz from models/*.py)."
  BUILD_FLAGS="--jarvis-app --app-only"
fi

if [ "$CHECK" -eq 1 ]; then
  # No Docker: the repository's checks run where there is none. A check only builds; the tests run on their own.
  { command -v node && command -v npm; } >/dev/null || { echo "pack-jarvis-app.sh --check needs node and npm, and found none" >&2; exit 1; }
  # Not --silent, which would hide why an install failed.
  (cd "$SRC_DIR" && npm ci --loglevel=error --no-audit --no-fund >/dev/null && node tools/build.mjs $BUILD_FLAGS)
  # By what's in the files: an archive's own bytes hold the time of each build.
  mkdir "$WORK/shipped" "$WORK/built"
  cat "$BUNDLE_DIR"/app.part.* | tar -xz -C "$WORK/shipped"
  tar -xzf "$SRC_DIR/dist/jarvis-app/app.tar.gz" -C "$WORK/built"
  (cd "$WORK" && diff -rq shipped built) || { echo "deploy/bundle/app.part.* isn't what src/ builds: run src/tools/pack-jarvis-app.sh and commit what it writes" >&2; exit 1; }
else
  echo "Building & testing Atlas in node:22-alpine..."
  docker run --rm -e HOME=/tmp -u "$(id -u):$(id -g)" \
    -v "$SRC_DIR:/work" -w /work node:22-alpine \
    sh -c "npm ci --silent && npm test && node tools/build.mjs $BUILD_FLAGS"

  mkdir -p "$BUNDLE_DIR"
  rm -f "$BUNDLE_DIR"/app.part.*
  split -b 170k -d -a 1 "$SRC_DIR/dist/jarvis-app/app.tar.gz" "$BUNDLE_DIR/app.part."

  if [ -f "$SRC_DIR/dist/jarvis-app/models.tar.gz" ]; then
    rm -f "$BUNDLE_DIR"/models.part.*
    split -b 150k -d -a 1 "$SRC_DIR/dist/jarvis-app/models.tar.gz" "$BUNDLE_DIR/models.part."
  fi

  echo "Updated $BUNDLE_DIR:"
  ls -lh "$BUNDLE_DIR"
fi

# A part the Deployment does not load leaves half an archive, and Atlas does not start.
DEPLOY="$(cd "$BUNDLE_DIR/.." && pwd)"
if [ -f "$DEPLOY/kustomization.yaml" ]; then
  bad=0
  for f in "$BUNDLE_DIR"/*.part.*; do
    n="${f##*.}"
    case "$f" in */app.part.*) dir="app-$n" map="atlas-app-$n" ;; *) dir="mod-$n" map="atlas-models-$n" ;; esac
    grep -q "part=bundle/$(basename "$f")\$" "$DEPLOY/kustomization.yaml" && grep -q "name: $map\$" "$DEPLOY/kustomization.yaml" \
      || { echo "kustomization.yaml: no $map for $(basename "$f")" >&2; bad=1; }
    grep -q "/bundles/$dir/part" "$DEPLOY/atlas.yaml" && grep -q "mountPath: /bundles/$dir\$" "$DEPLOY/atlas.yaml" && grep -q "name: $map\$" "$DEPLOY/atlas.yaml" \
      || { echo "atlas.yaml: $map needs its place in the cat command, volumeMounts and volumes" >&2; bad=1; }
  done
  for f in $(sed -n 's/.*part=bundle\///p' "$DEPLOY/kustomization.yaml"); do
    [ -f "$BUNDLE_DIR/$f" ] || { echo "kustomization.yaml and atlas.yaml: $f is gone, take it out" >&2; bad=1; }
  done
  exit "$bad"
fi
