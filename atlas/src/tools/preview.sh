#!/usr/bin/env bash
# Serve Atlas from its source with built-in sample data: edit a file, reload the page. No build, no Docker.
# Needs Python 3, and the internet for three.js. The 3D models come from ../deploy/bundle/models.part.*.
#
#   ./atlas/src/tools/preview.sh [port]      then open http://127.0.0.1:8000/?source=sample
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/../src" && pwd)"
PORT="${1:-8000}"
WEB="$(mktemp -d)"
trap 'rm -rf "$WEB"' EXIT

# Links, so the models never land in the source tree.
ln -s "$SRC"/* "$WEB/"
rm "$WEB/drop-ins"
mkdir "$WEB/drop-ins"
cat "$SRC"/../../deploy/bundle/models.part.* | tar -xz -C "$WEB/drop-ins"
ln -s "$SRC"/drop-ins/*.js "$WEB/drop-ins/"

echo "http://127.0.0.1:$PORT/?source=sample"
python3 -m http.server --bind 127.0.0.1 -d "$WEB" "$PORT"
