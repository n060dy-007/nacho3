#!/usr/bin/env bash
# End-to-end waitlist check against `EMAIL_SENDING=1 npx cf dev -- --port 8790 --test-scheduled`
# (local D1, local flag store, simulated email written to .wrangler/tmp/email).
# Usage: scripts/e2e-waitlist.sh [base_url]
set -uo pipefail
cd "$(dirname "$0")/.."
BASE="${1:-http://localhost:8790}"
APP=d1a54f6e-c612-426c-b8ec-52d290b06ae9
DB=$(grep -o 'd1({[^}]*id: "[^"]*"' cloudflare.config.ts | grep -o '[0-9a-f-]\{36\}')
UA="Mozilla/5.0 (Macintosh) Safari/605"
T=XXXX.DUMMY.TOKEN.XXXX   # accepted by the Turnstile test secret in .dev.vars
pass=0; fail=0
check() { if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; ((pass++)); else echo "  ✗ $1 (expected '$3', got '$2')"; ((fail++)); fi; }
sql() { npx cf d1 raw "$DB" --local --sql "$1" -q 2>/dev/null | python3 -c "import sys,json; d=json.load(sys.stdin); rows=d[-1]['results']['rows']; print(rows[0][0] if rows else '')"; }
latest_mail() { ls -t .wrangler/tmp/email/*/email-text/*.txt 2>/dev/null | head -1; }
flag() { npx cf flagship apps flags patch "$1" --app-id "$APP" --default-variation "$2" --local -q >/dev/null 2>&1; }

EMAIL="e2e-$(date +%s)@example.com"
sql "DELETE FROM invites; DELETE FROM waitlist" >/dev/null

echo "Join"
r=$(curl -s -X POST "$BASE/api/waitlist" -F email="$EMAIL" -F consent=yes -F cf-turnstile-response=$T)
check "join accepted" "$(grep -c '"ok":true' <<<"$r")" "1"
sleep 2
check "row is pending" "$(sql "SELECT status FROM waitlist WHERE email_norm='$EMAIL'")" "pending"
MAIL=$(latest_mail); CONFIRM=$(grep -o "$BASE\|https://nacho3.org/confirm?t=[A-Za-z0-9_-]*" "$MAIL" | grep confirm | head -1)
TOKEN=${CONFIRM##*t=}
check "confirmation email has a token" "$([[ -n "$TOKEN" ]] && echo yes)" "yes"
check "email has List-Unsubscribe link text" "$(grep -c 'unsubscribe?t=' "$MAIL" | tr -d ' ' | sed 's/[2-9]/1/')" "1"
r=$(curl -s -X POST "$BASE/api/waitlist" -F email="$EMAIL" -F consent=yes -F cf-turnstile-response=$T)
check "duplicate join gets the same answer" "$(grep -c '"ok":true' <<<"$r")" "1"
check "consent required" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/waitlist" -F email=x@example.com -F cf-turnstile-response=$T)" "400"

echo "Confirm"
curl -s -o /dev/null "$BASE/confirm?t=$TOKEN"
check "GET (link scanner) changes nothing" "$(sql "SELECT status FROM waitlist WHERE email_norm='$EMAIL'")" "pending"
check "POST confirms" "$(curl -s -X POST "$BASE/confirm" -d "t=$TOKEN" | grep -q "on the list" && echo yes)" "yes"
check "row is confirmed" "$(sql "SELECT status FROM waitlist WHERE email_norm='$EMAIL'")" "confirmed"
check "token can't be reused" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/confirm" -d "t=$TOKEN")" "400"

echo "Invite wave (cron)"
flag invites-enabled off; flag invite-batch-size w1; sleep 1
curl -s "$BASE/cdn-cgi/handler/scheduled" >/dev/null; sleep 2
check "no invites while invites-enabled is off" "$(sql "SELECT count(*) FROM invites")" "0"
flag invites-enabled on; sleep 1
curl -s "$BASE/cdn-cgi/handler/scheduled" >/dev/null; sleep 3
check "row is invited" "$(sql "SELECT status FROM waitlist WHERE email_norm='$EMAIL'")" "invited"
check "one invite stored (hash only)" "$(sql "SELECT count(*) FROM invites")" "1"
MAIL=$(latest_mail); CODE=$(grep -o 'Your code is [0-9A-Z-]*' "$MAIL" | awk '{print $4}')
check "invite email has a code" "$([[ "$CODE" =~ ^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$ ]] && echo yes)" "yes"
check "plain code is not in the database" "$(sql "SELECT count(*) FROM invites WHERE code_hash LIKE '%${CODE}%'")" "0"
flag invites-enabled off

echo "Redeem"
curl -s -o /dev/null -A "$UA" "$BASE/__gate/beta?code=$CODE"
check "GET (link scanner) doesn't redeem" "$(sql "SELECT count(*) FROM invites WHERE redeemed_at IS NULL")" "1"
JAR=$(mktemp)
loc=$(curl -s -o /dev/null -c "$JAR" -A "$UA" -w '%{redirect_url}' -X POST "$BASE/__gate/beta" -d "code=$(tr 'A-Z' 'a-z' <<<"$CODE")")
check "POST redeems (typed lowercase)" "$loc" "$BASE/"
check "beta tag cookie set" "$(grep -c bs_tags "$JAR")" "1"
check "row is redeemed" "$(sql "SELECT status FROM waitlist WHERE email_norm='$EMAIL'")" "redeemed"
loc=$(curl -s -o /dev/null -A "$UA" -w '%{redirect_url}' -X POST "$BASE/__gate/beta" -d "code=$CODE")
check "second use rejected" "$loc" "$BASE/?invite=invalid"
scripts/ring.sh 2-beta --local -q >/dev/null; sleep 1
check "beta user sees the full site in ring 2" "$(curl -s -o /dev/null -D - -A "$UA" -b "$JAR" "$BASE/" | grep -i '^x-bs-gate' | tr -d '\r' | awk '{print $2}')" "full"
scripts/ring.sh 0-dark --local -q >/dev/null
check "privacy page public in ring 0" "$(curl -s -A "$UA" "$BASE/privacy" | grep -c 'Privacy notice')" "1"

echo "Unsubscribe and delete"
UNSUB=$(grep -o 'unsubscribe?t=[A-Za-z0-9._-]*' "$MAIL" | head -1); UT=${UNSUB##*t=}
check "one-click unsubscribe (RFC 8058)" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/unsubscribe?t=$UT" -d 'List-Unsubscribe=One-Click')" "200"
check "row is unsubscribed" "$(sql "SELECT status FROM waitlist WHERE email_norm='$EMAIL'")" "unsubscribed"
check "forged token rejected" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/unsubscribe" -d "t=${UT%?}x&action=delete")" "400"
curl -s -o /dev/null -X POST "$BASE/unsubscribe" -d "t=$UT&action=delete"
check "delete erases the row and invites" "$(sql "SELECT (SELECT count(*) FROM waitlist) + (SELECT count(*) FROM invites)")" "0"

rm -f "$JAR"
echo; echo "passed $pass, failed $fail"; exit $(( fail > 0 ))
