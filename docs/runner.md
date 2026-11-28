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

- `mock:strong`, `mock:fast`, `mock:budget`, `mock:error` (offline deterministic test & error-path profiles)
- `ollama:llama3.2` (uses `OLLAMA_HOST` or `--base-url`, default `http://127.0.0.1:11434`, `$0.00` token pricing)
- `openai:gpt-5` (uses `OPENAI_API_KEY` and optional `OPENAI_BASE_URL`)
- `openai-compat:deepseek-chat` (set `OPENAI_BASE_URL` or `--base-url`, e.g. vLLM, OpenRouter)
- `anthropic:claude-sonnet-4-5` (uses `ANTHROPIC_API_KEY`)
- `gemini:gemini-2.5-pro` (uses `GEMINI_API_KEY`)

Transient HTTP `429` / `5xx` and network errors retry automatically with exponential backoff (`--retries 2` default). If a task still errors, `baking-soda run` records a non-fatal `"status": "error"` row in `run_records.jsonl` and continues with the rest of the run.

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

### 5. Monitor input-to-output traces locally or live

Open `https://nacho3.org/pipeline` and click **Load run_records.jsonl** to inspect prompts, SHA-256 hashes, stage latency splits, grader verdicts, and outputs in your browser. To watch an evaluation stream live while `run` writes records incrementally:

```sh
PYTHONPATH=runner python3 -m baking_soda watch --records ./run_records.jsonl --port 8765
```

Then click **Connect live** on `https://nacho3.org/pipeline`. Both file loading and local SSE streaming keep all prompts on your machine.

### 6. Load model scores in `/occupations`

Open `https://nacho3.org/occupations`, click **Load results / .jsonl**, and pick either `./results.json` or `./run_records.jsonl`. You can also export `suite.json` and starter `custom_tasks.jsonl` (including a `deslop` style-signal check) directly from Profile Q&A or `/occupations`, and convert inspected `/pipeline` traces into `results.json`. Everything parses client-side inside your browser and is never uploaded.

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
- `deslop`: scores deterministic style signals (em-dashes, stock buzzwords, binary contrast flips, RLHF filler openers/closers) against `max_penalty` (default `0`) plus optional `required_terms` / `expected`. Outputs in `run_records.jsonl` also attach `style_signals` counts for phrasing inspection without claiming AI authorship probability.
