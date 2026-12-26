#!/bin/sh
# test/walls.ts in each browser named, with the switches each one needs to start on a machine without a screen:
#   tools/walls.sh chrome firefox webkit
# CHROME and FIREFOX name another program. WebKit is GTK's: on Debian and Ubuntu, `apt install webkit2gtk-driver xvfb`.
set -u
cd "$(dirname "$0")/.."
bad=0
for browser in "$@"; do
  home=$(mktemp -d)
  case $browser in
    chrome) bun test/walls.ts "${CHROME:-google-chrome}" --headless --no-sandbox --disable-gpu --user-data-dir="$home" ;;
    firefox) HOME=$home bun test/walls.ts "${FIREFOX:-firefox}" --headless --no-remote --profile "$home" ;;
    webkit)
      program=$(find /usr/lib /usr/libexec -name MiniBrowser -path '*webkit2gtk*' 2>/dev/null | head -n 1)
      HOME=$home WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 \
        xvfb-run -a bun test/walls.ts "${program:-MiniBrowser}" --private
      ;;
    *) echo "chrome, firefox or webkit, not $browser" && false ;;
  esac || bad=1
  rm -rf "$home" 2>/dev/null || true # a browser may still be closing its files
done
exit $bad
