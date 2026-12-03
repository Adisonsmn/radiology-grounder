import { SampleCredit } from '@/components/analyze/SampleCredit'
import { TEASER_IMAGE_URL } from '@/lib/sample'
import { cn } from '@/lib/utils'

/*
 * Static example result on the openly licensed sample image (public/sample/cardiomegaly.png,
 * never a PadChest-GR image). Boxes and statuses are copied from a real run of the deployed
 * model on this image with the "Coba contoh" report (boxes in % of the image size), including its
 * mistakes: the costophrenic sentence is "found" just above the threshold, with a box on the heart border.
 */

interface Box {
  x1: number
  y1: number
  x2: number
  y2: number
}

interface TeaserSentence {
  text: string
  status: string
  /** Tailwind classes for the color swatch (same color order as /analyze). */
  swatch: string
  found: boolean
  box?: { rect: Box; border: string; label: string; labelClass: string }
}

const SENTENCES: TeaserSentence[] = [
  {
    text: 'Tampak kardiomegali.',
    status: 'Ditemukan · skor box 0,65',
    swatch: 'bg-box-1',
    found: true,
    box: {
      rect: { x1: 30, y1: 40, x2: 90, y2: 77 },
      border: 'border-box-1',
      label: '1',
      labelClass: 'bg-box-1 text-box-1-ink',
    },
  },
  {
    text: 'Tidak tampak pneumotoraks.',
    status: 'Tidak ditemukan · skor keberadaan 0,00',
    swatch: 'border-[1.5px] border-text-subtle',
    found: false,
  },
  {
    text: 'Sinus kostofrenikus kanan kiri tajam.',
    status: 'Ditemukan · skor box 0,25',
    swatch: 'bg-box-3',
    found: true,
    box: {
      rect: { x1: 29, y1: 40, x2: 42, y2: 67 },
      border: 'border-box-3',
      label: '3',
      labelClass: 'bg-box-3 text-box-label-ink',
    },
  },
]

const percent = (rect: Box) => ({
  left: `${rect.x1}%`,
  top: `${rect.y1}%`,
  width: `${rect.x2 - rect.x1}%`,
  height: `${rect.y2 - rect.y1}%`,
})

export function TeaserExample() {
  return (
    <div className="flex flex-wrap overflow-hidden rounded-xl border border-border">
      <figure className="flex flex-[1_1_380px] flex-col items-center justify-center gap-3 bg-viewer-bg p-5">
        <div className="relative w-full max-w-[300px]">
          <img
            src={TEASER_IMAGE_URL}
            width={818}
            height={1024}
            alt="Contoh hasil pada rontgen dada PA dengan jantung membesar: kotak 1 menandai kardiomegali, kotak 3 menandai kalimat sinus kostofrenikus."
            className="block h-auto w-full rounded-md select-none"
            draggable={false}
          />
          {SENTENCES.map(
            (s) =>
              s.box && (
                <div key={s.text} aria-hidden="true" className="absolute" style={percent(s.box.rect)}>
                  <div className={cn('size-full rounded border-[2.5px]', s.box.border)} />
                  <span
                    className={cn(
                      'absolute -top-[22px] left-0 rounded px-1.5 py-0.5 text-xs leading-none font-semibold',
                      s.box.labelClass,
                    )}
                  >
                    {s.box.label}
                  </span>
                </div>
              ),
          )}
        </div>
        <figcaption>
          <SampleCredit />
        </figcaption>
      </figure>

      <div className="flex flex-[1_1_320px] flex-col gap-3.5 bg-surface-muted p-6 sm:p-7">
        <p className="text-[13px] font-semibold tracking-[0.6px] text-text-muted uppercase">Laporan radiologi</p>
        <ul className="flex flex-col gap-3.5">
          {SENTENCES.map((s) => (
            <li
              key={s.text}
              className={cn(
                'flex items-start gap-3 rounded-lg border bg-background p-3.5',
                s.found ? 'border-border' : 'border-dashed border-border-strong',
              )}
            >
              <span aria-hidden="true" className={cn('mt-[5px] size-3 flex-none rounded-[3px]', s.swatch)} />
              <div>
                <p className="text-[15px] leading-normal text-text">{s.text}</p>
                <p className={cn('mt-1 text-[13px]', s.found ? 'text-accent' : 'text-text-muted')}>{s.status}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
