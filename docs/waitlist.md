# Waitlist and invite codes runbook

The gate Worker (`apps/edge`) runs the waitlist: signup on the coming-soon page, a double opt-in email, daily invite waves, and single-use invite codes that put a person in rollout ring 2 (`beta` tag). Design notes and research are in the plan this was built from. This page covers operations.

## Status

| Piece | State |
|---|---|
| D1 database `nacho3-waitlist` (`72177319-8f41-4b65-bf69-17dd92896c0c`), no jurisdiction | Created, migration applied |
| Turnstile widget `nacho3-waitlist` (sitekey `0x4AAAAAAGKd0KF0EbR_nkPX`, nacho3.org) | Created. The secret is in `apps/edge/.secrets.json` |
| Flags `waitlist-form`, `invites-enabled`, `invite-batch-size` | Defined in `apps/edge/flags/` |
| Email Sending | **Blocked: needs the Workers Paid plan.** Signups are stored as `pending`. Confirmations go out on the first cron run after sending is turned on. |
| `MAILING_ADDRESS` (postal address for email footers, CAN-SPAM) | **Empty. Nothing is sent until it's set.** |

## Turn on email sending

1. Upgrade the account to Workers Paid (dashboard → Workers & Pages → Plans).
2. Onboard the sending subdomain: dashboard → Compute → Email Service → Email Sending → add `invites.nacho3.org`. Cloudflare adds the SPF and DKIM records.
3. Add DMARC in DNS: `_dmarc.invites.nacho3.org TXT "v=DMARC1; p=none; rua=mailto:<your address>"`. Move to `p=quarantine` after two clean weeks.
4. Put the postal address in `apps/edge/.secrets.json` as `MAILING_ADDRESS`.
5. Deploy with the email binding:
   ```sh
   cd apps/edge && (cd ../web && npm run build) && EMAIL_SENDING=1 npx cf deploy --secrets-file .secrets.json
   ```
6. Send yourself a test: join from nacho3.org with your Gmail, Outlook, and iCloud addresses and check each one lands in the inbox.

## Daily invite waves

The cron runs at 15:00 UTC. It (1) sends confirmations that haven't been sent yet, (2) sends an invite wave if `invites-enabled` is on, and (3) deletes `pending` signups older than 7 days.

```sh
APP=d1a54f6e-c612-426c-b8ec-52d290b06ae9
npx cf flagship apps flags patch invite-batch-size --app-id $APP --default-variation w1   # 20/day (w2=50, w3=100, w4=250)
npx cf flagship apps flags patch invites-enabled   --app-id $APP --default-variation on
npx cf flagship apps flags patch invites-enabled   --app-id $APP --default-variation off  # pause
```

Pause invites if hard bounces go over 2% or complaints over 0.1% (Email Service → Analytics).

Warm-up: ring 1, no invites → ring 2 week 1, `w1` → week 2, `w2` → weeks 3–4, `w3`, then `w4`.

## Stats and support

```sh
DB=72177319-8f41-4b65-bf69-17dd92896c0c
npx cf d1 query $DB --sql "SELECT status, count(*) AS n FROM waitlist GROUP BY status"
npx cf d1 query $DB --sql "SELECT count(*) AS redeemed FROM invites WHERE redeemed_at IS NOT NULL"
```

Delete someone on request (they can also do it from the link in any email):
```sh
npx cf d1 query $DB --sql "DELETE FROM invites WHERE waitlist_id IN (SELECT id FROM waitlist WHERE email_norm = lower('person@example.com')); DELETE FROM waitlist WHERE email_norm = lower('person@example.com')"
```

Deleted rows stay in Time Travel history for 30 days. The privacy notice says so.

## Safeguards built in

- Signup: Turnstile (action `waitlist`, hostname `nacho3.org`), 5 attempts per minute per IP, consent required. The response is identical for new and existing addresses.
- Confirm and invite links show a page with a button. Only the POST changes anything, so mail scanners that open links can't confirm signups or use up codes.
- Invite codes and confirm tokens are stored as SHA-256 hashes. Unsubscribe tokens are `<id>.<hmac>` and aren't stored at all.
- Redemption is a single conditional `UPDATE`, so a code works exactly once. Wrong guesses are limited to 10 per minute per IP.
- Every email has a one-click unsubscribe (`List-Unsubscribe` and `List-Unsubscribe-Post`) and a delete-my-data link. Logs carry the waitlist id, never the address.
- `/privacy` is readable in every ring.

## Local testing

```sh
cd apps/edge
npx cf d1 migrations apply 72177319-8f41-4b65-bf69-17dd92896c0c --local
scripts/flags-init.sh --local
(cd ../web && npm run build)
EMAIL_SENDING=1 npx cf dev -- --port 8790 --test-scheduled   # simulated email lands in .wrangler/tmp/email
scripts/e2e-waitlist.sh                                       # join → confirm → invite → redeem → unsubscribe → delete
scripts/e2e-local.sh                                          # rollout rings
```

`.dev.vars` uses Cloudflare's Turnstile test secret and sets `TURNSTILE_ALLOW_TEST_KEY=1`. Production keeps it at `0`.
