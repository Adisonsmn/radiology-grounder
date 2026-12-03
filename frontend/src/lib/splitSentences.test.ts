import { describe, expect, it } from 'vitest'
import { sentenceHint, splitSentences } from '@/lib/splitSentences'

describe('sentenceHint', () => {
  it('shows the sentence count when the report can be analyzed', () => {
    expect(sentenceHint(3, null, true)).toBe('3 kalimat akan dianalisis.')
  })

  it('keeps the count visible before an image is uploaded', () => {
    expect(sentenceHint(3, 'Unggah gambar rontgen terlebih dahulu.', false)).toBe(
      '3 kalimat akan dianalisis. Unggah gambar rontgen terlebih dahulu.',
    )
    expect(sentenceHint(0, 'Unggah gambar rontgen terlebih dahulu.', false)).toBe('Unggah gambar rontgen terlebih dahulu.')
  })

  it('shows other problems instead of the count', () => {
    expect(sentenceHint(0, 'Tempel minimal satu kalimat laporan.', true)).toBe('Tempel minimal satu kalimat laporan.')
  })
})

describe('splitSentences', () => {
  describe('paragraphs', () => {
    it('splits on periods and keeps the period', () => {
      expect(
        splitSentences('Terdapat efusi pleura minimal di basal paru kiri. Kardiomegali ringan. Tidak tampak pneumotoraks.'),
      ).toEqual(['Terdapat efusi pleura minimal di basal paru kiri.', 'Kardiomegali ringan.', 'Tidak tampak pneumotoraks.'])
    })

    it('splits on question and exclamation marks', () => {
      expect(splitSentences('Efusi pleura kiri? Konfirmasi dengan CT! Tidak tampak pneumotoraks.')).toEqual([
        'Efusi pleura kiri?',
        'Konfirmasi dengan CT!',
        'Tidak tampak pneumotoraks.',
      ])
    })

    it('splits a whole report pasted as one paragraph', () => {
      expect(
        splitSentences(
          'Jantung membesar, CTR 0.62. Sinus kostofrenikus kanan kiri tajam. Kesan: kardiomegali. Tidak tampak efusi pleura.',
        ),
      ).toEqual([
        'Jantung membesar, CTR 0.62.',
        'Sinus kostofrenikus kanan kiri tajam.',
        'Kesan: kardiomegali.',
        'Tidak tampak efusi pleura.',
      ])
    })

    it('keeps closing brackets and quotes on the sentence', () => {
      expect(splitSentences('Tampak efusi (kiri.) Tidak tampak pneumotoraks.')).toEqual([
        'Tampak efusi (kiri.)',
        'Tidak tampak pneumotoraks.',
      ])
    })

    it('collapses inner whitespace and keeps the last sentence without a period', () => {
      expect(splitSentences('Kardiomegali    ringan.  Efusi\tpleura kiri')).toEqual(['Kardiomegali ringan.', 'Efusi pleura kiri'])
    })
  })

  describe('multiple lines', () => {
    it('splits on line breaks, including Windows line endings', () => {
      expect(splitSentences('Kardiomegali ringan\r\nTidak tampak pneumotoraks')).toEqual([
        'Kardiomegali ringan',
        'Tidak tampak pneumotoraks',
      ])
    })

    it('splits lines and sentences within a line', () => {
      expect(splitSentences('Cor membesar. Pulmo bersih.\nSinus tajam.\nTidak tampak efusi')).toEqual([
        'Cor membesar.',
        'Pulmo bersih.',
        'Sinus tajam.',
        'Tidak tampak efusi',
      ])
    })

    it('trims whitespace and drops empty lines', () => {
      expect(splitSentences('  Kardiomegali ringan.   \n\n   \n  Efusi pleura kiri.  ')).toEqual([
        'Kardiomegali ringan.',
        'Efusi pleura kiri.',
      ])
    })

    it('removes list markers, also mid-paragraph', () => {
      expect(splitSentences('1. Kardiomegali ringan.\n2) Efusi pleura kiri.\n- Tidak tampak pneumotoraks.\n• Nodul kecil.')).toEqual([
        'Kardiomegali ringan.',
        'Efusi pleura kiri.',
        'Tidak tampak pneumotoraks.',
        'Nodul kecil.',
      ])
      expect(splitSentences('1. Kardiomegali ringan. 2. Efusi pleura kiri. 10. Nodul kecil.')).toEqual([
        'Kardiomegali ringan.',
        'Efusi pleura kiri.',
        'Nodul kecil.',
      ])
    })
  })

  describe('decimals', () => {
    it('does not split decimal numbers', () => {
      expect(splitSentences('Nodul berukuran 0.5 cm di lobus kanan atas. Tidak tampak efusi.')).toEqual([
        'Nodul berukuran 0.5 cm di lobus kanan atas.',
        'Tidak tampak efusi.',
      ])
    })

    it('ends a sentence after a number with a period', () => {
      expect(splitSentences('Nodul di segmen 6. Ukuran 1.25 x 0.8 cm.')).toEqual(['Nodul di segmen 6.', 'Ukuran 1.25 x 0.8 cm.'])
    })
  })

  describe('abbreviations', () => {
    it('does not split after common abbreviations', () => {
      expect(splitSentences('Dikirim oleh dr. Budi Sp.Rad. untuk evaluasi. Tidak tampak efusi.')).toEqual([
        'Dikirim oleh dr. Budi Sp.Rad. untuk evaluasi.',
        'Tidak tampak efusi.',
      ])
      expect(splitSentences('Pasien a.n. Ny. Siti, No. RM 123. Kardiomegali.')).toEqual([
        'Pasien a.n. Ny. Siti, No. RM 123.',
        'Kardiomegali.',
      ])
    })

    it('does not split after initials or dotted forms', () => {
      expect(splitSentences('Dibaca oleh dr. A. Wijaya. Kontrol 1 s.d. 2 minggu.')).toEqual([
        'Dibaca oleh dr. A. Wijaya.',
        'Kontrol 1 s.d. 2 minggu.',
      ])
    })

    it('is case-insensitive and handles an opening bracket', () => {
      expect(splitSentences('Rujukan (Dr. Andi). Efusi pleura kiri.')).toEqual(['Rujukan (Dr. Andi).', 'Efusi pleura kiri.'])
    })
  })

  describe('short and empty parts', () => {
    it('returns an empty list for blank input', () => {
      expect(splitSentences('')).toEqual([])
      expect(splitSentences(' \n \t \n')).toEqual([])
      expect(splitSentences('. .. \n .')).toEqual([])
    })

    it('drops sentences shorter than 3 characters', () => {
      expect(splitSentences('Ok. Efusi pleura kiri. X\nab\nCor.')).toEqual(['Efusi pleura kiri.', 'Cor.'])
    })
  })
})
