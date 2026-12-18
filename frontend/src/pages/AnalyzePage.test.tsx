// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AnalyzePage } from '@/pages/AnalyzePage'
import { groundResponse, pngFile, sentFile, setupDom } from '@/test/dom'

const SENTENCES = ['Tampak kardiomegali.', 'Efusi pleura kiri.']
const REPORT = SENTENCES.join(' ')

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const user = userEvent.setup()
  const view = render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <AnalyzePage />
      </TooltipProvider>
    </QueryClientProvider>,
  )
  const fileInput = view.container.querySelector<HTMLInputElement>('input[type=file]')!
  const viewer = screen.getByRole('region', { name: 'Penampil rontgen' })
  return { user, fileInput, viewer }
}

const resultList = () => screen.queryByRole('list', { name: 'Hasil per kalimat' })
const reportBox = () => screen.getByRole('textbox', { name: /Tempel laporan/ })

/** Paste instead of typing key by key (much faster on Windows CI-like machines). */
async function pasteReport(user: ReturnType<typeof userEvent.setup>) {
  await user.click(reportBox())
  await user.paste(REPORT)
}

// Full page renders with user-event: allow more than the 5 s default on slow machines.
describe('AnalyzePage: new analysis without reloading', { timeout: 20_000 }, () => {
  const dom = setupDom()

  async function analyze(page: ReturnType<typeof renderPage>, file: File, tag: string, typeReport: boolean) {
    await page.user.upload(page.fileInput, file)
    if (typeReport) await pasteReport(page.user)
    const before = dom.groundCalls().length
    await page.user.click(screen.getByRole('button', { name: 'Analisis' }))
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(before + 1))
    const call = dom.groundCalls()[before]
    expect(sentFile(call).name).toBe(file.name)
    await act(async () => call.respond(groundResponse(SENTENCES, tag)))
    await waitFor(() => expect(resultList()).not.toBeNull())
  }

  it('"Gambar baru" sits left of Heatmap, resets everything and focuses the upload area', async () => {
    const page = renderPage()
    expect(screen.queryByRole('button', { name: /^Gambar baru/ })).toBeNull() // no image yet

    await analyze(page, pngFile('a.png'), 'A', true)
    const toolbarButtons = within(page.viewer).getAllByRole('button').map((b) => b.textContent?.trim())
    expect(toolbarButtons.indexOf('Gambar baru: hapus gambar, laporan, dan hasil')).toBe(
      toolbarButtons.indexOf('Heatmap') - 1,
    )
    // "Unduh PDF" right after "Unduh PNG", enabled once results exist.
    expect(toolbarButtons.indexOf('Unduh PDF')).toBe(toolbarButtons.indexOf('Unduh PNG') + 1)
    expect(screen.getByRole('button', { name: 'Unduh PDF' })).toHaveProperty('disabled', false)

    await page.user.click(screen.getByRole('button', { name: 'Gambar baru: hapus gambar, laporan, dan hasil' }))

    expect(resultList()).toBeNull()
    expect(reportBox()).toHaveProperty('value', '')
    expect(within(page.viewer).getByText('Belum ada gambar')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Pilih file' }))
    expect(screen.getByRole('status').textContent).toContain('Gambar, laporan, dan hasil dihapus.')
    expect(dom.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')

    // Case B right away, without a reload.
    await analyze(page, pngFile('b.png'), 'B', true)
    expect(within(page.viewer).getByText(/^b\.png/)).toBeTruthy()
  })

  it('dropping a file on the viewer replaces the image and keeps the report', async () => {
    const page = renderPage()
    await analyze(page, pngFile('a.png'), 'A', true)

    const b = pngFile('b.png')
    fireEvent.dragEnter(page.viewer, { dataTransfer: { files: [b], types: ['Files'] } })
    expect(screen.getByText('Lepaskan untuk mengganti gambar')).toBeTruthy()
    fireEvent.drop(page.viewer, { dataTransfer: { files: [b], types: ['Files'] } })

    expect(screen.queryByText('Lepaskan untuk mengganti gambar')).toBeNull()
    expect(resultList()).toBeNull()
    expect(reportBox()).toHaveProperty('value', REPORT)
    expect(within(page.viewer).getByText(/^b\.png/)).toBeTruthy()
    expect(dom.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')

    await analyze(page, b, 'B', false) // same report, new image
  })

  it('"Edit laporan" → "Ganti gambar" replaces the image and keeps the report', async () => {
    const page = renderPage()
    await analyze(page, pngFile('a.png'), 'A', true)

    await page.user.click(screen.getByRole('button', { name: 'Edit laporan' }))
    const replace = screen.getByRole('button', { name: 'Ganti gambar (laporan dipertahankan)' })
    let opened = false
    page.fileInput.addEventListener('click', () => (opened = true))
    await page.user.click(replace)
    expect(opened).toBe(true) // opens the file picker

    await page.user.upload(page.fileInput, pngFile('b.png'))
    expect(reportBox()).toHaveProperty('value', REPORT)
    expect(resultList()).toBeNull()
    expect(within(page.viewer).getByText(/^b\.png/)).toBeTruthy()
    expect(dom.revokeObjectURL).toHaveBeenCalledWith('blob:test-1')
  })

  it('"Gambar baru" during analysis cancels the request', async () => {
    const page = renderPage()
    await page.user.upload(page.fileInput, pngFile('a.png'))
    await pasteReport(page.user)
    await page.user.click(screen.getByRole('button', { name: 'Analisis' }))
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))

    expect(screen.getByRole('button', { name: 'Unduh PDF' })).toHaveProperty('disabled', true) // no results yet
    await page.user.click(screen.getByRole('button', { name: 'Gambar baru: hapus gambar, laporan, dan hasil' }))

    expect(dom.groundCalls()[0].init?.signal?.aborted).toBe(true)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(resultList()).toBeNull()
  })
})

describe('AnalyzePage: E1 side verification', { timeout: 20_000 }, () => {
  const dom = setupDom()

  it('shows R/L patient-side markers (no caption line) and a side note on single-side sentences', async () => {
    const page = renderPage()
    await page.user.upload(page.fileInput, pngFile('a.png'))
    // Sides are patient sides: R on the image's left, L on its right.
    expect(within(page.viewer).getByTestId('side-marker-r').textContent).toBe('R')
    expect(within(page.viewer).getByTestId('side-marker-l').textContent).toBe('L')
    // The caption line under the image was removed; the R/L markers stay.
    expect(within(page.viewer).queryByText(/kiri pasien tampil di kanan gambar/)).toBeNull()

    await pasteReport(page.user)
    await page.user.click(screen.getByRole('button', { name: 'Analisis' }))
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))
    const response = groundResponse(SENTENCES)
    response.results[1].side_check = 'left'
    await act(async () => dom.groundCalls()[0].respond(response))
    await waitFor(() => expect(resultList()).not.toBeNull())

    const [cardiomegaly, effusion] = within(resultList()!).getAllByRole('listitem')
    expect(within(cardiomegaly).queryByTestId('side-note')).toBeNull()
    expect(within(effusion).getByTestId('side-note').textContent).toBe('Verifikasi sisi: kiri')
  })
})
