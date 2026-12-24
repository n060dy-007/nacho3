# Baking Soda (`NaCHO3.org`)

Baking Soda is an open source tool to create your personal AI benchmark scores. Start with a voice and transcript Profile Q&A to determine your benchmark priorities, explore occupation-weighted rankings, inspect historical reference standards, audit input-to-output traces locally, or check live benchmark health on [nacho3.org/status](https://nacho3.org/status).

Repository: [github.com/n060dy-007/nacho3](https://github.com/n060dy-007/nacho3)

Status: proof of concept. During Ring 0 rollout, `/occupations`, `/benchmarks`, `/pipeline`, `/status`, `/privacy`, `/api/health`, and `/api/monitor` are public while `/` shows the coming-soon waitlist gate.

## Layout

```
apps/web/       Next.js 16 static web app (Flexoki + Paper Mono theme)
apps/edge/      Cloudflare Worker + Flagship gate + D1 waitlist & benchmark monitor
runner/         Zero-dependency Python 3.9+ CLI harness (`baking-soda-runner`)
data/           benchmarks.json (62 benchmarks), occupations.json (21 O*NET roles), leaderboard.json, pipeline_sample.json
docs/           monitoring.md, rollout.md, waitlist.md, and runner.md
scripts/        deslop_check.py and benchmark_monitor.py (CI & integrity gates)
```

## Develop & Verify

```sh
python3 scripts/deslop_check.py                        # AI-Deslop prose, code, and drift gate
python3 scripts/benchmark_monitor.py                   # Schema, weight, manifest, provenance & canary check
PYTHONPATH=runner python3 -m unittest discover -s runner/tests -v
cd apps/web && npm ci && npm test && npm run dev       # unit tests + local dev server
cd apps/edge && npm ci && npm test                     # Worker gate, waitlist & monitor unit tests
```

## Runner Quickstart

```sh
pip install -e ./runner
baking-soda list-occupations
baking-soda init --occupation software-developer --out suite.json --tasks custom_tasks.jsonl
baking-soda run --suite suite.json --tasks custom_tasks.jsonl --model mock:strong --model mock:fast --out results.json --records run_records.jsonl
baking-soda score --suite suite.json --results results.json
baking-soda watch --records run_records.jsonl --port 8765
```

Load any generated `results.json` or `run_records.jsonl` file on `https://nacho3.org/occupations`, or inspect live traces on `https://nacho3.org/pipeline` without uploading prompts to any server.

## Monitoring & Docs

- **Live status:** [nacho3.org/status](https://nacho3.org/status), `/api/health`, and `/api/monitor` (backed by Cloudflare Workers Cron + D1 `monitor_runs` + Workers Logs & Traces)
- **Guides:** [docs/monitoring.md](docs/monitoring.md), [docs/runner.md](docs/runner.md), [docs/rollout.md](docs/rollout.md), [docs/waitlist.md](docs/waitlist.md)
- **Contribute:** [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), [SECURITY.md](SECURITY.md)

## Licensing

| What | License |
|---|---|
| Source code | [Apache License 2.0](LICENSE) |
| Benchmark results, original datasets, docs | [CC BY 4.0](LICENSE-DATA.md) |
| Third-party benchmarks & assets | Their original licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |
| Paper Mono font | [SIL OFL 1.1](apps/web/src/app/fonts/OFL.txt) |
