import type { Practice } from '@/hooks/usePractice'
import type { PracticeItemResult } from '@/lib/api'
import { boxColorVar } from '@/lib/boxes'
import {
  drawingStatus,
  drawingStatusText,
  formatIou,
  MAX_USER_BOXES,
  MODEL_MISSED_NOTE,
  modelMissed,
  modelResultText,
  NOT_ANSWER_KEY,
  shownScore,
  vsModelText,
} from '@/lib/practice'
import { cn } from '@/lib/utils'

const smallButton =
  'inline-flex min-h-8 items-center rounded-md border border-control-border bg-background px-2.5 text-xs text-text transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-accent aria-pressed:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

interface Props {
  index: number
  sentence: string
  practice: Practice
  verify: boolean
}

function Chip({ index }: { index: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-6 flex-none items-center justify-center rounded-md text-xs font-bold text-box-label-ink"
      style={{ background: boxColorVar(index) }}
    >
      {index + 1}
    </span>
  )
}

/** Result lines of a checked sentence. */
function ResultLines({ item, verify }: { item: PracticeItemResult; verify: boolean }) {
  if (item.has_gt && item.user && item.model) {
    const model = shownScore(item.model, verify)
    return (
      <>
        <span data-testid="practice-user-result" className="text-[13px] text-text">
          {item.skipped ? (
            <>
              Jawaban Anda: <strong>meleset</strong>. Anda menandai &lsquo;Tidak ada&rsquo;, padahal radiolog menandai area ini.
            </>
          ) : (
            <>
              Jawaban Anda: <strong>{item.user.verdict}</strong> (IoU {formatIou(item.user.score)} dengan kotak radiolog)
            </>
          )}
        </span>
        <span data-testid="practice-model-result" className="text-[13px] text-text-secondary">
          {modelResultText(model)}
        </span>
        {modelMissed(item, verify) && (
          <span role="note" className="rounded-md border border-warning-border bg-warning-bg px-2.5 py-1.5 text-xs text-warning-text">
            {MODEL_MISSED_NOTE}
          </span>
        )}
      </>
    )
  }
  if (!item.vs_model) return null
  return (
    <>
      <span data-testid="practice-vs-model" className="text-[13px] text-text">
        {vsModelText(shownScore(item.vs_model, verify), item.skipped)}
      </span>
      <span className="text-xs font-semibold text-warning-text">{NOT_ANSWER_KEY}</span>
    </>
  )
}

/** A report sentence in "Coba sendiri": its drawing status before "Periksa", its result after. */
export function PracticeSentenceCard({ index, sentence, practice: p, verify }: Props) {
  const d = p.drawings[index]
  const isActive = p.activeIndex === index
  const item = p.result?.items.find((it) => it.index === index)
  const status = drawingStatus(d)

  return (
    <div
      data-testid="practice-card"
      className={cn(
        'flex flex-col gap-2 rounded-[10px] border bg-background p-3.5',
        isActive ? 'border-accent ring-1 ring-accent' : 'border-border',
      )}
    >
      <button
        type="button"
        aria-pressed={isActive}
        onClick={() => p.selectSentence(index)}
        className="flex w-full items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Chip index={index} />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="sr-only">Kalimat {index + 1}: </span>
          <span className="text-[15px] leading-normal break-words text-text">{sentence}</span>
          {!p.result && (
            <span data-testid="practice-status" className={cn('text-[13px]', status === 'belum' ? 'text-text-muted' : 'text-accent-dark')}>
              {drawingStatusText(d)}
              {isActive && status !== 'lewati' && ' · seret di gambar untuk menggambar'}
            </span>
          )}
        </span>
      </button>

      {p.result ? (
        <div className="flex flex-col gap-1.5 pl-9">
          {item ? <ResultLines item={item} verify={verify} /> : <span className="text-[13px] text-text-muted">Tidak dicoba.</span>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pl-9">
          <button type="button" aria-pressed={status === 'lewati'} onClick={() => p.toggleSkip(index)} className={smallButton}>
            Tidak ada (lewati)
          </button>
          {isActive && status === 'digambar' && (
            <>
              <button type="button" disabled={p.selectedBox === null} onClick={p.deleteSelected} className={smallButton}>
                Hapus kotak terpilih
              </button>
              <button type="button" onClick={p.clearActive} className={smallButton}>
                Hapus semua
              </button>
            </>
          )}
          {isActive && p.limitHit && (
            <span role="status" className="text-xs text-text-muted">
              Maksimal {MAX_USER_BOXES} kotak per kalimat.
            </span>
          )}
        </div>
      )}
    </div>
  )
}
