# Baking Soda Runner (`baking-soda-runner`)

Zero-dependency Python 3.9+ CLI harness for building O*NET occupation-weighted benchmark suites, running local evaluations with deterministic graders, and streaming live traces to `https://nacho3.org/pipeline`.

## Install

```sh
pip install -e ./runner
```

Or run directly from the repository root without installing:

```sh
PYTHONPATH=runner python3 -m baking_soda --help
```

## Quickstart

```sh
baking-soda list-occupations
baking-soda init --occupation software-developer --out suite.json --tasks custom_tasks.jsonl
baking-soda run --suite suite.json --tasks custom_tasks.jsonl --model mock:strong --model mock:fast --out results.json --records run_records.jsonl
baking-soda score --suite suite.json --results results.json
baking-soda watch --records run_records.jsonl --port 8765
```

## Supported Providers

- `mock:strong`, `mock:fast`, `mock:budget`, `mock:error` (offline deterministic checks)
- `ollama:<model>` (local inference via `OLLAMA_HOST` or `--base-url`, `$0.00` token pricing)
- `openai:<model>` (`OPENAI_API_KEY`, optional `OPENAI_BASE_URL`)
- `openai-compat:<model>` (`OPENAI_BASE_URL` or `--base-url`)
- `anthropic:<model>` (`ANTHROPIC_API_KEY`)
- `gemini:<model>` (`GEMINI_API_KEY`)

Transient HTTP `429` / `5xx` and network errors retry with exponential backoff (`--retries 2` default). Unrecovered task failures emit non-fatal `"status": "error"` records so the remaining suite finishes cleanly.

## Graders

- `exact`, `contains`, `regex`, `number`, `json_keys`, and `deslop` (deterministic style-signal checks with no AI authorship claims).

## License

Apache License 2.0. See `https://github.com/n060dy-007/nacho3` for full documentation (`docs/runner.md`).
