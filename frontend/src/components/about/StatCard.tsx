import { formatMetric, type StatRow } from '@/lib/metrics'

interface StatCardProps {
  title: string
  description: string
  rows: StatRow[]
}

/** Card with a short list of label/value pairs (values fall back to "[nilai]"). */
export function StatCard({ title, description, rows }: StatCardProps) {
  return (
    <div className="rounded-xl border border-border p-[22px]">
      <h3 className="mb-1 text-lg font-semibold text-text">{title}</h3>
      <p className="mb-3.5 text-sm leading-normal text-text-muted">{description}</p>
      <dl className="flex flex-col gap-2.5 text-[15px]">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex justify-between gap-3 border-b border-divider pb-2 last:border-b-0 last:pb-0"
          >
            <dt className="text-text">{row.label}</dt>
            <dd className="text-text-muted tabular-nums">{formatMetric(row.value, '[nilai]', 'score')}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
