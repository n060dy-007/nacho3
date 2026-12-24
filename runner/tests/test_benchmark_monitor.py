"""Unit tests for scripts/benchmark_monitor.py."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT_PATH = ROOT / "scripts" / "benchmark_monitor.py"

SPEC = importlib.util.spec_from_file_location("benchmark_monitor", SCRIPT_PATH)
assert SPEC and SPEC.loader
MONITOR = importlib.util.module_from_spec(SPEC)
sys.modules["benchmark_monitor"] = MONITOR
SPEC.loader.exec_module(MONITOR)


def _write_minimal_fixture(root: Path, *, sample: bool = True, weight_sum: float = 1.0, score: float = 82.0, tamper_manifest: bool = False) -> None:
    data_dir = root / "data"
    public_dir = root / "apps" / "web" / "public"
    data_dir.mkdir(parents=True)
    public_dir.mkdir(parents=True)

    benchmarks_doc = {
        "updated": "2026-12-23",
        "benchmarks": [
            {
                "id": "b1",
                "name": "Example Bench",
                "domain": "Reasoning",
                "year": 2026,
                "creator": "Test",
                "status": "Active",
                "measures": "Logic",
                "metric": "accuracy",
                "scale": "0-100",
                "license": "MIT",
                "limitation": "Small set",
                "url": "https://example.org/b1",
            }
        ],
    }
    leaderboard_doc = {
        "sample": sample,
        "updated": "2026-12-23",
        "benchmarks": [{"id": "b1", "name": "Example Bench", "weight": weight_sum}],
        "models": [
            {
                "id": "m1",
                "name": "Model One",
                "provider": "Test",
                "open": True,
                "released": "2026-12",
                "context": 128000,
                "price_in": 0.5,
                "price_out": 1.0,
                "scores": {"b1": score},
            }
        ],
    }
    occupations_doc = {
        "updated": "2026-12-23",
        "taxonomy": "O*NET",
        "occupations": [
            {
                "id": "dev",
                "title": "Developer",
                "weights": {"b1": 100.0},
                "recommendedBenchmarks": [{"id": "b1"}],
            }
        ],
    }
    pipeline_doc = {
        "sample": True,
        "updated": "2026-12-23",
        "suiteName": "smoke",
        "records": [
            {
                "id": "r1",
                "model_id": "m1",
                "task_id": "t1",
                "prompt_sha256": "a" * 64,
                "status": "passed",
                "grader": "exact",
            }
        ],
    }

    files: dict[str, dict[str, object]] = {}
    parts: list[str] = []
    for name, payload in (
        ("data/benchmarks.json", benchmarks_doc),
        ("data/occupations.json", occupations_doc),
        ("data/leaderboard.json", leaderboard_doc),
        ("data/pipeline_sample.json", pipeline_doc),
    ):
        raw = json.dumps(payload, indent=2).encode("utf-8")
        (root / name).write_bytes(raw)
        digest = hashlib.sha256(raw).hexdigest()
        files[name] = {"sha256": digest, "bytes": len(raw)}
        parts.append(f"{name}:{digest}")

    combined = hashlib.sha256("\n".join(parts).encode("utf-8")).hexdigest()
    if tamper_manifest:
        combined = "0" * 64
    (public_dir / "monitor-manifest.json").write_text(
        json.dumps({"schemaVersion": 1, "datasetSha256": combined, "files": files}),
        encoding="utf-8",
    )


class BenchmarkMonitorTests(unittest.TestCase):
    def test_live_repository_passes_with_zero_errors(self) -> None:
        report = MONITOR.run_monitor(ROOT)
        self.assertTrue(report["ok"], f"Unexpected monitor errors: {report['errors']}")
        self.assertEqual(report["errors"], [])

    def test_catches_weight_sum_and_out_of_range_score(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _write_minimal_fixture(root, weight_sum=0.75, score=105.0)
            report = MONITOR.run_monitor(root, skip_canary=True)
            checks = {err["check"] for err in report["errors"]}
            self.assertIn("weights", checks)
            self.assertIn("scores", checks)

    def test_requires_provenance_when_sample_false(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _write_minimal_fixture(root, sample=False)
            report = MONITOR.run_monitor(root, skip_canary=True)
            checks = {err["check"] for err in report["errors"]}
            self.assertIn("provenance", checks)

    def test_catches_manifest_hash_drift(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            _write_minimal_fixture(root, tamper_manifest=True)
            report = MONITOR.run_monitor(root, skip_canary=True)
            checks = {err["check"] for err in report["errors"]}
            self.assertIn("manifest", checks)


if __name__ == "__main__":
    unittest.main()
