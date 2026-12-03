/**
 * Openly licensed sample chest X-ray for "Coba contoh" and the home teaser (never a PadChest-GR image).
 * The file lives in public/sample/; its full attribution is in public/sample/ATTRIBUTION.md.
 */

/** e.g. "/sample/cardiomegaly.png"; null hides the button and the teaser image. */
export const SAMPLE_IMAGE_URL = import.meta.env.VITE_SAMPLE_IMAGE_URL?.trim() || null

/** Report filled in together with the sample image. */
export const SAMPLE_REPORT = [
  'Tampak kardiomegali.',
  'Tidak tampak pneumotoraks.',
  'Tidak tampak efusi pleura.',
].join('\n')

/** Home teaser image: always this file, because the teaser box and the credit below belong to it. */
export const TEASER_IMAGE_URL = '/sample/cardiomegaly.png'

/** Credit for public/sample/cardiomegaly.png (CC BY-SA 3.0 requires it wherever the image is shown). */
export const SAMPLE_CREDIT = {
  title: 'Cardiomegalia.JPG',
  author: 'SCiardullo',
  license: 'CC BY-SA 3.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  sourceUrl: 'https://commons.wikimedia.org/wiki/File:Cardiomegalia.JPG',
} as const
