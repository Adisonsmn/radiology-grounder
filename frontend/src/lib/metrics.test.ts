import { describe, expect, it } from 'vitest'
import { type ModelInfo, ModelInfoSchema } from '@/lib/api'
import { findingRows, formatMetric, locationRows } from '@/lib/metrics'

const nullMethod = { ap50: null, ap50_95: null, acc1: null, miou: null, abstain_acc: null, auroc: null }
const nullSplit = { studies: null, sentences: null, boxes: null }

// Same shape as GET /api/model-info from MockEngine.
const mockInfo: ModelInfo = {
  version: 'v1',
  backbone: 'swin-t',
  updated: '2026-12-01',
  metrics: {
    main: { ours: nullMethod, zero_shot: nullMethod, medrpg: nullMethod },
    dataset: { train: nullSplit, val: nullSplit, test: nullSplit },
    per_finding_ap50: {},
    location: {
      original_acc1: null,
      swapped_moved: null,
      zero_shot_swapped_moved: null,
      neg_side_nacc: null,
      neg_side_auroc: null,
    },
  },
}

describe('ModelInfoSchema', () => {
  it('accepts the all-null mock metrics', () => {
    expect(ModelInfoSchema.parse(mockInfo)).toEqual(mockInfo)
  })

  it('accepts ints and floats', () => {
    const info = structuredClone(mockInfo)
    info.metrics.main.ours = { ...nullMethod, ap50: 0.412 }
    info.metrics.dataset.train = { ...nullSplit, studies: 3201 }
    expect(ModelInfoSchema.safeParse(info).success).toBe(true)
  })

  it('rejects the old flat metrics format', () => {
    expect(ModelInfoSchema.safeParse({ ...mockInfo, metrics: { 'ours/ap50': 0.4 } }).success).toBe(false)
  })
})

describe('formatMetric', () => {
  it('shows a placeholder for null or missing values', () => {
    expect(formatMetric(null)).toBe('[nilai]')
    expect(formatMetric(undefined, '[jumlah]')).toBe('[jumlah]')
  })

  it('formats numbers with Indonesian separators', () => {
    expect(formatMetric(0.4125)).toBe('0,413')
    expect(formatMetric(12500)).toBe('12.500')
  })
})

describe('findingRows', () => {
  it('shows four placeholder rows when no findings exist', () => {
    const rows = findingRows({})
    expect(rows).toHaveLength(4)
    expect(rows.every((r) => r.value === null && r.label.startsWith('[temuan'))).toBe(true)
  })

  it('keeps the top four by AP50 with unmeasured findings last', () => {
    const rows = findingRows({ Nodul: 0.2, 'Efusi pleura': 0.6, Atelektasis: null, Kardiomegali: 0.5, Fraktur: 0.1 })
    expect(rows.map((r) => r.label)).toEqual(['Efusi pleura', 'Kardiomegali', 'Nodul', 'Fraktur'])
  })
})

describe('locationRows', () => {
  it('maps the location test values', () => {
    const rows = locationRows({
      original_acc1: 0.5,
      swapped_moved: null,
      zero_shot_swapped_moved: 0.1,
      neg_side_nacc: 0.31,
      neg_side_auroc: 0.67,
    })
    expect(rows.map((r) => r.value)).toEqual([0.5, null, 0.1])
  })
})
