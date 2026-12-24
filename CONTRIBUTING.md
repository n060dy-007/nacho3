# Contributing

Baking Soda (`NaCHO3.org`) is an open source tool to create your personal AI benchmark scores. Contributions to code, evaluation tasks, occupation profiles, benchmark directory entries, and documentation are welcome.

- Source code is licensed under [Apache-2.0](LICENSE).
- Original datasets, benchmark results, and docs are licensed under [CC BY 4.0](LICENSE-DATA.md).
- Sign off commits with `git commit -s` ([Developer Certificate of Origin](https://developercertificate.org/)).
- Do not commit API keys, secrets (`apps/edge/.secrets.json`, `.dev.vars`), private test splits, plain-text GPQA questions/answers, or third-party data whose license forbids redistribution.
- Benchmark results submitted with `"sample": false` must include run provenance: `model_version`, `prompt_sha256`, `seed`, and `recorded_at`.

## Local Checks

Run these before opening a pull request:

```sh
python3 scripts/deslop_check.py
python3 scripts/benchmark_monitor.py
PYTHONPATH=runner python3 -m unittest discover -s runner/tests -v
cd apps/web && npm ci && npm run lint && npm test && npm run build && npx tsc --noEmit
cd apps/edge && npm ci && npm run typecheck && npm test
```

If you edit any file under `data/`, regenerate the deterministic dataset manifest:

```sh
node apps/web/scripts/generate-manifest.mjs
```

## Workflow

1. Open or pick an issue (benchmark request, model submission, or bug report).
2. Branch from `main` and keep each PR focused on one change.
3. Ensure all GitHub Actions CI jobs (`repo-checks`, `web`, `edge`, `runner`) pass.

See the [Code of Conduct](CODE_OF_CONDUCT.md) and [Monitoring guide](docs/monitoring.md).
