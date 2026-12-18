/**
 * "Unduh PDF": built entirely in the browser (no server request). This module, jsPDF and the font
 * files are loaded only on the first click (dynamic import from useAnalysis).
 */
import boldFontUrl from '@/assets/fonts/NotoSans-Bold.subset.ttf?url'
import regularFontUrl from '@/assets/fonts/NotoSans-Regular.subset.ttf?url'
import type { ModelInfo, SentenceResult } from '@/lib/api'
import { downloadBlob, renderAnnotatedCanvas } from '@/lib/exportPng'
import { buildReportPdf, type PdfFonts, type PdfImage } from '@/lib/pdfDocument'
import { buildReportRows, headerLines, pdfFileName } from '@/lib/pdfReport'
import { hasVerifier, shownResults } from '@/lib/verifier'

export interface PdfExportInput {
  /** Object URL / DICOM preview data URL; null when the browser has no viewable image. */
  imageSrc: string | null
  width: number
  height: number
  sentences: string[]
  /** The server's results (both decisions); `verify` picks the one shown, as in the UI. */
  results: (SentenceResult | undefined)[]
  /** "Verifikasi temuan (BioViL)" checkbox. */
  verify: boolean
  /** Sentences of the analyzed report; later cards are "Cari frasa lain" phrases. */
  reportCount: number
  heatmap: boolean
  isSample: boolean
  modelInfo: ModelInfo | undefined
}

let fontsPromise: Promise<PdfFonts> | null = null

/** Fetched once per page load; the subset TTFs are ~35 kB each. */
function loadFonts(): Promise<PdfFonts> {
  fontsPromise ??= Promise.all([fetchBase64(regularFontUrl), fetchBase64(boldFontUrl)])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch((error: unknown) => {
      fontsPromise = null // allow a retry
      throw error
    })
  return fontsPromise
}

async function fetchBase64(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Font ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

async function annotatedImage(input: PdfExportInput): Promise<PdfImage | null> {
  if (!input.imageSrc) return null
  // Re-rendered at the original resolution (not a screenshot). JPEG keeps the PDF small; the canvas
  // carries no metadata (no EXIF, no file name).
  const canvas = await renderAnnotatedCanvas({
    imageSrc: input.imageSrc,
    width: input.width,
    height: input.height,
    results: shownResults(input.results, input.verify),
    heatmap: input.heatmap,
  })
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.92), format: 'JPEG', width: input.width, height: input.height }
}

export async function exportPdfReport(input: PdfExportInput, now = new Date()): Promise<void> {
  const [fonts, image] = await Promise.all([loadFonts(), annotatedImage(input)])
  const doc = buildReportPdf({
    fonts,
    headerLines: headerLines(input.modelInfo, now, undefined, {
      available: hasVerifier(input.results),
      enabled: input.verify,
    }),
    image,
    heatmap: input.heatmap,
    rows: buildReportRows(input.sentences, input.results, input.reportCount, input.verify),
    isSample: input.isSample,
  })
  downloadBlob(doc.output('blob'), pdfFileName(now))
}
