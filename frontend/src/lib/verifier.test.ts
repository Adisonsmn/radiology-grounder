import { describe, expect, it } from 'vitest'
import type { ModelInfo, SentenceResult } from '@/lib/api'
import {
  activeThresholds,
  hasVerifier,
  pngCaption,
  shownResult,
  shownResults,
  verifierNote,
  verifierNoteText,
} from '@/lib/verifier'
import { formatScore3 } from '@/lib/format'

const BOX_A = { x1: 1, y1: 1, x2: 5, y2: 5, score: 0.58 }
const BOX_B = { x1: 6, y1: 6, x2: 9, y2: 9, score: 0.27 }

/** E1 found (box >= 0.300); V2 decision given by `v`. */
function result(v: { v: number; found: boolean; presence: number } | null): SentenceResult {
  return {
    sentence: 'Kardiomegali.',
    query_en: 'cardiomegaly',
    found: true,
    presence_score: 0.58,
    boxes: [BOX_A],
    side_check: null,
    verifier: v && {
      v: v.v,
      found: v.found,
      presence_score: v.presence,
      boxes: v.found ? [BOX_A, BOX_B] : [], // V2's tau_b 0.25 keeps the 0.27 box too
    },
  }
}

const rejected = result({ v: 0.01, found: false, presence: 0.058 })
const kept = result({ v: 0.88, found: true, presence: 0.544 })
const e1Only = result(null)

const INFO: ModelInfo = {
  version: 'ft_tiny',
  backbone: 'Swin-T',
  updated: '2026-12-02',
  metrics: {} as ModelInfo['metrics'],
  thresholds: {
    tau_p: 0.245,
    tau_b: 0.3,
    side_gating: true,
    verifier: { beta: 0.5, tau_p: 0.1776038, tau_b: 0.25 },
  },
}

describe('shownResult', () => {
  it('checkbox off: the E1 result, unchanged', () => {
    expect(shownResult(rejected, false)).toBe(rejected)
    expect(shownResult(kept, false)).toBe(kept)
  })

  it('checkbox on: the V2 decision, presence and boxes; the rest stays', () => {
    expect(shownResult(rejected, true)).toMatchObject({ found: false, presence_score: 0.058, boxes: [] })
    const shown = shownResult(kept, true)
    expect(shownResult(kept, true)).toMatchObject({ found: true, presence_score: 0.544, boxes: [BOX_A, BOX_B] })
    expect(shown?.query_en).toBe('cardiomegaly')
    expect(shown?.boxes[0]).toEqual(BOX_A) // same box and box score as E1
  })

  it('no V2 decision (verifier not loaded) or no result: unchanged', () => {
    expect(shownResult(e1Only, true)).toBe(e1Only)
    expect(shownResult(undefined, true)).toBeUndefined()
    expect(shownResults([rejected, undefined], true).map((r) => r?.found)).toEqual([false, undefined])
  })

  it('hasVerifier: the server sent V2 decisions', () => {
    expect(hasVerifier([undefined, kept])).toBe(true)
    expect(hasVerifier([e1Only, undefined])).toBe(false)
  })
})

describe('verifierNote', () => {
  it('only while verifying, with "ditolak verifier" when V2 turned "Ditemukan" into "Tidak ditemukan"', () => {
    expect(verifierNote(rejected, false)).toBeNull()
    expect(verifierNote(e1Only, true)).toBeNull()
    expect(verifierNote(rejected, true)).toEqual({ v: 0.01, rejected: true })
    expect(verifierNote(kept, true)).toEqual({ v: 0.88, rejected: false })
  })

  it('card text with 2 decimals, PDF text with 3', () => {
    expect(verifierNoteText({ v: 0.47, rejected: false })).toBe('kecocokan v = 0,47')
    expect(verifierNoteText({ v: 0.006, rejected: true }, formatScore3)).toBe('kecocokan v = 0,006 · ditolak verifier')
  })
})

describe('thresholds of the shown decision', () => {
  it('V2 thresholds while verifying, E1 thresholds otherwise', () => {
    expect(activeThresholds(INFO, true)).toEqual({ tauP: 0.1776038, tauB: 0.25, beta: 0.5 })
    expect(activeThresholds(INFO, false)).toEqual({ tauP: 0.245, tauB: 0.3, beta: null })
    expect(activeThresholds(undefined, true)).toBeNull()
  })

  it('PNG caption names the mode and the thresholds; none without a verifier', () => {
    expect(pngCaption(INFO, true, true)).toBe('Verifikasi BioViL: aktif · τp = 0,178 · τb = 0,250 · β = 0,50')
    expect(pngCaption(INFO, true, false)).toBe('Verifikasi BioViL: nonaktif · τp = 0,245 · τb = 0,300')
    expect(pngCaption(undefined, true, true)).toBe('Verifikasi BioViL: aktif · Ambang: tidak tersedia')
    expect(pngCaption(INFO, false, true)).toBeNull()
  })
})
