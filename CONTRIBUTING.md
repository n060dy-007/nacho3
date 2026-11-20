# Contributing

The project is a private proof of concept, so contributions are by invitation for now.

- Code you contribute is licensed under Apache-2.0, and data and docs under CC BY 4.0.
- Sign off commits with `git commit -s` ([Developer Certificate of Origin](https://developercertificate.org/)).
- Don't commit API keys, secrets (`apps/edge/.secrets.json`, `.dev.vars`), private test splits, or third-party data whose license forbids redistribution.
- A benchmark result is only accepted with the model version, prompt template hash, sampling settings, and seed that produced it.

## Workflow

1. Open or pick an issue (benchmark request, model submission, or bug).
2. Branch from `main` and keep each PR to one change.
3. CI must pass: lint, typecheck, and build for `apps/web`; typecheck and unit tests for `apps/edge`.

See the [Code of Conduct](CODE_OF_CONDUCT.md).
