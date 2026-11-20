#!/usr/bin/env bash
# End-to-end gate check against a running `cf dev` (local flag store).
# Usage: scripts/e2e-local.sh [base_url]   (uses the local flag store)
set -uo pipefail
cd "$(dirname "$0")/.."
: "${FLAGSHIP_APP_ID:=d1a54f6e-c612-426c-b8ec-52d290b06ae9}"
BASE="${1:-http://localhost:8790}"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15"
pass=0; fail=0
check() { if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; ((pass++)); else echo "  ✗ $1 (expected '$3', got '$2')"; ((fail++)); fi; }
gate() { curl -s -o /dev/null -D - -A "${2:-$UA}" ${3:+-b "$3"} "$BASE${1:-/}" | awk -F': ' 'tolower($1)=="x-bs-gate"{gsub("\r","",$2);print $2}'; }
jar_for() { local j; j=$(mktemp); curl -s -o /dev/null -c "$j" -A "$UA" "$BASE$1"; echo "$j"; }
ring() { scripts/ring.sh "$1" --local -q >/dev/null; sleep 1; }

STAFF=$(jar_for "/__gate/staff?key=local-staff")
post_jar() { local j; j=$(mktemp); curl -s -o /dev/null -c "$j" -A "$UA" -X POST -d "code=$1" "$BASE/__gate/beta"; echo "$j"; }
BETA=$(post_jar FIZZ-LOCAL-1)
BAD=$(post_jar WRONG)

echo "Ring 0 (dark)"; ring 0-dark
check "anonymous → coming-soon" "$(gate /)" "coming-soon"
check "staff → coming-soon" "$(gate / "$UA" "$STAFF")" "coming-soon"

echo "Ring 1 (internal)"; ring 1-internal
check "anonymous → coming-soon" "$(gate /)" "coming-soon"
check "staff → full" "$(gate / "$UA" "$STAFF")" "full"
check "beta → coming-soon" "$(gate / "$UA" "$BETA")" "coming-soon"
check "bad invite → coming-soon" "$(gate / "$UA" "$BAD")" "coming-soon"
check "forged tags cookie → coming-soon" "$(gate / "$UA" "bs_tags=WyJpbnRlcm5hbCJd.forged")" "coming-soon"

echo "Ring 2 (beta)"; ring 2-beta
check "beta → full" "$(gate / "$UA" "$BETA")" "full"
check "staff → full" "$(gate / "$UA" "$STAFF")" "full"

echo "Ring 4b (50%): sticky + roughly half"
ring 4b-public-50
full=0; sticky=1
for i in $(seq 1 40); do
  vid=$(uuidgen | tr 'A-Z' 'a-z')
  a=$(gate / "$UA" "bs_vid=$vid"); b=$(gate / "$UA" "bs_vid=$vid")
  [[ "$a" == "full" ]] && ((full++)); [[ "$a" != "$b" ]] && sticky=0
done
check "same visitor gets same answer" "$sticky" "1"
if (( full >= 8 && full <= 32 )); then check "~50% of 40 visitors full ($full)" ok ok; else check "~50% split" "$full" "8..32"; fi
check "crawler → coming-soon before GA" "$(gate / "Googlebot/2.1")" "coming-soon"

echo "Ring 5 (GA) + kill switch"; ring 5-ga
check "anonymous → full" "$(gate /)" "full"
npx cf flagship apps flags patch site-access --app-id "$FLAGSHIP_APP_ID" --enabled=false --local -q >/dev/null; sleep 1
check "kill switch → coming-soon" "$(gate /)" "coming-soon"
ring 0-dark

echo "Invite links"
check "GET invite link only shows a button" "$(curl -s -A "$UA" "$BASE/__gate/beta?code=FIZZ-LOCAL-1" | grep -c 'method="post"')" "1"

echo "Headers"
h=$(curl -s -o /dev/null -D - -A "$UA" "$BASE/")
check "noindex header" "$(grep -ci '^x-robots-tag: noindex' <<<"$h")" "1"
check "private cache" "$(grep -ci '^cache-control: private, no-store' <<<"$h")" "1"
check "visitor cookie set" "$(grep -ci '^set-cookie: bs_vid=' <<<"$h")" "1"
check "robots.txt disallows" "$(curl -s "$BASE/robots.txt" | grep -c 'Disallow: /')" "1"

rm -f "$STAFF" "$BETA" "$BAD"
echo; echo "passed $pass, failed $fail"; exit $(( fail > 0 ))
