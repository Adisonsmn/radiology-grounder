/**
 * Layout definitions for the evaluation tables, filled from `ModelInfo.metrics`
 * (nested object, see `MetricsSchema` in api.ts). While model info is loading the full layout
 * shows placeholders; once it has arrived, rows/columns/cards whose values are all null are hidden.
 */
import type { MethodMetrics, MetricValue, Metrics, SplitCounts, Thresholds, VerifierEffect } from '@/lib/api'

export interface TableColumn<K extends string = string> {
  key: K
  label: string
}

export interface TableRow<K extends string = string> {
  key: K
  label: string
  /** Highlights the row (our model). */
  emphasis?: boolean
  /** Overrides the table's number format for this row (e.g. a count in a table of scores). */
  kind?: 'score' | 'count'
}

/** A null value in a table that has loaded (its row and column have other values). */
export const NOT_MEASURED = 'belum diukur'

export const MODEL_ROWS: TableRow<keyof Metrics['main']>[] = [
  { key: 'zero_shot', label: 'Grounding DINO zero-shot' },
  { key: 'medrpg', label: 'MedRPG (baseline)' },
  { key: 'ours', label: 'Radiology Report Grounder', emphasis: true },
]

/** With the verifier: V2 is the main row (what /analyze shows by default), E1 the comparison. */
const MODEL_ROWS_WITH_VERIFIER: TableRow<keyof Metrics['main']>[] = [
  { key: 'zero_shot', label: 'Grounding DINO zero-shot' },
  { key: 'medrpg', label: 'MedRPG (baseline)' },
  { key: 'ours', label: 'Radiology Report Grounder, tanpa verifier (E1)' },
  { key: 'ours_verifier', label: 'Radiology Report Grounder + verifier BioViL', emphasis: true },
]

const hasValue = (values: object | undefined) => !!values && Object.values(values).some((v) => v != null)

/**
 * The version whose test numbers the pipeline diagram shows: V2 (E1 + verifier) when measured and while
 * loading, otherwise the running model (E1). Same rule as the emphasized row of `modelRows`.
 */
export function finalMetrics(main: Metrics['main'] | undefined): { label: string; values: MethodMetrics | undefined } {
  if (!main || hasValue(main.ours_verifier)) return { label: 'Versi final (E1 + verifier)', values: main?.ours_verifier }
  return { label: 'Versi yang berjalan', values: main.ours }
}

/** Rows of the evaluation tables: with V2 numbers (and while loading) V2 leads, otherwise E1 alone. */
export function modelRows(main: Metrics['main'] | undefined): TableRow<keyof Metrics['main']>[] {
  return !main || hasValue(main.ours_verifier) ? MODEL_ROWS_WITH_VERIFIER : MODEL_ROWS
}

const METRIC_LABELS: Record<keyof MethodMetrics, string> = {
  ap50: 'AP50',
  ap50_95: 'AP50:95',
  acc1: 'Acc@1',
  miou: 'mIoU',
  abstain_acc: 'Akurasi abstain',
  auroc: 'AUROC',
}

const columns = (keys: (keyof MethodMetrics)[]): TableColumn<keyof MethodMetrics>[] =>
  keys.map((key) => ({ key, label: METRIC_LABELS[key] }))

/** Summary table on the home page. */
export const HOME_METRIC_COLUMNS = columns(['ap50', 'acc1', 'abstain_acc'])
/** Full table on the about page. */
export const FULL_METRIC_COLUMNS = columns(['ap50', 'ap50_95', 'acc1', 'miou', 'abstain_acc', 'auroc'])
/** Phase 5 of the pipeline diagram on the about page. */
export const PIPELINE_METRIC_COLUMNS = columns(['ap50', 'acc1', 'auroc', 'abstain_acc'])

export const DATASET_ROWS: TableRow<keyof Metrics['dataset']>[] = [
  { key: 'train', label: 'Train' },
  { key: 'val', label: 'Validasi' },
  { key: 'test', label: 'Test' },
]

export const DATASET_COLUMNS: TableColumn<keyof SplitCounts>[] = [
  { key: 'studies', label: 'Studi' },
  { key: 'sentences', label: 'Kalimat' },
  { key: 'boxes', label: 'Kotak' },
]

/**
 * Rows and columns that have at least one value. `values` undefined (still loading) keeps the
 * full layout. An empty result means the table has nothing to show.
 */
export function visibleTable<R extends string, C extends string>(
  rows: TableRow<R>[],
  columns: TableColumn<C>[],
  values: Record<R, Record<C, MetricValue>> | undefined,
): { rows: TableRow<R>[]; columns: TableColumn<C>[] } {
  if (!values) return { rows, columns }
  const has = (row: TableRow<R>, col: TableColumn<C>) => values[row.key]?.[col.key] != null
  const visibleColumns = columns.filter((col) => rows.some((row) => has(row, col)))
  const visibleRows = rows.filter((row) => visibleColumns.some((col) => has(row, col)))
  return { rows: visibleRows, columns: visibleColumns }
}

/**
 * E1 -> V2 comparison: one row per measure, one column per decision. The first row names its total
 * (`metrics.verifier.negatives`) once it is known.
 */
export function verifierRows(verifier: Metrics['verifier'] | undefined): TableRow<keyof VerifierEffect>[] {
  const total = verifier?.negatives != null ? ` (dari ${formatMetric(verifier.negatives)})` : ''
  return [
    { key: 'hallucinations', label: `Kalimat negatif (semua jenis) tetap ditemukan${total}`, kind: 'count' },
    { key: 'other_patient_found', label: 'Kalimat pasien lain tetap ditemukan (jumlah)', kind: 'count' },
    { key: 'other_patient_reject', label: 'Kalimat pasien lain ditolak' },
    { key: 'wrong_side_reject', label: 'Sisi tertukar ditolak' },
    { key: 'auroc', label: 'AUROC' },
    { key: 'auroc_other_patient', label: 'AUROC kalimat pasien lain' },
    { key: 'f1', label: 'F1' },
    { key: 'positives_detected', label: 'Positif terdeteksi' },
  ]
}

export const VERIFIER_COLUMNS: TableColumn<'e1' | 'v2'>[] = [
  { key: 'e1', label: 'Tanpa verifier (E1)' },
  { key: 'v2', label: 'Dengan verifier BioViL' },
]

/** `metrics.verifier` turned into row -> column values for `MetricsTable`. */
export function verifierTable(
  verifier: Metrics['verifier'] | undefined,
): Record<keyof VerifierEffect, Record<'e1' | 'v2', MetricValue>> | undefined {
  if (!verifier) return undefined
  const keys = verifierRows(verifier).map((row) => row.key)
  return Object.fromEntries(keys.map((k) => [k, { e1: verifier.e1[k], v2: verifier.v2[k] }])) as Record<
    keyof VerifierEffect,
    Record<'e1' | 'v2', MetricValue>
  >
}

/** The comparison is shown while loading and when at least one number was measured. */
export function hasVerifierComparison(verifier: Metrics['verifier'] | undefined): boolean {
  return !verifier || hasValue(verifier.e1) || hasValue(verifier.v2)
}

/** Verifier limitation with the positives it costs (placeholders until the numbers exist). */
export function verifierLimitation(verifier: Metrics['verifier'] | undefined): string {
  const before = formatMetric(verifier?.e1.positives_detected, '[nilai]', 'score')
  const after = formatMetric(verifier?.v2.positives_detected, '[nilai]', 'score')
  return (
    'Verifier BioViL menilai kecocokan kalimat dengan gambar secara global, sehingga lemah untuk temuan kecil ' +
    `(nodul, granuloma) dan kadang menolak temuan yang benar: positif terdeteksi turun dari ${before} ke ${after}.`
  )
}

/**
 * The running thresholds (from /api/model-info, never hard-coded): E1, and V2's own when the verifier
 * loaded. Placeholders while loading.
 */
export function thresholdSummary(t: Thresholds | undefined): string {
  const f = (v: number | null | undefined) => formatMetric(v, '[nilai]', 'score')
  const e1 = `τp ${f(t?.tau_p)} dan τb ${f(t?.tau_b)}`
  if (t && !t.verifier) return `Ambang yang berjalan: τp ${f(t.tau_p)} dan τb ${f(t.tau_b)}.`
  return (
    `Ambang yang berjalan: tanpa verifier ${e1}; dengan verifier τp ${f(t?.verifier?.tau_p)} dan ` +
    `τb ${f(t?.verifier?.tau_b)} (skor keberadaan dikalikan v^β).`
  )
}

export interface StatRow {
  label: string
  value: MetricValue | undefined
}

const FINDING_SLOTS = 4

/** Top measured findings by AP50; placeholder rows while loading, none when nothing is measured. */
export function findingRows(perFinding: Metrics['per_finding_ap50'] | undefined): StatRow[] {
  if (!perFinding) {
    return Array.from({ length: FINDING_SLOTS }, (_, i) => ({ label: `[temuan ${i + 1}]`, value: null }))
  }
  return Object.entries(perFinding)
    .filter(([, value]) => value != null)
    .sort(([, a], [, b]) => (b ?? 0) - (a ?? 0))
    .slice(0, FINDING_SLOTS)
    .map(([label, value]) => ({ label, value }))
}

const LOCATION_TESTS: { key: keyof Metrics['location']; label: string }[] = [
  { key: 'original_acc1', label: 'Kalimat asli · Acc@1' },
  { key: 'swapped_moved', label: 'Lokasi ditukar · box ikut pindah' },
  { key: 'zero_shot_swapped_moved', label: 'Zero-shot · box ikut pindah' },
]

/** Location-swap results; placeholders while loading, only measured tests afterwards. */
export function locationRows(location: Metrics['location'] | undefined): StatRow[] {
  const rows = LOCATION_TESTS.map(({ key, label }) => ({ label, value: location?.[key] }))
  return location ? rows.filter((row) => row.value != null) : rows
}

/** Left/right limitation with the wrong-side negative scores (placeholders until they exist). */
export function sideLimitation(location: Metrics['location'] | undefined, sideGating: boolean): string {
  const nacc = formatMetric(location?.neg_side_nacc, '[nilai]', 'score')
  const auroc = formatMetric(location?.neg_side_auroc, '[nilai]', 'score')
  if (!sideGating) {
    return (
      `Model lemah membedakan sisi kiri dan kanan (N-Acc neg_side ${nacc}; AUROC neg_side ${auroc}), ` +
      'sehingga kalimat dengan sisi yang salah sering tetap mendapat box.'
    )
  }
  return (
    'Model sendiri mengabaikan kata kiri/kanan. Aplikasi memeriksa sisi dengan aturan posisi kotak ' +
    `(N-Acc neg_side ${nacc}; AUROC neg_side ${auroc}), yang mengandaikan foto PA/AP standar dengan pasien ` +
    'di tengah gambar. Kalimat bilateral atau tanpa sisi tidak diperiksa.'
  )
}

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
/** Scores always with 3 decimals, so 1 reads "1,000" and 0.44 reads "0,440". */
const scoreFormat = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 })

/** `kind` "score" for 0..1 metrics (fixed 3 decimals), "count" for numbers of studies/boxes. */
export function formatMetric(
  value: MetricValue | undefined,
  placeholder = '[nilai]',
  kind: 'score' | 'count' = 'count',
): string {
  if (value == null) return placeholder
  return (kind === 'score' ? scoreFormat : numberFormat).format(value)
}
