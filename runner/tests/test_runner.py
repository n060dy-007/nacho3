"""Unit and end-to-end CLI tests for Baking Soda runner."""

from __future__ import annotations

from contextlib import redirect_stderr, redirect_stdout
import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest import mock
import urllib.error
import urllib.request

from baking_soda.cli import find_repo_root, main
from baking_soda.graders import analyze_style_signals, grade_response
from baking_soda.providers import call_provider, parse_model_spec
from baking_soda.scoring import normalize_weights, score_models
from baking_soda.watch import create_watch_server

REPO_ROOT = find_repo_root(Path(__file__).resolve().parent)
DATA_DIR = REPO_ROOT / "data"


class GradersTest(unittest.TestCase):
    def test_exact_grader(self) -> None:
        ok, _ = grade_response(" VERIFY ", {"grader": "exact", "expected": "verify"})
        self.assertTrue(ok)
        fail, _ = grade_response("GUESS", {"grader": "exact", "expected": "VERIFY"})
        self.assertFalse(fail)

    def test_contains_grader(self) -> None:
        ok, _ = grade_response("Use TLS 1.3 with HMAC", {"grader": "contains", "expected": ["tls", "hmac"]})
        self.assertTrue(ok)
        fail, msg = grade_response("Use TLS", {"grader": "contains", "expected": ["tls", "hmac"]})
        self.assertFalse(fail)
        self.assertIn("hmac", msg)

    def test_regex_grader(self) -> None:
        ok, _ = grade_response("SOC 23-1011.00 confirmed", {"grader": "regex", "pattern": r"\d{2}-\d{4}\.\d{2}"})
        self.assertTrue(ok)
        fail, _ = grade_response("none", {"grader": "regex", "pattern": r"^\d+$"})
        self.assertFalse(fail)

    def test_number_grader(self) -> None:
        ok, _ = grade_response("Total cost is $1,250.50 USD.", {"grader": "number", "expected": 1250.5, "tolerance": 0.01})
        self.assertTrue(ok)
        fail, _ = grade_response("Total is 99", {"grader": "number", "expected": 100, "tolerance": 0.1})
        self.assertFalse(fail)

    def test_json_keys_grader_with_fenced_block(self) -> None:
        text = "Here you go:\n```json\n{\"summary\": \"ok\", \"risks\": [], \"next_action\": \"ship\"}\n```"
        ok, _ = grade_response(
            text,
            {"grader": "json_keys", "expected_keys": ["summary", "risks", "next_action"]},
        )
        self.assertTrue(ok)
        fail, _ = grade_response("{\"summary\": \"ok\"}", {"grader": "json_keys", "expected_keys": ["risks"]})
        self.assertFalse(fail)

    def test_deslop_grader_and_style_signals(self) -> None:
        clean = "Section 9.1(b) caps IP indemnification at 2x annual fees."
        ok, ok_msg = grade_response(clean, {"grader": "deslop", "required_terms": ["Section 9.1(b)"]})
        self.assertTrue(ok)
        self.assertIn("0 style signals", ok_msg)

        sloppy = "Certainly! It's not just a cap\u2014it's a comprehensive framework in Section 9.1(b). In conclusion, let that sink in."
        sig = analyze_style_signals(sloppy)
        self.assertEqual(sig["em_dashes"], 1)
        self.assertEqual(sig["buzzwords"], 1)
        self.assertEqual(sig["binary_contrasts"], 1)
        self.assertEqual(sig["rlhf_openers"], 3)
        self.assertGreater(sig["penalty"], 50)

        fail, fail_msg = grade_response(sloppy, {"grader": "deslop", "max_penalty": 10})
        self.assertFalse(fail)
        self.assertIn("style penalty", fail_msg)

        miss, miss_msg = grade_response("Verified summary only.", {"grader": "deslop", "required_terms": ["Section 9.1(b)"]})
        self.assertFalse(miss)
        self.assertIn("missing required terms", miss_msg)


class ScoringParityTest(unittest.TestCase):
    def test_matches_ts_engine_across_occupations(self) -> None:
        lb = json.loads((DATA_DIR / "leaderboard.json").read_text(encoding="utf-8"))
        occs = json.loads((DATA_DIR / "occupations.json").read_text(encoding="utf-8"))["occupations"]
        by_id = {o["id"]: o for o in occs}

        dev_ranked = score_models(lb["models"], lb["benchmarks"], by_id["software-developer"]["weights"])
        self.assertEqual(dev_ranked[0]["id"], "claude-sonnet-4-5")
        self.assertEqual(dev_ranked[0]["rank_delta"], 3)

        lawyer_ranked = score_models(lb["models"], lb["benchmarks"], by_id["lawyer"]["weights"])
        self.assertEqual(lawyer_ranked[0]["id"], "gemini-2-5-pro")
        self.assertEqual(lawyer_ranked[0]["rank_delta"], 2)

        physician_ranked = score_models(lb["models"], lb["benchmarks"], by_id["physician"]["weights"])
        self.assertEqual(physician_ranked[0]["id"], "gpt-5")
        self.assertEqual(physician_ranked[0]["rank_delta"], 0)

        norm = normalize_weights(by_id["lawyer"]["weights"], lb["benchmarks"])
        self.assertAlmostEqual(sum(norm.values()), 1.0, places=6)


class CliEndToEndTest(unittest.TestCase):
    def test_init_run_and_score_end_to_end(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            suite_path = tmp_path / "suite.json"
            tasks_path = tmp_path / "custom_tasks.jsonl"
            results_path = tmp_path / "results.json"
            records_path = tmp_path / "run_records.jsonl"

            rc = main(
                [
                    "--data-dir",
                    str(DATA_DIR),
                    "init",
                    "--occupation",
                    "lawyer",
                    "--out",
                    str(suite_path),
                    "--tasks",
                    str(tasks_path),
                ]
            )
            self.assertEqual(rc, 0)
            self.assertTrue(suite_path.is_file())
            self.assertTrue(tasks_path.is_file())

            rc = main(
                [
                    "--data-dir",
                    str(DATA_DIR),
                    "run",
                    "--suite",
                    str(suite_path),
                    "--tasks",
                    str(tasks_path),
                    "--model",
                    "mock:strong",
                    "--model",
                    "mock:fast",
                    "--out",
                    str(results_path),
                    "--records",
                    str(records_path),
                ]
            )
            self.assertEqual(rc, 0)
            results = json.loads(results_path.read_text(encoding="utf-8"))
            self.assertEqual(results["sample"], False)
            self.assertEqual(len(results["models"]), 2)
            self.assertEqual(results["meta"]["recordCount"], 8)
            self.assertIn("custom_eval", results["models"][0]["scores"])

            records = [json.loads(line) for line in records_path.read_text(encoding="utf-8").splitlines() if line]
            self.assertEqual(len(records), 8)
            self.assertTrue(any(r["grader"] == "deslop" for r in records))
            self.assertEqual(len(records[0]["prompt_sha256"]), 64)
            self.assertIn("stages", records[0])
            self.assertIn("inference_ms", records[0]["stages"])
            self.assertGreater(len(records[0]["prompt"]), 0)
            self.assertIn(records[0]["status"], ("passed", "failed"))
            self.assertIn("style_signals", records[0])
            self.assertIn("penalty", records[0]["style_signals"])

            server = create_watch_server(records_path, host="127.0.0.1", port=0)
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                port = server.server_address[1]
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    self.assertEqual(resp.headers.get("Access-Control-Allow-Origin"), "*")
                    health = json.loads(resp.read().decode("utf-8"))
                    self.assertEqual(health["ok"], True)
                    self.assertEqual(health["records"], 8)

                with urllib.request.urlopen(f"http://127.0.0.1:{port}/records", timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    payload = json.loads(resp.read().decode("utf-8"))
                    self.assertEqual(len(payload["records"]), 8)
            finally:
                server.shutdown()
                server.server_close()

            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = main(
                    [
                        "--data-dir",
                        str(DATA_DIR),
                        "score",
                        "--suite",
                        str(suite_path),
                        "--results",
                        str(DATA_DIR / "leaderboard.json"),
                    ]
                )
            self.assertEqual(rc, 0)
            self.assertIn("Gemini 2.5 Pro", buf.getvalue())

    def test_ollama_shorthand_retry_and_nonfatal_error_trace(self) -> None:
        spec = parse_model_spec("ollama:llama3.2")
        self.assertTrue(spec.open_weights)
        self.assertEqual(spec.price_in, 0.0)
        self.assertEqual(spec.price_out, 0.0)

        class FakeResp:
            def __init__(self, body: dict[str, object]) -> None:
                self._raw = json.dumps(body).encode("utf-8")

            def read(self) -> bytes:
                return self._raw

            def __enter__(self) -> "FakeResp":
                return self

            def __exit__(self, *args: object) -> None:
                return None

        calls = {"n": 0}

        def fake_urlopen(req: urllib.request.Request, timeout: int = 120) -> FakeResp:
            calls["n"] += 1
            if calls["n"] == 1:
                raise urllib.error.HTTPError(req.full_url, 429, "rate limited", {}, None)  # type: ignore[arg-type]
            return FakeResp(
                {
                    "model": "llama3.2",
                    "choices": [{"message": {"content": "VERIFY"}}],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 2},
                }
            )

        with (
            mock.patch("urllib.request.urlopen", side_effect=fake_urlopen),
            mock.patch("time.sleep", return_value=None) as sleep_mock,
        ):
            resp = call_provider(spec, {"prompt": "check", "system": ""}, max_retries=2)
        self.assertEqual(calls["n"], 2)
        self.assertEqual(resp.text, "VERIFY")
        sleep_mock.assert_called_once()

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            suite_path = tmp_path / "suite.json"
            tasks_path = tmp_path / "tasks.jsonl"
            results_path = tmp_path / "results.json"
            records_path = tmp_path / "records.jsonl"

            main(["--data-dir", str(DATA_DIR), "init", "--occupation", "lawyer", "--out", str(suite_path), "--tasks", str(tasks_path)])
            err_buf = io.StringIO()
            with redirect_stderr(err_buf):
                rc = main(
                    [
                        "--data-dir",
                        str(DATA_DIR),
                        "run",
                        "--suite",
                        str(suite_path),
                        "--tasks",
                        str(tasks_path),
                        "--model",
                        "mock:strong",
                        "--model",
                        "mock:error",
                        "--out",
                        str(results_path),
                        "--records",
                        str(records_path),
                    ]
                )
            self.assertEqual(rc, 0)
            records = [json.loads(ln) for ln in records_path.read_text(encoding="utf-8").splitlines() if ln]
            error_rows = [r for r in records if r["status"] == "error"]
            passed_rows = [r for r in records if r["status"] == "passed"]
            self.assertEqual(len(error_rows), 4)
            self.assertEqual(len(passed_rows), 4)
            self.assertIn("provider error", error_rows[0]["reason"])


if __name__ == "__main__":
    unittest.main()
