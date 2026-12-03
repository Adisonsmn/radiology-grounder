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


class ModelInfo(BaseModel):
    version: str
    backbone: str
    updated: str  # ISO date, e.g. "2026-12-01"
    metrics: dict[str, float] = Field(default_factory=dict)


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
