# Benchmark Monitoring (`NaCHO3.org`)

Baking Soda treats monitoring as a core part of being an open benchmark. All live monitoring runs natively on **Cloudflare Workers**, **D1**, **Flagship**, and **Workers Observability**, paired with deterministic CI checks in GitHub Actions.

## Architecture

### 1. Cloudflare Workers Observability (`apps/edge/cloudflare.config.ts`)

Production telemetry is enabled directly on Worker `nacho3-web`:

- **Workers Logs:** `enabled: true`, `headSamplingRate: 1`, `invocationLogs: true`, `persist: true`
- **Workers Traces:** `enabled: true`, `headSamplingRate: 0.1`, `persist: true`
- **Issues:** `enabled: true`
- **Query redaction:** `redactQueryString: true` so `/__gate/staff?key=...` and `/__gate/beta?code=...` never land in logs or traces.

All monitor events are logged as structured JSON (`console.log` on `ok`, `console.error` on `warn`/`fail`).

### 2. Cloudflare Cron Monitor & D1 History

A dedicated cron schedule (`0 */6 * * *`) triggers `runMonitorCheck(env, "cron")` every 6 hours inside `apps/edge/src/monitor/index.ts`, separate from the daily waitlist cron (`0 15 * * *`).

Each run checks:

1. **D1 connectivity** (`SELECT 1 FROM sqlite_master LIMIT 1`)
2. **Flagship flag evaluation** (`site-access`, `show-sample-banner`)
3. **Public asset routes & manifest** (`/occupations`, `/benchmarks`, `/pipeline`, `/status`, `/privacy`, and `/monitor-manifest.json`)
4. **Edge scoring canary** (weighted mean, missing-score renormalization, and zero-weight edge case)

Results are persisted to D1 table `monitor_runs` (migration `apps/edge/migrations/0002_monitor.sql`) with automatic 90-day pruning. No prompts, emails, or secrets are stored in `monitor_runs`.

### 3. Public Endpoints & Status Page

| Endpoint | Cache | Purpose |
|---|---|---|
| `GET /status` | Static asset | Public dashboard showing live status, 6-hour history bar, and SHA-256 dataset manifest |
| `GET /api/health` | `no-store` | Live probe returning `200` (`ok`/`warn`) or `503` (`fail`) JSON |
| `GET /api/monitor` | `public, max-age=60` | Last 48 `monitor_runs` rows, rolling pass rate, and manifest metadata |
| `GET /monitor-manifest.json` | Static asset | Deterministic build-time SHA-256 hashes of `data/*.json` |
| `POST /__gate/monitor/run` | `no-store` | Staff-only manual trigger (`internal` cookie or `x-staff-key` header) |

### 4. Optional Alert Webhook

To send failure alerts from the Worker cron to Slack, Discord, or PagerDuty, add `ALERT_WEBHOOK_URL` to `apps/edge/.secrets.json` (or via `npx wrangler secret put ALERT_WEBHOOK_URL`) and deploy with `ALERT_WEBHOOK=1 npx cf deploy --secrets-file .secrets.json`.

### 5. Local & CI Integrity Gate (`scripts/benchmark_monitor.py`)

Every push and pull request runs `python3 scripts/benchmark_monitor.py` in GitHub Actions (`repo-checks`), verifying:

- Valid schemas, unique IDs, and URL formats in `data/benchmarks.json`, `data/occupations.json`, `data/leaderboard.json`, and `data/pipeline_sample.json`
- Weight sums equal `1.0` across default leaderboard and all 21 O*NET occupations
- Model scores lie within `[0, 100]`, prices and context lengths are valid
- When `data/leaderboard.json` sets `"sample": false`, every model includes `provenance` (`model_version`, `prompt_sha256`, `seed`, `recorded_at`)
- Absence of forbidden held-out / GPQA plain-text leak markers
- Byte-for-byte SHA-256 parity with `apps/web/public/monitor-manifest.json`
- Deterministic runner canary across all 6 graders (`exact`, `contains`, `regex`, `number`, `json_keys`, `deslop`) and `mock:error` non-fatal tracing

Probe the deployed site from any machine with:

```sh
python3 scripts/benchmark_monitor.py --check-live https://nacho3.org
```

### 6. D1 Migration

Apply `0002_monitor.sql` locally or remotely from `apps/edge/`:

```sh
npx cf d1 migrations apply 72177319-8f41-4b65-bf69-17dd92896c0c --local
npx cf d1 migrations apply 72177319-8f41-4b65-bf69-17dd92896c0c
```

## Future Cloudflare Paid Growth Path

When live API model evaluations replace sample scores:

- **Cloudflare AI Gateway:** Route scheduled benchmark probes through AI Gateway for unified rate limiting, caching, token spend tracking, and request logs.
- **Cloudflare R2:** Archive immutable `run_records.jsonl` files alongside SHA-256 digests so anyone can audit raw historical outputs.
- **Cloudflare Workflows:** Run multi-step provider evaluation suites on a schedule with automatic retries and durable state.
