import { type ReactNode, useId } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { CardState } from '@/hooks/useAnalysis'
import type { SentenceResult } from '@/lib/api'
import { boxColorVar } from '@/lib/boxes'
import { formatScore } from '@/lib/format'
import { resultScore, type ResultScore } from '@/lib/scores'
import { sideNote } from '@/lib/side'
import { cn } from '@/lib/utils'
import { type VerifierNote, verifierNoteText } from '@/lib/verifier'

interface SentenceCardProps {
  index: number
  sentence: string
  result: SentenceResult | undefined
  state: CardState
  active: boolean
  onSelect: () => void
  /** Verification on: v and whether the verifier rejected the sentence. */
  verifier?: VerifierNote | null
}

const SCORE_HELP =
  'Skor box menilai seberapa tepat kotak menunjuk lokasi temuan, sedangkan skor keberadaan menilai seberapa yakin model bahwa temuan itu ada di gambar.'

function scoredStatus(result: SentenceResult): ResultScore & { prefix: string } {
  const areas = result.found && result.boxes.length > 1 ? ` · ${result.boxes.length} area` : ''
  return { prefix: result.found ? `Ditemukan${areas}` : 'Tidak ditemukan', ...resultScore(result) }
}

export function SentenceCard({ index, sentence, result, state, active, onSelect, verifier }: SentenceCardProps) {
  const done = state === 'done' && result !== undefined
  const found = done && result.found
  const number = index + 1
  const helpId = useId()
  const side = done ? sideNote(result.side_check) : null

  let status: ReactNode
  if (state === 'pending') status = 'Menunggu hasil…'
  else if (!done) status = 'Belum dianalisis'
  else {
    const { prefix, kind, value } = scoredStatus(result)
    status = (
      <>
        {prefix} ·{' '}
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="cursor-help underline decoration-dotted underline-offset-2">skor</span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64 text-balance">{SCORE_HELP}</TooltipContent>
        </Tooltip>{' '}
        {kind} {formatScore(value)}
      </>
    )
  }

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
        {status}
      </span>
      {done && verifier && (
        <span data-testid="verifier-note" className="text-xs text-text-muted">
          {verifierNoteText(verifier)}
        </span>
      )}
      {side && (
        <span data-testid="side-note" className="text-xs text-text-muted">
          {side}
        </span>
      )}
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
      // The tooltip only opens on hover, so screen readers get the explanation here.
      aria-describedby={helpId}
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
      <span id={helpId} hidden>
        {SCORE_HELP}
      </span>
    </button>
  )
}
