import { describe, expect, it } from 'vitest'
import { SAMPLE_CREDIT, SAMPLE_REPORT } from './sample'
import { splitSentences } from './splitSentences'

describe('sample', () => {
  it('report splits into the three sample sentences', () => {
    expect(splitSentences(SAMPLE_REPORT)).toEqual([
      'Tampak kardiomegali.',
      'Tidak tampak pneumotoraks.',
      'Sinus kostofrenikus kanan kiri tajam.',
    ])
  })

  it('credits the Wikimedia Commons source under CC BY-SA 3.0', () => {
    expect(SAMPLE_CREDIT.author).toBe('SCiardullo')
    expect(SAMPLE_CREDIT.sourceUrl).toBe('https://commons.wikimedia.org/wiki/File:Cardiomegalia.JPG')
    expect(SAMPLE_CREDIT.license).toBe('CC BY-SA 3.0')
    expect(SAMPLE_CREDIT.licenseUrl).toBe('https://creativecommons.org/licenses/by-sa/3.0/')
  })
})
