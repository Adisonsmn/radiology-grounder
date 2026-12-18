/**
 * Content of the PDF report, without jsPDF (kept small and unit-tested). The layout lives in
 * pdfDocument.ts, which is only loaded when "Unduh PDF" is clicked.
 * Never put the original file name or any image metadata in here.
 */
import type { ModelInfo, SentenceResult } from '@/lib/api'
import { formatScore, formatScore3 } from '@/lib/format'
import { SAMPLE_CREDIT } from '@/lib/sample'
import { resultScore } from '@/lib/scores'
import { activeThresholds, shownResult, verifierModeText, verifierNote, verifierNoteText } from '@/lib/verifier'

export const REPORT_TITLE = 'Radiology Report Grounder'
export const REPORT_SUBTITLE = 'Laporan hasil grounding'
export const DISCLAIMER = 'Alat bantu edukasi dan riset, bukan alat diagnosis.'
export const WATERMARK = 'EDUKASI & RISET · BUKAN UNTUK DIAGNOSIS'
export const EXTRA_PHRASE_NOTE = '(frasa tambahan)'
const DASH = '–'

export interface ReportRow {
  /** 1-based, same number as the box label on the image and the card in the UI. */
  number: number
  /** Index into the box color cycle (same as the UI). */
  colorIndex: number
  sentence: string
  /** Added with "Cari frasa lain" after the report was analyzed. */
  extraPhrase: boolean
  queryEn: string
  status: 'Ditemukan' | 'Tidak ditemukan' | 'Belum dianalisis'
  /** Boxes drawn on the image: colored number chip like the UI. */
  found: boolean
  /** "skor box" / "skor keberadaan", or "" when there is no result. */
  scoreLabel: string
  /** 3 decimals, Indonesian format ("0,655"), or "–". */
  score: string
  boxCount: string
  /** Verification on: "kecocokan v = 0,470" (+ " · ditolak verifier"), else "". */
  verifierNote: string
}

/** Which decision the report shows (the "Verifikasi temuan (BioViL)" checkbox). */
export interface VerificationState {
  /** The server sent V2 decisions (verifier loaded). */
  available: boolean
  /** The checkbox is on. */
  enabled: boolean
}

/**
 * One row per card, in the UI order: the report sentences first, then the extra phrases.
 * `reportCount` = number of sentences of the analyzed report (the rest are extra phrases).
 * `results` are the server's results; `verify` picks the V2 decision where there is one (as in the UI).
 */
export function buildReportRows(
  sentences: string[],
  results: (SentenceResult | undefined)[],
  reportCount: number,
  verify = false,
): ReportRow[] {
  return sentences.map((sentence, i) => {
    const result = shownResult(results[i], verify)
    const note = verifierNote(results[i], verify)
    const base = { number: i + 1, colorIndex: i, sentence, extraPhrase: i >= reportCount }
    if (!result) {
      return {
        ...base,
        queryEn: DASH,
        status: 'Belum dianalisis',
        found: false,
        scoreLabel: '',
        score: DASH,
        boxCount: DASH,
        verifierNote: '',
      }
    }
    const { kind, value } = resultScore(result)
    return {
      ...base,
      queryEn: result.query_en || DASH,
      status: result.found ? 'Ditemukan' : 'Tidak ditemukan',
      found: result.found && result.boxes.length > 0,
      scoreLabel: `skor ${kind}`,
      score: formatScore3(value),
      boxCount: String(result.boxes.length),
      verifierNote: note ? verifierNoteText(note, formatScore3) : '',
    }
  })
}

const pad = (n: number) => String(n).padStart(2, '0')

/** radiology-grounding-YYYYMMDD-HHmm.pdf in local time. */
export function pdfFileName(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
  return `radiology-grounding-${day}-${pad(date.getHours())}${pad(date.getMinutes())}.pdf`
}

/** "4 Desember 2026 pukul 00.31 WIB" (local date-time, with the zone so the reader knows which). */
export function formatReportDate(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short', timeZone }).format(date) +
    ` ${zoneName(date, timeZone)}`
}

function zoneName(date: Date, timeZone?: string): string {
  const part = new Intl.DateTimeFormat('id-ID', { timeZoneName: 'short', timeZone })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName')
  return part?.value ?? ''
}

/**
 * Header lines under the title. Unknown values (model info not loaded, mock mode) say so.
 * With the verifier available, a line says whether its decisions are shown, and the thresholds are
 * the ones behind the shown decisions (V2's while verifying).
 */
export function headerLines(
  info: ModelInfo | undefined,
  date: Date,
  timeZone?: string,
  verification: VerificationState = { available: false, enabled: false },
): string[] {
  const model = info ? `${info.version} · ${info.backbone}` : 'tidak tersedia'
  const verifying = verification.available && verification.enabled
  const t = activeThresholds(info, verifying)
  const thresholds = !t
    ? 'Ambang: tidak tersedia'
    : `Ambang: τp = ${formatScore3(t.tauP)} (ditemukan bila skor keberadaan ≥ τp) · ` +
      `τb = ${formatScore3(t.tauB)} (box ditampilkan bila skor box ≥ τb)` +
      (t.beta != null ? ` · β = ${formatScore(t.beta)}` : '')
  const lines = [`Dibuat: ${formatReportDate(date, timeZone)}`, `Model: ${model}`]
  if (verification.available) lines.push(verifierModeText(verifying))
  return [...lines, thresholds]
}

export function pageLabel(page: number, total: number): string {
  return `Halaman ${page} dari ${total}`
}

/**
 * Full credit for the bundled sample image (CC BY-SA 3.0: title, author, license, source, changes).
 * `links` are printed after the summary as "Lisensi: <url> · Sumber: <url>" and are clickable.
 */
export function sampleAttribution(): { summary: string; links: { label: string; url: string }[] } {
  const c = SAMPLE_CREDIT
  return {
    summary: `Gambar contoh: "${c.title}" oleh ${c.author}, ${c.license}, Wikimedia Commons; diperkecil dan dikonversi ke grayscale.`,
    links: [
      { label: 'Lisensi', url: c.licenseUrl },
      { label: 'Sumber', url: c.sourceUrl },
    ],
  }
}
