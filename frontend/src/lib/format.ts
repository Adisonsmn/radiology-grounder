const scoreFormat = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 0.74 -> "0,74" */
export function formatScore(value: number): string {
  return scoreFormat.format(value)
}

/** 2048, 2048 -> "2048 × 2048" (no thousands separator, like image editors show it) */
export function formatResolution(width: number, height: number): string {
  return `${width} × ${height}`
}
