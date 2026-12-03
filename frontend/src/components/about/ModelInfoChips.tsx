import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { modelInfoQuery } from '@/lib/queries'

const ERROR_VALUE = '[–]'

/** Formats an ISO date ("2026-12-01") as "1 Desember 2026"; falls back to the raw string. */
function formatDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return iso
  const [, y, m, d] = match
  // Construct in local time so the day does not shift with the timezone.
  const date = new Date(Number(y), Number(m) - 1, Number(d))
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(date)
}

function Chip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-muted px-3 py-1.5">
      {label} {children}
    </li>
  )
}

function ValueSkeleton({ width }: { width: string }) {
  return <span aria-hidden="true" className={`inline-block h-3 animate-pulse rounded bg-border ${width}`} />
}

/** Version / backbone / date chips sourced from GET /api/model-info. */
export function ModelInfoChips() {
  const info = useQuery(modelInfoQuery)

  const value = (pick: (d: NonNullable<typeof info.data>) => string, skeletonWidth: string) => {
    if (info.isPending) return <ValueSkeleton width={skeletonWidth} />
    if (info.isError) return ERROR_VALUE
    return pick(info.data)
  }

  return (
    <ul
      aria-label="Info model"
      aria-busy={info.isPending}
      className="mt-[22px] flex flex-wrap justify-center gap-2 text-[13px] text-text"
    >
      {info.isPending && <li className="sr-only">Memuat info model…</li>}
      <Chip label="Versi">{value((d) => d.version, 'w-6')}</Chip>
      <Chip label="Backbone">{value((d) => d.backbone, 'w-12')}</Chip>
      <Chip label="Diperbarui">{value((d) => formatDate(d.updated), 'w-24')}</Chip>
    </ul>
  )
}
