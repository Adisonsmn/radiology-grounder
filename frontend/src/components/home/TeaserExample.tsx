import { SampleCredit } from '@/components/analyze/SampleCredit'
import type { ImageInfo, SentenceResult } from '@/lib/api'
import { boxColorVar, boxToPercent } from '@/lib/boxes'
import { formatScore } from '@/lib/format'
import { TEASER_IMAGE_URL } from '@/lib/sample'
import { cn } from '@/lib/utils'

/*
 * Static example result on the openly licensed sample image (public/sample/cardiomegaly.png,
 * never a PadChest-GR image). IMAGE and RESULTS are copied verbatim from a real POST /api/ground
 * response of the deployed model for SAMPLE_REPORT on this image (2026-12-03). Do not edit the
 * numbers by hand: rerun the model and paste its response instead.
 */

const IMAGE: ImageInfo = { width: 818, height: 1024, preview_url: null }

const RESULTS: SentenceResult[] = [
  {
    sentence: 'Tampak kardiomegali.',
    query_en: 'cardiomegaly',
    found: true,
    presence_score: 0.6548947095870972,
    boxes: [{ x1: 247.1, y1: 410.6, x2: 736.2, y2: 785.8, score: 0.6548947095870972 }],
    side_check: null,
    verifier: null,
  },
  {
    sentence: 'Tidak tampak pneumotoraks.',
    query_en: 'no pneumothorax',
    found: false,
    presence_score: 0.0017007222631946206,
    boxes: [],
    side_check: null,
    verifier: null,
  },
  {
    sentence: 'Tidak tampak efusi pleura.',
    query_en: 'no pleural effusion',
    found: false,
    presence_score: 0.13753245770931244,
    boxes: [],
    side_check: null,
    verifier: null,
  },
]

/** Same wording as the sentence cards on /analyze. */
function status(r: SentenceResult): string {
  if (r.found && r.boxes.length > 0) {
    const best = Math.max(...r.boxes.map((b) => b.score))
    return `Ditemukan · skor box ${formatScore(best)}`
  }
  return `Tidak ditemukan · skor keberadaan ${formatScore(r.presence_score)}`
}

export function TeaserExample() {
  return (
    <div className="flex flex-wrap overflow-hidden rounded-xl border border-border">
      <figure className="flex flex-[1_1_380px] flex-col items-center justify-center gap-3 bg-viewer-bg p-5">
        <p className="self-start text-xs text-viewer-text-muted">Contoh keluaran model</p>
        <div className="relative w-full max-w-[300px]">
          <img
            src={TEASER_IMAGE_URL}
            width={IMAGE.width}
            height={IMAGE.height}
            alt="Contoh keluaran model pada rontgen dada PA dengan jantung membesar: kotak 1 menandai kardiomegali."
            className="block h-auto w-full rounded-md select-none"
            draggable={false}
          />
          {RESULTS.flatMap((r, i) =>
            r.found
              ? r.boxes.map((b, j) => (
                  <div key={`${i}-${j}`} aria-hidden="true" className="absolute" style={boxToPercent(b, IMAGE)}>
                    <div className="size-full rounded border-[2.5px]" style={{ borderColor: boxColorVar(i) }} />
                    <span
                      className="absolute -top-[22px] left-0 rounded px-1.5 py-0.5 text-xs leading-none font-semibold text-box-label-ink"
                      style={{ backgroundColor: boxColorVar(i) }}
                    >
                      {i + 1}
                    </span>
                  </div>
                ))
              : [],
          )}
        </div>
        <figcaption>
          <SampleCredit />
        </figcaption>
      </figure>

      <div className="flex flex-[1_1_320px] flex-col gap-3.5 bg-surface-muted p-6 sm:p-7">
        <p className="text-[13px] font-semibold tracking-[0.6px] text-text-muted uppercase">Laporan radiologi</p>
        <ul className="flex flex-col gap-3.5">
          {RESULTS.map((r, i) => (
            <li
              key={r.sentence}
              className={cn(
                'flex items-start gap-3 rounded-lg border bg-background p-3.5',
                r.found ? 'border-border' : 'border-dashed border-border-strong',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-[5px] size-3 flex-none rounded-[3px]',
                  !r.found && 'border-[1.5px] border-text-subtle',
                )}
                style={r.found ? { backgroundColor: boxColorVar(i) } : undefined}
              />
              <div>
                <p className="text-[15px] leading-normal text-text">{r.sentence}</p>
                <p className={cn('mt-1 text-[13px]', r.found ? 'text-accent' : 'text-text-muted')}>{status(r)}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
