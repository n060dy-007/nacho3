# Baking Soda Local Runner (`runner/`)

`baking-soda` is a zero-dependency Python 3.9+ CLI harness for creating `suite.json` files from O*NET occupation presets, running deterministic tasks locally against your own prompts or models, recording auditable JSONL transcripts, and exporting `results.json` for `https://nacho3.org/occupations`.

## Commands

Run from the repository root with `PYTHONPATH=runner` (or install editable via `pip install -e ./runner`):

### 1. List occupation presets

```sh
PYTHONPATH=runner python3 -m baking_soda list-occupations
```

### 2. Initialize a suite and starter private tasks

```sh
PYTHONPATH=runner python3 -m baking_soda init \
  --occupation lawyer \
  --out ./suite.json \
  --tasks ./custom_tasks.jsonl
```

### 3. Run tasks against models

Use `provider:model` specs:

- `mock:strong`, `mock:fast`, `mock:budget` (offline deterministic test profiles)
- `openai:gpt-5` (uses `OPENAI_API_KEY` and optional `OPENAI_BASE_URL`)
- `openai-compat:deepseek-chat` (set `OPENAI_BASE_URL` or `--base-url`, e.g. Ollama, vLLM, OpenRouter)
- `anthropic:claude-sonnet-4-5` (uses `ANTHROPIC_API_KEY`)
- `gemini:gemini-2.5-pro` (uses `GEMINI_API_KEY`)

```sh
PYTHONPATH=runner python3 -m baking_soda run \
  --suite ./suite.json \
  --tasks ./custom_tasks.jsonl \
  --model mock:strong \
  --model mock:fast \
  --base-results data/leaderboard.json \
  --out ./results.json \
  --records ./run_records.jsonl
```

Omit `--base-results` to output a standalone file containing only your tested models and `custom_eval` scores.

### 4. Print ranked personal scores in the terminal

```sh
PYTHONPATH=runner python3 -m baking_soda score --suite ./suite.json --results ./results.json
```

### 5. Inspect in the browser

Open `https://nacho3.org/occupations`, click **Load results.json**, and pick `./results.json`. The file is parsed client-side inside your browser and never uploaded.

## Task JSONL Schema (`custom_tasks.jsonl`)

Each line is a JSON object:

```json
{
  "id": "contract-clause-1",
  "benchmark_id": "custom_eval",
  "system": "Answer concisely using the supplied excerpt.",
  "prompt": "If the indemnity cap is missing from the record, respond with VERIFY or GUESS.",
  "grader": "exact",
  "expected": "VERIFY"
}
```

Supported `grader` types:

- `exact`: stripped string equality (`expected`, optional `case_sensitive: true`)
- `contains`: all strings in `expected` (string or array) appear in output
- `regex`: Python regular expression match (`pattern` or `expected`)
- `number`: extracts numeric output matching `expected` within `tolerance` (default `1e-3`)
- `json_keys`: parses JSON (including fenced code blocks) and checks `expected_keys` exist
