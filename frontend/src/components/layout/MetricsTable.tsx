import type { MetricValue } from '@/lib/api'
import { formatMetric, type TableColumn, type TableRow } from '@/lib/metrics'
import { cn } from '@/lib/utils'

interface MetricsTableProps<R extends string, C extends string> {
  /** Accessible name of the table (visually hidden). */
  caption: string
  /** Header of the first column, e.g. "Model" or "Split". */
  rowHeader: string
  rows: TableRow<R>[]
  columns: TableColumn<C>[]
  /** Row -> column -> value, e.g. `metrics.main` or `metrics.dataset`. null/missing shows `placeholder`. */
  values?: Record<R, Record<C, MetricValue>>
  placeholder?: string
  /** Minimum table width before the wrapper scrolls horizontally, e.g. "min-w-[520px]". */
  minWidthClass?: string
}

export function MetricsTable<R extends string, C extends string>({
  caption,
  rowHeader,
  rows,
  columns,
  values,
  placeholder = '[nilai]',
  minWidthClass = 'min-w-[520px]',
}: MetricsTableProps<R, C>) {
  return (
    // Focusable region so keyboard users can scroll the table on small screens.
    <div role="region" aria-label={caption} tabIndex={0} className="overflow-x-auto rounded-xl border border-border">
      <table className={cn('w-full border-collapse text-[15px]', minWidthClass)}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-surface-muted text-left">
            <th scope="col" className="px-4 py-3 font-semibold">
              {rowHeader}
            </th>
            {columns.map((col) => (
              <th key={col.key} scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={cn('border-t border-border', row.emphasis && 'font-semibold')}>
              <th scope="row" className={cn('px-4 py-3 text-left text-text', !row.emphasis && 'font-normal')}>
                {row.label}
              </th>
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn('px-4 py-3 tabular-nums', row.emphasis ? 'text-text' : 'text-text-muted')}
                >
                  {formatMetric(values?.[row.key]?.[col.key], placeholder)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
