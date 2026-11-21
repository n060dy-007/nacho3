# Baking Soda (NaCHO3.org)

Baking Soda publishes benchmark scores for AI models. Every model gets the same tests, prompts, and settings, and each score is published alongside them at [nacho3.org](https://nacho3.org).

Status: proof of concept. The repo is private, and the public site shows a "coming soon" page while access rolls out in stages.

## Layout

```
apps/web/       Next.js site, exported as static files
apps/edge/      Cloudflare Worker that serves the site behind a Flagship feature flag
data/           leaderboard.json and benchmarks.json (directory data; leaderboard scores are sample values for now)
docs/           rollout.md, the staged-launch runbook
```

Planned and not started: `runner/`, a Python harness that runs the benchmarks and writes `data/`.

## Develop

```sh
cd apps/web && npm install && npm run dev        # site on localhost:3000
cd apps/edge && npm install && npm test           # gate unit tests
```

Rollout and deployment steps are in [docs/rollout.md](docs/rollout.md).

## Licensing

| What | License |
|---|---|
| Source code | [Apache License 2.0](LICENSE) |
| Benchmark results, original datasets, docs | [CC BY 4.0](LICENSE-DATA.md) |
| Third-party benchmarks (MMLU-Pro, GPQA, HumanEval+) | Their original licenses, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |
| Paper Mono font | [SIL OFL 1.1](apps/web/src/app/fonts/OFL.txt) |
