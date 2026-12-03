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


class Metrics(BaseModel):
    main: MainMetrics = Field(default_factory=MainMetrics)
    dataset: DatasetMetrics = Field(default_factory=DatasetMetrics)
    per_finding_ap50: dict[str, MetricValue] = Field(default_factory=dict)  # finding label -> AP50
    location: LocationMetrics = Field(default_factory=LocationMetrics)


class ModelInfo(BaseModel):
    version: str
    backbone: str
    updated: str  # ISO date, e.g. "2026-12-01"
    metrics: Metrics = Field(default_factory=Metrics)


class ModelRef(BaseModel):
    version: str
    backbone: str


class ImageInfo(BaseModel):
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    preview_url: str | None = None


class Box(BaseModel):
    x1: int
    y1: int
    x2: int
    y2: int
    score: float = Field(ge=0.0, le=1.0)


class SentenceResult(BaseModel):
    sentence: str
    query_en: str
    found: bool
    presence_score: float = Field(ge=0.0, le=1.0)
    boxes: list[Box]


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
