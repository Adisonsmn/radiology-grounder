"""Real grounding engine: fine-tuned Grounding DINO (Hugging Face save_pretrained folder).

Inference follows the notebook's `Grounder` (reference/radiology_grounder.ipynb, cell 11.1), plus the
E1 side gating (`gate_side`) between `postprocess` and the selection when thresholds.json enables it.
When the V2 BioViL verifier loads (backend/verifier.py), each sentence also gets a second decision from
the same gated prediction: presence x v**beta against the V2 thresholds. The E1 decision is unchanged.
`special_token_ids`, `phrase_mask`, `postprocess` (cell 5.2), `cxcywh_to_xyxy_t` (cell 4.1) and
`load_processor` (cell 6.1) are ported as-is; NMS IoU and top-K come from thresholds.json instead of
the notebook's CFG, and the processor loads from the model folder instead of the hub id.

Requires `pip install -r backend/requirements-model.txt`.
"""

import json
import logging
import os
import threading
from pathlib import Path

import numpy as np
import torch
from transformers import AutoProcessor, GroundingDinoForObjectDetection

from backend.grounding import (
    checked_side,
    gate_side,
    gating_config,
    gating_params,
    GATING_KEYS,
    nms_np,
    norm_text,
    scale_boxes,
    select_boxes,
)
from backend.imaging import is_dicom, load_image, to_png_data_url
from backend.metrics_extra import (
    apply_metrics_extra,
    load_metrics_extra,
    side_gating_test_metrics,
    verifier_test_metrics,
)
from backend.schemas import (
    Box,
    GroundingOutput,
    ImageInfo,
    LocationMetrics,
    MethodMetrics,
    Metrics,
    ModelInfo,
    SentenceResult,
    Thresholds,
    VerifierComparison,
    VerifierResult,
    VerifierThresholds,
)
from backend.translate import Translator
from backend.verifier import CONFIG_FILE, DEFAULT_VERIFIER_DIR, load_verifier, read_verifier_config, verify_pred

logger = logging.getLogger(__name__)

DEFAULT_MODEL_DIR = Path(__file__).resolve().parent.parent / "models" / "radiology_grounder_ft_tiny"
REQUIRED_FILES = (
    "config.json", "model.safetensors", "preprocessor_config.json", "tokenizer.json", "tokenizer_config.json",
    "special_tokens_map.json", "vocab.txt", "thresholds.json", "term_map_id_en.json", "model_info.json",
)
BACKBONES = {"tiny": "Swin-T", "base": "Swin-B"}


def _method_metrics(test: dict) -> MethodMetrics:
    """model_info.json `test_metrics` keys -> one row of the evaluation table."""
    return MethodMetrics(
        ap50=test.get("AP50"),
        ap50_95=test.get("AP50:95"),
        acc1=test.get("Acc@1"),
        miou=test.get("mIoU (set)"),
        abstain_acc=test.get("N-Acc"),
        auroc=test.get("AUROC"),
    )


# --- ported from the notebook ---------------------------------------------------------------------
def cxcywh_to_xyxy_t(b):
    cx, cy, w, h = b.unbind(-1)
    return torch.stack([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], -1)


def special_token_ids(tok):
    ids = {tok.cls_token_id, tok.sep_token_id, tok.pad_token_id, tok.convert_tokens_to_ids(".")}
    return torch.tensor(sorted(i for i in ids if i is not None))


def phrase_mask(input_ids, attention_mask, T, special):
    """Posisi token kalimat (tanpa [CLS], [SEP], titik, padding), dipad ke panjang logits T (=256)."""
    m = attention_mask.bool() & ~torch.isin(input_ids, special.to(input_ids.device))
    out = torch.zeros(input_ids.shape[0], T, dtype=torch.bool, device=input_ids.device)
    L = min(T, m.shape[1]); out[:, :L] = m[:, :L]
    return out


@torch.no_grad()
def postprocess(logits, pred_boxes, tmask, nms_iou, topk, k_pre=100):
    """Skor box = probabilitas maks atas token kalimat; top-100 → NMS → simpan top-K."""
    probs = logits.float().sigmoid().masked_fill(~tmask[:, None, :], 0).amax(-1)
    boxes = cxcywh_to_xyxy_t(pred_boxes.float()).clamp(0, 1)
    out = []
    for b in range(probs.shape[0]):
        top = probs[b].topk(min(k_pre, probs.shape[1]))
        bx, sc = boxes[b, top.indices].cpu().numpy(), top.values.cpu().numpy()
        keep = nms_np(bx, sc, nms_iou)[:topk]
        out.append(dict(boxes=bx[keep].astype(np.float32), scores=sc[keep].astype(np.float32),
                        presence=float(sc[0]) if len(sc) else 0.0))
    return out


def load_processor(model_dir, img_short, img_long):
    proc = AutoProcessor.from_pretrained(model_dir)
    proc.image_processor.size = {"shortest_edge": img_short, "longest_edge": img_long}
    return proc
# --------------------------------------------------------------------------------------------------


def _read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def check_model_dir(model_dir: Path) -> None:
    missing = [name for name in REQUIRED_FILES if not (model_dir / name).is_file()]
    if missing:
        raise FileNotFoundError(f"Model folder {model_dir} is missing: {', '.join(missing)}")


class Engine:
    mode = "model"

    def __init__(self, model_dir: str | Path | None = None, verifier_dir: str | Path | None = None) -> None:
        self.model_dir = Path(model_dir or os.getenv("GROUNDER_MODEL_DIR") or DEFAULT_MODEL_DIR)
        self.verifier_dir = Path(verifier_dir or os.getenv("GROUNDER_VERIFIER_DIR") or DEFAULT_VERIFIER_DIR)
        # V2 verifier (None = E1 only) and its config ({"beta", "tau_p", "tau_b"}), set by load().
        self.verifier = None
        self.verifier_cfg: dict | None = None
        self._load_lock = threading.Lock()
        self._infer_lock = threading.Lock()  # one forward pass at a time (memory, CPU threads)
        self._loaded = False
        self._model_info: dict | None = None
        self._metrics_extra = load_metrics_extra()

    @property
    def model_loaded(self) -> bool:
        return self._loaded

    @property
    def device_type(self) -> str:
        """"cuda" or "cpu": the loaded device, or the one load() will pick."""
        if self._loaded:
            return self.device.type
        return "cuda" if torch.cuda.is_available() else "cpu"

    # -- lifecycle -------------------------------------------------------------------------------
    def load(self) -> None:
        """Load model, processor, thresholds and term map once (FastAPI lifespan / Modal @enter)."""
        with self._load_lock:
            if self._loaded:
                return
            check_model_dir(self.model_dir)
            info = self._read_model_info()
            self.thresholds = _read_json(self.model_dir / "thresholds.json")
            # E1 side gating: thresholds.json "gating" entry; absent or disabled -> None (no gating).
            self.gating = gating_config(self.thresholds)
            self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
            # Notebook: bf16 autocast on CUDA only; CPU runs fp32. GROUNDER_FP16=0 turns it off.
            self.use_autocast = self.device.type == "cuda" and os.getenv("GROUNDER_FP16", "1").strip() != "0"
            self.model = GroundingDinoForObjectDetection.from_pretrained(self.model_dir).to(self.device).eval()
            self.processor = load_processor(self.model_dir, info.get("img_short", 800), info.get("img_long", 1333))
            self.special = special_token_ids(self.processor.tokenizer)
            self.translate = Translator.from_model_dir(self.model_dir)
            self.verifier, self.verifier_cfg = self._load_verifier()
            self._loaded = True

    def _load_verifier(self):
        """V2 verifier + config, or (None, None) with the reason logged: the app then runs E1 only."""
        try:
            cfg = read_verifier_config(self.verifier_dir / CONFIG_FILE)
            if self.gating is None:
                raise RuntimeError("V2 thresholds were calibrated on top of E1 side gating, which is off")
            if cfg["gating"] is not None:
                calibrated = gating_params({k: cfg["gating"][k] for k in GATING_KEYS if k in cfg["gating"]})
                if calibrated != gating_params(self.gating):
                    raise RuntimeError(
                        f"V2 was calibrated with gating {calibrated}, thresholds.json has {gating_params(self.gating)}"
                    )
            verifier = load_verifier(self.verifier_dir, self.device)
        except Exception as exc:  # missing files, missing packages, bad checkpoint: E1 keeps working
            logger.warning("BioViL verifier (V2) not loaded, running E1 only: %s: %s", type(exc).__name__, exc)
            return None, None
        logger.info(
            "BioViL verifier (V2) loaded from %s: beta=%s tau_p=%s tau_b=%s",
            self.verifier_dir, cfg["beta"], cfg["tau_p"], cfg["tau_b"],
        )
        return verifier, {k: cfg[k] for k in ("beta", "tau_p", "tau_b")}

    def _read_model_info(self) -> dict:
        if self._model_info is None:
            self._model_info = _read_json(self.model_dir / "model_info.json")
        return self._model_info

    # -- API -------------------------------------------------------------------------------------
    def info(self) -> ModelInfo:
        info = self._read_model_info()
        # Same file load() uses; read here too so model-info works before the weights are loaded.
        thresholds = getattr(self, "thresholds", None) or _read_json(self.model_dir / "thresholds.json")
        gating = gating_config(thresholds)
        test = info.get("test_metrics") or {}
        # With E1 gating the app no longer runs the exported model alone: use the E1 test numbers
        # (backend/metrics_extra.json) when they were measured with exactly this configuration.
        e1 = side_gating_test_metrics(self._metrics_extra, thresholds, gating)
        test = {**test, **(e1 or {})}
        # V2 (E1 + BioViL verifier): its numbers only when measured with exactly the loaded configuration.
        v2 = verifier_test_metrics(self._metrics_extra, self.verifier_cfg, e1 is not None)
        tag = str(info.get("tag", "ft_tiny"))
        main = {"ours": _method_metrics(test)}
        if v2:
            main["ours_verifier"] = _method_metrics(v2["test_metrics"])
        metrics = Metrics(
            main=main,
            location=LocationMetrics(
                neg_side_nacc=test.get("N-Acc neg_side"),
                neg_side_auroc=test.get("AUROC neg_side"),
            ),
        )
        if v2:
            metrics.verifier = VerifierComparison(**v2["comparison"], source=v2.get("source"))
        # What actually runs: the export, plus E1 side gating and the verifier when they are on.
        version = tag + (" + E1" if gating is not None else "") + (" + verifier BioViL" if self.verifier_cfg else "")
        updated = str(info.get("exported", ""))[:10]  # "2026-12-02 16:05" -> date
        if self.verifier_cfg:
            updated = str((self._metrics_extra.get("verifier") or {}).get("updated") or updated)
        return ModelInfo(
            version=version,
            backbone=BACKBONES.get(tag.rsplit("_", 1)[-1], "Swin-T"),
            updated=updated,
            # Zero-shot scores, dataset counts and notes are not in the export: backend/metrics_extra.json.
            metrics=apply_metrics_extra(metrics, self._metrics_extra),
            thresholds=Thresholds(
                tau_p=thresholds.get("tau_p"),
                tau_b=thresholds.get("tau_b"),
                side_gating=gating is not None,
                verifier=VerifierThresholds(**self.verifier_cfg) if self.verifier_cfg else None,
            ),
        )

    def ground(self, image_bytes: bytes, filename: str, sentences: list[str]) -> GroundingOutput:
        self.load()  # no-op after startup
        image = load_image(image_bytes, filename)  # 8-bit grayscale pixels, EXIF orientation applied
        width, height = image.size
        rgb = image.convert("RGB")  # the notebook feeds RGB images to the processor
        # V2: one image embedding per request, from the same 8-bit image Grounding DINO gets.
        g = self.verifier_embedding(image) if self.verifier is not None else None

        results = []
        # One sentence at a time (no text batching), as in the notebook.
        for sentence in sentences:
            query_en, _translated = self.translate(sentence)
            pred = self.predict(rgb, query_en)
            # E1: after postprocess, before selection, on the English text ("left"/"right", "bilateral").
            if self.gating is not None:
                pred = gate_side(pred, query_en, **self.gating)
            found, keep = select_boxes(pred["presence"], pred["scores"], self.thresholds["tau_p"], self.thresholds["tau_b"])
            boxes = _pixel_boxes(pred, keep, width, height)
            verified = None
            if g is not None:
                # V2 on the same gated prediction: only presence changes, then the V2 thresholds decide.
                v = self.verifier_score(g, query_en)
                vpred = verify_pred(pred, v, self.verifier_cfg["beta"])
                vfound, vkeep = select_boxes(
                    vpred["presence"], vpred["scores"], self.verifier_cfg["tau_p"], self.verifier_cfg["tau_b"]
                )
                verified = VerifierResult(
                    v=v,
                    found=vfound,
                    presence_score=float(vpred["presence"]),
                    boxes=_pixel_boxes(vpred, vkeep, width, height),
                )
            results.append(
                SentenceResult(
                    sentence=sentence,
                    query_en=query_en,
                    found=found,
                    presence_score=float(pred["presence"]),
                    boxes=boxes,
                    side_check=checked_side(query_en, self.gating),
                    verifier=verified,
                )
            )

        # Browsers cannot show DICOM: send the windowed pixels as a PNG data URL. PNG/JPG stay null.
        preview_url = to_png_data_url(image) if is_dicom(filename) else None
        return GroundingOutput(image=ImageInfo(width=width, height=height, preview_url=preview_url), results=results)

    def verifier_embedding(self, image):
        with self._infer_lock:
            return self.verifier.image_embedding(image)

    def verifier_score(self, g, query_en: str) -> float:
        with self._infer_lock:
            return self.verifier.verifier_score(g, query_en)

    def predict(self, image, query_en: str) -> dict:
        """One forward pass for one query (the notebook's Grounder.__call__ before selection)."""
        with self._infer_lock, torch.no_grad():
            enc = self.processor(images=image, text=norm_text(query_en), return_tensors="pt").to(self.device)
            with torch.autocast(device_type=self.device.type, dtype=torch.bfloat16, enabled=self.use_autocast):
                out = self.model(**enc)
            tmask = phrase_mask(enc["input_ids"], enc["attention_mask"], out.logits.shape[-1], self.special)
            return postprocess(
                out.logits, out.pred_boxes, tmask, self.thresholds["nms_iou"], int(self.thresholds["topk"])
            )[0]


def _pixel_boxes(pred: dict, keep, width: int, height: int) -> list[Box]:
    return [
        Box(x1=x1, y1=y1, x2=x2, y2=y2, score=float(score))
        for (x1, y1, x2, y2), score in zip(scale_boxes(pred["boxes"][keep], width, height), pred["scores"][keep])
    ]
