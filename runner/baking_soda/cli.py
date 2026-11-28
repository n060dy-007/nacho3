"""CLI commands for the Baking Soda open-source personal benchmark runner."""

from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
import json
from pathlib import Path
import sys
import time
from typing import Any, Mapping, Sequence

from .graders import analyze_style_signals, grade_response
from .providers import call_provider, compute_prompt_sha256, parse_model_spec
from .scoring import build_results_payload, format_score_table, normalize_weights, score_models
from .watch import create_watch_server


def find_repo_root(start: Path | None = None) -> Path:
    """Locate repository root containing data/occupations.json and data/leaderboard.json."""
    cur = (start or Path.cwd()).resolve()
    for candidate in [cur, *cur.parents]:
        if (candidate / "data" / "occupations.json").is_file() and (candidate / "data" / "leaderboard.json").is_file():
            return candidate
    fallback = Path(__file__).resolve().parents[2]
    if (fallback / "data" / "occupations.json").is_file():
        return fallback
    raise FileNotFoundError("Could not locate repository data/ directory.")


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _starter_tasks_for_occupation(occupation: Mapping[str, Any]) -> list[dict[str, Any]]:
    title = str(occupation["title"])
    role_id = str(occupation["id"])
    return [
        {
            "id": f"{role_id}-json",
            "benchmark_id": "custom_eval",
            "system": f"You assist a {title}. Return strict JSON only.",
            "prompt": f"Return a JSON object with keys 'summary', 'risks', and 'next_action' for a routine {title} task review.",
            "grader": "json_keys",
            "expected_keys": ["summary", "risks", "next_action"],
        },
        {
            "id": f"{role_id}-check",
            "benchmark_id": "custom_eval",
            "system": f"Be concise and factual for a {title}.",
            "prompt": "If a required source record is missing, what exact word should you output first: VERIFY or GUESS?",
            "grader": "exact",
            "expected": "VERIFY",
        },
        {
            "id": f"{role_id}-ratio",
            "benchmark_id": "custom_eval",
            "system": "Answer with the final numeric calculation included clearly.",
            "prompt": "A team processes 240 items per day and automates 25% of them. How many items stay manual?",
            "grader": "number",
            "expected": 180,
            "tolerance": 0.01,
        },
        {
            "id": f"{role_id}-deslop",
            "benchmark_id": "ifeval",
            "system": f"Write plain factual prose for a {title}. Avoid filler openers, stock slogans, and em-dashes.",
            "prompt": f"Write a crisp two-sentence status note for a {title} listing two completed checks and one open blocker. Include the phrase '{title}'.",
            "grader": "deslop",
            "max_penalty": 0,
            "required_terms": [title],
        },
    ]


def cmd_list_occupations(data_dir: Path) -> int:
    occ_data = _load_json(data_dir / "occupations.json")
    for occ in occ_data["occupations"]:
        print(f"{occ['id']:<22} {occ['soc']:<12} {occ['title']} ({occ['family']})")
    return 0


def cmd_init(data_dir: Path, occupation_id: str, out_suite: Path, out_tasks: Path | None) -> int:
    occ_data = _load_json(data_dir / "occupations.json")
    lb_data = _load_json(data_dir / "leaderboard.json")
    dir_data = _load_json(data_dir / "benchmarks.json")

    occ = next((o for o in occ_data["occupations"] if o["id"] == occupation_id), None)
    if occ is None:
        raise SystemExit(f"Unknown occupation '{occupation_id}'. Run list-occupations to inspect valid IDs.")

    dir_by_id = {b["id"]: b for b in dir_data["benchmarks"]}
    shares = normalize_weights(occ["weights"], lb_data["benchmarks"])
    suite_items: list[dict[str, Any]] = []
    for b in lb_data["benchmarks"]:
        share = shares.get(b["id"], 0.0)
        if share <= 0:
            continue
        dir_entry = dir_by_id.get(b.get("directoryId", ""), {})
        suite_items.append(
            {
                "id": b.get("directoryId", b["id"]),
                "scoreKey": b["id"],
                "name": dir_entry.get("name", b["name"]),
                "metric": dir_entry.get("metric", b.get("metric", "score")),
                "weight": round(share, 4),
                "harness": dir_entry.get("harness"),
                "url": dir_entry.get("url", "https://nacho3.org/benchmarks"),
            }
        )

    suite_payload = {
        "name": f"{occ['id']}-suite",
        "occupation": occ["title"],
        "soc": occ["soc"],
        "created": date.today().isoformat(),
        "benchmarks": suite_items,
    }
    out_suite.parent.mkdir(parents=True, exist_ok=True)
    out_suite.write_text(json.dumps(suite_payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote suite -> {out_suite}")

    if out_tasks is not None:
        out_tasks.parent.mkdir(parents=True, exist_ok=True)
        tasks = _starter_tasks_for_occupation(occ)
        lines = [json.dumps(t) for t in tasks]
        out_tasks.write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"Wrote {len(tasks)} starter tasks -> {out_tasks}")
    return 0


def _suite_weights_map(suite_payload: Mapping[str, Any], benchmarks: Sequence[Mapping[str, Any]]) -> dict[str, float]:
    by_dir_id = {str(b.get("directoryId")): str(b["id"]) for b in benchmarks if b.get("directoryId")}
    by_id = {str(b["id"]): str(b["id"]) for b in benchmarks}
    weights: dict[str, float] = {}
    for entry in suite_payload.get("benchmarks", []):
        w = float(entry.get("weight", 0.0) or 0.0)
        if w <= 0:
            continue
        key = str(entry.get("scoreKey") or by_dir_id.get(str(entry.get("id")), "") or by_id.get(str(entry.get("id")), entry.get("id", "")))
        if key:
            weights[key] = w
    return weights


def cmd_score(data_dir: Path, suite_path: Path, results_path: Path, fmt: str) -> int:
    suite = _load_json(suite_path)
    results = _load_json(results_path)
    benchmarks = results.get("benchmarks") or _load_json(data_dir / "leaderboard.json")["benchmarks"]
    weights = _suite_weights_map(suite, benchmarks)
    ranked = score_models(results["models"], benchmarks, weights)
    if fmt == "json":
        print(json.dumps(ranked, indent=2))
    else:
        occ_name = suite.get("occupation") or suite.get("name") or "Personal suite"
        print(f"Suite: {occ_name}")
        print(format_score_table(ranked))
    return 0


def cmd_run(
    data_dir: Path,
    suite_path: Path,
    tasks_path: Path,
    model_specs: Sequence[str],
    out_results: Path,
    records_path: Path | None,
    base_results_path: Path | None,
    base_url: str | None,
    temperature: float,
    seed: int,
    retries: int = 2,
) -> int:
    suite = _load_json(suite_path)
    tasks = [json.loads(line) for line in tasks_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not tasks:
        raise SystemExit(f"No tasks found in {tasks_path}")

    benchmarks: list[dict[str, Any]] = []
    models: list[dict[str, Any]] = []
    if base_results_path is not None and base_results_path.is_file():
        base_data = _load_json(base_results_path)
        benchmarks = [dict(b) for b in base_data.get("benchmarks", [])]
        models = [dict(m) for m in base_data.get("models", [])]

    bench_ids = {str(b["id"]) for b in benchmarks}
    task_bench_ids: list[str] = []
    for t in tasks:
        bid = str(t.get("benchmark_id", "custom_eval")).strip() or "custom_eval"
        if bid not in task_bench_ids:
            task_bench_ids.append(bid)
        if bid not in bench_ids:
            bench_ids.add(bid)
            benchmarks.append(
                {
                    "id": bid,
                    "name": "Custom Local Tasks" if bid == "custom_eval" else bid,
                    "short": "Custom" if bid == "custom_eval" else bid[:14],
                    "category": "Custom",
                    "description": "Local task suite evaluated by Baking Soda runner.",
                    "metric": "pass %",
                    "weight": 0.25,
                    "source": str(tasks_path.name),
                }
            )

    records_fh = None
    if records_path is not None:
        records_path.parent.mkdir(parents=True, exist_ok=True)
        records_fh = records_path.open("w", encoding="utf-8")

    run_records: list[dict[str, Any]] = []
    try:
        for raw_spec in model_specs:
            spec = parse_model_spec(raw_spec)
            per_bench: dict[str, list[bool]] = {bid: [] for bid in task_bench_ids}
            model_version = spec.model

            for task in tasks:
                bid = str(task.get("benchmark_id", "custom_eval")).strip() or "custom_eval"
                system_text = str(task.get("system", ""))
                prompt_text = str(task.get("prompt", ""))
                pre_t0 = time.perf_counter()
                prompt_sha = compute_prompt_sha256(prompt_text, system_text)
                preprocess_ms = round((time.perf_counter() - pre_t0) * 1000.0, 2)

                call_t0 = time.perf_counter()
                try:
                    resp = call_provider(
                        spec,
                        task,
                        base_url=base_url,
                        temperature=temperature,
                        seed=seed,
                        max_retries=retries,
                    )
                    model_version = resp.model_version
                    grade_t0 = time.perf_counter()
                    passed, reason = grade_response(resp.text, task)
                    style_signals = analyze_style_signals(resp.text)
                    grade_ms = round((time.perf_counter() - grade_t0) * 1000.0, 2)
                    status = "passed" if passed else "failed"
                    output_text = resp.text
                    in_tok = resp.input_tokens
                    out_tok = resp.output_tokens
                    inference_ms = round(float(resp.latency_ms), 2)
                except Exception as exc:
                    print(
                        f"WARN [{spec.model_id}:{task.get('id')}]: {exc}",
                        file=sys.stderr,
                    )
                    passed = False
                    status = "error"
                    reason = f"provider error: {str(exc)[:220]}"
                    output_text = ""
                    style_signals = analyze_style_signals("")
                    in_tok = 0
                    out_tok = 0
                    inference_ms = round((time.perf_counter() - call_t0) * 1000.0, 2)
                    grade_ms = 0.0

                per_bench[bid].append(passed)
                total_ms = round(preprocess_ms + inference_ms + grade_ms, 2)
                tps = round(out_tok / (inference_ms / 1000.0), 1) if inference_ms > 0 and out_tok > 0 else 0.0
                cost_usd = (in_tok / 1_000_000.0) * spec.price_in + (out_tok / 1_000_000.0) * spec.price_out

                raw_expected = task.get("expected_keys") if task.get("expected_keys") is not None else task.get("expected", task.get("pattern", ""))
                expected_str = raw_expected if isinstance(raw_expected, str) else json.dumps(raw_expected)
                record = {
                    "id": f"{spec.model_id}:{task.get('id')}:{len(run_records) + 1}",
                    "model_id": spec.model_id,
                    "model_name": f"{spec.model} ({spec.provider})",
                    "provider": spec.provider,
                    "model_version": model_version,
                    "benchmark_id": bid,
                    "task_id": task.get("id"),
                    "system": system_text,
                    "prompt": prompt_text,
                    "grader": str(task.get("grader", "exact")),
                    "expected": expected_str,
                    "prompt_sha256": prompt_sha,
                    "temperature": temperature,
                    "seed": seed,
                    "passed": passed,
                    "status": status,
                    "reason": reason,
                    "input_tokens": in_tok,
                    "output_tokens": out_tok,
                    "latency_ms": total_ms,
                    "tokens_per_sec": tps,
                    "cost_usd": round(cost_usd, 6),
                    "output": output_text,
                    "style_signals": style_signals,
                    "stages": {
                        "preprocess_ms": preprocess_ms,
                        "inference_ms": inference_ms,
                        "grade_ms": grade_ms,
                    },
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
                run_records.append(record)
                if records_fh is not None:
                    records_fh.write(json.dumps(record) + "\n")
                    records_fh.flush()

            score_map = {
                bid: round((sum(1 for x in vals if x) / len(vals)) * 100.0, 1)
                for bid, vals in per_bench.items()
                if vals
            }

            models.append(
                {
                    "id": spec.model_id,
                    "name": f"{spec.model} ({spec.provider})",
                    "provider": spec.provider,
                    "open": spec.open_weights,
                    "released": date.today().isoformat()[:7],
                    "context": spec.context,
                    "price_in": spec.price_in,
                    "price_out": spec.price_out,
                    "scores": score_map,
                }
            )
    finally:
        if records_fh is not None:
            records_fh.close()

    payload = build_results_payload(
        models,
        benchmarks,
        suite_name=str(suite.get("name", "local-suite")),
        record_count=len(run_records),
        sample=False,
    )
    out_results.parent.mkdir(parents=True, exist_ok=True)
    out_results.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote results ({len(models)} models, {len(run_records)} records) -> {out_results}")

    if records_path is not None:
        print(f"Wrote run records -> {records_path}")
    return 0


def cmd_watch(records_path: Path, host: str, port: int) -> int:
    server = create_watch_server(records_path, host=host, port=port)
    bound_host, bound_port = server.server_address[:2]
    print(f"Streaming {records_path} on http://{bound_host}:{bound_port} (Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped watch server.")
    finally:
        server.server_close()
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="baking-soda", description="Baking Soda personal benchmark runner")
    parser.add_argument("--data-dir", type=Path, default=None, help="Path to repo data/ directory")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("list-occupations", help="List O*NET occupation IDs")

    p_init = sub.add_parser("init", help="Create a suite.json and starter custom_tasks.jsonl for an occupation")
    p_init.add_argument("--occupation", required=True, help="Occupation ID from list-occupations")
    p_init.add_argument("--out", type=Path, required=True, help="Output suite.json path")
    p_init.add_argument("--tasks", type=Path, default=None, help="Optional starter custom_tasks.jsonl path")

    p_run = sub.add_parser("run", help="Run tasks against one or more models and output results.json")
    p_run.add_argument("--suite", type=Path, required=True, help="Input suite.json path")
    p_run.add_argument("--tasks", type=Path, required=True, help="Input tasks JSONL path")
    p_run.add_argument("--model", dest="models", action="append", required=True, help="Model spec provider:model")
    p_run.add_argument("--out", type=Path, required=True, help="Output results.json path")
    p_run.add_argument("--records", type=Path, default=None, help="Optional output run_records.jsonl path")
    p_run.add_argument("--base-results", type=Path, default=None, help="Optional base leaderboard/results JSON")
    p_run.add_argument("--base-url", default=None, help="Custom base URL for openai-compat or ollama providers")
    p_run.add_argument("--temperature", type=float, default=0.0, help="Sampling temperature (default 0.0)")
    p_run.add_argument("--seed", type=int, default=42, help="Sampling seed (default 42)")
    p_run.add_argument("--retries", type=int, default=2, help="Transient retry attempts per request (default 2)")

    p_score = sub.add_parser("score", help="Score a results JSON against a suite.json file")
    p_score.add_argument("--suite", type=Path, required=True, help="Input suite.json path")
    p_score.add_argument("--results", type=Path, default=None, help="Results JSON (default data/leaderboard.json)")
    p_score.add_argument("--format", choices=["table", "json"], default="table")

    p_watch = sub.add_parser("watch", help="Serve live run_records.jsonl telemetry over HTTP + SSE")
    p_watch.add_argument("--records", type=Path, required=True, help="Path to run_records.jsonl")
    p_watch.add_argument("--host", default="127.0.0.1", help="Bind address (default 127.0.0.1)")
    p_watch.add_argument("--port", type=int, default=8765, help="Port (default 8765)")
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)
    data_dir = args.data_dir if args.data_dir is not None else (find_repo_root() / "data")

    if args.command == "list-occupations":
        return cmd_list_occupations(data_dir)
    if args.command == "init":
        return cmd_init(data_dir, args.occupation, args.out, args.tasks)
    if args.command == "run":
        return cmd_run(
            data_dir,
            args.suite,
            args.tasks,
            args.models,
            args.out,
            args.records,
            args.base_results,
            args.base_url,
            args.temperature,
            args.seed,
            args.retries,
        )
    if args.command == "score":
        results_path = args.results if args.results is not None else (data_dir / "leaderboard.json")
        return cmd_score(data_dir, args.suite, results_path, args.format)
    if args.command == "watch":
        return cmd_watch(args.records, args.host, args.port)
    parser.print_help(sys.stderr)
    return 2
