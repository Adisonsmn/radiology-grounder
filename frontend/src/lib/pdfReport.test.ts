import { describe, expect, it } from 'vitest'
import type { ModelInfo, SentenceResult } from '@/lib/api'
import { buildReportRows, headerLines, pageLabel, pdfFileName, sampleAttribution } from '@/lib/pdfReport'

const found = (score: number, boxes = 1): SentenceResult => ({
  sentence: 'x',
  query_en: 'cardiomegaly',
  found: true,
  presence_score: 0.6548947,
  boxes: Array.from({ length: boxes }, (_, i) => ({ x1: 1, y1: 1, x2: 5, y2: 5, score: score - i * 0.1 })),
  side_check: null,
  verifier: null,
})
const notFound = (presence: number): SentenceResult => ({
  sentence: 'y',
  query_en: 'no pneumothorax',
  found: false,
  presence_score: presence,
  boxes: [],
  side_check: null,
  verifier: null,
})

describe('buildReportRows', () => {
  const sentences = ['Tampak kardiomegali.', 'Tidak tampak pneumotoraks.', 'nodul lobus kanan atas', 'efusi kiri']
  const results = [found(0.6548947, 2), notFound(0.0017), found(0.25), undefined]
  const rows = buildReportRows(sentences, results, 2)

  it('keeps the card order and numbers (same as box labels and colors)', () => {
    expect(rows.map((r) => [r.number, r.colorIndex, r.sentence])).toEqual([
      [1, 0, 'Tampak kardiomegali.'],
      [2, 1, 'Tidak tampak pneumotoraks.'],
      [3, 2, 'nodul lobus kanan atas'],
      [4, 3, 'efusi kiri'],
    ])
  })

  it('formats scores with 3 decimals and the UI score label', () => {
    expect(rows[0]).toMatchObject({ status: 'Ditemukan', scoreLabel: 'skor box', score: '0,655', boxCount: '2', found: true })
    expect(rows[1]).toMatchObject({
      status: 'Tidak ditemukan',
      scoreLabel: 'skor keberadaan',
      score: '0,002',
      boxCount: '0',
      found: false,
      queryEn: 'no pneumothorax',
    })
  })

  it('marks phrases added with "Cari frasa lain"', () => {
    expect(rows.map((r) => r.extraPhrase)).toEqual([false, false, true, true])
  })

  it('shows unanalyzed cards (failed extra phrase) without a score', () => {
    expect(rows[3]).toMatchObject({ status: 'Belum dianalisis', queryEn: '–', score: '–', scoreLabel: '', boxCount: '–', found: false })
  })

  it('uses the presence score when a result is found without boxes', () => {
    const [row] = buildReportRows(['a'], [{ ...found(0.5), boxes: [] }], 1)
    expect(row).toMatchObject({ status: 'Ditemukan', scoreLabel: 'skor keberadaan', score: '0,655', found: false })
  })
})

describe('pdfFileName', () => {
  it('is radiology-grounding-YYYYMMDD-HHmm.pdf in local time', () => {
    expect(pdfFileName(new Date(2026, 11, 4, 0, 7))).toBe('radiology-grounding-20261204-0007.pdf')
    expect(pdfFileName(new Date(2026, 0, 9, 23, 59))).toBe('radiology-grounding-20260109-2359.pdf')
  })
})

describe('header and footer text', () => {
  const info: ModelInfo = {
    version: 'ft_tiny',
    backbone: 'Swin-T',
    updated: '2026-12-02',
    metrics: {} as ModelInfo['metrics'],
    thresholds: { tau_p: 0.2436424, tau_b: 0.3, side_gating: false, verifier: null },
  }
  const date = new Date(Date.UTC(2026, 11, 3, 17, 31))

  it('shows date-time, model and both thresholds with τ and ≥', () => {
    const lines = headerLines(info, date, 'Asia/Jakarta')
    expect(lines[0]).toMatch(/^Dibuat: 4 Desember 2026.*00\.31/)
    expect(lines[1]).toBe('Model: ft_tiny · Swin-T')
    expect(lines[2]).toBe(
      'Ambang: τp = 0,244 (ditemukan bila skor keberadaan ≥ τp) · τb = 0,300 (box ditampilkan bila skor box ≥ τb)',
    )
  })

  it('says when model info or thresholds are not available (mock mode)', () => {
    expect(headerLines(undefined, date)[1]).toBe('Model: tidak tersedia')
    expect(headerLines({ ...info, thresholds: { tau_p: null, tau_b: null, side_gating: false, verifier: null } }, date)[2]).toBe('Ambang: tidak tersedia')
  })

  it('labels pages and credits the sample image with clickable links', () => {
    expect(pageLabel(1, 2)).toBe('Halaman 1 dari 2')
    const credit = sampleAttribution()
    expect(credit.summary).toContain('"Cardiomegalia.JPG" oleh SCiardullo, CC BY-SA 3.0')
    expect(credit.links.map((l) => l.url)).toEqual([
      'https://creativecommons.org/licenses/by-sa/3.0/',
      'https://commons.wikimedia.org/wiki/File:Cardiomegalia.JPG',
    ])
  })
})

describe('BioViL verification in the report', () => {
  const info: ModelInfo = {
    version: 'ft_tiny',
    backbone: 'Swin-T',
    updated: '2026-12-02',
    metrics: {} as ModelInfo['metrics'],
    thresholds: { tau_p: 0.245, tau_b: 0.3, side_gating: true, verifier: { beta: 0.5, tau_p: 0.1776038, tau_b: 0.25 } },
  }
  const date = new Date(Date.UTC(2026, 11, 3, 17, 31))
  const rejected: SentenceResult = {
    ...found(0.58),
    verifier: { v: 0.006, found: false, presence_score: 0.045, boxes: [] },
  }
  const kept: SentenceResult = {
    ...found(0.58),
    verifier: { v: 0.925, found: true, presence_score: 0.574, boxes: found(0.58).boxes },
  }

  it('header names the mode and the thresholds behind the shown decisions', () => {
    const on = headerLines(info, date, 'Asia/Jakarta', { available: true, enabled: true })
    expect(on[2]).toBe('Verifikasi BioViL: aktif (skor keberadaan dikali v^β)')
    expect(on[3]).toBe(
      'Ambang: τp = 0,178 (ditemukan bila skor keberadaan ≥ τp) · τb = 0,250 (box ditampilkan bila skor box ≥ τb) · β = 0,50',
    )
    const off = headerLines(info, date, 'Asia/Jakarta', { available: true, enabled: false })
    expect(off[2]).toBe('Verifikasi BioViL: nonaktif')
    expect(off[3]).toMatch(/^Ambang: τp = 0,245 .* τb = 0,300 .*≥ τb\)$/)
    // No verifier on the server: the header is exactly as before.
    expect(headerLines(info, date, 'Asia/Jakarta')).toHaveLength(3)
  })

  it('rows follow the checkbox and note v and the rejection', () => {
    const on = buildReportRows(['a', 'b'], [rejected, kept], 2, true)
    expect(on[0]).toMatchObject({ status: 'Tidak ditemukan', found: false, boxCount: '0', score: '0,045' })
    expect(on[0].verifierNote).toBe('kecocokan v = 0,006 · ditolak verifier')
    expect(on[1]).toMatchObject({ status: 'Ditemukan', verifierNote: 'kecocokan v = 0,925' })
    const off = buildReportRows(['a', 'b'], [rejected, kept], 2, false)
    expect(off[0]).toMatchObject({ status: 'Ditemukan', found: true, verifierNote: '' })
  })
})
