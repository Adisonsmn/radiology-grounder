import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { containRect, MAX_USER_BOXES, type NormBox, type Size } from '@/lib/practice'
import { cn } from '@/lib/utils'

/** Smallest box kept after a drag, as a fraction of the image side (smaller = a click, not a box). */
const MIN_BOX_SIZE = 0.01

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const round4 = (v: number) => Math.round(v * 10_000) / 10_000

/**
 * A pointer position -> normalized point of the natural image (clamped to the image). Uses the layer's
 * bounding box, which includes the viewer's zoom/pan transform, so it stays right at any zoom.
 */
function toNormPoint(e: PointerEvent<Element>, natural: Size): [number, number] {
  const rect = e.currentTarget.getBoundingClientRect()
  const c = containRect(natural, rect)
  if (c.width <= 0 || c.height <= 0) return [0, 0]
  return [clamp01((e.clientX - rect.left - c.x) / c.width), clamp01((e.clientY - rect.top - c.y) / c.height)]
}

function fromPoints(a: [number, number], b: [number, number]): NormBox {
  return [
    round4(Math.min(a[0], b[0])),
    round4(Math.min(a[1], b[1])),
    round4(Math.max(a[0], b[0])),
    round4(Math.max(a[1], b[1])),
  ]
}

interface BoxDrawerProps {
  /** Natural size of the image. Boxes are normalized to it. */
  naturalSize: Size
  /** The boxes of the sentence being drawn, normalized xyxy (0..1 of the natural image). */
  boxes: NormBox[]
  onChange: (boxes: NormBox[]) => void
  /** CSS color of the sentence (boxColorVar). */
  color: string
  /** Selected box (click a box to select it; Delete removes it). Lifted so the panel can delete it too. */
  selected: number | null
  onSelect: (index: number | null) => void
  /** A drag was refused because the sentence already has MAX_USER_BOXES boxes. */
  onLimit?: () => void
  /** "Geser" is on: drags pan the image instead of drawing. */
  disabled?: boolean
  /** Accessible name of the drawing area (names the sentence). */
  label: string
}

/**
 * Drawing layer that sits in the viewer's image frame: drag to draw (max 4 boxes per sentence), click a
 * box to select it. Pointer events, so mouse, pen and touch all work.
 */
export function BoxDrawer({ naturalSize, boxes, onChange, color, selected, onSelect, onLimit, disabled, label }: BoxDrawerProps) {
  const [draft, setDraft] = useState<{ start: [number, number]; end: [number, number]; pointerId: number } | null>(null)
  const selectedIndex = selected !== null && selected < boxes.length ? selected : null
  const { width: w, height: h } = naturalSize

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (disabled || e.button > 0) return
    e.stopPropagation() // the viewer must not start a pan
    const hit = (e.target as Element).closest('[data-box-index]')
    if (hit) {
      onSelect(Number(hit.getAttribute('data-box-index')))
      return
    }
    onSelect(null)
    if (boxes.length >= MAX_USER_BOXES) {
      onLimit?.()
      return
    }
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const p = toNormPoint(e, naturalSize)
    setDraft({ start: p, end: p, pointerId: e.pointerId })
  }

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!draft || e.pointerId !== draft.pointerId) return
    setDraft({ ...draft, end: toNormPoint(e, naturalSize) })
  }

  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    if (!draft || e.pointerId !== draft.pointerId) return
    const box = fromPoints(draft.start, toNormPoint(e, naturalSize))
    setDraft(null)
    if (box[2] - box[0] >= MIN_BOX_SIZE && box[3] - box[1] >= MIN_BOX_SIZE) {
      onChange([...boxes, box])
      onSelect(boxes.length)
    }
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (selectedIndex !== null && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault()
      onChange(boxes.filter((_, i) => i !== selectedIndex))
      onSelect(null)
    } else if (e.key === 'Escape') {
      onSelect(null)
      setDraft(null)
    }
  }

  const draftBox = draft ? fromPoints(draft.start, draft.end) : null

  return (
    <svg
      data-testid="box-drawer"
      role="application"
      aria-label={`${label}: seret untuk menggambar kotak (maksimal ${MAX_USER_BOXES}). Kotak: ${boxes.length}.`}
      tabIndex={disabled ? -1 : 0}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDraft(null)}
      onKeyDown={onKeyDown}
      className={cn(
        'absolute inset-0 z-[5] size-full touch-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-viewer-link',
        disabled ? 'pointer-events-none' : 'cursor-crosshair',
      )}
    >
      {boxes.map((b, i) => (
        <g key={i} data-box-index={i} className="cursor-pointer">
          <rect
            data-testid="user-box"
            x={b[0] * w}
            y={b[1] * h}
            width={(b[2] - b[0]) * w}
            height={(b[3] - b[1]) * h}
            fill={color}
            fillOpacity={selectedIndex === i ? 0.22 : 0.04}
            stroke={color}
            strokeWidth={selectedIndex === i ? 4 : 2.5}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
      {draftBox && (
        <rect
          data-testid="draft-box"
          x={draftBox[0] * w}
          y={draftBox[1] * h}
          width={(draftBox[2] - draftBox[0]) * w}
          height={(draftBox[3] - draftBox[1]) * h}
          fill="transparent"
          stroke={color}
          strokeWidth={2}
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  )
}
