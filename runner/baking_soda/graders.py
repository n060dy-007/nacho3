"""Deterministic task response graders for custom personal benchmark suites."""

from __future__ import annotations

import json
import re
from typing import Any, Mapping

_NUMBER_RE = re.compile(r"[-+]?\d+(?:,\d{3})*(?:\.\d+)?")
_FENCED_JSON_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)


def _extract_json_object(text: str) -> Any:
    stripped = text.strip()
    match = _FENCED_JSON_RE.search(stripped)
    if match:
        candidate = match.group(1).strip()
    else:
        start = stripped.find("{")
        end = stripped.rfind("}")
        candidate = stripped[start : end + 1] if start >= 0 and end > start else stripped
    return json.loads(candidate)


def grade_response(response_text: str, task: Mapping[str, Any]) -> tuple[bool, str]:
    """Grade model response deterministically against a task specification."""
    grader = str(task.get("grader", "exact")).strip().lower()
    expected = task.get("expected")
    case_sensitive = bool(task.get("case_sensitive", False))

    if grader == "exact":
        actual = response_text.strip()
        target = str(expected or "").strip()
        if not case_sensitive:
            actual = actual.lower()
            target = target.lower()
        passed = actual == target
        return passed, ("exact match" if passed else f"expected '{target}', got '{actual[:80]}'")

    if grader == "contains":
        haystack = response_text if case_sensitive else response_text.lower()
        terms = expected if isinstance(expected, list) else [expected]
        missing: list[str] = []
        for term in terms:
            needle = str(term)
            if not case_sensitive:
                needle = needle.lower()
            if needle not in haystack:
                missing.append(str(term))
        passed = len(missing) == 0
        return passed, ("all required terms found" if passed else f"missing terms: {', '.join(missing)}")

    if grader == "regex":
        pattern = str(task.get("pattern") or expected or "")
        flags = 0 if case_sensitive else re.IGNORECASE | re.MULTILINE
        found = re.search(pattern, response_text, flags=flags) is not None
        return found, ("regex matched" if found else f"pattern /{pattern}/ did not match")

    if grader == "number":
        tol = float(task.get("tolerance", 1e-3))
        if expected is None:
            return False, "task missing expected number"
        target_num = float(expected)
        matches = _NUMBER_RE.findall(response_text)
        if not matches:
            return False, "no number found in response"
        parsed = [float(token.replace(",", "")) for token in matches]
        for val in reversed(parsed):
            if abs(val - target_num) <= tol:
                return True, f"matched {val} within +/-{tol}"
        return False, f"expected {target_num} (+/-{tol}), last number was {parsed[-1]}"

    if grader == "json_keys":
        required = list(task.get("expected_keys") or (expected if isinstance(expected, list) else []))
        try:
            obj = _extract_json_object(response_text)
        except Exception as exc:
            return False, f"invalid JSON: {exc}"
        if not isinstance(obj, dict):
            return False, "parsed JSON is not an object"
        missing = [str(k) for k in required if str(k) not in obj]
        passed = len(missing) == 0
        return passed, ("all required JSON keys present" if passed else f"missing JSON keys: {', '.join(missing)}")

    raise ValueError(f"Unsupported grader type: {grader}")
