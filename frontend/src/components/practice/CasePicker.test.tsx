// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CasePicker } from '@/components/practice/CasePicker'
import type { PracticeCase } from '@/lib/api'
import { fetchImage } from '@/lib/caseImages'
import { setupDom } from '@/test/dom'

const CASES = ['case_a', 'case_b', 'case_c'].map((case_id) => ({
  case_id,
  image_url: `/api/practice/cases/${case_id}/image`,
  report: [`${case_id} finding.`],
}))

describe('CasePicker', () => {
  const dom = setupDom()

  it('prefetches the next random case, and the click reuses that download', async () => {
    const picked: PracticeCase[] = []
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const draws = [0.4, 0.4] // first: case_b; the draw after it lands on case_b again -> moved to case_c
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={client}>
        <CasePicker onPick={(c) => { picked.push(c); void fetchImage(c.image_url) }} random={() => draws.shift() ?? 0} />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(dom.callsTo('/api/practice/cases')).toHaveLength(1))
    await act(async () => dom.callsTo('/api/practice/cases')[0].respond({ cases: CASES, attribution: 'x' }))
    await waitFor(() => expect(dom.callsTo(CASES[1].image_url)).toHaveLength(1), { timeout: 3000 })

    await user.click(screen.getByRole('button', { name: 'Pakai contoh kasus' }))
    expect(picked.map((c) => c.case_id)).toEqual(['case_b'])
    expect(dom.callsTo(CASES[1].image_url)).toHaveLength(1) // no second download
    // The next one is a different case, prefetched in turn.
    await waitFor(() => expect(dom.callsTo(CASES[2].image_url)).toHaveLength(1), { timeout: 3000 })
    expect(dom.callsTo(CASES[0].image_url)).toHaveLength(0)
  })

  it('is hidden without a case bank', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const onPick = vi.fn()
    const { container } = render(
      <QueryClientProvider client={client}>
        <CasePicker onPick={onPick} />
      </QueryClientProvider>,
    )
    await waitFor(() => expect(dom.callsTo('/api/practice/cases')).toHaveLength(1))
    await act(async () => dom.callsTo('/api/practice/cases')[0].respond({ detail: 'Bank kasus latihan belum tersedia di server.' }, 503))
    expect(container.textContent).toBe('')
  })
})
