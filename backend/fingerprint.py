"""Pixel fingerprint for recognizing a practice-case image (PIL + numpy only, no app imports).

Byte hashes break when a PNG is saved again, so images are compared by their pixels instead: the 8-bit
grayscale image (from `backend.imaging.load_image` in the app) is reduced to 32 x 32 by area averaging.
Two images match when the mean absolute difference is < MAX_MEAN_DIFF (on 0..255) and their aspect
ratios differ by <= ASPECT_TOLERANCE (relative). Used by the app (/api/ground -> practice_case_id) and by
tools/build_case_bank.py (stored in cases.json, demo-image lookup).
"""

from dataclasses import dataclass

import numpy as np
from PIL import Image

SIZE = 32
MAX_MEAN_DIFF = 2.0  # +-2/255 on average
ASPECT_TOLERANCE = 0.01  # 1 %


@dataclass(frozen=True)
class Fingerprint:
    pixels: np.ndarray  # (32, 32) uint8
    aspect: float  # width / height of the full image

    def to_json(self) -> dict:
        return {"pixels": self.pixels.reshape(-1).tolist(), "aspect": round(self.aspect, 6)}

    @classmethod
    def from_json(cls, raw: dict) -> "Fingerprint":
        pixels = np.asarray(raw["pixels"], dtype=np.uint8)
        if pixels.size != SIZE * SIZE:
            raise ValueError(f"fingerprint must have {SIZE * SIZE} values")
        return cls(pixels.reshape(SIZE, SIZE), float(raw["aspect"]))


def fingerprint(image: Image.Image) -> Fingerprint:
    gray = image if image.mode == "L" else image.convert("L")
    small = gray.resize((SIZE, SIZE), Image.Resampling.BOX)
    return Fingerprint(np.asarray(small, dtype=np.uint8).copy(), gray.width / gray.height)


def mean_diff(a: Fingerprint, b: Fingerprint) -> float:
    return float(np.abs(a.pixels.astype(np.int16) - b.pixels.astype(np.int16)).mean())


def same_aspect(a: Fingerprint, b: Fingerprint) -> bool:
    return abs(a.aspect / b.aspect - 1.0) <= ASPECT_TOLERANCE


def matches(a: Fingerprint, b: Fingerprint) -> bool:
    return same_aspect(a, b) and mean_diff(a, b) < MAX_MEAN_DIFF


def best_match(fp: Fingerprint, candidates: dict[str, Fingerprint]) -> tuple[str | None, float]:
    """(key of the closest matching candidate, its mean difference); (None, closest difference) when none
    matches."""
    best_key, best = None, float("inf")
    for key, cand in candidates.items():
        if not same_aspect(fp, cand):
            continue
        d = mean_diff(fp, cand)
        if d < best:
            best_key, best = key, d
    return (best_key, best) if best < MAX_MEAN_DIFF else (None, best)
