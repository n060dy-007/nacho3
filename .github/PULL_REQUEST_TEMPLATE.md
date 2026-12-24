## Summary

Describe what changed and why.

## Checklist

- [ ] Commits are signed off with `git commit -s` (DCO).
- [ ] `python3 scripts/deslop_check.py` passes with 0 errors.
- [ ] `python3 scripts/benchmark_monitor.py` passes (and `node apps/web/scripts/generate-manifest.mjs` was re-run if `data/` changed).
- [ ] Relevant tests pass (`runner`, `apps/web`, `apps/edge`).
- [ ] No secrets, private splits, or plain-text GPQA questions/answers are included.
- [ ] Any non-sample leaderboard score includes `provenance` (`model_version`, `prompt_sha256`, `seed`, `recorded_at`).
