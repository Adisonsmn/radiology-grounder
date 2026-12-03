import { Suspense } from 'react'
import { createBrowserRouter } from 'react-router'
import { AppLayout, ContainedLayout, type RouteHandle } from '@/components/layout/AppLayout'
import { PageSkeleton } from '@/components/layout/PageSkeleton'
import { HomePage } from '@/pages/HomePage'
import { AboutPage, AnalyzePage } from '@/pages/lazyPages'
import { NotFoundPage } from '@/pages/NotFoundPage'

const withFooter: RouteHandle = { footer: true }
const workspace: RouteHandle = { workspace: true }

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <HomePage />, handle: withFooter },
      {
        path: '/about',
        handle: withFooter,
        element: (
          <Suspense fallback={<PageSkeleton />}>
            <AboutPage />
          </Suspense>
        ),
      },
      {
        path: '/analyze',
        handle: workspace,
        element: (
          <Suspense fallback={<PageSkeleton variant="workspace" />}>
            <AnalyzePage />
          </Suspense>
        ),
      },
      {
        element: <ContainedLayout />,
        children: [{ path: '*', element: <NotFoundPage /> }],
      },
    ],
  },
])
