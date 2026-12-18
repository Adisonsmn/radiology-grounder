import { TriangleAlert } from 'lucide-react'
import { BoxLegend } from '@/components/practice/PracticeBoxes'
import { PracticeSentenceCard } from '@/components/practice/PracticeSentenceCard'
import { primaryButton, secondaryButton } from '@/components/practice/styles'
import type { Analysis } from '@/hooks/useAnalysis'
import type { Practice } from '@/hooks/usePractice'
import {
  ANSWER_KEY_SCOPE,
  NO_CASE_NOTE,
  PRACTICE_ATTRIBUTION,
  PRACTICE_DISCLAIMER,
  practiceSummary,
  summaryText,
} from '@/lib/practice'
import { VERIFIER_HELP, VERIFIER_LABEL } from '@/lib/verifier'

/** Always on top while "Coba sendiri" is on. */
export function PracticeDisclaimer({ showAttribution }: { showAttribution: boolean }) {
  return (
    <div role="note" data-testid="practice-disclaimer" className="flex items-start gap-2.5 rounded-lg border border-warning-border bg-warning-bg px-3.5 py-2.5">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-[18px] flex-none text-warning-icon" />
      <div>
        <p className="text-sm font-semibold text-warning-text">{PRACTICE_DISCLAIMER}</p>
        {showAttribution && <p className="text-xs text-warning-text">{PRACTICE_ATTRIBUTION}</p>}
      </div>
    </div>
  )
}

/** Results area of the report panel while practicing (before and after "Periksa"). */
export function PracticePanel({ analysis: a, practice: p }: { analysis: Analysis; practice: Practice }) {
  const summary = p.result ? practiceSummary(p.result.items) : null
  return (
    <section aria-label="Coba sendiri" className="flex flex-col gap-3">
      <PracticeDisclaimer showAttribution={a.practiceCaseId !== null || a.isCaseImage} />

      {summary ? (
        <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-background px-3.5 py-3">
          <p data-testid="practice-summary" className="text-sm font-semibold text-text">
            {summaryText(summary)}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={p.showNormal} className={secondaryButton.light}>
              Lihat analisis biasa
            </button>
            <button type="button" onClick={p.restart} className={secondaryButton.light}>
              Ulangi
            </button>
          </div>
          <BoxLegend visible={p.visible} onToggle={p.toggleLayer} />
          {a.verifierAvailable && (
            <div className="flex flex-col gap-1">
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  checked={a.verify}
                  onChange={a.toggleVerify}
                  aria-describedby="practice-verifier-help"
                  className="size-4 cursor-pointer accent-accent"
                />
                {VERIFIER_LABEL}
              </label>
              <p id="practice-verifier-help" className="text-xs leading-normal text-text-muted">
                {VERIFIER_HELP}
              </p>
            </div>
          )}
          <p className="text-xs text-text-muted">
            Gambar menampilkan kotak satu kalimat (bernomor). Klik kalimat lain untuk menggantinya, atau klik kalimat
            yang aktif sekali lagi untuk menampilkan semua.
          </p>
        </div>
      ) : (
        <p className="text-sm leading-relaxed text-text-secondary">
          Klik kalimat, lalu seret di gambar untuk menandai area (maksimal 4 kotak per kalimat). Tandai &lsquo;Tidak ada&rsquo;
          bila menurut Anda tidak ada temuan. Hasil model disembunyikan sampai Anda menekan &ldquo;Periksa&rdquo;.{' '}
          {p.modelReady && a.practiceCaseId === null ? NO_CASE_NOTE : ANSWER_KEY_SCOPE}
        </p>
      )}

      <ul aria-label="Kalimat untuk dicoba" className="flex flex-col gap-2.5">
        {a.sentences.slice(0, a.reportCount).map((sentence, i) => (
          <li key={`${i}-${sentence}`}>
            <PracticeSentenceCard index={i} sentence={sentence} practice={p} verify={a.verify} />
          </li>
        ))}
      </ul>

      {!p.result && (
        <>
          {p.checkError && (
            <p role="alert" className="rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger-text">
              {p.checkError.kind === 'network' ? 'Tidak dapat terhubung ke server. Coba lagi.' : p.checkError.message}
            </p>
          )}
          <button type="button" onClick={p.check} disabled={!p.canCheck} className={primaryButton}>
            {p.checking ? 'Memeriksa…' : 'Periksa'}
          </button>
          <p aria-live="polite" className="-mt-1 text-[13px] text-text-muted">
            {!p.modelReady
              ? a.isLoading
                ? 'Model sedang menganalisis; hasilnya disembunyikan. Anda bisa mulai menggambar.'
                : 'Hasil model belum tersedia.'
              : 'Gambar atau tandai minimal satu kalimat, lalu tekan Periksa.'}
          </p>
        </>
      )}
    </section>
  )
}
