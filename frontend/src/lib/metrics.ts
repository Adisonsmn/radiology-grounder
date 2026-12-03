/**
 * Layout definitions for the evaluation tables, filled from `ModelInfo.metrics`
 * (a flat `Record<string, number>`). Any key that is missing renders as a placeholder,
 * so the layout stays the same before and after real numbers exist.
 *
 * Key convention:
 *   `<model>/<metric>`              e.g. "ours/ap50", "zero_shot/acc1", "medrpg/auroc"
 *   `dataset/<split>/<count>`       e.g. "dataset/train/studies"
 *   `finding_ap50/<finding label>`  e.g. "finding_ap50/Efusi pleura" (top 4 by value are shown)
 *   `location/<test>`               e.g. "location/original_acc1"
 */

export type Metrics = Record<string, number>

export interface TableColumn {
  key: string
  label: string
}

export interface TableRow {
  key: string
  label: string
  /** Highlights the row (our model). */
  emphasis?: boolean
}

export const MODEL_ROWS: TableRow[] = [
  { key: 'zero_shot', label: 'Grounding DINO zero-shot' },
  { key: 'medrpg', label: 'MedRPG (baseline)' },
  { key: 'ours', label: 'Radiology Report Grounder', emphasis: true },
]

const METRIC_LABELS = {
  ap50: 'AP50',
  ap50_95: 'AP50:95',
  acc1: 'Acc@1',
  miou: 'mIoU',
  abstain_acc: 'Akurasi abstain',
  auroc: 'AUROC',
} as const

type MetricKey = keyof typeof METRIC_LABELS

const columns = (keys: MetricKey[]): TableColumn[] => keys.map((key) => ({ key, label: METRIC_LABELS[key] }))

/** Summary table on the home page. */
export const HOME_METRIC_COLUMNS = columns(['ap50', 'acc1', 'abstain_acc'])
/** Full table on the about page. */
export const FULL_METRIC_COLUMNS = columns(['ap50', 'ap50_95', 'acc1', 'miou', 'abstain_acc', 'auroc'])

export const modelMetricKey = (row: string, column: string) => `${row}/${column}`

export const DATASET_ROWS: TableRow[] = [
  { key: 'train', label: 'Train' },
  { key: 'val', label: 'Validasi' },
  { key: 'test', label: 'Test' },
]

export const DATASET_COLUMNS: TableColumn[] = [
  { key: 'studies', label: 'Studi' },
  { key: 'sentences', label: 'Kalimat' },
  { key: 'boxes', label: 'Kotak' },
]

export const datasetKey = (row: string, column: string) => `dataset/${row}/${column}`

export interface StatRow {
  label: string
  value: number | undefined
}

const FINDING_PREFIX = 'finding_ap50/'
const FINDING_SLOTS = 4

/** Top findings by AP50; placeholder rows until the metrics exist. */
export function findingRows(metrics: Metrics | undefined): StatRow[] {
  const found = Object.entries(metrics ?? {})
    .filter(([key]) => key.startsWith(FINDING_PREFIX))
    .sort(([, a], [, b]) => b - a)
    .slice(0, FINDING_SLOTS)
    .map(([key, value]) => ({ label: key.slice(FINDING_PREFIX.length), value }))
  if (found.length > 0) return found
  return Array.from({ length: FINDING_SLOTS }, (_, i) => ({ label: `[temuan ${i + 1}]`, value: undefined }))
}

const LOCATION_TESTS = [
  { key: 'location/original_acc1', label: 'Kalimat asli · Acc@1' },
  { key: 'location/swapped_follow', label: 'Lokasi ditukar · box ikut pindah' },
  { key: 'location/zero_shot_swapped_follow', label: 'Zero-shot · box ikut pindah' },
]

export function locationRows(metrics: Metrics | undefined): StatRow[] {
  return LOCATION_TESTS.map(({ key, label }) => ({ label, value: metrics?.[key] }))
}

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

export function formatMetric(value: number | undefined, placeholder = '[nilai]'): string {
  return value === undefined ? placeholder : numberFormat.format(value)
}
