/**
 * Layout definitions for the evaluation tables, filled from `ModelInfo.metrics`
 * (nested object, see `MetricsSchema` in api.ts). While model info is loading the full layout
 * shows placeholders; once it has arrived, rows/columns/cards whose values are all null are hidden.
 */
import type { MethodMetrics, MetricValue, Metrics, SplitCounts } from '@/lib/api'

export interface TableColumn<K extends string = string> {
  key: K
  label: string
}

export interface TableRow<K extends string = string> {
  key: K
  label: string
  /** Highlights the row (our model). */
  emphasis?: boolean
}

export const MODEL_ROWS: TableRow<keyof Metrics['main']>[] = [
  { key: 'zero_shot', label: 'Grounding DINO zero-shot' },
  { key: 'medrpg', label: 'MedRPG (baseline)' },
  { key: 'ours', label: 'Radiology Report Grounder', emphasis: true },
]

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

/** Shown under the evaluation table when the running app uses E1 side gating. */
export const SIDE_GATING_NOTE =
  'Skor Radiology Report Grounder sudah termasuk verifikasi sisi (E1): setelah model, kotak yang berada di sisi gambar berlawanan dengan kata kiri/kanan di kalimat diturunkan skornya (α 0,3). Bobot model tidak diubah.'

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
