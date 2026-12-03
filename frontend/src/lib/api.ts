/**
 * API contract: TypeScript types + Zod schemas.
 * Must match backend/schemas.py exactly. Box coordinates are ORIGINAL image pixels.
 */
import { z } from 'zod'

export const EngineModeSchema = z.enum(['mock', 'model'])

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  mode: EngineModeSchema,
})

export const ModelInfoSchema = z.object({
  version: z.string(),
  backbone: z.string(),
  updated: z.string(),
  metrics: z.record(z.string(), z.number()),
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

export const BoxSchema = z.object({
  x1: z.int(),
  y1: z.int(),
  x2: z.int(),
  y2: z.int(),
  score: z.number().min(0).max(1),
})

export const SentenceResultSchema = z.object({
  sentence: z.string(),
  query_en: z.string(),
  found: z.boolean(),
  presence_score: z.number().min(0).max(1),
  boxes: z.array(BoxSchema),
})

export const GroundResponseSchema = z.object({
  image: ImageInfoSchema,
  results: z.array(SentenceResultSchema),
  model: ModelRefSchema,
  latency_ms: z.int().nonnegative(),
})

export const ErrorResponseSchema = z.object({
  detail: z.string(),
})

export type EngineMode = z.infer<typeof EngineModeSchema>
export type HealthResponse = z.infer<typeof HealthResponseSchema>
export type ModelInfo = z.infer<typeof ModelInfoSchema>
export type ModelRef = z.infer<typeof ModelRefSchema>
export type ImageInfo = z.infer<typeof ImageInfoSchema>
export type Box = z.infer<typeof BoxSchema>
export type SentenceResult = z.infer<typeof SentenceResultSchema>
export type GroundResponse = z.infer<typeof GroundResponseSchema>
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>

/** Client-side limits mirroring backend/api.py validation. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
export const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.dcm'] as const

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function request<T>(path: string, schema: z.ZodType<T>, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server.', 0)
  }
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const parsed = ErrorResponseSchema.safeParse(body)
    throw new ApiError(parsed.success ? parsed.data.detail : `Permintaan gagal (${res.status}).`, res.status)
  }
  return schema.parse(body)
}

export function getHealth(): Promise<HealthResponse> {
  return request('/api/health', HealthResponseSchema)
}

export function getModelInfo(): Promise<ModelInfo> {
  return request('/api/model-info', ModelInfoSchema)
}

export function groundImage(image: File, sentences: string[]): Promise<GroundResponse> {
  const form = new FormData()
  form.append('image', image)
  form.append('sentences', JSON.stringify(sentences))
  return request('/api/ground', GroundResponseSchema, { method: 'POST', body: form })
}
