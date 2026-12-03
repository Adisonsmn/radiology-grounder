import type { ReactNode } from 'react'

/** Small teal pill shown above a page title. */
export function PageBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block rounded-full bg-accent-soft px-3.5 py-1.5 text-[13px] font-semibold text-accent-dark">
      {children}
    </span>
  )
}
