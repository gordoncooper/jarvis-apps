#!/bin/sh
# Fetches the page's two fonts as npm has them, unchanged: the Latin part of each, every weight in one file.
#   sh tools/fonts.sh      writes src/page/fonts/; needs npm. Their licences are beside them, as *.OFL.txt.
set -eu
to=$(cd "$(dirname "$0")/../src/page/fonts" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
for font in national-park bitter; do
  tar -xzf "$(npm pack --silent "@fontsource-variable/$font@5.3.1")"
  cp "package/files/$font-latin-wght-normal.woff2" "$to/$font.woff2"
  cp package/LICENSE "$to/$font.OFL.txt"
  rm -rf package
done
