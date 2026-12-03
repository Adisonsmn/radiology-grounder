import { describe, expect, it } from 'vitest'
import { slowRequestHint } from './queries'

describe('slowRequestHint', () => {
  it('depends on where the model runs', () => {
    expect(slowRequestHint({ status: 'ok', mode: 'model', device: 'cuda', model_loaded: true })).toContain(
      'beberapa detik',
    )
    expect(slowRequestHint({ status: 'ok', mode: 'model', device: 'cpu', model_loaded: true })).toBe(
      'Di CPU bisa ±30 detik per kalimat.',
    )
  })

  it('has a neutral hint for mock mode and unknown health', () => {
    const neutral = 'Permintaan pertama setelah server tidur bisa memakan waktu lebih lama.'
    expect(slowRequestHint({ status: 'ok', mode: 'mock', device: 'cpu', model_loaded: false })).toBe(neutral)
    expect(slowRequestHint(undefined)).toBe(neutral)
  })
})
