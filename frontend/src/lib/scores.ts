import type { SentenceResult } from '@/lib/api'

/** Which score describes a result: best box score when found with boxes, otherwise presence. */
export interface ResultScore {
  /** "box" or "keberadaan", shown after the word "skor". */
  kind: 'box' | 'keberadaan'
  value: number
}

/** Same rule for the sentence cards and the PDF table. */
export function resultScore(result: SentenceResult): ResultScore {
  if (!result.found || result.boxes.length === 0) {
    // Found without a box should not happen; show the presence score instead of a fake box score.
    return { kind: 'keberadaan', value: result.presence_score }
  }
  return { kind: 'box', value: result.boxes.reduce((max, b) => Math.max(max, b.score), 0) }
}
