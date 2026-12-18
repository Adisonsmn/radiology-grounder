// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ReportPanel } from '@/components/analyze/ReportPanel'
import { TooltipProvider } from '@/components/ui/tooltip'
import { type Analysis, useAnalysis } from '@/hooks/useAnalysis'
import type { GroundResponse } from '@/lib/api'
import { groundResponse, pngFile, setupDom } from '@/test/dom'

const SENTENCES = ['Kardiomegali.', 'Efusi pleura kiri.', 'Tidak tampak pneumotoraks.']
const BOX = { x1: 10, y1: 10, x2: 50, y2: 50, score: 0.58 }
const EXTRA_BOX = { x1: 60, y1: 10, x2: 90, y2: 50, score: 0.27 }

/** E1 finds sentences 1 and 2; V2 rejects 1 (v = 0.01), keeps 2 with one more box (tau_b 0.25). */
function verifiedResponse(): GroundResponse {
  const base = groundResponse(SENTENCES)
  const [cardio, effusion, pneumo] = base.results
  return {
    ...base,
    results: [
      { ...cardio, presence_score: 0.58, boxes: [BOX], verifier: { v: 0.01, found: false, presence_score: 0.058, boxes: [] } },
      {
        ...effusion,
        presence_score: 0.58,
        boxes: [BOX],
        side_check: 'left',
        verifier: { v: 0.4712, found: true, presence_score: 0.398, boxes: [BOX, EXTRA_BOX] },
      },
      { ...pneumo, found: false, presence_score: 0.01, boxes: [], verifier: { v: 0.2, found: false, presence_score: 0.004, boxes: [] } },
    ],
  }
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  const ref: { current: Analysis | null } = { current: null }
  function Panel() {
    const analysis = useAnalysis()
    ref.current = analysis
    return <ReportPanel analysis={analysis} onReplaceImage={() => {}} />
  }
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <Panel />
      </TooltipProvider>
    </QueryClientProvider>,
  )
  return () => ref.current as Analysis
}

describe('ReportPanel: BioViL verification checkbox', () => {
  const dom = setupDom()

  async function analyzed(response: GroundResponse) {
    const a = renderPanel()
    act(() => a().selectFile(pngFile('a.png')))
    act(() => a().setReportText(SENTENCES.join(' ')))
    act(() => a().analyze())
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))
    await act(async () => dom.groundCalls()[0].respond(response))
    await waitFor(() => expect(a().results.every((r) => r !== undefined)).toBe(true))
    return a
  }

  const cards = () => within(screen.getByRole('list', { name: 'Hasil per kalimat' })).getAllByRole('listitem')

  it('is on by default: V2 decisions, "kecocokan v" and "ditolak verifier" on the cards', async () => {
    const a = await analyzed(verifiedResponse())
    const box = screen.getByRole('checkbox', { name: 'Verifikasi temuan (BioViL)' })
    expect((box as HTMLInputElement).checked).toBe(true)

    const [cardio, effusion, pneumo] = cards()
    expect(cardio.textContent).toContain('Tidak ditemukan')
    expect(cardio.textContent).toContain('kecocokan v = 0,01 · ditolak verifier')
    expect(effusion.textContent).toContain('Ditemukan · 2 area')
    expect(effusion.textContent).toContain('kecocokan v = 0,47')
    expect(effusion.textContent).not.toContain('ditolak verifier')
    expect(effusion.textContent).toContain('Verifikasi sisi: kiri') // E1 note unchanged
    expect(pneumo.textContent).toContain('kecocokan v = 0,20')
    expect(pneumo.textContent).not.toContain('ditolak verifier') // E1 did not find it either

    // The viewer gets the same decisions; the first found sentence is selected.
    expect(a().results.map((r) => r?.boxes.length)).toEqual([0, 2, 0])
    expect(a().activeIndex).toBe(1)
  })

  it('unchecking shows the E1 decisions without a new request, and back', async () => {
    const response = verifiedResponse()
    const a = await analyzed(response)
    act(() => a().selectSentence(1))

    fireEvent.click(screen.getByRole('checkbox', { name: 'Verifikasi temuan (BioViL)' }))

    expect(dom.groundCalls()).toHaveLength(1)
    const [cardio, effusion] = cards()
    expect(cardio.textContent).toContain('Ditemukan')
    expect(cardio.textContent).not.toContain('kecocokan')
    expect(effusion.textContent).not.toContain('kecocokan')
    expect(screen.queryByTestId('verifier-note')).toBeNull()
    // Checkbox off = the E1 results exactly as the server sent them.
    expect(a().results).toEqual(response.results)
    expect(a().activeIndex).toBe(1)

    fireEvent.click(screen.getByRole('checkbox', { name: 'Verifikasi temuan (BioViL)' }))
    expect(cards()[0].textContent).toContain('ditolak verifier')
    expect(dom.groundCalls()).toHaveLength(1)
  })

  it('a selected sentence rejected by the verifier hands the selection to the first found one', async () => {
    const a = await analyzed(verifiedResponse())
    fireEvent.click(screen.getByRole('checkbox', { name: 'Verifikasi temuan (BioViL)' })) // off
    act(() => a().selectSentence(0))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Verifikasi temuan (BioViL)' })) // on: 0 is rejected
    expect(a().activeIndex).toBe(1)
  })

  it('no checkbox when the server has no verifier (E1 only)', async () => {
    const response = groundResponse(SENTENCES)
    const a = await analyzed(response)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByTestId('verifier-note')).toBeNull()
    expect(a().results).toEqual(response.results)
  })
})
