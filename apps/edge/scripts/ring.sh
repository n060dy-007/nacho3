#!/usr/bin/env bash
# Move the site-access flag to a rollout ring. Only the rules change
# (full PUT of the definition; never `wrangler flagship flags rollout`, which would wipe the internal/beta rules).
#
# Usage: FLAGSHIP_APP_ID=<id> scripts/ring.sh <ring> [--local] [--dry-run]
#   rings: 0-dark 1-internal 2-beta 3a-public-1 3b-public-5 4a-public-25 4b-public-50 5-ga
# Kill switch (everyone → coming-soon within ~30s):
#   npx cf flagship apps flags patch site-access --app-id "$FLAGSHIP_APP_ID" --enabled=false
set -euo pipefail
cd "$(dirname "$0")/.."
: "${FLAGSHIP_APP_ID:=d1a54f6e-c612-426c-b8ec-52d290b06ae9}"  # app nacho3-web; local store uses the same id with --local
ring="${1:?ring required (see flags/rings/)}"; shift
file="flags/rings/${ring}.json"
[[ -f "$file" ]] || { echo "No such ring: $file"; ls flags/rings; exit 1; }
echo "→ site-access → ring ${ring}"
# PATCH cannot change rules, so PUT the full definition (flags/site-access.json + this ring's rules).
body=$(node -e 'const f=require("./flags/site-access.json");f.rules=require("./"+process.argv[1]);f.enabled=true;console.log(JSON.stringify(f))' "$file")
npx cf flagship apps flags update site-access --app-id "$FLAGSHIP_APP_ID" --body "$body" "$@"
