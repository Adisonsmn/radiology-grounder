import { cn } from '@/lib/utils'

/*
 * Static illustration of a grounding result. Uses a drawn placeholder instead of a
 * real X-ray: PadChest-GR images must not be shown. Replace the silhouette with an
 * openly licensed sample from `public/sample/` once one is available.
 */

interface TeaserSentence {
  text: string
  status: string
  /** Tailwind classes for the color swatch. */
  swatch: string
  /** Tailwind class for the status line color. */
  statusColor: string
  found: boolean
}

const SENTENCES: TeaserSentence[] = [
  {
    text: 'Terdapat efusi pleura minimal di basal paru kiri.',
    status: 'Ditemukan · 1 area',
    swatch: 'bg-box-1',
    statusColor: 'text-accent',
    found: true,
  },
  {
    text: 'Kardiomegali ringan.',
    status: 'Ditemukan · 1 area',
    swatch: 'bg-box-2',
    statusColor: 'text-box-2-text',
    found: true,
  },
  {
    text: 'Tidak tampak pneumotoraks.',
    status: 'Tidak ditemukan di gambar',
    swatch: 'border-[1.5px] border-text-subtle',
    statusColor: 'text-text-muted',
    found: false,
  },
]

export function TeaserExample() {
  return (
    <div className="flex flex-wrap overflow-hidden rounded-xl border border-border">
      <div
        role="img"
        aria-label="Ilustrasi contoh hasil: kotak oranye menandai kardiomegali ringan di tengah dada, kotak biru kehijauan menandai efusi pleura di basal paru kiri."
        className="relative flex min-h-[320px] flex-[1_1_380px] items-end justify-center bg-viewer-bg p-5 sm:min-h-[420px]"
      >
        {/* Chest silhouette placeholder */}
        <div aria-hidden="true" className="absolute top-[12%] left-[22%] h-[74%] w-[56%] rounded-[45%_45%_18%_18%] bg-viewer-placeholder" />

        <div aria-hidden="true" className="absolute top-[40%] left-[37%] h-[30%] w-[30%] rounded border-[2.5px] border-box-2" />
        <span
          aria-hidden="true"
          className="absolute top-[calc(40%-24px)] left-[37%] rounded bg-box-2 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-box-2-ink"
        >
          Kardiomegali ringan
        </span>

        <div aria-hidden="true" className="absolute top-[64%] left-[60%] h-[16%] w-[16%] rounded border-[2.5px] border-box-1" />
        <span
          aria-hidden="true"
          className="absolute top-[calc(80%+6px)] left-[60%] rounded bg-box-1 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-box-1-ink"
        >
          Efusi pleura kiri
        </span>

        <span className="relative text-xs text-viewer-text-muted">[Ganti dengan rontgen dada berlisensi terbuka]</span>
      </div>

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
                <p className={cn('mt-1 text-[13px]', s.statusColor)}>{s.status}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
