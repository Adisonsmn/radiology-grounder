// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { GroundResponse, PracticeCheckResponse } from '@/lib/api'
import {
  ANSWER_KEY_SCOPE,
  MODEL_MISSED_NOTE,
  NOT_ANSWER_KEY,
  PRACTICE_ATTRIBUTION,
  PRACTICE_DISCLAIMER,
  PRACTICE_DRAW_HINT,
  PRACTICE_REVIEW_HINT,
} from '@/lib/practice'
import { VERIFIER_LABEL } from '@/lib/verifier'
import { AnalyzePage } from '@/pages/AnalyzePage'
import { groundResponse, pngFile, setupDom } from '@/test/dom'

const SENTENCES = ['Left pleural effusion.', 'No pneumothorax.']
const CASES = {
  attribution: PRACTICE_ATTRIBUTION,
  cases: [
    { case_id: 'case_01', image_url: '/api/practice/cases/case_01/image', report: ['Cardiomegaly.', 'Aortic elongation.'] },
    { case_id: 'case_02', image_url: '/api/practice/cases/case_02/image', report: ['Dorsal scoliosis.'] },
  ],
}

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
  return { user, fileInput, viewer, container: view.container }
}

/** A response with everything that must stay hidden: boxes, scores, v, side checks. */
function fullResponse(): GroundResponse {
  const r = groundResponse(SENTENCES)
  r.image = { width: 800, height: 1000, preview_url: null }
  r.practice_case_id = 'case_01'
  r.results[0] = { ...r.results[0], boxes: [{ x1: 80, y1: 100, x2: 400, y2: 500, score: 0.81 }], side_check: 'left',
    verifier: { v: 0.91, found: false, presence_score: 0.1, boxes: [] } }
  r.results[1] = { ...r.results[1], found: false, boxes: [], presence_score: 0.07,
    verifier: { v: 0.05, found: false, presence_score: 0.02, boxes: [] } }
  return r
}

const CHECK: PracticeCheckResponse = {
  case_id: 'case_01',
  items: [
    { index: 0, skipped: false, has_gt: true, gt_boxes: [[0.1, 0.1, 0.45, 0.5]],
      user: { score: 0.62, verdict: 'tepat' },
      model: { e1: { status: 'found', score: 0.8, verdict: 'tepat' }, v2: { status: 'not_found', score: 0, verdict: 'meleset' } },
      vs_model: null },
    { index: 1, skipped: true, has_gt: false, gt_boxes: null, user: null, model: null,
      vs_model: { e1: { model_found: false, score: null, agreement: null }, v2: { model_found: false, score: null, agreement: null } } },
  ],
}

function displayAt(el: Element, w: number, h: number) {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: w, height: h, right: w, bottom: h, toJSON: () => ({}) })
}

/** Text of the whole page minus the report textarea and the disclaimer. */
const pageText = (container: HTMLElement) => container.textContent ?? ''

describe('AnalyzePage: Coba sendiri', { timeout: 30_000 }, () => {
  const dom = setupDom()

  async function analyzeInPractice() {
    const page = renderPage()
    await page.user.upload(page.fileInput, pngFile('a.png'))
    await page.user.click(screen.getByRole('textbox', { name: /Tempel laporan/ }))
    await page.user.paste(SENTENCES.join('\n'))
    await page.user.click(screen.getByRole('checkbox', { name: 'Coba sendiri' }))
    expect(screen.getByTestId('practice-disclaimer').textContent).toContain(PRACTICE_DISCLAIMER)
    expect(screen.queryByRole('button', { name: 'Analisis' })).toBeNull()
    await page.user.click(screen.getByRole('button', { name: 'Mulai latihan' }))
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))
    await act(async () => dom.groundCalls()[0].respond(fullResponse()))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Periksa' })).toBeTruthy())
    return page
  }

  it('keeps every model output out of the DOM until "Periksa"', async () => {
    const { viewer, container } = await analyzeInPractice()
    const text = pageText(container)
    for (const hidden of ['Ditemukan', 'Tidak ditemukan', 'skor', 'kecocokan', 'Verifikasi sisi', 'ditolak', '0,81', '0,91', VERIFIER_LABEL]) {
      expect(text).not.toContain(hidden)
    }
    expect(viewer.querySelectorAll('[data-sentence]')).toHaveLength(0) // model boxes
    expect(container.querySelectorAll('[data-layer="heatmap"], [data-testid="gt-box"], [data-testid="model-box"]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-testid="side-note"], [data-testid="verifier-note"]')).toHaveLength(0)
    expect((screen.getByRole('button', { name: 'Heatmap' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Unduh PNG' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Unduh PDF' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Periksa' }) as HTMLButtonElement).disabled).toBe(true) // nothing drawn
    expect(screen.getByTestId('practice-disclaimer').textContent).toContain(PRACTICE_ATTRIBUTION) // recognized case
    // The attribution once (panel), the drawing hint under the image, and when the answer key applies.
    expect(text.split(PRACTICE_ATTRIBUTION)).toHaveLength(2)
    expect(viewer.textContent).toContain(PRACTICE_DRAW_HINT.wide)
    expect(text).toContain(ANSWER_KEY_SCOPE)
  })

  it('draws per sentence, checks, then reveals the answer key, the model and the summary', async () => {
    const { user, viewer, container } = await analyzeInPractice()
    const [card1, card2] = screen.getAllByTestId('practice-card')

    await user.click(within(card1).getByRole('button', { name: /Kalimat 1/ }))
    const svg = within(viewer).getByTestId('box-drawer')
    displayAt(svg, 400, 500)
    fireEvent.pointerDown(svg, { clientX: 40, clientY: 50, pointerId: 1, button: 0 })
    fireEvent.pointerMove(svg, { clientX: 180, clientY: 250, pointerId: 1 })
    fireEvent.pointerUp(svg, { clientX: 180, clientY: 250, pointerId: 1 })
    expect(within(card1).getByTestId('practice-status').textContent).toContain('Sudah digambar · 1 kotak')
    await user.click(within(card2).getByRole('button', { name: 'Tidak ada (lewati)' }))
    expect(within(card2).getByTestId('practice-status').textContent).toBe('Tidak ada (lewati)')

    await user.click(screen.getByRole('button', { name: 'Periksa' }))
    await waitFor(() => expect(dom.callsTo('/api/practice/check')).toHaveLength(1))
    const call = dom.callsTo('/api/practice/check')[0]
    const body = JSON.parse(call.init!.body as string)
    expect(body.case_id).toBe('case_01')
    expect(body.items.map((it: { index: number; skipped: boolean }) => [it.index, it.skipped])).toEqual([[0, false], [1, true]])
    body.items[0].user_boxes[0].forEach((v: number, i: number) => expect(v).toBeCloseTo([0.1, 0.1, 0.45, 0.5][i], 6))
    expect(body.items[0].model).toEqual({ e1: { found: true, boxes: [[0.1, 0.1, 0.5, 0.5]] }, v2: { found: false, boxes: [] } })
    expect(pageText(container)).not.toContain('Radiolog') // still nothing revealed while checking

    await act(async () => call.respond(CHECK))
    await waitFor(() => expect(screen.getByTestId('practice-summary')).toBeTruthy())
    expect(screen.getByTestId('practice-summary').textContent).toBe('Dicoba 1 kalimat · tepat 1 · hampir 0 · meleset 0 · 1 dibandingkan dengan model')
    const [r1, r2] = screen.getAllByTestId('practice-card')
    expect(within(r1).getByTestId('practice-user-result').textContent).toBe('Jawaban Anda: tepat (IoU 0,62 dengan kotak radiolog)')
    // The verifier checkbox is on by default: V2 found nothing -> the model missed where the user did not.
    expect(within(r1).getByTestId('practice-model-result').textContent).toBe('Model tidak menemukan')
    expect(within(r1).getByText(MODEL_MISSED_NOTE)).toBeTruthy()
    expect(within(r2).getByTestId('practice-vs-model').textContent).toBe("Anda menandai 'Tidak ada', model juga tidak menemukan.")
    expect(within(r2).getByText(NOT_ANSWER_KEY)).toBeTruthy()
    // One sentence at a time, the first checked one by default; every box carries its sentence number.
    expect(viewer.querySelectorAll('[data-testid="gt-box"]')).toHaveLength(1)
    expect(viewer.querySelectorAll('[data-testid="user-box"]')).toHaveLength(1)
    expect([...viewer.querySelectorAll('[data-testid="box-label"]')].map((l) => l.textContent)).toEqual(['1', '1'])
    expect(viewer.textContent).toContain(PRACTICE_REVIEW_HINT.wide)
    // Clicking the shown sentence again shows all checked sentences; another click picks one again.
    await user.click(within(r1).getByRole('button', { name: /Kalimat 1/ }))
    expect(viewer.querySelectorAll('[data-practice-index]')).toHaveLength(2)
    await user.click(within(r1).getByRole('button', { name: /Kalimat 1/ }))
    expect(viewer.querySelectorAll('[data-practice-index]')).toHaveLength(1)

    // E1 decision: the model found it.
    await user.click(screen.getByRole('checkbox', { name: VERIFIER_LABEL }))
    expect(within(screen.getAllByTestId('practice-card')[0]).getByTestId('practice-model-result').textContent).toBe('Model: tepat (IoU 0,80)')
    expect(viewer.querySelectorAll('[data-testid="model-box"]')).toHaveLength(1)

    // "Lihat analisis biasa": the normal cards; and back.
    await user.click(screen.getByRole('button', { name: 'Lihat analisis biasa' }))
    expect(screen.getByRole('list', { name: 'Hasil per kalimat' }).textContent).toContain('Ditemukan')
    await user.click(screen.getByRole('button', { name: 'Kembali ke hasil latihan' }))
    expect(screen.getByTestId('practice-summary')).toBeTruthy()

    // "Ulangi": the user's boxes are cleared and the model is hidden again.
    await user.click(screen.getByRole('button', { name: 'Ulangi' }))
    expect(screen.queryByTestId('practice-summary')).toBeNull()
    expect(viewer.querySelectorAll('[data-testid="gt-box"], [data-testid="model-box"], [data-sentence]')).toHaveLength(0)
    expect(screen.getAllByTestId('practice-status')[0].textContent).toContain('Belum digambar')
  })

  it('"Pakai contoh kasus" fills the image and the whole report', async () => {
    const { user, viewer } = renderPage()
    await waitFor(() => expect(dom.callsTo('/api/practice/cases')).toHaveLength(1))
    await act(async () => dom.callsTo('/api/practice/cases')[0].respond(CASES))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Nomor contoh kasus' }), '1')
    await waitFor(() => expect(dom.callsTo('/api/practice/cases/case_01/image')).toHaveLength(1))
    // The server sends case images as JPEG: the file is named after the content type.
    await act(async () =>
      dom.callsTo('/api/practice/cases/case_01/image')[0].respondWith(
        new Response(new Blob(['jpeg'], { type: 'image/jpeg' }), { headers: { 'content-type': 'image/jpeg' } }),
      ),
    )
    await waitFor(() =>
      expect((screen.getByRole('textbox', { name: /Tempel laporan/ }) as HTMLTextAreaElement).value).toBe('Cardiomegaly.\nAortic elongation.'),
    )
    expect(viewer.textContent).toContain('case_01.jpg')
    expect(viewer.textContent).toContain(PRACTICE_ATTRIBUTION)
  })

  it('without "Coba sendiri" the analysis looks as before', async () => {
    const page = renderPage()
    await page.user.upload(page.fileInput, pngFile('a.png'))
    await page.user.click(screen.getByRole('textbox', { name: /Tempel laporan/ }))
    await page.user.paste(SENTENCES.join('\n'))
    await page.user.click(screen.getByRole('button', { name: 'Analisis' }))
    await waitFor(() => expect(dom.groundCalls()).toHaveLength(1))
    await act(async () => dom.groundCalls()[0].respond(fullResponse()))
    // Verifier on by default: V2 rejected sentence 1 in this response, exactly as without the practice feature.
    await waitFor(() => expect(screen.getByRole('list', { name: 'Hasil per kalimat' }).textContent).toContain('ditolak verifier'))
    expect(screen.queryByTestId('practice-disclaimer')).toBeNull()
    await page.user.click(screen.getByRole('checkbox', { name: VERIFIER_LABEL }))
    expect(screen.getByRole('list', { name: 'Hasil per kalimat' }).textContent).toContain('Ditemukan')
    expect(page.viewer.querySelectorAll('[data-sentence]').length).toBeGreaterThan(0)
  })
})
