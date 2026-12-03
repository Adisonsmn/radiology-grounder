import { Container } from '@/components/layout/Container'
import { cn } from '@/lib/utils'

const bar = 'rounded-md bg-surface-muted motion-safe:animate-pulse'

/** Placeholder shown while a lazy-loaded page chunk downloads. */
export function PageSkeleton({ variant = 'page' }: { variant?: 'page' | 'workspace' }) {
  if (variant === 'workspace') {
    return (
      <div role="status" aria-label="Memuat halaman…" className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <div className="min-h-[560px] flex-1 bg-viewer-bg lg:min-h-0" />
        <div className="flex flex-col gap-3 border-border bg-surface-muted p-6 lg:w-[400px] lg:border-l">
          <div className={cn(bar, 'h-6 w-44 bg-border')} />
          <div className={cn(bar, 'h-40 bg-border')} />
          <div className={cn(bar, 'h-11 bg-border')} />
        </div>
      </div>
    )
  }
  return (
    <Container role="status" aria-label="Memuat halaman…" className="flex flex-col items-center gap-4 pt-16 pb-24">
      <div className={cn(bar, 'h-7 w-36 rounded-full')} />
      <div className={cn(bar, 'h-10 w-full max-w-[520px]')} />
      <div className={cn(bar, 'h-5 w-full max-w-[420px]')} />
      <div className={cn(bar, 'mt-10 h-48 w-full')} />
    </Container>
  )
}
