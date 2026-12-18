import { describe, expect, it } from 'vitest'
import { type MethodMetrics, type Metrics, type ModelInfo, ModelInfoSchema } from '@/lib/api'
import {
  DATASET_COLUMNS,
  DATASET_ROWS,
  findingRows,
  formatMetric,
  FULL_METRIC_COLUMNS,
  hasVerifierComparison,
  locationRows,
  MODEL_ROWS,
  modelRows,
  sideLimitation,
  thresholdSummary,
  verifierLimitation,
  verifierRows,
  verifierTable,
  visibleTable,
} from '@/lib/metrics'

const nullMethod = { ap50: null, ap50_95: null, acc1: null, miou: null, abstain_acc: null, auroc: null }
const nullSplit = { studies: null, sentences: null, boxes: null }
const nullEffect = {
  hallucinations: null,
  other_patient_found: null,
  other_patient_reject: null,
  wrong_side_reject: null,
  auroc: null,
  auroc_other_patient: null,
  f1: null,
  positives_detected: null,
}

// Same shape as GET /api/model-info from MockEngine.
const mockInfo: ModelInfo = {
  version: 'v1',
  backbone: 'swin-t',
  updated: '2026-12-01',
  metrics: {
    main: { ours: nullMethod, ours_verifier: nullMethod, zero_shot: nullMethod, medrpg: nullMethod },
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
    verifier: { e1: nullEffect, v2: nullEffect, negatives: null, source: null },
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
    ours_verifier: nullMethod,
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
})

// E1 -> V2 numbers (test split) as the model engine sends them with the verifier loaded.
const VERIFIER: Metrics['verifier'] = {
  e1: {
    hallucinations: 396,
    other_patient_found: 326,
    other_patient_reject: 0.473,
    wrong_side_reject: 0.818,
    auroc: 0.854,
    auroc_other_patient: 0.705,
    f1: 0.436,
    positives_detected: 0.842,
  },
  v2: {
    hallucinations: 255,
    other_patient_found: 197,
    other_patient_reject: 0.682,
    wrong_side_reject: 0.86,
    auroc: 0.893,
    auroc_other_patient: 0.808,
    f1: 0.462,
    positives_detected: 0.809,
  },
  negatives: 1502,
  source: 'Split test PadChest-GR',
}

describe('V2 verifier', () => {
  it('leads the evaluation table with V2 and keeps E1 as the comparison', () => {
    const v2 = { ...mockInfo.metrics.main, ours: { ...nullMethod, ap50: 0.477, auroc: 0.854 }, ours_verifier: { ...nullMethod, ap50: 0.477, auroc: 0.893 } }
    const rows = modelRows(v2)
    expect(rows.find((r) => r.emphasis)?.key).toBe('ours_verifier')
    expect(rows.map((r) => r.label)).toContain('Radiology Report Grounder, tanpa verifier (E1)')
    // Without V2 numbers (verifier not loaded, mock): E1 alone, as before.
    expect(modelRows(mockInfo.metrics.main)).toBe(MODEL_ROWS)
    expect(modelRows(undefined).at(-1)?.key).toBe('ours_verifier') // loading: the default layout
  })

  it('turns the comparison into one row per measure', () => {
    const table = verifierTable(VERIFIER)!
    expect(table.hallucinations).toEqual({ e1: 396, v2: 255 })
    expect(table.other_patient_found).toEqual({ e1: 326, v2: 197 })
    // The hallucination row names all negatives and their total; both count rows print as counts.
    const rows = verifierRows(VERIFIER)
    expect(rows[0].label).toBe('Kalimat negatif (semua jenis) tetap ditemukan (dari 1.502)')
    expect(rows.filter((r) => r.kind === 'count').map((r) => r.key)).toEqual(['hallucinations', 'other_patient_found'])
    expect(verifierRows(undefined)[0].label).toBe('Kalimat negatif (semua jenis) tetap ditemukan')
    expect(table.positives_detected).toEqual({ e1: 0.842, v2: 0.809 })
    expect(hasVerifierComparison(VERIFIER)).toBe(true)
    expect(hasVerifierComparison(mockInfo.metrics.verifier)).toBe(false)
    expect(hasVerifierComparison(undefined)).toBe(true) // placeholders while loading
  })

  it('names the cost of the verifier in the limitation', () => {
    expect(verifierLimitation(VERIFIER)).toContain('positif terdeteksi turun dari 0,842 ke 0,809')
    expect(verifierLimitation(undefined)).toContain('dari [nilai] ke [nilai]')
  })

  it('reads the thresholds from model info', () => {
    const t = { tau_p: 0.245, tau_b: 0.3, side_gating: true, verifier: { beta: 0.5, tau_p: 0.1776038201857547, tau_b: 0.25 } }
    expect(thresholdSummary(t)).toBe(
      'Ambang yang berjalan: tanpa verifier τp 0,245 dan τb 0,300; dengan verifier τp 0,178 dan τb 0,250 ' +
        '(skor keberadaan dikalikan v^β).',
    )
    expect(thresholdSummary({ ...t, verifier: null })).toBe('Ambang yang berjalan: τp 0,245 dan τb 0,300.')
    expect(thresholdSummary(undefined)).toContain('τp [nilai]')
  })
})
