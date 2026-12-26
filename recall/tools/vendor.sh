#!/bin/bash
# Fetches everything in src/ that isn't ours, from npm and unchanged: the PDF reader and the fonts. Raise a version here,
# run it, and commit what changed. With nothing raised, nothing changes. OFL-atkinson.txt is the two fonts' one licence
# with both their copyright lines, put together by hand.
set -euo pipefail
UNPDF=3.1.0 FONTS=5.3.1

src=$(cd "$(dirname "$0")/../src" && pwd) work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
get() { # get <package@version> <file in it> <where it goes>...
  local from="$work/${1//[@\/]/-}"
  [ -d "$from" ] || { mkdir "$from"; tar -xzf "$work/$(cd "$work" && npm pack --silent "$1" | tail -1)" -C "$from" --strip-components 1; }
  shift
  while [ $# -gt 0 ]; do install -m 644 "$from/$1" "$src/$2"; shift 2; done
}
get "unpdf@$UNPDF" dist/pdfjs.mjs vendor/pdfjs/pdfjs.mjs dist/licenses/LICENSE_PDFJS vendor/pdfjs/LICENSE_PDFJS LICENSE vendor/pdfjs/LICENSE_UNPDF
get "@fontsource-variable/atkinson-hyperlegible-next@$FONTS" files/atkinson-hyperlegible-next-latin-wght-normal.woff2 public/fonts/atkinson-next.woff2
get "@fontsource-variable/atkinson-hyperlegible-mono@$FONTS" files/atkinson-hyperlegible-mono-latin-wght-normal.woff2 public/fonts/atkinson-mono.woff2
get "@fontsource/literata@$FONTS" files/literata-latin-400-normal.woff2 public/fonts/literata-400.woff2 files/literata-latin-600-normal.woff2 public/fonts/literata-600.woff2 LICENSE public/fonts/OFL-literata.txt
git -C "$src" status --short -- vendor public/fonts
