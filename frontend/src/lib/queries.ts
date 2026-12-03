import { queryOptions } from '@tanstack/react-query'
import { getHealth, getModelInfo, type HealthResponse } from '@/lib/api'

/** Shared so every page reads the same cached model info. */
export const modelInfoQuery = queryOptions({
  queryKey: ['model-info'],
  queryFn: getModelInfo,
  staleTime: 5 * 60 * 1000,
})

/** Server mode/device. Fetched when /analyze opens, which also wakes a sleeping server early. */
export const healthQuery = queryOptions({
  queryKey: ['health'],
  queryFn: getHealth,
  staleTime: 60 * 1000,
})

/** Hint shown when a request takes long, by where the model runs. */
export function slowRequestHint(health: HealthResponse | undefined): string {
  if (health?.mode === 'model' && health.device === 'cuda') {
    return 'Biasanya beberapa detik; permintaan pertama setelah server tidur bisa ±1 menit.'
  }
  if (health?.mode === 'model' && health.device === 'cpu') return 'Di CPU bisa ±30 detik per kalimat.'
  return 'Permintaan pertama setelah server tidur bisa memakan waktu lebih lama.'
}
