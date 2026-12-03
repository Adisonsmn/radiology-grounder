import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

type SectionHeadingProps = ComponentProps<'h2'> & {
  align?: 'center' | 'left'
}

/** Section title (h2). Size can be tuned per page through className. */
export function SectionHeading({ align = 'center', className, ...props }: SectionHeadingProps) {
  return (
    <h2
      className={cn(
        'mb-[18px] text-2xl font-semibold text-text sm:text-[28px]',
        align === 'center' && 'text-center',
        className,
      )}
      {...props}
    />
  )
}
