import { useEffect, useState } from 'react'

/** After this long the request is probably waiting for a cold server to start. */
const COLD_START_AFTER_MS = 3000

/** Dimmed overlay over the image while a request is running. Mount it only while loading. */
export function LoadingOverlay() {
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), COLD_START_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3.5 bg-viewer-overlay p-6 text-center"
    >
      <span
        aria-hidden="true"
        className="size-11 animate-spin rounded-full border-4 border-viewer-control-border border-t-viewer-link"
      />
      <p className="text-[17px] font-semibold text-viewer-text-strong">
        {slow ? 'Menyiapkan model…' : 'Menganalisis gambar…'}
      </p>
      {slow && (
        <p className="max-w-[360px] text-sm leading-relaxed text-viewer-text-secondary">
          Server sedang dinyalakan. Permintaan pertama bisa memakan waktu sekitar 30 detik.
        </p>
      )}
    </div>
  )
}
