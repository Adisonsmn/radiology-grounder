import { describe, expect, it } from 'vitest'
import { sideNote } from '@/lib/side'

describe('sideNote', () => {
  it('names the verified patient side in Indonesian', () => {
    expect(sideNote('left')).toBe('Verifikasi sisi: kiri')
    expect(sideNote('right')).toBe('Verifikasi sisi: kanan')
  })

  it('is null when no single side was checked', () => {
    expect(sideNote(null)).toBeNull()
  })
})
