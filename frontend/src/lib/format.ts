const scoreFormat = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const scoreFormat3 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 })

/** 0.74 -> "0,74" */
export function formatScore(value: number): string {
  return scoreFormat.format(value)
}

/** 0.6548 -> "0,655" (PDF report and thresholds) */
export function formatScore3(value: number): string {
  return scoreFormat3.format(value)
}

/** 2048, 2048 -> "2048 × 2048" (no thousands separator, like image editors show it) */
export function formatResolution(width: number, height: number): string {
  return `${width} × ${height}`
}
