import type { SentenceResult } from '@/lib/api'

/**
 * Patient sides. Chest X-rays are viewed as if facing the patient: the patient's right is on the
 * image's left and the patient's left on the image's right (the E1 side gating uses the same rule).
 */
export const SIDE_LEGEND = 'Kiri/kanan = sisi pasien (kiri pasien tampil di kanan gambar).'

const SIDE_LABEL: Record<NonNullable<SentenceResult['side_check']>, string> = {
  left: 'kiri',
  right: 'kanan',
}

/** "Verifikasi sisi: kiri" for a sentence whose boxes were checked against one side, else null. */
export function sideNote(side: SentenceResult['side_check']): string | null {
  return side ? `Verifikasi sisi: ${SIDE_LABEL[side]}` : null
}
