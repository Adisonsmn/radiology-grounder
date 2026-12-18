import json
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.api import build_app
from backend.engine_mock import MockEngine
from backend.schemas import GroundResponse


@pytest.fixture
def client() -> TestClient:
    return TestClient(build_app(MockEngine(), static_dir=None))


def _png_bytes(width: int, height: int) -> bytes:
    buf = BytesIO()
    Image.new("L", (width, height)).save(buf, format="PNG")
    return buf.getvalue()


def test_ground_mock_response_matches_schema(client: TestClient) -> None:
    sentences = [
        "Terdapat efusi pleura minimal di basal paru kiri.",
        "Tidak tampak pneumotoraks.",
    ]
    resp = client.post(
        "/api/ground",
        files={"image": ("cxr.png", _png_bytes(1024, 768), "image/png")},
        data={"sentences": json.dumps(sentences)},
    )
    assert resp.status_code == 200, resp.text

    body = GroundResponse.model_validate(resp.json())  # raises if shape differs
    # The only field added for "Coba sendiri" (null for images outside the case bank).
    assert set(resp.json()) == {"image", "results", "model", "latency_ms", "practice_case_id"}
    assert resp.json()["practice_case_id"] is None
    assert (body.image.width, body.image.height) == (1024, 768)
    assert [r.sentence for r in body.results] == sentences

    found, negated = body.results
    assert found.found and len(found.boxes) == 1
    box = found.boxes[0]
    assert 0 <= box.x1 < box.x2 <= 1024 and 0 <= box.y1 < box.y2 <= 768
    assert found.query_en == "minimal pleural effusion in left lung base"
    assert not negated.found and negated.boxes == []
    assert negated.query_en == "no pneumothorax"
    assert body.model.version == "v1" and body.model.backbone == "swin-t"


def test_health_in_mock_mode(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.json() == {"status": "ok", "mode": "mock", "device": "cpu", "model_loaded": False}


def test_model_info_metrics_are_nested_and_null_in_mock(client: TestClient) -> None:
    resp = client.get("/api/model-info")
    assert resp.status_code == 200
    metrics = resp.json()["metrics"]
    method = {"ap50": None, "ap50_95": None, "acc1": None, "miou": None, "abstain_acc": None, "auroc": None}
    split = {"studies": None, "sentences": None, "boxes": None}
    effect = dict.fromkeys(
        (
            "hallucinations",
            "other_patient_found",
            "other_patient_reject",
            "wrong_side_reject",
            "auroc",
            "auroc_other_patient",
            "f1",
            "positives_detected",
        )
    )
    assert metrics == {
        "main": {"ours": method, "ours_verifier": method, "zero_shot": method, "medrpg": method},
        "dataset": {"train": split, "val": split, "test": split},
        "per_finding_ap50": {},
        "location": {
            "original_acc1": None,
            "swapped_moved": None,
            "zero_shot_swapped_moved": None,
            "neg_side_nacc": None,
            "neg_side_auroc": None,
        },
        "zero_shot_note": None,
        "dataset_total_boxes": None,
        "source": None,
        "verifier": {"e1": effect, "v2": effect, "negatives": None, "source": None},
    }
    assert resp.json()["thresholds"] == {"tau_p": None, "tau_b": None, "side_gating": False, "verifier": None}


def test_mock_sends_a_verifier_decision_per_sentence(client: TestClient) -> None:
    sentences = ["Kardiomegali.", "Efusi pleura kanan.", "Nodul paru.", "Infiltrat ringan.", "Tidak tampak massa."]
    resp = client.post(
        "/api/ground",
        files={"image": ("cxr.png", _png_bytes(400, 300), "image/png")},
        data={"sentences": json.dumps(sentences)},
    )
    body = GroundResponse.model_validate(resp.json())
    kept, _, _, rejected, negated = body.results
    assert kept.found and kept.verifier.found and kept.verifier.boxes == kept.boxes
    # The 4th sentence is found by E1 and rejected by the (fake) verifier: the UI's "ditolak verifier".
    assert rejected.found and not rejected.verifier.found and rejected.verifier.boxes == []
    assert not negated.found and not negated.verifier.found
