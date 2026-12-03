import { Link, NavLink } from 'react-router'
import { cn } from '@/lib/utils'

const NAV_ITEMS = [
  { to: '/', label: 'Beranda', end: true },
  { to: '/analyze', label: 'Analisis', end: false },
  { to: '/about', label: 'Tentang model', end: false },
] as const

export function Navbar() {
  return (
    <header className="border-b border-border bg-background">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Link to="/" className="text-base font-semibold text-accent hover:text-accent-dark">
          Radiology Report Grounder
        </Link>
        <ul className="flex items-center gap-1 text-sm">
          {NAV_ITEMS.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-2 transition-colors hover:bg-accent-soft hover:text-accent-dark',
                    isActive ? 'font-bold text-accent' : 'font-normal text-text-muted',
                  )
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  )
}
