# NaCHO3.org rollout runbook

The public site is served by the gate Worker in [`apps/edge`](../apps/edge). Each HTML request is checked against the Flagship flag `site-access`:

| Variant | What the visitor gets |
|---|---|
| `coming-soon` (default) | `/coming-soon` with an invite-code box. Also served if Flagship fails. |
| `full` | The Baking Soda site (`apps/web/out`) |

Context passed to Flagship: `{ targetingKey: <bs_vid cookie>, country, tags }`. `tags` comes from a signed cookie: `internal` (staff link) or `beta` (invite code). Crawlers always get `coming-soon` until `search-indexing` is on.

## Current status

- **Ring 0 (dark launch) went live on 2026-11-20.** Worker `nacho3-web` serves nacho3.org, and www redirects to it. Flagship app `nacho3-web` = `d1a54f6e-c612-426c-b8ec-52d290b06ae9`.
- Secrets live in `apps/edge/.secrets.json` (git-ignored, mode 600). Redeploy with `npx cf deploy --secrets-file .secrets.json` after changing them.
- The old Pages project `nacho3` has auto-deploys turned off and no custom domain. Delete it once you're sure it's no longer needed.

## One-time setup (already done)

```sh
cd apps/edge
npx cf auth login                                 # cf keeps its own login
npx cf flagship apps create --name nacho3-web     # note the returned id
export FLAGSHIP_APP_ID=<id>                       # also put it in apps/edge/.env (git-ignored)
scripts/flags-init.sh                             # creates site-access, search-indexing, show-sample-banner
npx wrangler secret put GATE_SECRET --name nacho3-web   # long random string
npx wrangler secret put STAFF_KEY   --name nacho3-web   # staff link key
npx wrangler secret put BETA_CODES  --name nacho3-web   # comma-separated invite codes
(cd ../web && npm run build) && npx cf deploy
```

- Staff access: `https://nacho3.org/__gate/staff?key=<STAFF_KEY>`
- Beta invite: `https://nacho3.org/__gate/beta?code=<CODE>`, or type the code on the coming-soon page
- Clear tags: `https://nacho3.org/__gate/leave`

## Rings

`scripts/ring.sh <ring>` replaces only the rules of `site-access`, using the files in `flags/rings/`.

| Ring | Command | Who gets `full` | Requirements before moving on |
|---|---|---|---|
| 0 Dark | `scripts/ring.sh 0-dark` | nobody | Domain, TLS and cookie work. Logs show `reason: DEFAULT`. |
| 1 Internal | `scripts/ring.sh 1-internal` | `tags has internal` | No errors in Workers Observability. p75 LCP < 2.5s. All pages checked by hand. |
| 2 Beta | `scripts/ring.sh 2-beta` | + `tags has beta` | Feedback handled. **Real data published (`sample: false`) and `show-sample-banner` off.** |
| 3a/3b | `scripts/ring.sh 3a-public-1`, then `3b-public-5` | + 1%, then 5% of everyone | Error rate < 0.5%. Costs as expected. No incorrect-data reports. |
| 4a/4b | `scripts/ring.sh 4a-public-25`, then `4b-public-50` | + 25%, then 50% | Same requirements, plus traffic spikes handled |
| 5 GA | `scripts/ring.sh 5-ga`, then turn on `search-indexing` | everyone | Announce. Clean up (see below). |

Turn on indexing at GA:
```sh
npx cf flagship apps flags patch search-indexing --app-id "$FLAGSHIP_APP_ID" --default-variation on
```

> Never use `wrangler flagship flags rollout`/`split` on `site-access`. They replace the whole rule set and would lock out staff and beta users.

## Rollback

| Problem | Action | How long it takes |
|---|---|---|
| Anything goes wrong for visitors | `npx cf flagship apps flags patch site-access --app-id "$FLAGSHIP_APP_ID" --enabled=false` → everyone gets `coming-soon` | 30 seconds or less |
| Too many people let in | `scripts/ring.sh <previous ring>` (bucketing is sticky, so the same people keep access) | 30 seconds or less |
| Bad Worker or site code | `npx wrangler rollback --name nacho3-web` | seconds |

Audit trail: `npx cf flagship apps flags changelog list site-access --app-id "$FLAGSHIP_APP_ID"`.

## Local testing

```sh
cd apps/edge
export FLAGSHIP_APP_ID=local-dev
scripts/flags-init.sh --local         # local flag store, no account needed
(cd ../web && npm run build)
npx cf dev -- --port 8790             # reads secrets from .dev.vars
scripts/e2e-local.sh                  # 18 checks: every ring, stickiness, kill switch, headers
```

## After GA: cleanup

Make `full` the default → remove the ring rules → remove the gate code from the Worker and deploy → disable `site-access` and watch for problems → delete the flag.
