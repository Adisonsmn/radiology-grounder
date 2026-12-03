import type { SentenceResult } from '@/lib/api'
import { boxColorVar, heatOpacity, heatRect } from '@/lib/boxes'
import type { Size } from '@/hooks/useAnalysis'

interface HeatmapOverlayProps {
  results: (SentenceResult | undefined)[]
  imageSize: Size
  activeIndex: number | null
}

const pct = (value: number, total: number) => `${(value / total) * 100}%`

/**
 * Soft glow around each box, derived from box size and score only (not a model output).
 * Rendered under the boxes and blended with `screen` so the X-ray stays visible.
 */
export function HeatmapOverlay({ results, imageSize, activeIndex }: HeatmapOverlayProps) {
  return (
    <div aria-hidden="true" data-layer="heatmap" className="pointer-events-none absolute inset-0 overflow-hidden">
      {results.map((result, i) =>
        result?.boxes.map((box, j) => {
          const r = heatRect(box)
          const active = activeIndex === null || activeIndex === i
          return (
            <div
              key={`${i}-${j}`}
              data-sentence={i}
              className="absolute rounded-full mix-blend-screen transition-opacity"
              style={{
                left: pct(r.x, imageSize.width),
                top: pct(r.y, imageSize.height),
                width: pct(r.width, imageSize.width),
                height: pct(r.height, imageSize.height),
                background: `radial-gradient(closest-side, ${boxColorVar(i)}, transparent)`,
                opacity: heatOpacity(box.score, active),
              }}
            />
          )
        }),
      )}
    </div>
  )
}
