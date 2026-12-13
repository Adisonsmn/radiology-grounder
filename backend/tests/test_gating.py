"""E1 side gating (`side_of`, `gate_side`) and its wiring into the model engine.

Runs without a GPU and without the model weights: predictions are synthetic, and the engine test
replaces `Engine.predict` (it only needs torch + transformers importable, otherwise it is skipped).
"""

from io import BytesIO

import numpy as np
import pytest
from PIL import Image

from backend.grounding import checked_side, gate_side, gating_config, select_boxes, side_of
from backend.translate import EXTRA_TERMS_PATH, Translator, load_term_file, merge_term_maps
from backend.tests.test_engine import NOTEBOOK_TERMS

E1 = {"tau_p": 0.245, "tau_b": 0.300, "nms_iou": 0.5, "topk": 50,
      "gating": {"enabled": True, "mode": "soft", "margin": 0.05, "alpha": 0.3}}
GATING = {"mode": "soft", "margin": 0.05, "alpha": 0.3}


def box_at(cx: float, half_width: float = 0.1) -> list[float]:
    return [cx - half_width, 0.3, cx + half_width, 0.6]


def make_pred(centers: list[float], scores: list[float]) -> dict:
    """A postprocess()-shaped prediction: normalized xyxy boxes sorted by descending score."""
    return dict(
        boxes=np.array([box_at(c) for c in centers], np.float32).reshape(-1, 4),
        scores=np.array(scores, np.float32),
        presence=float(scores[0]) if scores else 0.0,
    )


@pytest.fixture(scope="module")
def translator() -> Translator:
    terms = merge_term_maps(load_term_file(NOTEBOOK_TERMS), load_term_file(EXTRA_TERMS_PATH))
    return Translator(terms, use_mt=False)


# --- side_of --------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "side"),
    [
        ("left pleural effusion", "left"),
        ("Right hilum", "right"),
        ("bilateral effusion", "both"),
        ("left and right", "both"),
        ("cardiomegaly", "none"),
        ("left-sided effusion", "left"),
        ("both lungs", "both"),
        ("upright position", "none"),  # "right" only as a whole word
    ],
)
def test_side_of(text: str, side: str) -> None:
    assert side_of(text) == side


# --- gate_side ------------------------------------------------------------------------------------


def test_soft_gating_moves_the_correct_side_to_the_top() -> None:
    # Patient's left = image right: for "left ...", cx=0.25 is the wrong side, cx=0.75 the right one,
    # cx=0.52 lies inside the margin around the midline.
    pred = make_pred([0.25, 0.75, 0.52], [0.9, 0.6, 0.4])
    out = gate_side(pred, "left pleural effusion", **GATING)
    centers = ((out["boxes"][:, 0] + out["boxes"][:, 2]) / 2).tolist()
    assert centers == pytest.approx([0.75, 0.52, 0.25])
    assert out["scores"].tolist() == pytest.approx([0.6, 0.4, 0.9 * 0.3])
    assert out["presence"] == pytest.approx(0.6)
    assert out["scores"].dtype == np.float32
    # The input is not modified.
    assert pred["scores"].tolist() == pytest.approx([0.9, 0.6, 0.4]) and pred["presence"] == pytest.approx(0.9)


def test_soft_gating_right_side_mirrors_left() -> None:
    pred = make_pred([0.8, 0.3], [0.7, 0.5])
    out = gate_side(pred, "right lower lobe consolidation", **GATING)
    assert out["scores"].tolist() == pytest.approx([0.5, 0.7 * 0.3])
    assert out["presence"] == pytest.approx(0.5)


def test_box_inside_margin_is_unchanged_for_both_sides() -> None:
    for text in ("left pleural effusion", "right pleural effusion"):
        pred = make_pred([0.52, 0.48], [0.8, 0.7])
        out = gate_side(pred, text, **GATING)
        np.testing.assert_array_equal(out["boxes"], pred["boxes"])
        assert out["scores"].tolist() == pytest.approx([0.8, 0.7])


@pytest.mark.parametrize("text", ["bilateral pleural effusion", "both lungs", "cardiomegaly", "left and right"])
def test_no_single_side_returns_the_input(text: str) -> None:
    pred = make_pred([0.25, 0.75], [0.9, 0.6])
    assert gate_side(pred, text, **GATING) is pred


def test_empty_prediction_does_not_fail() -> None:
    pred = make_pred([], [])
    assert gate_side(pred, "left pleural effusion", **GATING) is pred
    assert gate_side(pred, "left pleural effusion", mode="hard") is pred


def test_hard_gating_drops_wrong_side_and_can_empty_the_prediction() -> None:
    out = gate_side(make_pred([0.25, 0.75], [0.9, 0.6]), "left pleural effusion", mode="hard")
    assert out["scores"].tolist() == pytest.approx([0.6]) and out["presence"] == pytest.approx(0.6)
    out = gate_side(make_pred([0.2], [0.9]), "left pleural effusion", mode="hard")
    assert len(out["boxes"]) == 0 and out["presence"] == 0.0


def test_gated_prediction_goes_through_select_boxes() -> None:
    # Wrong-side box 0.9 -> 0.27 falls below tau_b and is no longer selected.
    out = gate_side(make_pred([0.25, 0.75], [0.9, 0.6]), "left pleural effusion", **GATING)
    found, keep = select_boxes(out["presence"], out["scores"], E1["tau_p"], E1["tau_b"])
    assert found is True and keep.tolist() == [0]
    assert (out["boxes"][0, 0] + out["boxes"][0, 2]) / 2 == pytest.approx(0.75)


# --- configuration ----------------------------------------------------------------------------------


def test_gating_config_from_thresholds() -> None:
    assert gating_config(E1) == GATING


def test_gating_config_is_backward_compatible() -> None:
    assert gating_config({"tau_p": 0.2436, "tau_b": 0.3, "nms_iou": 0.5, "topk": 50}) is None
    assert gating_config({"gating": {"enabled": False, "mode": "soft"}}) is None
    assert gating_config({"gating": {}}) is None
    assert gating_config({"gating": {"enabled": True}}) == {}  # gate_side defaults (hard)


def test_gating_config_rejects_unknown_mode() -> None:
    with pytest.raises(ValueError):
        gating_config({"gating": {"enabled": True, "mode": "medium"}})


def test_checked_side() -> None:
    assert checked_side("left pleural effusion", GATING) == "left"
    assert checked_side("right hilum", GATING) == "right"
    assert checked_side("bilateral pleural effusion", GATING) is None
    assert checked_side("cardiomegaly", GATING) is None
    assert checked_side("left pleural effusion", None) is None  # gating off


# --- integration with the Indonesian translation -----------------------------------------------------


def test_indonesian_side_words_reach_the_gate_in_english(translator: Translator) -> None:
    query, translated = translator("efusi pleura kiri")
    assert translated and "left" in query
    assert side_of(query) == "left" and checked_side(query, gating_config(E1)) == "left"
    assert side_of(translator("Fraktur iga kanan.")[0]) == "right"
    assert side_of(translator("Efusi pleura kedua sisi.")[0]) == "both"
    assert side_of(translator("Sudut kostofrenikus kanan kiri tumpul.")[0]) == "both"
    assert side_of(translator("Kardiomegali ringan.")[0]) == "none"


# --- engine wiring -----------------------------------------------------------------------------------


def _png(width: int = 400, height: int = 300) -> bytes:
    buf = BytesIO()
    Image.new("L", (width, height), 128).save(buf, format="PNG")
    return buf.getvalue()


def _engine_with_fake_predict(thresholds: dict, translator: Translator, pred: dict):
    pytest.importorskip("torch")
    pytest.importorskip("transformers")
    from backend.engine import Engine

    engine = Engine()
    engine.thresholds = thresholds
    engine.gating = gating_config(thresholds)
    engine.translate = translator
    engine.predict = lambda image, query_en: {k: (v.copy() if hasattr(v, "copy") else v) for k, v in pred.items()}
    engine._loaded = True  # load() becomes a no-op: no weights needed
    return engine


def test_engine_gates_before_selection(translator: Translator) -> None:
    pred = make_pred([0.25, 0.75], [0.9, 0.6])
    engine = _engine_with_fake_predict(E1, translator, pred)
    left, plain = engine.ground(_png(), "cxr.png", ["Efusi pleura kiri.", "Kardiomegali ringan."]).results

    assert left.query_en == "left pleural effusion" and left.side_check == "left"
    assert left.found and left.presence_score == pytest.approx(0.6)
    assert [(b.x1, b.x2) for b in left.boxes] == [(260.0, 340.0)]  # cx 0.75 of 400 px, image right

    # No side in the sentence: untouched by the gate.
    assert plain.side_check is None and plain.presence_score == pytest.approx(0.9)
    assert [(b.x1, b.x2) for b in plain.boxes] == [(60.0, 140.0), (260.0, 340.0)]


def test_engine_without_gating_key_keeps_old_behaviour(translator: Translator) -> None:
    old = {k: v for k, v in E1.items() if k != "gating"}
    engine = _engine_with_fake_predict(old, translator, make_pred([0.25, 0.75], [0.9, 0.6]))
    (left,) = engine.ground(_png(), "cxr.png", ["Efusi pleura kiri."]).results
    assert left.side_check is None and left.presence_score == pytest.approx(0.9)
    assert left.boxes[0].x1 == pytest.approx(60.0)  # wrong side stays on top, as before E1
