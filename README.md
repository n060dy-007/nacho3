# Baking Soda — NaCHO3.org

**Baking Soda** is an open benchmark platform for AI/SI models. It runs standardized, reproducible evaluation suites against frontier and open-weight models and publishes leaderboards, model profiles, and head-to-head comparisons at [NaCHO3.org](https://nacho3.org).

> Status: **Proof of Concept** (private, pre-release)

## PoC scope

- **Benchmarks:** MMLU-Pro (subset), GPQA-Diamond, HumanEval+, and one original Baking Soda reasoning set
- **Models:** 5–8 frontier and open-weight models
- **Site pages:** Leaderboard · Model profile · Benchmark detail · Compare · Methodology
- **Reproducibility:** every run records model ID/version, prompt template hash, sampling params, seed, date, cost, and raw outputs

## Planned layout

```
apps/web/          Next.js site (NaCHO3.org)
runner/            Python eval harness (benchmark + provider adapters)
packages/schema/   Shared result schema (JSON Schema → TS + Pydantic)
data/results/      Committed result JSON (PoC source of truth)
```

## Licensing

| What | License |
|---|---|
| Source code | [Apache License 2.0](LICENSE) |
| Benchmark results, original datasets, docs | [CC BY 4.0](LICENSE-DATA.md) |
| Third-party benchmarks (MMLU-Pro, GPQA, HumanEval+, …) | Their original licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) |

See [CONTRIBUTING.md](CONTRIBUTING.md) to get involved.
