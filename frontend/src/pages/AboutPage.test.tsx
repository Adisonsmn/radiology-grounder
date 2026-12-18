// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { MethodMetrics, ModelInfo } from '@/lib/api'
import { formatMetric, PIPELINE_METRIC_COLUMNS } from '@/lib/metrics'
import { AboutPage } from '@/pages/AboutPage'
import { setupDom } from '@/test/dom'

const method = (values: Partial<MethodMetrics> = {}): MethodMetrics => ({
  ap50: null,
  ap50_95: null,
  acc1: null,
  miou: null,
  abstain_acc: null,
  auroc: null,
  ...values,
})
const effect = {
  hallucinations: null,
  other_patient_found: null,
  other_patient_reject: null,
  wrong_side_reject: null,
  auroc: null,
  auroc_other_patient: null,
  f1: null,
  positives_detected: null,
}

// Model info as the deployed model sends it (E1 + verifier), trimmed to what the page reads.
const INFO: ModelInfo = {
  version: 'ft_tiny + E1 + verifier BioViL',
  backbone: 'Swin-T',
  updated: '2026-12-18',
  metrics: {
    main: {
      ours: method({ ap50: 0.477, acc1: 0.544, miou: 0.445, abstain_acc: 0.736, auroc: 0.854 }),
      ours_verifier: method({ ap50: 0.477, acc1: 0.544, miou: 0.441, abstain_acc: 0.83, auroc: 0.893 }),
      zero_shot: method({ ap50: 0.006 }),
      medrpg: method(),
    },
    dataset: {
      train: { studies: 3185, sentences: 7315, boxes: null },
      val: { studies: 455, sentences: 1052, boxes: null },
      test: { studies: 915, sentences: 2112, boxes: null },
    },
    per_finding_ap50: {},
    location: {
      original_acc1: null,
      swapped_moved: null,
      zero_shot_swapped_moved: null,
      neg_side_nacc: 0.818,
      neg_side_auroc: 0.904,
    },
    zero_shot_note: null,
    dataset_total_boxes: 7733,
    source: null,
    verifier: { e1: effect, v2: effect, negatives: null, source: null },
  },
  thresholds: { tau_p: 0.245, tau_b: 0.3, side_gating: true, verifier: { beta: 0.5, tau_p: 0.1776, tau_b: 0.25 } },
}

const PHASES = [
  'Fase 1 Persiapan data',
  'Fase 2 Penyusunan query',
  'Fase 3 Fine-tuning Grounding DINO',
  'Fase 4 Penyempurnaan keputusan',
  'Fase 5 Evaluasi & aplikasi',
]

describe('AboutPage: "Alur sistem" pipeline', () => {
  const dom = setupDom()

  async function renderWith(info: ModelInfo) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <AboutPage />
        </TooltipProvider>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(dom.callsTo('/api/model-info')).toHaveLength(1))
    dom.callsTo('/api/model-info')[0].respond(info)
    const diagram = screen.getByRole('list', { name: 'Lima fase, dari data sampai aplikasi' })
    await waitFor(() => expect(diagram.textContent).toContain('4.555'))
    return { diagram, phases: within(diagram).getAllByTestId('pipeline-phase') }
  }

  /** Value under each label of the phase-5 grid. */
  const stats = (phase: HTMLElement) =>
    Object.fromEntries(
      within(phase)
        .getAllByRole('definition')
        .map((dd) => [dd.previousElementSibling!.textContent, dd.textContent]),
    )

  it('shows the five phases with the numbers from model info', async () => {
    const { diagram, phases } = await renderWith(INFO)
    expect(within(diagram).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(PHASES)
    expect(phases).toHaveLength(5)
    // Phase 1 from the dataset counts; phase 4 is marked as the main contribution.
    expect(phases[0].textContent).toContain('4.555 studi, 7.733 kotak dari radiolog')
    expect(phases[0].textContent).toContain('train 3.185 · val 455 · test 915 citra')
    expect(within(phases[3]).getByText('Kontribusi utama')).toBeTruthy()
    // Phase 5 = the final version's row of the evaluation table (E1 + verifier).
    const v2 = INFO.metrics.main.ours_verifier
    expect(stats(phases[4])).toEqual(
      Object.fromEntries(PIPELINE_METRIC_COLUMNS.map((c) => [c.label, formatMetric(v2[c.key], '', 'score')])),
    )
    expect(stats(phases[4])).toEqual({ AP50: '0,477', 'Acc@1': '0,544', AUROC: '0,893', 'Akurasi abstain': '0,830' })
    expect(phases[4].textContent).toContain('Versi final (E1 + verifier)')
    expect(phases[4].textContent).toContain('Alat bantu edukasi dan riset, bukan alat diagnosis.')
  })

  it('keeps the thresholds as one caption line and drops the old diagram and paragraph', async () => {
    const { diagram } = await renderWith(INFO)
    const caption = diagram.nextElementSibling!
    expect(caption.textContent).toBe(
      'Ambang yang berjalan: tanpa verifier τp 0,245 dan τb 0,300; dengan verifier τp 0,178 dan τb 0,250 (skor keberadaan dikalikan v^β).',
    )
    expect(screen.queryByText(/Pra-pemrosesan/)).toBeNull()
    expect(screen.queryByText(/Ambang keberadaan memutuskan/)).toBeNull()
  })

  it('shows the running E1 numbers when the verifier is not loaded', async () => {
    const e1Only: ModelInfo = {
      ...INFO,
      metrics: { ...INFO.metrics, main: { ...INFO.metrics.main, ours_verifier: method() } },
      thresholds: { ...INFO.thresholds, verifier: null },
    }
    const { phases } = await renderWith(e1Only)
    expect(stats(phases[4]).AUROC).toBe('0,854')
    expect(phases[4].textContent).toContain('Versi yang berjalan')
  })
})
