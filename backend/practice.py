"""'Coba sendiri' on the analysis page: score the user's boxes per report sentence.

A sentence of a recognized case-bank image (PadChest-GR test split) that matches one of its positive
findings has an answer key: the radiologist's boxes. Every other sentence (own image, Indonesian or edited
text) is only compared with the model, which is never an answer key. The model output is the normal
/api/ground result (unchanged inference); the browser sends its selected boxes back with the check.

Numpy + PIL only, no FastAPI. Boxes are normalized xyxy (0..1 of the image width/height). The formulas live
only here (the frontend shows the results); tests: backend/tests/test_practice.py.
"""

import io
import json
import logging
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from backend.fingerprint import Fingerprint, best_match, fingerprint
from backend.imaging import load_image
from backend.sentence_key import normalize_sentence  # noqa: F401 (re-exported)

# Case images go to the browser as JPEG when that is smaller than the stored PNG: ~3x for the real X-rays
# (418 -> 146 KB on average), so they load faster far from the server (flat synthetic images stay PNG). A q90 re-save stays far inside the fingerprint
# tolerance (largest own diff 0.08 vs 2.0; nearest other case 22.6), so the upload is still recognized.
DISPLAY_JPEG_QUALITY = 90

logger = logging.getLogger(__name__)

MAX_USER_BOXES = 4
VERDICT_GOOD = 0.5  # "tepat"
VERDICT_CLOSE = 0.3  # "hampir"
ATTRIBUTION = "Kasus dan kotak radiolog dari dataset PadChest-GR (split test)."


# --- scoring --------------------------------------------------------------------------------------------
def iou(a, b) -> float:
    """IoU of two normalized xyxy boxes."""
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return float(inter / union) if union > 0 else 0.0


def match_pairs(user, gt) -> list[tuple[int, int, float]]:
    """Greedy one-to-one matching: the (user, gt) pair with the highest IoU first. Pairs with IoU 0 are
    not matched. Ties keep the lower user index, then the lower gt index (stable, deterministic)."""
    scored = sorted(
        ((iou(u, g), i, j) for i, u in enumerate(user) for j, g in enumerate(gt)),
        key=lambda t: (-t[0], t[1], t[2]),
    )
    used_u, used_g, pairs = set(), set(), []
    for v, i, j in scored:
        if v <= 0 or i in used_u or j in used_g:
            continue
        used_u.add(i); used_g.add(j); pairs.append((i, j, v))
    return pairs


def match_score(user, gt) -> float:
    """Sum of the matched IoUs / max(len(user), len(gt)): extra boxes and missed boxes both cost.
    No user boxes -> 0.0."""
    if len(user) == 0 or len(gt) == 0:
        return 0.0
    return sum(v for _, _, v in match_pairs(user, gt)) / max(len(user), len(gt))


def per_box_iou(user, gt) -> list[float]:
    """For each user box, the IoU with the radiologist box it was matched to (0 when unmatched)."""
    out = [0.0] * len(user)
    for i, _, v in match_pairs(user, gt):
        out[i] = v
    return out


def verdict(s: float) -> str:
    return "tepat" if s >= VERDICT_GOOD else "hampir" if s >= VERDICT_CLOSE else "meleset"


def agreement(s: float) -> str:
    """Without an answer key: agreement with the model, same thresholds, never "tepat/meleset"."""
    return "tinggi" if s >= VERDICT_GOOD else "sedang" if s >= VERDICT_CLOSE else "rendah"


# --- user input -------------------------------------------------------------------------------------------
class PracticeInputError(ValueError):
    """Invalid user boxes; the message is Indonesian and shown to the user."""


def validate_user_boxes(boxes, limit: int = MAX_USER_BOXES) -> list[list[float]]:
    if not isinstance(boxes, list):
        raise PracticeInputError("Kotak harus berupa daftar [x1, y1, x2, y2].")
    if len(boxes) > limit:
        raise PracticeInputError(f"Maksimal {limit} kotak.")
    out = []
    for b in boxes:
        if not isinstance(b, (list, tuple)) or len(b) != 4:
            raise PracticeInputError("Setiap kotak harus berisi 4 angka [x1, y1, x2, y2].")
        try:
            x1, y1, x2, y2 = (float(v) for v in b)
        except (TypeError, ValueError):
            raise PracticeInputError("Koordinat kotak harus berupa angka.") from None
        if not all(np.isfinite(v) and 0.0 <= v <= 1.0 for v in (x1, y1, x2, y2)):
            raise PracticeInputError("Koordinat kotak harus di antara 0 dan 1.")
        if not (x1 < x2 and y1 < y2):
            raise PracticeInputError("Kotak tidak valid: x1 harus < x2 dan y1 < y2.")
        out.append([x1, y1, x2, y2])
    return out


# --- case bank --------------------------------------------------------------------------------------------
MAX_ITEMS = 50  # = MAX_SENTENCES of /api/ground
MAX_MODEL_BOXES = 20


@dataclass(frozen=True)
class Finding:
    """A positive sentence of the report with the radiologist's boxes (the answer key)."""

    text_en: str
    gt_boxes: tuple[tuple[float, float, float, float], ...]
    qid: str = ""
    category: str = ""
    side: str = "none"
    model_e1_hit: bool | None = None  # metadata used to pick cases; the UI always uses the live model


@dataclass(frozen=True)
class Case:
    case_id: str
    image: str
    report: tuple[str, ...]  # the whole report of the image, in its original order
    findings: tuple[Finding, ...]
    image_id: str = ""
    stored_fingerprint: Fingerprint | None = field(default=None, compare=False)


class CaseBankError(ValueError):
    """cases.json is missing, malformed, or refers to missing images."""


def _valid_box(b) -> bool:
    return (
        isinstance(b, (list, tuple)) and len(b) == 4
        and all(isinstance(v, (int, float)) and 0.0 <= v <= 1.0 for v in b)
        and b[0] < b[2] and b[1] < b[3]
    )


def _parse_finding(cid: str, f: dict, report_keys: set[str]) -> Finding:
    boxes = f.get("gt_boxes") or []
    if not f.get("text_en") or not boxes or not all(_valid_box(b) for b in boxes):
        raise CaseBankError(f"{cid}: every finding needs text_en and >= 1 normalized xyxy box")
    if normalize_sentence(f["text_en"]) not in report_keys:
        raise CaseBankError(f"{cid}: finding {f['text_en']!r} is not a sentence of the report")
    return Finding(
        text_en=f["text_en"],
        gt_boxes=tuple(tuple(float(v) for v in b) for b in boxes),
        qid=f.get("qid", ""),
        category=f.get("category", ""),
        side=f.get("side", "none"),
        model_e1_hit=f.get("model_e1_hit"),
    )


def parse_cases(raw: dict) -> list[Case]:
    """Validate cases.json: unique ids and images, a report, >= 1 finding with >= 1 box in [0, 1]
    (x1 < x2, y1 < y2) whose sentence is in the report."""
    items = raw.get("cases") if isinstance(raw, dict) else None
    if not isinstance(items, list) or not items:
        raise CaseBankError("cases.json has no cases")
    cases, ids, image_ids = [], set(), set()
    for c in items:
        cid = c.get("case_id")
        if not cid or cid in ids:
            raise CaseBankError(f"missing or duplicate case_id {cid!r}")
        report = c.get("report")
        if not c.get("image") or not isinstance(report, list) or not report or not all(
            isinstance(r, str) and r.strip() for r in report
        ):
            raise CaseBankError(f"{cid}: image and a non-empty report (list of sentences) are required")
        keys = {normalize_sentence(r) for r in report}
        findings = [_parse_finding(cid, f, keys) for f in c.get("findings") or []]
        if not findings:
            raise CaseBankError(f"{cid}: no findings")
        if len({normalize_sentence(f.text_en) for f in findings}) != len(findings):
            raise CaseBankError(f"{cid}: two findings with the same sentence")
        if c.get("image_id"):
            if c["image_id"] in image_ids:
                raise CaseBankError(f"{cid}: image_id used twice")
            image_ids.add(c["image_id"])
        ids.add(cid)
        stored = Fingerprint.from_json(c["fingerprint"]) if c.get("fingerprint") else None
        cases.append(Case(cid, c["image"], tuple(report), tuple(findings), c.get("image_id", ""), stored))
    return cases


def _display(png: bytes, image) -> tuple[bytes, str]:
    buf = io.BytesIO()
    image.save(buf, format="JPEG", quality=DISPLAY_JPEG_QUALITY, optimize=True)
    jpeg = buf.getvalue()
    return (jpeg, "image/jpeg") if len(jpeg) < len(png) else (png, "image/png")


class CaseBank:
    """Cases + their PNG images (`images`: image name -> PNG bytes, loaded once). The pixel fingerprints
    are computed here, once, through the same `load_image` as uploads."""

    def __init__(self, cases: list[Case], images: dict[str, bytes]) -> None:
        missing = [c.image for c in cases if c.image not in images]
        if missing:
            raise CaseBankError(f"images missing: {', '.join(missing)}")
        self.cases = cases
        self._by_id = {c.case_id: c for c in cases}
        self._images = images
        self._gt = {c.case_id: {normalize_sentence(f.text_en): f for f in c.findings} for c in cases}
        decoded = {c.case_id: load_image(images[c.image], c.image) for c in cases}
        self.fingerprints = {k: fingerprint(img) for k, img in decoded.items()}
        self._display = {c.case_id: _display(images[c.image], decoded[c.case_id]) for c in cases}

    @classmethod
    def from_dir(cls, path: str | Path) -> "CaseBank":
        path = Path(path)
        cases_file = path / "cases.json"
        if not cases_file.is_file():
            raise CaseBankError(f"{cases_file} not found")
        cases = parse_cases(json.loads(cases_file.read_text(encoding="utf-8")))
        images = {}
        for c in cases:
            f = path / c.image
            if Path(c.image).name != c.image or not f.is_file():  # plain file names only
                raise CaseBankError(f"{c.case_id}: image {c.image!r} not found in {path}")
            images[c.image] = f.read_bytes()
        return cls(cases, images)

    def get(self, case_id: str) -> Case | None:
        return self._by_id.get(case_id)

    def image_bytes(self, case: Case) -> bytes:
        return self._images[case.image]

    def display_image(self, case: Case) -> tuple[bytes, str]:
        """(bytes, media type) as sent to the browser: the smaller of JPEG and the stored PNG, encoded once."""
        return self._display[case.case_id]

    def finding(self, case: Case, sentence: str) -> Finding | None:
        """The finding whose sentence equals `sentence` after normalization (no translation, no fuzzy match)."""
        return self._gt[case.case_id].get(normalize_sentence(sentence))

    def recognize(self, image_bytes: bytes, filename: str) -> str | None:
        """case_id of the bank image with the same pixels (any file format or re-save), else None."""
        try:
            fp = fingerprint(load_image(image_bytes, filename))
        except Exception:  # not decodable here: the analysis itself reports the error
            return None
        return best_match(fp, self.fingerprints)[0]


def load_case_bank(path: str | Path) -> "CaseBank | None":
    """The bank at `path`, or None with the reason logged ("Pakai contoh kasus" then stays hidden)."""
    try:
        bank = CaseBank.from_dir(path)
    except (CaseBankError, OSError, ValueError) as exc:
        logger.warning("Practice case bank not loaded from %s: %s", path, exc)
        return None
    logger.info("Practice case bank: %d cases from %s", len(bank.cases), path)
    return bank


# --- checking -------------------------------------------------------------------------------------------------
class UnknownCaseError(KeyError):
    """case_id not in the bank."""


def _decision(raw) -> tuple[bool, list[list[float]]] | None:
    if raw is None:
        return None
    boxes = validate_user_boxes(list(raw.get("boxes") or []), limit=MAX_MODEL_BOXES)
    return bool(raw.get("found")) and bool(boxes), boxes


def _model_vs_gt(decision, gt) -> dict:
    found, boxes = decision
    if not found:
        return {"status": "not_found", "score": 0.0, "verdict": "meleset"}
    s = match_score(boxes, gt)
    return {"status": "found", "score": s, "verdict": verdict(s)}


def _user_vs_model(user, skipped: bool, decision) -> dict:
    found, boxes = decision
    if skipped or not found:  # nothing to overlap: the UI says whether the model also found nothing
        return {"model_found": found, "score": None, "agreement": None}
    s = match_score(user, boxes)
    return {"model_found": True, "score": s, "agreement": agreement(s)}


class PracticeService:
    def __init__(self, bank: CaseBank | None) -> None:
        self.bank = bank  # None: no case bank, own images only

    def public_cases(self) -> list[dict]:
        """What the browser may know before checking: image and report, never boxes."""
        return [{"case_id": c.case_id, "report": list(c.report)} for c in self.bank.cases] if self.bank else []

    def recognize(self, image_bytes: bytes, filename: str) -> str | None:
        return self.bank.recognize(image_bytes, filename) if self.bank else None

    def check(self, case_id: str | None, items: list[dict]) -> list[dict]:
        case = None
        if case_id is not None:
            case = self.bank.get(case_id) if self.bank else None
            if case is None:
                raise UnknownCaseError(case_id)
        if not items or len(items) > MAX_ITEMS:
            raise PracticeInputError(f"Kirim 1 sampai {MAX_ITEMS} kalimat.")
        if len({it["index"] for it in items}) != len(items):
            raise PracticeInputError("Setiap kalimat hanya boleh dikirim sekali.")
        return [self._check_item(case, it) for it in items]

    def _check_item(self, case: Case | None, it: dict) -> dict:
        skipped = bool(it.get("skipped"))
        user = validate_user_boxes(it.get("user_boxes") or [])
        if skipped and user:
            raise PracticeInputError("Kalimat yang ditandai 'Tidak ada' tidak boleh punya kotak.")
        if not skipped and not user:
            raise PracticeInputError("Gambar minimal satu kotak, atau tandai 'Tidak ada'.")
        model = it.get("model") or {}
        e1, v2 = _decision(model.get("e1") or {"found": False, "boxes": []}), _decision(model.get("v2"))
        finding = self.bank.finding(case, it.get("text", "")) if case and self.bank else None
        out = {"index": it["index"], "skipped": skipped, "has_gt": finding is not None}
        if finding is None:
            return {**out, "gt_boxes": None, "user": None, "model": None,
                    "vs_model": {"e1": _user_vs_model(user, skipped, e1),
                                 "v2": None if v2 is None else _user_vs_model(user, skipped, v2)}}
        gt = [list(b) for b in finding.gt_boxes]
        score = 0.0 if skipped else match_score(user, gt)  # "Tidak ada" where the radiologist marked an area
        return {**out, "gt_boxes": gt, "user": {"score": score, "verdict": verdict(score)},
                "model": {"e1": _model_vs_gt(e1, gt), "v2": None if v2 is None else _model_vs_gt(v2, gt)},
                "vs_model": None}
