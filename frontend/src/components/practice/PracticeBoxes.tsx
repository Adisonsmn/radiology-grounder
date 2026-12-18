import type { CSSProperties } from 'react'
import type { BoxKind, NormBox } from '@/lib/practice'
import { cn } from '@/lib/utils'

/** Line style per kind: you = blue solid, radiologist = green solid, model = orange dashed. */
const KIND_CLASS: Record<BoxKind, string> = {
  user: 'border-practice-user border-solid',
  gt: 'border-practice-gt border-solid',
  model: 'border-practice-model border-dashed',
}

const KIND_LABEL: Record<BoxKind, string> = { user: 'Anda', gt: 'Radiolog', model: 'Model' }

/** Sentence-number label per kind: own color, own corner, so the three labels of a sentence never overlap. */
const KIND_LABEL_CLASS: Record<BoxKind, string> = {
  user: 'bg-practice-user -top-5 -left-0.5',
  gt: 'bg-practice-gt -top-5 -right-0.5',
  model: 'bg-practice-model -bottom-5 -left-0.5',
}

const pct = (v: number) => `${v * 100}%`

interface PracticeBoxesProps {
  boxes: readonly NormBox[]
  /** Revealed layer type, or a sentence color while drawing. */
  kind?: BoxKind
  color?: string
  /** Number shown on each box: the sentence number (while drawing, and after "Periksa"). */
  label?: string
  dimmed?: boolean
}

/** Normalized boxes as % of the image frame (the frame has the image's aspect ratio). */
export function PracticeBoxes({ boxes, kind, color, label, dimmed }: PracticeBoxesProps) {
  return (
    <div aria-hidden="true" data-layer={kind ?? 'drawn'} className="pointer-events-none absolute inset-0">
      {boxes.map((b, i) => {
        const style: CSSProperties = { left: pct(b[0]), top: pct(b[1]), width: pct(b[2] - b[0]), height: pct(b[3] - b[1]) }
        if (color) style.borderColor = color
        return (
          <div
            key={i}
            data-testid={kind ? `${kind}-box` : 'drawn-box'}
            className={cn('absolute rounded-sm border-[2.5px]', kind ? KIND_CLASS[kind] : 'border-solid', dimmed && 'opacity-45')}
            style={style}
          >
            {label && (
              <span
                data-testid="box-label"
                className={cn(
                  'absolute rounded px-1.5 text-[11px] leading-4 font-bold text-box-label-ink',
                  kind && !color ? KIND_LABEL_CLASS[kind] : '-top-5 -left-0.5',
                )}
                style={color ? { background: color } : undefined}
              >
                {label}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Swatch for the legend: the same line style as the boxes. */
export function KindSwatch({ kind }: { kind: BoxKind }) {
  return <span aria-hidden="true" className={cn('inline-block h-3 w-4 rounded-[2px] border-2', KIND_CLASS[kind])} />
}

/** Legend whose entries toggle the revealed box layers (aria-pressed). */
export function BoxLegend({
  visible,
  onToggle,
}: {
  visible: Record<BoxKind, boolean>
  onToggle: (kind: BoxKind) => void
}) {
  return (
    <div role="group" aria-label="Tampilkan kotak" className="flex flex-wrap items-center gap-2 text-xs">
      {(['user', 'gt', 'model'] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={visible[kind]}
          onClick={() => onToggle(kind)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md border border-control-border px-2.5 py-1 transition-colors',
            visible[kind] ? 'bg-background text-text' : 'bg-surface-muted text-text-muted line-through',
          )}
        >
          <KindSwatch kind={kind} />
          {KIND_LABEL[kind]}
        </button>
      ))}
    </div>
  )
}
