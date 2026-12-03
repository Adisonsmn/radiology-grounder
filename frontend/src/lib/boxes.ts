import type { Box, ImageInfo } from '@/lib/api'

/** Per-sentence box colors; keep in sync with --box-1..5 in index.css. Used for canvas export. */
export const BOX_COLORS = ['#3fc1c9', '#f08a24', '#f28fb8', '#a98bf5', '#7bd88f'] as const

export function boxColor(sentenceIndex: number): string {
  return BOX_COLORS[sentenceIndex % BOX_COLORS.length]
}

/** Same color as a CSS variable, for DOM styles (keeps hex out of components). */
export function boxColorVar(sentenceIndex: number): string {
  return `var(--box-${(sentenceIndex % BOX_COLORS.length) + 1})`
}

type Size = Pick<ImageInfo, 'width' | 'height'>

/** Convert a box in original-image pixels to CSS percentages for an overlay. */
export function boxToPercent(box: Box, image: Size) {
  return {
    left: `${(box.x1 / image.width) * 100}%`,
    top: `${(box.y1 / image.height) * 100}%`,
    width: `${((box.x2 - box.x1) / image.width) * 100}%`,
    height: `${((box.y2 - box.y1) / image.height) * 100}%`,
  }
}

/** How far the heatmap glow extends beyond the box, as a fraction of box size per side. */
export const HEAT_SPREAD = 0.2

/**
 * Heatmap blob around a box, in original-image pixels. Derived from the box and its score
 * only (not from model attention), so it is a visual aid, not an explanation.
 */
export function heatRect(box: Box) {
  const w = box.x2 - box.x1
  const h = box.y2 - box.y1
  return {
    x: box.x1 - w * HEAT_SPREAD,
    y: box.y1 - h * HEAT_SPREAD,
    width: w * (1 + 2 * HEAT_SPREAD),
    height: h * (1 + 2 * HEAT_SPREAD),
  }
}

/** Heatmap opacity: stronger for the active sentence, scaled by the box score. */
export function heatOpacity(score: number, active: boolean): number {
  const base = active ? 0.75 : 0.35
  return base * (0.4 + 0.6 * Math.min(Math.max(score, 0), 1))
}

export const INACTIVE_BOX_OPACITY = 0.45
