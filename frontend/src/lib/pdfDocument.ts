/**
 * PDF layout (A4 portrait, mm). Loaded lazily together with jsPDF; runs in the browser and in Node
 * tests (fonts and the rendered image are passed in, nothing is fetched here).
 */
import { GState, jsPDF } from 'jspdf'
import { BOX_COLORS } from '@/lib/boxes'
import {
  DISCLAIMER,
  EXTRA_PHRASE_NOTE,
  pageLabel,
  REPORT_SUBTITLE,
  REPORT_TITLE,
  type ReportRow,
  sampleAttribution,
  WATERMARK,
} from '@/lib/pdfReport'

/** Base64 TrueType data (Noto Sans subset, see src/assets/fonts/). */
export interface PdfFonts {
  regular: string
  bold: string
}

export interface PdfImage {
  /** JPEG/PNG data URL of the annotated image at its original resolution. */
  dataUrl: string
  format: 'JPEG' | 'PNG'
  width: number
  height: number
}

export interface ReportPdfInput {
  fonts: PdfFonts
  headerLines: string[]
  /** null: no browser-viewable image (DICOM without preview). */
  image: PdfImage | null
  heatmap: boolean
  rows: ReportRow[]
  /** The bundled sample image is shown: its full attribution goes in every footer. */
  isSample: boolean
}

// Mirrors the design tokens in src/index.css (a PDF cannot read CSS variables).
const COLOR = {
  text: '#1f2328',
  muted: '#57606a',
  subtle: '#8c959f',
  border: '#e6e8eb',
  surfaceMuted: '#f6f8fa',
  labelInk: '#101316',
  link: '#0f6e75',
  watermark: '#57606a',
}

const PAGE_W = 210
const PAGE_H = 297
const MARGIN = 15
const CONTENT_W = PAGE_W - 2 * MARGIN
const PT = 0.3528 // mm per point
const FONT = 'NotoSans'
const IMAGE_MAX_H = 125 // leaves room for the table on page 1

/** Watermark: ±40 pt, shrunk only if the 45° line would not fit inside the page. */
export const WATERMARK_MAX_PT = 40
export const WATERMARK_OPACITY = 0.07

interface Column {
  title: string
  width: number
}

const COLUMNS: Column[] = [
  { title: 'No', width: 11 },
  { title: 'Kalimat', width: 55 },
  { title: 'Query (EN)', width: 44 },
  { title: 'Status', width: 25 },
  { title: 'Skor', width: 29 },
  { title: 'Jumlah box', width: 16 },
]

const BODY_PT = 8.5
const LINE_H = BODY_PT * PT * 1.35
const CELL_PAD = 2

export function buildReportPdf(input: ReportPdfInput): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true, putOnlyUsedFonts: true })
  doc.addFileToVFS('NotoSans-Regular.ttf', input.fonts.regular)
  doc.addFont('NotoSans-Regular.ttf', FONT, 'normal')
  doc.addFileToVFS('NotoSans-Bold.ttf', input.fonts.bold)
  doc.addFont('NotoSans-Bold.ttf', FONT, 'bold')
  doc.setLanguage('id')

  const footerH = input.isSample ? 15 : 9
  const bottom = PAGE_H - MARGIN - footerH - 3

  let y = drawHeader(doc, input.headerLines)
  y = drawImage(doc, input.image, input.heatmap, y)
  drawTable(doc, input.rows, y + 6, bottom)

  // Footer and watermark last, on every page: the watermark lies on top of image and table.
  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page)
    drawFooter(doc, page, pages, input.isSample, footerH)
    drawWatermark(doc)
  }
  return doc
}

function setText(doc: jsPDF, pt: number, weight: 'normal' | 'bold' = 'normal', color = COLOR.text) {
  doc.setFont(FONT, weight)
  doc.setFontSize(pt)
  doc.setTextColor(color)
}

function drawHeader(doc: jsPDF, lines: string[]): number {
  let y = MARGIN + 16 * PT
  setText(doc, 16, 'bold')
  doc.text(REPORT_TITLE, MARGIN, y)
  y += 6
  setText(doc, 11, 'normal', COLOR.muted)
  doc.text(REPORT_SUBTITLE, MARGIN, y)
  y += 6
  setText(doc, 8.5, 'normal', COLOR.muted)
  for (const line of lines) {
    for (const part of doc.splitTextToSize(line, CONTENT_W) as string[]) {
      doc.text(part, MARGIN, y)
      y += LINE_H
    }
  }
  y += 1.5
  doc.setDrawColor(COLOR.border)
  doc.setLineWidth(0.3)
  doc.line(MARGIN, y, PAGE_W - MARGIN, y)
  return y + 5
}

function drawImage(doc: jsPDF, image: PdfImage | null, heatmap: boolean, y: number): number {
  if (!image) {
    setText(doc, 8.5, 'normal', COLOR.muted)
    doc.text('Gambar tidak dapat disertakan (pratinjau DICOM tidak tersedia).', MARGIN, y + 3)
    return y + 6
  }
  // Proportional, never wider than the content area, capped in height so the table starts on page 1.
  const scale = Math.min(CONTENT_W / image.width, IMAGE_MAX_H / image.height)
  const w = image.width * scale
  const h = image.height * scale
  const x = MARGIN + (CONTENT_W - w) / 2
  doc.addImage(image.dataUrl, image.format, x, y, w, h, undefined, 'FAST')
  doc.setDrawColor(COLOR.border)
  doc.setLineWidth(0.3)
  doc.rect(x, y, w, h)
  y += h
  if (heatmap) {
    setText(doc, 7.5, 'normal', COLOR.muted)
    y += 4
    doc.text('Heatmap aktif: diturunkan dari box dan skor, bukan dari peta perhatian model.', PAGE_W / 2, y, {
      align: 'center',
    })
  }
  return y
}

interface Cell {
  lines: string[]
  /** Optional second block in muted color (score label, "(frasa tambahan)"). */
  muted?: string[]
  mutedFirst?: boolean
}

function rowCells(doc: jsPDF, row: ReportRow): Cell[] {
  const wrap = (text: string, col: number) =>
    doc.splitTextToSize(text, COLUMNS[col].width - 2 * CELL_PAD) as string[]
  setText(doc, BODY_PT)
  return [
    { lines: [] }, // number chip, drawn separately
    { lines: wrap(row.sentence, 1), muted: row.extraPhrase ? [EXTRA_PHRASE_NOTE] : undefined },
    { lines: wrap(row.queryEn, 2) },
    { lines: wrap(row.status, 3), muted: row.verifierNote ? wrap(row.verifierNote, 3) : undefined },
    { lines: [row.score], muted: row.scoreLabel ? [row.scoreLabel] : undefined, mutedFirst: true },
    { lines: [row.boxCount] },
  ]
}

const cellHeight = (cell: Cell) => (cell.lines.length + (cell.muted?.length ?? 0)) * LINE_H

function drawTableHeader(doc: jsPDF, y: number): number {
  setText(doc, 8, 'bold', COLOR.muted)
  const titles = COLUMNS.map((c) => doc.splitTextToSize(c.title, c.width - 2 * CELL_PAD) as string[])
  const h = Math.max(...titles.map((t) => t.length)) * LINE_H + 2 * CELL_PAD
  doc.setFillColor(COLOR.surfaceMuted)
  doc.rect(MARGIN, y, CONTENT_W, h, 'F')
  let x = MARGIN
  COLUMNS.forEach((c, i) => {
    titles[i].forEach((t, j) => doc.text(t, x + CELL_PAD, y + CELL_PAD + LINE_H * (j + 0.75)))
    x += c.width
  })
  doc.setDrawColor(COLOR.border)
  doc.setLineWidth(0.3)
  doc.line(MARGIN, y + h, PAGE_W - MARGIN, y + h)
  return y + h
}

function drawTable(doc: jsPDF, rows: ReportRow[], top: number, bottom: number) {
  setText(doc, 10, 'bold')
  doc.text('Hasil per kalimat', MARGIN, top)
  let y = drawTableHeader(doc, top + 3)

  for (const row of rows) {
    const cells = rowCells(doc, row)
    const h = Math.max(6, ...cells.map(cellHeight)) + 2 * CELL_PAD
    if (y + h > bottom) {
      doc.addPage()
      y = drawTableHeader(doc, MARGIN) // header row repeated on the next page
    }
    let x = MARGIN
    cells.forEach((cell, i) => {
      if (i === 0) drawNumberChip(doc, row, x + CELL_PAD, y + CELL_PAD)
      else drawCell(doc, cell, x + CELL_PAD, y + CELL_PAD)
      x += COLUMNS[i].width
    })
    y += h
    doc.setDrawColor(COLOR.border)
    doc.setLineWidth(0.2)
    doc.line(MARGIN, y, PAGE_W - MARGIN, y)
  }
}

function drawCell(doc: jsPDF, cell: Cell, x: number, y: number) {
  let line = 0
  const write = (texts: string[] | undefined, color: string) => {
    setText(doc, BODY_PT, 'normal', color)
    for (const t of texts ?? []) {
      doc.text(t, x, y + LINE_H * (line + 0.75))
      line++
    }
  }
  if (cell.mutedFirst) {
    write(cell.muted, COLOR.muted)
    write(cell.lines, COLOR.text)
  } else {
    write(cell.lines, COLOR.text)
    write(cell.muted, COLOR.muted)
  }
}

/** Same chip as the sentence card: colored with the box color when boxes are drawn, outlined otherwise. */
function drawNumberChip(doc: jsPDF, row: ReportRow, x: number, y: number) {
  const size = 5
  doc.setLineWidth(0.3)
  if (row.found) {
    doc.setFillColor(BOX_COLORS[row.colorIndex % BOX_COLORS.length])
    doc.roundedRect(x, y, size, size, 0.8, 0.8, 'F')
    setText(doc, 7.5, 'bold', COLOR.labelInk)
  } else {
    doc.setDrawColor(COLOR.subtle)
    doc.roundedRect(x, y, size, size, 0.8, 0.8, 'S')
    setText(doc, 7.5, 'bold', COLOR.muted)
  }
  doc.text(String(row.number), x + size / 2, y + size / 2 + 7.5 * PT * 0.36, { align: 'center' })
}

function drawFooter(doc: jsPDF, page: number, pages: number, isSample: boolean, footerH: number) {
  const top = PAGE_H - MARGIN - footerH
  doc.setDrawColor(COLOR.border)
  doc.setLineWidth(0.3)
  doc.line(MARGIN, top, PAGE_W - MARGIN, top)
  let y = top + 4.5

  if (isSample) {
    const credit = sampleAttribution()
    setText(doc, 7, 'normal', COLOR.muted)
    doc.text(credit.summary, MARGIN, y)
    y += 3.3
    let x = MARGIN
    credit.links.forEach((link, i) => {
      const prefix = `${i > 0 ? ' · ' : ''}${link.label}: `
      setText(doc, 7, 'normal', COLOR.muted)
      doc.text(prefix, x, y)
      x += doc.getTextWidth(prefix)
      setText(doc, 7, 'normal', COLOR.link)
      doc.textWithLink(link.url, x, y, { url: link.url })
      x += doc.getTextWidth(link.url)
    })
    y += 4.5
  }

  setText(doc, 7.5, 'normal', COLOR.muted)
  doc.text(DISCLAIMER, MARGIN, y)
  doc.text(pageLabel(page, pages), PAGE_W - MARGIN, y, { align: 'right' })
}

/** Font size of the watermark: 40 pt unless the 45° line (plus 8 mm insets) would leave the page. */
export function watermarkFontSize(doc: jsPDF): number {
  setText(doc, 1)
  const mmPerPt = doc.getTextWidth(WATERMARK)
  const maxLength = (PAGE_W - 16) / Math.cos(Math.PI / 4)
  return Math.min(WATERMARK_MAX_PT, Math.floor((maxLength / mmPerPt) * 2) / 2)
}

function drawWatermark(doc: jsPDF) {
  const size = watermarkFontSize(doc)
  doc.saveGraphicsState()
  doc.setGState(new GState({ opacity: WATERMARK_OPACITY }))
  setText(doc, size, 'normal', COLOR.watermark)
  const length = doc.getTextWidth(WATERMARK)
  const angle = Math.PI / 4
  // Centered on the page: start half the length back along the 45° line, then move the baseline
  // down by half the cap height so the glyphs (not the baseline) are centered.
  const capShift = size * PT * 0.36
  const x = PAGE_W / 2 - (length / 2) * Math.cos(angle) + capShift * Math.sin(angle)
  const y = PAGE_H / 2 + (length / 2) * Math.sin(angle) + capShift * Math.cos(angle)
  doc.text(WATERMARK, x, y, { angle: 45 })
  doc.restoreGraphicsState()
}
