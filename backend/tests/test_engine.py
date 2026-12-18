"""Model engine tests.

Unit tests (always run, no model or torch needed): translation, query normalization, box selection
and scaling. Expected `to_english` values were produced by running the notebook's own cell 10.1
(reference/radiology_grounder.ipynb) on the same inputs.

Integration tests load the real model and are skipped only when the model folder is absent
(weights are never in git). On a laptop CPU each sentence takes tens of seconds.
"""

import base64
import json
import os
from io import BytesIO
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.grounding import gating_config, norm_text, scale_boxes, select_boxes
from backend.metrics_extra import load_metrics_extra, side_gating_test_metrics
from backend.schemas import GroundResponse
from backend.translate import (
    EXTRA_TERMS_PATH,
    Translator,
    load_term_file,
    merge_term_maps,
    to_english_with,
)

ROOT = Path(__file__).resolve().parents[2]
NOTEBOOK_TERMS = Path(__file__).with_name("fixtures") / "term_map_notebook.json"  # == notebook TERM_MAP
MODEL_DIR = Path(os.getenv("GROUNDER_MODEL_DIR") or ROOT / "models" / "radiology_grounder_ft_tiny")


@pytest.fixture(scope="module")
def translator() -> Translator:
    terms = merge_term_maps(load_term_file(NOTEBOOK_TERMS), load_term_file(EXTRA_TERMS_PATH))
    return Translator(terms, use_mt=False)


# --- translation ---------------------------------------------------------------------------------


def test_to_english_matches_notebook(translator: Translator) -> None:
    # Values from running the notebook's to_english.
    assert translator("efusi pleura kiri") == ("left pleural effusion", True)
    assert translator("fraktur iga kanan") == ("right rib fracture", True)


def test_to_english_negation_uses_extra_terms(translator: Translator) -> None:
    # The notebook alone gives "tidak pleural effusion" ("tidak" is not in its TERM_MAP).
    assert translator("tidak tampak efusi pleura") == ("no pleural effusion", True)
    notebook_only = sorted(load_term_file(NOTEBOOK_TERMS), key=lambda x: -len(x[0]))
    assert to_english_with("tidak tampak efusi pleura", notebook_only) == ("tidak pleural effusion", True)


def test_to_english_full_report_sentences(translator: Translator) -> None:
    assert translator("Terdapat efusi pleura minimal di basal paru kiri.") == (
        "minimal pleural effusion in left lung base",
        True,
    )
    assert translator("Kardiomegali ringan.") == ("mild cardiomegaly", True)
    assert translator("efusi pleura sisi kanan")[0] == "right pleural effusion side"


def test_english_text_is_left_unchanged(translator: Translator) -> None:
    assert translator("Left pleural effusion.") == ("Left pleural effusion.", False)


def test_merge_prefers_model_terms_and_sorts_longest_first() -> None:
    merged = merge_term_maps([("paru", "lung"), ("ringan", "mild")], [("ringan", "light"), ("tidak tampak", "no")])
    assert merged == [("tidak tampak", "no"), ("ringan", "mild"), ("paru", "lung")]


def test_extra_terms_file() -> None:
    extra = load_term_file(EXTRA_TERMS_PATH)
    # The original five, then report vocabulary (see test_translate_coverage.py).
    assert extra[:5] == [
        ("tidak tampak", "no"),
        ("tidak terlihat", "no"),
        ("tidak", "no"),
        ("sisi", "side"),
        ("ringan", "mild"),
    ]
    assert ("dalam batas normal", "within normal limits") in extra
    idn = [i for i, _ in extra]
    assert len(idn) == len(set(idn))  # no duplicate Indonesian terms
    # New entries never duplicate a model term (the original "ringan" does; the model's wins anyway).
    assert not set(idn[5:]) & {i for i, _ in load_term_file(NOTEBOOK_TERMS)}


def test_machine_translation_only_when_enabled() -> None:
    calls: list[str] = []

    def fake_mt(text: str) -> str:
        calls.append(text)
        return "translated by mt"

    terms = sorted(load_term_file(NOTEBOOK_TERMS), key=lambda x: -len(x[0]))
    leftover = "efusi pleura tidak jelas"  # "tidak" survives the notebook dictionary

    assert Translator(terms, use_mt=False, mt=fake_mt)(leftover)[0] == "pleural effusion tidak jelas"
    assert calls == []
    assert Translator(terms, use_mt=True, mt=fake_mt)(leftover) == ("translated by mt", True)
    assert Translator(terms, use_mt=True, mt=fake_mt)("efusi pleura kiri") == ("left pleural effusion", True)
    assert Translator(terms, use_mt=True, mt=fake_mt)("cardiomegaly") == ("cardiomegaly", False)
    assert calls == [leftover]


# --- query normalization, selection, scaling -------------------------------------------------------


def test_norm_text() -> None:
    assert norm_text("Left pleural effusion.") == "left pleural effusion ."
    assert norm_text("  Effusion. Left  side;  ") == "effusion, left side ."


def test_not_found_below_presence_threshold() -> None:
    found, keep = select_boxes(0.2, np.array([0.9, 0.5], np.float32), tau_p=0.25, tau_b=0.3)
    assert found is False and keep.tolist() == []


def test_found_without_confident_box_keeps_top1() -> None:
    found, keep = select_boxes(0.26, np.array([0.26, 0.1], np.float32), tau_p=0.25, tau_b=0.3)
    assert found is True and keep.tolist() == [0]


def test_found_keeps_boxes_above_box_threshold() -> None:
    found, keep = select_boxes(0.8, np.array([0.8, 0.45, 0.3, 0.29], np.float32), tau_p=0.25, tau_b=0.3)
    assert found is True and keep.tolist() == [0, 1, 2]


def test_scale_boxes_to_original_pixels() -> None:
    boxes = np.array([[0, 0, 1, 1], [0.25, 0.5, 0.75, 1.0], [1 / 3, 0.123456, 0.5, 0.987654]], np.float32)
    assert scale_boxes(boxes, 2048, 1700) == [
        (0.0, 0.0, 2048.0, 1700.0),
        (512.0, 850.0, 1536.0, 1700.0),
        (682.7, 209.9, 1024.0, 1679.0),
    ]
    assert scale_boxes(np.zeros((0, 4), np.float32), 10, 10) == []


# --- integration (real model) ----------------------------------------------------------------------

needs_model = pytest.mark.skipif(
    not (MODEL_DIR / "model.safetensors").is_file(),
    reason=f"Model folder {MODEL_DIR} not found (weights are gitignored; extract the export to models/).",
)


def _png_bytes(width: int, height: int) -> bytes:
    y, x = np.mgrid[0:height, 0:width]
    pixels = (np.hypot(x - width / 2, y - height / 2) / max(width, height) * 255).astype(np.uint8)
    buf = BytesIO()
    Image.fromarray(pixels).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture(scope="module")
def engine():
    from backend.engine import Engine

    eng = Engine(MODEL_DIR)
    eng.load()
    return eng


@pytest.fixture(scope="module")
def client(engine):
    from backend.api import build_app

    with TestClient(build_app(engine, static_dir=None)) as c:  # runs the lifespan (load is a no-op now)
        yield c


def _assert_boxes_inside(body: GroundResponse) -> None:
    for r in body.results:
        decisions = [r] + ([r.verifier] if r.verifier is not None else [])  # E1, and V2 when loaded
        for d in decisions:
            assert d.found or d.boxes == []
            for b in d.boxes:
                assert 0 <= b.x1 <= b.x2 <= body.image.width and 0 <= b.y1 <= b.y2 <= body.image.height
                assert 0 <= b.score <= 1


@needs_model
def test_model_term_map_matches_notebook_fixture() -> None:
    assert load_term_file(MODEL_DIR / "term_map_id_en.json") == load_term_file(NOTEBOOK_TERMS)


@needs_model
def test_health_reports_loaded_model(client: TestClient, engine) -> None:
    assert client.get("/api/health").json() == {
        "status": "ok",
        "mode": "model",
        "device": engine.device.type,
        "model_loaded": True,
    }


@needs_model
def test_model_info_comes_from_export(client: TestClient, engine) -> None:
    info = json.loads((MODEL_DIR / "model_info.json").read_text(encoding="utf-8"))["test_metrics"]
    thr = json.loads((MODEL_DIR / "thresholds.json").read_text(encoding="utf-8"))
    # With E1 gating (as measured), the E1 test numbers from metrics_extra.json replace the export's.
    info = {**info, **(side_gating_test_metrics(load_metrics_extra(), thr, gating_config(thr)) or {})}
    body = client.get("/api/model-info").json()
    # The version names what runs: the export, E1 side gating, the verifier (when it loaded).
    gated = gating_config(thr) is not None
    expected = "ft_tiny" + (" + E1" if gated else "") + (" + verifier BioViL" if engine.verifier is not None else "")
    assert body["version"] == expected and body["backbone"] == "Swin-T"
    if engine.verifier is not None and gated:
        # V2 measured with exactly this configuration: V2 row + E1/V2 comparison from metrics_extra.json.
        assert body["updated"] == "2026-12-18"
        v2 = body["metrics"]["main"]["ours_verifier"]
        assert v2 == {"ap50": 0.477, "ap50_95": 0.175, "acc1": 0.544, "miou": 0.441, "abstain_acc": 0.83, "auroc": 0.893}
        assert body["metrics"]["verifier"]["v2"]["hallucinations"] == 255
        assert body["metrics"]["verifier"]["e1"]["hallucinations"] == 396
    ours = body["metrics"]["main"]["ours"]
    assert ours["ap50"] == info["AP50"] and ours["abstain_acc"] == info["N-Acc"] and ours["miou"] == info["mIoU (set)"]
    assert ours["acc1"] == info["Acc@1"] and ours["auroc"] == info["AUROC"] and ours["ap50_95"] == info["AP50:95"]
    assert body["metrics"]["location"]["neg_side_nacc"] == info["N-Acc neg_side"]
    assert body["metrics"]["location"]["neg_side_auroc"] == info["AUROC neg_side"]
    metrics = body["metrics"]
    # Merged from backend/metrics_extra.json.
    assert metrics["main"]["zero_shot"] == {
        "ap50": 0.006, "ap50_95": 0.001, "acc1": 0.011, "miou": 0.0, "abstain_acc": 1.0, "auroc": 0.455,
    }
    assert metrics["dataset"]["test"] == {"studies": 915, "sentences": 2112, "boxes": None}
    assert metrics["dataset_total_boxes"] == 7733
    assert metrics["zero_shot_note"].startswith("Zero-shot Swin-T") and "2.740" in metrics["source"]
    # Still unmeasured for the final model.
    assert set(metrics["main"]["medrpg"].values()) == {None}
    assert metrics["per_finding_ap50"] == {}
    assert metrics["location"]["original_acc1"] is None and metrics["location"]["swapped_moved"] is None
    # Decision thresholds straight from the export (shown in the PDF header).
    # V2 verifier thresholds from verifier2_config.json, only when the verifier loaded.
    v2 = None
    if engine.verifier is not None:
        cfg = json.loads((engine.verifier_dir / "verifier2_config.json").read_text(encoding="utf-8"))
        v2 = {k: cfg[k] for k in ("beta", "tau_p", "tau_b")}
    assert body["thresholds"] == {
        "tau_p": thr["tau_p"], "tau_b": thr["tau_b"], "side_gating": gating_config(thr) is not None, "verifier": v2,
    }


@needs_model
def test_ground_png_with_model(client: TestClient, engine) -> None:
    resp = client.post(
        "/api/ground",
        files={"image": ("cxr.png", _png_bytes(640, 512), "image/png")},
        data={"sentences": json.dumps(["Kardiomegali ringan."])},
    )
    assert resp.status_code == 200, resp.text
    body = GroundResponse.model_validate(resp.json())
    assert (body.image.width, body.image.height) == (640, 512)
    assert body.image.preview_url is None  # PNG/JPG: the browser shows its own copy
    assert body.results[0].query_en == "mild cardiomegaly"
    assert body.latency_ms > 0
    assert body.model.version == engine.info().version  # e.g. "ft_tiny + E1 + verifier BioViL"
    assert body.model.version.startswith("ft_tiny")
    if engine.verifier is not None:
        assert 0 <= body.results[0].verifier.v <= 1
    _assert_boxes_inside(body)


@needs_model
def test_ground_dicom_sends_png_preview(client: TestClient) -> None:
    from backend.tests.test_imaging import gradient, make_dicom

    resp = client.post(
        "/api/ground",
        files={"image": ("scan.dcm", make_dicom(np.tile(gradient(rows=1), (300, 120)), window=(1000, 400)), "application/dicom")},
        data={"sentences": json.dumps(["Efusi pleura kanan."])},
    )
    assert resp.status_code == 200, resp.text
    body = GroundResponse.model_validate(resp.json())
    prefix = "data:image/png;base64,"
    assert body.image.preview_url and body.image.preview_url.startswith(prefix)
    preview = Image.open(BytesIO(base64.b64decode(body.image.preview_url[len(prefix):])))
    assert preview.size == (body.image.width, body.image.height) == (360, 300)
    _assert_boxes_inside(body)


@needs_model
def test_predict_boxes_are_normalized_and_sorted(engine) -> None:
    rgb = Image.open(BytesIO(_png_bytes(500, 400))).convert("RGB")
    pred = engine.predict(rgb, "left pleural effusion")
    assert pred["boxes"].shape[1] == 4 and len(pred["boxes"]) <= int(engine.thresholds["topk"])
    assert np.all((pred["boxes"] >= 0) & (pred["boxes"] <= 1))
    assert np.all(np.diff(pred["scores"]) <= 1e-6)  # descending after NMS
    assert pred["presence"] == pytest.approx(float(pred["scores"][0]))
    for x1, y1, x2, y2 in scale_boxes(pred["boxes"], 500, 400):
        assert 0 <= x1 <= x2 <= 500 and 0 <= y1 <= y2 <= 400
