#!/usr/bin/env bash
# Puts a backup in place of the present database.
#   scripts/restore.sh [--into DIRECTORY] FILE.db.gz
# Exit status: 2 wrong arguments, 3 the server is still running, 4 the backup is damaged.
set -euo pipefail

data_dir="/var/lib/tidepool"
if [[ "${1:-}" == "--into" ]]; then
  data_dir="${2:?--into needs a directory}"
  shift 2
fi
backup="${1:-}"
[[ -r "$backup" ]] || { echo "restore.sh: cannot read '$backup'" >&2; exit 2; }

mkdir -p "$data_dir"
db="$data_dir/tidepool.db"

if [[ -e "$db" ]] && fuser --silent "$db"; then
  echo "restore.sh: the server still has $db open. Stop it first." >&2
  exit 3
fi

fresh="$(mktemp "$data_dir/.restoring-XXXXXX")"
trap 'rm -f "$fresh"' EXIT
gunzip -c "$backup" > "$fresh"
if [[ "$(sqlite3 "$fresh" 'PRAGMA integrity_check')" != "ok" ]]; then
  echo "restore.sh: this backup is damaged. Nothing has been changed." >&2
  exit 4
fi

aside="$data_dir/replaced-$(date +%Y%m%d-%H%M%S)"
mkdir "$aside"
# All three. The -wal holds writes that belong to the old file and to nothing else.
for f in "$db" "$db-wal" "$db-shm"; do
  if [[ -e "$f" ]]; then mv "$f" "$aside/"; fi
done
mv "$fresh" "$db"
trap - EXIT
chmod 640 "$db"
echo "restore.sh: done. What was there before is in $aside"
