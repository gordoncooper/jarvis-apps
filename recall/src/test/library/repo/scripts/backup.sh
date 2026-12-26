#!/usr/bin/env bash
# Takes a consistent copy of the database while the server runs.
#   scripts/backup.sh /srv/backup/tidepool
# KEEP=30 keeps thirty and not fourteen.
set -euo pipefail

target="${1:?usage: backup.sh DIRECTORY}"
db="${TIDEPOOL_DB:-/var/lib/tidepool/tidepool.db}"
keep="${KEEP:-14}"
stamp="$(date +%Y%m%d-%H%M)"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$target"

# .backup and not cp: a copy of a database in use looks fine until you need it.
sqlite3 "$db" ".timeout 60000" ".backup '$work/tidepool.db'"

result="$(sqlite3 "$work/tidepool.db" 'PRAGMA integrity_check')"
if [[ "$result" != "ok" ]]; then
  echo "backup.sh: the copy is damaged, keeping the old ones: $result" >&2
  exit 4
fi

rows="$(sqlite3 "$work/tidepool.db" 'SELECT count(*) FROM samples')"
if [[ "$rows" -eq 0 ]]; then
  echo "backup.sh: the copy has no readings in it, that can't be right" >&2
  exit 5
fi

gzip -6 "$work/tidepool.db"
# Written next to its final place and then renamed, so that a full disk leaves no half file.
cp "$work/tidepool.db.gz" "$target/.partial-$stamp"
mv "$target/.partial-$stamp" "$target/tidepool-$stamp.db.gz"

find "$target" -maxdepth 1 -name 'tidepool-*.db.gz' | sort -r | tail -n "+$((keep + 1))" | xargs -r rm --
echo "backup.sh: $target/tidepool-$stamp.db.gz, $rows readings"
