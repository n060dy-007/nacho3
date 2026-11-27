# Baking Soda (`NaCHO3.org`)

Baking Soda is an open source tool to create your personal AI benchmark scores. Start with a voice & transcript Profile Q&A to determine your benchmark priorities, explore occupation-weighted rankings, inspect historical reference standards, or run private evaluation suites locally via [nacho3.org](https://nacho3.org).

Status: proof of concept. During Ring 0 rollout, `/occupations`, `/benchmarks`, `/pipeline`, and `/privacy` are public while `/` shows the coming-soon waitlist gate.

## Layout

```
apps/web/       Next.js 16 static web app (Flexoki + Paper Mono theme)
apps/edge/      Cloudflare Worker + Flagship gate + waitlist API (D1 + Turnstile)
runner/         Zero-dependency Python 3.9+ CLI harness for running local evals
data/           benchmarks.json (62 benchmarks), occupations.json (21 O*NET roles), leaderboard.json, pipeline_sample.json
docs/           rollout.md, waitlist.md, and runner.md
scripts/        deslop_check.py (deterministic prose, code hygiene, and cross-file drift gate)
```

## Develop

```sh
python3 scripts/deslop_check.py                      # AI-Deslop prose, code, and drift gate
cd apps/web && npm ci && npm test && npm run dev    # unit tests + local dev server
cd apps/edge && npm ci && npm test                   # Worker gate & waitlist unit tests
PYTHONPATH=runner python3 -m unittest discover -s runner/tests -v
```

### Runner Quickstart

```sh
PYTHONPATH=runner python3 -m baking_soda list-occupations
PYTHONPATH=runner python3 -m baking_soda init --occupation software-developer --out suite.json --tasks custom_tasks.jsonl
PYTHONPATH=runner python3 -m baking_soda run --suite suite.json --tasks custom_tasks.jsonl --model mock:strong --model mock:fast --out results.json --records run_records.jsonl
PYTHONPATH=runner python3 -m baking_soda score --suite suite.json --results results.json
PYTHONPATH=runner python3 -m baking_soda watch --records run_records.jsonl --port 8765
```

Load any generated `results.json` file on `https://nacho3.org/occupations`, or load `run_records.jsonl` (or connect your live `baking-soda watch` server) on `https://nacho3.org/pipeline` without uploading prompts or scores to any server. See [docs/runner.md](docs/runner.md) and [docs/rollout.md](docs/rollout.md) for details.

## Licensing

| What | License |
|---|---|
| Source code | [Apache License 2.0](LICENSE) |
| Benchmark results, original datasets, docs | [CC BY 4.0](LICENSE-DATA.md) |
| Third-party benchmarks (MMLU-Pro, GPQA, HumanEval+) | Their original licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |
| Paper Mono font | [SIL OFL 1.1](apps/web/src/app/fonts/OFL.txt) |
