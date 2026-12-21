#!/usr/bin/env bash
# Build Atlas inside node:22-alpine, run unit tests, and update atlas/deploy/bundle/.
# Works both from atlas/src/ on main and from atlas-src/ on the atlas/source working branch.
#
# Usage:
#   ./tools/pack-jarvis-app.sh [--rebuild-models] [target-bundle-dir]
#
# Tools & versions:
#   - Node 22 (docker image node:22-alpine) + pinned npm devDependencies in package-lock.json
#     (esbuild, gltfpack, three)
#   - Python 3.13 + pinned packages in models/requirements.txt (only needed for --rebuild-models)
set -euo pipefail

REBUILD_MODELS=0
if [ "${1:-}" = "--rebuild-models" ]; then
  REBUILD_MODELS=1
  shift
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PARENT_DIR="$(cd "$SRC_DIR/.." && pwd)"
if [ -d "$PARENT_DIR/deploy" ]; then
  DEFAULT_BUNDLE="$PARENT_DIR/deploy/bundle"
else
  DEFAULT_BUNDLE="$PARENT_DIR/atlas/deploy/bundle"
fi
BUNDLE_DIR="${1:-$DEFAULT_BUNDLE}"

trap 'rm -rf "$SRC_DIR/node_modules" "$SRC_DIR/dist"' EXIT

if [ "$REBUILD_MODELS" -eq 1 ]; then
  echo "Rebuilding 3D models from models/*.py in python:3.13-slim..."
  docker run --rm -e HOME=/tmp -u "$(id -u):$(id -g)" \
    -v "$SRC_DIR:/work" -w /work/models python:3.13-slim \
    sh -c 'python3 -m venv /tmp/venv && /tmp/venv/bin/pip install -q -r requirements.txt && /tmp/venv/bin/python build_minipc.py && (cd switch && /tmp/venv/bin/python build_switch.py) && (cd switch25 && /tmp/venv/bin/python build_switch25.py) && /tmp/venv/bin/python verify.py --install'
fi

HAS_GLBS=1
for d in "$SRC_DIR"/src/drop-ins/*/; do
  if [ ! -f "${d}model.glb" ]; then
    HAS_GLBS=0
    break
  fi
done

BUILD_FLAGS="--jarvis-app"
if [ "$HAS_GLBS" -eq 0 ]; then
  echo "Note: uncompressed src/drop-ins/*/model.glb not present; rebuilding app.tar.gz only (pass --rebuild-models to regenerate models.tar.gz from models/*.py)."
  BUILD_FLAGS="--jarvis-app --app-only"
fi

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
