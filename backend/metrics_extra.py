"""Aggregate evaluation numbers that are not in the model export (backend/metrics_extra.json).

Only aggregate numbers, never patient data. Merged into /api/model-info by the model engine.
"""

import json
from pathlib import Path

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
