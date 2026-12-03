/**
 * Layout definitions for the evaluation tables, filled from `ModelInfo.metrics`
 * (nested object, see `MetricsSchema` in api.ts). A null or missing value renders as a
 * placeholder, so the layout stays the same before and after real numbers exist.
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

export interface StatRow {
  label: string
  value: MetricValue | undefined
}

const FINDING_SLOTS = 4

/** Top findings by AP50 (unmeasured ones last); placeholder rows while the dict is empty. */
export function findingRows(perFinding: Metrics['per_finding_ap50'] | undefined): StatRow[] {
  const found = Object.entries(perFinding ?? {})
    .sort(([, a], [, b]) => (b ?? -Infinity) - (a ?? -Infinity))
    .slice(0, FINDING_SLOTS)
    .map(([label, value]) => ({ label, value }))
  if (found.length > 0) return found
  return Array.from({ length: FINDING_SLOTS }, (_, i) => ({ label: `[temuan ${i + 1}]`, value: null }))
}

const LOCATION_TESTS: { key: keyof Metrics['location']; label: string }[] = [
  { key: 'original_acc1', label: 'Kalimat asli · Acc@1' },
  { key: 'swapped_moved', label: 'Lokasi ditukar · box ikut pindah' },
  { key: 'zero_shot_swapped_moved', label: 'Zero-shot · box ikut pindah' },
]

export function locationRows(location: Metrics['location'] | undefined): StatRow[] {
  return LOCATION_TESTS.map(({ key, label }) => ({ label, value: location?.[key] }))
}

const numberFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

export function formatMetric(value: MetricValue | undefined, placeholder = '[nilai]'): string {
  return value == null ? placeholder : numberFormat.format(value)
}
