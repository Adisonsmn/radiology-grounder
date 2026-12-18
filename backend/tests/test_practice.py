"""'Coba sendiri' on the analysis page: scoring, fingerprints, sentence matching, the check endpoint and the
guarantee that the radiologist's boxes never leave the server before checking. No GPU, no model."""

import json
import os
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from backend.api import build_app
from backend.engine_mock import MockEngine, mock_case_bank
from backend.fingerprint import fingerprint, matches, mean_diff
from backend.imaging import load_image
from backend.practice import (
    MAX_USER_BOXES,
    Case,
    CaseBank,
    CaseBankError,
    Finding,
    PracticeInputError,
    agreement,
    iou,
    match_score,
    normalize_sentence,
    parse_cases,
    per_box_iou,
    validate_user_boxes,
    verdict,
)

ROOT = Path(__file__).resolve().parents[2]
SCORES = json.loads((Path(__file__).parent / "fixtures" / "practice_scores.json").read_text(encoding="utf-8"))
REAL_BANK = Path(os.getenv("GROUNDER_CASE_BANK_DIR") or ROOT / "case_bank")


# --- scoring ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("case", SCORES["iou"], ids=lambda c: c["name"])
def test_iou(case) -> None:
    assert iou(case["a"], case["b"]) == pytest.approx(case["expected"], abs=1e-9)
    assert iou(case["b"], case["a"]) == pytest.approx(case["expected"], abs=1e-9)


@pytest.mark.parametrize("case", SCORES["match_score"], ids=lambda c: c["name"])
def test_match_score(case) -> None:
    assert match_score(case["user"], case["gt"]) == pytest.approx(case["expected"], abs=1e-9)


@pytest.mark.parametrize("case", SCORES["verdict"], ids=lambda c: str(c["score"]))
def test_verdict(case) -> None:
    assert verdict(case["score"]) == case["expected"]


def test_agreement_uses_the_same_thresholds() -> None:
    assert [agreement(s) for s in (0.5, 0.49, 0.3, 0.29)] == ["tinggi", "sedang", "sedang", "rendah"]


def test_per_box_follows_the_one_to_one_matching() -> None:
    gt = [[0.1, 0.1, 0.3, 0.3]]
    assert per_box_iou([[0.1, 0.1, 0.3, 0.3], [0.1, 0.1, 0.3, 0.2]], gt) == [pytest.approx(1.0), 0.0]


@pytest.mark.parametrize(
    ("boxes", "message"),
    [
        ([[0.1, 0.1, 1.2, 0.5]], "antara 0 dan 1"),
        ([[0.5, 0.1, 0.4, 0.5]], "x1 harus < x2"),
        ([[0.1, 0.1, 0.2, 0.2]] * (MAX_USER_BOXES + 1), "Maksimal 4"),
        ([[0.1, 0.1, 0.2]], "4 angka"),
        ("not a list", "daftar"),
    ],
)
def test_invalid_user_boxes_are_refused(boxes, message) -> None:
    with pytest.raises(PracticeInputError, match=message):
        validate_user_boxes(boxes)


# --- sentence matching ----------------------------------------------------------------------------------------


def test_normalize_sentence_ignores_case_punctuation_and_spaces() -> None:
    assert normalize_sentence("  Aortic   ELONGATION. ") == "aortic elongation"
    assert normalize_sentence("High-density nodule, right base!") == "high density nodule right base"


def test_finding_lookup_is_exact_after_normalization() -> None:
    bank = mock_case_bank()
    case = bank.get("mock_02")
    assert bank.finding(case, "aortic elongation").text_en == "Aortic elongation."
    assert bank.finding(case, "AORTIC ELONGATION!!") is not None
    assert bank.finding(case, "Aortic elongation is present.") is None  # edited
    assert bank.finding(case, "Elongasi aorta.") is None  # Indonesian: no translation-based matching
    assert bank.finding(case, "Left pleural effusion.") is None  # another case's sentence


# --- fingerprints ---------------------------------------------------------------------------------------------


def _resave(png: bytes, fmt: str, **kw) -> bytes:
    img = Image.open(BytesIO(png))
    buf = BytesIO()
    img.save(buf, format=fmt, **kw)
    return buf.getvalue()


def _check_bank_fingerprints(bank: CaseBank) -> None:
    ids = [c.case_id for c in bank.cases]
    for i, a in enumerate(ids):  # no two bank images can be mistaken for each other
        for b in ids[i + 1:]:
            assert not matches(bank.fingerprints[a], bank.fingerprints[b]), (a, b)
    for c in bank.cases:
        png = bank.image_bytes(c)
        assert bank.recognize(_resave(png, "PNG"), "x.png") == c.case_id
        assert bank.recognize(_resave(png, "JPEG", quality=95), "x.jpg") == c.case_id
        # The file the browser gets (and uploads back) is still this case, never another one.
        shown, media_type = bank.display_image(c)
        assert len(shown) <= len(png)
        assert bank.recognize(shown, f"{c.case_id}.{'jpg' if media_type == 'image/jpeg' else 'png'}") == c.case_id


def test_mock_bank_fingerprints() -> None:
    _check_bank_fingerprints(mock_case_bank())


def test_real_bank_fingerprints_and_content() -> None:
    if not (REAL_BANK / "cases.json").is_file():
        pytest.skip(f"{REAL_BANK} not found (gitignored; built by tools/modal_case_bank.py)")
    bank = CaseBank.from_dir(REAL_BANK)
    _check_bank_fingerprints(bank)
    assert 15 <= len(bank.cases) <= 30
    assert len({c.image_id for c in bank.cases}) == len(bank.cases)
    assert sum(f.model_e1_hit is False for c in bank.cases for f in c.findings) >= 4
    for c in bank.cases:
        assert bank.display_image(c)[1] == "image/jpeg"  # real X-rays: the JPEG is the smaller file
        img = Image.open(BytesIO(bank.image_bytes(c)))
        assert img.mode == "L" and img.format == "PNG" and max(img.size) == 1024
        # The stored fingerprint (builder) equals the one the app computes through load_image.
        assert c.stored_fingerprint is not None and mean_diff(c.stored_fingerprint, bank.fingerprints[c.case_id]) == 0
        for f in c.findings:
            assert f.gt_boxes and all(0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1 for x1, y1, x2, y2 in f.gt_boxes)


def test_other_images_and_other_aspect_ratios_do_not_match() -> None:
    bank = mock_case_bank()
    png = bank.image_bytes(bank.get("mock_01"))
    other = BytesIO()
    Image.new("L", (600, 750), 90).save(other, format="PNG")
    assert bank.recognize(other.getvalue(), "o.png") is None
    # The same picture cropped to another aspect ratio (2 %): no match even though the pixels look alike.
    img = Image.open(BytesIO(png))
    cropped = BytesIO()
    img.crop((0, 0, img.width, int(img.height * 0.98))).save(cropped, format="PNG")
    assert bank.recognize(cropped.getvalue(), "c.png") is None
    # A smaller copy with the same aspect ratio still matches.
    small = BytesIO()
    img.resize((300, 375)).save(small, format="PNG")
    assert bank.recognize(small.getvalue(), "s.png") == "mock_01"
    assert bank.recognize(b"not an image", "x.png") is None
    assert matches(fingerprint(load_image(png, "a.png")), bank.fingerprints["mock_01"])


# --- cases.json -----------------------------------------------------------------------------------------------


def _case(cid="c1", image_id="img1", report=("Cardiomegaly.", "No effusion."), findings=None) -> dict:
    findings = findings if findings is not None else [{"text_en": "Cardiomegaly.", "gt_boxes": [[0.1, 0.1, 0.3, 0.3]]}]
    return {"case_id": cid, "image": f"{cid}.png", "image_id": image_id, "report": list(report), "findings": findings}


@pytest.mark.parametrize(
    "cases",
    [
        [_case(findings=[])],
        [_case(findings=[{"text_en": "Cardiomegaly.", "gt_boxes": [[0.3, 0.1, 0.1, 0.3]]}])],
        [_case(findings=[{"text_en": "Cardiomegaly.", "gt_boxes": []}])],
        [_case(findings=[{"text_en": "Not in the report.", "gt_boxes": [[0.1, 0.1, 0.3, 0.3]]}])],
        [_case(report=())],
        [_case("c1", "same"), _case("c2", "same")],
        [_case("c1", "a"), _case("c1", "b")],
    ],
    ids=["no findings", "flipped box", "no boxes", "finding not in report", "no report", "image twice", "id twice"],
)
def test_bad_cases_json_is_refused(cases) -> None:
    with pytest.raises(CaseBankError):
        parse_cases({"cases": cases})


def test_bank_without_its_images_is_refused(tmp_path: Path) -> None:
    (tmp_path / "cases.json").write_text(json.dumps({"cases": [_case()]}), encoding="utf-8")
    with pytest.raises(CaseBankError, match="not found"):
        CaseBank.from_dir(tmp_path)


# --- API ------------------------------------------------------------------------------------------------------

GT = [0.5, 0.5, 0.75, 0.75]


def _png(width=400, height=500, value=100) -> bytes:
    buf = BytesIO()
    Image.new("L", (width, height), value).save(buf, format="PNG")
    return buf.getvalue()


def _bank() -> CaseBank:
    case = Case(
        case_id="case_01", image="case_01.png", image_id="img1",
        report=("Left pleural effusion.", "Cardiomegaly.", "No pneumothorax."),
        findings=(
            Finding(text_en="Left pleural effusion.", gt_boxes=(tuple(GT),)),
            Finding(text_en="Cardiomegaly.", gt_boxes=((0.3, 0.4, 0.7, 0.8),)),
        ),
    )
    return CaseBank([case], {"case_01.png": _png()})


def _client(bank: CaseBank | None = None) -> TestClient:
    return TestClient(build_app(MockEngine(delay_s=0), static_dir=None, case_bank=bank if bank is not None else _bank()))


def _decision(found=True, boxes=None) -> dict:
    return {"found": found, "boxes": [GT] if boxes is None else boxes}


def _item(index, text, boxes=None, skipped=False, e1=None, v2="same") -> dict:
    e1 = e1 or _decision()
    return {"index": index, "text": text, "user_boxes": [] if skipped else (boxes or [GT]), "skipped": skipped,
            "model": {"e1": e1, "v2": e1 if v2 == "same" else v2}}


def _check(client, items, case_id="case_01"):
    return client.post("/api/practice/check", json={"case_id": case_id, "items": items})


def test_case_list_has_image_and_report_but_never_the_answer() -> None:
    resp = _client().get("/api/practice/cases")
    body = resp.json()
    assert body["attribution"].startswith("Kasus dan kotak radiolog dari dataset PadChest-GR")
    assert body["cases"] == [{"case_id": "case_01", "image_url": "/api/practice/cases/case_01/image",
                              "report": ["Left pleural effusion.", "Cardiomegaly.", "No pneumothorax."]}]
    for leak in ("gt", "box", "0.75", "img1", "hit", "finding"):
        assert leak not in resp.text.replace("image_url", ""), leak


def test_case_image_is_a_cached_jpeg_that_round_trips_through_ground() -> None:
    client = TestClient(build_app(MockEngine(delay_s=0), static_dir=None, case_bank=mock_case_bank()))
    for case in client.get("/api/practice/cases").json()["cases"]:
        resp = client.get(case["image_url"])
        assert resp.status_code == 200
        media_type = resp.headers["content-type"]
        assert media_type in ("image/jpeg", "image/png")
        assert resp.headers["cache-control"] == "public, max-age=86400"
        # What the browser does after "Pakai contoh kasus" + "Mulai latihan": upload the served file.
        name = f"{case['case_id']}.{'jpg' if media_type == 'image/jpeg' else 'png'}"
        ground = client.post("/api/ground", files={"image": (name, resp.content, media_type)},
                             data={"sentences": json.dumps(case["report"])})
        assert ground.status_code == 200
        assert ground.json()["practice_case_id"] == case["case_id"]
    assert client.get("/api/practice/cases/nope/image").status_code == 404


def test_ground_recognizes_the_case_and_never_sends_gt_boxes() -> None:
    client = _client()
    jpg = _resave(_png(), "JPEG", quality=95)
    resp = client.post("/api/ground", files={"image": ("a.jpg", jpg, "image/jpeg")},
                       data={"sentences": json.dumps(["Left pleural effusion.", "Cardiomegaly."])})
    assert resp.status_code == 200
    assert resp.json()["practice_case_id"] == "case_01"
    assert "gt_boxes" not in resp.text and "0.75" not in resp.text
    other = client.post("/api/ground", files={"image": ("b.png", _png(value=200), "image/png")},
                        data={"sentences": json.dumps(["Cardiomegaly."])})
    assert other.json()["practice_case_id"] is None


def test_sentence_with_gt_is_scored_against_the_radiologist() -> None:
    body = _check(_client(), [
        _item(0, "left pleural effusion", boxes=[GT]),  # case and punctuation differ: still matched
        _item(1, "Cardiomegaly.", boxes=[[0.0, 0.0, 0.1, 0.1]], e1=_decision(False, []), v2=None),
    ]).json()
    first, second = body["items"]
    assert first["has_gt"] and first["gt_boxes"] == [GT]
    assert first["user"] == {"score": pytest.approx(1.0), "verdict": "tepat"}
    assert first["model"]["e1"] == {"status": "found", "score": pytest.approx(1.0), "verdict": "tepat"}
    assert first["vs_model"] is None
    assert second["user"]["verdict"] == "meleset"
    assert second["model"] == {"e1": {"status": "not_found", "score": 0.0, "verdict": "meleset"}, "v2": None}


def test_edited_or_unknown_sentence_has_no_answer_key() -> None:
    body = _check(_client(), [
        _item(0, "Left pleural effusion is larger.", boxes=[[0.5, 0.5, 0.75, 0.7]]),
        _item(1, "No pneumothorax.", boxes=[[0.1, 0.1, 0.2, 0.2]], e1=_decision(False, []), v2=None),
    ]).json()
    edited, negative = body["items"]
    assert not edited["has_gt"] and edited["gt_boxes"] is None and edited["user"] is None
    assert edited["vs_model"]["e1"]["model_found"] is True
    assert edited["vs_model"]["e1"]["agreement"] == "tinggi" and edited["vs_model"]["e1"]["score"] == pytest.approx(0.8)
    assert negative["vs_model"] == {"e1": {"model_found": False, "score": None, "agreement": None}, "v2": None}


def test_skip_is_a_miss_with_gt_and_compared_with_the_model_without_gt() -> None:
    body = _check(_client(), [
        _item(0, "Left pleural effusion.", skipped=True),
        _item(2, "No pneumothorax.", skipped=True, e1=_decision(False, []), v2=_decision(True)),
    ]).json()
    with_gt, without_gt = body["items"]
    assert with_gt["skipped"] and with_gt["user"] == {"score": 0.0, "verdict": "meleset"}
    assert with_gt["gt_boxes"] == [GT]  # shown with "radiolog menandai area ini"
    assert without_gt["vs_model"]["e1"] == {"model_found": False, "score": None, "agreement": None}
    assert without_gt["vs_model"]["v2"] == {"model_found": True, "score": None, "agreement": None}


def test_own_image_without_case_compares_everything_with_the_model() -> None:
    for client in (_client(), TestClient(build_app(MockEngine(delay_s=0), static_dir=None))):  # with and without a bank
        body = _check(client, [_item(0, "Left pleural effusion.")], case_id=None).json()
        assert body["case_id"] is None
        assert body["items"][0]["has_gt"] is False and body["items"][0]["gt_boxes"] is None
        assert body["items"][0]["vs_model"]["e1"]["agreement"] == "tinggi"


@pytest.mark.parametrize(
    ("items", "message"),
    [
        ([_item(0, "x", boxes=[[0.1, 0.1, 1.5, 0.5]])], "antara 0 dan 1"),
        ([_item(0, "x", boxes=[[0.6, 0.1, 0.5, 0.5]])], "x1 harus < x2"),
        ([_item(0, "x", boxes=[[0.1, 0.1, 0.2, 0.2]] * 5)], "Maksimal 4"),
        ([{**_item(0, "x"), "skipped": True}], "Tidak ada"),
        ([{**_item(0, "x"), "user_boxes": []}], "minimal satu kotak"),
        ([_item(0, "x"), _item(0, "y")], "sekali"),
        ([], "1 sampai"),
    ],
)
def test_check_refuses_bad_input(items, message) -> None:
    resp = _check(_client(), items)
    assert resp.status_code == 400 and message in resp.json()["detail"]


def test_check_unknown_case_and_no_bank() -> None:
    assert _check(_client(), [_item(0, "x")], case_id="case_99").status_code == 404
    no_bank = TestClient(build_app(MockEngine(delay_s=0), static_dir=None))
    assert no_bank.get("/api/practice/cases").status_code == 503
    assert _check(no_bank, [_item(0, "x")], case_id="case_01").status_code == 404


# --- regression: the analysis endpoint is unchanged apart from practice_case_id -------------------------------


def test_ground_output_is_identical_with_the_case_bank() -> None:
    sentences = json.dumps(["Efusi pleura kiri.", "Tidak tampak pneumotoraks.", "Kardiomegali ringan."])

    def ground(app):
        with TestClient(app) as c:
            resp = c.post("/api/ground", files={"image": ("a.png", _png(640, 512), "image/png")}, data={"sentences": sentences})
        body = resp.json()
        body.pop("latency_ms")
        return body

    plain = ground(build_app(MockEngine(delay_s=0), static_dir=None))
    with_bank = ground(build_app(MockEngine(delay_s=0), static_dir=None, case_bank=mock_case_bank()))
    assert plain.pop("practice_case_id") is None and with_bank.pop("practice_case_id") is None
    assert with_bank == plain
    assert all(r["verifier"] is not None for r in plain["results"])  # E1 and V2 both compared
