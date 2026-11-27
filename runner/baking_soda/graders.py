"""Deterministic task response graders and phrasing style-signal analysis."""

from __future__ import annotations

import json
import re
from typing import Any, Mapping

_NUMBER_RE = re.compile(r"[-+]?\d+(?:,\d{3})*(?:\.\d+)?")
_FENCED_JSON_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)
_CODE_FENCE_BLOCK_RE = re.compile(r"```[\s\S]*?```")

_BUZZWORDS = (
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

_BUZZWORD_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(w) for w in _BUZZWORDS) + r")\b",
    re.IGNORECASE,
)

_BINARY_CONTRAST_RE = re.compile(
    r"(?:\bit['’]?s not\b[^.!?\n]{1,60}(?:[,;\u2014]|--)\s*\bit['’]?s\b|\bnot just\b[^.!?\n]{1,60}\bbut\b|\bisn['’]?t\b[^.!?\n]{1,60}(?:[,;\u2014]|--)\s*\bit['’]?s\b|\bdoes not simply\b[^.!?\n]{1,60}\bit\b)",
    re.IGNORECASE,
)

_RLHF_OPENER_RE = re.compile(
    r"(?:^\s*(?:certainly|absolutely|great question)\s*[!.,:]|\b(?:here['’]?s the thing|let that sink in|i hope this helps|in conclusion|to summarize|to sum up)\b[,!.:]?)",
    re.IGNORECASE | re.MULTILINE,
)


def analyze_style_signals(response_text: str) -> dict[str, Any]:
    """Measure deterministic phrasing style signals without making authorship claims."""
    prose = _CODE_FENCE_BLOCK_RE.sub(" ", response_text or "")
    em_dashes = prose.count("\u2014")
    buzzword_hits = [m.group(0).lower() for m in _BUZZWORD_RE.finditer(prose)]
    binary_contrasts = len(_BINARY_CONTRAST_RE.findall(prose))
    rlhf_openers = len(_RLHF_OPENER_RE.findall(prose))

    flags: list[str] = []
    if em_dashes > 0:
        flags.append(f"em_dash x{em_dashes}")
    if buzzword_hits:
        unique_buzz = sorted(set(buzzword_hits))
        flags.append(f"buzzword ({', '.join(unique_buzz[:4])})")
    if binary_contrasts > 0:
        flags.append(f"binary_contrast x{binary_contrasts}")
    if rlhf_openers > 0:
        flags.append(f"rlhf_opener x{rlhf_openers}")

    total_hits = em_dashes + len(buzzword_hits) + binary_contrasts + rlhf_openers
    penalty = min(100, em_dashes * 12 + len(buzzword_hits) * 15 + binary_contrasts * 18 + rlhf_openers * 18)

    return {
        "penalty": penalty,
        "total_hits": total_hits,
        "em_dashes": em_dashes,
        "buzzwords": len(buzzword_hits),
        "binary_contrasts": binary_contrasts,
        "rlhf_openers": rlhf_openers,
        "flags": flags,
    }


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

    if grader == "deslop":
        if not response_text.strip():
            return False, "empty response"
        raw_terms = task.get("required_terms")
        if raw_terms is None and expected not in (None, ""):
            raw_terms = expected
        if raw_terms is not None:
            haystack = response_text if case_sensitive else response_text.lower()
            terms = raw_terms if isinstance(raw_terms, list) else [raw_terms]
            missing = []
            for term in terms:
                needle = str(term) if case_sensitive else str(term).lower()
                if needle and needle not in haystack:
                    missing.append(str(term))
            if missing:
                return False, f"missing required terms: {', '.join(missing)}"

        max_penalty = int(task.get("max_penalty", 0))
        sig = analyze_style_signals(response_text)
        if sig["penalty"] <= max_penalty:
            return True, f"{sig['total_hits']} style signals (penalty {sig['penalty']} <= {max_penalty})"
        detail = ", ".join(sig["flags"]) if sig["flags"] else "style penalty exceeded"
        return False, f"style penalty {sig['penalty']} > {max_penalty}: {detail}"

    raise ValueError(f"Unsupported grader type: {grader}")
