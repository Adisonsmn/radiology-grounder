import { ErrorAlert } from '@/components/analyze/ErrorAlert'
import { PhraseSearch } from '@/components/analyze/PhraseSearch'
import { SentenceCard } from '@/components/analyze/SentenceCard'
import { CasePicker } from '@/components/practice/CasePicker'
import { PracticeDisclaimer, PracticePanel } from '@/components/practice/PracticePanel'
import { Textarea } from '@/components/ui/textarea'
import type { Analysis } from '@/hooks/useAnalysis'
import type { Practice } from '@/hooks/usePractice'
import { sentenceHint } from '@/lib/splitSentences'
import { ANSWER_KEY_SCOPE } from '@/lib/practice'
import { cn } from '@/lib/utils'
import { VERIFIER_HELP, VERIFIER_LABEL } from '@/lib/verifier'

interface ReportPanelProps {
  analysis: Analysis
  /** Opens the file picker to replace the current image. */
  onReplaceImage: () => void
  /** "Coba sendiri" (optional: without it the panel is the plain analysis panel). */
  practice?: Practice
}

const secondaryButton =
  'inline-flex min-h-9 items-center rounded-lg border border-control-border bg-background px-3 text-[13px] text-text transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

const primaryButton =
  'min-h-11 rounded-[10px] bg-accent text-[15px] font-semibold text-accent-foreground transition-colors hover:bg-accent-dark disabled:cursor-not-allowed disabled:bg-control-disabled disabled:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

export function ReportPanel({ analysis: a, onReplaceImage, practice }: ReportPanelProps) {
  const editing = a.mode === 'edit'
  const hasAnswers = a.results.some((r) => r !== undefined)
  const helpId = 'report-help'

  return (
    <aside
      aria-labelledby="report-heading"
      // relative: absolutely positioned children (sr-only labels) stay inside the panel's scroll area
      // instead of stretching the page in a short window.
      className="relative flex flex-col gap-4 border-t border-border bg-surface-muted p-6 lg:w-[400px] lg:flex-none lg:overflow-y-auto lg:border-t-0 lg:border-l"
    >
      {a.error && <ErrorAlert error={a.error} onRetry={a.retry} />}

      <div className="flex items-center justify-between gap-3">
        <h2 id="report-heading" className="text-lg font-semibold text-text">
          Laporan radiologi
        </h2>
        {editing && a.file && (
          <button
            type="button"
            onClick={onReplaceImage}
            title="Pilih gambar lain. Laporan dipertahankan."
            className={secondaryButton}
          >
            Ganti gambar <span className="sr-only">(laporan dipertahankan)</span>
          </button>
        )}
        {!editing && (
          <button type="button" onClick={a.editReport} disabled={a.isLoading} className={secondaryButton}>
            Edit laporan
          </button>
        )}
      </div>

      {a.file && a.fileError && (
        <p role="alert" className="-mt-2 rounded-lg bg-danger-bg px-3 py-2 text-sm text-danger-text">
          {a.fileError}
        </p>
      )}

      {editing ? (
        <>
          {practice && <CasePicker onPick={a.loadCase} />}
          <label htmlFor="report" className="text-sm leading-normal text-text-secondary">
            Tempel laporan (Bahasa Indonesia atau Inggris). Setiap kalimat akan dianalisis terpisah.
          </label>
          <Textarea
            id="report"
            rows={9}
            value={a.reportText}
            onChange={(e) => a.setReportText(e.target.value)}
            aria-describedby={helpId}
            placeholder="Contoh: Terdapat efusi pleura minimal di basal paru kiri. Kardiomegali ringan. Tidak tampak pneumotoraks."
            className="field-sizing-fixed min-h-[220px] resize-y rounded-[10px] border-control-border bg-background px-3.5 py-3 text-[15px] leading-[1.6] md:text-[15px]"
          />
          {practice ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <button type="button" onClick={a.analyze} disabled={a.reportProblem !== null} className={cn(primaryButton, 'flex-1')}>
                  {practice.enabled ? 'Mulai latihan' : 'Analisis'}
                </button>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-text" title="Hasil model disembunyikan sampai Anda memeriksa">
                  <input
                    type="checkbox"
                    checked={practice.enabled}
                    onChange={practice.toggleEnabled}
                    aria-describedby="practice-toggle-help"
                    className="size-4 cursor-pointer accent-accent"
                  />
                  Coba sendiri
                </label>
              </div>
              {practice.enabled && (
                <>
                  <p id="practice-toggle-help" className="text-[13px] text-text-muted">
                    Hasil model disembunyikan. Langkah: (1) klik Mulai latihan, (2) klik salah satu kalimat di panel ini, (3) seret di gambar untuk menggambar kotak, (4) tekan Periksa. {ANSWER_KEY_SCOPE}
                  </p>
                  <PracticeDisclaimer showAttribution={a.isCaseImage} />
                </>
              )}
            </div>
          ) : (
            <button type="button" onClick={a.analyze} disabled={a.reportProblem !== null} className={primaryButton}>
              Analisis
            </button>
          )}
          <p id={helpId} aria-live="polite" className="-mt-1.5 text-[13px] text-text-muted">
            {sentenceHint(a.draftSentences.length, a.reportProblem, a.file !== null)}
          </p>
        </>
      ) : practice && (practice.hiding || practice.reviewing) ? (
        <PracticePanel analysis={a} practice={practice} />
      ) : (
        <>
          {practice?.showingNormal && (
            <button type="button" onClick={practice.showPractice} className={cn(secondaryButton, 'w-fit')}>
              Kembali ke hasil latihan
            </button>
          )}
          {a.verifierAvailable && (
            <div className="flex flex-col gap-1">
              <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  checked={a.verify}
                  onChange={a.toggleVerify}
                  aria-describedby="verifier-help"
                  className="size-4 cursor-pointer accent-accent"
                />
                {VERIFIER_LABEL}
              </label>
              <p id="verifier-help" className="text-xs leading-normal text-text-muted">
                {VERIFIER_HELP}
              </p>
            </div>
          )}

          <ul aria-label="Hasil per kalimat" className="flex flex-col gap-2.5">
            {a.sentences.map((sentence, i) => (
              <li key={`${i}-${sentence}`}>
                <SentenceCard
                  index={i}
                  sentence={sentence}
                  result={a.results[i]}
                  state={a.cardState(i)}
                  active={a.activeIndex === i}
                  onSelect={() => a.selectSentence(i)}
                  verifier={a.verifierNote(i)}
                />
              </li>
            ))}
          </ul>

          {a.isLoading && a.pendingKind === 'report' && (
            <button type="button" disabled className={primaryButton}>
              Memproses…
            </button>
          )}
          {hasAnswers && (
            <PhraseSearch
              onSearch={a.searchPhrase}
              disabled={a.isLoading}
              searching={a.isLoading && a.pendingKind === 'phrase'}
            />
          )}
        </>
      )}
    </aside>
  )
}
