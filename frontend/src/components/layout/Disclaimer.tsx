import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const DEFAULT_TEXT =
  'Alat ini untuk edukasi dan riset, bukan alat diagnosis. Hasil penandaan harus selalu diverifikasi oleh dokter atau radiolog.'

interface DisclaimerProps {
  children?: ReactNode
  withIcon?: boolean
  className?: string
}

/** Yellow notice reminding users this is not a diagnostic tool. */
export function Disclaimer({ children = DEFAULT_TEXT, withIcon = true, className }: DisclaimerProps) {
  return (
    <div
      role="note"
      className={cn(
        'flex items-start gap-3.5 rounded-xl border border-warning-border bg-warning-bg px-5',
        withIcon ? 'py-[18px]' : 'py-4',
        className,
      )}
    >
      {withIcon && <TriangleAlert aria-hidden="true" className="mt-px size-[22px] flex-none text-warning-icon" />}
      <p className="text-[15px] leading-relaxed text-warning-text">{children}</p>
    </div>
  )
}
