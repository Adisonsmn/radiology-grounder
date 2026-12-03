import { Outlet, ScrollRestoration, useMatches } from 'react-router'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'

/** Route `handle` flags read by the layout. */
export interface RouteHandle {
  /** Show the site footer below <main> (pages without a full-height workspace). */
  footer?: boolean
}

export function AppLayout() {
  const matches = useMatches()
  const showFooter = matches.some((m) => (m.handle as RouteHandle | undefined)?.footer)

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Lewati ke konten
      </a>
      <Navbar />
      <main id="konten" className="flex-1">
        <Outlet />
      </main>
      {showFooter && <Footer />}
      <ScrollRestoration />
    </div>
  )
}

/** Keeps the original padded container for pages not yet redesigned (e.g. /analyze). */
export function ContainedLayout() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10">
      <Outlet />
    </div>
  )
}
