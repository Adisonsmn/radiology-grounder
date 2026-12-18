"""backend/metrics_extra.json: aggregate numbers only, merged into model-info (no model needed)."""

import json

from backend.grounding import gating_config
from backend.metrics_extra import (
    METRICS_EXTRA_PATH,
    apply_metrics_extra,
    load_metrics_extra,
    side_gating_test_metrics,
    verifier_test_metrics,
)
from backend.schemas import LocationMetrics, MethodMetrics, Metrics, VerifierEffect

ALLOWED_KEYS = {"zero_shot", "zero_shot_note", "dataset", "dataset_total_boxes", "source", "side_gating", "verifier"}
V2_CONFIG = {"beta": 0.5, "tau_p": 0.1776038201857547, "tau_b": 0.25}
# model_info.json test_metrics keys that Engine.info() reads.
EXPORT_KEYS = {"AP50", "AP50:95", "Acc@1", "mIoU (set)", "N-Acc", "AUROC", "N-Acc neg_side", "AUROC neg_side"}
E1_THRESHOLDS = {"tau_p": 0.245, "tau_b": 0.3, "nms_iou": 0.5, "topk": 50,
                 "gating": {"enabled": True, "mode": "soft", "margin": 0.05, "alpha": 0.3}}


def test_file_holds_only_aggregate_numbers() -> None:
    extra = json.loads(METRICS_EXTRA_PATH.read_text(encoding="utf-8"))
    assert set(extra) == ALLOWED_KEYS
    assert set(extra["zero_shot"]) == set(MethodMetrics.model_fields)
    for split in extra["dataset"].values():
        assert set(split) == {"studies", "sentences", "boxes"}
        assert all(v is None or isinstance(v, int) for v in split.values())
    gating = extra["side_gating"]
    assert set(gating) == {"config", "test_metrics"}
    assert set(gating["test_metrics"]) == EXPORT_KEYS
    assert all(isinstance(v, float) and 0 <= v <= 1 for v in gating["test_metrics"].values())
    verifier = extra["verifier"]
    assert set(verifier) == {"updated", "config", "test_metrics", "test_metrics_note", "comparison", "source"}
    assert set(verifier["test_metrics"]) == EXPORT_KEYS - {"N-Acc neg_side", "AUROC neg_side"}
    comparison = verifier["comparison"]
    assert set(comparison) == {"negatives", "e1", "v2"} and isinstance(comparison["negatives"], int)
    counts = {"hallucinations", "other_patient_found"}
    for name in ("e1", "v2"):
        row = comparison[name]
        assert set(row) == set(VerifierEffect.model_fields)
        assert all(isinstance(row[k], int) and 0 <= row[k] <= comparison["negatives"] for k in counts)
        assert row["other_patient_found"] <= row["hallucinations"]
        assert all(isinstance(v, float) and 0 <= v <= 1 for k, v in row.items() if k not in counts)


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


# --- E1 side gating test metrics -----------------------------------------------------------------------


def _e1(thresholds: dict) -> dict | None:
    return side_gating_test_metrics(load_metrics_extra(), thresholds, gating_config(thresholds))


def test_e1_metrics_for_the_measured_configuration() -> None:
    metrics = _e1(E1_THRESHOLDS)
    # Test split, notebook e1_gating_sisi (soft, alpha 0.3, margin 0.05, tau_p 0.245, tau_b 0.300).
    assert metrics == {"AP50": 0.477, "AP50:95": 0.175, "Acc@1": 0.544, "mIoU (set)": 0.445,
                       "N-Acc": 0.736, "AUROC": 0.854, "N-Acc neg_side": 0.818, "AUROC neg_side": 0.904}


def test_e1_metrics_only_when_the_configuration_matches() -> None:
    no_gating = {k: v for k, v in E1_THRESHOLDS.items() if k != "gating"}
    assert _e1(no_gating) is None
    assert _e1({**E1_THRESHOLDS, "gating": {**E1_THRESHOLDS["gating"], "enabled": False}}) is None
    assert _e1({**E1_THRESHOLDS, "tau_p": 0.2436424344778061}) is None  # old threshold
    assert _e1({**E1_THRESHOLDS, "gating": {**E1_THRESHOLDS["gating"], "alpha": 0.5}}) is None
    assert _e1({**E1_THRESHOLDS, "gating": {"enabled": True}}) is None  # gate_side defaults = hard mode
    # Keys left out fall back to gate_side's defaults: margin 0.05 and mid 0.5 are the measured ones.
    assert _e1({**E1_THRESHOLDS, "gating": {"enabled": True, "mode": "soft", "alpha": 0.3}}) is not None
    assert side_gating_test_metrics({}, E1_THRESHOLDS, gating_config(E1_THRESHOLDS)) is None


# --- V2 verifier test metrics --------------------------------------------------------------------------


def test_v2_metrics_for_the_measured_configuration() -> None:
    block = verifier_test_metrics(load_metrics_extra(), dict(V2_CONFIG), e1_matches=True)
    assert block is not None
    # AP50/AP50:95/Acc@1 use only boxes and box scores, which the verifier never changes: equal to E1.
    e1 = _e1(E1_THRESHOLDS)
    assert {k: block["test_metrics"][k] for k in ("AP50", "AP50:95", "Acc@1")} == {
        k: e1[k] for k in ("AP50", "AP50:95", "Acc@1")
    }
    assert block["test_metrics"]["AUROC"] == 0.893
    assert block["test_metrics"]["mIoU (set)"] == 0.441 and block["test_metrics"]["N-Acc"] == 0.830
    comparison = block["comparison"]
    assert comparison["e1"]["hallucinations"] == 396 and comparison["v2"]["hallucinations"] == 255
    # N-Acc = share of negatives answered "not found" = 1 - hallucinations / negatives (E1 and V2).
    assert round(1 - comparison["e1"]["hallucinations"] / comparison["negatives"], 3) == e1["N-Acc"]
    assert round(1 - comparison["v2"]["hallucinations"] / comparison["negatives"], 3) == block["test_metrics"]["N-Acc"]
    # The E1 column matches the E1 numbers shown elsewhere.
    assert block["comparison"]["e1"]["auroc"] == e1["AUROC"]
    assert block["comparison"]["e1"]["wrong_side_reject"] == e1["N-Acc neg_side"]


def test_v2_metrics_only_when_the_configuration_matches() -> None:
    extra = load_metrics_extra()
    assert verifier_test_metrics(extra, None, e1_matches=True) is None  # verifier not loaded
    assert verifier_test_metrics(extra, dict(V2_CONFIG), e1_matches=False) is None  # E1 differs
    assert verifier_test_metrics(extra, {**V2_CONFIG, "beta": 1.0}, e1_matches=True) is None
    assert verifier_test_metrics(extra, {**V2_CONFIG, "tau_p": 0.2}, e1_matches=True) is None
    assert verifier_test_metrics({}, dict(V2_CONFIG), e1_matches=True) is None
