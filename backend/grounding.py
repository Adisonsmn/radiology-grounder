"""Model-free grounding helpers (numpy only), ported from the training notebook.

`norm_text` (cell 2.1) and `box_iou_np` / `nms_np` (cell 4.1) are copied as-is; `select_boxes`
reproduces the selection in `Grounder.__call__` (cell 11.1). `side_of` / `gate_side` (E1 side gating)
are copied as-is from the evaluation. No torch import here, so these run (and are unit-tested)
without the model dependencies.
"""

import inspect
import re

import numpy as np


# --- copied from the notebook ---------------------------------------------------------------------
def norm_text(s):
    """Format query Grounding DINO: huruf kecil, satu frasa, diakhiri ' .' (titik internal diganti koma)."""
    s = re.sub(r"\s+", " ", str(s).strip().lower())
    s = s.replace(".", ",")
    s = re.sub(r"[,;:\s]+$", "", s)
    return s + " ."


def box_iou_np(a, b):
    a = np.asarray(a, dtype=np.float32).reshape(-1, 4); b = np.asarray(b, dtype=np.float32).reshape(-1, 4)
    if len(a) == 0 or len(b) == 0: return np.zeros((len(a), len(b)), np.float32)
    ix1 = np.maximum(a[:, None, 0], b[None, :, 0]); iy1 = np.maximum(a[:, None, 1], b[None, :, 1])
    ix2 = np.minimum(a[:, None, 2], b[None, :, 2]); iy2 = np.minimum(a[:, None, 3], b[None, :, 3])
    inter = np.clip(ix2 - ix1, 0, None) * np.clip(iy2 - iy1, 0, None)
    area_a = (a[:, 2] - a[:, 0]) * (a[:, 3] - a[:, 1]); area_b = (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1])
    return inter / np.maximum(area_a[:, None] + area_b[None, :] - inter, 1e-9)


def nms_np(boxes, scores, thr):
    order = np.argsort(-scores, kind="stable"); keep = []
    while order.size:
        i = order[0]; keep.append(i)
        if order.size == 1: break
        order = order[1:][box_iou_np(boxes[i:i + 1], boxes[order[1:]])[0] < thr]
    return np.array(keep, dtype=int)
# --------------------------------------------------------------------------------------------------


# --- E1 side gating, copied as-is from the evaluation ----------------------------------------------
# The model ignores "left"/"right". After postprocess() and before select_boxes(), boxes on the image
# side opposite to the side named in the (English) sentence are dropped (hard) or down-weighted (soft),
# and presence is recomputed. Patient's left = image right (x > 0.5, normalized coordinates).
BILAT = re.compile(r"\b(bilateral|bilaterally|both)\b", re.I)

def side_of(text):
    t = str(text).lower()
    l, r = bool(re.search(r"\bleft\b", t)), bool(re.search(r"\bright\b", t))
    if BILAT.search(t) or (l and r): return "both"
    return "left" if l else "right" if r else "none"

def gate_side(pred, text, mode="hard", margin=0.05, alpha=0.0, mid=0.5):
    # Kiri pasien = kanan gambar (x > mid). Kotak yang pusatnya > margin di sisi berlawanan dibuang (hard)
    # atau skornya dikali alpha (soft). Kalimat 'both'/tanpa sisi tidak diubah.
    side = side_of(text)
    if side not in ("left", "right") or len(pred["boxes"]) == 0: return pred
    cx = (pred["boxes"][:, 0] + pred["boxes"][:, 2]) / 2
    wrong = (cx < mid - margin) if side == "left" else (cx > mid + margin)
    if mode == "hard":
        keep = np.where(~wrong)[0]; b, s = pred["boxes"][keep], pred["scores"][keep]
    else:
        s = np.where(wrong, pred["scores"] * alpha, pred["scores"]).astype(np.float32)
        o = np.argsort(-s, kind="stable"); b, s = pred["boxes"][o], s[o]
    return dict(boxes=b, scores=s, presence=float(s[0]) if len(s) else 0.0)
# --------------------------------------------------------------------------------------------------

GATING_KEYS = ("mode", "margin", "alpha", "mid")


def gating_config(thresholds: dict) -> dict | None:
    """`gate_side` keyword arguments from thresholds.json's "gating" entry, or None when gating is off.

    Missing "gating" key or `"enabled": false` -> None (older exports keep their old behaviour).
    Keys left out fall back to `gate_side`'s defaults.
    """
    cfg = thresholds.get("gating")
    if not cfg or not cfg.get("enabled", False):
        return None
    kwargs = {k: cfg[k] for k in GATING_KEYS if k in cfg}
    if kwargs.get("mode", "hard") not in ("hard", "soft"):
        raise ValueError(f"thresholds.json gating.mode must be 'hard' or 'soft', got {kwargs['mode']!r}")
    return kwargs


def gating_params(gating: dict) -> dict:
    """Every `gate_side` parameter in effect: its signature defaults, overridden by `gating`."""
    defaults = {
        name: p.default for name, p in inspect.signature(gate_side).parameters.items() if name in GATING_KEYS
    }
    return {**defaults, **gating}


def checked_side(query_en: str, gating: dict | None) -> str | None:
    """The side the boxes were verified against ("left"/"right"), or None when gating did nothing."""
    side = side_of(query_en)
    return side if gating is not None and side in ("left", "right") else None


def select_boxes(presence: float, scores: np.ndarray, tau_p: float, tau_b: float) -> tuple[bool, np.ndarray]:
    """Selection from the notebook's Grounder.__call__.

    found = presence >= tau_p. Not found -> no boxes. Found -> boxes with score >= tau_b, and if none
    passes, the top-1 box (scores are sorted descending by postprocess/NMS).
    """
    found = presence >= tau_p
    keep = (np.where(scores >= tau_b)[0] if found else np.zeros(0, int))
    if found and not len(keep): keep = np.array([0])
    return bool(found), keep


def scale_boxes(boxes: np.ndarray, width: int, height: int) -> list[tuple[float, float, float, float]]:
    """Normalized xyxy (0..1) -> pixels of the original image, rounded to 1 decimal."""
    scaled = np.asarray(boxes, dtype=np.float64).reshape(-1, 4) * [width, height, width, height]
    return [tuple(round(float(v), 1) for v in row) for row in scaled]
