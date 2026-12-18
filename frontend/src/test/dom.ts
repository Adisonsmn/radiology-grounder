/**
 * Helpers for jsdom tests (files that start with `// @vitest-environment jsdom`).
 * jsdom has no ResizeObserver and no object URLs; fetch is replaced by a controllable fake.
 */
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import type { GroundResponse } from '@/lib/api'

export interface FetchCall {
  url: string
  init?: RequestInit
  /** Answer the request. With `honorAbort` (default) an aborted request has already rejected. */
  respond: (body: unknown, status?: number) => void
  /** Answer with any response (e.g. an image). */
  respondWith: (response: Response) => void
}

const HEALTH = { status: 'ok', mode: 'model', device: 'cuda', model_loaded: true }

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/**
 * Install the fakes before each test of the calling file. `honorAbort: false` simulates a server
 * answer that still arrives after the request was cancelled (the app must ignore it anyway).
 */
export function setupDom({ honorAbort = true } = {}) {
  const calls: FetchCall[] = []
  const createObjectURL = vi.fn<(blob: Blob) => string>()
  const revokeObjectURL = vi.fn<(url: string) => void>()

  beforeEach(() => {
    calls.length = 0
    let n = 0
    createObjectURL.mockReset().mockImplementation(() => `blob:test-${++n}`)
    revokeObjectURL.mockReset()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/health') return Promise.resolve(json(HEALTH))
        return new Promise<Response>((resolve, reject) => {
          if (honorAbort) {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
          }
          calls.push({ url, init, respond: (body, status = 200) => resolve(json(body, status)), respondWith: resolve })
        })
      }),
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  return {
    createObjectURL,
    revokeObjectURL,
    /** /api/ground calls, in order. */
    groundCalls: () => calls.filter((c) => c.url === '/api/ground'),
    /** Calls to one URL, in order. */
    callsTo: (url: string) => calls.filter((c) => c.url === url),
  }
}

/** A /api/ground response with one found box per sentence; `tag` marks which image it belongs to. */
export function groundResponse(sentences: string[], tag = 'A'): GroundResponse {
  return {
    image: { width: 100, height: 80, preview_url: null },
    results: sentences.map((sentence, i) => ({
      sentence,
      query_en: `${tag} query ${i + 1}`,
      found: true,
      presence_score: 0.7,
      boxes: [{ x1: 10 + i, y1: 10, x2: 50, y2: 50, score: 0.7 }],
      side_check: null,
      verifier: null,
    })),
    model: { version: 'v1', backbone: 'swin-t' },
    latency_ms: 5,
  }
}

export function pngFile(name: string): File {
  return new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], name, { type: 'image/png' })
}

/** The image sent with a /api/ground call. */
export function sentFile(call: FetchCall): File {
  const body = call.init?.body
  if (!(body instanceof FormData)) throw new Error('request body is not FormData')
  return body.get('image') as File
}
