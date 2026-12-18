import type { MetricValue } from '@/lib/api'
import { formatMetric, NOT_MEASURED, type TableColumn, type TableRow, visibleTable } from '@/lib/metrics'
import { cn } from '@/lib/utils'

interface MetricsTableProps<R extends string, C extends string> {
  /** Accessible name of the table (visually hidden). */
  caption: string
  /** Header of the first column, e.g. "Model" or "Split". */
  rowHeader: string
  rows: TableRow<R>[]
  columns: TableColumn<C>[]
  /**
   * Row -> column -> value, e.g. `metrics.main` or `metrics.dataset`. Undefined (loading) shows the
   * full layout with `placeholder`; once loaded, rows and columns without any value are hidden.
   */
  values?: Record<R, Record<C, MetricValue>>
  placeholder?: string
  /** "score": 0..1 metrics with 3 decimals; "count": integers such as studies or sentences. */
  kind?: 'score' | 'count'
  /** Minimum table width before the wrapper scrolls horizontally, e.g. "min-w-[520px]". */
  minWidthClass?: string
}

export function MetricsTable<R extends string, C extends string>({
  caption,
  rowHeader,
  rows: allRows,
  columns: allColumns,
  values,
  placeholder = '[nilai]',
  kind = 'score',
  minWidthClass = 'min-w-[520px]',
}: MetricsTableProps<R, C>) {
  const { rows, columns } = visibleTable(allRows, allColumns, values)

  if (rows.length === 0) {
    // Never render an empty table.
    return <p className="rounded-xl border border-border px-4 py-3 text-[15px] text-text-muted">Angka belum tersedia.</p>
  }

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
                  {/* Loading: placeholder; loaded but this cell null: "belum diukur". */}
                  {formatMetric(values?.[row.key]?.[col.key], values ? NOT_MEASURED : placeholder, row.kind ?? kind)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
