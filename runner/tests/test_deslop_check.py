"""Unit tests for the deterministic AI-Deslop check script."""

from __future__ import annotations

import importlib.util
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPT_PATH = REPO_ROOT / "scripts" / "deslop_check.py"

SPEC = importlib.util.spec_from_file_location("deslop_check", SCRIPT_PATH)
assert SPEC is not None and SPEC.loader is not None
deslop_check = importlib.util.module_from_spec(SPEC)
sys.modules["deslop_check"] = deslop_check
SPEC.loader.exec_module(deslop_check)


class DeslopCheckTests(unittest.TestCase):
    def test_catches_em_dash_and_allows_meme_allowlist(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            meme = root / "apps/web/src/components/BakingSodaMeme.tsx"
            meme.parent.mkdir(parents=True, exist_ok=True)
            meme.write_text('export const x = "baking soda—verbatim";\n', encoding="utf-8")

            bad = root / "apps/web/src/components/Sample.tsx"
            bad.write_text('export const y = "bad — em dash";\n', encoding="utf-8")

            report = deslop_check.run_checks(root)
            self.assertEqual(report["measurement_state"], "COMPLETE")
            rules = [(e["rule"], e["file"]) for e in report["errors"]]
            self.assertIn(("no-em-dash", "apps/web/src/components/Sample.tsx"), rules)
            self.assertNotIn(("no-em-dash", "apps/web/src/components/BakingSodaMeme.tsx"), rules)

    def test_catches_buzzwords_rlhf_and_elision(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            doc = root / "docs/guide.md"
            doc.parent.mkdir(parents=True, exist_ok=True)
            doc.write_text(
                "This comprehensive guide will delve right in.\n"
                "Here's the thing.\n"
                "## Phase 1: Setup\n",
                encoding="utf-8",
            )

            report = deslop_check.run_checks(root)
            rules = {e["rule"] for e in report["errors"]}
            self.assertIn("slop-buzzword", rules)
            self.assertIn("rlhf-filler", rules)
            self.assertIn("plan-or-elision-leak", rules)

    def test_catches_unsafe_casts_and_broken_links(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root / "apps/web/src/lib/loader.ts"
            src.parent.mkdir(parents=True, exist_ok=True)
            src.write_text("export const x = {} as unknown as string;\nexport const y = {} as any;\n", encoding="utf-8")

            readme = root / "README.md"
            readme.write_text("See [missing](docs/does-not-exist.md) for details.\n", encoding="utf-8")

            report = deslop_check.run_checks(root)
            cast_errors = [e for e in report["errors"] if e["rule"] == "unsafe-ts-cast"]
            link_errors = [e for e in report["errors"] if e["rule"] == "broken-relative-link"]
            self.assertEqual(len(cast_errors), 2)
            self.assertEqual(len(link_errors), 1)

    def test_live_repository_passes_with_zero_errors(self) -> None:
        report = deslop_check.run_checks(REPO_ROOT)
        self.assertEqual(report["measurement_state"], "COMPLETE")
        self.assertEqual(report["errors"], [])


if __name__ == "__main__":
    unittest.main()
