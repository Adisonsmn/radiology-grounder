import { describe, expect, it } from 'vitest'
import { splitSentences } from '@/lib/splitSentences'

describe('splitSentences', () => {
  it('splits on periods and keeps the period', () => {
    expect(
      splitSentences('Terdapat efusi pleura minimal di basal paru kiri. Kardiomegali ringan. Tidak tampak pneumotoraks.'),
    ).toEqual(['Terdapat efusi pleura minimal di basal paru kiri.', 'Kardiomegali ringan.', 'Tidak tampak pneumotoraks.'])
  })

  it('splits on line breaks, including Windows line endings', () => {
    expect(splitSentences('Kardiomegali ringan\r\nTidak tampak pneumotoraks')).toEqual([
      'Kardiomegali ringan',
      'Tidak tampak pneumotoraks',
    ])
  })

  it('trims whitespace and drops empty parts', () => {
    expect(splitSentences('  Kardiomegali ringan.   \n\n   \n  Efusi pleura kiri.  ')).toEqual([
      'Kardiomegali ringan.',
      'Efusi pleura kiri.',
    ])
  })

  it('returns an empty list for blank input', () => {
    expect(splitSentences('')).toEqual([])
    expect(splitSentences(' \n \t \n')).toEqual([])
    expect(splitSentences('. .. \n .')).toEqual([])
  })

  it('does not split decimal numbers', () => {
    expect(splitSentences('Nodul berukuran 1.5 cm di lobus kanan atas. Tidak tampak efusi.')).toEqual([
      'Nodul berukuran 1.5 cm di lobus kanan atas.',
      'Tidak tampak efusi.',
    ])
  })

  it('removes list markers at the start of lines', () => {
    expect(splitSentences('1. Kardiomegali ringan.\n2) Efusi pleura kiri.\n- Tidak tampak pneumotoraks.\n• Nodul kecil.')).toEqual([
      'Kardiomegali ringan.',
      'Efusi pleura kiri.',
      'Tidak tampak pneumotoraks.',
      'Nodul kecil.',
    ])
  })

  it('collapses inner whitespace and keeps the last sentence without a period', () => {
    expect(splitSentences('Kardiomegali    ringan.  Efusi\tpleura kiri')).toEqual(['Kardiomegali ringan.', 'Efusi pleura kiri'])
  })
})
