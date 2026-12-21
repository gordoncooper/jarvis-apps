#!/usr/bin/env bash
# Build Atlas inside node:22-alpine, run unit tests, and update atlas/deploy/bundle/ in jarvis-apps.
# Usage: ./atlas-src/tools/pack-jarvis-app.sh [target-bundle-dir]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$SRC_DIR/.." && pwd)"
BUNDLE_DIR="${1:-$REPO_ROOT/atlas/deploy/bundle}"

trap 'rm -rf "$SRC_DIR/node_modules" "$SRC_DIR/dist"' EXIT

echo "Building & testing Atlas in node:22-alpine..."
docker run --rm -e HOME=/tmp -u "$(id -u):$(id -g)" \
  -v "$SRC_DIR:/work" -w /work node:22-alpine \
  sh -c 'npm ci --silent && npm test && node tools/build.mjs --jarvis-app'

mkdir -p "$BUNDLE_DIR"
rm -f "$BUNDLE_DIR"/app.part.* "$BUNDLE_DIR"/models.part.*
split -b 170k -d -a 1 "$SRC_DIR/dist/jarvis-app/app.tar.gz" "$BUNDLE_DIR/app.part."
split -b 150k -d -a 1 "$SRC_DIR/dist/jarvis-app/models.tar.gz" "$BUNDLE_DIR/models.part."

echo "Updated $BUNDLE_DIR:"
ls -lh "$BUNDLE_DIR"
