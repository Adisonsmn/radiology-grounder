"""V2 hallucination verifier: BioViL (ResNet-50 image encoder + CXR-BERT, Microsoft) fine-tuned on the
PadChest-GR train split. It scores v in [0, 1], "does this (English) sentence match this image".

With the verifier on, presence becomes `presence * v ** beta` and the V2 thresholds decide (`verify_pred`
+ `select_boxes`); boxes and box scores are never changed. `biovil_input`, `image_embedding` and
`verifier_score` are ported as-is from the notebook (globals BV_IMG / BV_TOK / BV_TXT / BV_A / BV_B / DEV
became attributes of `Verifier`).

Files (`GROUNDER_VERIFIER_DIR`, default models/verifier2_biovil, gitignored):
  verifier2_biovil_ft.pt     fine-tuned weights only: {"image", "text", "scale_bias": [a, b]}
  verifier2_config.json      only "beta", "tau_p", "tau_b", "biovil" (+ "gating" as a check) are used
Base weights come from the Hugging Face hub at fixed revisions (Modal bakes them into the image).

This module imports nothing from `backend.`: the Modal image build runs it on its own to download and
check the base weights (`python verifier.py --download` / `--check-offline`).
Requires torch, torchvision and `pip install --no-deps hi-ml-multimodal==0.2.2` (see requirements-model.txt).
"""

import hashlib
import json
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

CHECKPOINT_FILE = "verifier2_biovil_ft.pt"
CONFIG_FILE = "verifier2_config.json"
DEFAULT_VERIFIER_DIR = Path(__file__).resolve().parent.parent / "models" / "verifier2_biovil"

# Base image weights: same file, revision and checksum as the notebook.
IMAGE_WEIGHTS_REPO = "microsoft/BiomedVLP-CXR-BERT-specialized"
IMAGE_WEIGHTS_FILE = "biovil_image_resnet50_proj_size_128.pt"
IMAGE_WEIGHTS_REVISION = "v1.1"
IMAGE_WEIGHTS_MD5 = "02ce6ee460f72efd599295f440dbb453"
# CXR-BERT: get_cxr_bert() pins hi-ml's CXR_BERT_COMMIT_TAG itself.

# The ported preprocessing below hard-codes these; a config with other values is refused.
NOTEBOOK_BIOVIL = {"resize": 512, "crop": 480, "pad_square": True, "text_max_len": 128}


class VerifierConfigError(ValueError):
    """verifier2_config.json is missing a key or holds values this code was not written for."""


def read_verifier_config(path: Path) -> dict:
    """The keys the app uses: beta, tau_p, tau_b, biovil, and gating (None when absent)."""
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    missing = [k for k in ("beta", "tau_p", "tau_b", "biovil") if raw.get(k) is None]
    if missing:
        raise VerifierConfigError(f"{path.name} is missing {', '.join(missing)}")
    cfg = {"beta": float(raw["beta"]), "tau_p": float(raw["tau_p"]), "tau_b": float(raw["tau_b"])}
    if cfg["beta"] < 0 or not (0 < cfg["tau_p"] < 1) or not (0 < cfg["tau_b"] < 1):
        raise VerifierConfigError(f"{path.name}: beta must be >= 0 and tau_p/tau_b in (0, 1), got {cfg}")
    biovil = {k: raw["biovil"].get(k) for k in NOTEBOOK_BIOVIL}
    if biovil != NOTEBOOK_BIOVIL:
        raise VerifierConfigError(f"{path.name}: biovil preprocessing {biovil} differs from {NOTEBOOK_BIOVIL}")
    return {**cfg, "biovil": biovil, "gating": raw.get("gating")}


def verify_pred(pred: dict, v: float, beta: float) -> dict:
    """V2: presence x v**beta. Boxes and box scores are the same objects as in `pred`."""
    return dict(pred, presence=pred["presence"] * v ** beta)


# --- base weights (Hugging Face hub) ----------------------------------------------------------------
def image_weights_path() -> str:
    """Path of the base BioViL image weights (downloaded or from the cache), md5-checked."""
    from huggingface_hub import hf_hub_download

    wpath = hf_hub_download(IMAGE_WEIGHTS_REPO, IMAGE_WEIGHTS_FILE, revision=IMAGE_WEIGHTS_REVISION)
    with open(wpath, "rb") as f:
        digest = hashlib.md5(f.read()).hexdigest()
    if digest != IMAGE_WEIGHTS_MD5:
        raise RuntimeError(f"{IMAGE_WEIGHTS_FILE}: md5 {digest} != {IMAGE_WEIGHTS_MD5}")
    return wpath


def load_base_models():
    """(image model, tokenizer, text model) with the pretrained BioViL / CXR-BERT weights, on CPU."""
    from health_multimodal.image.model.model import ImageModel
    from health_multimodal.text.utils import get_cxr_bert

    image_model = ImageModel(img_encoder_type="resnet50", joint_feature_size=128, pretrained_model_path=image_weights_path())
    tokenizer, text_model = get_cxr_bert()
    return image_model, tokenizer, text_model


# --- fine-tuned model --------------------------------------------------------------------------------
def apply_finetune(image_model, text_model, ck: dict) -> tuple[float, float]:
    """Load the fine-tuned layers over the base weights; every checkpoint key must be used."""
    for m, sd in ((image_model, ck["image"]), (text_model, ck["text"])):
        missing, unexpected = m.load_state_dict(sd, strict=False)
        assert not unexpected, unexpected  # all fine-tune keys must be used
    a, b = [float(x) for x in ck["scale_bias"]]
    return a, b


def prepare_for_inference(image_model, text_model, device):
    # REQUIRED: ImageModel.forward() calls torch.set_grad_enabled(not self.freeze_encoder), which
    # overrides torch.no_grad(); without this PyTorch keeps the autograd graph and GPU memory explodes.
    image_model.freeze_encoder = True
    image_model = image_model.eval().requires_grad_(False).to(device)
    text_model = text_model.eval().requires_grad_(False).to(device)
    return image_model, text_model


# --- ported from the notebook -------------------------------------------------------------------------
def biovil_input(img, dev):  # img = PIL original 8-bit image (the one Grounding DINO gets, before resize/overlay)
    g = img.convert("L"); w, h = g.size; m = max(w, h)
    sq = Image.new("L", (m, m), 0); sq.paste(g, ((m - w) // 2, (m - h) // 2))
    a = np.asarray(sq.resize((512, 512), Image.BILINEAR), dtype=np.float32) / 255
    a = a[16:496, 16:496]            # center crop 480
    return torch.from_numpy(a)[None, None].expand(-1, 3, -1, -1).contiguous().to(dev)


class Verifier:
    def __init__(self, image_model, tokenizer, text_model, a: float, b: float, device) -> None:
        self.BV_IMG, self.BV_TOK, self.BV_TXT = image_model, tokenizer, text_model
        self.BV_A, self.BV_B, self.DEV = a, b, device

    @torch.no_grad()
    def image_embedding(self, img):  # once per image
        o = self.BV_IMG(biovil_input(img, self.DEV))
        return F.normalize(o.projected_global_embedding.float(), dim=-1)

    @torch.no_grad()
    def verifier_score(self, g, text_en):  # text_en = English sentence (to_english output)
        t = self.BV_TOK([text_en], padding="longest", truncation=True, max_length=128, return_tensors="pt").to(self.DEV)
        h = self.BV_TXT.bert(input_ids=t.input_ids, attention_mask=t.attention_mask).last_hidden_state[:, 0]
        t = F.normalize(self.BV_TXT.cls_projection_head(h).float(), dim=-1)
        return float(torch.sigmoid(self.BV_A * (g * t).sum(-1) + self.BV_B))
# ------------------------------------------------------------------------------------------------------


def load_verifier(verifier_dir: Path, device) -> Verifier:
    """Base models + fine-tuned layers, ready for inference on `device`. Raises when anything is missing."""
    ckpt = Path(verifier_dir) / CHECKPOINT_FILE
    if not ckpt.is_file():
        raise FileNotFoundError(f"{ckpt} not found")
    ck = torch.load(ckpt, map_location="cpu", weights_only=True)  # tensors only, no pickled code
    image_model, tokenizer, text_model = load_base_models()
    a, b = apply_finetune(image_model, text_model, ck)
    image_model, text_model = prepare_for_inference(image_model, text_model, device)
    return Verifier(image_model, tokenizer, text_model, a, b, device)


def _block_network() -> None:
    """Any socket connection raises: proves loading never reaches the internet."""
    import socket

    def refuse(*_args, **_kwargs):
        raise OSError("network access attempted while checking offline loading")

    socket.socket.connect = refuse  # type: ignore[method-assign]
    socket.create_connection = refuse  # type: ignore[assignment]


if __name__ == "__main__":
    # --download:       fetch + md5-check the base weights into the HF cache (Modal image build).
    # --check-offline:  load both base models with HF_HUB_OFFLINE=1 and every socket blocked.
    import os
    import sys

    if "--download" in sys.argv:
        print("image weights:", image_weights_path())
        load_base_models()
        print("CXR-BERT cached")
    if "--check-offline" in sys.argv:
        if os.environ.get("HF_HUB_OFFLINE") != "1":
            raise SystemExit("--check-offline needs HF_HUB_OFFLINE=1 in the environment")
        _block_network()
        load_base_models()
        print("offline load ok")
