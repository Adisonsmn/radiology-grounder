import { useQuery } from '@tanstack/react-query'
import { secondaryButton } from '@/components/practice/styles'
import type { PracticeCase } from '@/lib/api'
import { practiceCasesQuery } from '@/lib/queries'

/**
 * "Pakai contoh kasus": fills the image and its whole report from the case bank (random or by number).
 * Hidden when the server has no case bank.
 */
export function CasePicker({ onPick, random = Math.random }: { onPick: (c: PracticeCase) => void; random?: () => number }) {
  const { data } = useQuery(practiceCasesQuery)
  const cases = data?.cases ?? []
  if (cases.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-secondary">
      <button type="button" onClick={() => onPick(cases[Math.floor(random() * cases.length)])} className={secondaryButton.light}>
        Pakai contoh kasus
      </button>
      <label className="flex items-center gap-1.5">
        <span>atau nomor</span>
        <select
          aria-label="Nomor contoh kasus"
          value=""
          onChange={(e) => e.target.value !== '' && onPick(cases[Number(e.target.value)])}
          className="min-h-9 rounded-lg border border-control-border bg-background px-2 text-[13px] text-text"
        >
          <option value="">pilih…</option>
          {cases.map((c, i) => (
            <option key={c.case_id} value={i}>
              {i + 1}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
