"""Aggregate evaluation numbers that are not in the model export (backend/metrics_extra.json).

Only aggregate numbers, never patient data. Merged into /api/model-info by the model engine.
"""

import json
import math
from pathlib import Path

from backend.grounding import gating_params
from backend.schemas import DatasetMetrics, MethodMetrics, Metrics

METRICS_EXTRA_PATH = Path(__file__).with_name("metrics_extra.json")


def load_metrics_extra(path: Path = METRICS_EXTRA_PATH) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}


def apply_metrics_extra(metrics: Metrics, extra: dict) -> Metrics:
    """Fill zero-shot scores, dataset counts and notes; keeps everything the export already set."""
    merged = metrics.model_copy(deep=True)
    if "zero_shot" in extra:
        merged.main.zero_shot = MethodMetrics.model_validate(extra["zero_shot"])
    if "dataset" in extra:
        merged.dataset = DatasetMetrics.model_validate(extra["dataset"])
    for key in ("zero_shot_note", "dataset_total_boxes", "source"):
        if key in extra:
            setattr(merged, key, extra[key])
    return merged


def _same(a, b) -> bool:
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return math.isclose(a, b, abs_tol=1e-9)
    return a == b


def side_gating_test_metrics(extra: dict, thresholds: dict, gating: dict | None) -> dict | None:
    """E1 test metrics (model_info.json `test_metrics` keys) when they describe the running setup.

    Only when gating is on and tau_p, tau_b and every `gate_side` parameter equal the configuration the
    numbers were measured with (`side_gating.config`); otherwise None and the export's numbers are used.
    """
    block = extra.get("side_gating")
    if gating is None or not block:
        return None
    active = {"tau_p": thresholds.get("tau_p"), "tau_b": thresholds.get("tau_b"), **gating_params(gating)}
    measured = {"mid": 0.5, **block["config"]}
    if set(active) != set(measured) or not all(_same(active[k], measured[k]) for k in active):
        return None
    return dict(block["test_metrics"])


def verifier_test_metrics(extra: dict, verifier_cfg: dict | None, e1_matches: bool) -> dict | None:
    """The `verifier` block (V2 test metrics + E1/V2 comparison) when it describes the running setup.

    V2 was measured on top of E1, so only when the E1 numbers apply (`e1_matches`), the verifier is
    loaded and its beta, tau_p and tau_b equal `verifier.config`; otherwise None (E1 numbers only).
    """
    block = extra.get("verifier")
    if not block or not verifier_cfg or not e1_matches:
        return None
    measured = block["config"]
    if set(measured) != {"beta", "tau_p", "tau_b"}:
        return None
    if not all(_same(verifier_cfg.get(k), measured[k]) for k in measured):
        return None
    return block
