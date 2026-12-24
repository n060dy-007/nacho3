#!/usr/bin/env python3
"""Deterministic benchmark integrity, parity, provenance, and live-endpoint monitor."""

from __future__ import annotations

import argparse
import contextlib
import datetime as dt
import hashlib
import io
import json
import re
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

TRACKED_DATA_FILES = (
    "data/benchmarks.json",
    "data/occupations.json",
    "data/leaderboard.json",
    "data/pipeline_sample.json",
)

EXPECTED_GRADERS = ("exact", "contains", "regex", "number", "json_keys", "deslop")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
URL_RE = re.compile(r"^https?://[^\s]+$")
REQUIRED_PROVENANCE_KEYS = ("model_version", "prompt_sha256", "seed", "recorded_at")
FORBIDDEN_LEAK_MARKERS = (
    "gpqa_diamond_question",
    "canary_heldout_answer",
    "heldout_private_split",
    "correct_answer_plain_text",
)
LIVE_PATHS = (
    "/api/health",
    "/api/monitor",
    "/monitor-manifest.json",
    "/occupations",
    "/benchmarks",
    "/pipeline",
    "/status",
    "/privacy",
)


def _sha256_bytes(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _load_json(path: Path, errors: list[dict[str, str]], label: str) -> dict[str, Any] | None:
    if not path.is_file():
        errors.append({"check": "files", "target": label, "message": f"Missing required file: {label}"})
        return None
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        errors.append({"check": "json", "target": label, "message": f"Invalid JSON: {exc.msg}"})
        return None
    if not isinstance(parsed, dict):
        errors.append({"check": "schema", "target": label, "message": "Top-level JSON value must be an object."})
        return None
    return parsed


def _check_freshness(updated: Any, label: str, max_age_days: int, warnings: list[dict[str, str]], errors: list[dict[str, str]]) -> None:
    if not isinstance(updated, str) or not DATE_RE.match(updated):
        errors.append({"check": "schema", "target": label, "message": f"Invalid 'updated' date: {updated!r}"})
        return
    try:
        parsed = dt.date.fromisoformat(updated)
    except ValueError:
        errors.append({"check": "schema", "target": label, "message": f"Unparseable 'updated' date: {updated!r}"})
        return
    age_days = (dt.date.today() - parsed).days
    if age_days > max_age_days:
        warnings.append(
            {
                "check": "freshness",
                "target": label,
                "message": f"Dataset date {updated} is {age_days} days old (threshold {max_age_days}d).",
            }
        )


def _check_benchmarks(doc: dict[str, Any], errors: list[dict[str, str]]) -> set[str]:
    entries = doc.get("benchmarks")
    if not isinstance(entries, list) or not entries:
        errors.append({"check": "schema", "target": "data/benchmarks.json", "message": "Missing non-empty 'benchmarks' list."})
        return set()

    ids: set[str] = set()
    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append({"check": "schema", "target": "data/benchmarks.json", "message": f"Entry {idx} is not an object."})
            continue
        bid = entry.get("id")
        if not isinstance(bid, str) or not bid.strip():
            errors.append({"check": "schema", "target": "data/benchmarks.json", "message": f"Entry {idx} missing id."})
            continue
        if bid in ids:
            errors.append({"check": "schema", "target": "data/benchmarks.json", "message": f"Duplicate benchmark id '{bid}'."})
        ids.add(bid)

        url = entry.get("url")
        if not isinstance(url, str) or not URL_RE.match(url):
            errors.append({"check": "schema", "target": f"benchmarks:{bid}", "message": f"Invalid url: {url!r}"})
        for req in ("name", "domain", "status", "license"):
            val = entry.get(req)
            if not isinstance(val, str) or not val.strip():
                errors.append({"check": "schema", "target": f"benchmarks:{bid}", "message": f"Missing '{req}'."})
    return ids


def _check_leaderboard(
    doc: dict[str, Any],
    errors: list[dict[str, str]],
    warnings: list[dict[str, str]],
    max_age_days: int,
) -> set[str]:
    _check_freshness(doc.get("updated"), "data/leaderboard.json", max_age_days, warnings, errors)
    is_sample = doc.get("sample")
    if not isinstance(is_sample, bool):
        errors.append({"check": "schema", "target": "data/leaderboard.json", "message": "'sample' must be a boolean."})

    benchmarks = doc.get("benchmarks")
    models = doc.get("models")
    if not isinstance(benchmarks, list) or not benchmarks:
        errors.append({"check": "schema", "target": "data/leaderboard.json", "message": "Missing non-empty 'benchmarks' list."})
        return set()
    if not isinstance(models, list) or not models:
        errors.append({"check": "schema", "target": "data/leaderboard.json", "message": "Missing non-empty 'models' list."})
        return set()

    bench_ids: set[str] = set()
    weight_sum = 0.0
    for b in benchmarks:
        if not isinstance(b, dict):
            continue
        bid = str(b.get("id", "")).strip()
        if not bid or bid in bench_ids:
            errors.append({"check": "schema", "target": "data/leaderboard.json", "message": f"Invalid/duplicate benchmark id '{bid}'."})
            continue
        bench_ids.add(bid)
        w = b.get("weight")
        if not isinstance(w, (int, float)) or w < 0:
            errors.append({"check": "weights", "target": f"leaderboard:{bid}", "message": f"Invalid weight: {w!r}"})
        else:
            weight_sum += float(w)

    if abs(weight_sum - 1.0) > 1e-3:
        errors.append(
            {
                "check": "weights",
                "target": "data/leaderboard.json",
                "message": f"Default benchmark weights sum to {weight_sum:.6f} (expected 1.0).",
            }
        )

    model_ids: set[str] = set()
    for m in models:
        if not isinstance(m, dict):
            continue
        mid = str(m.get("id", "")).strip()
        if not mid or mid in model_ids:
            errors.append({"check": "schema", "target": "data/leaderboard.json", "message": f"Invalid/duplicate model id '{mid}'."})
            continue
        model_ids.add(mid)

        for price_key in ("price_in", "price_out"):
            price = m.get(price_key)
            if not isinstance(price, (int, float)) or price < 0:
                errors.append({"check": "schema", "target": f"model:{mid}", "message": f"Invalid {price_key}: {price!r}"})

        ctx = m.get("context")
        if not isinstance(ctx, (int, float)) or ctx <= 0:
            errors.append({"check": "schema", "target": f"model:{mid}", "message": f"Invalid context: {ctx!r}"})

        scores = m.get("scores")
        if not isinstance(scores, dict) or not scores:
            errors.append({"check": "scores", "target": f"model:{mid}", "message": "Missing scores map."})
            continue
        for k, v in scores.items():
            if not isinstance(v, (int, float)) or v < 0 or v > 100:
                errors.append({"check": "scores", "target": f"model:{mid}:{k}", "message": f"Score out of [0, 100]: {v!r}"})

        if is_sample is False:
            prov = m.get("provenance")
            if not isinstance(prov, dict):
                errors.append(
                    {
                        "check": "provenance",
                        "target": f"model:{mid}",
                        "message": "Non-sample leaderboard entry missing 'provenance' object.",
                    }
                )
            else:
                for key in REQUIRED_PROVENANCE_KEYS:
                    if key not in prov or prov[key] in (None, ""):
                        errors.append(
                            {
                                "check": "provenance",
                                "target": f"model:{mid}",
                                "message": f"Provenance missing required field '{key}'.",
                            }
                        )

    return bench_ids


def _check_occupations(
    doc: dict[str, Any],
    leaderboard_bench_ids: set[str],
    directory_bench_ids: set[str],
    errors: list[dict[str, str]],
) -> None:
    entries = doc.get("occupations")
    if not isinstance(entries, list) or not entries:
        errors.append({"check": "schema", "target": "data/occupations.json", "message": "Missing non-empty 'occupations' list."})
        return

    seen: set[str] = set()
    for occ in entries:
        if not isinstance(occ, dict):
            continue
        oid = str(occ.get("id", "")).strip()
        if not oid or oid in seen:
            errors.append({"check": "schema", "target": "data/occupations.json", "message": f"Invalid/duplicate occupation id '{oid}'."})
            continue
        seen.add(oid)

        weights = occ.get("weights")
        if not isinstance(weights, dict) or not weights:
            errors.append({"check": "weights", "target": f"occupation:{oid}", "message": "Missing weights map."})
            continue

        total = 0.0
        for bid, w in weights.items():
            if leaderboard_bench_ids and bid not in leaderboard_bench_ids:
                errors.append(
                    {
                        "check": "weights",
                        "target": f"occupation:{oid}",
                        "message": f"Weight references unknown leaderboard benchmark '{bid}'.",
                    }
                )
            if not isinstance(w, (int, float)) or w < 0:
                errors.append({"check": "weights", "target": f"occupation:{oid}:{bid}", "message": f"Invalid weight: {w!r}"})
            else:
                total += float(w)

        if abs(total - 100.0) > 1e-2:
            errors.append(
                {
                    "check": "weights",
                    "target": f"occupation:{oid}",
                    "message": f"Occupation weights sum to {total:.4f} (expected 100.0).",
                }
            )

        recs = occ.get("recommendedBenchmarks")
        if isinstance(recs, list) and directory_bench_ids:
            for ref in recs:
                ref_id = ref.get("id") if isinstance(ref, dict) else ref
                if isinstance(ref_id, str) and ref_id not in directory_bench_ids:
                    errors.append(
                        {
                            "check": "refs",
                            "target": f"occupation:{oid}",
                            "message": f"recommendedBenchmarks references unknown directory id '{ref_id}'.",
                        }
                    )


def _check_pipeline_sample(doc: dict[str, Any], errors: list[dict[str, str]]) -> None:
    records = doc.get("records")
    if not isinstance(records, list) or not records:
        errors.append({"check": "schema", "target": "data/pipeline_sample.json", "message": "Missing non-empty 'records' list."})
        return
    for idx, rec in enumerate(records):
        if not isinstance(rec, dict):
            errors.append({"check": "schema", "target": "data/pipeline_sample.json", "message": f"Record {idx} is not an object."})
            continue
        for key in ("id", "model_id", "task_id", "prompt_sha256", "status", "grader"):
            if not isinstance(rec.get(key), str) or not str(rec.get(key)).strip():
                errors.append({"check": "schema", "target": f"pipeline:{idx}", "message": f"Record missing '{key}'."})


def _check_contamination(root: Path, errors: list[dict[str, str]]) -> None:
    for rel in TRACKED_DATA_FILES:
        path = root / rel
        if not path.is_file():
            continue
        low = path.read_text(encoding="utf-8").lower()
        for marker in FORBIDDEN_LEAK_MARKERS:
            if marker in low:
                errors.append(
                    {
                        "check": "contamination",
                        "target": rel,
                        "message": f"Forbidden held-out/leak marker detected: '{marker}'.",
                    }
                )


def _check_manifest(root: Path, errors: list[dict[str, str]]) -> dict[str, Any] | None:
    manifest_path = root / "apps/web/public/monitor-manifest.json"
    manifest = _load_json(manifest_path, errors, "apps/web/public/monitor-manifest.json")
    if manifest is None:
        return None

    files = manifest.get("files")
    if not isinstance(files, dict):
        errors.append({"check": "manifest", "target": "monitor-manifest.json", "message": "Missing 'files' object."})
        return manifest

    digest_parts: list[str] = []
    for rel in TRACKED_DATA_FILES:
        disk_path = root / rel
        if not disk_path.is_file():
            continue
        raw = disk_path.read_bytes()
        actual_sha = _sha256_bytes(raw)
        actual_bytes = len(raw)
        digest_parts.append(f"{rel}:{actual_sha}")
        expected = files.get(rel)
        if not isinstance(expected, dict):
            errors.append({"check": "manifest", "target": rel, "message": "Missing entry in monitor-manifest.json."})
            continue
        if expected.get("sha256") != actual_sha or expected.get("bytes") != actual_bytes:
            errors.append(
                {
                    "check": "manifest",
                    "target": rel,
                    "message": "Manifest hash or byte size drifted; run node apps/web/scripts/generate-manifest.mjs.",
                }
            )

    expected_combined = _sha256_bytes("\n".join(digest_parts).encode("utf-8"))
    if manifest.get("datasetSha256") != expected_combined:
        errors.append(
            {
                "check": "manifest",
                "target": "datasetSha256",
                "message": "Combined datasetSha256 drifted; run node apps/web/scripts/generate-manifest.mjs.",
            }
        )
    return manifest


def _check_runner_canary(root: Path, errors: list[dict[str, str]]) -> dict[str, Any]:
    runner_dir = str(root / "runner")
    if runner_dir not in sys.path:
        sys.path.insert(0, runner_dir)
    try:
        from baking_soda.cli import main as runner_main
        from baking_soda.graders import grade_response
    except ImportError as exc:
        errors.append({"check": "canary", "target": "runner", "message": f"Failed to import baking_soda: {exc}"})
        return {"ok": False}

    # Verify all 6 deterministic graders.
    grader_cases = [
        ({"grader": "exact", "expected": "VERIFY"}, "VERIFY"),
        ({"grader": "contains", "expected": ["alpha", "beta"]}, "alpha then beta"),
        ({"grader": "regex", "pattern": r"^\d{3}$"}, "200"),
        ({"grader": "number", "expected": 42.5, "tolerance": 0.01}, "Answer: 42.5"),
        ({"grader": "json_keys", "expected_keys": ["ok", "score"]}, '{"ok": true, "score": 9}'),
        ({"grader": "deslop", "max_penalty": 0}, "Clear answer without filler."),
    ]
    for task, sample in grader_cases:
        passed, detail = grade_response(sample, task)
        if not passed:
            errors.append(
                {
                    "check": "canary",
                    "target": f"grader:{task['grader']}",
                    "message": f"Deterministic grader failed smoke check: {detail}",
                }
            )

    data_dir = root / "data"
    if not (data_dir / "occupations.json").is_file() or not (data_dir / "leaderboard.json").is_file():
        return {"ok": False, "skipped": True}

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        suite_path = tmp_path / "suite.json"
        tasks_path = tmp_path / "tasks.jsonl"
        results_path = tmp_path / "results.json"
        records_path = tmp_path / "records.jsonl"

        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            rc_init = runner_main(
                ["--data-dir", str(data_dir), "init", "--occupation", "software-developer", "--out", str(suite_path), "--tasks", str(tasks_path)]
            )
            rc_run = runner_main(
                [
                    "--data-dir",
                    str(data_dir),
                    "run",
                    "--suite",
                    str(suite_path),
                    "--tasks",
                    str(tasks_path),
                    "--model",
                    "mock:strong",
                    "--model",
                    "mock:fast",
                    "--model",
                    "mock:error",
                    "--out",
                    str(results_path),
                    "--records",
                    str(records_path),
                ]
            )
        if rc_init != 0 or rc_run != 0:
            errors.append({"check": "canary", "target": "runner-cli", "message": f"Runner returned init={rc_init}, run={rc_run}"})
            return {"ok": False}

        records = [json.loads(line) for line in records_path.read_text(encoding="utf-8").splitlines() if line.strip()]
        has_error_trace = any(r.get("status") == "error" for r in records)
        has_sha = all(isinstance(r.get("prompt_sha256"), str) and len(r["prompt_sha256"]) == 64 for r in records)
        if not has_error_trace:
            errors.append({"check": "canary", "target": "runner-cli", "message": "mock:error did not record a non-fatal error trace."})
        if not has_sha:
            errors.append({"check": "canary", "target": "runner-cli", "message": "One or more run records missing 64-char prompt_sha256."})
        return {"ok": has_error_trace and has_sha, "records": len(records), "graders": list(EXPECTED_GRADERS)}


def _check_live(base_url: str, errors: list[dict[str, str]]) -> dict[str, Any]:
    origin = base_url.rstrip("/")
    results: dict[str, Any] = {}
    for path in LIVE_PATHS:
        url = f"{origin}{path}"
        req = urllib.request.Request(url, headers={"user-agent": "baking-soda-monitor/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                status = resp.status
                body = resp.read(65536).decode("utf-8", errors="replace") if path.startswith("/api/") else ""
                results[path] = {"status": status, "ok": status == 200}
                if status != 200:
                    errors.append({"check": "live", "target": path, "message": f"Expected HTTP 200 from {url}, got {status}."})
                elif path == "/api/health":
                    payload = json.loads(body)
                    if payload.get("status") not in {"ok", "warn"}:
                        errors.append({"check": "live", "target": path, "message": f"Unhealthy /api/health payload: {payload}"})
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
            results[path] = {"status": 0, "ok": False, "error": str(exc)}
            errors.append({"check": "live", "target": path, "message": f"Probe failed for {url}: {exc}"})
    return results


def run_monitor(
    root: Path,
    max_age_days: int = 45,
    skip_canary: bool = False,
    check_live: str | None = None,
) -> dict[str, Any]:
    errors: list[dict[str, str]] = []
    warnings: list[dict[str, str]] = []

    benchmarks_doc = _load_json(root / "data/benchmarks.json", errors, "data/benchmarks.json")
    occupations_doc = _load_json(root / "data/occupations.json", errors, "data/occupations.json")
    leaderboard_doc = _load_json(root / "data/leaderboard.json", errors, "data/leaderboard.json")
    pipeline_doc = _load_json(root / "data/pipeline_sample.json", errors, "data/pipeline_sample.json")

    dir_ids = _check_benchmarks(benchmarks_doc, errors) if benchmarks_doc else set()
    lb_ids = _check_leaderboard(leaderboard_doc, errors, warnings, max_age_days) if leaderboard_doc else set()
    if occupations_doc:
        _check_occupations(occupations_doc, lb_ids, dir_ids, errors)
    if pipeline_doc:
        _check_pipeline_sample(pipeline_doc, errors)

    _check_contamination(root, errors)
    manifest = _check_manifest(root, errors)
    canary = {"skipped": True} if skip_canary else _check_runner_canary(root, errors)
    live = _check_live(check_live, errors) if check_live else None

    report: dict[str, Any] = {
        "measurement_state": "COMPLETE",
        "ok": len(errors) == 0,
        "dataset_sha256": manifest.get("datasetSha256") if manifest else None,
        "counts": {
            "benchmarks": len(dir_ids),
            "leaderboard_benchmarks": len(lb_ids),
            "occupations": len(occupations_doc.get("occupations", [])) if occupations_doc else 0,
            "models": len(leaderboard_doc.get("models", [])) if leaderboard_doc else 0,
            "pipeline_sample_records": len(pipeline_doc.get("records", [])) if pipeline_doc else 0,
        },
        "canary": canary,
        "live": live,
        "errors": errors,
        "warnings": warnings,
    }
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify Baking Soda benchmark integrity, manifest, parity, and live edge.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--max-age-days", type=int, default=45)
    parser.add_argument("--skip-canary", action="store_true")
    parser.add_argument("--check-live", default=None, help="Base URL to probe (e.g. https://nacho3.org).")
    parser.add_argument("--json", action="store_true", help="Print structured JSON output.")
    args = parser.parse_args(argv)

    report = run_monitor(
        args.root.resolve(),
        max_age_days=args.max_age_days,
        skip_canary=args.skip_canary,
        check_live=args.check_live,
    )

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(
            f"benchmark_monitor ok={report['ok']} "
            f"errors={len(report['errors'])} "
            f"warnings={len(report['warnings'])} "
            f"dataset_sha256={str(report['dataset_sha256'])[:12]}"
        )
        for err in report["errors"]:
            print(f"ERROR [{err['check']}] {err['target']}: {err['message']}")
        for warn in report["warnings"]:
            print(f"WARN  [{warn['check']}] {warn['target']}: {warn['message']}")

    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
