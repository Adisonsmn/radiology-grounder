import { Outlet, ScrollRestoration, useMatches } from 'react-router'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { cn } from '@/lib/utils'

/** Route `handle` flags read by the layout. */
export interface RouteHandle {
  /** Show the site footer below <main> (pages without a full-height workspace). */
  footer?: boolean
  /**
   * Full-bleed app workspace: full-width navbar, and from lg the page is exactly one
   * viewport tall so the viewer and panel scroll independently.
   */
  workspace?: boolean
}

export function AppLayout() {
  const matches = useMatches()
  const handles = matches.map((m) => m.handle as RouteHandle | undefined)
  const showFooter = handles.some((h) => h?.footer)
  const workspace = handles.some((h) => h?.workspace)

  return (
    <div className={cn('flex min-h-svh flex-col', workspace && 'lg:h-svh')}>
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Lewati ke konten
      </a>
      <Navbar fullWidth={workspace} />
      <main id="konten" className={cn('flex-1', workspace && 'flex flex-col lg:min-h-0')}>
        <Outlet />
      </main>
      {showFooter && <Footer />}
      <ScrollRestoration />
    </div>
  )
}

/** Simple padded container for pages without their own layout (e.g. 404). */
export function ContainedLayout() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10">
      <Outlet />
    </div>
  )
}
