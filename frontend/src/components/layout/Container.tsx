import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const WIDTHS = {
  text: 'max-w-[760px]', // reading width
  grid: 'max-w-[960px]', // cards, tables, teaser
  wide: 'max-w-[1040px]', // navbar, pipeline
} as const

type ContainerProps = ComponentProps<'div'> & {
  width?: keyof typeof WIDTHS
  as?: 'div' | 'section' | 'header'
}

/** Centered content column with the 24px page gutter used across the design. */
export function Container({ width = 'grid', as: Tag = 'div', className, ...props }: ContainerProps) {
  return <Tag className={cn('mx-auto w-full px-6', WIDTHS[width], className)} {...props} />
}
