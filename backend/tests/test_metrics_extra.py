"""backend/metrics_extra.json: aggregate numbers only, merged into model-info (no model needed)."""

import json

from backend.metrics_extra import METRICS_EXTRA_PATH, apply_metrics_extra, load_metrics_extra
from backend.schemas import LocationMetrics, MethodMetrics, Metrics

ALLOWED_KEYS = {"zero_shot", "zero_shot_note", "dataset", "dataset_total_boxes", "source"}


def test_file_holds_only_aggregate_numbers() -> None:
    extra = json.loads(METRICS_EXTRA_PATH.read_text(encoding="utf-8"))
    assert set(extra) == ALLOWED_KEYS
    assert set(extra["zero_shot"]) == set(MethodMetrics.model_fields)
    for split in extra["dataset"].values():
        assert set(split) == {"studies", "sentences", "boxes"}
        assert all(v is None or isinstance(v, int) for v in split.values())


def test_merge_keeps_export_values_and_fills_the_rest() -> None:
    base = Metrics(
        main={"ours": MethodMetrics(ap50=0.467)},
        location=LocationMetrics(neg_side_nacc=0.31),
    )
    merged = apply_metrics_extra(base, load_metrics_extra())

    assert merged.main.ours.ap50 == 0.467 and merged.location.neg_side_nacc == 0.31
    assert merged.main.zero_shot.auroc == 0.455 and merged.main.zero_shot.abstain_acc == 1.0
    assert merged.main.medrpg == MethodMetrics()  # still null
    assert merged.dataset.train.studies == 3185 and merged.dataset.val.boxes is None
    assert merged.dataset_total_boxes == 7733
    assert merged.zero_shot_note and "0,901" in merged.zero_shot_note
    assert merged.source == "Test set PadChest-GR, n = 2.740 query (1.238 positif)."
    assert merged.per_finding_ap50 == {} and merged.location.original_acc1 is None
    assert base.main.zero_shot.ap50 is None  # input not mutated


def test_missing_file_changes_nothing(tmp_path) -> None:
    extra = load_metrics_extra(tmp_path / "absent.json")
    assert extra == {}
    assert apply_metrics_extra(Metrics(), extra) == Metrics()
