/**
 * V2 BioViL verifier. The server sends both decisions per sentence (E1 in the result itself, V2 in
 * `result.verifier`); the "Verifikasi temuan (BioViL)" checkbox only chooses which one is shown.
 * Cards, viewer, PNG and PDF all go through `shownResult`, so they always agree.
 */
import type { ModelInfo, SentenceResult } from '@/lib/api'
import { formatScore, formatScore3 } from '@/lib/format'

export const VERIFIER_LABEL = 'Verifikasi temuan (BioViL)'
export const VERIFIER_HELP =
  'Model BioViL menilai kecocokan kalimat dengan gambar (v). Skor keberadaan dikalikan dengan v, sehingga temuan yang tidak cocok dengan gambar ditolak.'
export const REJECTED_NOTE = 'ditolak verifier'

/** The result as displayed: the V2 decision when verification is on and the server sent one. */
export function shownResult(result: SentenceResult | undefined, verify: boolean): SentenceResult | undefined {
  if (!result || !verify || !result.verifier) return result
  const { found, presence_score, boxes } = result.verifier
  return { ...result, found, presence_score, boxes }
}

export function shownResults(results: (SentenceResult | undefined)[], verify: boolean) {
  return results.map((r) => shownResult(r, verify))
}

/** The server has the verifier loaded (its results carry a V2 decision): the checkbox is offered. */
export function hasVerifier(results: (SentenceResult | undefined)[]): boolean {
  return results.some((r) => r?.verifier)
}

export interface VerifierNote {
  v: number
  /** E1 found it, the verifier turned it into "Tidak ditemukan". */
  rejected: boolean
}

/** Per-sentence note while verification is on; null when it is off or there is no V2 decision. */
export function verifierNote(result: SentenceResult | undefined, verify: boolean): VerifierNote | null {
  if (!verify || !result?.verifier) return null
  return { v: result.verifier.v, rejected: result.found && !result.verifier.found }
}

/** "kecocokan v = 0,47" (cards, 2 decimals) / "kecocokan v = 0,470 · ditolak verifier" (PDF, 3 decimals). */
export function verifierNoteText(note: VerifierNote, format: (v: number) => string = formatScore): string {
  return `kecocokan v = ${format(note.v)}` + (note.rejected ? ` · ${REJECTED_NOTE}` : '')
}

/** Mode of an export when the verifier is available: which decision the boxes and statuses show. */
export function verifierModeText(verifying: boolean): string {
  return verifying
    ? 'Verifikasi BioViL: aktif (skor keberadaan dikali v^β)'
    : 'Verifikasi BioViL: nonaktif'
}

/** τp/τb behind the displayed decisions (V2's while verifying), or null when unknown (mock mode). */
export function activeThresholds(
  info: ModelInfo | undefined,
  verifying: boolean,
): { tauP: number; tauB: number; beta: number | null } | null {
  const t = info?.thresholds
  if (!t) return null
  if (verifying) return t.verifier ? { tauP: t.verifier.tau_p, tauB: t.verifier.tau_b, beta: t.verifier.beta } : null
  return t.tau_p == null || t.tau_b == null ? null : { tauP: t.tau_p, tauB: t.tau_b, beta: null }
}

/**
 * Caption under the exported PNG, so the image says which decision it shows. null when the server has
 * no verifier (the PNG then stays as before: E1 is the only decision).
 */
export function pngCaption(info: ModelInfo | undefined, available: boolean, verify: boolean): string | null {
  if (!available) return null
  const t = activeThresholds(info, verify)
  const mode = `Verifikasi BioViL: ${verify ? 'aktif' : 'nonaktif'}`
  const thresholds = t
    ? `τp = ${formatScore3(t.tauP)} · τb = ${formatScore3(t.tauB)}` + (t.beta != null ? ` · β = ${formatScore(t.beta)}` : '')
    : 'Ambang: tidak tersedia'
  return `${mode} · ${thresholds}`
}
