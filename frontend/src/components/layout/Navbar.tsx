import { Link, NavLink } from 'react-router'
import { Container } from '@/components/layout/Container'
import { cn } from '@/lib/utils'

const NAV_ITEMS = [
  { to: '/', label: 'Beranda', end: true },
  { to: '/analyze', label: 'Analisis', end: false },
  { to: '/about', label: 'Tentang model', end: false },
] as const

/** `fullWidth`: spans the whole viewport (app workspace) instead of the 1040px column. */
export function Navbar({ fullWidth = false }: { fullWidth?: boolean }) {
  return (
    <header className="border-b border-border bg-background">
      <Container
        width="wide"
        className={cn(
          'flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3.5',
          fullWidth && 'max-w-none',
        )}
      >
        <Link to="/" className="text-[15px] font-semibold text-text hover:text-accent-dark">
          Radiology Report Grounder
        </Link>
        <nav aria-label="Navigasi utama">
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {NAV_ITEMS.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'rounded-sm transition-colors hover:text-accent-dark',
                      isActive ? 'font-semibold text-text' : 'text-text-muted',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
    </header>
  )
}
