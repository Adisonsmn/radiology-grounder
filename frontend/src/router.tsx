import { createBrowserRouter } from 'react-router'
import { AppLayout, ContainedLayout, type RouteHandle } from '@/components/layout/AppLayout'
import { AboutPage } from '@/pages/AboutPage'
import { HomePage } from '@/pages/HomePage'
import { NotFoundPage } from '@/pages/NotFoundPage'

const withFooter: RouteHandle = { footer: true }
const workspace: RouteHandle = { workspace: true }

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: '/', element: <HomePage />, handle: withFooter },
      { path: '/about', element: <AboutPage />, handle: withFooter },
      {
        path: '/analyze',
        handle: workspace,
        // Code-split: the viewer and zoom library load only when this page is opened.
        lazy: () => import('@/pages/AnalyzePage').then((m) => ({ Component: m.AnalyzePage })),
      },
      {
        element: <ContainedLayout />,
        children: [{ path: '*', element: <NotFoundPage /> }],
      },
    ],
  },
])
