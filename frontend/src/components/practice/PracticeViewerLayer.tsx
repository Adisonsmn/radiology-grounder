import { BoxDrawer } from '@/components/practice/BoxDrawer'
import { PracticeBoxes } from '@/components/practice/PracticeBoxes'
import type { Analysis } from '@/hooks/useAnalysis'
import type { Practice } from '@/hooks/usePractice'
import { boxColorVar } from '@/lib/boxes'
import { normalizeBoxes } from '@/lib/practice'

/**
 * Drawn into the viewer's image frame. Before "Periksa": the user's boxes in each sentence's color, the
 * active sentence editable. After: per checked sentence (the first one by default, a clicked one, or all
 * after clicking the active one again), labelled with its number: your boxes (blue), the
 * radiologist's (green, when there is an answer key) and the model's (orange dashed, the decision the
 * verifier checkbox selects). Never renders model output before "Periksa".
 */
export function PracticeViewerLayer({ practice: p, analysis: a }: { practice: Practice; analysis: Analysis }) {
  const size = a.imageSize
  if (!size) return null

  if (p.hiding) {
    return (
      <>
        {Object.entries(p.drawings).map(([key, d]) => {
          const i = Number(key)
          if (i === p.activeIndex && p.canDraw) return null
          return <PracticeBoxes key={i} boxes={d.boxes} color={boxColorVar(i)} label={String(i + 1)} dimmed={p.activeIndex !== null} />
        })}
        {p.canDraw && p.activeIndex !== null && (
          <BoxDrawer
            naturalSize={size}
            boxes={p.drawings[p.activeIndex]?.boxes ?? []}
            onChange={(boxes) => p.setBoxes(p.activeIndex!, boxes)}
            color={boxColorVar(p.activeIndex)}
            selected={p.selectedBox}
            onSelect={p.selectBox}
            onLimit={p.onLimit}
            disabled={p.panMode}
            label={`Kalimat ${p.activeIndex + 1}`}
          />
        )}
      </>
    )
  }

  if (!p.reviewing || !p.result) return null
  const items = p.result.items.filter((it) => p.activeIndex === null || it.index === p.activeIndex)
  return (
    <>
      {items.map((it) => {
        const r = a.rawResults[it.index]
        const decision = r && a.verify && r.verifier ? r.verifier : r
        const modelBoxes = decision?.found ? normalizeBoxes(decision.boxes, size.width, size.height) : []
        const label = String(it.index + 1) // which sentence a box belongs to when all are shown
        return (
          <div key={it.index} data-practice-index={it.index}>
            {p.visible.gt && it.gt_boxes && <PracticeBoxes kind="gt" boxes={it.gt_boxes} label={label} />}
            {p.visible.model && <PracticeBoxes kind="model" boxes={modelBoxes} label={label} />}
            {p.visible.user && <PracticeBoxes kind="user" boxes={p.drawings[it.index]?.boxes ?? []} label={label} />}
          </div>
        )
      })}
    </>
  )
}
