import { CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

export function PracticeAlert({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-[10px] border border-danger-border bg-danger-bg px-4 py-3">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-5 flex-none text-danger-icon" />
      <div>
        <p className="text-[15px] font-semibold text-danger-text">{title}</p>
        <p className="mt-1 text-sm leading-normal text-danger-text">{children}</p>
      </div>
    </div>
  )
}
