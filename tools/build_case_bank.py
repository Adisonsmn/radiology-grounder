"""Build the "Coba sendiri" case bank from the PadChest-GR test split.

    python tools/build_case_bank.py --work <padchest_gr/work> --tar <images_1024.tar> --out case_bank
        [--thresholds models/radiology_grounder_ft_tiny/thresholds.json] [--preds <work>/preds/ft_tiny_test.pkl]
        [--n 24] [--seed 0] [--min-miss 4] [--demo 01.png 02.png ...] [--summary-only]

One case per image (only the selected images are copied, never the whole dataset):
  cases.json          per case: the whole report (sentences.parquet, original order), every positive
                      sentence (qtype "pos") with the radiologist's boxes, and the 32x32 pixel fingerprint.
                      Server side only: the browser never gets the boxes before checking.
  case_XX.png         8-bit grayscale, longest side 1024
  build_report.json   per sentence the E1 top-1 box from the predictions file, demo-image lookup (audit only)

Selection: each image is picked through one "primary" positive sentence that passes the filters (1-2 boxes
each >= 0.5% of the image, <= 25 words, no generic sentence or continuation); <= 2 cases per primary
category, one case per image, sides balanced, common categories first. `model_e1_hit` (per sentence) = E1
(predictions file + gate_side with thresholds.json "gating") finds it (presence >= tau_p) and its top-1 box
has IoU >= 0.5 with a radiologist box. Images are added first until >= --min-miss positive sentences of the
bank are model misses. --demo images are looked up by fingerprint in the tar: one found in the test split
becomes a case (counted in --n); one from another split is only reported. Deterministic for a given --seed.

Needs pandas + pyarrow (tools/requirements.txt). From the app it imports only backend/grounding.py (numpy),
backend/fingerprint.py (PIL + numpy) and backend/sentence_key.py (stdlib).
"""

import argparse
import io
import json
import pickle
import random
import re
import sys
import tarfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.fingerprint import best_match, fingerprint  # noqa: E402
from backend.grounding import gate_side  # noqa: E402  (E1, unchanged)
from backend.sentence_key import normalize_sentence  # noqa: E402

SOURCE = "PadChest-GR (test split)"
MIN_BOX_AREA = 0.005
MAX_WORDS = 25
MAX_PER_CATEGORY = 2
HIT_IOU = 0.5
LONG_SIDE = 1024
# Sentences that name no specific finding.
GENERIC = re.compile(r"^\s*(no|without)\b.*\b(other|significant|relevant|alterations?|changes?|findings?)\b", re.I)
# Continuations of the previous report sentence ("With ...", "Associated ..."): unclear on their own.
FRAGMENT = re.compile(r"^\s*(with|associated|also|and|as well|which|in relation|related|probably|likely|possibly)\b", re.I)
NONSPECIFIC_LABELS = {"chronic changes", "normal", "exclude", "unchanged", "suboptimal study"}
# Common findings first (the rest follow by frequency).
PRIORITY = [
    "pleural effusion", "cardiomegaly", "costophrenic angle blunting", "aortic elongation", "scoliosis",
    "nodule", "atelectasis", "laminar atelectasis", "apical pleural thickening", "hemidiaphragm elevation",
    "aortic atheromatosis", "vertebral degenerative changes", "infiltrates", "alveolar pattern",
    "calcified granuloma", "callus rib fracture", "pneumonia", "consolidation", "increased density",
    "fibrotic band", "vascular hilar enlargement", "air trapping", "interstitial pattern", "volume loss",
]


@dataclass
class Finding:
    """One positive sentence (qtype "pos") of a test image with the radiologist's boxes."""

    qid: str
    image_id: str
    text_en: str
    category: str
    side: str
    gt_boxes: list
    eligible: bool  # passes the filters, so it can be the case's primary sentence
    hit: bool | None  # None: no prediction for this qid
    top_box: list | None
    presence: float | None
    top_iou: float | None


@dataclass
class Dataset:
    findings: dict[str, list[Finding]]  # image_id -> positive sentences (test split)
    reports: dict[str, list[str]]  # image_id -> whole report, original order
    splits: dict[str, str]  # image_id -> split (all images)


def box_iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def valid_box(b) -> bool:
    return len(b) == 4 and all(0.0 <= v <= 1.0 for v in b) and b[0] < b[2] and b[1] < b[3]


def e1_check(pred: dict, text: str, gt: list, tau_p: float, gating: dict | None):
    """(hit, top-1 box, presence, top-1 IoU) of the E1 decision for one query."""
    p = {"boxes": np.asarray(pred["boxes"], np.float32).reshape(-1, 4),
         "scores": np.asarray(pred["scores"], np.float32), "presence": float(pred["presence"])}
    if gating:
        p = gate_side(p, text, **gating)
    if len(p["boxes"]) == 0:
        return False, None, p["presence"], None
    top = [float(v) for v in p["boxes"][0]]
    best = max(box_iou(top, g) for g in gt)
    return bool(p["presence"] >= tau_p and best >= HIT_IOU), top, p["presence"], best


def _json_list(v) -> list:
    return json.loads(v) if isinstance(v, str) else list(v)


def eligible_primary(text: str, boxes: list, labels: list) -> bool:
    if not (1 <= len(boxes) <= 2) or any((b[2] - b[0]) * (b[3] - b[1]) < MIN_BOX_AREA for b in boxes):
        return False
    if len(text.split()) > MAX_WORDS or GENERIC.search(text) or FRAGMENT.search(text):
        return False
    return bool(labels) and str(labels[0]) not in NONSPECIFIC_LABELS


def load_dataset(work: Path, preds_path: Path, thresholds: dict) -> Dataset:
    q = pd.read_parquet(work / "ann" / "queries_test.parquet")
    images = pd.read_parquet(work / "ann" / "images.parquet")
    sentences = pd.read_parquet(work / "ann" / "sentences.parquet")
    splits = dict(zip(images["image_id"], images["split"]))
    q = q[(q["qtype"] == "pos") & (q["split"] == "test") & q["image_id"].map(splits).eq("test")]
    preds = pickle.loads(preds_path.read_bytes()) if preds_path and preds_path.is_file() else {}
    g = thresholds.get("gating") or {}
    gating = {k: g[k] for k in ("mode", "margin", "alpha") if k in g} if g.get("enabled") else None
    tau_p = float(thresholds["tau_p"])

    reports: dict[str, list[str]] = {}
    test_ids = set(q["image_id"])
    for row in sentences[sentences["image_id"].isin(test_ids)].sort_values(["image_id", "sent_idx"]).itertuples(index=False):
        text = str(row.text_en).strip()
        if text:
            reports.setdefault(row.image_id, []).append(text)

    findings: dict[str, list[Finding]] = {}
    for row in q.sort_values("qid").itertuples(index=False):
        boxes = [[float(v) for v in b] for b in _json_list(row.boxes)]
        labels = _json_list(row.labels)
        text = str(row.text_en).strip()
        keys = {normalize_sentence(s) for s in reports.get(row.image_id, [])}
        if not boxes or not all(valid_box(b) for b in boxes) or normalize_sentence(text) not in keys:
            continue  # the app could never match it to a report sentence
        if any(normalize_sentence(f.text_en) == normalize_sentence(text) for f in findings.get(row.image_id, [])):
            continue  # same sentence twice in one report: keep the first
        hit = top = presence = top_iou = None
        if row.qid in preds:
            hit, top, presence, top_iou = e1_check(preds[row.qid], text, boxes, tau_p, gating)
        findings.setdefault(row.image_id, []).append(Finding(
            row.qid, row.image_id, text, str(labels[0]) if labels else "", str(row.side or "none"), boxes,
            eligible_primary(text, boxes, labels), hit, top, presence, top_iou))
    return Dataset(findings, reports, splits)


def select_cases(data: Dataset, n: int, seed: int, min_miss: int, forced: list[str] = ()) -> list[Finding]:
    """Primary sentence of each selected image. Forced (demo) images first, then images whose sentences the
    model misses until >= min_miss misses (one per category), then common categories first; <= 2 per
    primary category, one case per image, sides balanced. Deterministic for a given seed."""
    rng = random.Random(seed)
    cands = sorted((f for fs in data.findings.values() for f in fs if f.eligible), key=lambda f: f.qid)
    rng.shuffle(cands)
    by_cat: dict[str, list[Finding]] = {}
    for c in cands:
        by_cat.setdefault(c.category, []).append(c)
    freq = Counter(c.category for c in cands)
    cat_order = [c for c in PRIORITY if c in by_cat] + sorted(
        (c for c in by_cat if c not in PRIORITY), key=lambda c: (-freq[c], c))

    chosen: list[Finding] = []
    used_images: set[str] = set()
    per_cat: Counter = Counter()
    per_side: Counter = Counter()

    def take(f: Finding) -> None:
        chosen.append(f); used_images.add(f.image_id)
        per_cat[f.category] += 1; per_side[f.side] += 1

    def misses() -> int:
        return sum(f.hit is False for c in chosen for f in data.findings[c.image_id])

    for image_id in forced:
        fs = data.findings.get(image_id, [])
        if fs and image_id not in used_images and len(chosen) < n:
            take(next((f for f in fs if f.eligible), fs[0]))

    def fill(accept, per_category: int, done) -> None:
        for cat in cat_order:
            while not done() and per_cat[cat] < per_category:
                options = [c for c in by_cat[cat] if c.image_id not in used_images and accept(c)]
                if not options:
                    break
                take(min(options, key=lambda c: per_side[c.side]))  # first in shuffled order on ties

    fill(lambda c: c.hit is False, 1, lambda: misses() >= min_miss or len(chosen) >= n)
    fill(lambda c: True, MAX_PER_CATEGORY, lambda: len(chosen) >= n)
    rng.shuffle(chosen)
    return chosen


def to_gray(data: bytes) -> Image.Image:
    """8-bit grayscale, longest side 1024 (16-bit data is stretched, not clipped)."""
    with Image.open(io.BytesIO(data)) as img:
        if img.mode in ("I", "I;16", "I;16B", "I;16L", "F"):
            arr = np.asarray(img, dtype=np.float64)
            lo, hi = float(arr.min()), float(arr.max())
            arr = (arr - lo) / (hi - lo) * 255 if hi > lo else np.zeros_like(arr)
            gray = Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8))
        else:
            gray = img.convert("L")
    if max(gray.size) != LONG_SIDE:
        s = LONG_SIDE / max(gray.size)
        gray = gray.resize((max(1, round(gray.width * s)), max(1, round(gray.height * s))), Image.LANCZOS)
    return Image.frombytes("L", gray.size, gray.tobytes())  # no metadata


def to_png(gray: Image.Image) -> bytes:
    buf = io.BytesIO()
    gray.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def iter_tar_images(tar_path: Path, wanted: set[str] | None):
    """(image_id, bytes) for every image in the tar (or only `wanted`), by file-name stem."""
    seen = set()
    with tarfile.open(tar_path) as tar:
        for m in tar:
            stem = Path(m.name).stem
            if m.isfile() and stem not in seen and (wanted is None or stem in wanted):
                seen.add(stem)
                yield stem, tar.extractfile(m).read()
                if wanted is not None and len(seen) == len(wanted):
                    return


def find_demo_images(demo: list[Path], tar: Path, splits: dict[str, str]) -> list[dict]:
    """Look up each demo image by pixel fingerprint among all dataset images in the tar."""
    demo_fps = {p.name: fingerprint(Image.open(p)) for p in demo}
    tar_fps = {iid: fingerprint(to_gray(data)) for iid, data in iter_tar_images(tar, None) if iid in splits}
    out = []
    for name, fp in demo_fps.items():
        iid, diff = best_match(fp, tar_fps)
        out.append({"file": name, "image_id": iid, "split": splits.get(iid) if iid else None,
                    "mean_diff": round(diff, 3) if diff != float("inf") else None})
    return out


def summary(chosen: list[Finding], data: Dataset, demo: list[dict]) -> str:
    findings = [f for c in chosen for f in data.findings[c.image_id]]
    cats = Counter(c.category for c in chosen)
    lines = [f"{len(chosen)} cases, {len(findings)} positive sentences with boxes "
             f"({sum(len(data.reports[c.image_id]) for c in chosen)} report sentences)"]
    lines.append("primary categories:")
    lines += [f"  {k}: {v}" for k, v in sorted(cats.items(), key=lambda t: (-t[1], t[0]))]
    lines.append("primary sides: " + ", ".join(f"{k} {v}" for k, v in sorted(Counter(c.side for c in chosen).items())))
    lines.append(f"model_e1_hit per positive sentence: false {sum(f.hit is False for f in findings)}, "
                 f"true {sum(f.hit is True for f in findings)}, unknown {sum(f.hit is None for f in findings)}")
    for d in demo:
        where = f"{d['image_id']} (split {d['split']}, diff {d['mean_diff']})" if d["image_id"] else f"not found (closest diff {d['mean_diff']})"
        added = d["image_id"] in {c.image_id for c in chosen}
        lines.append(f"demo {d['file']}: {where}{' -> case' if added else ' -> not added'}")
    return "\n".join(lines)


def build(work: Path, tar: Path, out: Path, thresholds: dict, preds: Path, n: int, seed: int, min_miss: int,
          demo: list[Path] = (), summary_only: bool = False) -> list[dict]:
    if not 15 <= n <= 30:
        raise SystemExit("--n must be between 15 and 30")
    data = load_dataset(work, preds, thresholds)
    demo_info = find_demo_images(list(demo), tar, data.splits) if demo else []
    forced = [d["image_id"] for d in demo_info if d["image_id"] and d["split"] == "test" and d["image_id"] in data.findings]
    chosen = select_cases(data, n, seed, min_miss, forced)
    if len(chosen) < n:
        raise SystemExit(f"only {len(chosen)} cases pass the filters, --n {n} requested")
    print(summary(chosen, data, demo_info))
    if summary_only:
        return []
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise SystemExit(f"{out} is not empty")
    raw = dict(iter_tar_images(tar, {c.image_id for c in chosen}))
    missing = {c.image_id for c in chosen} - set(raw)
    if missing:
        raise SystemExit(f"{len(missing)} selected images not in {tar}: {sorted(missing)[:3]}")
    demo_by_image = {d["image_id"]: d["file"] for d in demo_info if d["image_id"]}
    cases, report = [], []
    for i, primary in enumerate(chosen, start=1):
        cid, iid = f"case_{i:02d}", primary.image_id
        gray = to_gray(raw[iid])
        (out / f"{cid}.png").write_bytes(to_png(gray))
        fs = data.findings[iid]
        cases.append({
            "case_id": cid, "image": f"{cid}.png", "image_id": iid, "report": data.reports[iid],
            "findings": [{"qid": f.qid, "text_en": f.text_en, "category": f.category, "side": f.side,
                          "gt_boxes": f.gt_boxes, "model_e1_hit": f.hit} for f in fs],
            "primary_qid": primary.qid, "fingerprint": fingerprint(gray).to_json(), "source": SOURCE,
        })
        report.append({"case_id": cid, "demo_file": demo_by_image.get(iid), "findings": [
            {"qid": f.qid, "e1_top_box": f.top_box, "e1_presence": f.presence, "e1_top_iou": f.top_iou} for f in fs]})
    meta = {"source": SOURCE, "seed": seed, "n": n, "min_miss": min_miss}
    (out / "cases.json").write_text(json.dumps({**meta, "cases": cases}, indent=1), encoding="utf-8")
    (out / "build_report.json").write_text(json.dumps({**meta, "demo": demo_info, "cases": report}, indent=1), encoding="utf-8")
    return cases


def main(argv=None) -> None:
    root = Path(__file__).resolve().parents[1]
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--work", type=Path, required=True, help="padchest_gr/work (ann/, preds/)")
    ap.add_argument("--tar", type=Path, required=True, help="images_1024.tar")
    ap.add_argument("--out", type=Path, default=root / "case_bank")
    ap.add_argument("--thresholds", type=Path, default=root / "models" / "radiology_grounder_ft_tiny" / "thresholds.json")
    ap.add_argument("--preds", type=Path, default=None, help="default: <work>/preds/ft_tiny_test.pkl")
    ap.add_argument("--n", type=int, default=24)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--min-miss", type=int, default=4)
    ap.add_argument("--demo", type=Path, nargs="*", default=[], help="demo images to look up (added when in the test split)")
    ap.add_argument("--summary-only", action="store_true", help="print the selection, write nothing")
    a = ap.parse_args(argv)
    thresholds = json.loads(a.thresholds.read_text(encoding="utf-8"))
    preds = a.preds or a.work / "preds" / "ft_tiny_test.pkl"
    build(a.work, a.tar, a.out, thresholds, preds, a.n, a.seed, a.min_miss, a.demo, a.summary_only)


if __name__ == "__main__":
    main()
