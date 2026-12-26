#!/bin/sh
# Fetches again the four files that aren't ours, from npm, where they came from. With nothing changed upstream or here,
# `git status` says nothing afterwards. To move to a newer one, change its version, run this, and read the diff.
set -eu
src=$(cd "$(dirname "$0")/../src" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"

fetch() { # <package>@<version>: unpacks it into ./package
  rm -rf package
  tar -xzf "$(npm pack --silent "$1")"
}

fetch acorn@8.19.2
cp package/dist/acorn.mjs "$src/vendor/acorn.mjs"
cp package/LICENSE "$src/vendor/acorn-LICENSE"

fetch @fontsource/chicle@5.3.1
cp package/files/chicle-latin-400-normal.woff2 "$src/web/fonts/chicle.woff2"
cp package/LICENSE "$src/web/fonts/chicle-OFL.txt"

fetch @fontsource/shrikhand@5.3.1
cp package/files/shrikhand-latin-400-normal.woff2 "$src/web/fonts/shrikhand.woff2"
cp package/LICENSE "$src/web/fonts/shrikhand-OFL.txt"

fetch @fontsource-variable/jost@5.3.1
cp package/files/jost-latin-wght-normal.woff2 "$src/web/fonts/jost.woff2"
cp package/LICENSE "$src/web/fonts/jost-OFL.txt"
