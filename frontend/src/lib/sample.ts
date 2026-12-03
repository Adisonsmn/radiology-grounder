/**
 * Openly licensed sample chest X-ray for the "Coba contoh" button (never a PadChest-GR image).
 * The file lives in public/sample/; its full attribution is in public/sample/ATTRIBUTION.md.
 */

/** e.g. "/sample/effusion.png"; null hides the button. */
export const SAMPLE_IMAGE_URL = import.meta.env.VITE_SAMPLE_IMAGE_URL?.trim() || null

/** Report filled in together with the sample image. */
export const SAMPLE_REPORT = ['Tampak efusi pleura kiri.', 'Tidak tampak pneumotoraks.', 'Jantung dalam batas normal.'].join(
  '\n',
)

/** Credit for public/sample/effusion.png (CC BY-SA 3.0 requires it wherever the image is shown). */
export const SAMPLE_CREDIT = {
  author: 'James Heilman, MD',
  license: 'CC BY-SA 3.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Effusionhalf.PNG',
} as const
