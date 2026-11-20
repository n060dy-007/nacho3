# Contributing to Baking Soda

Thanks for your interest! The project is currently a private proof of concept.

## Ground rules
- By contributing, you agree your code is licensed under Apache-2.0 and your data/docs under CC BY 4.0 (inbound = outbound).
- Sign off commits (`git commit -s`) per the [Developer Certificate of Origin](https://developercertificate.org/).
- Never commit API keys, raw private test splits, or third-party data whose license forbids redistribution.
- Benchmark results must be reproducible: include model version, prompt template hash, sampling params, and seed.

## Workflow
1. Open or pick an issue (benchmark request, model submission, bug).
2. Branch from `main`, keep PRs focused.
3. CI (lint, typecheck, tests, result-schema validation) must pass.

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md).
