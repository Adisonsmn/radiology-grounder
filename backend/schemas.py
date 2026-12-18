"""Pydantic models that define the JSON contract shared with the frontend.

Keep these in sync with `frontend/src/lib/api.ts` (TypeScript types + Zod schemas).
All box coordinates are in pixels of the ORIGINAL uploaded image.
"""

from typing import Literal

from pydantic import BaseModel, Field

EngineMode = Literal["mock", "model"]


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    mode: EngineMode
    device: Literal["cuda", "cpu"]  # where inference runs (mock: "cpu")
    model_loaded: bool  # weights are in memory (mock: false, it has no model)


# Every metric is optional: null means "not measured yet" and the UI shows a placeholder.
MetricValue = float | int | None


class MethodMetrics(BaseModel):
    """Test-split scores for one method."""

    ap50: MetricValue = None
    ap50_95: MetricValue = None
    acc1: MetricValue = None
    miou: MetricValue = None
    abstain_acc: MetricValue = None
    auroc: MetricValue = None


class MainMetrics(BaseModel):
    ours: MethodMetrics = Field(default_factory=MethodMetrics)
    zero_shot: MethodMetrics = Field(default_factory=MethodMetrics)
    medrpg: MethodMetrics = Field(default_factory=MethodMetrics)


class SplitCounts(BaseModel):
    studies: MetricValue = None
    sentences: MetricValue = None
    boxes: MetricValue = None


class DatasetMetrics(BaseModel):
    train: SplitCounts = Field(default_factory=SplitCounts)
    val: SplitCounts = Field(default_factory=SplitCounts)
    test: SplitCounts = Field(default_factory=SplitCounts)


class LocationMetrics(BaseModel):
    """Location-swap test: left <-> right, upper <-> lower swapped in the sentence."""

    original_acc1: MetricValue = None
    swapped_moved: MetricValue = None  # share of boxes that moved with the swapped location
    zero_shot_swapped_moved: MetricValue = None
    # Negatives with the wrong side (e.g. "left" when the finding is on the right):
    neg_side_nacc: MetricValue = None  # share correctly answered "not found"
    neg_side_auroc: MetricValue = None  # presence-score AUROC, positives vs wrong-side negatives


class Metrics(BaseModel):
    main: MainMetrics = Field(default_factory=MainMetrics)
    dataset: DatasetMetrics = Field(default_factory=DatasetMetrics)
    per_finding_ap50: dict[str, MetricValue] = Field(default_factory=dict)  # finding label -> AP50
    location: LocationMetrics = Field(default_factory=LocationMetrics)
    zero_shot_note: str | None = None  # caveat shown under the main table
    dataset_total_boxes: MetricValue = None  # all splits together (per-split box counts may be null)
    source: str | None = None  # which test set the numbers come from


class VerifierThresholds(BaseModel):
    """V2 verifier (verifier2_config.json): found = presence_score * v**beta >= tau_p."""

    beta: float
    tau_p: float
    tau_b: float


class Thresholds(BaseModel):
    """Decision thresholds of the model (thresholds.json); null in mock mode."""

    tau_p: float | None = None  # presence: found = presence_score >= tau_p
    tau_b: float | None = None  # box: keep boxes with score >= tau_b
    side_gating: bool = False  # E1 side gating is on (thresholds.json "gating"); mock: false
    # V2 BioViL verifier loaded: its own thresholds. null when it is not loaded (and in mock mode).
    verifier: VerifierThresholds | None = None


class ModelInfo(BaseModel):
    version: str
    backbone: str
    updated: str  # ISO date, e.g. "2026-12-01"
    metrics: Metrics = Field(default_factory=Metrics)
    thresholds: Thresholds = Field(default_factory=Thresholds)


class ModelRef(BaseModel):
    version: str
    backbone: str


class ImageInfo(BaseModel):
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    preview_url: str | None = None


# Pixels of the original image. The model engine sends 1-decimal floats, the mock sends ints
# (int | float keeps mock output byte-identical).
Coordinate = int | float


class Box(BaseModel):
    x1: Coordinate
    y1: Coordinate
    x2: Coordinate
    y2: Coordinate
    score: float = Field(ge=0.0, le=1.0)


class VerifierResult(BaseModel):
    """The V2 decision for one sentence (same boxes and box scores as E1, selected with V2's tau_b)."""

    v: float = Field(ge=0.0, le=1.0)  # BioViL image-sentence match
    found: bool
    presence_score: float = Field(ge=0.0, le=1.0)  # E1 presence * v**beta
    boxes: list[Box]


class SentenceResult(BaseModel):
    sentence: str
    query_en: str
    found: bool
    presence_score: float = Field(ge=0.0, le=1.0)
    boxes: list[Box]
    # E1 side gating: the side ("left"/"right", patient's side) the boxes were checked against.
    # null when gating is off or the sentence names no single side (none / bilateral).
    side_check: Literal["left", "right"] | None = None
    # V2 verifier decision; the fields above stay the E1 decision. null when the verifier is not loaded.
    verifier: VerifierResult | None = None


class GroundingOutput(BaseModel):
    """What an engine returns; the API wraps it into a GroundResponse."""

    image: ImageInfo
    results: list[SentenceResult]


class GroundResponse(BaseModel):
    image: ImageInfo
    results: list[SentenceResult]
    model: ModelRef
    latency_ms: int = Field(ge=0)


class ErrorResponse(BaseModel):
    detail: str
