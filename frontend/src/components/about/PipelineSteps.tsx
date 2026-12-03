import { ChevronRight } from 'lucide-react'
import { Fragment } from 'react'
import { cn } from '@/lib/utils'

const STEPS = [
  { title: 'Input', body: 'Rontgen dada dan kalimat laporan' },
  { title: 'Pra-pemrosesan', body: 'Resize gambar, istilah Indonesia ke Inggris' },
  { title: 'Grounding DINO', body: 'Di-fine-tune pada PadChest-GR', highlight: true },
  { title: 'Dua ambang', body: 'Cek keberadaan temuan, lalu pilih box' },
  { title: 'Output', body: 'Box, heatmap, atau "tidak ditemukan"' },
]

/**
 * System pipeline. Stacks vertically (chevrons point down) below the lg breakpoint,
 * and becomes a single row of five equal cards from lg upward.
 */
export function PipelineSteps() {
  return (
    <ol className="mx-auto flex max-w-md flex-col items-stretch gap-2 lg:max-w-none lg:flex-row">
      {STEPS.map((step, i) => (
        <Fragment key={step.title}>
          {i > 0 && (
            <li aria-hidden="true" className="flex justify-center self-center text-text-subtle">
              <ChevronRight className="size-5 rotate-90 lg:rotate-0" />
            </li>
          )}
          <li
            className={cn(
              'rounded-xl border p-4 lg:flex-1 lg:basis-0',
              step.highlight ? 'border-accent-border bg-accent-soft text-accent-dark' : 'border-border bg-background',
            )}
          >
            <p className="text-[15px] font-semibold">{step.title}</p>
            <p className={cn('mt-1.5 text-sm leading-normal', step.highlight ? 'text-accent-dark' : 'text-text-secondary')}>
              {step.body}
            </p>
          </li>
        </Fragment>
      ))}
    </ol>
  )
}
