import { SampleCredit } from '@/components/analyze/SampleCredit'
import type { ImageInfo, SentenceResult } from '@/lib/api'
import { boxColorVar, boxToPercent } from '@/lib/boxes'
import { formatScore } from '@/lib/format'
import { resultScore } from '@/lib/scores'
import { TEASER_IMAGE_URL } from '@/lib/sample'
import { cn } from '@/lib/utils'
import { shownResult, verifierNote, verifierNoteText } from '@/lib/verifier'

/*
 * Static example result on the openly licensed sample image (public/sample/cardiomegaly.png,
 * never a PadChest-GR image). IMAGE and RESULTS are copied verbatim from a real POST /api/ground
 * response of the deployed model (E1 + verifier BioViL) for SAMPLE_REPORT on this image (2026-12-18).
 * Do not edit the numbers by hand: rerun the model and paste its response instead.
 */

const IMAGE: ImageInfo = { width: 818, height: 1024, preview_url: null }

const RESULTS: SentenceResult[] = [
  {
    sentence: 'Tampak kardiomegali.',
    query_en: 'cardiomegaly',
    found: true,
    presence_score: 0.6566582322120667,
    boxes: [
      {
        x1: 247.0,
        y1: 410.6,
        x2: 736.2,
        y2: 786.1,
        score: 0.6566582322120667
      }
    ],
    side_check: null,
    verifier: {
      v: 0.7273572683334351,
      found: true,
      presence_score: 0.5600325693975076,
      boxes: [
        {
          x1: 247.0,
          y1: 410.6,
          x2: 736.2,
          y2: 786.1,
          score: 0.6566582322120667
        }
      ]
    }
  },
  {
    sentence: 'Tidak tampak pneumotoraks.',
    query_en: 'no pneumothorax',
    found: false,
    presence_score: 0.0018102108733728528,
    boxes: [],
    side_check: null,
    verifier: {
      v: 0.15981866419315338,
      found: false,
      presence_score: 0.0007236739129626699,
      boxes: []
    }
  },
  {
    sentence: 'Tidak tampak efusi pleura.',
    query_en: 'no pleural effusion',
    found: false,
    presence_score: 0.13846178352832794,
    boxes: [],
    side_check: null,
    verifier: {
      v: 0.08273066580295563,
      found: false,
      presence_score: 0.03982567828911788,
      boxes: []
    }
  }
]

/** What /analyze shows by default: the verifier's decision ("Verifikasi temuan" is on). */
const SHOWN = RESULTS.map((r) => shownResult(r, true)!)

/** Same wording as the sentence cards on /analyze. */
function status(r: SentenceResult): string {
  const { kind, value } = resultScore(r)
  const areas = r.found && r.boxes.length > 1 ? ` · ${r.boxes.length} area` : ''
  return `${r.found ? `Ditemukan${areas}` : 'Tidak ditemukan'} · skor ${kind} ${formatScore(value)}`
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
          {SHOWN.flatMap((r, i) =>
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
          {SHOWN.map((r, i) => (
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
                {/* Same note as the cards: v of the original result (rejected = E1 found it, V2 did not). */}
                <p className="mt-0.5 text-xs text-text-muted">
                  {verifierNoteText(verifierNote(RESULTS[i], true)!)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
