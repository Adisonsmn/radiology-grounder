import { describe, expect, it } from 'vitest'
import type { PracticeItemResult, SentenceResult } from '@/lib/api'
import {
  checkItems,
  drawingStatusText,
  modelMissed,
  modelResultText,
  normalizeBoxes,
  practiceSummary,
  shownScore,
  summaryText,
  vsModelText,
  type NormBox,
} from '@/lib/practice'

const box = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2, score: 0.7 })

function result(found: boolean, verifier: SentenceResult['verifier'] = null): SentenceResult {
  return {
    sentence: 's', query_en: 's', found, presence_score: 0.6, side_check: null, verifier,
    boxes: found ? [box(80, 100, 400, 500)] : [],
  }
}

const gtItem = (verdict: 'tepat' | 'hampir' | 'meleset', index = 0, skipped = false): PracticeItemResult => ({
  index, skipped, has_gt: true, gt_boxes: [[0.1, 0.1, 0.5, 0.5]],
  user: { score: verdict === 'tepat' ? 0.7 : verdict === 'hampir' ? 0.4 : 0, verdict },
  model: { e1: { status: 'found', score: 0.6, verdict: 'tepat' }, v2: { status: 'not_found', score: 0, verdict: 'meleset' } },
  vs_model: null,
})

const noGtItem = (index: number): PracticeItemResult => ({
  index, skipped: false, has_gt: false, gt_boxes: null, user: null, model: null,
  vs_model: { e1: { model_found: true, score: 0.8, agreement: 'tinggi' }, v2: null },
})

describe('checkItems', () => {
  it('sends attempted sentences with both model decisions, normalized', () => {
    const v2 = { v: 0.4, found: false, presence_score: 0.1, boxes: [] }
    const items = checkItems(
      ['A.', 'B.', 'C.'],
      { 0: { boxes: [[0.1, 0.1, 0.2, 0.2]], skipped: false }, 1: { boxes: [], skipped: true } },
      [result(true, v2), result(false), result(true)],
      { width: 800, height: 1000 },
    )
    expect(items).toEqual([
      { index: 0, text: 'A.', user_boxes: [[0.1, 0.1, 0.2, 0.2]], skipped: false,
        model: { e1: { found: true, boxes: [[0.1, 0.1, 0.5, 0.5]] }, v2: { found: false, boxes: [] } } },
      { index: 1, text: 'B.', user_boxes: [], skipped: true, model: { e1: { found: false, boxes: [] }, v2: null } },
    ]) // C. was not attempted
  })

  it('normalizes pixel boxes by the image size', () => {
    expect(normalizeBoxes([box(80, 100, 400, 500)], 800, 1000)).toEqual([[0.1, 0.1, 0.5, 0.5]] satisfies NormBox[])
  })
})

describe('summary', () => {
  it('counts tepat/hampir/meleset only for sentences with an answer key', () => {
    const s = practiceSummary([gtItem('tepat', 0), gtItem('tepat', 1), gtItem('hampir', 2), gtItem('meleset', 3), noGtItem(4)])
    expect(s).toEqual({ tried: 4, tepat: 2, hampir: 1, meleset: 1, compared: 1 })
    expect(summaryText(s)).toBe('Dicoba 4 kalimat · tepat 2 · hampir 1 · meleset 1 · 1 dibandingkan dengan model')
    expect(summaryText(practiceSummary([gtItem('tepat')]))).toBe('Dicoba 1 kalimat · tepat 1 · hampir 0 · meleset 0')
  })
})

describe('texts', () => {
  it('follows the verifier checkbox for the model decision', () => {
    const it = gtItem('tepat')
    expect(modelResultText(shownScore(it.model!, false))).toBe('Model: tepat (IoU 0,60)')
    expect(modelResultText(shownScore(it.model!, true))).toBe('Model tidak menemukan')
    expect(modelMissed(it, false)).toBe(false)
    expect(modelMissed(it, true)).toBe(true) // user tepat, verified model found nothing
    expect(modelMissed(gtItem('meleset'), true)).toBe(false)
  })

  it('describes the comparison with the model without an answer key', () => {
    expect(vsModelText({ model_found: true, score: 0.42, agreement: 'sedang' }, false)).toBe('Kesesuaian dengan model: sedang (IoU 0,42)')
    expect(vsModelText({ model_found: false, score: null, agreement: null }, false)).toMatch(/tidak ada kotak untuk dibandingkan/)
    expect(vsModelText({ model_found: false, score: null, agreement: null }, true)).toBe("Anda menandai 'Tidak ada', model juga tidak menemukan.")
    expect(vsModelText({ model_found: true, score: null, agreement: null }, true)).toBe("Anda menandai 'Tidak ada', model menemukan sesuatu.")
  })

  it('names the drawing status', () => {
    expect(drawingStatusText(undefined)).toBe('Belum digambar')
    expect(drawingStatusText({ boxes: [[0, 0, 0.1, 0.1]], skipped: false })).toBe('Sudah digambar · 1 kotak')
    expect(drawingStatusText({ boxes: [], skipped: true })).toBe('Tidak ada (lewati)')
  })
})
