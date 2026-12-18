"""MockEngine: deterministic fake grounding results for UI development and tests."""

import re
import time

from backend.grounding import checked_side
from backend.imaging import load_image
from backend.schemas import Box, GroundingOutput, ImageInfo, Metrics, ModelInfo, SentenceResult, VerifierResult

# Fixed relative boxes (x1, y1, x2, y2 as fractions of width/height), cycled per sentence.
_RELATIVE_BOXES: list[tuple[float, float, float, float]] = [
    (0.59, 0.73, 0.845, 0.89),  # left lung base (image right)
    (0.12, 0.20, 0.42, 0.55),  # right upper/mid zone (image left)
    (0.35, 0.45, 0.70, 0.80),  # cardiac silhouette
    (0.55, 0.18, 0.85, 0.50),  # left upper/mid zone
    (0.10, 0.65, 0.40, 0.90),  # right lung base
]

# Tiny Indonesian -> English glossary so query_en looks plausible in mock mode.
_GLOSSARY: list[tuple[str, str]] = [
    ("efusi pleura", "pleural effusion"),
    ("pneumotoraks", "pneumothorax"),
    ("kardiomegali", "cardiomegaly"),
    ("konsolidasi", "consolidation"),
    ("atelektasis", "atelectasis"),
    ("infiltrat", "infiltrate"),
    ("nodul", "nodule"),
    ("massa", "mass"),
    ("fraktur", "fracture"),
    ("emfisema", "emphysema"),
    ("edema", "edema"),
]
_MODIFIERS: list[tuple[str, str]] = [("minimal", "minimal"), ("ringan", "mild"), ("luas", "extensive")]
_LOCATIONS: list[tuple[str, str]] = [
    ("basal paru kiri", "left lung base"),
    ("basal paru kanan", "right lung base"),
    ("apeks paru kiri", "left lung apex"),
    ("apeks paru kanan", "right lung apex"),
    ("paru kiri", "left lung"),
    ("paru kanan", "right lung"),
]

_NEGATION_PREFIX = "tidak tampak"

# The mock reports side_check as if E1 side gating were enabled, so the UI note can be developed
# without the model. Its boxes are fixed and never gated.
_MOCK_GATING: dict = {"mode": "soft"}

# Likewise a V2 verifier decision for every sentence (fake v; decision rule as in the model engine).
# The 4th sentence of every 5 is "rejected by the verifier" so that UI state can be developed too.
_MOCK_VERIFIER = {"beta": 0.5, "tau_p": 0.178, "tau_b": 0.25}
_MOCK_REJECTED_INDEX = 3


def _mock_verifier(i: int, negated: bool, presence: float, boxes: list[Box]) -> VerifierResult:
    v = 0.05 if negated else 0.01 if i % len(_RELATIVE_BOXES) == _MOCK_REJECTED_INDEX else 0.88
    presence_v = round(presence * v ** _MOCK_VERIFIER["beta"], 3)
    found = presence_v >= _MOCK_VERIFIER["tau_p"]
    return VerifierResult(v=v, found=found, presence_score=presence_v, boxes=boxes if found else [])


def _is_negated(sentence: str) -> bool:
    return sentence.strip().lower().startswith(_NEGATION_PREFIX)


def _translate(sentence: str) -> str:
    text = sentence.strip().lower()
    finding = next((en for idn, en in _GLOSSARY if idn in text), None)
    if finding is None:
        # Fallback: strip punctuation and reuse the original text.
        return re.sub(r"[^\w\s-]", "", text).strip()
    parts = []
    if _is_negated(text):
        parts.append("no")
    parts += [en for idn, en in _MODIFIERS if idn in text]
    parts.append(finding)
    location = next((en for idn, en in _LOCATIONS if idn in text), None)
    if location:
        parts.append(f"in {location}")
    return " ".join(parts)


class MockEngine:
    mode = "mock"
    device_type = "cpu"
    model_loaded = False  # there is no model

    def __init__(self, delay_s: float = 0.6) -> None:
        self.delay_s = delay_s

    def info(self) -> ModelInfo:
        # All metrics null: the UI shows placeholders until real evaluation numbers exist.
        return ModelInfo(version="v1", backbone="swin-t", updated="2026-12-01", metrics=Metrics())

    def ground(self, image_bytes: bytes, filename: str, sentences: list[str]) -> GroundingOutput:
        # Decode exactly like the real engine will, so mock mode validates uploads the same way.
        width, height = load_image(image_bytes, filename).size
        time.sleep(self.delay_s)  # make the loading state visible in the UI

        results: list[SentenceResult] = []
        for i, sentence in enumerate(sentences):
            if _is_negated(sentence):
                results.append(
                    SentenceResult(
                        sentence=sentence,
                        query_en=_translate(sentence),
                        found=False,
                        presence_score=0.08,
                        boxes=[],
                        side_check=checked_side(_translate(sentence), _MOCK_GATING),
                        verifier=_mock_verifier(i, True, 0.08, []),
                    )
                )
                continue
            rx1, ry1, rx2, ry2 = _RELATIVE_BOXES[i % len(_RELATIVE_BOXES)]
            box = Box(
                x1=round(rx1 * width),
                y1=round(ry1 * height),
                x2=round(rx2 * width),
                y2=round(ry2 * height),
                score=round(max(0.74 - 0.04 * i, 0.4), 2),
            )
            presence = round(max(0.87 - 0.05 * i, 0.5), 2)
            results.append(
                SentenceResult(
                    sentence=sentence,
                    query_en=_translate(sentence),
                    found=True,
                    presence_score=presence,
                    boxes=[box],
                    side_check=checked_side(_translate(sentence), _MOCK_GATING),
                    verifier=_mock_verifier(i, False, presence, [box]),
                )
            )
        return GroundingOutput(image=ImageInfo(width=width, height=height), results=results)
