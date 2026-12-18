"""tools/build_case_bank.py on a small synthetic dataset (parquet + tar + predictions made here).

Skipped when pandas / pyarrow are not installed (pip install -r tools/requirements.txt).
"""

import io
import json
import pickle
import sys
import tarfile
from collections import Counter
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

pd = pytest.importorskip("pandas")
pytest.importorskip("pyarrow")

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import build_case_bank as cb  # noqa: E402

from backend.practice import CaseBank  # noqa: E402

THRESHOLDS = {"tau_p": 0.245, "tau_b": 0.3, "gating": {"enabled": True, "mode": "soft", "margin": 0.05, "alpha": 0.3}}
CATEGORIES = ["pleural effusion", "cardiomegaly", "nodule", "scoliosis", "aortic elongation", "atelectasis",
              "costophrenic angle blunting", "hemidiaphragm elevation", "fibrotic band", "air trapping"]
SIDES = ["left", "right", "both", "none"]
SIDE_WORD = {"left": "left", "right": "right", "both": "bilateral", "none": ""}
NEGATIVE = "No other significant alterations."


def _png(seed: int, sixteen_bit: bool = False) -> bytes:
    """A distinct picture per image (so pixel fingerprints differ)."""
    rng = np.random.default_rng(seed)
    arr = rng.integers(0, 255, size=(10, 8)).repeat(8, axis=0).repeat(8, axis=1)  # 80 x 64, blocky
    buf = io.BytesIO()
    if sixteen_bit:
        Image.fromarray((arr * 200).astype(np.uint16)).save(buf, format="PNG")
    else:
        Image.fromarray(arr.astype(np.uint8)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture()
def dataset(tmp_path: Path):
    """40 images (10 categories x 4), each with a primary positive sentence, a negative sentence and, on every
    5th image, a second positive sentence. Every 4th primary sentence is a model miss. Plus rows every filter
    must drop and one validation-split image."""
    queries, images, sentences, preds = [], [], [], {}
    k = 0
    for ci, cat in enumerate(CATEGORIES):
        for j in range(4):
            side = SIDES[(ci + j) % 4]
            gt = [0.55, 0.4, 0.8, 0.7] if side == "left" else [0.2, 0.4, 0.45, 0.7]
            img = f"img{k:03d}"
            text = f"{SIDE_WORD[side]} {cat} finding {k}.".strip().capitalize()
            report = [text, NEGATIVE]
            queries.append(dict(qid=f"test_pos{k}", image_id=img, split="test", qtype="pos", text_en=text,
                                boxes=json.dumps([gt]), labels=json.dumps([cat]), side=side))
            miss = k % 4 == 3
            preds[f"test_pos{k}"] = dict(boxes=np.array([[0.0, 0.0, 0.1, 0.1] if miss else gt], np.float32),
                                         scores=np.array([0.6], np.float32), presence=0.6)
            if k % 5 == 0:  # second positive sentence with 3 boxes (not eligible as primary, still GT)
                extra = f"Extra finding {k} with three areas."
                report.insert(1, extra)
                queries.append(dict(qid=f"test_pos{k}x", image_id=img, split="test", qtype="pos", text_en=extra,
                                    boxes=json.dumps([[0.1, 0.1, 0.2, 0.2]] * 3), labels=json.dumps(["nodule"]), side="none"))
                preds[f"test_pos{k}x"] = dict(boxes=np.zeros((0, 4), np.float32), scores=np.zeros(0, np.float32), presence=0.1)
            sentences += [dict(image_id=img, sent_idx=i, text_en=t) for i, t in enumerate(report)]
            images.append(dict(image_id=img, split="test"))
            k += 1

    def bad(qid, **kw):
        row = dict(qid=qid, image_id=f"bad_{qid}", split="test", qtype="pos", text_en="Cardiomegaly.",
                   boxes=json.dumps([[0.2, 0.2, 0.6, 0.6]]), labels=json.dumps(["cardiomegaly"]), side="none") | kw
        queries.append(row)
        images.append(dict(image_id=row["image_id"], split="test"))
        sentences.append(dict(image_id=row["image_id"], sent_idx=0, text_en=row["text_en"]))

    bad("neg", qtype="neg_other")
    bad("tiny", boxes=json.dumps([[0.1, 0.1, 0.15, 0.15]]))
    bad("generic", text_en="No other significant alterations.")
    bad("fragment", text_en="With persistent minimal peripheral atelectasis.")
    bad("long", text_en=" ".join(["word"] * 26))
    bad("no_label", labels="[]")
    queries.append(dict(qid="val_row", image_id="val_img", split="test", qtype="pos", text_en="Cardiomegaly.",
                        boxes=json.dumps([[0.2, 0.2, 0.6, 0.6]]), labels=json.dumps(["cardiomegaly"]), side="none"))
    images.append(dict(image_id="val_img", split="val"))
    sentences.append(dict(image_id="val_img", sent_idx=0, text_en="Cardiomegaly."))

    work = tmp_path / "work"
    (work / "ann").mkdir(parents=True)
    (work / "preds").mkdir()
    pd.DataFrame(queries).to_parquet(work / "ann" / "queries_test.parquet")
    pd.DataFrame(images).to_parquet(work / "ann" / "images.parquet")
    pd.DataFrame(sentences).to_parquet(work / "ann" / "sentences.parquet")
    (work / "preds" / "ft_tiny_test.pkl").write_bytes(pickle.dumps(preds))
    tar_path = tmp_path / "images_1024.tar"
    with tarfile.open(tar_path, "w") as tar:
        for i, im in enumerate(images):
            data = _png(i, sixteen_bit=(i == 0))
            info = tarfile.TarInfo(f"images/{im['image_id']}.png")
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    return work, tar_path, [im["image_id"] for im in images]


def _build(dataset, out: Path, n=15, seed=0, min_miss=4, demo=()):
    work, tar, _ = dataset
    return cb.build(work, tar, out, THRESHOLDS, work / "preds" / "ft_tiny_test.pkl", n, seed, min_miss, list(demo))


def test_dataset_keeps_reports_and_all_positive_sentences(dataset) -> None:
    work, _, _ = dataset
    data = cb.load_dataset(work, work / "preds" / "ft_tiny_test.pkl", THRESHOLDS)
    eligible = {f.qid for fs in data.findings.values() for f in fs if f.eligible}
    assert len(eligible) == 40
    assert not eligible & {"neg", "tiny", "generic", "fragment", "long", "no_label", "val_row"}
    assert "val_img" not in data.findings
    assert [f.qid for f in data.findings["img000"]] == ["test_pos0", "test_pos0x"]  # 3-box sentence kept as GT
    assert data.reports["img000"] == ["Left pleural effusion finding 0.", "Extra finding 0 with three areas.", NEGATIVE]


def test_same_seed_same_bank(dataset, tmp_path: Path) -> None:
    a = _build(dataset, tmp_path / "a")
    b = _build(dataset, tmp_path / "b")
    assert a == b
    for c in a:
        assert (tmp_path / "a" / c["image"]).read_bytes() == (tmp_path / "b" / c["image"]).read_bytes()
    assert _build(dataset, tmp_path / "c", seed=1) != a


def test_bank_respects_the_limits_and_loads_in_the_app(dataset, tmp_path: Path) -> None:
    cases = _build(dataset, tmp_path / "bank", n=15, min_miss=4)
    raw = json.loads((tmp_path / "bank" / "cases.json").read_text(encoding="utf-8"))
    primaries = {c["primary_qid"] for c in raw["cases"]}
    findings = [f for c in cases for f in c["findings"]]
    assert len(cases) == 15 and len({c["image_id"] for c in cases}) == 15
    assert max(Counter(f["category"] for f in findings if f["qid"] in primaries).values()) <= 2
    assert sum(f["model_e1_hit"] is False for f in findings) >= 4
    assert len(list((tmp_path / "bank").glob("*.png"))) == 15  # only the selected images
    for c in cases:
        assert c["report"][-1] == NEGATIVE and all(f["text_en"] in c["report"] for f in c["findings"])
        img = Image.open(tmp_path / "bank" / c["image"])
        assert img.mode == "L" and max(img.size) == 1024
    bank = CaseBank.from_dir(tmp_path / "bank")  # valid for the app; stored fingerprints = computed ones
    for c in bank.cases:
        assert (c.stored_fingerprint.pixels == bank.fingerprints[c.case_id].pixels).all()


def test_min_miss_counts_positive_sentences(dataset) -> None:
    work, _, _ = dataset
    data = cb.load_dataset(work, work / "preds" / "ft_tiny_test.pkl", THRESHOLDS)
    for min_miss in (0, 4, 8):
        chosen = cb.select_cases(data, 15, 0, min_miss)
        assert sum(f.hit is False for c in chosen for f in data.findings[c.image_id]) >= min_miss


def test_demo_images_are_found_by_fingerprint(dataset, tmp_path: Path) -> None:
    _, _, ids = dataset
    i_test, i_val = ids.index("img007"), ids.index("val_img")
    demo_dir = tmp_path / "demo"
    demo_dir.mkdir()
    # A test image saved again as JPEG (bytes differ, pixels nearly equal) and a validation image.
    gray = cb.to_gray(_png(i_test))
    gray.save(demo_dir / "04_demo.jpg", format="JPEG", quality=95)
    cb.to_gray(_png(i_val)).save(demo_dir / "05_val.png")
    cases = _build(dataset, tmp_path / "bank", demo=sorted(demo_dir.iterdir()))
    report = json.loads((tmp_path / "bank" / "build_report.json").read_text(encoding="utf-8"))
    found = {d["file"]: d for d in report["demo"]}
    assert found["04_demo.jpg"]["image_id"] == "img007" and found["04_demo.jpg"]["split"] == "test"
    assert found["05_val.png"]["image_id"] == "val_img" and found["05_val.png"]["split"] == "val"
    image_ids = {c["image_id"] for c in cases}
    assert "img007" in image_ids and "val_img" not in image_ids


def test_side_gating_is_applied_to_the_predictions() -> None:
    pred = dict(boxes=np.array([[0.1, 0.4, 0.3, 0.6], [0.6, 0.4, 0.8, 0.6]], np.float32),
                scores=np.array([0.7, 0.5], np.float32), presence=0.7)
    hit, top, presence, _ = cb.e1_check(pred, "Left pleural effusion.", [[0.6, 0.4, 0.8, 0.6]], 0.245,
                                        {"mode": "soft", "margin": 0.05, "alpha": 0.3})
    assert hit and top == pytest.approx([0.6, 0.4, 0.8, 0.6]) and presence == pytest.approx(0.5)


def test_n_outside_15_to_30_is_refused(dataset, tmp_path: Path) -> None:
    with pytest.raises(SystemExit):
        _build(dataset, tmp_path / "x", n=10)
