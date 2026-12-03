"""Model-free grounding helpers (numpy only), ported from the training notebook.

`norm_text` (cell 2.1) and `box_iou_np` / `nms_np` (cell 4.1) are copied as-is; `select_boxes`
reproduces the selection in `Grounder.__call__` (cell 11.1). No torch import here, so these run
(and are unit-tested) without the model dependencies.
"""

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
