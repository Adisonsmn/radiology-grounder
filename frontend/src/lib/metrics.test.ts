import { describe, expect, it } from 'vitest'
import { type MethodMetrics, type Metrics, type ModelInfo, ModelInfoSchema } from '@/lib/api'
import {
  DATASET_COLUMNS,
  DATASET_ROWS,
  findingRows,
  formatMetric,
  FULL_METRIC_COLUMNS,
  locationRows,
  MODEL_ROWS,
  SIDE_GATING_NOTE,
  sideLimitation,
  visibleTable,
} from '@/lib/metrics'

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
    zero_shot_note: null,
    dataset_total_boxes: null,
    source: null,
  },
  thresholds: { tau_p: null, tau_b: null, side_gating: false, verifier: null },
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

  it('accepts the extra metrics from the model engine', () => {
    const info = structuredClone(mockInfo)
    info.metrics.zero_shot_note = 'Zero-shot menolak semua query.'
    info.metrics.dataset_total_boxes = 7733
    info.metrics.source = 'Test set PadChest-GR'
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

  it('shows scores with three decimals', () => {
    expect(formatMetric(1, '[nilai]', 'score')).toBe('1,000')
    expect(formatMetric(0, '[nilai]', 'score')).toBe('0,000')
    expect(formatMetric(0.44, '[nilai]', 'score')).toBe('0,440')
    expect(formatMetric(0.46740866, '[nilai]', 'score')).toBe('0,467')
  })
})

describe('visibleTable', () => {
  const main = (ours: Partial<MethodMetrics>, zeroShot: Partial<MethodMetrics> = {}) => ({
    ours: { ...nullMethod, ...ours },
    zero_shot: { ...nullMethod, ...zeroShot },
    medrpg: nullMethod,
  })

  it('keeps the full layout while loading', () => {
    const { rows, columns } = visibleTable(MODEL_ROWS, FULL_METRIC_COLUMNS, undefined)
    expect(rows).toHaveLength(3)
    expect(columns).toHaveLength(6)
  })

  it('hides rows and columns that are all null (MedRPG, unmeasured metrics)', () => {
    const { rows, columns } = visibleTable(MODEL_ROWS, FULL_METRIC_COLUMNS, main({ ap50: 0.467, auroc: 0.81 }, { ap50: 0.006 }))
    expect(rows.map((r) => r.key)).toEqual(['zero_shot', 'ours'])
    expect(columns.map((c) => c.key)).toEqual(['ap50', 'auroc'])
  })

  it('hides the box column of the dataset table', () => {
    const split = (studies: number) => ({ studies, sentences: 10, boxes: null })
    const { columns } = visibleTable(DATASET_ROWS, DATASET_COLUMNS, { train: split(1), val: split(2), test: split(3) })
    expect(columns.map((c) => c.key)).toEqual(['studies', 'sentences'])
  })

  it('returns nothing when every value is null', () => {
    expect(visibleTable(MODEL_ROWS, FULL_METRIC_COLUMNS, mockInfo.metrics.main).rows).toEqual([])
  })
})

describe('findingRows', () => {
  it('shows four placeholder rows while loading', () => {
    const rows = findingRows(undefined)
    expect(rows).toHaveLength(4)
    expect(rows.every((r) => r.value === null && r.label.startsWith('[temuan'))).toBe(true)
  })

  it('has no rows when nothing is measured', () => {
    expect(findingRows({})).toEqual([])
    expect(findingRows({ Nodul: null })).toEqual([])
  })

  it('keeps the top four measured findings by AP50', () => {
    const rows = findingRows({ Nodul: 0.2, 'Efusi pleura': 0.6, Atelektasis: null, Kardiomegali: 0.5, Fraktur: 0.1, Massa: 0.05 })
    expect(rows.map((r) => r.label)).toEqual(['Efusi pleura', 'Kardiomegali', 'Nodul', 'Fraktur'])
  })
})

describe('locationRows', () => {
  it('shows placeholders while loading', () => {
    expect(locationRows(undefined).map((r) => r.value)).toEqual([undefined, undefined, undefined])
  })

  it('keeps only measured location tests', () => {
    const rows = locationRows({
      original_acc1: 0.5,
      swapped_moved: null,
      zero_shot_swapped_moved: 0.1,
      neg_side_nacc: 0.31,
      neg_side_auroc: 0.67,
    })
    expect(rows.map((r) => r.value)).toEqual([0.5, 0.1])
    expect(locationRows(mockInfo.metrics.location)).toEqual([])
  })
})

describe('sideLimitation', () => {
  const location = (nacc: number | null, auroc: number | null) =>
    ({ neg_side_nacc: nacc, neg_side_auroc: auroc }) as Metrics['location']

  it('describes the model weakness without side gating', () => {
    expect(sideLimitation(location(0.3143939, 0.6733260), false)).toBe(
      'Model lemah membedakan sisi kiri dan kanan (N-Acc neg_side 0,314; AUROC neg_side 0,673), ' +
        'sehingga kalimat dengan sisi yang salah sering tetap mendapat box.',
    )
  })

  it('explains the rule-based side check when E1 gating is on', () => {
    const text = sideLimitation(location(0.818, 0.904), true)
    expect(text).toContain('Model sendiri mengabaikan kata kiri/kanan.')
    expect(text).toContain('(N-Acc neg_side 0,818; AUROC neg_side 0,904)')
    expect(text).toContain('Kalimat bilateral atau tanpa sisi tidak diperiksa.')
  })

  it('shows placeholders while the numbers are missing', () => {
    expect(sideLimitation(undefined, false)).toContain('N-Acc neg_side [nilai]; AUROC neg_side [nilai]')
  })

  it('has a note for the evaluation table', () => {
    expect(SIDE_GATING_NOTE).toMatch(/^Skor Radiology Report Grounder sudah termasuk verifikasi sisi \(E1\)/)
  })
})
