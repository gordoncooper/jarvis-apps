#!/usr/bin/env bash
# Gives every agent a new token and lets the old ones run on for a day.
set -euo pipefail

: "${TIDEPOOL_URL:?set TIDEPOOL_URL to the address of the server}"
: "${ADMIN_TOKEN:?set ADMIN_TOKEN to a token of kind admin}"
grace_hours="${GRACE_HOURS:-24}"
out="${1:-new-tokens.txt}"

umask 077
: > "$out"

api() { curl --fail --silent --show-error -H "Authorization: Bearer $ADMIN_TOKEN" "$@"; }

for agent in $(api "$TIDEPOOL_URL/api/v3/agents" | jq -r '.agents[].name'); do
  token="$(api -X POST "$TIDEPOOL_URL/api/v3/agents/$agent/rotate?grace_hours=$grace_hours" | jq -r .token)"
  printf '%s %s\n' "$agent" "$token" >> "$out"
  echo "rotated $agent"
done

echo "New tokens are in $out. Put them on the agents within $grace_hours hours, then delete that file."
