import type { CardState } from '@/hooks/useAnalysis'
import type { SentenceResult } from '@/lib/api'
import { boxColorVar } from '@/lib/boxes'
import { formatScore } from '@/lib/format'
import { cn } from '@/lib/utils'

interface SentenceCardProps {
  index: number
  sentence: string
  result: SentenceResult | undefined
  state: CardState
  active: boolean
  onSelect: () => void
}

function statusText(state: CardState, result: SentenceResult | undefined): string {
  if (state === 'pending') return 'Menunggu hasil…'
  if (state === 'unanalyzed' || !result) return 'Belum dianalisis'
  if (!result.found) return `Tidak ditemukan di gambar · skor ${formatScore(result.presence_score)}`
  // Score of the best box; fall back to presence when the model returned no box.
  const best = result.boxes.reduce((max, b) => Math.max(max, b.score), 0)
  const areas = result.boxes.length > 1 ? ` · ${result.boxes.length} area` : ''
  return `Ditemukan${areas} · skor ${formatScore(result.boxes.length ? best : result.presence_score)}`
}

export function SentenceCard({ index, sentence, result, state, active, onSelect }: SentenceCardProps) {
  const done = state === 'done' && result !== undefined
  const found = done && result.found
  const number = index + 1

  const chip = (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-6 flex-none items-center justify-center rounded-md text-xs font-bold',
        found ? 'text-box-label-ink' : 'border-[1.5px] border-text-subtle text-text-muted',
      )}
      style={found ? { background: boxColorVar(index) } : undefined}
    >
      {done && !found ? '–' : number}
    </span>
  )

  const body = (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="sr-only">Kalimat {number}: </span>
      <span className="text-[15px] leading-normal break-words text-text">{sentence}</span>
      <span className={cn('text-[13px]', found ? 'text-accent-dark' : 'text-text-muted')}>
        {statusText(state, result)}
      </span>
    </span>
  )

  const base = 'flex w-full items-start gap-3 rounded-[10px] border bg-background p-3.5 text-left'

  if (!done) {
    return (
      <div className={cn(base, 'border-border')}>
        {chip}
        {body}
      </div>
    )
  }

  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        base,
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        // ring adds the second pixel without shifting the layout
        active ? 'border-accent ring-1 ring-accent' : 'border-border hover:border-control-border',
      )}
    >
      {chip}
      {body}
    </button>
  )
}
