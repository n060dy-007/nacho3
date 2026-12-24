#!/usr/bin/env python3
"""Deterministic AI-Deslop repository check for NaCHO3 (Baking Soda)."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

SKIP_DIRS = {
    ".git",
    "node_modules",
    ".next",
    "out",
    ".npm-cache",
    ".wrangler",
    ".cloudflare",
    "__pycache__",
}

SKIP_FILES = {
    ".DS_Store",
    "package-lock.json",
    "tsconfig.tsbuildinfo",
}

EM_DASH_ALLOWLIST = {
    "apps/web/src/components/BakingSodaMeme.tsx",
}

BUZZWORD_SKIP_FILES = {
    "scripts/deslop_check.py",
    "runner/tests/test_deslop_check.py",
    "runner/baking_soda/graders.py",
}

PROSE_SCAN_ROOTS = (
    "apps/web/src",
    "apps/edge/src",
    "runner/baking_soda",
    "docs",
    "data",
)

PROSE_BUZZWORDS = (
    "delve",
    "tapestry",
    "landscape",
    "leverage",
    "seamless",
    "holistic",
    "robust",
    "empower",
    "elevate",
    "unlock",
    "game-changer",
    "cutting-edge",
    "comprehensive",
    "streamline",
    "synergy",
    "realm",
    "beacon",
    "nuanced",
    "foster",
    "pivotal",
    "underscore",
    "paramount",
    "testament to",
)

BUZZWORD_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(w) for w in PROSE_BUZZWORDS) + r")\b",
    re.IGNORECASE,
)

RLHF_PHRASES_RE = re.compile(
    r"\b(?:let that sink in|here's the thing|i hope this helps|great question|next-gen ai)\b",
    re.IGNORECASE,
)

PLAN_LEAK_RE = re.compile(r"(?:^\s*##\s*Phase\s+\d+:|//\s*\.\.\.\s*(?:existing|rest of))")

TS_UNSAFE_CAST_RE = re.compile(r"\bas\s+any\b|\bas\s+unknown\s+as\b")
EMPTY_CATCH_RE = re.compile(r"\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}")
BANNER_COMMENT_RE = re.compile(r"(?:^|\s)(?://|#|/\*)\s*={5,}")
MD_LINK_RE = re.compile(r"!?\[[^\]]*\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
FENCE_RE = re.compile(r"^\s*```")

BINARY_EXTS = {
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".ico",
    ".woff",
    ".woff2",
    ".svg",
    ".gif",
    ".pdf",
}

PUBLIC_ROUTE_DIRS = ("benchmarks", "occupations", "pipeline", "privacy", "status")


def _rel_posix(path: Path, root: Path) -> str:
    return path.relative_to(root).as_posix()


def _is_under(rel: str, prefixes: tuple[str, ...]) -> bool:
    if rel == "README.md":
        return True
    return any(rel == p or rel.startswith(p.rstrip("/") + "/") for p in prefixes)


def _walk_files(root: Path) -> list[Path]:
    collected: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        for name in sorted(filenames):
            if name in SKIP_FILES:
                continue
            path = Path(dirpath) / name
            if path.suffix.lower() in BINARY_EXTS:
                continue
            collected.append(path)
    return collected


def _check_prose(root: Path, files: list[Path], errors: list[dict[str, Any]]) -> None:
    for path in files:
        rel = _rel_posix(path, root)
        if not _is_under(rel, PROSE_SCAN_ROOTS):
            continue
        is_md = path.suffix.lower() == ".md"
        is_data_json = rel.startswith("data/") and path.suffix.lower() == ".json"
        if not (is_md or is_data_json or path.suffix.lower() in {".ts", ".tsx", ".py"}):
            continue

        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue

        in_fence = False
        for lineno, line in enumerate(text.splitlines(), start=1):
            if is_md and FENCE_RE.match(line):
                in_fence = not in_fence
                continue
            if in_fence:
                continue

            if "—" in line and rel not in EM_DASH_ALLOWLIST:
                errors.append(
                    {
                        "category": "prose",
                        "rule": "no-em-dash",
                        "file": rel,
                        "line": lineno,
                        "message": "Em-dash found in tracked prose/UI file.",
                    }
                )

            if rel not in BUZZWORD_SKIP_FILES and not rel.startswith("runner/baking_soda/"):
                m = BUZZWORD_RE.search(line)
                if m:
                    errors.append(
                        {
                            "category": "prose",
                            "rule": "slop-buzzword",
                            "file": rel,
                            "line": lineno,
                            "message": f"Disallowed AI-slop term '{m.group(0)}'.",
                        }
                    )

            m_rlhf = RLHF_PHRASES_RE.search(line)
            if m_rlhf and rel not in BUZZWORD_SKIP_FILES:
                errors.append(
                    {
                        "category": "prose",
                        "rule": "rlhf-filler",
                        "file": rel,
                        "line": lineno,
                        "message": f"Disallowed botsplaining phrase '{m_rlhf.group(0)}'.",
                    }
                )

            if PLAN_LEAK_RE.search(line) and rel not in BUZZWORD_SKIP_FILES:
                errors.append(
                    {
                        "category": "prose",
                        "rule": "plan-or-elision-leak",
                        "file": rel,
                        "line": lineno,
                        "message": "Leaked phase heading or truncated edit elision marker.",
                    }
                )


def _check_code_hygiene(
    root: Path,
    files: list[Path],
    warn_sloc: int,
    max_sloc: int | None,
    errors: list[dict[str, Any]],
    warnings: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    source_roots = ("apps/web/src", "apps/edge/src", "runner/baking_soda")
    sloc_records: list[dict[str, Any]] = []

    for path in files:
        rel = _rel_posix(path, root)
        if not _is_under(rel, source_roots):
            continue
        ext = path.suffix.lower()
        if ext not in {".ts", ".tsx", ".py"}:
            continue

        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue

        lines = text.splitlines()
        sloc = sum(1 for ln in lines if ln.strip())
        sloc_records.append({"file": rel, "sloc": sloc})

        if max_sloc is not None and sloc > max_sloc:
            errors.append(
                {
                    "category": "code",
                    "rule": "max-sloc",
                    "file": rel,
                    "line": 1,
                    "message": f"Source file has {sloc} non-empty lines (max {max_sloc}).",
                }
            )
        elif sloc > warn_sloc:
            warnings.append(
                {
                    "category": "code",
                    "rule": "warn-sloc",
                    "file": rel,
                    "line": 1,
                    "message": f"Large source file ({sloc} non-empty lines > {warn_sloc}); consider splitting.",
                }
            )

        for lineno, line in enumerate(lines, start=1):
            if BANNER_COMMENT_RE.search(line):
                errors.append(
                    {
                        "category": "code",
                        "rule": "banner-comment",
                        "file": rel,
                        "line": lineno,
                        "message": "Box-drawing/equals banner comment is disallowed.",
                    }
                )

            if ext in {".ts", ".tsx"}:
                if TS_UNSAFE_CAST_RE.search(line):
                    errors.append(
                        {
                            "category": "code",
                            "rule": "unsafe-ts-cast",
                            "file": rel,
                            "line": lineno,
                            "message": "Unsafe TypeScript escape cast ('as any' or 'as unknown as').",
                        }
                    )

                if EMPTY_CATCH_RE.search(line) and "THEME_INIT" not in line:
                    errors.append(
                        {
                            "category": "code",
                            "rule": "empty-catch",
                            "file": rel,
                            "line": lineno,
                            "message": "Empty catch block swallows errors silently.",
                        }
                    )

    sloc_records.sort(key=lambda item: (-item["sloc"], item["file"]))
    return sloc_records[:5]


def _check_drift(root: Path, errors: list[dict[str, Any]]) -> None:
    md_files: list[Path] = []
    readme = root / "README.md"
    if readme.is_file():
        md_files.append(readme)
    docs_dir = root / "docs"
    if docs_dir.is_dir():
        md_files.extend(sorted(docs_dir.glob("*.md")))

    for md in md_files:
        rel = _rel_posix(md, root)
        text = md.read_text(encoding="utf-8")
        in_fence = False
        for lineno, line in enumerate(text.splitlines(), start=1):
            if FENCE_RE.match(line):
                in_fence = not in_fence
                continue
            if in_fence:
                continue
            for m in MD_LINK_RE.finditer(line):
                target = m.group(1).strip().strip("<>")
                if not target or target.startswith(("#", "http://", "https://", "mailto:")):
                    continue
                path_part = target.split("#", 1)[0].split("?", 1)[0]
                if not path_part:
                    continue
                resolved = (md.parent / path_part).resolve()
                if not resolved.exists():
                    errors.append(
                        {
                            "category": "drift",
                            "rule": "broken-relative-link",
                            "file": rel,
                            "line": lineno,
                            "message": f"Broken relative link target '{target}'.",
                        }
                    )

    data_dir = root / "data"
    if data_dir.is_dir():
        for json_path in sorted(data_dir.glob("*.json")):
            rel = _rel_posix(json_path, root)
            try:
                json.loads(json_path.read_text(encoding="utf-8"))
            except json.JSONDecodeError as exc:
                errors.append(
                    {
                        "category": "drift",
                        "rule": "invalid-data-json",
                        "file": rel,
                        "line": exc.lineno,
                        "message": f"Invalid JSON in data file: {exc.msg}",
                    }
                )

    gate_file = root / "apps/edge/src/gate.ts"
    app_dir = root / "apps/web/src/app"
    if gate_file.is_file() and app_dir.is_dir():
        gate_text = gate_file.read_text(encoding="utf-8")
        for route in PUBLIC_ROUTE_DIRS:
            page_file = app_dir / route / "page.tsx"
            if page_file.is_file() and f'"/{route}"' not in gate_text:
                errors.append(
                    {
                        "category": "drift",
                        "rule": "missing-public-gate-route",
                        "file": "apps/edge/src/gate.ts",
                        "line": 1,
                        "message": f"Public route '/{route}' exists in apps/web/src/app/{route}/page.tsx but is missing from gate.ts.",
                    }
                )


def run_checks(root: Path, warn_sloc: int = 600, max_sloc: int | None = None) -> dict[str, Any]:
    files = _walk_files(root)
    errors: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []

    _check_prose(root, files, errors)
    top_files = _check_code_hygiene(root, files, warn_sloc, max_sloc, errors, warnings)
    _check_drift(root, errors)

    return {
        "measurement_state": "COMPLETE",
        "root": str(root),
        "files_scanned": len(files),
        "errors": errors,
        "warnings": warnings,
        "top_files": top_files,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run deterministic AI-Deslop checks for NaCHO3.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent)
    parser.add_argument("--json", action="store_true", help="Emit structured JSON report.")
    parser.add_argument("--warn-sloc", type=int, default=600)
    parser.add_argument("--max-sloc", type=int, default=None)
    args = parser.parse_args(argv)

    report = run_checks(args.root.resolve(), warn_sloc=args.warn_sloc, max_sloc=args.max_sloc)

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(
            f"measurement_state={report['measurement_state']} "
            f"files_scanned={report['files_scanned']} "
            f"errors={len(report['errors'])} "
            f"warnings={len(report['warnings'])}"
        )
        for err in report["errors"]:
            print(f"ERROR [{err['category']}:{err['rule']}] {err['file']}:{err['line']}: {err['message']}")
        for warn in report["warnings"]:
            print(f"WARN  [{warn['category']}:{warn['rule']}] {warn['file']}:{warn['line']}: {warn['message']}")
        if report["top_files"]:
            print("Top source files (SLOC):")
            for item in report["top_files"]:
                print(f"  {item['sloc']:>5}  {item['file']}")

    return 0 if len(report["errors"]) == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
