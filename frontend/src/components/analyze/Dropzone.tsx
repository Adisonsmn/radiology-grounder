import { Upload } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { SampleCredit } from '@/components/analyze/SampleCredit'
import { cn } from '@/lib/utils'

interface DropzoneProps {
  onFile: (file: File) => void
  /** Opens the hidden file input owned by the page. */
  onBrowse: () => void
  error: string | null
  sampleAvailable: boolean
  onSample: () => void
  /** After "Gambar baru": move focus to "Pilih file" and announce the reset. */
  focusOnMount?: boolean
}

/**
 * Drag-and-drop target for the X-ray. Keyboard users use the "Pilih file" button,
 * so the zone itself is not a nested interactive element.
 */
export function Dropzone({ onFile, onBrowse, error, sampleAvailable, onSample, focusOnMount = false }: DropzoneProps) {
  const [dragging, setDragging] = useState(false)
  const browseButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusOnMount) browseButton.current?.focus()
  }, [focusOnMount])

  const onDragOver = (e: DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) onFile(file)
  }

  return (
    <div className="flex w-full max-w-[520px] flex-col items-center gap-3">
      <div
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cn(
          'flex min-h-[320px] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors sm:min-h-[420px]',
          dragging ? 'border-viewer-link bg-viewer-toggle-active/40' : 'border-viewer-dropzone-border',
        )}
      >
        <Upload aria-hidden="true" strokeWidth={1.6} className="size-10 text-viewer-text-muted" />
        <p className="text-[17px] font-semibold text-viewer-text-strong">Seret rontgen dada ke sini</p>
        <p className="text-sm text-viewer-text-muted">PNG, JPG, atau DICOM · maksimal 20 MB</p>
        {focusOnMount && (
          <p role="status" className="sr-only">
            Gambar, laporan, dan hasil dihapus. Pilih gambar rontgen baru.
          </p>
        )}
        <button
          ref={browseButton}
          type="button"
          onClick={onBrowse}
          className="mt-2 inline-flex min-h-11 items-center rounded-full bg-accent px-[22px] text-[15px] font-semibold text-accent-foreground transition-colors hover:bg-accent-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-viewer-link"
        >
          Pilih file
        </button>
        {sampleAvailable && (
          <div className="mt-1 flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={onSample}
              className="min-h-9 text-sm font-semibold text-viewer-link underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-viewer-link"
            >
              Coba contoh
            </button>
            <SampleCredit />
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="w-full rounded-lg bg-danger-bg px-3.5 py-2.5 text-sm text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
