/**
 * "Coba sendiri" on the analysis page. The scoring formulas live only in the backend (backend/practice.py);
 * this module builds the check request and turns the per-sentence results into Indonesian text.
 */
import type {
  PracticeCheckItem,
  PracticeItemResult,
  PracticeModelDecision,
  PracticeModelScore,
  PracticeVsModel,
  SentenceResult,
} from '@/lib/api'

/** Normalized xyxy box: 0..1 of the ORIGINAL image width/height. */
export type NormBox = [number, number, number, number]

export const MAX_USER_BOXES = 4

/** Revealed box layers after "Periksa": you (blue), radiologist (green), model (orange dashed). */
export type BoxKind = 'user' | 'gt' | 'model'

export interface Size {
  width: number
  height: number
}

/** Where an image of `natural` size sits inside a `rect` with object-fit: contain (centered). */
export function containRect(natural: Size, rect: Size) {
  const scale = Math.min(rect.width / natural.width, rect.height / natural.height)
  const width = natural.width * scale
  const height = natural.height * scale
  return { x: (rect.width - width) / 2, y: (rect.height - height) / 2, width, height }
}

/** Pixel boxes of an API result -> normalized boxes of that image. */
export function normalizeBoxes(
  boxes: readonly { x1: number; y1: number; x2: number; y2: number }[],
  width: number,
  height: number,
): NormBox[] {
  return boxes.map((b) => [b.x1 / width, b.y1 / height, b.x2 / width, b.y2 / height])
}

/** The user's answer for one sentence. */
export interface Drawing {
  boxes: NormBox[]
  /** "Tidak ada (lewati)": the user says there is nothing to mark. */
  skipped: boolean
}

export type DrawingStatus = 'belum' | 'digambar' | 'lewati'

export function drawingStatus(d: Drawing | undefined): DrawingStatus {
  if (d?.skipped) return 'lewati'
  return d && d.boxes.length > 0 ? 'digambar' : 'belum'
}

export function drawingStatusText(d: Drawing | undefined): string {
  const status = drawingStatus(d)
  if (status === 'lewati') return 'Tidak ada (lewati)'
  if (status === 'digambar') return `Sudah digambar · ${d!.boxes.length} kotak`
  return 'Belum digambar'
}

export const isAttempted = (d: Drawing | undefined) => drawingStatus(d) !== 'belum'

function decision(found: boolean, boxes: SentenceResult['boxes'], size: Size): PracticeModelDecision {
  return { found, boxes: found ? normalizeBoxes(boxes, size.width, size.height) : [] }
}

/**
 * Check request items: attempted sentences that have a model result. The model decisions (E1 and, when
 * present, V2) are the ones /api/ground returned, sent back normalized; the server compares them.
 */
export function checkItems(
  sentences: readonly string[],
  drawings: Readonly<Record<number, Drawing>>,
  results: readonly (SentenceResult | undefined)[],
  size: Size,
): PracticeCheckItem[] {
  return sentences.flatMap((text, index) => {
    const d = drawings[index]
    const r = results[index]
    if (!isAttempted(d) || !r) return []
    const v = r.verifier
    return [{
      index,
      text,
      user_boxes: d!.skipped ? [] : d!.boxes,
      skipped: d!.skipped,
      model: { e1: decision(r.found, r.boxes, size), v2: v ? decision(v.found, v.boxes, size) : null },
    }]
  })
}

/** The model decision shown: E1+V2 when the verifier checkbox is on and the server sent V2. */
export function shownScore<T>(pair: { e1: T; v2: T | null }, verify: boolean): T {
  return verify && pair.v2 ? pair.v2 : pair.e1
}

// --- texts -------------------------------------------------------------------------------------------

export const PRACTICE_DISCLAIMER = 'Demo riset untuk belajar, bukan untuk diagnosis klinis.'
/** Same text as backend/practice.py ATTRIBUTION. */
export const PRACTICE_ATTRIBUTION = 'Kasus dan kotak radiolog dari dataset PadChest-GR (split test).'
export const MODEL_MISSED_NOTE = 'Model meleset di kasus ini. AI bisa salah; kunci jawaban adalah kotak radiolog.'
/** Hint line under the image while practicing (8): drawing, then reviewing. */
export const PRACTICE_DRAW_HINT = {
  wide: 'Klik kalimat di panel kanan, lalu seret di gambar untuk menggambar kotak.',
  narrow: 'Ketuk kalimat di bawah, lalu seret di gambar untuk menggambar kotak.',
}
export const PRACTICE_REVIEW_HINT = {
  wide: 'Klik kalimat di panel kanan untuk melihat kotaknya; klik lagi untuk semua kalimat.',
  narrow: 'Ketuk kalimat di bawah untuk melihat kotaknya; ketuk lagi untuk semua kalimat.',
}

/** When the radiologist's answer key applies (9). */
export const ANSWER_KEY_SCOPE =
  'Kunci jawaban radiolog hanya ada untuk kalimat bahasa Inggris asli dari contoh kasus yang tidak diedit; kalimat lain dibandingkan dengan model.'
export const NO_CASE_NOTE =
  'Gambar ini bukan contoh kasus PadChest-GR, jadi semua kalimat dibandingkan dengan model, bukan dengan radiolog.'

export const NOT_ANSWER_KEY = 'Model bisa salah, ini bukan kunci jawaban.'

const iouFormat = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 0.62 -> "0,62" */
export function formatIou(value: number): string {
  return iouFormat.format(value)
}

/** "Model: hampir (IoU 0,41)" or "Model tidak menemukan". */
export function modelResultText(model: PracticeModelScore): string {
  return model.status === 'not_found' ? 'Model tidak menemukan' : `Model: ${model.verdict} (IoU ${formatIou(model.score)})`
}

/** The user got it (tepat/hampir) and the model did not (meleset or not found). */
export function modelMissed(item: PracticeItemResult, verify: boolean): boolean {
  if (!item.user || !item.model) return false
  const m = shownScore(item.model, verify)
  return item.user.verdict !== 'meleset' && (m.status === 'not_found' || m.verdict === 'meleset')
}

/** Sentence without an answer key: how the user's answer compares with the model's. */
export function vsModelText(vs: PracticeVsModel, skipped: boolean): string {
  if (skipped) {
    return vs.model_found
      ? "Anda menandai 'Tidak ada', model menemukan sesuatu."
      : "Anda menandai 'Tidak ada', model juga tidak menemukan."
  }
  if (!vs.model_found || vs.score === null || vs.agreement === null) {
    return 'Model tidak menemukan temuan ini, jadi tidak ada kotak untuk dibandingkan.'
  }
  return `Kesesuaian dengan model: ${vs.agreement} (IoU ${formatIou(vs.score)})`
}

export interface PracticeSummary {
  /** Sentences with an answer key that were tried. */
  tried: number
  tepat: number
  hampir: number
  meleset: number
  /** Tried sentences without an answer key (compared with the model only). */
  compared: number
}

/** Only sentences with an answer key count as tepat/hampir/meleset. */
export function practiceSummary(items: readonly PracticeItemResult[]): PracticeSummary {
  const s: PracticeSummary = { tried: 0, tepat: 0, hampir: 0, meleset: 0, compared: 0 }
  for (const it of items) {
    if (!it.has_gt || !it.user) {
      s.compared++
      continue
    }
    s.tried++
    s[it.user.verdict]++
  }
  return s
}

/** "Dicoba 4 kalimat · tepat 2 · hampir 1 · meleset 1" (+ " · 1 dibandingkan dengan model"). */
export function summaryText(s: PracticeSummary): string {
  const parts = [`Dicoba ${s.tried} kalimat`, `tepat ${s.tepat}`, `hampir ${s.hampir}`, `meleset ${s.meleset}`]
  if (s.compared > 0) parts.push(`${s.compared} dibandingkan dengan model`)
  return parts.join(' · ')
}
