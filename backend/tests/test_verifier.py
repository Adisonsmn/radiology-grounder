"""V2 BioViL verifier: preprocessing, decision rule, inference safety and engine wiring.

No GPU and no downloads: the BioViL models are stubs. The config numbers come from
fixtures/verifier2_config.json, a copy of the used keys of the exported verifier2_config.json (checked
against the real file when models/verifier2_biovil is present). The offline-loading test at the end
needs the Hugging Face cache filled once (python -m backend.verifier --download) and is skipped otherwise.
"""

import json
import logging
import os
import subprocess
import sys
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from PIL import Image

torch = pytest.importorskip("torch")
pytest.importorskip("transformers")

from backend.grounding import gating_config, select_boxes  # noqa: E402
from backend.tests.test_engine import ROOT  # noqa: E402
from backend.tests.test_gating import E1, make_pred, translator  # noqa: E402,F401
from backend.verifier import (  # noqa: E402
    CONFIG_FILE,
    IMAGE_WEIGHTS_FILE,
    IMAGE_WEIGHTS_REPO,
    IMAGE_WEIGHTS_REVISION,
    Verifier,
    VerifierConfigError,
    apply_finetune,
    biovil_input,
    prepare_for_inference,
    read_verifier_config,
    verify_pred,
)

FIXTURE = Path(__file__).with_name("fixtures") / CONFIG_FILE
REAL_DIR = Path(os.getenv("GROUNDER_VERIFIER_DIR") or ROOT / "models" / "verifier2_biovil")
CFG = read_verifier_config(FIXTURE)
V2 = {k: CFG[k] for k in ("beta", "tau_p", "tau_b")}


# --- config ---------------------------------------------------------------------------------------------


def test_fixture_matches_the_exported_config() -> None:
    if not (REAL_DIR / CONFIG_FILE).is_file():
        pytest.skip(f"{REAL_DIR / CONFIG_FILE} not found (gitignored)")
    assert read_verifier_config(REAL_DIR / CONFIG_FILE) == CFG


def test_config_holds_the_reference_values() -> None:
    assert CFG["beta"] == 0.5 and CFG["tau_b"] == 0.25
    assert CFG["tau_p"] == pytest.approx(0.178, abs=5e-4)


def _write_config(tmp_path: Path, **changes) -> Path:
    raw = {**json.loads(FIXTURE.read_text(encoding="utf-8")), **changes}
    path = tmp_path / CONFIG_FILE
    path.write_text(json.dumps(raw), encoding="utf-8")
    return path


def test_config_with_other_preprocessing_is_refused(tmp_path: Path) -> None:
    with pytest.raises(VerifierConfigError, match="preprocessing"):
        read_verifier_config(_write_config(tmp_path, biovil={"resize": 448, "crop": 448, "pad_square": True}))


def test_config_without_thresholds_is_refused(tmp_path: Path) -> None:
    with pytest.raises(VerifierConfigError, match="tau_p"):
        read_verifier_config(_write_config(tmp_path, tau_p=None))


# --- preprocessing --------------------------------------------------------------------------------------


def test_biovil_input_pads_to_a_centered_square() -> None:
    # 200 x 100 white -> 200 x 200 square with black bands above and below (rows 50..150),
    # resized to 512 (rows 128..384) and center-cropped by 16 px: white rows 112..368 of 480.
    x = biovil_input(Image.new("L", (200, 100), 255), "cpu")
    assert x.shape == (1, 3, 480, 480) and x.dtype == torch.float32
    assert x.min() >= 0 and x.max() <= 1
    assert torch.equal(x[:, 0], x[:, 1]) and torch.equal(x[:, 0], x[:, 2])
    column = x[0, 0, :, 240]
    assert column[:100].max() == 0 and column[-100:].max() == 0  # black padding
    assert torch.all(column[120:360] == 1)  # the image, centered
    assert torch.all(x[0, 0, 240, :] == 1)  # full width (the long side fills the square)


def test_biovil_input_keeps_8bit_values_without_normalization() -> None:
    x = biovil_input(Image.new("L", (64, 64), 128), "cpu")
    assert torch.allclose(x, torch.full_like(x, 128 / 255))


# --- decision ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(("v", "presence_v", "found"), [(0.01, 0.058, False), (0.88, 0.544, True)])
def test_v2_decision_changes_presence_only(v: float, presence_v: float, found: bool) -> None:
    pred = make_pred([0.3, 0.7], [0.58, 0.27])
    boxes, scores = pred["boxes"].copy(), pred["scores"].copy()
    vpred = verify_pred(pred, v, CFG["beta"])

    assert vpred["presence"] == pytest.approx(presence_v, abs=5e-4)
    assert select_boxes(vpred["presence"], vpred["scores"], CFG["tau_p"], CFG["tau_b"])[0] is found
    assert np.array_equal(vpred["boxes"], boxes) and np.array_equal(vpred["scores"], scores)
    assert pred["presence"] == 0.58  # the E1 prediction is not modified


# --- inference safety -------------------------------------------------------------------------------------


class StubImageModel(torch.nn.Module):
    """Like ImageModel.forward: set_grad_enabled(not freeze_encoder) overrides torch.no_grad()."""

    def __init__(self) -> None:
        super().__init__()
        self.freeze_encoder = False
        self.proj = torch.nn.Linear(3, 8)
        self.grad_in_forward: bool | None = None

    def forward(self, x):
        with torch.set_grad_enabled(not self.freeze_encoder):
            self.grad_in_forward = torch.is_grad_enabled()
            return SimpleNamespace(projected_global_embedding=self.proj(x.mean(dim=(2, 3))))


class StubTextModel(torch.nn.Module):
    def __init__(self, embedding: torch.Tensor) -> None:
        super().__init__()
        self.embedding = embedding
        self.cls_projection_head = torch.nn.Identity()

    def bert(self, input_ids, attention_mask):
        return SimpleNamespace(last_hidden_state=self.embedding[None, None, :].expand(1, input_ids.shape[1], -1))


class StubTokenizer:
    def __call__(self, texts, **kwargs):
        assert kwargs["max_length"] == 128 and kwargs["truncation"]
        ids = torch.ones(1, len(texts[0].split()), dtype=torch.long)
        return SimpleNamespace(input_ids=ids, attention_mask=ids, to=lambda dev: SimpleNamespace(input_ids=ids, attention_mask=ids))


IMG = Image.new("L", (300, 200), 90)


def test_stub_reproduces_the_grad_problem() -> None:
    # Without preparation the stub records an autograd graph inside forward even under torch.no_grad().
    # (image_embedding's final F.normalize runs under no_grad, so its output alone would not show this:
    # the graph, and the memory, live inside the encoder.)
    stub = StubImageModel()
    with torch.no_grad():
        raw = stub(biovil_input(IMG, "cpu")).projected_global_embedding
    assert raw.requires_grad and stub.grad_in_forward is True


def test_prepared_image_model_builds_no_graph() -> None:
    image_model, text_model = prepare_for_inference(StubImageModel(), StubTextModel(torch.ones(8)), "cpu")
    g = Verifier(image_model, None, text_model, 1.0, 0.0, "cpu").image_embedding(IMG)
    assert not g.requires_grad
    assert image_model.grad_in_forward is False  # freeze_encoder honored: no graph inside forward
    with torch.no_grad():
        assert not image_model(biovil_input(IMG, "cpu")).projected_global_embedding.requires_grad
    assert not image_model.training and not text_model.training
    assert torch.allclose(g.norm(dim=-1), torch.ones(1))


def test_verifier_score_is_sigmoid_of_scaled_cosine() -> None:
    a, b = 9.7, -0.24
    text = torch.tensor([3.0, 4.0])
    verifier = Verifier(None, StubTokenizer(), StubTextModel(text), a, b, "cpu")
    g = torch.nn.functional.normalize(torch.tensor([[3.0, 4.0]]), dim=-1)  # same direction: cosine 1
    assert verifier.verifier_score(g, "cardiomegaly") == pytest.approx(torch.sigmoid(torch.tensor(a + b)).item())
    g = torch.tensor([[-4.0, 3.0]]) / 5  # orthogonal: cosine 0
    assert verifier.verifier_score(g, "cardiomegaly") == pytest.approx(torch.sigmoid(torch.tensor(b)).item())


def test_finetune_keys_must_all_be_used() -> None:
    image_model, text_model = torch.nn.Linear(2, 2), torch.nn.Linear(2, 2)
    ck = {"image": {"weight": torch.zeros(2, 2)}, "text": {"bias": torch.ones(2)}, "scale_bias": torch.tensor([9.7, -0.2])}
    assert apply_finetune(image_model, text_model, ck) == pytest.approx((9.7, -0.2))
    assert torch.equal(image_model.weight, torch.zeros(2, 2)) and torch.equal(text_model.bias, torch.ones(2))
    with pytest.raises(AssertionError):
        apply_finetune(image_model, text_model, {**ck, "text": {"layer.unknown": torch.ones(2)}})


# --- engine wiring ------------------------------------------------------------------------------------------


class FakeVerifier:
    """Stands in for Verifier: fixed v per English query, records its calls."""

    def __init__(self, v: dict[str, float]) -> None:
        self.v = v
        self.images: list[Image.Image] = []
        self.queries: list[str] = []

    def image_embedding(self, img):
        self.images.append(img)
        return "g"

    def verifier_score(self, g, text_en):
        assert g == "g"
        self.queries.append(text_en)
        return self.v[text_en]


def _png(width: int = 400, height: int = 300) -> bytes:
    buf = BytesIO()
    Image.new("L", (width, height), 128).save(buf, format="PNG")
    return buf.getvalue()


def _engine(translator, pred: dict, verifier: FakeVerifier | None, thresholds: dict = E1):
    from backend.engine import Engine

    engine = Engine()
    engine.thresholds = thresholds
    engine.gating = gating_config(thresholds)
    engine.translate = translator
    engine.predict = lambda image, query_en: {k: (v.copy() if hasattr(v, "copy") else v) for k, v in pred.items()}
    engine.verifier = verifier
    engine.verifier_cfg = V2 if verifier else None
    engine._loaded = True  # load() becomes a no-op: no weights needed
    return engine


SENTENCES = ["Kardiomegali ringan.", "Efusi pleura kiri.", "Tidak tampak pneumotoraks."]
V = {"mild cardiomegaly": 0.01, "left pleural effusion": 0.88, "no pneumothorax": 0.5}


def test_e1_fields_are_identical_with_and_without_the_verifier(translator) -> None:
    # Checkbox off shows the E1 fields: they must not depend on the verifier at all.
    pred = make_pred([0.3, 0.7], [0.58, 0.27])
    plain = _engine(translator, pred, None).ground(_png(), "cxr.png", SENTENCES).results
    fake = FakeVerifier(V)
    verified = _engine(translator, pred, fake).ground(_png(), "cxr.png", SENTENCES).results

    e1 = [r.model_dump(exclude={"verifier"}) for r in plain]
    assert [r.model_dump(exclude={"verifier"}) for r in verified] == e1
    assert all(r.verifier is None for r in plain)
    # One embedding per request (the 8-bit image Grounding DINO gets), one score per sentence.
    assert len(fake.images) == 1 and fake.images[0].mode == "L" and fake.images[0].size == (400, 300)
    assert fake.queries == ["mild cardiomegaly", "left pleural effusion", "no pneumothorax"]


def test_v2_decision_uses_its_own_thresholds(translator) -> None:
    pred = make_pred([0.3, 0.7], [0.58, 0.27])
    cardio, effusion, _ = _engine(translator, pred, FakeVerifier(V)).ground(_png(), "cxr.png", SENTENCES).results

    # E1: found, only the box >= tau_b 0.300.
    assert cardio.found and [b.score for b in cardio.boxes] == [pytest.approx(0.58)]
    # V2 with v = 0.01: 0.58 * 0.1 = 0.058 < tau_p -> rejected by the verifier.
    assert cardio.verifier.v == 0.01 and not cardio.verifier.found and cardio.verifier.boxes == []
    assert cardio.verifier.presence_score == pytest.approx(0.058, abs=5e-4)

    # Left effusion: E1 gating moves the image-right box (cx 0.7) to the top; V2 keeps the same order and
    # scores and selects with tau_b 0.25. v = 0.88 keeps it found.
    assert effusion.found and effusion.verifier.found
    assert effusion.verifier.presence_score == pytest.approx(effusion.presence_score * 0.88**0.5, abs=1e-6)
    e1_boxes = [b.model_dump() for b in effusion.boxes]
    v2_boxes = [b.model_dump() for b in effusion.verifier.boxes]
    assert v2_boxes[: len(e1_boxes)] == e1_boxes  # same boxes, same scores


def test_model_info_reports_v2_thresholds_only_when_loaded(translator) -> None:
    pred = make_pred([0.5], [0.5])
    assert _engine(translator, pred, FakeVerifier(V)).info().thresholds.verifier.model_dump() == V2
    assert _engine(translator, pred, None).info().thresholds.verifier is None


def test_model_info_shows_v2_numbers_and_version_only_with_the_verifier(translator) -> None:
    pred = make_pred([0.5], [0.5])
    with_v2 = _engine(translator, pred, FakeVerifier(V)).info()
    assert with_v2.version.endswith(" + E1 + verifier BioViL") and with_v2.updated == "2026-12-18"
    assert with_v2.metrics.main.ours_verifier.auroc == 0.893
    assert with_v2.metrics.main.ours_verifier.abstain_acc == 0.83 and with_v2.metrics.verifier.negatives == 1502
    assert with_v2.metrics.verifier.v2.hallucinations == 255
    e1_only = _engine(translator, pred, None).info()
    assert e1_only.version.endswith(" + E1") and "verifier" not in e1_only.version
    assert e1_only.metrics.main.ours_verifier.auroc is None and e1_only.metrics.verifier.v2.f1 is None
    assert e1_only.metrics.main.ours.auroc == 0.854  # E1 numbers unchanged


def _loading_engine(tmp_path: Path, thresholds: dict = E1):
    from backend.engine import Engine

    engine = Engine(verifier_dir=tmp_path)
    engine.thresholds = thresholds
    engine.gating = gating_config(thresholds)
    engine.device = torch.device("cpu")
    return engine


def test_missing_files_fall_back_to_e1(tmp_path: Path, caplog, translator) -> None:
    caplog.set_level(logging.WARNING, logger="backend.engine")
    engine = _loading_engine(tmp_path)
    assert engine._load_verifier() == (None, None)
    assert "not loaded, running E1 only" in caplog.text and CONFIG_FILE in caplog.text

    _write_config(tmp_path)  # config present, weights missing
    caplog.clear()
    assert engine._load_verifier() == (None, None)
    assert "verifier2_biovil_ft.pt" in caplog.text

    # And the app keeps answering with E1 only.
    engine = _engine(translator, make_pred([0.3], [0.58]), None)
    (result,) = engine.ground(_png(), "cxr.png", ["Kardiomegali ringan."]).results
    assert result.found and result.verifier is None


def test_gating_mismatch_disables_the_verifier(tmp_path: Path, caplog) -> None:
    _write_config(tmp_path)
    caplog.set_level(logging.WARNING, logger="backend.engine")
    other = {**E1, "gating": {**E1["gating"], "alpha": 0.0}}
    assert _loading_engine(tmp_path, other)._load_verifier() == (None, None)
    assert "calibrated with gating" in caplog.text
    no_gating = {k: v for k, v in E1.items() if k != "gating"}
    assert _loading_engine(tmp_path, no_gating)._load_verifier() == (None, None)


def _base_weights_cached() -> bool:
    from huggingface_hub import try_to_load_from_cache

    return isinstance(try_to_load_from_cache(IMAGE_WEIGHTS_REPO, IMAGE_WEIGHTS_FILE, revision=IMAGE_WEIGHTS_REVISION), str)


@pytest.mark.skipif(not _base_weights_cached(), reason="BioViL base weights not in the HF cache")
def test_base_models_load_offline() -> None:
    pytest.importorskip("health_multimodal")
    # Same check as the Modal image build: HF_HUB_OFFLINE=1 and every socket connection refused.
    done = subprocess.run(
        [sys.executable, "-m", "backend.verifier", "--check-offline"],
        cwd=ROOT,
        env={**os.environ, "HF_HUB_OFFLINE": "1"},
        capture_output=True,
        text=True,
        timeout=600,
    )
    assert done.returncode == 0, done.stderr[-2000:]
    assert "offline load ok" in done.stdout
