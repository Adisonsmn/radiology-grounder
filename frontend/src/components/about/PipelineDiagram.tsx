import { useQuery } from '@tanstack/react-query'
import { ChartColumn, ChevronRight, Cpu, Database, ListChecks, type LucideIcon, ShieldCheck } from 'lucide-react'
import { Fragment } from 'react'
import type { ModelInfo } from '@/lib/api'
import { finalMetrics, formatMetric, PIPELINE_METRIC_COLUMNS, thresholdSummary } from '@/lib/metrics'
import { modelInfoQuery } from '@/lib/queries'
import { cn } from '@/lib/utils'

/** Card text: plain strings, and `{ value }` for a key number (bold, in the phase color). */
type Part = string | { value: string }

/** Numbers read from GET /api/model-info (placeholders while loading). */
interface PipelineData {
  studies: string
  boxes: string
  split: { train: string; val: string; test: string }
  finalLabel: string
  finalStats: { label: string; value: string }[]
}

interface PipelineCard {
  title: string
  body: Part[] | ((d: PipelineData) => Part[])
  /** Label/value grid under the body (phase 5: the final version's test numbers). */
  stats?: (d: PipelineData) => { label: string; value: string }[]
}

type Tone = 1 | 2 | 3 | 4 | 5

interface PipelinePhase {
  title: string
  icon: LucideIcon
  tone: Tone
  badge?: string
  cards: PipelineCard[]
  note?: string
}

/** From the data to the app. Numbers that exist in model info are read from it, never typed here. */
const PHASES: PipelinePhase[] = [
  {
    title: 'Persiapan data',
    icon: Database,
    tone: 1,
    cards: [
      { title: 'PadChest-GR (BIMCV)', body: (d) => [{ value: d.studies }, ' studi, ', { value: d.boxes }, ' kotak dari radiolog'] },
      { title: 'Konversi', body: ['16 → 8-bit, 1.024 px'] },
      {
        title: 'Split per pasien',
        body: (d) => [
          'Tanpa bocor: train ',
          { value: d.split.train },
          ' · val ',
          { value: d.split.val },
          ' · test ',
          { value: d.split.test },
          ' citra',
        ],
      },
    ],
  },
  {
    title: 'Penyusunan query',
    icon: ListChecks,
    tone: 2,
    cards: [
      { title: 'Kalimat positif', body: ['Kalimat laporan + kotaknya'] },
      { title: 'Kalimat negatif (harus ditolak)', body: ['Sisi kiri/kanan ditukar, temuan yang tidak ada, kalimat pasien lain'] },
      {
        title: 'Total query',
        body: ['train ', { value: '7.379' }, ' · val ', { value: '1.402' }, ' · test ', { value: '2.740' }],
      },
    ],
  },
  {
    title: 'Fine-tuning Grounding DINO',
    icon: Cpu,
    tone: 3,
    cards: [
      { title: 'Swin-T, 10 epoch', body: ['Dua fase: Colab, lalu Modal (GPU A100)'] },
      { title: 'Augmentasi', body: ['Flip + tukar kata kiri/kanan, crop aman, brightness'] },
      { title: 'Model terbaik', body: ['Epoch ', { value: '10' }] },
    ],
  },
  {
    title: 'Penyempurnaan keputusan',
    icon: ShieldCheck,
    tone: 4,
    badge: 'Kontribusi utama',
    cards: [
      { title: 'Cek sisi (E1)', body: ['Kotak di sisi yang berlawanan dengan kata kiri/kanan diturunkan skornya'] },
      { title: 'Verifier BioViL', body: ['Model kedua, di-fine-tune untuk menilai kecocokan kalimat dengan citra'] },
      // The running values are in the caption under the diagram (from model info).
      { title: 'Dua ambang', body: ['τp (keberadaan) dan τb (kotak), dikalibrasi di val'] },
    ],
  },
  {
    title: 'Evaluasi & aplikasi',
    icon: ChartColumn,
    tone: 5,
    cards: [
      {
        title: 'Test dikunci (2.740 query)',
        body: (d) => [d.finalLabel],
        stats: (d) => d.finalStats,
      },
      { title: 'Aplikasi web', body: ['React + backend di Modal (GPU T4), ±0,6 dtk per kalimat'] },
    ],
    note: 'Alat bantu edukasi dan riset, bukan alat diagnosis.',
  },
]

/** Full class names per phase color (Tailwind only sees literal class strings). */
const TONES: Record<Tone, { column: string; ink: string; badge: string }> = {
  1: { column: 'border-phase-1-border bg-phase-1-bg', ink: 'text-phase-1-ink', badge: 'border-phase-1-border' },
  2: { column: 'border-phase-2-border bg-phase-2-bg', ink: 'text-phase-2-ink', badge: 'border-phase-2-border' },
  3: { column: 'border-phase-3-border bg-phase-3-bg', ink: 'text-phase-3-ink', badge: 'border-phase-3-border' },
  4: { column: 'border-phase-4-border bg-phase-4-bg', ink: 'text-phase-4-ink', badge: 'border-phase-4-border' },
  5: { column: 'border-phase-5-border bg-phase-5-bg', ink: 'text-phase-5-ink', badge: 'border-phase-5-border' },
}

function pipelineData(info: ModelInfo | undefined): PipelineData {
  const dataset = info?.metrics.dataset
  const studies = dataset && [dataset.train, dataset.val, dataset.test].map((s) => s.studies)
  const total = studies?.every((n) => n != null) ? studies.reduce<number>((a, n) => a + (n ?? 0), 0) : null
  const count = (n: number | null | undefined) => formatMetric(n, '[jumlah]', 'count')
  const final = finalMetrics(info?.metrics.main)
  return {
    studies: count(total),
    boxes: count(info?.metrics.dataset_total_boxes),
    split: { train: count(dataset?.train.studies), val: count(dataset?.val.studies), test: count(dataset?.test.studies) },
    finalLabel: final.label,
    finalStats: PIPELINE_METRIC_COLUMNS.map((col) => ({
      label: col.label,
      value: formatMetric(final.values?.[col.key], '[nilai]', 'score'),
    })),
  }
}

function Text({ parts, ink }: { parts: Part[]; ink: string }) {
  return parts.map((part, i) =>
    typeof part === 'string' ? (
      <Fragment key={i}>{part}</Fragment>
    ) : (
      <strong key={i} className={cn('font-semibold', ink)}>
        {part.value}
      </strong>
    ),
  )
}

/**
 * "Alur sistem": five phases from the data to the app. One row of colored columns with arrows from lg;
 * below that the columns stack and the arrows point down. The running thresholds follow as one caption line.
 */
export function PipelineDiagram() {
  const info = useQuery(modelInfoQuery).data
  const data = pipelineData(info)
  return (
    <>
      <ol
        aria-label="Lima fase, dari data sampai aplikasi"
        className="mx-auto flex max-w-md flex-col gap-2 lg:max-w-none lg:flex-row lg:gap-1.5"
      >
        {PHASES.map((phase, i) => {
          const tone = TONES[phase.tone]
          const Icon = phase.icon
          return (
            <Fragment key={phase.title}>
              {i > 0 && (
                <li aria-hidden="true" className="flex justify-center self-center text-text-subtle">
                  <ChevronRight className="size-5 rotate-90 lg:size-4 lg:rotate-0" />
                </li>
              )}
              <li
                data-testid="pipeline-phase"
                className={cn('flex flex-col gap-2.5 rounded-xl border p-3 lg:min-w-0 lg:flex-1 lg:basis-0', tone.column)}
              >
                <h3 className={cn('text-sm leading-snug font-semibold', tone.ink)}>
                  <span className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase">
                    <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                    Fase {i + 1}
                  </span>{' '}
                  {phase.title}
                </h3>
                {phase.badge && (
                  <span
                    className={cn(
                      'self-start rounded-full border bg-background px-2 py-0.5 text-[11px] font-semibold',
                      tone.ink,
                      tone.badge,
                    )}
                  >
                    {phase.badge}
                  </span>
                )}
                <ul className="flex flex-col gap-2">
                  {phase.cards.map((card) => {
                    const parts = typeof card.body === 'function' ? card.body(data) : card.body
                    return (
                      <li key={card.title} className="rounded-lg bg-background p-2.5 shadow-xs">
                        <p className="text-[13px] leading-snug font-semibold text-text">{card.title}</p>
                        <p className="mt-0.5 text-xs leading-snug text-text-secondary">
                          <Text parts={parts} ink={tone.ink} />
                        </p>
                        {card.stats && (
                          <dl className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1">
                            {card.stats(data).map((stat) => (
                              <div key={stat.label} className="min-w-0">
                                <dt className="text-[11px] leading-tight text-text-muted">{stat.label}</dt>
                                <dd className={cn('text-sm font-semibold tabular-nums', tone.ink)}>{stat.value}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {phase.note && <p className="mt-auto text-[11px] leading-snug text-text-muted">{phase.note}</p>}
              </li>
            </Fragment>
          )
        })}
      </ol>
      <p className="mx-auto mt-3 max-w-[760px] text-center text-[13px] leading-relaxed text-text-muted">
        {thresholdSummary(info?.thresholds)}
      </p>
    </>
  )
}
