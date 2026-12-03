import type { Box, ImageInfo } from '@/lib/api'

/** Per-sentence box colors; keep in sync with --box-1..5 in index.css. */
export const BOX_COLORS = ['#3fc1c9', '#f08a24', '#f28fb8', '#a98bf5', '#7bd88f'] as const

export function boxColor(sentenceIndex: number): string {
  return BOX_COLORS[sentenceIndex % BOX_COLORS.length]
}

/** Convert a box in original-image pixels to CSS percentages for an overlay. */
export function boxToPercent(box: Box, image: Pick<ImageInfo, 'width' | 'height'>) {
  return {
    left: `${(box.x1 / image.width) * 100}%`,
    top: `${(box.y1 / image.height) * 100}%`,
    width: `${((box.x2 - box.x1) / image.width) * 100}%`,
    height: `${((box.y2 - box.y1) / image.height) * 100}%`,
  }
}
