import { ALLOWED_EXTENSIONS, MAX_UPLOAD_BYTES } from '@/lib/api'

/** Accept attribute for <input type="file">. */
export const IMAGE_ACCEPT = [...ALLOWED_EXTENSIONS, 'image/png', 'image/jpeg', 'application/dicom'].join(',')

export function isDicomFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.dcm')
}

/** Same rules and messages as backend/api.py; returns an Indonesian error or null. */
export function validateImageFile(file: File): string | null {
  const name = file.name.toLowerCase()
  if (!ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return 'Format file tidak didukung. Gunakan PNG, JPG, JPEG, atau DICOM (.dcm).'
  }
  if (file.size > MAX_UPLOAD_BYTES) return 'Ukuran file melebihi batas 20 MB.'
  if (file.size === 0) return 'File gambar kosong.'
  return null
}
