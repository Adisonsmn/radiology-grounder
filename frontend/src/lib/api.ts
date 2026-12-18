/**
 * API contract: TypeScript types + Zod schemas.
 * Must match backend/schemas.py exactly. Box coordinates are ORIGINAL image pixels.
 */
import { z } from 'zod'

export const EngineModeSchema = z.enum(['mock', 'model'])

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  mode: EngineModeSchema,
  /** Where inference runs (mock: "cpu"). */
  device: z.enum(['cuda', 'cpu']),
  /** Weights are in memory (mock: false). */
  model_loaded: z.boolean(),
})

/** null = not measured yet; the UI shows a placeholder such as "[nilai]". */
export const MetricValueSchema = z.number().nullable()

export const MethodMetricsSchema = z.object({
  ap50: MetricValueSchema,
  ap50_95: MetricValueSchema,
  acc1: MetricValueSchema,
  miou: MetricValueSchema,
  abstain_acc: MetricValueSchema,
  auroc: MetricValueSchema,
})

export const SplitCountsSchema = z.object({
  studies: MetricValueSchema,
  sentences: MetricValueSchema,
  boxes: MetricValueSchema,
})

/**
 * Test-split rejection numbers of one decision (E1 or V2). Counts: `hallucinations` = negative sentences
 * (all kinds) still found, `other_patient_found` = those from other patients.
 */
export const VerifierEffectSchema = z.object({
  hallucinations: MetricValueSchema,
  other_patient_found: MetricValueSchema,
  other_patient_reject: MetricValueSchema,
  wrong_side_reject: MetricValueSchema,
  auroc: MetricValueSchema,
  auroc_other_patient: MetricValueSchema,
  f1: MetricValueSchema,
  positives_detected: MetricValueSchema,
})

export const MetricsSchema = z.object({
  main: z.object({
    /** E1: Grounding DINO + side gating. */
    ours: MethodMetricsSchema,
    /** V2: E1 + BioViL verifier (what /analyze shows by default). */
    ours_verifier: MethodMetricsSchema,
    zero_shot: MethodMetricsSchema,
    medrpg: MethodMetricsSchema,
  }),
  dataset: z.object({
    train: SplitCountsSchema,
    val: SplitCountsSchema,
    test: SplitCountsSchema,
  }),
  /** Finding label -> AP50. */
  per_finding_ap50: z.record(z.string(), MetricValueSchema),
  location: z.object({
    original_acc1: MetricValueSchema,
    swapped_moved: MetricValueSchema,
    zero_shot_swapped_moved: MetricValueSchema,
    /** Wrong-side negatives: share answered "not found", and presence AUROC. */
    neg_side_nacc: MetricValueSchema,
    neg_side_auroc: MetricValueSchema,
  }),
  /** Caveat shown under the main table. */
  zero_shot_note: z.string().nullable(),
  /** All splits together (per-split box counts may be null). */
  dataset_total_boxes: MetricValueSchema,
  /** Which test set the numbers come from. */
  source: z.string().nullable(),
  /** E1 vs V2 on the test split (all null without the verifier). */
  verifier: z.object({
    e1: VerifierEffectSchema,
    v2: VerifierEffectSchema,
    /** Negative sentences in the test split (total of `hallucinations`). */
    negatives: z.number().int().nullable(),
    source: z.string().nullable(),
  }),
})

/** V2 BioViL verifier (verifier2_config.json): found = presence_score × v^beta ≥ tau_p. */
export const VerifierThresholdsSchema = z.object({
  beta: z.number(),
  tau_p: z.number(),
  tau_b: z.number(),
})

/** Decision thresholds (model thresholds.json); null in mock mode. Shown in the PDF header. */
export const ThresholdsSchema = z.object({
  tau_p: z.number().nullable(),
  tau_b: z.number().nullable(),
  /** E1 side gating is on: model scores include the left/right check (mock: false). */
  side_gating: z.boolean(),
  /** V2 verifier thresholds; null when the verifier is not loaded (and in mock mode). */
  verifier: VerifierThresholdsSchema.nullable(),
})

export const ModelInfoSchema = z.object({
  version: z.string(),
  backbone: z.string(),
  updated: z.string(),
  metrics: MetricsSchema,
  thresholds: ThresholdsSchema,
})

export const ModelRefSchema = z.object({
  version: z.string(),
  backbone: z.string(),
})

export const ImageInfoSchema = z.object({
  width: z.int().positive(),
  height: z.int().positive(),
  preview_url: z.string().nullable(),
})

/** Pixels of the original image: ints from the mock, 1-decimal floats from the model engine. */
export const BoxSchema = z.object({
  x1: z.number(),
  y1: z.number(),
  x2: z.number(),
  y2: z.number(),
  score: z.number().min(0).max(1),
})

/** The V2 decision for one sentence: same boxes and box scores as E1, selected with V2's tau_b. */
export const VerifierResultSchema = z.object({
  /** BioViL image-sentence match, 0..1. */
  v: z.number().min(0).max(1),
  found: z.boolean(),
  /** E1 presence × v^beta. */
  presence_score: z.number().min(0).max(1),
  boxes: z.array(BoxSchema),
})

export const SentenceResultSchema = z.object({
  sentence: z.string(),
  query_en: z.string(),
  found: z.boolean(),
  presence_score: z.number().min(0).max(1),
  boxes: z.array(BoxSchema),
  /**
   * E1 side gating: the patient's side the boxes were checked against (boxes on the opposite image
   * side were down-weighted). null when gating is off or the sentence names no single side.
   */
  side_check: z.enum(['left', 'right']).nullable(),
  /** V2 verifier decision (the fields above are E1's). null when the verifier is not loaded. */
  verifier: VerifierResultSchema.nullable(),
})

export const GroundResponseSchema = z.object({
  image: ImageInfoSchema,
  results: z.array(SentenceResultSchema),
  model: ModelRefSchema,
  latency_ms: z.int().nonnegative(),
  /** "Coba sendiri": id of the case-bank image with the same pixels, else null. Never its boxes. */
  practice_case_id: z.string().nullish(),
})

export const ErrorResponseSchema = z.object({
  detail: z.string(),
})

// --- "Coba sendiri" (backend/schemas.py Practice*): boxes are normalized xyxy, 0..1 of the image ---

export const NormBoxSchema = z.tuple([z.number(), z.number(), z.number(), z.number()])
export const VerdictSchema = z.enum(['tepat', 'hampir', 'meleset'])

/** "Pakai contoh kasus": image + whole report. Never the radiologist's boxes. */
export const PracticeCaseSchema = z.object({
  case_id: z.string(),
  image_url: z.string(),
  report: z.array(z.string()),
})

export const PracticeCasesResponseSchema = z.object({
  cases: z.array(PracticeCaseSchema),
  attribution: z.string(),
})

const ScoreSchema = z.number().min(0).max(1)

export const PracticeModelScoreSchema = z.object({
  /** not_found: the model reported nothing (score 0). */
  status: z.enum(['found', 'not_found']),
  score: ScoreSchema,
  verdict: VerdictSchema,
})

/** Without an answer key; score/agreement are null when the user skipped or the model found nothing. */
export const PracticeVsModelSchema = z.object({
  model_found: z.boolean(),
  score: ScoreSchema.nullable(),
  agreement: z.enum(['tinggi', 'sedang', 'rendah']).nullable(),
})

export const PracticeItemResultSchema = z.object({
  index: z.int().nonnegative(),
  skipped: z.boolean(),
  has_gt: z.boolean(),
  /** The radiologist's boxes (answer key), only for sentences that have one. */
  gt_boxes: z.array(NormBoxSchema).nullable(),
  user: z.object({ score: ScoreSchema, verdict: VerdictSchema }).nullable(),
  model: z.object({ e1: PracticeModelScoreSchema, v2: PracticeModelScoreSchema.nullable() }).nullable(),
  vs_model: z.object({ e1: PracticeVsModelSchema, v2: PracticeVsModelSchema.nullable() }).nullable(),
})

export const PracticeCheckResponseSchema = z.object({
  case_id: z.string().nullable(),
  items: z.array(PracticeItemResultSchema),
})

export type EngineMode = z.infer<typeof EngineModeSchema>
export type HealthResponse = z.infer<typeof HealthResponseSchema>
export type MetricValue = z.infer<typeof MetricValueSchema>
export type MethodMetrics = z.infer<typeof MethodMetricsSchema>
export type SplitCounts = z.infer<typeof SplitCountsSchema>
export type VerifierEffect = z.infer<typeof VerifierEffectSchema>
export type Metrics = z.infer<typeof MetricsSchema>
export type ModelInfo = z.infer<typeof ModelInfoSchema>
export type Thresholds = z.infer<typeof ThresholdsSchema>
export type VerifierThresholds = z.infer<typeof VerifierThresholdsSchema>
export type VerifierResult = z.infer<typeof VerifierResultSchema>
export type ModelRef = z.infer<typeof ModelRefSchema>
export type ImageInfo = z.infer<typeof ImageInfoSchema>
export type Box = z.infer<typeof BoxSchema>
export type SentenceResult = z.infer<typeof SentenceResultSchema>
export type GroundResponse = z.infer<typeof GroundResponseSchema>
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>
export type PracticeCase = z.infer<typeof PracticeCaseSchema>
export type PracticeCasesResponse = z.infer<typeof PracticeCasesResponseSchema>
export type PracticeModelScore = z.infer<typeof PracticeModelScoreSchema>
export type PracticeVsModel = z.infer<typeof PracticeVsModelSchema>
export type PracticeItemResult = z.infer<typeof PracticeItemResultSchema>
export type PracticeCheckResponse = z.infer<typeof PracticeCheckResponseSchema>

/** The model decision the browser got from /api/ground, sent back with a check (normalized boxes). */
export interface PracticeModelDecision {
  found: boolean
  boxes: [number, number, number, number][]
}

export interface PracticeCheckItem {
  index: number
  text: string
  user_boxes: [number, number, number, number][]
  skipped: boolean
  model: { e1: PracticeModelDecision; v2: PracticeModelDecision | null }
}

/** Client-side limits mirroring backend/api.py validation. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
export const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.dcm'] as const
export const MAX_SENTENCES = 50
export const MAX_SENTENCE_CHARS = 1000

/**
 * - `network`: the server could not be reached (fetch failed, gateway errors, or a 5xx
 *   without our JSON error body, e.g. the Vite dev proxy when the backend is down).
 * - `http`: the backend answered with an error `detail` (400, 413, 501, ...).
 */
export type ApiErrorKind = 'network' | 'http'

export class ApiError extends Error {
  readonly status: number
  readonly kind: ApiErrorKind

  constructor(message: string, status: number, kind: ApiErrorKind) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.kind = kind
  }
}

const NETWORK_MESSAGE = 'Tidak dapat terhubung ke server.'
const abortError = () => new DOMException('Permintaan dibatalkan.', 'AbortError')
const GATEWAY_STATUSES = new Set([502, 503, 504])

/** True for the rejection of a request cancelled through its AbortSignal (not a real failure). */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  const signal = init?.signal ?? undefined
  let res: Response
  try {
    res = await fetch(path, init)
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) throw abortError()
    throw new ApiError(NETWORK_MESSAGE, 0, 'network')
  }
  const body: unknown = await res.json().catch(() => null)
  // Cancelled while reading the body: never parse or report a half-read response.
  if (signal?.aborted) throw abortError()
  if (!res.ok) {
    const parsed = ErrorResponseSchema.safeParse(body)
    if (GATEWAY_STATUSES.has(res.status) || (res.status >= 500 && !parsed.success)) {
      throw new ApiError(NETWORK_MESSAGE, res.status, 'network')
    }
    throw new ApiError(parsed.success ? parsed.data.detail : `Permintaan gagal (${res.status}).`, res.status, 'http')
  }
  return schema.parse(body)
}

export function getHealth(): Promise<HealthResponse> {
  return request('/api/health', HealthResponseSchema)
}

export function getModelInfo(): Promise<ModelInfo> {
  return request('/api/model-info', ModelInfoSchema)
}

/** `signal` cancels the upload/inference request (rejects with an AbortError, see `isAbortError`). */
export function groundImage(image: File, sentences: string[], signal?: AbortSignal): Promise<GroundResponse> {
  const form = new FormData()
  form.append('image', image)
  form.append('sentences', JSON.stringify(sentences))
  return request('/api/ground', GroundResponseSchema, { method: 'POST', body: form, signal })
}

export function getPracticeCases(): Promise<PracticeCasesResponse> {
  return request('/api/practice/cases', PracticeCasesResponseSchema)
}

export function checkPractice(
  caseId: string | null,
  items: PracticeCheckItem[],
  signal?: AbortSignal,
): Promise<PracticeCheckResponse> {
  return request('/api/practice/check', PracticeCheckResponseSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ case_id: caseId, items }),
    signal,
  })
}
