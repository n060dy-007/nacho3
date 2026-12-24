# Changelog

All notable changes to Baking Soda (`NaCHO3.org`) are documented in this file.

## 0.1.0 (Unreleased)

- Personal AI benchmark scoring by O*NET occupation (21 roles, hybrid role blending, model comparison, matrix view, portable URLs, and `suite.json` export).
- Voice and transcript Profile Q&A that derives user benchmark priorities and starter `custom_tasks.jsonl` suites.
- Directory of 62 benchmarks covering history, methodology, limitations, and open-source evaluation harnesses.
- Visual input-to-output pipeline monitor (`/pipeline`) with hashed prompts, stage latency waterfalls, style-signal telemetry, Expected-vs-Actual diffing, error trace rendering, and live SSE streaming.
- Zero-dependency Python 3.9+ CLI runner (`baking-soda-runner`) supporting `mock:`, `ollama:`, `openai:`, `openai-compat:`, `anthropic:`, and `gemini:` providers with exponential backoff retries and 6 deterministic graders including `deslop`.
- Cloudflare-native benchmark monitoring (`/status`, `/api/health`, `/api/monitor`, 6-hour Cron trigger, D1 `monitor_runs`, Workers Logs/Traces/Issues with query redaction, and SHA-256 dataset manifest).
- CI integrity and hygiene gates (`scripts/deslop_check.py` and `scripts/benchmark_monitor.py`).
