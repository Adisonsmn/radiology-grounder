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
    ours: MethodMetrics = Field(default_factory=MethodMetrics)  # E1 (Grounding DINO + side gating)
    ours_verifier: MethodMetrics = Field(default_factory=MethodMetrics)  # V2: E1 + BioViL verifier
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


class VerifierEffect(BaseModel):
    """Test-split rejection numbers for one decision (E1 or V2)."""

    hallucinations: MetricValue = None  # negative sentences (all kinds) still "found" (count, lower is better)
    other_patient_found: MetricValue = None  # of which other patients' sentences (count)
    other_patient_reject: MetricValue = None  # share of other patients' sentences answered "not found"
    wrong_side_reject: MetricValue = None  # share of wrong-side sentences answered "not found"
    auroc: MetricValue = None
    auroc_other_patient: MetricValue = None  # presence AUROC, positives vs other patients' sentences
    f1: MetricValue = None
    positives_detected: MetricValue = None  # share of positive sentences found


class VerifierComparison(BaseModel):
    """E1 vs V2 on the test split (V2 = E1 + BioViL verifier)."""

    e1: VerifierEffect = Field(default_factory=VerifierEffect)
    v2: VerifierEffect = Field(default_factory=VerifierEffect)
    negatives: int | None = None  # negative sentences in the test split (the hallucination count's total)
    source: str | None = None


class Metrics(BaseModel):
    main: MainMetrics = Field(default_factory=MainMetrics)
    dataset: DatasetMetrics = Field(default_factory=DatasetMetrics)
    per_finding_ap50: dict[str, MetricValue] = Field(default_factory=dict)  # finding label -> AP50
    location: LocationMetrics = Field(default_factory=LocationMetrics)
    zero_shot_note: str | None = None  # caveat shown under the main table
    dataset_total_boxes: MetricValue = None  # all splits together (per-split box counts may be null)
    source: str | None = None  # which test set the numbers come from
    verifier: VerifierComparison = Field(default_factory=VerifierComparison)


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
    # "Coba sendiri": the case-bank image with the same pixels, else null. Never its boxes.
    practice_case_id: str | None = None


class ErrorResponse(BaseModel):
    detail: str


# --- "Coba sendiri" on the analysis page ----------------------------------------------------------------
# Boxes here are normalized xyxy (0..1 of the image width/height), not pixels.
NormBox = list[float]
Verdict = Literal["tepat", "hampir", "meleset"]


class PracticeCase(BaseModel):
    """"Pakai contoh kasus": image + whole report. Never the radiologist's boxes."""

    case_id: str
    image_url: str
    report: list[str]


class PracticeCasesResponse(BaseModel):
    cases: list[PracticeCase]
    attribution: str


class PracticeModelDecision(BaseModel):
    """The model's decision for one sentence as the browser got it from /api/ground (normalized boxes)."""

    found: bool
    boxes: list[NormBox] = []


class PracticeModelDecisions(BaseModel):
    e1: PracticeModelDecision
    v2: PracticeModelDecision | None = None  # null when the verifier is not loaded


class PracticeItem(BaseModel):
    index: int = Field(ge=0)  # card index on the page
    text: str
    user_boxes: list = []  # validated by backend.practice (Indonesian messages)
    skipped: bool = False  # "Tidak ada (lewati)"
    model: PracticeModelDecisions


class PracticeCheckRequest(BaseModel):
    case_id: str | None = None  # /api/ground practice_case_id; null = own image (compared with the model only)
    items: list[PracticeItem]


class PracticeScore(BaseModel):
    score: float = Field(ge=0.0, le=1.0)  # one-to-one matched IoU sum / max(len(a), len(b))
    verdict: Verdict


class PracticeModelScore(BaseModel):
    status: Literal["found", "not_found"]  # not_found: score 0
    score: float = Field(ge=0.0, le=1.0)
    verdict: Verdict


class PracticeModelScores(BaseModel):
    e1: PracticeModelScore
    v2: PracticeModelScore | None = None


class PracticeVsModel(BaseModel):
    """Without an answer key. score/agreement are null when the user skipped or the model found nothing."""

    model_found: bool
    score: float | None = Field(default=None, ge=0.0, le=1.0)
    agreement: Literal["tinggi", "sedang", "rendah"] | None = None


class PracticeVsModels(BaseModel):
    e1: PracticeVsModel
    v2: PracticeVsModel | None = None


class PracticeItemResult(BaseModel):
    index: int
    skipped: bool
    has_gt: bool
    gt_boxes: list[NormBox] | None = None  # the radiologist's boxes (has_gt only)
    user: PracticeScore | None = None  # vs the radiologist (has_gt only)
    model: PracticeModelScores | None = None  # model vs the radiologist (has_gt only)
    vs_model: PracticeVsModels | None = None  # user vs the model (no answer key)


class PracticeCheckResponse(BaseModel):
    case_id: str | None
    items: list[PracticeItemResult]
