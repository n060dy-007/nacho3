#!/usr/bin/env bash
# Create the Flagship flags for nacho3-web from flags/*.json.
# Usage: FLAGSHIP_APP_ID=<id> scripts/flags-init.sh [--local]
set -euo pipefail
cd "$(dirname "$0")/.."
: "${FLAGSHIP_APP_ID:?Set FLAGSHIP_APP_ID}"
for f in flags/site-access.json flags/search-indexing.json flags/show-sample-banner.json; do
  echo "→ creating $(basename "$f" .json)"
  npx cf flagship apps flags create "$FLAGSHIP_APP_ID" --body "$(cat "$f")" "$@" -q
done
