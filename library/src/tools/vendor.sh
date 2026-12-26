#!/bin/bash
# Fetches what ships in src/src/ but isn't ours: the YAML reader and the three typefaces, each with its license, from npm at these versions.
# npm checks each package against the registry's own checksum. After a new version: ci/pack library.
set -euo pipefail
cd "$(dirname "$0")/../src"
work="$(mktemp -d)"
trap 'rm -rf "${work}"' EXIT

# take <package>@<version> [<file in it> <where it goes> ...]
take() {
  local archive
  archive="$(npm pack --silent --pack-destination "${work}" "$1")"
  shift
  while (($#)); do
    tar -xOzf "${work}/${archive}" "package/$1" > "$2"
    shift 2
  done
}

mkdir -p fonts vendor
take js-yaml@5.6.1 dist/browser/js-yaml.esm.min.mjs vendor/js-yaml.mjs LICENSE vendor/js-yaml.LICENSE.txt
take @fontsource-variable/besley@5.3.1 files/besley-latin-wght-normal.woff2 fonts/besley.woff2 LICENSE fonts/besley.OFL.txt
take @fontsource-variable/libre-franklin@5.3.1 files/libre-franklin-latin-wght-normal.woff2 fonts/libre-franklin.woff2 LICENSE fonts/libre-franklin.OFL.txt
take @fontsource/courier-prime@5.3.1 files/courier-prime-latin-400-normal.woff2 fonts/courier-prime-400.woff2 \
  files/courier-prime-latin-700-normal.woff2 fonts/courier-prime-700.woff2 LICENSE fonts/courier-prime.OFL.txt
