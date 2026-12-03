// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { useAnalysis } from '@/hooks/useAnalysis'
import { groundResponse, pngFile, sentFile, setupDom } from '@/test/dom'

const REPORT = 'Tampak kardiomegali. Efusi pleura kiri.'
const SENTENCES = ['Tampak kardiomegali.', 'Efusi pleura kiri.']

function render() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(() => useAnalysis(), { wrapper }).result
}

describe('useAnalysis: new image and replace image', () => {
  const dom = setupDom()

  /** Image A + report analyzed, results shown. */
  async function analyzedA() {
    const a = render()
    act(() => a.current.selectFile(pngFile('a.png')))
    act(() => a.current.setReportText(REPORT))
    await waitFor(() => expect(a.current.imageSrc).toBe('blob:test-1'))
    act(() => a.current.analyze())
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))
    await act(async () => dom.groundCalls()[0].respond(groundResponse(SENTENCES, 'A')))
    await waitFor(() => expect(a.current.results).toHaveLength(2))
    expect(a.current.mode).toBe('results')
    return a
  }

  it('"Gambar baru" clears image, report and results and revokes the object URL', async () => {
    const a = await analyzedA()

    act(() => a.current.newImage())

    expect(a.current.file).toBeNull()
    expect(a.current.imageSrc).toBeNull()
    expect(a.current.reportText).toBe('')
    expect(a.current.sentences).toEqual([])
    expect(a.current.results).toEqual([])
    expect(a.current.mode).toBe('edit')
    expect(a.current.error).toBeNull()
    expect(a.current.focusUpload).toBe(true)
    expect(dom.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')
  })

  it('"Ganti gambar" keeps the report, clears results and revokes the old object URL', async () => {
    const a = await analyzedA()

    act(() => a.current.selectFile(pngFile('b.png')))

    expect(a.current.file?.name).toBe('b.png')
    expect(a.current.reportText).toBe(REPORT)
    expect(a.current.draftSentences).toEqual(SENTENCES)
    expect(a.current.results).toEqual([])
    expect(a.current.sentences).toEqual([])
    expect(a.current.mode).toBe('edit')
    expect(a.current.focusUpload).toBe(false)
    expect(dom.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')
    await waitFor(() => expect(a.current.imageSrc).toBe('blob:test-2'))
    expect(dom.revokeObjectURL).not.toHaveBeenCalledWith('blob:test-2')
  })

  it('an invalid replacement file keeps the current image and results', async () => {
    const a = await analyzedA()

    act(() => a.current.selectFile(new File(['x'], 'notes.txt', { type: 'text/plain' })))

    expect(a.current.file?.name).toBe('a.png')
    expect(a.current.results).toHaveLength(2)
    expect(a.current.fileError).toMatch(/Format file tidak didukung/)
    expect(dom.revokeObjectURL).not.toHaveBeenCalled()
  })

  it('"Gambar baru" aborts the running request without showing an error', async () => {
    const a = render()
    act(() => a.current.selectFile(pngFile('a.png')))
    act(() => a.current.setReportText(REPORT))
    act(() => a.current.analyze())
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))
    expect(a.current.isLoading).toBe(true)
    const signal = dom.groundCalls()[0].init?.signal

    act(() => a.current.newImage())

    expect(signal?.aborted).toBe(true)
    await act(async () => {}) // let the rejected fetch settle
    expect(a.current.isLoading).toBe(false)
    expect(a.current.error).toBeNull()
    expect(a.current.sentences).toEqual([])
  })
})

describe('useAnalysis: a late answer for the old image is ignored', () => {
  // The server still answers after the request was cancelled.
  const dom = setupDom({ honorAbort: false })

  it('result of image A never lands on image B', async () => {
    const a = render()
    act(() => a.current.selectFile(pngFile('a.png')))
    act(() => a.current.setReportText(REPORT))
    act(() => a.current.analyze())
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))
    const first = dom.groundCalls()[0]
    expect(sentFile(first).name).toBe('a.png')

    act(() => a.current.selectFile(pngFile('b.png'))) // replace while A is still running
    expect(first.init?.signal?.aborted).toBe(true)
    await act(async () => first.respond(groundResponse(SENTENCES, 'A')))
    expect(a.current.results).toEqual([])
    expect(a.current.error).toBeNull()

    act(() => a.current.analyze())
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(2))
    const second = dom.groundCalls()[1]
    expect(sentFile(second).name).toBe('b.png')
    await act(async () => second.respond(groundResponse(SENTENCES, 'B')))
    await waitFor(() => expect(a.current.results).toHaveLength(2))
    expect(a.current.results.map((r) => r?.query_en)).toEqual(['B query 1', 'B query 2'])
  })
})
