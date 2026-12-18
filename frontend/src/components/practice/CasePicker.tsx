import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { secondaryButton } from '@/components/practice/styles'
import type { PracticeCase } from '@/lib/api'
import { prefetchImage } from '@/lib/caseImages'
import { practiceCasesQuery } from '@/lib/queries'

/** Wait this long after the list arrives, so the prefetch does not compete with the page's own loading. */
const PREFETCH_DELAY_MS = 800

/**
 * "Pakai contoh kasus": fills the image and its whole report from the case bank (random or by number).
 * The next random case is chosen in advance and its image prefetched, so the random button is instant.
 * Hidden when the server has no case bank.
 */
export function CasePicker({ onPick, random = Math.random }: { onPick: (c: PracticeCase) => void; random?: () => number }) {
  const { data } = useQuery(practiceCasesQuery)
  const cases = data?.cases ?? []
  const [seed, setSeed] = useState(random)
  const next = cases.length > 0 ? cases[Math.min(Math.floor(seed * cases.length), cases.length - 1)] : null
  const nextUrl = next?.image_url ?? null

  useEffect(() => {
    if (!nextUrl) return
    const timer = setTimeout(() => prefetchImage(nextUrl), PREFETCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [nextUrl])

  if (!next) return null
  const pickRandom = () => {
    onPick(next)
    // Draw the following case now (a different one when there is a choice) so it can be prefetched.
    const current = cases.indexOf(next)
    let following = Math.floor(random() * cases.length)
    if (cases.length > 1 && following === current) following = (following + 1) % cases.length
    setSeed((following + 0.5) / cases.length)
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-text-secondary">
      <button type="button" onClick={pickRandom} className={secondaryButton.light}>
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
