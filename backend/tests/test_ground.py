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
    assert set(resp.json()) == {"image", "results", "model", "latency_ms"}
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
