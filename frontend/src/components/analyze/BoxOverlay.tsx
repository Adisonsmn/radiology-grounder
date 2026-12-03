import type { SentenceResult } from '@/lib/api'
import { boxColorVar, boxToPercent, INACTIVE_BOX_OPACITY } from '@/lib/boxes'
import type { Size } from '@/hooks/useAnalysis'

interface BoxOverlayProps {
  results: (SentenceResult | undefined)[]
  imageSize: Size
  activeIndex: number | null
}

/** Boxes positioned in % of the original image, so they scale and zoom with it. */
export function BoxOverlay({ results, imageSize, activeIndex }: BoxOverlayProps) {
  return (
    <div aria-hidden="true" data-layer="boxes" className="pointer-events-none absolute inset-0">
      {results.map((result, i) =>
        result?.boxes.map((box, j) => {
          const color = boxColorVar(i)
          // Near the top edge the label would be clipped, so draw it inside the box.
          const labelInside = box.y1 / imageSize.height < 0.05
          return (
            <div
              key={`${i}-${j}`}
              data-sentence={i}
              className="absolute rounded border-[2.5px] transition-opacity"
              style={{
                ...boxToPercent(box, imageSize),
                borderColor: color,
                opacity: activeIndex === null || activeIndex === i ? 1 : INACTIVE_BOX_OPACITY,
              }}
            >
              <span
                className="absolute -left-0.5 rounded px-2 py-0.5 text-xs leading-5 font-bold text-box-label-ink"
                style={{ background: color, top: labelInside ? 0 : -24 }}
              >
                {i + 1}
              </span>
            </div>
          )
        }),
      )}
    </div>
  )
}
