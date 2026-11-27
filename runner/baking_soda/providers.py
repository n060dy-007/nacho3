"""Zero-dependency model provider adapters using Python standard library urllib."""

from __future__ import annotations

import hashlib
import json
import os
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Mapping


@dataclass
class ProviderResponse:
    text: str
    input_tokens: int
    output_tokens: int
    latency_ms: float
    model_version: str


@dataclass
class ModelSpec:
    provider: str
    model: str
    model_id: str
    open_weights: bool
    context: int
    price_in: float
    price_out: float


def compute_prompt_sha256(prompt: str, system: str = "") -> str:
    """Return hex SHA-256 hash of system + user prompt for reproducible run records."""
    payload = f"system:{system}\n---\nuser:{prompt}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def parse_model_spec(raw: str) -> ModelSpec:
    """Parse provider:model spec strings such as mock:strong or openai:gpt-5."""
    if ":" not in raw:
        raise ValueError(f"Model spec must use provider:model syntax, got '{raw}'")
    provider, model = raw.split(":", 1)
    provider = provider.strip().lower()
    model = model.strip()
    if not provider or not model:
        raise ValueError(f"Invalid model spec '{raw}'")

    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", f"{provider}-{model}").strip("-").lower()
    defaults: dict[str, tuple[bool, int, float, float]] = {
        "mock:strong": (False, 400000, 1.25, 10.0),
        "mock:fast": (False, 1000000, 0.3, 2.5),
        "mock:budget": (True, 128000, 0.1, 0.5),
    }
    is_open, ctx, p_in, p_out = defaults.get(
        f"{provider}:{model}",
        (provider in {"ollama", "vllm", "local"}, 200000, 1.0, 4.0),
    )
    return ModelSpec(
        provider=provider,
        model=model,
        model_id=slug,
        open_weights=is_open,
        context=ctx,
        price_in=p_in,
        price_out=p_out,
    )


def _post_json(url: str, headers: dict[str, str], body: dict[str, Any], timeout: int = 120) -> dict[str, Any]:
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"content-type": "application/json", **headers},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")[:400]
        raise RuntimeError(f"HTTP {err.code} from {url}: {detail}") from err


def _run_mock(profile: str, task: Mapping[str, Any]) -> ProviderResponse:
    """Deterministic offline responder for CI, unit tests, and local smoke runs."""
    started = time.perf_counter()
    prompt = str(task.get("prompt", ""))
    grader = str(task.get("grader", "exact")).lower()
    expected = task.get("expected")
    tier = profile.lower()

    # Deterministic failure pattern on mock:fast / mock:budget for realistic differentiation.
    task_id = str(task.get("id", ""))
    digest = int(hashlib.sha256(f"{tier}:{task_id}:{prompt}".encode("utf-8")).hexdigest()[:8], 16)
    threshold = 100 if tier == "strong" else (75 if tier == "fast" else 55)
    should_pass = (digest % 100) < threshold

    if not should_pass:
        if grader == "deslop":
            text = "Certainly! It's not just a routine patch\u2014it's a comprehensive step. In conclusion, review carefully."
        else:
            text = "Unable to verify exact constraint cleanly in budget mode."
    elif grader == "exact":
        text = str(expected or "")
    elif grader == "contains":
        terms = expected if isinstance(expected, list) else [expected]
        text = "Answer: " + ", ".join(str(t) for t in terms)
    elif grader == "number":
        text = f"Calculated value: {expected}"
    elif grader == "json_keys":
        keys = task.get("expected_keys") or (expected if isinstance(expected, list) else [])
        obj = {str(k): f"sample_{k}" for k in keys}
        text = json.dumps(obj)
    elif grader == "deslop":
        terms = task.get("required_terms")
        if terms is None and expected not in (None, ""):
            terms = expected
        if terms is not None:
            term_list = terms if isinstance(terms, list) else [terms]
            text = "Verified summary: " + "; ".join(str(t) for t in term_list) + "."
        else:
            text = "Verified release note: fixed timeout fallback on empty string inputs."
    else:
        text = str(task.get("mock_answer") or expected or "ok")

    elapsed = (time.perf_counter() - started) * 1000.0 + (2.0 if tier == "fast" else 6.0)
    return ProviderResponse(
        text=text,
        input_tokens=max(12, len(prompt.split()) * 2),
        output_tokens=max(4, len(text.split()) * 2),
        latency_ms=round(elapsed, 2),
        model_version=f"mock-{tier}-v1",
    )


def call_provider(
    spec: ModelSpec,
    task: Mapping[str, Any],
    *,
    base_url: str | None = None,
    temperature: float = 0.0,
    seed: int = 42,
) -> ProviderResponse:
    """Invoke a configured provider and return normalized text + usage metrics."""
    if spec.provider == "mock":
        return _run_mock(spec.model, task)

    prompt = str(task.get("prompt", ""))
    system = str(task.get("system", ""))
    started = time.perf_counter()

    if spec.provider in {"openai", "openai-compat"}:
        api_key = os.environ.get("OPENAI_API_KEY", "")
        if not api_key and spec.provider == "openai":
            raise RuntimeError("OPENAI_API_KEY is not set")
        root = (base_url or os.environ.get("OPENAI_BASE_URL") or "https://api.openai.com/v1").rstrip("/")
        messages: list[dict[str, str]] = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        headers: dict[str, str] = {}
        if api_key:
            headers["authorization"] = f"Bearer {api_key}"
        payload: dict[str, Any] = {
            "model": spec.model,
            "messages": messages,
            "temperature": temperature,
            "seed": seed,
        }
        data = _post_json(f"{root}/chat/completions", headers, payload)
        elapsed = (time.perf_counter() - started) * 1000.0
        choice = data["choices"][0]["message"]["content"]
        usage = data.get("usage", {})
        return ProviderResponse(
            text=str(choice or ""),
            input_tokens=int(usage.get("prompt_tokens", 0) or 0),
            output_tokens=int(usage.get("completion_tokens", 0) or 0),
            latency_ms=round(elapsed, 2),
            model_version=str(data.get("model", spec.model)),
        )

    if spec.provider == "anthropic":
        api_key = os.environ.get("ANTHROPIC_API_KEY", "")
        if not api_key:
            raise RuntimeError("ANTHROPIC_API_KEY is not set")
        payload = {
            "model": spec.model,
            "max_tokens": 1024,
            "temperature": temperature,
            "messages": [{"role": "user", "content": prompt}],
        }
        if system:
            payload["system"] = system
        data = _post_json(
            "https://api.anthropic.com/v1/messages",
            {"x-api-key": api_key, "anthropic-version": "2023-06-01"},
            payload,
        )
        elapsed = (time.perf_counter() - started) * 1000.0
        blocks = data.get("content", [])
        text = "".join(str(b.get("text", "")) for b in blocks if b.get("type") == "text")
        usage = data.get("usage", {})
        return ProviderResponse(
            text=text,
            input_tokens=int(usage.get("input_tokens", 0) or 0),
            output_tokens=int(usage.get("output_tokens", 0) or 0),
            latency_ms=round(elapsed, 2),
            model_version=str(data.get("model", spec.model)),
        )

    if spec.provider == "gemini":
        api_key = os.environ.get("GEMINI_API_KEY", "")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{spec.model}:generateContent?key={api_key}"
        payload: dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": temperature},
        }
        if system:
            payload["systemInstruction"] = {"parts": [{"text": system}]}
        data = _post_json(url, {}, payload)
        elapsed = (time.perf_counter() - started) * 1000.0
        candidates = data.get("candidates", [])
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        text = "".join(str(p.get("text", "")) for p in parts)
        usage = data.get("usageMetadata", {})
        return ProviderResponse(
            text=text,
            input_tokens=int(usage.get("promptTokenCount", 0) or 0),
            output_tokens=int(usage.get("candidatesTokenCount", 0) or 0),
            latency_ms=round(elapsed, 2),
            model_version=str(data.get("modelVersion", spec.model)),
        )

    raise ValueError(f"Unsupported provider '{spec.provider}'. Expected mock, openai, openai-compat, anthropic, or gemini.")
