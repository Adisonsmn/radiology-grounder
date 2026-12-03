import { SAMPLE_CREDIT } from '@/lib/sample'
import { cn } from '@/lib/utils'

const linkClass =
  'text-viewer-link underline underline-offset-2 hover:text-viewer-text-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-viewer-link'

/** Short attribution for the sample image ("Gambar contoh: James Heilman, MD · CC BY-SA 3.0"). */
export function SampleCredit({ className }: { className?: string }) {
  return (
    <span className={cn('text-xs text-viewer-text-muted', className)}>
      Gambar contoh:{' '}
      <a href={SAMPLE_CREDIT.sourceUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {SAMPLE_CREDIT.author}
      </a>
      {' · '}
      <a href={SAMPLE_CREDIT.licenseUrl} target="_blank" rel="noopener noreferrer license" className={linkClass}>
        {SAMPLE_CREDIT.license}
      </a>
    </span>
  )
}
