"""Real grounding engine (Grounding DINO fine-tuned, Hugging Face save_pretrained format).

STUB: same interface as MockEngine. Requires `pip install -r backend/requirements-model.txt`.
"""

from pathlib import Path

from backend.schemas import GroundingOutput, Metrics, ModelInfo


class Engine:
    mode = "model"

    def __init__(self, model_dir: str | Path) -> None:
        self.model_dir = Path(model_dir)
        # TODO: load processor + model once at startup, e.g.
        #   from transformers import AutoProcessor, AutoModelForZeroShotObjectDetection
        #   self.processor = AutoProcessor.from_pretrained(self.model_dir)
        #   self.model = AutoModelForZeroShotObjectDetection.from_pretrained(self.model_dir).eval()
        # TODO: pick device (cuda if available) and move the model to it.
        # TODO: load the Indonesian -> English query translation step (query_en).

    def info(self) -> ModelInfo:
        # TODO: read version/backbone/metrics from a metadata file stored next to the weights.
        #       (shape: backend.schemas.Metrics; unknown values stay null).
        return ModelInfo(version="v1", backbone="swin-t", updated="2026-12-01", metrics=Metrics())

    def ground(self, image_bytes: bytes, filename: str, sentences: list[str]) -> GroundingOutput:
        # TODO: image = backend.imaging.load_image(image_bytes, filename).convert("RGB")
        #       (pixels only; DICOM windowing and 8-bit normalization are done there).
        # TODO: translate each sentence to an English query (query_en).
        # TODO: run the model per sentence, compute presence_score, keep boxes above threshold.
        # TODO: rescale boxes to ORIGINAL image pixels (post_process with target_sizes=(h, w)).
        raise NotImplementedError("Model engine belum diimplementasikan.")
