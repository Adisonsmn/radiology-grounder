import { cn } from '@/lib/utils'

/**
 * "R" top-left and "L" top-right: the patient's sides (patient's left shows on the image's right).
 * Shared by the analysis viewer and "Coba sendiri".
 */
export function SideMarkers() {
  const marker =
    'pointer-events-none absolute top-1.5 z-10 rounded bg-viewer-overlay px-1.5 text-[11px] leading-[18px] font-bold text-viewer-text-strong select-none'
  return (
    <>
      <span data-testid="side-marker-r" title="Kanan pasien" className={cn(marker, 'left-1.5')}>
        R
      </span>
      <span data-testid="side-marker-l" title="Kiri pasien" className={cn(marker, 'right-1.5')}>
        L
      </span>
    </>
  )
}
