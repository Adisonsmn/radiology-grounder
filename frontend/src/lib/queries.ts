import { queryOptions } from '@tanstack/react-query'
import { getModelInfo } from '@/lib/api'

/** Shared so every page reads the same cached model info. */
export const modelInfoQuery = queryOptions({
  queryKey: ['model-info'],
  queryFn: getModelInfo,
  staleTime: 5 * 60 * 1000,
})
