"""Scoring math matching apps/web/src/lib/scoring.ts."""

from __future__ import annotations

from datetime import date
from functools import cmp_to_key
from typing import Any, Mapping, Sequence

from . import __version__


def compute_blended_price(model: Mapping[str, Any]) -> float:
    """Return 3:1 input:output blended USD per 1M tokens."""
    p_in = float(model.get("price_in", 0.0) or 0.0)
    p_out = float(model.get("price_out", 0.0) or 0.0)
    return (3.0 * p_in + p_out) / 4.0


def normalize_weights(
    weights: Mapping[str, float],
    benchmarks: Sequence[Mapping[str, Any]],
) -> dict[str, float]:
    """Clamp non-positive weights to 0 and normalize active weights to sum to 1."""
    clean: dict[str, float] = {}
    total = 0.0
    for b in benchmarks:
        bid = str(b["id"])
        raw = weights.get(bid, 0.0)
        val = float(raw) if isinstance(raw, (int, float)) and raw > 0 else 0.0
        clean[bid] = val
        total += val
    return {b_id: (clean[b_id] / total if total > 0 else 0.0) for b_id in clean}


def _weighted_mean(
    model: Mapping[str, Any],
    benchmarks: Sequence[Mapping[str, Any]],
    weights: Mapping[str, float],
) -> tuple[float, int, int]:
    scores = model.get("scores", {})
    active = 0
    scored = 0
    present_weight = 0.0
    weighted_sum = 0.0
    for b in benchmarks:
        bid = str(b["id"])
        w = float(weights.get(bid, 0.0) or 0.0)
        if w <= 0:
            continue
        active += 1
        val = scores.get(bid)
        if isinstance(val, (int, float)):
            scored += 1
            present_weight += w
            weighted_sum += float(val) * w
    if present_weight <= 0:
        return (0.0, scored, active)
    return (weighted_sum / present_weight, scored, active)


def _compare_items(a: tuple[float, float, str], b: tuple[float, float, str]) -> int:
    if abs(b[0] - a[0]) > 1e-9:
        return -1 if b[0] < a[0] else 1
    if abs(a[1] - b[1]) > 1e-9:
        return -1 if a[1] < b[1] else 1
    if a[2] < b[2]:
        return -1
    if a[2] > b[2]:
        return 1
    return 0


def score_models(
    models: Sequence[Mapping[str, Any]],
    benchmarks: Sequence[Mapping[str, Any]],
    weights: Mapping[str, float],
) -> list[dict[str, Any]]:
    """Rank models by personal weighted mean and calculate general rank deltas."""
    default_weights = {str(b["id"]): float(b.get("weight", 0.0) or 0.0) for b in benchmarks}

    gen_items: list[dict[str, Any]] = []
    for m in models:
        g_score, _, _ = _weighted_mean(m, benchmarks, default_weights)
        gen_items.append(
            {
                "id": m["id"],
                "name": str(m.get("name", m["id"])),
                "price": compute_blended_price(m),
                "score": g_score,
            }
        )

    gen_items.sort(key=cmp_to_key(lambda x, y: _compare_items((x["score"], x["price"], x["name"]), (y["score"], y["price"], y["name"]))))
    general_map = {item["id"]: (idx + 1, item["score"]) for idx, item in enumerate(gen_items)}

    ranked: list[dict[str, Any]] = []
    for m in models:
        p_score, scored, active = _weighted_mean(m, benchmarks, weights)
        price = compute_blended_price(m)
        gen_rank, gen_score = general_map.get(m["id"], (0, 0.0))
        ranked.append(
            {
                "id": m["id"],
                "name": str(m.get("name", m["id"])),
                "provider": str(m.get("provider", "Local")),
                "open": bool(m.get("open", False)),
                "blended_price": price,
                "context": int(m.get("context", 128000)),
                "general_rank": gen_rank,
                "general_score": gen_score,
                "personal_score": p_score,
                "coverage": (scored, active),
                "scores": dict(m.get("scores", {})),
            }
        )

    ranked.sort(
        key=cmp_to_key(
            lambda x, y: _compare_items(
                (x["personal_score"], x["blended_price"], x["name"]),
                (y["personal_score"], y["blended_price"], y["name"]),
            )
        )
    )

    for idx, item in enumerate(ranked):
        p_rank = idx + 1
        item["personal_rank"] = p_rank
        item["rank_delta"] = item["general_rank"] - p_rank
    return ranked


def format_score_table(ranked: Sequence[Mapping[str, Any]]) -> str:
    """Format ranked models into a plain monospace terminal table."""
    header = f"{'#':>2}  {'Delta':>5}  {'Model':<24} {'Provider':<14} {'Personal':>8}  {'$/1M':>6}"
    lines = [header, "-" * len(header)]
    for item in ranked:
        delta = int(item["rank_delta"])
        delta_str = f"+{delta}" if delta > 0 else str(delta) if delta < 0 else "."
        lines.append(
            f"{item['personal_rank']:>2}  {delta_str:>5}  {str(item['name'])[:24]:<24} "
            f"{str(item['provider'])[:14]:<14} {item['personal_score']:>8.1f}  ${item['blended_price']:>5.2f}"
        )
    return "\n".join(lines)


def build_results_payload(
    models: Sequence[Mapping[str, Any]],
    benchmarks: Sequence[Mapping[str, Any]],
    *,
    suite_name: str,
    record_count: int,
    sample: bool = False,
) -> dict[str, Any]:
    """Create a browser-importable results.json payload matching data/leaderboard.json."""
    return {
        "sample": sample,
        "updated": date.today().isoformat(),
        "meta": {
            "suiteName": suite_name,
            "runnerVersion": __version__,
            "recordCount": record_count,
        },
        "benchmarks": list(benchmarks),
        "models": list(models),
    }
