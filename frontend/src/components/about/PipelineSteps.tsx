import { ChevronRight } from 'lucide-react'
import { Fragment } from 'react'
import { cn } from '@/lib/utils'

const STEPS = [
  { title: 'Input', body: 'Rontgen dada dan kalimat laporan' },
  { title: 'Pra-pemrosesan', body: 'Terjemahan istilah Indonesia ke Inggris, gambar 8-bit' },
  { title: 'Grounding DINO', body: 'Di-fine-tune pada PadChest-GR', highlight: true },
  { title: 'Cek sisi (E1)', body: 'Kotak di sisi kiri/kanan yang salah diturunkan skornya' },
  { title: 'Verifier BioViL', body: 'Menilai kecocokan kalimat dengan gambar; bisa dimatikan' },
  { title: 'Dua ambang', body: 'Cek keberadaan temuan, lalu pilih box' },
  { title: 'Output', body: 'Box, heatmap, atau "tidak ditemukan"' },
]

/**
 * System pipeline. Stacks vertically (chevrons point down) below the lg breakpoint,
 * and becomes a single row of seven equal cards from lg upward (compact spacing so they fit).
 */
export function PipelineSteps() {
  return (
    <ol className="mx-auto flex max-w-md flex-col items-stretch gap-2 lg:max-w-none lg:flex-row lg:gap-1">
      {STEPS.map((step, i) => (
        <Fragment key={step.title}>
          {i > 0 && (
            <li aria-hidden="true" className="flex justify-center self-center text-text-subtle">
              <ChevronRight className="size-5 rotate-90 lg:size-4 lg:rotate-0" />
            </li>
          )}
          <li
            className={cn(
              'rounded-xl border p-4 lg:min-w-0 lg:flex-1 lg:basis-0 lg:p-3',
              step.highlight ? 'border-accent-border bg-accent-soft text-accent-dark' : 'border-border bg-background',
            )}
          >
            <p className="text-[15px] font-semibold lg:text-sm">{step.title}</p>
            <p
              className={cn(
                'mt-1.5 text-sm leading-normal lg:text-[13px]',
                step.highlight ? 'text-accent-dark' : 'text-text-secondary',
              )}
            >
              {step.body}
            </p>
          </li>
        </Fragment>
      ))}
    </ol>
  )
}
