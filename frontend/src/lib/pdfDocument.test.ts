/// <reference types="node" />
// Builds real PDFs with jsPDF in Node and reads them back with pdf.js (text per page).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import type { ModelInfo, SentenceResult } from '@/lib/api'
import { buildReportPdf, type PdfFonts, watermarkFontSize } from '@/lib/pdfDocument'
import { buildReportRows, DISCLAIMER, headerLines, WATERMARK } from '@/lib/pdfReport'

const font = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../assets/fonts/${name}`, import.meta.url))).toString('base64')
const FONTS: PdfFonts = { regular: font('NotoSans-Regular.subset.ttf'), bold: font('NotoSans-Bold.subset.ttf') }

// 4x5 gray PNG standing in for the annotated image (portrait like the sample).
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAFCAAAAABHxhIHAAAAEElEQVR4nGNsYGBgYGLAJAAMlgCKBGgYPgAAAABJRU5ErkJggg=='

const INFO: ModelInfo = {
  version: 'ft_tiny',
  backbone: 'Swin-T',
  updated: '2026-12-02',
  metrics: {} as ModelInfo['metrics'],
  thresholds: { tau_p: 0.2436424, tau_b: 0.3, side_gating: false, verifier: null },
}

const result = (sentence: string, query: string, isFound: boolean): SentenceResult => ({
  sentence,
  query_en: query,
  found: isFound,
  presence_score: isFound ? 0.65 : 0.002,
  boxes: isFound ? [{ x1: 1, y1: 1, x2: 3, y2: 4, score: 0.654 }] : [],
  side_check: null,
  verifier: null,
})

async function pagesText(bytes: ArrayBuffer): Promise<string[]> {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise
  const pages: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const content = await (await pdf.getPage(i)).getTextContent()
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' '))
  }
  return pages
}

function build(sentences: string[], results: SentenceResult[], reportCount = sentences.length, isSample = false) {
  return buildReportPdf({
    fonts: FONTS,
    headerLines: headerLines(INFO, new Date(Date.UTC(2026, 11, 3, 17, 31)), 'Asia/Jakarta'),
    image: { dataUrl: PNG, format: 'PNG', width: 818, height: 1024 },
    heatmap: true,
    rows: buildReportRows(sentences, results, reportCount),
    isSample,
  })
}

describe('buildReportPdf', () => {
  it('one page for the sample report: header, table, footer, attribution and watermark', async () => {
    const sentences = ['Tampak kardiomegali.', 'Tidak tampak pneumotoraks.', 'Tidak tampak efusi pleura.']
    const doc = build(
      [...sentences, 'nodul di lobus kanan atas'],
      [
        result(sentences[0], 'cardiomegaly', true),
        result(sentences[1], 'no pneumothorax', false),
        result(sentences[2], 'no pleural effusion', false),
        result('nodul di lobus kanan atas', 'nodule in right upper lobe', true),
      ],
      3,
      true,
    )
    const bytes = doc.output('arraybuffer')
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    const pages = await pagesText(bytes)
    expect(pages).toHaveLength(1)
    const [text] = pages
    for (const s of ['Radiology Report Grounder', 'Laporan hasil grounding', 'Model: ft_tiny · Swin-T']) {
      expect(text).toContain(s)
    }
    expect(text).toContain('τp = 0,244 (ditemukan bila skor keberadaan ≥ τp)')
    expect(text).toContain('Heatmap aktif')
    for (const s of [...sentences, 'cardiomegaly', 'no pneumothorax', 'no pleural effusion', '(frasa tambahan)']) {
      expect(text).toContain(s)
    }
    expect(text).toContain('skor box 0,654')
    expect(text).toContain('skor keberadaan 0,002')
    expect(text).toContain(DISCLAIMER)
    expect(text).toContain('Halaman 1 dari 1')
    expect(text).toContain('"Cardiomegalia.JPG" oleh SCiardullo, CC BY-SA 3.0')
    expect(text).toContain('https://commons.wikimedia.org/wiki/File:Cardiomegalia.JPG')
    expect(text).toContain(WATERMARK)
  })

  it('long tables continue on page 2 with the header row, footer and watermark on every page', async () => {
    const sentences = Array.from(
      { length: 24 },
      (_, i) => `Kalimat ${i + 1}: tampak opasitas di lapangan bawah paru kanan dengan corakan bronkovaskular meningkat.`,
    )
    const doc = build(
      sentences,
      sentences.map((s, i) => result(s, `query ${i + 1}`, i % 2 === 0)),
    )
    const pages = await pagesText(doc.output('arraybuffer'))
    expect(pages.length).toBeGreaterThanOrEqual(2)
    pages.forEach((text, i) => {
      expect(text).toContain(WATERMARK)
      expect(text).toContain(DISCLAIMER)
      expect(text).toContain(`Halaman ${i + 1} dari ${pages.length}`)
      expect(text).toContain('Query (EN)') // header row repeated
    })
    expect(pages.join(' ')).toContain('Kalimat 24:')
  })

  it('contains no file name and no attribution for own images', async () => {
    const doc = build(['Efusi pleura kiri.'], [result('Efusi pleura kiri.', 'left pleural effusion', true)])
    const raw = new TextDecoder('latin1').decode(doc.output('arraybuffer'))
    expect(raw).not.toMatch(/\.(png|jpe?g|dcm)\b/i)
    expect(raw).not.toMatch(/\/(Title|Author|Subject|Keywords)\b/)
    const [text] = await pagesText(doc.output('arraybuffer'))
    expect(text).not.toContain('Gambar contoh')
  })

  it('watermark is about 40 pt and fits the page diagonally', () => {
    const doc = build(['a b c'], [result('a b c', 'x', false)])
    const size = watermarkFontSize(doc)
    expect(size).toBeGreaterThanOrEqual(34)
    expect(size).toBeLessThanOrEqual(40)
  })
})

describe('buildReportPdf with BioViL verification', () => {
  it('prints the mode, the V2 thresholds and the per-sentence verifier note', async () => {
    const info: ModelInfo = {
      ...INFO,
      thresholds: { ...INFO.thresholds, side_gating: true, verifier: { beta: 0.5, tau_p: 0.1776038, tau_b: 0.25 } },
    }
    const rejected: SentenceResult = {
      ...result('Kardiomegali.', 'cardiomegaly', true),
      verifier: { v: 0.006, found: false, presence_score: 0.045, boxes: [] },
    }
    const doc = buildReportPdf({
      fonts: FONTS,
      headerLines: headerLines(info, new Date(Date.UTC(2026, 11, 3, 17, 31)), 'Asia/Jakarta', {
        available: true,
        enabled: true,
      }),
      image: { dataUrl: PNG, format: 'PNG', width: 818, height: 1024 },
      heatmap: false,
      rows: buildReportRows(['Kardiomegali.'], [rejected], 1, true),
      isSample: false,
    })
    const [text] = await pagesText(doc.output('arraybuffer'))
    expect(text).toContain('Verifikasi BioViL: aktif (skor keberadaan dikali v^β)')
    expect(text).toContain('τp = 0,178')
    expect(text).toContain('β = 0,50')
    expect(text).toContain('Tidak ditemukan')
    expect(text).toMatch(/kecocokan v = 0,006 · ditolak\s+verifier/)
  })
})
